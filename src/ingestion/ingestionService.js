import crypto from 'crypto';
import { db } from '../services/db.js';
import { ingestionLogger } from './ingestionLogger.js';

export function computePayloadHash(payload) {
  if (payload === null || payload === undefined) return '';
  const str = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return crypto.createHash('sha256').update(str).digest('hex');
}

export function createIngestionEnvelope({
  tenantId,
  sourceSystem,
  entityCategory,
  externalId,
  retrievedAt = new Date().toISOString(),
  sourceUpdatedAt = null,
  rawPayload = {},
  ingestionStatus = 'SUCCESS',
  connectionId = null,
  ingestionRunId = null
}) {
  return {
    tenantId: String(tenantId || 'default-tenant'),
    sourceSystem: String(sourceSystem).toUpperCase(),
    entityCategory: String(entityCategory).toUpperCase(),
    externalId: String(externalId),
    retrievedAt,
    sourceUpdatedAt: sourceUpdatedAt || retrievedAt,
    rawPayload: rawPayload && typeof rawPayload === 'object' ? rawPayload : {},
    ingestionStatus,
    connectionId,
    ingestionRunId
  };
}

export const ingestionService = {
  /**
   * Start a new ingestion run
   */
  async startIngestionRun(tenantId, sourceSystem) {
    const runId = `run-${sourceSystem.toLowerCase()}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const now = new Date().toISOString();

    const record = {
      id: runId,
      tenant_id: tenantId,
      source_system: sourceSystem.toUpperCase(),
      status: 'RUNNING',
      total_retrieved: 0,
      total_normalized: 0,
      total_failed: 0,
      started_at: now,
      completed_at: null,
      error_message: null
    };

    try {
      await db.query(
        `INSERT INTO ingestion_runs (id, tenant_id, source_system, status, total_retrieved, total_normalized, total_failed, started_at)
         VALUES ($1, $2, $3, $4, 0, 0, 0, $5)`,
        [runId, tenantId, sourceSystem.toUpperCase(), 'RUNNING', now]
      );
    } catch (e) {
      // In-memory fallback
    }
    db.memoryTables.ingestion_runs.set(`${tenantId}:${runId}`, record);
    return runId;
  },

  /**
   * Complete an ingestion run
   */
  async completeIngestionRun(tenantId, runId, { status = 'COMPLETED', totalRetrieved = 0, totalNormalized = 0, totalFailed = 0, errorMessage = null } = {}) {
    const now = new Date().toISOString();
    try {
      await db.query(
        `UPDATE ingestion_runs 
         SET status = $1, total_retrieved = $2, total_normalized = $3, total_failed = $4, completed_at = $5, error_message = $6
         WHERE tenant_id = $7 AND id = $8`,
        [status, totalRetrieved, totalNormalized, totalFailed, now, errorMessage, tenantId, runId]
      );
    } catch (e) {}

    const key = `${tenantId}:${runId}`;
    const existing = db.memoryTables.ingestion_runs.get(key) || { id: runId, tenant_id: tenantId };
    db.memoryTables.ingestion_runs.set(key, {
      ...existing,
      status,
      total_retrieved: totalRetrieved,
      total_normalized: totalNormalized,
      total_failed: totalFailed,
      completed_at: now,
      error_message: errorMessage
    });
  },

  /**
   * Store raw envelope snapshot with duplicate prevention via SHA256 hash
   */
  async storeRawRecord(envelope) {
    const {
      tenantId,
      sourceSystem,
      entityCategory,
      externalId,
      retrievedAt,
      sourceUpdatedAt,
      rawPayload,
      connectionId,
      ingestionRunId
    } = envelope;

    const payloadHash = computePayloadHash(rawPayload);
    const id = `raw-${sourceSystem.toLowerCase()}-${entityCategory.toLowerCase()}-${externalId}`;
    const key = `${tenantId}:${sourceSystem}:${entityCategory}:${externalId}`;
    const existing = db.memoryTables.raw_source_records.get(key);

    const isDuplicate = Boolean(existing && existing.payload_hash === payloadHash);

    const record = {
      id,
      tenant_id: tenantId,
      connection_id: connectionId,
      source_system: sourceSystem,
      entity_category: entityCategory,
      external_id: externalId,
      raw_payload: rawPayload,
      payload_hash: payloadHash,
      source_updated_at: sourceUpdatedAt,
      retrieved_at: retrievedAt,
      ingestion_run_id: ingestionRunId,
      created_at: existing?.created_at || new Date().toISOString(),
      is_duplicate: isDuplicate
    };

    db.memoryTables.raw_source_records.set(key, record);

    try {
      await db.query(
        `INSERT INTO raw_source_records (id, tenant_id, connection_id, source_system, entity_category, external_id, raw_payload, payload_hash, source_updated_at, retrieved_at, ingestion_run_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (tenant_id, source_system, entity_category, external_id)
         DO UPDATE SET raw_payload = EXCLUDED.raw_payload, payload_hash = EXCLUDED.payload_hash, retrieved_at = EXCLUDED.retrieved_at, ingestion_run_id = EXCLUDED.ingestion_run_id`,
        [id, tenantId, connectionId, sourceSystem, entityCategory, externalId, JSON.stringify(rawPayload), payloadHash, sourceUpdatedAt, retrievedAt, ingestionRunId]
      );
    } catch (e) {}

    return {
      recordId: id,
      isDuplicate,
      payloadHash
    };
  },

  /**
   * Batch store raw envelopes using bulkQuery to avoid Neon HTTP 429 rate limits and Forge timeouts
   */
  async storeRawRecords(envelopes = []) {
    if (!Array.isArray(envelopes) || envelopes.length === 0) return [];
    const results = [];
    const dedupTuplesMap = new Map();
    const nowIso = new Date().toISOString();

    for (const envelope of envelopes) {
      const {
        tenantId,
        sourceSystem,
        entityCategory,
        externalId,
        retrievedAt,
        sourceUpdatedAt,
        rawPayload,
        connectionId,
        ingestionRunId
      } = envelope;

      const payloadHash = computePayloadHash(rawPayload);
      const id = `raw-${sourceSystem.toLowerCase()}-${entityCategory.toLowerCase()}-${externalId}`;
      const key = `${tenantId}:${sourceSystem}:${entityCategory}:${externalId}`;
      const existing = db.memoryTables.raw_source_records.get(key);
      const isDuplicate = Boolean(existing && existing.payload_hash === payloadHash);

      const record = {
        id,
        tenant_id: tenantId,
        connection_id: connectionId,
        source_system: sourceSystem,
        entity_category: entityCategory,
        external_id: externalId,
        raw_payload: rawPayload,
        payload_hash: payloadHash,
        source_updated_at: sourceUpdatedAt,
        retrieved_at: retrievedAt,
        ingestion_run_id: ingestionRunId,
        created_at: existing?.created_at || nowIso,
        is_duplicate: isDuplicate
      };

      db.memoryTables.raw_source_records.set(key, record);
      // Deduplicate tuples by primary key within the same batch so PostgreSQL ON CONFLICT doesn't hit duplicate row error
      dedupTuplesMap.set(key, [
        id,
        tenantId,
        connectionId,
        sourceSystem,
        entityCategory,
        externalId,
        JSON.stringify(rawPayload),
        payloadHash,
        sourceUpdatedAt,
        retrievedAt,
        ingestionRunId
      ]);

      results.push({ recordId: id, isDuplicate, payloadHash });
    }

    const tuples = Array.from(dedupTuplesMap.values());
    if (tuples.length > 0 && typeof db.bulkQuery === 'function') {
      try {
        await db.bulkQuery(
          `INSERT INTO raw_source_records (id, tenant_id, connection_id, source_system, entity_category, external_id, raw_payload, payload_hash, source_updated_at, retrieved_at, ingestion_run_id) VALUES`,
          tuples,
          (base) => `($${base}, $${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10})`,
          `ON CONFLICT (tenant_id, source_system, entity_category, external_id) DO UPDATE SET raw_payload = EXCLUDED.raw_payload, payload_hash = EXCLUDED.payload_hash, retrieved_at = EXCLUDED.retrieved_at, ingestion_run_id = EXCLUDED.ingestion_run_id`,
          40
        );
      } catch (e) {}
    }

    return results;
  },

  /**
   * Retrieve raw records for a tenant and source system
   */
  async getRawRecords(tenantId, options = {}) {
    const { sourceSystem, entityCategory, limit = 500 } = options;
    const records = [];

    for (const r of db.memoryTables.raw_source_records.values()) {
      if (r.tenant_id !== tenantId) continue;
      if (sourceSystem && r.source_system !== sourceSystem.toUpperCase()) continue;
      if (entityCategory && r.entity_category !== entityCategory.toUpperCase()) continue;
      records.push(r);
      if (records.length >= limit) break;
    }

    return records;
  }
};
