import { db } from '../services/db.js';
import { canonicalValidator } from './canonicalValidator.js';

export const dataQualityService = {
  /**
   * Validate an entity and record validation result
   */
  async recordValidation(tenantId, entity, options = {}) {
    const result = canonicalValidator.validate(entity);
    const id = `val-${entity.canonicalId}`;
    const entityType = entity.entityType || 'UNKNOWN';

    const record = {
      id,
      tenant_id: tenantId,
      canonical_entity_id: entity.canonicalId,
      entity_type: entityType,
      validation_status: result.status,
      issues: result.issues,
      created_at: new Date().toISOString()
    };

    db.memoryTables.data_validation_results.set(`${tenantId}:${entity.canonicalId}`, record);

    if (!options.skipDbWrite) {
      try {
        await db.query(
          `INSERT INTO data_validation_results (id, tenant_id, canonical_entity_id, entity_type, validation_status, issues, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (tenant_id, id)
           DO UPDATE SET validation_status = EXCLUDED.validation_status, issues = EXCLUDED.issues`,
          [id, tenantId, entity.canonicalId, entityType, result.status, JSON.stringify(result.issues), record.created_at]
        );
      } catch (e) {}
    }

    return { ...result, record };
  },

  /**
   * Flush a batch of validation records to Neon Postgres in a single bulkQuery
   */
  async flushBatch(records = []) {
    if (!Array.isArray(records) || records.length === 0 || typeof db.bulkQuery !== 'function') return;
    const dedup = new Map();
    for (const r of records) {
      if (!r || !r.id) continue;
      dedup.set(`${r.tenant_id}:${r.id}`, [
        r.id,
        r.tenant_id,
        r.canonical_entity_id,
        r.entity_type,
        r.validation_status,
        JSON.stringify(r.issues || []),
        r.created_at
      ]);
    }
    const tuples = Array.from(dedup.values());
    try {
      await db.bulkQuery(
        `INSERT INTO data_validation_results (id, tenant_id, canonical_entity_id, entity_type, validation_status, issues, created_at) VALUES`,
        tuples,
        (b) => `($${b}, $${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6})`,
        `ON CONFLICT (tenant_id, id) DO UPDATE SET validation_status = EXCLUDED.validation_status, issues = EXCLUDED.issues`,
        60
      );
    } catch (e) {}
  },

  /**
   * Get quality report breakdown for a tenant
   */
  async getQualityReport(tenantId) {
    let valid = 0;
    let incomplete = 0;
    let invalid = 0;
    let needsReview = 0;
    const issuesList = [];

    for (const val of db.memoryTables.data_validation_results.values()) {
      if (val.tenant_id !== tenantId) continue;
      if (val.validation_status === 'VALID') valid++;
      else if (val.validation_status === 'INCOMPLETE') incomplete++;
      else if (val.validation_status === 'INVALID') invalid++;
      else if (val.validation_status === 'NEEDS_REVIEW') needsReview++;

      if (Array.isArray(val.issues) && val.issues.length > 0) {
        issuesList.push({
          entityId: val.canonical_entity_id,
          entityType: val.entity_type,
          status: val.validation_status,
          issues: val.issues
        });
      }
    }

    const total = valid + incomplete + invalid + needsReview;
    const qualityScore = total > 0 ? Math.round(((valid + (incomplete * 0.5)) / total) * 100) : 100;

    return {
      tenantId,
      qualityScore,
      totalEvaluated: total,
      counts: {
        valid,
        incomplete,
        invalid,
        needsReview
      },
      recentIssues: issuesList.slice(0, 20)
    };
  }
};

