import { db } from '../../services/db.js';

export class AnalysisRepository {
  /**
   * Save structured AI analysis for an exception
   */
  async saveAnalysis(tenantId = 'default-tenant', analysisData) {
    const id = analysisData.id || `ai-${tenantId}-${analysisData.exceptionId}-${Date.now()}`;
    const now = new Date().toISOString();

    const record = {
      id,
      tenant_id: tenantId,
      tenantId,
      exception_id: analysisData.exceptionId,
      exceptionId: analysisData.exceptionId,
      analysis_status: analysisData.analysisStatus || 'COMPLETED',
      analysisStatus: analysisData.analysisStatus || 'COMPLETED',
      summary: analysisData.summary,
      root_cause_hypotheses: analysisData.rootCauseHypotheses || [],
      rootCauseHypotheses: analysisData.rootCauseHypotheses || [],
      business_impact: analysisData.businessImpact || {},
      businessImpact: analysisData.businessImpact || {},
      recommended_actions: analysisData.recommendedActions || [],
      recommendedActions: analysisData.recommendedActions || [],
      limitations: analysisData.limitations || [],
      evidence_references: analysisData.evidenceReferences || [],
      evidenceReferences: analysisData.evidenceReferences || [],
      model_provider: analysisData.modelProvider || 'GROQ',
      modelProvider: analysisData.modelProvider || 'GROQ',
      model_name: analysisData.modelName || 'openai/gpt-oss-120b',
      modelName: analysisData.modelName || 'openai/gpt-oss-120b',
      prompt_version: analysisData.promptVersion || '1.0',
      promptVersion: analysisData.promptVersion || '1.0',
      analysis_version: analysisData.analysisVersion || '1.0',
      analysisVersion: analysisData.analysisVersion || '1.0',
      created_at: analysisData.createdAt || now,
      createdAt: analysisData.createdAt || now,
      updated_at: now,
      updatedAt: now
    };

    // Store in resilient local map (keyed by tenant:exceptionId for fast lookup)
    db.memoryTables.exception_ai_analyses.set(`${tenantId}:${analysisData.exceptionId}`, record);

    // Persist to database
    try {
      await db.query(
        `INSERT INTO exception_ai_analyses 
         (id, tenant_id, exception_id, analysis_status, summary, root_cause_hypotheses, business_impact, 
          recommended_actions, limitations, evidence_references, model_provider, model_name, prompt_version, 
          analysis_version, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
        [
          id,
          tenantId,
          analysisData.exceptionId,
          record.analysisStatus,
          record.summary,
          JSON.stringify(record.rootCauseHypotheses),
          JSON.stringify(record.businessImpact),
          JSON.stringify(record.recommendedActions),
          JSON.stringify(record.limitations),
          JSON.stringify(record.evidenceReferences),
          record.modelProvider,
          record.modelName,
          record.promptVersion,
          record.analysisVersion,
          record.createdAt,
          record.updatedAt
        ]
      );
    } catch (e) {}

    return record;
  }

  /**
   * Get latest AI analysis for an exception
   */
  async getAnalysis(tenantId = 'default-tenant', exceptionId) {
    const memoryKey = `${tenantId}:${exceptionId}`;
    if (db.memoryTables.exception_ai_analyses.has(memoryKey)) {
      return db.memoryTables.exception_ai_analyses.get(memoryKey);
    }

    try {
      const res = await db.query(
        `SELECT * FROM exception_ai_analyses 
         WHERE tenant_id = $1 AND exception_id = $2
         ORDER BY created_at DESC LIMIT 1`,
        [tenantId, exceptionId]
      );
      if (res.rows && res.rows.length > 0) {
        const row = res.rows[0];
        const record = {
          id: row.id,
          tenantId: row.tenant_id,
          exceptionId: row.exception_id,
          analysisStatus: row.analysis_status,
          summary: row.summary,
          rootCauseHypotheses: typeof row.root_cause_hypotheses === 'string' ? JSON.parse(row.root_cause_hypotheses) : row.root_cause_hypotheses,
          businessImpact: typeof row.business_impact === 'string' ? JSON.parse(row.business_impact) : row.business_impact,
          recommendedActions: typeof row.recommended_actions === 'string' ? JSON.parse(row.recommended_actions) : row.recommended_actions,
          limitations: typeof row.limitations === 'string' ? JSON.parse(row.limitations) : row.limitations,
          evidenceReferences: typeof row.evidence_references === 'string' ? JSON.parse(row.evidence_references) : row.evidence_references,
          modelProvider: row.model_provider,
          modelName: row.model_name,
          promptVersion: row.prompt_version,
          analysisVersion: row.analysis_version,
          createdAt: row.created_at,
          updatedAt: row.updated_at
        };
        db.memoryTables.exception_ai_analyses.set(memoryKey, record);
        return record;
      }
    } catch (e) {}

    return null;
  }

  /**
   * Get all AI analyses for a tenant in a single query
   */
  async getAnalysesMap(tenantId = 'default-tenant') {
    const map = new Map();
    for (const [key, val] of db.memoryTables.exception_ai_analyses.entries()) {
      if (key.startsWith(`${tenantId}:`)) {
        map.set(val.exceptionId || val.exception_id, val);
      }
    }

    if (map.size === 0) {
      try {
        const res = await db.query(
          `SELECT * FROM exception_ai_analyses WHERE tenant_id = $1 ORDER BY created_at DESC`,
          [tenantId]
        );
        if (res.rows && res.rows.length > 0) {
          for (const row of res.rows) {
            const excId = row.exception_id;
            if (!map.has(excId)) {
              const record = {
                id: row.id,
                tenantId: row.tenant_id,
                exceptionId: excId,
                analysisStatus: row.analysis_status,
                summary: row.summary,
                rootCauseHypotheses: typeof row.root_cause_hypotheses === 'string' ? JSON.parse(row.root_cause_hypotheses) : row.root_cause_hypotheses,
                businessImpact: typeof row.business_impact === 'string' ? JSON.parse(row.business_impact) : row.business_impact,
                recommendedActions: typeof row.recommended_actions === 'string' ? JSON.parse(row.recommended_actions) : row.recommended_actions,
                limitations: typeof row.limitations === 'string' ? JSON.parse(row.limitations) : row.limitations,
                evidenceReferences: typeof row.evidence_references === 'string' ? JSON.parse(row.evidence_references) : row.evidence_references,
                modelProvider: row.model_provider,
                modelName: row.model_name,
                promptVersion: row.prompt_version,
                analysisVersion: row.analysis_version,
                createdAt: row.created_at,
                updatedAt: row.updated_at
              };
              db.memoryTables.exception_ai_analyses.set(`${tenantId}:${excId}`, record);
              map.set(excId, record);
            }
          }
        }
      } catch (e) {}
    }

    return map;
  }

  /**
   * Create or enqueue background analysis job
   */
  async createJob(tenantId = 'default-tenant', jobData) {
    const id = jobData.id || `job-${tenantId}-${jobData.exceptionId}-${Date.now()}`;
    const now = new Date().toISOString();

    const record = {
      id,
      tenant_id: tenantId,
      tenantId,
      exception_id: jobData.exceptionId,
      exceptionId: jobData.exceptionId,
      job_type: jobData.jobType || 'ANALYSIS',
      jobType: jobData.jobType || 'ANALYSIS',
      status: jobData.status || 'PENDING',
      attempts: jobData.attempts || 0,
      max_attempts: jobData.maxAttempts || 3,
      last_error: jobData.lastError || null,
      lastError: jobData.lastError || null,
      scheduled_at: jobData.scheduledAt || now,
      scheduledAt: jobData.scheduledAt || now,
      started_at: null,
      completed_at: null
    };

    db.memoryTables.exception_analysis_jobs.set(`${tenantId}:${id}`, record);

    try {
      await db.query(
        `INSERT INTO exception_analysis_jobs
         (id, tenant_id, exception_id, job_type, status, attempts, max_attempts, last_error, scheduled_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, tenantId, jobData.exceptionId, record.jobType, record.status, record.attempts, record.max_attempts, record.lastError, record.scheduledAt]
      );
    } catch (e) {}

    return record;
  }

  /**
   * Update an existing job status and execution details
   */
  async updateJob(tenantId = 'default-tenant', jobId, updates = {}) {
    const memoryKey = `${tenantId}:${jobId}`;
    let job = db.memoryTables.exception_analysis_jobs.get(memoryKey);

    if (!job) {
      job = { id: jobId, tenantId };
    }

    Object.assign(job, updates);
    db.memoryTables.exception_analysis_jobs.set(memoryKey, job);

    try {
      await db.query(
        `UPDATE exception_analysis_jobs SET
           status = COALESCE($1, status),
           attempts = COALESCE($2, attempts),
           last_error = $3,
           started_at = COALESCE($4, started_at),
           completed_at = COALESCE($5, completed_at)
         WHERE tenant_id = $6 AND id = $7`,
        [
          updates.status || null,
          updates.attempts !== undefined ? updates.attempts : null,
          updates.lastError !== undefined ? updates.lastError : null,
          updates.startedAt || null,
          updates.completedAt || null,
          tenantId,
          jobId
        ]
      );
    } catch (e) {}

    return job;
  }

  /**
   * Get latest job for an exception
   */
  async getJobByException(tenantId = 'default-tenant', exceptionId) {
    for (const job of db.memoryTables.exception_analysis_jobs.values()) {
      if ((job.tenant_id === tenantId || job.tenantId === tenantId) && (job.exception_id === exceptionId || job.exceptionId === exceptionId)) {
        return job;
      }
    }

    try {
      const res = await db.query(
        `SELECT * FROM exception_analysis_jobs WHERE tenant_id = $1 AND exception_id = $2 ORDER BY scheduled_at DESC LIMIT 1`,
        [tenantId, exceptionId]
      );
      if (res.rows && res.rows.length > 0) return res.rows[0];
    } catch (e) {}

    return null;
  }

  /**
   * Get all AI analyses for a tenant in a single query
   */
  async getAnalysesMap(tenantId = 'default-tenant') {
    const map = new Map();
    for (const [key, val] of db.memoryTables.exception_ai_analyses.entries()) {
      if (key.startsWith(`${tenantId}:`)) {
        map.set(val.exceptionId || val.exception_id, val);
      }
    }

    if (map.size === 0) {
      try {
        const res = await db.query(
          `SELECT * FROM exception_ai_analyses WHERE tenant_id = $1 ORDER BY created_at DESC`,
          [tenantId]
        );
        if (res.rows && res.rows.length > 0) {
          for (const row of res.rows) {
            const excId = row.exception_id;
            if (!map.has(excId)) {
              const record = {
                id: row.id,
                tenantId: row.tenant_id,
                exceptionId: excId,
                analysisStatus: row.analysis_status,
                summary: row.summary,
                rootCauseHypotheses: typeof row.root_cause_hypotheses === 'string' ? JSON.parse(row.root_cause_hypotheses) : row.root_cause_hypotheses,
                businessImpact: typeof row.business_impact === 'string' ? JSON.parse(row.business_impact) : row.business_impact,
                recommendedActions: typeof row.recommended_actions === 'string' ? JSON.parse(row.recommended_actions) : row.recommended_actions,
                limitations: typeof row.limitations === 'string' ? JSON.parse(row.limitations) : row.limitations,
                evidenceReferences: typeof row.evidence_references === 'string' ? JSON.parse(row.evidence_references) : row.evidence_references,
                modelProvider: row.model_provider,
                modelName: row.model_name,
                promptVersion: row.prompt_version,
                analysisVersion: row.analysis_version,
                createdAt: row.created_at,
                updatedAt: row.updated_at
              };
              db.memoryTables.exception_ai_analyses.set(`${tenantId}:${excId}`, record);
              map.set(excId, record);
            }
          }
        }
      } catch (e) {}
    }

    return map;
  }
}

export const analysisRepository = new AnalysisRepository();

