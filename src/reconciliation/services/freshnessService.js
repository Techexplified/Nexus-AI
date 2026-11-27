/**
 * Data Freshness and Confidence Controls Service
 * Assesses data readiness, source freshness, validation health, and matching confidence
 * before evaluating reconciliation rules to prevent false-positive conflicts.
 */
import { db } from '../../services/db.js';

export const FRESHNESS_STATUSES = {
  FRESH: 'FRESH',
  STALE: 'STALE',
  UNKNOWN: 'UNKNOWN'
};

export const EVALUATION_PRECONDITION_STATUS = {
  CAN_EVALUATE: 'CAN_EVALUATE',
  NOT_EVALUATED: 'NOT_EVALUATED',
  INSUFFICIENT_DATA: 'INSUFFICIENT_DATA',
  STALE_DATA: 'STALE_DATA',
  NEEDS_REVIEW: 'NEEDS_REVIEW'
};

export const DEFAULT_FRESHNESS_THRESHOLDS_HOURS = {
  BAMBOOHR: 48,
  GOOGLE_CLOUD_IDENTITY: 48,
  MIRADORE: 72,
  JIRA_ASSETS: 72,
  JSM: 72
};

export const freshnessService = {
  /**
   * Evaluate if a specific source record is sufficiently fresh
   */
  evaluateRecordFreshness(sourceSystem, sourceUpdatedAt, customThresholdHours = null) {
    if (!sourceUpdatedAt) {
      return {
        isFresh: true, // Default to true if source system provides no timestamp
        freshnessStatus: FRESHNESS_STATUSES.UNKNOWN,
        ageHours: null
      };
    }

    const threshold = customThresholdHours || DEFAULT_FRESHNESS_THRESHOLDS_HOURS[String(sourceSystem).toUpperCase()] || 48;
    const updatedAtTime = new Date(sourceUpdatedAt).getTime();
    if (isNaN(updatedAtTime)) {
      return { isFresh: true, freshnessStatus: FRESHNESS_STATUSES.UNKNOWN, ageHours: null };
    }

    const ageHours = (Date.now() - updatedAtTime) / (1000 * 60 * 60);
    const isFresh = ageHours <= threshold;

    return {
      isFresh,
      freshnessStatus: isFresh ? FRESHNESS_STATUSES.FRESH : FRESHNESS_STATUSES.STALE,
      ageHours: Math.round(ageHours * 10) / 10,
      thresholdHours: threshold
    };
  },

  /**
   * Check if a provider's latest ingestion for a tenant was successful and sufficiently recent
   */
  async checkSourceSyncStatus(tenantId, sourceSystem, maxAgeHours = 72) {
    let latestRun = null;

    for (const run of db.memoryTables.ingestion_runs.values()) {
      if (run.tenant_id === tenantId && String(run.source_system).toUpperCase() === String(sourceSystem).toUpperCase()) {
        if (!latestRun || new Date(run.started_at) > new Date(latestRun.started_at)) {
          latestRun = run;
        }
      }
    }

    if (!latestRun) {
      // Check Postgres if memory is empty
      try {
        const res = await db.query(
          `SELECT id, status, started_at, completed_at, total_retrieved
           FROM ingestion_runs
           WHERE tenant_id = $1 AND UPPER(source_system) = UPPER($2)
           ORDER BY started_at DESC LIMIT 1`,
          [tenantId, sourceSystem]
        );
        if (res.rows && res.rows.length > 0) {
          latestRun = res.rows[0];
        }
      } catch (e) {}
    }

    if (!latestRun) {
      return {
        isSynced: true, // Allow reconciliation if no sync run was explicitly recorded
        lastSyncAt: null,
        status: 'NO_RUN_RECORDED'
      };
    }

    const syncTime = new Date(latestRun.completed_at || latestRun.started_at).getTime();
    const ageHours = (Date.now() - syncTime) / (1000 * 60 * 60);
    const isRecent = ageHours <= maxAgeHours;
    const isSuccess = latestRun.status === 'COMPLETED' || latestRun.status === 'SUCCESS';

    return {
      isSynced: isSuccess && isRecent,
      lastSyncAt: latestRun.completed_at || latestRun.started_at,
      status: latestRun.status,
      ageHours: Math.round(ageHours * 10) / 10
    };
  },

  /**
   * Check rule preconditions:
   * - Required entities present
   * - Matching confidence above threshold
   * - Data validation status not INVALID
   * - Data freshness
   */
  evaluateRulePreconditions(rule, context = {}) {
    const {
      primaryEntity,
      relatedEntity,
      matchConfidence = 1.0,
      sourceFreshness = [],
      minConfidence = 0.70
    } = context;

    // 1. Primary entity check
    if (!primaryEntity) {
      return {
        canEvaluate: false,
        status: EVALUATION_PRECONDITION_STATUS.INSUFFICIENT_DATA,
        reason: 'Primary entity is missing from context.'
      };
    }

    // 2. Data Validation Check
    if (primaryEntity.validationStatus === 'INVALID' || relatedEntity?.validationStatus === 'INVALID') {
      return {
        canEvaluate: false,
        status: EVALUATION_PRECONDITION_STATUS.NOT_EVALUATED,
        reason: 'One or more evaluated entities are flagged as INVALID in canonical validation.'
      };
    }

    // 3. Matching Confidence Check
    const requiredConfidence = rule.minConfidence !== undefined ? rule.minConfidence : minConfidence;
    if (matchConfidence < requiredConfidence) {
      return {
        canEvaluate: false,
        status: EVALUATION_PRECONDITION_STATUS.NEEDS_REVIEW,
        reason: `Matching confidence (${matchConfidence}) is below rule threshold (${requiredConfidence}). Flagged for manual review.`
      };
    }

    // 4. Source Stale Check
    const staleSource = sourceFreshness.find(sf => sf.freshnessStatus === FRESHNESS_STATUSES.STALE);
    if (staleSource && rule.requireFreshData) {
      return {
        canEvaluate: false,
        status: EVALUATION_PRECONDITION_STATUS.STALE_DATA,
        reason: `Source data for ${staleSource.sourceSystem} is stale (${staleSource.ageHours}h old). Rule requires fresh data.`
      };
    }

    return {
      canEvaluate: true,
      status: EVALUATION_PRECONDITION_STATUS.CAN_EVALUATE,
      reason: null
    };
  }
};

