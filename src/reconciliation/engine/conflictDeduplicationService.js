/**
 * Conflict Deduplication Service
 * Generates deterministic cryptographic fingerprints to prevent duplicate exceptions,
 * track ongoing conflict observations, and safely handle reopening resolved issues.
 */
import crypto from 'crypto';
import { db } from '../../services/db.js';
import { CONFLICT_STATUS } from './conflictClassificationService.js';
import { conflictLifecycleService } from '../services/conflictLifecycleService.js';

// In-flight deduplication mutex to serialize concurrent detections of the same fingerprint
const inFlightDedupLocks = new Map();

export const conflictDeduplicationService = {
  /**
   * Compute deterministic SHA-256 fingerprint for a conflict
   */
  generateFingerprint({
    tenantId = 'default-tenant',
    ruleId,
    canonicalEntityId,
    relatedEntities = [],
    relevantAttribute = ''
  }) {
    const sortedRelatedIds = (relatedEntities || [])
      .map(r => (typeof r === 'string' ? r : r.id || r.canonicalId))
      .filter(Boolean)
      .sort()
      .join(',');

    const rawSignature = [
      tenantId,
      ruleId,
      canonicalEntityId,
      sortedRelatedIds,
      String(relevantAttribute).toLowerCase().trim()
    ].join('::');

    return crypto.createHash('sha256').update(rawSignature).digest('hex');
  },

  /**
   * Preload all existing conflicts for a tenant from Neon Postgres in 1 query
   * so deduplication does zero per-conflict SELECT queries.
   */
  async preloadTenantConflicts(tenantId) {
    try {
      const res = await db.query(
        `SELECT conflict_id, tenant_id, fingerprint, rule_id, rule_version, conflict_category, entity_type, canonical_entity_id,
                related_entities, title, description, severity, status, affected_sources, evidence, detected_at,
                last_observed_at, observation_count, resolved_at, resolution_reason, assigned_owner, reconciliation_run_id
         FROM detected_conflicts
         WHERE tenant_id = $1`,
        [tenantId]
      );
      if (res?.rows && res.rows.length > 0) {
        for (const r of res.rows) {
          const key = `${tenantId}:${r.conflict_id}`;
          if (!db.memoryTables.detected_conflicts.has(key)) {
            db.memoryTables.detected_conflicts.set(key, {
              conflictId: r.conflict_id,
              tenantId: r.tenant_id,
              fingerprint: r.fingerprint,
              ruleId: r.rule_id,
              ruleVersion: r.rule_version,
              conflictCategory: r.conflict_category,
              entityType: r.entity_type,
              canonicalEntityId: r.canonical_entity_id,
              relatedEntities: typeof r.related_entities === 'string' ? JSON.parse(r.related_entities) : (r.related_entities || []),
              title: r.title,
              description: r.description,
              severity: r.severity,
              status: r.status,
              affectedSources: typeof r.affected_sources === 'string' ? JSON.parse(r.affected_sources) : (r.affected_sources || []),
              evidence: typeof r.evidence === 'string' ? JSON.parse(r.evidence) : (r.evidence || []),
              detectedAt: r.detected_at,
              lastObservedAt: r.last_observed_at,
              observationCount: r.observation_count || 1,
              resolvedAt: r.resolved_at,
              resolutionReason: r.resolution_reason,
              assignedOwner: r.assigned_owner || 'Unassigned',
              reconciliationRunId: r.reconciliation_run_id
            });
          }
        }
      }
    } catch (e) {}
  },

  /**
   * Batch upsert all detected/updated/reopened conflicts to Neon Postgres in 1-2 bulkQuery calls
   */
  async flushConflictsBatch(tenantId, conflicts = []) {
    if (!Array.isArray(conflicts) || conflicts.length === 0 || typeof db.bulkQuery !== 'function') return;
    const dedup = new Map();
    const now = new Date().toISOString();

    for (const c of conflicts) {
      const cId = c.conflictId || c.conflict_id;
      if (!cId) continue;
      dedup.set(`${tenantId}:${cId}`, [
        cId,
        tenantId,
        c.fingerprint || '',
        c.ruleId || c.rule_id || 'RECON',
        c.ruleVersion || c.rule_version || 1,
        c.conflictCategory || c.conflict_category || 'DATA_CONSISTENCY',
        c.entityType || c.entity_type || 'EMPLOYEE',
        c.canonicalEntityId || c.canonical_entity_id || 'unknown',
        JSON.stringify(c.relatedEntities || c.related_entities || []),
        c.title || 'Detected Discrepancy',
        c.description || '',
        c.severity || 'MEDIUM',
        c.status || CONFLICT_STATUS.OPEN,
        JSON.stringify(c.affectedSources || c.affected_sources || []),
        JSON.stringify(c.evidence || []),
        c.detectedAt || c.detected_at || now,
        c.lastObservedAt || c.last_observed_at || now,
        c.observationCount || c.observation_count || 1,
        c.resolvedAt || c.resolved_at || null,
        c.resolutionReason || c.resolution_reason || null,
        c.assignedOwner || c.assigned_owner || 'Unassigned',
        c.reconciliationRunId || c.reconciliation_run_id || null,
        c.createdAt || c.detectedAt || now,
        now
      ]);
    }

    const tuples = Array.from(dedup.values());
    try {
      await db.bulkQuery(
        `INSERT INTO detected_conflicts (conflict_id, tenant_id, fingerprint, rule_id, rule_version, conflict_category, entity_type, canonical_entity_id, related_entities, title, description, severity, status, affected_sources, evidence, detected_at, last_observed_at, observation_count, resolved_at, resolution_reason, assigned_owner, reconciliation_run_id, created_at, updated_at) VALUES`,
        tuples,
        (b) => `($${b}, $${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9}, $${b + 10}, $${b + 11}, $${b + 12}, $${b + 13}, $${b + 14}, $${b + 15}, $${b + 16}, $${b + 17}, $${b + 18}, $${b + 19}, $${b + 20}, $${b + 21}, $${b + 22}, $${b + 23})`,
        `ON CONFLICT (tenant_id, conflict_id) DO UPDATE SET
          title = EXCLUDED.title,
          description = EXCLUDED.description,
          severity = EXCLUDED.severity,
          status = EXCLUDED.status,
          affected_sources = EXCLUDED.affected_sources,
          evidence = EXCLUDED.evidence,
          last_observed_at = EXCLUDED.last_observed_at,
          observation_count = EXCLUDED.observation_count,
          resolved_at = EXCLUDED.resolved_at,
          resolution_reason = EXCLUDED.resolution_reason,
          reconciliation_run_id = EXCLUDED.reconciliation_run_id,
          updated_at = EXCLUDED.updated_at`,
        35
      );
    } catch (e) {
      console.warn('[ConflictDedup] Batch flush notice:', e.message);
    }
  },

  /**
   * Find existing active or historical conflict matching this fingerprint
   */
  async findExistingConflict(tenantId, fingerprint, skipDbLookup = false) {
    // 1. Check in-memory table
    for (const conf of db.memoryTables.detected_conflicts.values()) {
      if ((conf.tenant_id === tenantId || conf.tenantId === tenantId) && conf.fingerprint === fingerprint) {
        conf.conflictId = conf.conflictId || conf.conflict_id;
        conf.tenantId = conf.tenantId || conf.tenant_id;
        conf.ruleId = conf.ruleId || conf.rule_id;
        conf.canonicalEntityId = conf.canonicalEntityId || conf.canonical_entity_id;
        conf.conflictCategory = conf.conflictCategory || conf.conflict_category;
        conf.entityType = conf.entityType || conf.entity_type;
        return conf;
      }
    }

    if (skipDbLookup) return null;

    // 2. Check PostgreSQL
    try {
      const res = await db.query(
        `SELECT conflict_id, tenant_id, fingerprint, rule_id, conflict_category, entity_type, canonical_entity_id,
                related_entities, title, description, severity, status, affected_sources, evidence, detected_at,
                last_observed_at, observation_count, resolved_at, resolution_reason, assigned_owner, reconciliation_run_id
         FROM detected_conflicts
         WHERE tenant_id = $1 AND fingerprint = $2
         LIMIT 1`,
        [tenantId, fingerprint]
      );
      if (res.rows && res.rows.length > 0) {
        const r = res.rows[0];
        return {
          conflictId: r.conflict_id,
          tenantId: r.tenant_id,
          fingerprint: r.fingerprint,
          ruleId: r.rule_id,
          conflictCategory: r.conflict_category,
          entityType: r.entity_type,
          canonicalEntityId: r.canonical_entity_id,
          relatedEntities: r.related_entities,
          title: r.title,
          description: r.description,
          severity: r.severity,
          status: r.status,
          affectedSources: r.affected_sources,
          evidence: r.evidence,
          detectedAt: r.detected_at,
          lastObservedAt: r.last_observed_at,
          observationCount: r.observation_count,
          resolvedAt: r.resolved_at,
          resolutionReason: r.resolution_reason,
          assignedOwner: r.assigned_owner,
          reconciliationRunId: r.reconciliation_run_id
        };
      }
    } catch (e) {}

    return null;
  },

  /**
   * Process a newly detected conflict through deduplication:
   * - If new: registers fingerprint & creates OPEN conflict
   * - If existing OPEN/ACKNOWLEDGED/INVESTIGATING: updates lastObservedAt & observationCount
   * - If existing RESOLVED/FALSE_POSITIVE: reopens as REOPENED
   */
  async deduplicateAndPersist(tenantId, newConflictCandidate, runId = null, options = {}) {
    const fingerprint = newConflictCandidate.fingerprint || this.generateFingerprint({
      tenantId,
      ruleId: newConflictCandidate.ruleId,
      canonicalEntityId: newConflictCandidate.canonicalEntityId,
      relatedEntities: newConflictCandidate.relatedEntities,
      relevantAttribute: newConflictCandidate.evidence?.[0]?.attribute || ''
    });

    newConflictCandidate.fingerprint = fingerprint;
    const lockKey = `${tenantId}:${fingerprint}`;

    // Concurrency guard: await active deduplication for the exact same fingerprint
    while (inFlightDedupLocks.has(lockKey)) {
      await inFlightDedupLocks.get(lockKey);
    }

    let releaseLock;
    const lockPromise = new Promise(resolve => { releaseLock = resolve; });
    inFlightDedupLocks.set(lockKey, lockPromise);

    try {
      return await this._deduplicateAndPersistInternal(tenantId, newConflictCandidate, runId, options);
    } finally {
      inFlightDedupLocks.delete(lockKey);
      if (releaseLock) releaseLock();
    }
  },

  async _deduplicateAndPersistInternal(tenantId, newConflictCandidate, runId = null, options = {}) {
    const { batchMode = false } = options;
    const fingerprint = newConflictCandidate.fingerprint;
    const now = new Date().toISOString();

    const existing = await this.findExistingConflict(tenantId, fingerprint, batchMode);

    if (!existing) {
      // BRAND NEW CONFLICT
      newConflictCandidate.reconciliationRunId = runId;
      newConflictCandidate.status = CONFLICT_STATUS.OPEN;
      newConflictCandidate.detectedAt = now;
      newConflictCandidate.lastObservedAt = now;
      newConflictCandidate.observationCount = 1;

      // Save to memory
      db.memoryTables.detected_conflicts.set(`${tenantId}:${newConflictCandidate.conflictId}`, newConflictCandidate);
      db.memoryTables.conflict_fingerprints.set(`${tenantId}:${fingerprint}`, {
        fingerprint,
        tenant_id: tenantId,
        conflict_id: newConflictCandidate.conflictId,
        rule_id: newConflictCandidate.ruleId,
        canonical_entity_id: newConflictCandidate.canonicalEntityId,
        attribute_or_rel: newConflictCandidate.evidence?.[0]?.attribute || '',
        created_at: now,
        updated_at: now
      });

      if (!batchMode) {
        // Save to DB immediately for single-conflict calls
        try {
          await db.query(
            `INSERT INTO detected_conflicts (conflict_id, tenant_id, fingerprint, rule_id, rule_version, conflict_category, entity_type, canonical_entity_id, related_entities, title, description, severity, status, affected_sources, evidence, detected_at, last_observed_at, observation_count, assigned_owner, reconciliation_run_id, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
             ON CONFLICT (tenant_id, conflict_id) DO NOTHING`,
            [
              newConflictCandidate.conflictId,
              tenantId,
              fingerprint,
              newConflictCandidate.ruleId,
              newConflictCandidate.ruleVersion,
              newConflictCandidate.conflictCategory,
              newConflictCandidate.entityType,
              newConflictCandidate.canonicalEntityId,
              JSON.stringify(newConflictCandidate.relatedEntities),
              newConflictCandidate.title,
              newConflictCandidate.description,
              newConflictCandidate.severity,
              newConflictCandidate.status,
              JSON.stringify(newConflictCandidate.affectedSources),
              JSON.stringify(newConflictCandidate.evidence),
              now,
              now,
              1,
              newConflictCandidate.assignedOwner || 'Unassigned',
              runId,
              now,
              now
            ]
          );
        } catch (e) {}
      }

      // Record audit history (in-memory immediately; skip per-row DB insert during batchMode)
      await conflictLifecycleService.recordHistory({
        tenantId,
        conflictId: newConflictCandidate.conflictId,
        action: 'CREATED',
        previousStatus: null,
        newStatus: CONFLICT_STATUS.OPEN,
        actor: 'RECONCILIATION_ENGINE',
        notes: `Initial conflict detection: ${newConflictCandidate.title}`,
        runId,
        skipDbWrite: batchMode
      });

      return {
        action: 'CREATED',
        conflict: newConflictCandidate,
        isNew: true
      };
    }

    // EXISTING CONFLICT: Check status
    existing.conflictId = existing.conflictId || existing.conflict_id;
    existing.tenantId = existing.tenantId || existing.tenant_id;
    existing.ruleId = existing.ruleId || existing.rule_id;
    existing.canonicalEntityId = existing.canonicalEntityId || existing.canonical_entity_id;
    existing.conflictCategory = existing.conflictCategory || existing.conflict_category;
    existing.entityType = existing.entityType || existing.entity_type;

    const isClosed = existing.status === CONFLICT_STATUS.RESOLVED || existing.status === CONFLICT_STATUS.FALSE_POSITIVE;

    if (isClosed) {
      // REOPEN CONFLICT
      const priorStatus = existing.status;
      existing.status = CONFLICT_STATUS.REOPENED;
      existing.lastObservedAt = now;
      existing.observationCount = (existing.observationCount || 1) + 1;
      existing.evidence = newConflictCandidate.evidence;
      existing.reconciliationRunId = runId;
      existing.resolvedAt = null;
      existing.resolutionReason = null;
      existing.updatedAt = now;

      db.memoryTables.detected_conflicts.set(`${tenantId}:${existing.conflictId}`, existing);

      if (!batchMode) {
        try {
          await db.query(
            `UPDATE detected_conflicts
             SET status = $1, last_observed_at = $2, observation_count = observation_count + 1, evidence = $3,
                 resolved_at = NULL, resolution_reason = NULL, reconciliation_run_id = $4, updated_at = $5
             WHERE tenant_id = $6 AND conflict_id = $7`,
            [CONFLICT_STATUS.REOPENED, now, JSON.stringify(newConflictCandidate.evidence), runId, now, tenantId, existing.conflictId]
          );
        } catch (e) {}
      }

      // Record audit history
      await conflictLifecycleService.recordHistory({
        tenantId,
        conflictId: existing.conflictId,
        action: 'REOPENED',
        previousStatus: priorStatus,
        newStatus: CONFLICT_STATUS.REOPENED,
        actor: 'RECONCILIATION_ENGINE',
        notes: `Conflict condition re-detected during reconciliation run ${runId || 'MANUAL'}.`,
        runId,
        skipDbWrite: batchMode
      });

      return {
        action: 'REOPENED',
        conflict: existing,
        isNew: false
      };
    }

    // PERSISTING ACTIVE CONFLICT: Increment observation count & update last_observed_at
    const priorEvidenceStr = JSON.stringify(existing.evidence || []);
    const newEvidenceStr = JSON.stringify(newConflictCandidate.evidence || []);
    const evidenceUpdated = priorEvidenceStr !== newEvidenceStr;

    existing.lastObservedAt = now;
    existing.observationCount = (existing.observationCount || 1) + 1;
    existing.evidence = newConflictCandidate.evidence;
    existing.reconciliationRunId = runId;
    existing.updatedAt = now;

    db.memoryTables.detected_conflicts.set(`${tenantId}:${existing.conflictId}`, existing);

    if (!batchMode) {
      try {
        await db.query(
          `UPDATE detected_conflicts
           SET last_observed_at = $1, observation_count = observation_count + 1, evidence = $2, reconciliation_run_id = $3, updated_at = $4
           WHERE tenant_id = $5 AND conflict_id = $6`,
          [now, JSON.stringify(newConflictCandidate.evidence), runId, now, tenantId, existing.conflictId]
        );
      } catch (e) {}
    }

    if (evidenceUpdated) {
      await conflictLifecycleService.recordHistory({
        tenantId,
        conflictId: existing.conflictId,
        action: 'EVIDENCE_UPDATED',
        previousStatus: existing.status,
        newStatus: existing.status,
        actor: 'RECONCILIATION_ENGINE',
        notes: `Updated evidence observations for persisting conflict.`,
        runId,
        skipDbWrite: batchMode
      });
    }

    return {
      action: 'UPDATED',
      conflict: existing,
      isNew: false
    };
  }
};
