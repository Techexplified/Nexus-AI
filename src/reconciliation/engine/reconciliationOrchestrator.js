/**
 * Nexus AI Cross-System Reconciliation Orchestrator
 * Connects the full reconciliation pipeline from canonical data retrieval to Exception Center delivery.
 */
import { entityRetrievalService } from './entityRetrievalService.js';
import { ruleEvaluationEngine } from './ruleEvaluationEngine.js';
import { authorityService } from '../services/authorityService.js';
import { conflictLifecycleService } from '../services/conflictLifecycleService.js';
import { reconciliationRunService, RUN_TYPES } from '../services/reconciliationRunService.js';
import { db, initDbSchema } from '../../services/db.js';
import { storageService } from '../../services/storageService.js';
import { CONFLICT_STATUS, CONFLICT_SEVERITY } from './conflictClassificationService.js';
import { riskScoringEngine } from '../../intelligence/risk/riskScoringEngine.js';
import { prioritizationEngine } from '../../intelligence/risk/prioritizationEngine.js';
import { riskRepository } from '../../intelligence/repositories/riskRepository.js';
import { analysisRepository } from '../../intelligence/repositories/analysisRepository.js';
import { aiAnalysisService } from '../../intelligence/ai/aiAnalysisService.js';
import { jsmIssueService } from '../../remediation/jsmIssueService.js';

function parseJsonField(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try { return JSON.parse(val); } catch (e) { return fallback; }
  }
  return val;
}

export const reconciliationOrchestrator = {
  /**
   * Execute reconciliation pipeline for a tenant.
   * When options.syncBeforeReconcile is true (manual UI trigger or scheduled sync):
   *   Step 1: Sync live data from all connected apps -> persist into database
   *   Step 2: Read synced canonical records from database -> evaluate reconciliation rules -> persist conflicts & metrics
   */
  async runReconciliation(tenantId = 'default-tenant', options = {}) {
    const invocationStartMs = Date.now();
    await initDbSchema();
    const {
      runType = RUN_TYPES.MANUAL,
      targetRuleId = null,
      targetEntityId = null,
      syncBeforeReconcile = false,
      forceLiveSync = true
    } = options;

    // 1. Acquire execution lock
    const lockAcquired = reconciliationRunService.acquireLock(tenantId);
    if (!lockAcquired) {
      throw new Error(`Reconciliation run already in progress for tenant "${tenantId}". Please wait for it to complete.`);
    }

    let runRecord = null;
    let syncSummary = null;
    try {
      // 2. Start Run Record
      runRecord = await reconciliationRunService.startRun(tenantId, runType, options);

      // 2b. Step 1 (Sync integrated apps -> Database) before reconciling when requested
      if (syncBeforeReconcile) {
        try {
          console.log(`[Reconciliation] Step 1/2: Syncing live data from integrated apps into database for tenant "${tenantId}"...`);
          const { dataFoundationOrchestrator } = await import('../../orchestration/dataFoundationOrchestrator.js');
          syncSummary = await dataFoundationOrchestrator.runFullCycle(tenantId, {
            forceLiveSync,
            runId: runRecord.runId
          });
          console.log(`[Reconciliation] Step 1/2 complete: ${syncSummary?.ingestionSummary?.totalRetrieved || 0} records synced & persisted to DB.`);
        } catch (syncErr) {
          console.warn(`[Reconciliation] Live app sync warning (continuing with persisted DB data):`, syncErr.message);
        }
      }

      // 3. Step 2 (Entity Retrieval):
      // If Step 1 just flushed freshly normalized records into both Neon Postgres & memoryTables,
      // reuse them immediately; otherwise honor preferDatabase when requested by live Forge resolvers.
      const justSyncedFresh = Boolean(syncSummary && (syncSummary.totalNormalized || 0) > 0);
      const dataset = await entityRetrievalService.getCanonicalDataset(tenantId, {
        preferDatabase: Boolean(options.preferDatabase) && !justSyncedFresh
      });

      const totalEntities = 
        dataset.employees.length +
        dataset.identities.length +
        dataset.devices.length +
        dataset.assets.length +
        dataset.serviceRecords.length;

      // 4. Rule Evaluation: Evaluate all enabled rules against canonical data
      const evalResults = await ruleEvaluationEngine.evaluateDataset(tenantId, dataset, {
        runId: runRecord.runId,
        targetRuleId,
        targetEntityId
      });

      // 5. Conflict Lifecycle: Auto-resolve any active conflicts that no longer appear
      let resolvedCount = 0;
      if (!targetRuleId && !targetEntityId && runType !== RUN_TYPES.INCREMENTAL) {
        const evaluatedEntityIds = new Set([
          ...dataset.employees.map(e => e.canonicalId || e.canonical_id),
          ...dataset.identities.map(i => i.canonicalId || i.canonical_id),
          ...dataset.devices.map(d => d.canonicalId || d.canonical_id),
          ...dataset.assets.map(a => a.canonicalId || a.canonical_id),
          ...dataset.serviceRecords.map(s => s.canonicalId || s.canonical_id)
        ]);

        const resolvedIds = await conflictLifecycleService.autoResolveDisappearedConflicts(
          tenantId,
          runRecord.runId,
          evalResults.detectedConflictIds,
          evalResults.executedRuleIds,
          {
            runType,
            evaluatedEntityIds
          }
        );
        resolvedCount = resolvedIds.length;
      } else if (runType === RUN_TYPES.INCREMENTAL && options.evaluatedEntityIds) {
        const resolvedIds = await conflictLifecycleService.autoResolveDisappearedConflicts(
          tenantId,
          runRecord.runId,
          evalResults.detectedConflictIds,
          evalResults.executedRuleIds,
          {
            runType,
            evaluatedEntityIds: new Set(options.evaluatedEntityIds)
          }
        );
        resolvedCount = resolvedIds.length;
      }

      // 6. Calculate Metrics Summary
      const activeConflicts = await this.getActiveConflicts(tenantId);

      const bySeverity = {
        CRITICAL: 0,
        HIGH: 0,
        MEDIUM: 0,
        LOW: 0,
        INFO: 0
      };
      const byCategory = {};
      const bySource = {
        BAMBOOHR: 0,
        GOOGLE_CLOUD_IDENTITY: 0,
        MIRADORE: 0,
        JIRA_ASSETS: 0,
        JSM: 0
      };

      for (const conf of activeConflicts) {
        if (bySeverity[conf.severity] !== undefined) bySeverity[conf.severity]++;
        const cat = conf.conflictCategory || conf.conflict_category;
        byCategory[cat] = (byCategory[cat] || 0) + 1;

        const sources = conf.affectedSources || conf.affected_sources || [];
        for (const s of sources) {
          const sys = String(s).toUpperCase();
          if (bySource[sys] !== undefined) bySource[sys]++;
        }
      }

      // Phase 3: Calculate deterministic risk scores for all active conflicts
      try {
        const tenantConfig = await riskRepository.getTenantRiskConfig(tenantId);
        const scoresToSave = [];
        for (const conf of activeConflicts) {
          const confId = conf.conflictId || conf.conflict_id || conf.id;
          const evList = conf.evidence || [];
          const riskRecord = riskScoringEngine.calculateRiskScore(conf, evList, tenantConfig);
          // Set in memory store immediately so getConflicts / UI reads it instantly
          db.memoryTables.exception_risk_scores.set(`${tenantId}:${confId}`, riskRecord);
          scoresToSave.push(riskRecord);
          const priority = prioritizationEngine.calculatePriority(conf, riskRecord);
          conf.riskScore = riskRecord.score;
          conf.riskLevel = riskRecord.riskLevel;
          conf.priority = priority.priority;
          conf.priorityRank = priority.rank;
        }
        // Save in batch and await to avoid unhandled background operations
        await riskRepository.saveRiskScoresBatch(tenantId, scoresToSave).catch(e => console.warn('Risk score batch save notice:', e.message));
      } catch (riskErr) {
        console.warn('Risk scoring execution notice:', riskErr.message);
      }

      // Phase 3b: Time-budgeted AI-Powered Reconciliation Intelligence
      // Always stays safely inside Forge's 25-second invocation window with zero dangling requests
      let aiSummary = null;
      const shouldRunAI = options.enableAI === true || (syncBeforeReconcile && options.enableAI !== false);
      if (shouldRunAI) {
        const elapsedMs = Date.now() - invocationStartMs;
        const remainingBudgetMs = Math.max(0, 18500 - elapsedMs);
        const aiTimeoutMs = remainingBudgetMs >= 3500 ? Math.min(4500, remainingBudgetMs - 1500) : 0;
        try {
          aiSummary = await aiAnalysisService.analyzeReconciliationRun(
            tenantId,
            { totalEntities, activeConflicts, bySeverity, byCategory, bySource },
            { timeoutMs: aiTimeoutMs }
          );
        } catch (aiErr) {
          console.warn('[Reconciliation AI] Analysis notice:', aiErr.message);
        }
      }

      // 7. Complete Run Record (persists metrics + AI summary into Neon Postgres reconciliation_runs)
      await reconciliationRunService.completeRun(tenantId, runRecord.runId, {
        entitiesEvaluated: totalEntities,
        rulesExecuted: evalResults.rulesExecuted,
        rulesSkipped: evalResults.rulesSkipped,
        conflictsCreated: evalResults.conflictsCreated,
        conflictsUpdated: evalResults.conflictsUpdated,
        conflictsResolved: resolvedCount,
        totalActiveConflicts: activeConflicts.length,
        aiSummary,
        bySeverity,
        byCategory,
        bySource,
        conflicts: evalResults.conflicts
      });

      const totalConflictsCount = activeConflicts.length + (resolvedCount || 0);
      const computedResolutionRate = totalConflictsCount > 0
        ? Number((((resolvedCount || 0) / totalConflictsCount) * 100).toFixed(1))
        : 100;

      const resultPayload = {
        success: true,
        tenantId,
        runId: runRecord.runId,
        runType,
        timestamp: new Date().toISOString(),
        syncSummary,
        aiReconciliationSummary: aiSummary,
        metrics: {
          entitiesEvaluated: totalEntities,
          rulesExecuted: evalResults.rulesExecuted,
          rulesSkipped: evalResults.rulesSkipped,
          conflictsCreated: evalResults.conflictsCreated,
          conflictsUpdated: evalResults.conflictsUpdated,
          conflictsReopened: evalResults.conflictsReopened,
          conflictsResolved: resolvedCount,
          totalActiveConflicts: activeConflicts.length,
          totalConflicts: totalConflictsCount,
          resolvedCount: resolvedCount || 0,
          resolutionRate: computedResolutionRate,
          aiReconciliationSummary: aiSummary,
          bySeverity,
          byCategory,
          bySource
        },
        conflicts: activeConflicts
      };

      // Persist durable secondary snapshot in Forge KVS so cold reads NEVER lose conflicts if DB is temporarily paused
      try {
        const snapshotRun = db.memoryTables.reconciliation_runs.get(`${tenantId}:${runRecord.runId}`) || {
          runId: runRecord.runId,
          id: runRecord.runId,
          tenantId,
          runType,
          status: 'COMPLETED',
          entitiesEvaluated: totalEntities,
          conflictsCreated: evalResults.conflictsCreated,
          totalActiveConflicts: activeConflicts.length,
          startedAt: runRecord.startedAt,
          completedAt: resultPayload.timestamp,
          summary: {
            entitiesEvaluated: totalEntities,
            totalActiveConflicts: activeConflicts.length,
            conflictsCreated: evalResults.conflictsCreated,
            bySeverity,
            byCategory,
            bySource
          }
        };

        // Compact conflicts for durable snapshot by retaining all operational/UI fields while omitting heavy raw payloads
        const compactConflicts = (activeConflicts || []).slice(0, 100).map(c => ({
          conflictId: c.conflictId || c.conflict_id || c.id,
          id: c.id || c.conflictId || c.conflict_id,
          tenantId: c.tenantId || c.tenant_id || tenantId,
          ruleId: c.ruleId || c.rule_id,
          conflictType: c.conflictType || c.conflict_type,
          severity: c.severity,
          status: c.status,
          entityType: c.entityType || c.entity_type,
          entityId: c.entityId || c.entity_id,
          entityName: c.entityName || c.entity_name || c.entity,
          title: c.title,
          subtitle: c.subtitle,
          description: c.description,
          explanation: c.explanation,
          observationCount: c.observationCount || c.observation_count || 1,
          detectedAt: c.detectedAt || c.detected_at,
          lastObservedAt: c.lastObservedAt || c.last_observed_at,
          assignedOwner: c.assignedOwner || c.assigned_owner || 'Unassigned',
          riskScore: c.riskScore ?? c.risk,
          risk: c.riskScore ?? c.risk,
          riskLevel: c.riskLevel,
          priority: c.priority,
          priorityRank: c.priorityRank,
          properties: c.properties
        }));

        await storageService.set(`tenant:${tenantId}:reconciliation_snapshot`, {
          runId: runRecord.runId,
          updatedAt: resultPayload.timestamp,
          latestRun: snapshotRun,
          metrics: resultPayload.metrics,
          conflicts: compactConflicts
        });
      } catch (snapErr) {
        // Non-fatal: Neon DB is primary persistence
      }

      return resultPayload;
    } catch (err) {
      if (runRecord) {
        await reconciliationRunService.failRun(tenantId, runRecord.runId, err);
      }
      throw err;
    } finally {
      reconciliationRunService.releaseLock(tenantId);
    }
  },

  /**
   * Hydrate tenant conflicts from Neon Postgres (or Forge KVS fallback snapshot) when memory is cold
   */
  async hydrateTenantConflictsFromStore(tenantId = 'default-tenant') {
    await initDbSchema();
    let loaded = 0;

    // 1. Primary: Neon Postgres `detected_conflicts`
    try {
      const res = await db.query(
        `SELECT conflict_id, tenant_id, fingerprint, rule_id, rule_version, conflict_category, entity_type,
                canonical_entity_id, related_entities, title, description, severity, status, affected_sources,
                evidence, detected_at, last_observed_at, observation_count, assigned_owner, reconciliation_run_id
         FROM detected_conflicts
         WHERE tenant_id = $1
         ORDER BY CASE severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END, last_observed_at DESC`,
        [tenantId]
      );
      if (res?.rows && res.rows.length > 0) {
        for (const r of res.rows) {
          const confObj = {
            conflictId: r.conflict_id,
            tenantId: r.tenant_id,
            fingerprint: r.fingerprint,
            ruleId: r.rule_id,
            ruleVersion: r.rule_version,
            conflictCategory: r.conflict_category,
            entityType: r.entity_type,
            canonicalEntityId: r.canonical_entity_id,
            relatedEntities: parseJsonField(r.related_entities, []),
            title: r.title,
            description: r.description,
            severity: r.severity,
            status: r.status,
            affectedSources: parseJsonField(r.affected_sources, []),
            evidence: parseJsonField(r.evidence, []),
            detectedAt: r.detected_at,
            lastObservedAt: r.last_observed_at,
            observationCount: r.observation_count || 1,
            assignedOwner: r.assigned_owner || 'Unassigned',
            reconciliationRunId: r.reconciliation_run_id
          };
          db.memoryTables.detected_conflicts.set(`${tenantId}:${confObj.conflictId}`, confObj);
          loaded++;
        }
      }
    } catch (e) {}

    // 2. Secondary fallback: Forge KVS durable snapshot (only if DB returned 0 rows)
    if (loaded === 0) {
      try {
        const snap = await storageService.get(`tenant:${tenantId}:reconciliation_snapshot`);
        if (snap && Array.isArray(snap.conflicts) && snap.conflicts.length > 0) {
          for (const c of snap.conflicts) {
            const cId = c.conflictId || c.conflict_id;
            if (!cId) continue;
            db.memoryTables.detected_conflicts.set(`${tenantId}:${cId}`, { ...c, conflictId: cId, tenantId });
            loaded++;
          }
        }
        if (snap?.latestRun && snap.latestRun.runId) {
          db.memoryTables.reconciliation_runs.set(`${tenantId}:${snap.latestRun.runId}`, snap.latestRun);
        }
      } catch (e) {}
    }

    return loaded;
  },

  /**
   * Collect all exception/conflict IDs that are already in Remediation (non-cancelled remediation_plans)
   * so they are no longer displayed in active Exceptions or Reconciliation Conflicts.
   */
  async getRemediationExceptionIds(tenantId = 'default-tenant') {
    const inRemediation = new Set();

    for (const plan of db.memoryTables.remediation_plans.values()) {
      const pTenant = plan.tenant_id || plan.tenantId;
      const pExcId = plan.exception_id || plan.exceptionId;
      const pStatus = String(plan.status || '').toUpperCase();
      if (pTenant === tenantId && pExcId && pStatus !== 'CANCELLED') {
        inRemediation.add(pExcId);
      }
    }

    try {
      const res = await db.query(
        `SELECT exception_id, status FROM remediation_plans WHERE tenant_id = $1`,
        [tenantId]
      );
      if (res?.rows && res.rows.length > 0) {
        for (const r of res.rows) {
          const pStatus = String(r.status || '').toUpperCase();
          if (r.exception_id && pStatus !== 'CANCELLED') {
            inRemediation.add(r.exception_id);
          }
        }
      }
    } catch (e) {}

    return inRemediation;
  },

  /**
   * Get all active conflicts (OPEN, ACKNOWLEDGED, INVESTIGATING, REOPENED)
   * Excludes conflicts that have already been moved into Remediation unless includeInRemediation is true.
   */
  async getActiveConflicts(tenantId = 'default-tenant', options = {}) {
    const { includeInRemediation = false } = options || {};
    const collectActive = () => {
      const list = [];
      let hasAny = false;
      for (const conf of db.memoryTables.detected_conflicts.values()) {
        if (conf.tenant_id === tenantId || conf.tenantId === tenantId) {
          hasAny = true;
          if (conf.status !== CONFLICT_STATUS.RESOLVED &&
              conf.status !== CONFLICT_STATUS.FALSE_POSITIVE) {
            conf.conflictId = conf.conflictId || conf.conflict_id;
            conf.tenantId = conf.tenantId || conf.tenant_id;
            conf.ruleId = conf.ruleId || conf.rule_id;
            conf.observationCount = conf.observationCount !== undefined ? conf.observationCount : (conf.observation_count || 1);
            conf.lastObservedAt = conf.lastObservedAt || conf.last_observed_at;
            conf.detectedAt = conf.detectedAt || conf.detected_at;
            conf.assignedOwner = conf.assignedOwner || conf.assigned_owner || 'Unassigned';
            list.push(conf);
          }
        }
      }
      return { list, hasAny };
    };

    let { list, hasAny } = collectActive();
    if (!hasAny) {
      await this.hydrateTenantConflictsFromStore(tenantId);
      ({ list } = collectActive());
    }

    if (!includeInRemediation && list.length > 0) {
      const inRemediationIds = await this.getRemediationExceptionIds(tenantId);
      if (inRemediationIds.size > 0) {
        list = list.filter(c => !inRemediationIds.has(c.conflictId || c.conflict_id));
      }
    }

    return list;
  },

  /**
   * Filter conflicts with pagination and search (reads strictly from database / hydrated store, never re-runs sync)
   */
  async getConflicts(tenantId = 'default-tenant', filters = {}) {
    const {
      severity,
      category,
      source,
      status,
      entityType,
      search,
      includeInRemediation = false,
      limit = 100,
      offset = 0
    } = filters;

    const collectAll = () => {
      const items = [];
      for (const conf of db.memoryTables.detected_conflicts.values()) {
        if (conf.tenant_id === tenantId || conf.tenantId === tenantId) {
          items.push(conf);
        }
      }
      return items;
    };

    let all = collectAll();
    if (all.length === 0) {
      await this.hydrateTenantConflictsFromStore(tenantId);
      all = collectAll();
    }

    const inRemediationIds = includeInRemediation
      ? new Set()
      : await this.getRemediationExceptionIds(tenantId);

    // Apply Filters
    let filtered = all.filter(c => {
      const cId = c.conflictId || c.conflict_id;
      if (!includeInRemediation && inRemediationIds.has(cId)) return false;

      const cStatus = c.status;
      const cSeverity = c.severity;
      const cCategory = c.conflictCategory || c.conflict_category;
      const cEntityType = c.entityType || c.entity_type;
      const cSources = c.affectedSources || c.affected_sources || [];

      if (severity && severity !== 'all' && cSeverity !== severity) return false;
      if (category && category !== 'all' && cCategory !== category) return false;
      if (entityType && entityType !== 'all' && cEntityType !== entityType) return false;
      if (status && status !== 'all') {
        if (status === 'active') {
          if (cStatus === 'RESOLVED' || cStatus === 'FALSE_POSITIVE') return false;
        } else if (cStatus !== status) {
          return false;
        }
      }
      if (source && source !== 'all') {
        const matchSource = cSources.some(s => String(s).toUpperCase() === String(source).toUpperCase());
        if (!matchSource) return false;
      }
      if (search && search.trim()) {
        const query = search.toLowerCase().trim();
        const titleMatch = (c.title || '').toLowerCase().includes(query);
        const descMatch = (c.description || '').toLowerCase().includes(query);
        const idMatch = (c.conflictId || c.conflict_id || '').toLowerCase().includes(query);
        const ruleMatch = (c.ruleId || c.rule_id || '').toLowerCase().includes(query);
        if (!titleMatch && !descMatch && !idMatch && !ruleMatch) return false;
      }
      return true;
    });

    // Enrich with Phase 3 Risk & AI intelligence BEFORE sorting so we prioritize by Severity -> Risk Score
    const tenantConfig = await riskRepository.getTenantRiskConfig(tenantId);
    const [riskMap, analysisMap] = await Promise.all([
      riskRepository.getRiskScoresMap(tenantId),
      analysisRepository.getAnalysesMap(tenantId)
    ]);

    const missingScoresToSave = [];
    const enrichedAll = filtered.map((c) => {
      const cId = c.conflictId || c.conflict_id || c.id;
      let riskRecord = riskMap.get(cId) || db.memoryTables.exception_risk_scores.get(`${tenantId}:${cId}`);
      if (!riskRecord) {
        riskRecord = riskScoringEngine.calculateRiskScore(c, c.evidence || [], tenantConfig);
        db.memoryTables.exception_risk_scores.set(`${tenantId}:${cId}`, riskRecord);
        missingScoresToSave.push(riskRecord);
      }
      const priority = prioritizationEngine.calculatePriority(c, riskRecord);
      const aiAnalysis = analysisMap.get(cId) || db.memoryTables.exception_ai_analyses.get(`${tenantId}:${cId}`) || null;

      // Resilient JSM link resolution across direct key, display ID, remediation plan, and stored conflict attributes
      const displayId = (cId && String(cId).startsWith('conf-')) ? `NX-${cId.substring(5, 9).toUpperCase()}` : cId;
      const jsmLink = db.memoryTables.jsm_issue_links?.get(`${tenantId}:${cId}`) ||
                      (displayId ? db.memoryTables.jsm_issue_links?.get(`${tenantId}:${displayId}`) : null);

      let resolvedJsmKey = jsmLink?.external_issue_key || jsmLink?.externalIssueKey || null;
      let resolvedJsmUrl = jsmLink?.external_issue_url || jsmLink?.externalIssueUrl || null;

      if (!resolvedJsmKey) {
        const plan = db.memoryTables.remediation_plans?.get(`${tenantId}:${cId}`) ||
                     (displayId ? db.memoryTables.remediation_plans?.get(`${tenantId}:${displayId}`) : null) ||
                     (displayId ? db.memoryTables.remediation_plans?.get(`${tenantId}:REM-${displayId}`) : null);
        if (plan?.jsmIssueKey) {
          resolvedJsmKey = plan.jsmIssueKey;
          resolvedJsmUrl = plan.jsmIssueUrl || (plan.jsmIssueKey ? `https://your-domain.atlassian.net/browse/${plan.jsmIssueKey}` : null);
        }
      }

      if (!resolvedJsmKey) {
        resolvedJsmKey = c.linkedIssue || c.linked_issue || c.jsmIssueKey || c.externalIssueKey || null;
        resolvedJsmUrl = c.linkedIssueUrl || c.linked_issue_url || c.jsmIssueUrl || null;
      }

      return {
        ...c,
        assignedOwner: c.assignedOwner || c.assigned_owner || 'Unassigned',
        riskScore: riskRecord.score,
        riskLevel: riskRecord.riskLevel,
        riskConfidence: riskRecord.confidence,
        isProvisionalRisk: riskRecord.isProvisional,
        factorScores: riskRecord.factorScores,
        priority: priority.priority,
        priorityRank: priority.rank,
        priorityRationale: priority.rationale,
        hasAIAnalysis: !!aiAnalysis && aiAnalysis.analysisStatus === 'COMPLETED',
        aiAnalysisStatus: aiAnalysis ? aiAnalysis.analysisStatus : 'NONE',
        aiSummary: aiAnalysis?.summary || null,
        linkedIssue: resolvedJsmKey,
        linked_issue: resolvedJsmKey,
        jsmIssueKey: resolvedJsmKey,
        externalIssueKey: resolvedJsmKey,
        linkedIssueUrl: resolvedJsmUrl,
        jsmIssueUrl: resolvedJsmUrl
      };
    });

    // Prioritize strictly by Severity level first (CRITICAL > HIGH > MEDIUM > LOW), then by Risk Score descending
    const SEVERITY_ORDER = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
    enrichedAll.sort((a, b) => {
      const sevDiff = (SEVERITY_ORDER[String(b.severity || 'LOW').toUpperCase()] || 0) -
                      (SEVERITY_ORDER[String(a.severity || 'LOW').toUpperCase()] || 0);
      if (sevDiff !== 0) return sevDiff;
      const riskDiff = (Number(b.riskScore) || 0) - (Number(a.riskScore) || 0);
      if (riskDiff !== 0) return riskDiff;
      return new Date(b.lastObservedAt || b.last_observed_at || 0) - new Date(a.lastObservedAt || a.last_observed_at || 0);
    });

    const total = enrichedAll.length;
    const enriched = enrichedAll.slice(offset, offset + limit);

    if (missingScoresToSave.length > 0) {
      await riskRepository.saveRiskScoresBatch(tenantId, missingScoresToSave).catch(e => console.warn('Missing risk score save notice:', e.message));
    }

    return {
      conflicts: enriched,
      total,
      limit,
      offset
    };
  },

  /**
   * Get detailed conflict record with side-by-side evidence, provenance, and audit timeline
   */
  async getConflictDetail(tenantId = 'default-tenant', conflictId) {
    if (!conflictId) return null;

    const cleanId = String(conflictId).trim();
    const isConf = cleanId.startsWith('conf-');
    const isNx = cleanId.startsWith('NX-');
    const isRem = cleanId.startsWith('REM-');
    const pureId = isRem ? cleanId.replace('REM-', '') : cleanId;
    const hex = pureId.startsWith('NX-')
      ? pureId.substring(3).toLowerCase()
      : (pureId.startsWith('conf-') ? pureId.substring(5, 9).toLowerCase() : null);

    const matchesConflict = (conf) => {
      const cTenant = conf.tenant_id || conf.tenantId;
      if (cTenant !== tenantId) return false;
      const cId = conf.conflict_id || conf.conflictId || '';
      const cDisplay = (cId && String(cId).startsWith('conf-')) ? `NX-${cId.substring(5, 9).toUpperCase()}` : cId;
      return (
        cId === cleanId ||
        cId === pureId ||
        cDisplay === cleanId ||
        cDisplay === pureId ||
        (hex && cId.toLowerCase().includes(hex)) ||
        (hex && cDisplay.toLowerCase().includes(hex))
      );
    };

    let conflict = null;
    for (const conf of db.memoryTables.detected_conflicts.values()) {
      if (matchesConflict(conf)) {
        conflict = conf;
        break;
      }
    }

    if (!conflict) {
      await this.hydrateTenantConflictsFromStore(tenantId);
      for (const conf of db.memoryTables.detected_conflicts.values()) {
        if (matchesConflict(conf)) {
          conflict = conf;
          break;
        }
      }
    }

    if (!conflict) {
      try {
        const searchPattern = hex ? `%${hex}%` : cleanId;
        const res = await db.query(
          `SELECT * FROM detected_conflicts WHERE tenant_id = $1 AND (conflict_id = $2 OR conflict_id ILIKE $3) LIMIT 1`,
          [tenantId, cleanId, searchPattern]
        );
        if (res?.rows && res.rows.length > 0) conflict = res.rows[0];
      } catch (e) {}
    }

    if (!conflict) {
      try {
        const snap = await storageService.get(`tenant:${tenantId}:reconciliation_snapshot`);
        if (snap && Array.isArray(snap.conflicts)) {
          conflict = snap.conflicts.find(matchesConflict) || null;
          if (conflict) {
            const resolvedId = conflict.conflictId || conflict.conflict_id || cleanId;
            db.memoryTables.detected_conflicts.set(`${tenantId}:${resolvedId}`, conflict);
          }
        }
      } catch (e) {}
    }

    if (!conflict) return null;

    const targetConflictId = conflict.conflict_id || conflict.conflictId || conflictId;

    // Load full evidence
    const evidence = [];
    for (const ev of db.memoryTables.conflict_evidence.values()) {
      const evTenant = ev.tenant_id || ev.tenantId;
      const evId = ev.conflict_id || ev.conflictId;
      if (evTenant === tenantId && (evId === targetConflictId || evId === conflictId || (hex && String(evId).toLowerCase().includes(hex)))) {
        evidence.push(ev);
      }
    }

    // Load history
    const history = await conflictLifecycleService.getConflictHistory(tenantId, targetConflictId);

    // Load authority rule applied
    const authConfig = await authorityService.getAuthorityConfig(tenantId);

    // Phase 3: Load Risk Score & AI Analysis
    const tenantConfig = await riskRepository.getTenantRiskConfig(tenantId);
    let riskScore = await riskRepository.getRiskScore(tenantId, targetConflictId);
    if (!riskScore) {
      riskScore = riskScoringEngine.calculateRiskScore(conflict, evidence, tenantConfig);
      await riskRepository.saveRiskScore(tenantId, riskScore);
    }
    const priority = prioritizationEngine.calculatePriority(conflict, riskScore);
    const aiAnalysis = await analysisRepository.getAnalysis(tenantId, targetConflictId);
    const analysisJob = await analysisRepository.getJobByException(tenantId, targetConflictId);
    const jsmLink = await jsmIssueService.getLinkedIssue(tenantId, conflictId);
    const resolvedJsmKey = jsmLink?.externalIssueKey || jsmLink?.external_issue_key || conflict.linkedIssue || conflict.linked_issue || conflict.jsmIssueKey || null;
    const resolvedJsmUrl = jsmLink?.externalIssueUrl || jsmLink?.external_issue_url || conflict.linkedIssueUrl || conflict.jsmIssueUrl || null;

    return {
      conflict: {
        ...conflict,
        linkedIssue: resolvedJsmKey,
        linked_issue: resolvedJsmKey,
        jsmIssueKey: resolvedJsmKey,
        externalIssueKey: resolvedJsmKey,
        linkedIssueUrl: resolvedJsmUrl,
        jsmIssueUrl: resolvedJsmUrl
      },
      linkedJsmIssue: resolvedJsmKey,
      evidence: evidence.length > 0 ? evidence : (conflict.evidence || []),
      history,
      authorityConfig: authConfig[conflict.entityType || conflict.entity_type] || {},
      riskScore,
      priority,
      aiAnalysis,
      analysisJob
    };
  },

  /**
   * Get high-level summary metrics for Exception Center
   */
  async getMetrics(tenantId = 'default-tenant') {
    const active = await this.getActiveConflicts(tenantId);
    const latestRun = await reconciliationRunService.getLatestRun(tenantId);

    const all = [];
    for (const conf of db.memoryTables.detected_conflicts.values()) {
      if (conf.tenant_id === tenantId || conf.tenantId === tenantId) {
        all.push(conf);
      }
    }

    // Determine total entities evaluated and timestamps strictly from latest persisted run for THIS tenant
    let entitiesEvaluated = 0;
    let durationSec = 0;
    let lastRunTime = 'Not run yet';
    let lastRunRelative = 'Never';

    if (latestRun) {
      entitiesEvaluated = latestRun.entitiesEvaluated || latestRun.summary?.entitiesEvaluated || 0;
      const startMs = new Date(latestRun.startedAt || latestRun.started_at || Date.now()).getTime();
      const endMs = new Date(latestRun.completedAt || latestRun.completed_at || Date.now()).getTime();
      durationSec = latestRun.durationSec || latestRun.summary?.durationSec || Math.max(1, Math.round((endMs - startMs) / 1000));

      const runDate = new Date(latestRun.completedAt || latestRun.startedAt || Date.now());
      const isToday = runDate.toDateString() === new Date().toDateString();
      const timeStr = runDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      lastRunTime = `${isToday ? 'Today, ' : ''}${timeStr}`;

      const diffMin = Math.floor((Date.now() - runDate.getTime()) / 60000);
      if (diffMin < 1) {
        lastRunRelative = 'Just now';
      } else if (diffMin < 60) {
        lastRunRelative = `${diffMin}m`;
      } else {
        const diffHours = Math.floor(diffMin / 60);
        lastRunRelative = `${diffHours}h`;
      }
    }

    let criticalRiskCount = 0;
    let highRiskCount = 0;
    let mediumRiskCount = 0;
    let lowRiskCount = 0;
    let p0Count = 0;
    let p1Count = 0;
    let p2Count = 0;
    let p3Count = 0;
    let aiAnalyzedCount = 0;

    const [riskMap, analysisMap] = await Promise.all([
      riskRepository.getRiskScoresMap(tenantId),
      analysisRepository.getAnalysesMap(tenantId)
    ]);

    for (const c of active) {
      const cId = c.conflictId || c.conflict_id || c.id;
      const risk = riskMap.get(cId) || db.memoryTables.exception_risk_scores.get(`${tenantId}:${cId}`);
      const score = risk ? risk.score : (c.severity === 'CRITICAL' ? 85 : c.severity === 'HIGH' ? 70 : 45);
      const riskLvl = risk ? risk.riskLevel : (score >= 80 ? 'CRITICAL' : score >= 60 ? 'HIGH' : score >= 30 ? 'MEDIUM' : 'LOW');
      if (riskLvl === 'CRITICAL') criticalRiskCount++;
      else if (riskLvl === 'HIGH') highRiskCount++;
      else if (riskLvl === 'MEDIUM') mediumRiskCount++;
      else lowRiskCount++;

      const p = prioritizationEngine.calculatePriority(c, risk || { score });
      if (p.priority === 'P0') p0Count++;
      else if (p.priority === 'P1') p1Count++;
      else if (p.priority === 'P2') p2Count++;
      else p3Count++;

      const ai = analysisMap.get(cId) || db.memoryTables.exception_ai_analyses.get(`${tenantId}:${cId}`);
      if (ai && ai.analysisStatus === 'COMPLETED') aiAnalyzedCount++;
    }

    const resolvedConflictsCount = all.filter(c => {
      const s = String(c.status || '').toUpperCase();
      return s === 'RESOLVED';
    }).length;
    const falsePositiveCount = all.filter(c => {
      const s = String(c.status || '').toUpperCase();
      return s === 'FALSE_POSITIVE';
    }).length;
    const totalConflictsCount = all.length;
    const effectiveTotal = active.length + resolvedConflictsCount;
    const computedResolutionRate = effectiveTotal > 0
      ? Number(((resolvedConflictsCount / effectiveTotal) * 100).toFixed(1))
      : (active.length === 0 ? 100 : 0);

    const metrics = {
      entitiesEvaluated,
      duration: `${durationSec}s`,
      durationSec,
      lastRunTime,
      lastRunRelative,
      lastRunTimestamp: latestRun?.completedAt || latestRun?.startedAt || new Date().toISOString(),
      totalActive: active.length,
      totalActiveConflicts: active.length,
      critical: active.filter(c => c.severity === 'CRITICAL').length,
      high: active.filter(c => c.severity === 'HIGH').length,
      medium: active.filter(c => c.severity === 'MEDIUM').length,
      low: active.filter(c => c.severity === 'LOW').length,
      newToday: active.filter(c => {
        const det = new Date(c.detectedAt || c.detected_at).getTime();
        return (Date.now() - det) < (24 * 60 * 60 * 1000);
      }).length,
      byStatus: {
        OPEN: all.filter(c => String(c.status || '').toUpperCase() === 'OPEN').length,
        INVESTIGATING: all.filter(c => String(c.status || '').toUpperCase() === 'INVESTIGATING').length,
        ACKNOWLEDGED: all.filter(c => String(c.status || '').toUpperCase() === 'ACKNOWLEDGED').length,
        RESOLVED: all.filter(c => String(c.status || '').toUpperCase() === 'RESOLVED').length,
        FALSE_POSITIVE: all.filter(c => String(c.status || '').toUpperCase() === 'FALSE_POSITIVE').length
      },
      totalConflicts: totalConflictsCount,
      resolvedCount: resolvedConflictsCount,
      resolutionRate: computedResolutionRate,
      bySource: {
        BAMBOOHR: active.filter(c => (c.affectedSources || c.affected_sources || []).some(s => s.includes('BAMBOO'))).length,
        GOOGLE_CLOUD_IDENTITY: active.filter(c => (c.affectedSources || c.affected_sources || []).some(s => s.includes('GOOGLE'))).length,
        MIRADORE: active.filter(c => (c.affectedSources || c.affected_sources || []).some(s => s.includes('MIRADORE'))).length,
        JIRA_ASSETS: active.filter(c => (c.affectedSources || c.affected_sources || []).some(s => s.includes('ASSET'))).length,
        JSM: active.filter(c => (c.affectedSources || c.affected_sources || []).some(s => s.includes('JSM'))).length
      },
      byCategory: {},
      latestRun,
      // Phase 3 Metrics
      criticalRiskCount,
      highRiskCount,
      mediumRiskCount,
      lowRiskCount,
      byPriority: {
        P0: p0Count,
        P1: p1Count,
        P2: p2Count,
        P3: p3Count
      },
      byRiskLevel: {
        CRITICAL: criticalRiskCount,
        HIGH: highRiskCount,
        MEDIUM: mediumRiskCount,
        LOW: lowRiskCount
      },
      aiCoverageRate: active.length > 0 ? Number(((aiAnalyzedCount / active.length) * 100).toFixed(1)) : 100,
      aiAnalyzedCount,
      aiReconciliationSummary: latestRun?.summary?.aiSummary || null
    };

    for (const c of active) {
      const cat = c.conflictCategory || c.conflict_category;
      metrics.byCategory[cat] = (metrics.byCategory[cat] || 0) + 1;
    }

    return metrics;
  }
};

