/**
 * Reconciliation Run Management Service
 * Tracks execution lifecycle, concurrency locking, execution metrics, and audit history.
 */
import crypto from 'crypto';
import { db, initDbSchema } from '../../services/db.js';

function parseJsonSafe(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try { return JSON.parse(val); } catch (e) { return fallback; }
  }
  return val;
}

// Tenant run locks to prevent race conditions during concurrent runs
const activeTenantLocks = new Set();

export const RUN_TYPES = {
  FULL: 'FULL',
  INCREMENTAL: 'INCREMENTAL',
  ENTITY_SPECIFIC: 'ENTITY_SPECIFIC',
  RULE_SPECIFIC: 'RULE_SPECIFIC',
  MANUAL: 'MANUAL',
  SCHEDULED: 'SCHEDULED'
};

export const RUN_STATUS = {
  RUNNING: 'RUNNING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED'
};

export const reconciliationRunService = {
  /**
   * Acquire execution lock for a tenant
   */
  acquireLock(tenantId) {
    if (activeTenantLocks.has(tenantId)) {
      return false;
    }
    activeTenantLocks.add(tenantId);
    return true;
  },

  /**
   * Release execution lock
   */
  releaseLock(tenantId) {
    activeTenantLocks.delete(tenantId);
  },

  /**
   * Initialize and record a new reconciliation run
   */
  async startRun(tenantId = 'default-tenant', runType = RUN_TYPES.FULL, options = {}) {
    await initDbSchema();
    const runId = `rec-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();

    const record = {
      runId,
      id: runId,
      tenantId,
      organizationId: tenantId,
      runType,
      status: RUN_STATUS.RUNNING,
      entitiesEvaluated: 0,
      rulesExecuted: 0,
      rulesSkipped: 0,
      conflictsCreated: 0,
      conflictsUpdated: 0,
      conflictsResolved: 0,
      summary: {},
      errors: [],
      startedAt: now,
      completedAt: null
    };

    db.memoryTables.reconciliation_runs.set(`${tenantId}:${runId}`, record);

    try {
      await db.query(
        `INSERT INTO reconciliation_runs (id, organization_id, trigger_type, status, systems_compared, summary, results, started_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (organization_id, id) DO NOTHING`,
        [runId, tenantId, runType, RUN_STATUS.RUNNING, JSON.stringify(['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY', 'MIRADORE', 'JIRA_ASSETS', 'JSM']), JSON.stringify(record.summary), JSON.stringify([]), now]
      );
    } catch (e) { }

    return record;
  },

  /**
   * Mark run as completed with final metrics
   */
  async completeRun(tenantId, runId, stats = {}) {
    const record = db.memoryTables.reconciliation_runs.get(`${tenantId}:${runId}`);
    const now = new Date().toISOString();
    const startMs = new Date(record?.startedAt || now).getTime();
    const durationSec = Math.max(1, Math.round((new Date(now).getTime() - startMs) / 1000));

    const totalRecorded = (stats.totalActiveConflicts || 0) + (stats.conflictsResolved || 0);
    const runResolutionRate = totalRecorded > 0
      ? Number((((stats.conflictsResolved || 0) / totalRecorded) * 100).toFixed(1))
      : 100;

    const summaryObj = {
      entitiesEvaluated: stats.entitiesEvaluated || record?.entitiesEvaluated || 0,
      rulesExecuted: stats.rulesExecuted || record?.rulesExecuted || 0,
      rulesSkipped: stats.rulesSkipped || record?.rulesSkipped || 0,
      conflictsCreated: stats.conflictsCreated || 0,
      conflictsUpdated: stats.conflictsUpdated || 0,
      conflictsResolved: stats.conflictsResolved || 0,
      totalActiveConflicts: stats.totalActiveConflicts || 0,
      totalConflicts: totalRecorded,
      resolutionRate: runResolutionRate,
      durationSec,
      aiSummary: stats.aiSummary || null,
      bySeverity: stats.bySeverity || {},
      byCategory: stats.byCategory || {},
      bySource: stats.bySource || {}
    };

    if (record) {
      record.status = RUN_STATUS.COMPLETED;
      record.completedAt = now;
      record.entitiesEvaluated = summaryObj.entitiesEvaluated;
      record.rulesExecuted = summaryObj.rulesExecuted;
      record.rulesSkipped = summaryObj.rulesSkipped;
      record.conflictsCreated = summaryObj.conflictsCreated;
      record.conflictsUpdated = summaryObj.conflictsUpdated;
      record.conflictsResolved = summaryObj.conflictsResolved;
      record.durationSec = durationSec;
      record.summary = summaryObj;
      record.errors = stats.errors || [];
    }

    try {
      await db.query(
        `UPDATE reconciliation_runs
         SET status = $1, summary = $2, results = $3, completed_at = $4
         WHERE organization_id = $5 AND id = $6`,
        [RUN_STATUS.COMPLETED, JSON.stringify(summaryObj), JSON.stringify([]), now, tenantId, runId]
      );
    } catch (e) { }

    return record;
  },

  /**
   * Mark run as failed with error details
   */
  async failRun(tenantId, runId, error) {
    const record = db.memoryTables.reconciliation_runs.get(`${tenantId}:${runId}`);
    const now = new Date().toISOString();

    if (record) {
      record.status = RUN_STATUS.FAILED;
      record.completedAt = now;
      record.errors.push(typeof error === 'string' ? error : error?.message || 'Unknown error');
    }

    try {
      await db.query(
        `UPDATE reconciliation_runs
         SET status = $1, summary = $2, completed_at = $3
         WHERE organization_id = $4 AND id = $5`,
        [RUN_STATUS.FAILED, JSON.stringify({ error: error?.message || String(error) }), now, tenantId, runId]
      );
    } catch (e) { }

    return record;
  },

  /**
   * Retrieve latest reconciliation run for a tenant (checks memory + Neon Postgres)
   */
  async getLatestRun(tenantId = 'default-tenant') {
    await initDbSchema();
    let latest = null;

    for (const run of db.memoryTables.reconciliation_runs.values()) {
      if ((run.tenantId === tenantId || run.organizationId === tenantId || run.tenant_id === tenantId) && run.status === RUN_STATUS.COMPLETED) {
        if (!latest || new Date(run.startedAt || run.started_at) > new Date(latest.startedAt || latest.started_at)) {
          latest = run;
        }
      }
    }

    if (!latest) {
      try {
        const res = await db.query(
          `SELECT id, organization_id, trigger_type, status, summary, results, started_at, completed_at
           FROM reconciliation_runs
           WHERE organization_id = $1 AND status = 'COMPLETED'
           ORDER BY started_at DESC LIMIT 1`,
          [tenantId]
        );
        if (res.rows && res.rows.length > 0) {
          const r = res.rows[0];
          const summary = parseJsonSafe(r.summary, {});
          latest = {
            runId: r.id,
            id: r.id,
            tenantId: r.organization_id,
            organizationId: r.organization_id,
            runType: r.trigger_type,
            status: r.status,
            entitiesEvaluated: summary.entitiesEvaluated || 0,
            rulesExecuted: summary.rulesExecuted || 0,
            conflictsCreated: summary.conflictsCreated || 0,
            conflictsUpdated: summary.conflictsUpdated || 0,
            conflictsResolved: summary.conflictsResolved || 0,
            durationSec: summary.durationSec || 1,
            summary,
            results: parseJsonSafe(r.results, []),
            startedAt: r.started_at,
            completedAt: r.completed_at
          };
          db.memoryTables.reconciliation_runs.set(`${tenantId}:${latest.runId}`, latest);
        }
      } catch (e) { }
    }

    return latest;
  },

  /**
   * Get historical runs for a tenant (returns latest 5 runs from database + memory)
   */
  async getRunHistory(tenantId = 'default-tenant', limit = 5) {
    await initDbSchema();
    const runMap = new Map();

    // 1. Query persisted runs from Neon Postgres first so cold invocations see real DB history
    try {
      const res = await db.query(
        `SELECT id, organization_id, trigger_type, status, summary, started_at, completed_at
         FROM reconciliation_runs
         WHERE organization_id = $1
         ORDER BY started_at DESC LIMIT $2`,
        [tenantId, limit]
      );
      if (res.rows && res.rows.length > 0) {
        for (const r of res.rows) {
          const summary = parseJsonSafe(r.summary, {});
          const hydrated = {
            runId: r.id,
            id: r.id,
            tenantId: r.organization_id,
            organizationId: r.organization_id,
            runType: r.trigger_type,
            status: r.status,
            entitiesEvaluated: summary.entitiesEvaluated || 0,
            rulesExecuted: summary.rulesExecuted || 0,
            conflictsCreated: summary.conflictsCreated || 0,
            conflictsUpdated: summary.conflictsUpdated || 0,
            conflictsResolved: summary.conflictsResolved || 0,
            durationSec: summary.durationSec || 1,
            summary,
            startedAt: r.started_at,
            completedAt: r.completed_at
          };
          runMap.set(hydrated.runId, hydrated);
          db.memoryTables.reconciliation_runs.set(`${tenantId}:${hydrated.runId}`, hydrated);
        }
      }
    } catch (e) { }

    // 2. Merge in-memory runs (taking precedence for most recent run in current invocation)
    for (const run of db.memoryTables.reconciliation_runs.values()) {
      if (run.tenantId === tenantId || run.organizationId === tenantId || run.tenant_id === tenantId) {
        runMap.set(run.runId || run.id, run);
      }
    }

    const runs = Array.from(runMap.values());

    return runs
      .sort((a, b) => new Date(b.completedAt || b.startedAt || b.started_at || 0) - new Date(a.completedAt || a.startedAt || a.started_at || 0))
      .slice(0, limit);
  }
};

