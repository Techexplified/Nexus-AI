/**
 * Nexus AI - Verification Repository (Phase 5)
 * Handles persistence, queries, and multi-tenant isolation for verification plans,
 * conditions, runs, condition results, and evidence.
 */

import { db } from '../services/db.js';
import { VERIFICATION_STATUS } from './constants.js';

export class VerificationRepository {
  /**
   * Get verification plan by ID
   */
  async getPlanById(tenantId = 'default-tenant', planId) {
    if (!planId) return null;
    const memoryKey = `${tenantId}:${planId}`;
    if (db.memoryTables.verification_plans.has(memoryKey)) {
      return db.memoryTables.verification_plans.get(memoryKey);
    }

    try {
      const res = await db.query(
        `SELECT * FROM verification_plans WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
        [tenantId, planId]
      );
      if (res.rows && res.rows.length > 0) {
        const row = res.rows[0];
        const record = this._mapRowToPlan(row);
        db.memoryTables.verification_plans.set(memoryKey, record);
        return record;
      }
    } catch (e) {}

    return null;
  }

  /**
   * Get verification plan by remediation plan ID
   */
  async getPlanByRemediationId(tenantId = 'default-tenant', remediationPlanId) {
    if (!remediationPlanId) return null;
    const memoryKey = `${tenantId}:remed:${remediationPlanId}`;
    if (db.memoryTables.verification_plans.has(memoryKey)) {
      return db.memoryTables.verification_plans.get(memoryKey);
    }

    try {
      const res = await db.query(
        `SELECT * FROM verification_plans WHERE tenant_id = $1 AND remediation_plan_id = $2 LIMIT 1`,
        [tenantId, remediationPlanId]
      );
      if (res.rows && res.rows.length > 0) {
        const row = res.rows[0];
        const record = this._mapRowToPlan(row);
        db.memoryTables.verification_plans.set(memoryKey, record);
        db.memoryTables.verification_plans.set(`${tenantId}:${record.id}`, record);
        return record;
      }
    } catch (e) {}

    return null;
  }

  /**
   * Get verification plan by exception ID
   */
  async getPlanByExceptionId(tenantId = 'default-tenant', exceptionId) {
    if (!exceptionId) return null;
    const memoryKey = `${tenantId}:${exceptionId}`;
    if (db.memoryTables.verification_plans.has(memoryKey)) {
      return db.memoryTables.verification_plans.get(memoryKey);
    }

    try {
      const res = await db.query(
        `SELECT * FROM verification_plans WHERE tenant_id = $1 AND exception_id = $2 LIMIT 1`,
        [tenantId, exceptionId]
      );
      if (res.rows && res.rows.length > 0) {
        const row = res.rows[0];
        const record = this._mapRowToPlan(row);
        db.memoryTables.verification_plans.set(memoryKey, record);
        db.memoryTables.verification_plans.set(`${tenantId}:${record.id}`, record);
        return record;
      }
    } catch (e) {}

    return null;
  }

  /**
   * Save or update a verification plan
   */
  async savePlan(tenantId = 'default-tenant', plan) {
    const now = new Date().toISOString();
    const record = {
      id: plan.id,
      tenant_id: tenantId,
      tenantId,
      remediation_plan_id: plan.remediationPlanId || plan.remediation_plan_id || null,
      remediationPlanId: plan.remediationPlanId || plan.remediation_plan_id || null,
      exception_id: plan.exceptionId || plan.exception_id,
      exceptionId: plan.exceptionId || plan.exception_id,
      status: plan.status || VERIFICATION_STATUS.NOT_STARTED,
      verification_version: plan.verificationVersion || plan.verification_version || '1.0',
      verificationVersion: plan.verificationVersion || plan.verification_version || '1.0',
      created_at: plan.createdAt || plan.created_at || now,
      createdAt: plan.createdAt || plan.created_at || now,
      updated_at: now,
      updatedAt: now
    };

    db.memoryTables.verification_plans.set(`${tenantId}:${record.id}`, record);
    db.memoryTables.verification_plans.set(`${tenantId}:${record.exceptionId}`, record);
    if (record.remediationPlanId) {
      db.memoryTables.verification_plans.set(`${tenantId}:remed:${record.remediationPlanId}`, record);
    }

    try {
      await db.query(
        `INSERT INTO verification_plans 
         (id, tenant_id, remediation_plan_id, exception_id, status, verification_version, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (tenant_id, exception_id) 
         DO UPDATE SET status = EXCLUDED.status, updated_at = EXCLUDED.updated_at`,
        [
          record.id, tenantId, record.remediationPlanId, record.exceptionId,
          record.status, record.verificationVersion, record.createdAt, record.updatedAt
        ]
      );
    } catch (e) {}

    return record;
  }

  /**
   * Save list of verification conditions for a plan
   */
  async saveConditions(tenantId = 'default-tenant', planId, conditions = []) {
    const now = new Date().toISOString();
    const saved = [];

    for (let i = 0; i < conditions.length; i++) {
      const c = conditions[i];
      const condId = c.id || `vcond-${planId}-${i + 1}`;
      const record = {
        id: condId,
        tenant_id: tenantId,
        tenantId,
        verification_plan_id: planId,
        verificationPlanId: planId,
        condition_type: c.conditionType || c.condition_type,
        conditionType: c.conditionType || c.condition_type,
        description: c.description,
        source_integration_id: c.sourceIntegrationId || c.source_integration_id,
        sourceIntegrationId: c.sourceIntegrationId || c.source_integration_id,
        canonical_entity_id: c.canonicalEntityId || c.canonical_entity_id || null,
        canonicalEntityId: c.canonicalEntityId || c.canonical_entity_id || null,
        attribute: c.attribute || null,
        expected_value: c.expectedValue || c.expected_value || null,
        expectedValue: c.expectedValue || c.expected_value || null,
        mandatory: c.mandatory !== false,
        freshness_threshold: c.freshnessThreshold || c.freshness_threshold || 900000,
        freshnessThreshold: c.freshnessThreshold || c.freshness_threshold || 900000,
        evaluation_config: c.evaluationConfig || c.evaluation_config || {},
        evaluationConfig: c.evaluationConfig || c.evaluation_config || {},
        created_at: c.createdAt || c.created_at || now,
        createdAt: c.createdAt || c.created_at || now,
        updated_at: now,
        updatedAt: now
      };

      db.memoryTables.verification_conditions.set(`${tenantId}:${condId}`, record);
      saved.push(record);

      try {
        await db.query(
          `INSERT INTO verification_conditions 
           (id, tenant_id, verification_plan_id, condition_type, description, source_integration_id, canonical_entity_id, attribute, expected_value, mandatory, freshness_threshold, evaluation_config, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           ON CONFLICT (tenant_id, id) DO NOTHING`,
          [
            record.id, tenantId, planId, record.conditionType, record.description,
            record.sourceIntegrationId, record.canonicalEntityId, record.attribute,
            record.expectedValue, record.mandatory, record.freshnessThreshold,
            JSON.stringify(record.evaluationConfig), record.createdAt, record.updatedAt
          ]
        );
      } catch (e) {}
    }

    return saved;
  }

  /**
   * Get all conditions for a verification plan
   */
  async getConditions(tenantId = 'default-tenant', planId) {
    const list = [];
    for (const c of db.memoryTables.verification_conditions.values()) {
      if ((c.tenant_id === tenantId || c.tenantId === tenantId) &&
          (c.verification_plan_id === planId || c.verificationPlanId === planId)) {
        list.push(c);
      }
    }

    if (list.length === 0) {
      try {
        const res = await db.query(
          `SELECT * FROM verification_conditions WHERE tenant_id = $1 AND verification_plan_id = $2`,
          [tenantId, planId]
        );
        if (res.rows) {
          for (const row of res.rows) {
            const mapped = this._mapRowToCondition(row);
            db.memoryTables.verification_conditions.set(`${tenantId}:${mapped.id}`, mapped);
            list.push(mapped);
          }
        }
      } catch (e) {}
    }

    return list;
  }

  /**
   * Save a verification run
   */
  async saveRun(tenantId = 'default-tenant', run) {
    const now = new Date().toISOString();
    const runId = run.id || `vrun-${tenantId}-${Date.now()}`;
    const record = {
      id: runId,
      tenant_id: tenantId,
      tenantId,
      verification_plan_id: run.verificationPlanId || run.verification_plan_id,
      verificationPlanId: run.verificationPlanId || run.verification_plan_id,
      remediation_plan_id: run.remediationPlanId || run.remediation_plan_id || null,
      remediationPlanId: run.remediationPlanId || run.remediation_plan_id || null,
      exception_id: run.exceptionId || run.exception_id,
      exceptionId: run.exceptionId || run.exception_id,
      status: run.status || VERIFICATION_STATUS.PENDING,
      triggered_by: run.triggeredBy || run.triggered_by || 'SYSTEM',
      triggeredBy: run.triggeredBy || run.triggered_by || 'SYSTEM',
      started_at: run.startedAt || run.started_at || now,
      startedAt: run.startedAt || run.started_at || now,
      completed_at: run.completedAt || run.completed_at || now,
      completedAt: run.completedAt || run.completed_at || now,
      failure_reason: run.failureReason || run.failure_reason || null,
      failureReason: run.failureReason || run.failure_reason || null,
      summary: run.summary || {}
    };

    db.memoryTables.verification_runs.set(`${tenantId}:${runId}`, record);

    try {
      await db.query(
        `INSERT INTO verification_runs 
         (id, tenant_id, verification_plan_id, remediation_plan_id, exception_id, status, triggered_by, started_at, completed_at, failure_reason, summary)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          record.id, tenantId, record.verificationPlanId, record.remediationPlanId,
          record.exceptionId, record.status, record.triggeredBy, record.startedAt,
          record.completedAt, record.failureReason, JSON.stringify(record.summary)
        ]
      );
    } catch (e) {}

    return record;
  }

  /**
   * Save condition results for a run
   */
  async saveConditionResults(tenantId = 'default-tenant', runId, results = []) {
    const saved = [];
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      const resId = r.id || `cres-${runId}-${i + 1}`;
      const record = {
        id: resId,
        verification_run_id: runId,
        verificationRunId: runId,
        condition_id: r.conditionId || r.condition_id,
        conditionId: r.conditionId || r.condition_id,
        status: r.status,
        expected_value: r.expectedValue || r.expected_value || null,
        expectedValue: r.expectedValue || r.expected_value || null,
        actual_value: r.actualValue || r.actual_value || null,
        actualValue: r.actualValue || r.actual_value || null,
        evidence: r.evidence || {},
        source_updated_at: r.sourceUpdatedAt || r.source_updated_at || null,
        sourceUpdatedAt: r.sourceUpdatedAt || r.source_updated_at || null,
        retrieved_at: r.retrievedAt || r.retrieved_at || new Date().toISOString(),
        retrievedAt: r.retrievedAt || r.retrieved_at || new Date().toISOString(),
        explanation: r.explanation || null
      };

      db.memoryTables.verification_condition_results.set(resId, record);
      saved.push(record);

      try {
        await db.query(
          `INSERT INTO verification_condition_results 
           (id, verification_run_id, condition_id, status, expected_value, actual_value, evidence, source_updated_at, retrieved_at, explanation)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            record.id, runId, record.conditionId, record.status,
            record.expectedValue, record.actualValue, JSON.stringify(record.evidence),
            record.sourceUpdatedAt, record.retrievedAt, record.explanation
          ]
        );
      } catch (e) {}
    }

    return saved;
  }

  /**
   * Save evidence snapshot for a run
   */
  async saveEvidence(tenantId = 'default-tenant', runId, evidenceItems = []) {
    const saved = [];
    for (let i = 0; i < evidenceItems.length; i++) {
      const ev = evidenceItems[i];
      const evId = `vevid-${runId}-${i + 1}`;
      const record = {
        id: evId,
        tenant_id: tenantId,
        tenantId,
        verification_run_id: runId,
        verificationRunId: runId,
        source_integration_id: ev.sourceIntegrationId || ev.source || 'BAMBOOHR',
        sourceIntegrationId: ev.sourceIntegrationId || ev.source || 'BAMBOOHR',
        external_record_id: ev.externalRecordId || ev.externalId || null,
        externalRecordId: ev.externalRecordId || ev.externalId || null,
        canonical_entity_id: ev.canonicalEntityId || null,
        canonicalEntityId: ev.canonicalEntityId || null,
        evidence: ev.evidence || ev,
        source_updated_at: ev.sourceUpdatedAt || null,
        sourceUpdatedAt: ev.sourceUpdatedAt || null,
        retrieved_at: ev.retrievedAt || new Date().toISOString(),
        retrievedAt: ev.retrievedAt || new Date().toISOString()
      };

      db.memoryTables.verification_evidence.set(`${tenantId}:${evId}`, record);
      saved.push(record);

      try {
        await db.query(
          `INSERT INTO verification_evidence 
           (id, tenant_id, verification_run_id, source_integration_id, external_record_id, canonical_entity_id, evidence, source_updated_at, retrieved_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            record.id, tenantId, runId, record.sourceIntegrationId,
            record.externalRecordId, record.canonicalEntityId, JSON.stringify(record.evidence),
            record.sourceUpdatedAt, record.retrievedAt
          ]
        );
      } catch (e) {}
    }

    return saved;
  }

  /**
   * Get all runs for a verification plan
   */
  async getRuns(tenantId = 'default-tenant', planId) {
    const list = [];
    for (const r of db.memoryTables.verification_runs.values()) {
      if ((r.tenant_id === tenantId || r.tenantId === tenantId) &&
          (r.verification_plan_id === planId || r.verificationPlanId === planId)) {
        list.push(r);
      }
    }

    if (list.length === 0) {
      try {
        const res = await db.query(
          `SELECT * FROM verification_runs WHERE tenant_id = $1 AND verification_plan_id = $2 ORDER BY started_at DESC`,
          [tenantId, planId]
        );
        if (res.rows) {
          for (const row of res.rows) {
            const mapped = this._mapRowToRun(row);
            db.memoryTables.verification_runs.set(`${tenantId}:${mapped.id}`, mapped);
            list.push(mapped);
          }
        }
      } catch (e) {}
    }

    list.sort((a, b) => new Date(b.startedAt || b.started_at) - new Date(a.startedAt || a.started_at));
    return list;
  }

  /**
   * Get latest run for a plan
   */
  async getLatestRun(tenantId = 'default-tenant', planId) {
    const runs = await this.getRuns(tenantId, planId);
    return runs.length > 0 ? runs[0] : null;
  }

  /**
   * Get condition results for a run
   */
  async getConditionResults(runId) {
    const list = [];
    for (const r of db.memoryTables.verification_condition_results.values()) {
      if (r.verification_run_id === runId || r.verificationRunId === runId) {
        list.push(r);
      }
    }
    return list;
  }

  _mapRowToPlan(row) {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      remediationPlanId: row.remediation_plan_id,
      exceptionId: row.exception_id,
      status: row.status,
      verificationVersion: row.verification_version,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  _mapRowToCondition(row) {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      verificationPlanId: row.verification_plan_id,
      conditionType: row.condition_type,
      description: row.description,
      sourceIntegrationId: row.source_integration_id,
      canonicalEntityId: row.canonical_entity_id,
      attribute: row.attribute,
      expectedValue: row.expected_value,
      mandatory: row.mandatory,
      freshnessThreshold: row.freshness_threshold,
      evaluationConfig: typeof row.evaluation_config === 'string' ? JSON.parse(row.evaluation_config || '{}') : row.evaluation_config,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  _mapRowToRun(row) {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      verificationPlanId: row.verification_plan_id,
      remediationPlanId: row.remediation_plan_id,
      exceptionId: row.exception_id,
      status: row.status,
      triggeredBy: row.triggered_by,
      startedAt: row.started_at,
      completedAt: row.completed_at,
      failureReason: row.failure_reason,
      summary: typeof row.summary === 'string' ? JSON.parse(row.summary || '{}') : row.summary
    };
  }
}

export const verificationRepository = new VerificationRepository();

