import { db } from '../../services/db.js';
import { DEFAULT_FACTOR_WEIGHTS, DEFAULT_THRESHOLDS } from '../risk/riskScoringEngine.js';

export class RiskRepository {
  /**
   * Save or update a calculated risk score for an exception
   */
  async saveRiskScore(tenantId = 'default-tenant', scoreData) {
    const id = `risk-${tenantId}-${scoreData.exceptionId}`;
    const now = new Date().toISOString();

    const record = {
      id,
      tenant_id: tenantId,
      tenantId,
      exception_id: scoreData.exceptionId,
      exceptionId: scoreData.exceptionId,
      score: scoreData.score,
      risk_level: scoreData.riskLevel,
      riskLevel: scoreData.riskLevel,
      factor_scores: scoreData.factorScores,
      factorScores: scoreData.factorScores,
      scoring_version: scoreData.scoringVersion || '1.0',
      scoringVersion: scoreData.scoringVersion || '1.0',
      explanation: scoreData.explanation,
      confidence: scoreData.confidence,
      is_provisional: scoreData.isProvisional,
      isProvisional: scoreData.isProvisional,
      calculated_at: scoreData.calculatedAt || now,
      calculatedAt: scoreData.calculatedAt || now
    };

    // Store in resilient local map
    db.memoryTables.exception_risk_scores.set(`${tenantId}:${scoreData.exceptionId}`, record);

    // Persist to Neon Postgres
    try {
      await db.query(
        `INSERT INTO exception_risk_scores 
         (id, tenant_id, exception_id, score, risk_level, factor_scores, scoring_version, explanation, confidence, is_provisional, calculated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (tenant_id, exception_id) DO UPDATE SET
           score = EXCLUDED.score,
           risk_level = EXCLUDED.risk_level,
           factor_scores = EXCLUDED.factor_scores,
           scoring_version = EXCLUDED.scoring_version,
           explanation = EXCLUDED.explanation,
           confidence = EXCLUDED.confidence,
           is_provisional = EXCLUDED.is_provisional,
           calculated_at = EXCLUDED.calculated_at`,
        [
          id,
          tenantId,
          scoreData.exceptionId,
          scoreData.score,
          scoreData.riskLevel,
          JSON.stringify(scoreData.factorScores),
          scoreData.scoringVersion || '1.0',
          JSON.stringify(scoreData.explanation),
          scoreData.confidence,
          scoreData.isProvisional,
          scoreData.calculatedAt || now
        ]
      );
    } catch (e) {
      // Local fallback already populated
    }

    return record;
  }

  /**
   * Batch save risk scores using multi-row UPSERT to prevent HTTP 429 and Forge timeouts
   */
  async saveRiskScoresBatch(tenantId = 'default-tenant', scores = []) {
    if (!Array.isArray(scores) || scores.length === 0) return { count: 0 };
    const now = new Date().toISOString();

    const rowTuples = [];
    for (const s of scores) {
      const id = `risk-${tenantId}-${s.exceptionId}`;
      const record = {
        id,
        tenant_id: tenantId,
        tenantId,
        exception_id: s.exceptionId,
        exceptionId: s.exceptionId,
        score: s.score,
        risk_level: s.riskLevel,
        riskLevel: s.riskLevel,
        factor_scores: s.factorScores,
        factorScores: s.factorScores,
        scoring_version: s.scoringVersion || '1.0',
        scoringVersion: s.scoringVersion || '1.0',
        explanation: s.explanation,
        confidence: s.confidence,
        is_provisional: s.isProvisional,
        isProvisional: s.isProvisional,
        calculated_at: s.calculatedAt || now,
        calculatedAt: s.calculatedAt || now
      };
      // Populate memory store immediately
      db.memoryTables.exception_risk_scores.set(`${tenantId}:${s.exceptionId}`, record);

      rowTuples.push([
        id,
        tenantId,
        s.exceptionId,
        s.score,
        s.riskLevel,
        JSON.stringify(s.factorScores || {}),
        s.scoringVersion || '1.0',
        JSON.stringify(s.explanation || {}),
        s.confidence || 1.0,
        s.isProvisional || false,
        s.calculatedAt || now
      ]);
    }

    try {
      await db.bulkQuery(
        `INSERT INTO exception_risk_scores 
         (id, tenant_id, exception_id, score, risk_level, factor_scores, scoring_version, explanation, confidence, is_provisional, calculated_at)
         VALUES`,
        rowTuples,
        (idx) => `($${idx}, $${idx+1}, $${idx+2}, $${idx+3}, $${idx+4}, $${idx+5}, $${idx+6}, $${idx+7}, $${idx+8}, $${idx+9}, $${idx+10})`,
        `ON CONFLICT (tenant_id, exception_id) DO UPDATE SET
           score = EXCLUDED.score,
           risk_level = EXCLUDED.risk_level,
           factor_scores = EXCLUDED.factor_scores,
           scoring_version = EXCLUDED.scoring_version,
           explanation = EXCLUDED.explanation,
           confidence = EXCLUDED.confidence,
           is_provisional = EXCLUDED.is_provisional,
           calculated_at = EXCLUDED.calculated_at`,
        50
      );
    } catch (e) {
      // Memory store already populated
    }

    return { count: rowTuples.length };
  }

  /**
   * Get all risk scores for a tenant in a single query
   */
  async getRiskScoresMap(tenantId = 'default-tenant') {
    const map = new Map();
    // First read all from memory table
    for (const [key, val] of db.memoryTables.exception_risk_scores.entries()) {
      if (key.startsWith(`${tenantId}:`)) {
        map.set(val.exceptionId || val.exception_id, val);
      }
    }

    if (map.size === 0) {
      try {
        const res = await db.query(
          `SELECT * FROM exception_risk_scores WHERE tenant_id = $1`,
          [tenantId]
        );
        if (res.rows && res.rows.length > 0) {
          for (const row of res.rows) {
            const record = {
              id: row.id,
              tenantId: row.tenant_id,
              exceptionId: row.exception_id,
              score: row.score,
              riskLevel: row.risk_level,
              factorScores: typeof row.factor_scores === 'string' ? JSON.parse(row.factor_scores) : row.factor_scores,
              scoringVersion: row.scoring_version,
              explanation: typeof row.explanation === 'string' ? JSON.parse(row.explanation) : row.explanation,
              confidence: Number(row.confidence),
              isProvisional: row.is_provisional,
              calculatedAt: row.calculated_at
            };
            db.memoryTables.exception_risk_scores.set(`${tenantId}:${row.exception_id}`, record);
            map.set(row.exception_id, record);
          }
        }
      } catch (e) {}
    }

    return map;
  }

  /**
   * Get single risk score for an exception
   */
  async getRiskScore(tenantId = 'default-tenant', exceptionId) {
    const memoryKey = `${tenantId}:${exceptionId}`;
    if (db.memoryTables.exception_risk_scores.has(memoryKey)) {
      return db.memoryTables.exception_risk_scores.get(memoryKey);
    }

    try {
      const res = await db.query(
        `SELECT * FROM exception_risk_scores WHERE tenant_id = $1 AND exception_id = $2`,
        [tenantId, exceptionId]
      );
      if (res.rows && res.rows.length > 0) {
        const row = res.rows[0];
        const record = {
          id: row.id,
          tenantId: row.tenant_id,
          exceptionId: row.exception_id,
          score: row.score,
          riskLevel: row.risk_level,
          factorScores: typeof row.factor_scores === 'string' ? JSON.parse(row.factor_scores) : row.factor_scores,
          scoringVersion: row.scoring_version,
          explanation: typeof row.explanation === 'string' ? JSON.parse(row.explanation) : row.explanation,
          confidence: Number(row.confidence),
          isProvisional: row.is_provisional,
          calculatedAt: row.calculated_at
        };
        db.memoryTables.exception_risk_scores.set(memoryKey, record);
        return record;
      }
    } catch (e) {}

    return null;
  }

  /**
   * Get tenant risk configuration (weights & thresholds)
   */
  async getTenantRiskConfig(tenantId = 'default-tenant') {
    if (db.memoryTables.tenant_risk_configurations.has(tenantId)) {
      return db.memoryTables.tenant_risk_configurations.get(tenantId);
    }

    try {
      const res = await db.query(
        `SELECT * FROM tenant_risk_configurations WHERE tenant_id = $1`,
        [tenantId]
      );
      if (res.rows && res.rows.length > 0) {
        const row = res.rows[0];
        const config = {
          tenantId: row.tenant_id,
          factorWeights: typeof row.factor_weights === 'string' ? JSON.parse(row.factor_weights) : row.factor_weights,
          thresholds: typeof row.thresholds === 'string' ? JSON.parse(row.thresholds) : row.thresholds,
          updatedAt: row.updated_at,
          updatedBy: row.updated_by
        };
        db.memoryTables.tenant_risk_configurations.set(tenantId, config);
        return config;
      }
    } catch (e) {}

    // Default configuration if not customized
    return {
      tenantId,
      factorWeights: { ...DEFAULT_FACTOR_WEIGHTS },
      thresholds: { ...DEFAULT_THRESHOLDS },
      updatedAt: new Date().toISOString(),
      updatedBy: 'SYSTEM_DEFAULT'
    };
  }

  /**
   * Save tenant risk configuration
   */
  async saveTenantRiskConfig(tenantId = 'default-tenant', config = {}) {
    const weights = config.factorWeights || DEFAULT_FACTOR_WEIGHTS;
    const thresholds = config.thresholds || DEFAULT_THRESHOLDS;
    const now = new Date().toISOString();
    const updatedBy = config.updatedBy || 'ADMIN';

    const record = {
      id: `config-${tenantId}`,
      tenantId,
      factorWeights: weights,
      thresholds,
      updatedAt: now,
      updatedBy
    };

    db.memoryTables.tenant_risk_configurations.set(tenantId, record);

    try {
      await db.query(
        `INSERT INTO tenant_risk_configurations (id, tenant_id, factor_weights, thresholds, updated_at, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (tenant_id) DO UPDATE SET
           factor_weights = EXCLUDED.factor_weights,
           thresholds = EXCLUDED.thresholds,
           updated_at = EXCLUDED.updated_at,
           updated_by = EXCLUDED.updated_by`,
        [record.id, tenantId, JSON.stringify(weights), JSON.stringify(thresholds), now, updatedBy]
      );
    } catch (e) {}

    return record;
  }

  /**
   * Batch save risk scores using multi-row UPSERT to prevent HTTP 429 and Forge timeouts
   */
  async saveRiskScoresBatch(tenantId = 'default-tenant', scores = []) {
    if (!Array.isArray(scores) || scores.length === 0) return { count: 0 };
    const now = new Date().toISOString();

    const rowTuples = [];
    for (const s of scores) {
      const id = `risk-${tenantId}-${s.exceptionId}`;
      const record = {
        id,
        tenant_id: tenantId,
        tenantId,
        exception_id: s.exceptionId,
        exceptionId: s.exceptionId,
        score: s.score,
        risk_level: s.riskLevel,
        riskLevel: s.riskLevel,
        factor_scores: s.factorScores,
        factorScores: s.factorScores,
        scoring_version: s.scoringVersion || '1.0',
        scoringVersion: s.scoringVersion || '1.0',
        explanation: s.explanation,
        confidence: s.confidence,
        is_provisional: s.isProvisional,
        isProvisional: s.isProvisional,
        calculated_at: s.calculatedAt || now,
        calculatedAt: s.calculatedAt || now
      };
      // Populate memory store immediately
      db.memoryTables.exception_risk_scores.set(`${tenantId}:${s.exceptionId}`, record);

      rowTuples.push([
        id,
        tenantId,
        s.exceptionId,
        s.score,
        s.riskLevel,
        JSON.stringify(s.factorScores || {}),
        s.scoringVersion || '1.0',
        JSON.stringify(s.explanation || {}),
        s.confidence || 1.0,
        s.isProvisional || false,
        s.calculatedAt || now
      ]);
    }

    try {
      await db.bulkQuery(
        `INSERT INTO exception_risk_scores 
         (id, tenant_id, exception_id, score, risk_level, factor_scores, scoring_version, explanation, confidence, is_provisional, calculated_at)
         VALUES`,
        rowTuples,
        (idx) => `($${idx}, $${idx+1}, $${idx+2}, $${idx+3}, $${idx+4}, $${idx+5}, $${idx+6}, $${idx+7}, $${idx+8}, $${idx+9}, $${idx+10})`,
        `ON CONFLICT (tenant_id, exception_id) DO UPDATE SET
           score = EXCLUDED.score,
           risk_level = EXCLUDED.risk_level,
           factor_scores = EXCLUDED.factor_scores,
           scoring_version = EXCLUDED.scoring_version,
           explanation = EXCLUDED.explanation,
           confidence = EXCLUDED.confidence,
           is_provisional = EXCLUDED.is_provisional,
           calculated_at = EXCLUDED.calculated_at`,
        50
      );
    } catch (e) {
      // Memory store already populated
    }

    return { count: rowTuples.length };
  }

  /**
   * Get all risk scores for a tenant in a single query
   */
  async getRiskScoresMap(tenantId = 'default-tenant') {
    const map = new Map();
    // First read all from memory table
    for (const [key, val] of db.memoryTables.exception_risk_scores.entries()) {
      if (key.startsWith(`${tenantId}:`)) {
        map.set(val.exceptionId || val.exception_id, val);
      }
    }

    if (map.size === 0) {
      try {
        const res = await db.query(
          `SELECT * FROM exception_risk_scores WHERE tenant_id = $1`,
          [tenantId]
        );
        if (res.rows && res.rows.length > 0) {
          for (const row of res.rows) {
            const record = {
              id: row.id,
              tenantId: row.tenant_id,
              exceptionId: row.exception_id,
              score: row.score,
              riskLevel: row.risk_level,
              factorScores: typeof row.factor_scores === 'string' ? JSON.parse(row.factor_scores) : row.factor_scores,
              scoringVersion: row.scoring_version,
              explanation: typeof row.explanation === 'string' ? JSON.parse(row.explanation) : row.explanation,
              confidence: Number(row.confidence),
              isProvisional: row.is_provisional,
              calculatedAt: row.calculated_at
            };
            db.memoryTables.exception_risk_scores.set(`${tenantId}:${row.exception_id}`, record);
            map.set(row.exception_id, record);
          }
        }
      } catch (e) {}
    }

    return map;
  }
}

export const riskRepository = new RiskRepository();

