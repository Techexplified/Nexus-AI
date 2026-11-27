import crypto from 'crypto';
import { db } from '../services/db.js';

export const provenanceService = {
  /**
   * Record attribute-level source provenance.
   * Preserves competing values without overwriting across providers.
   */
  async recordAttributeValue({
    tenantId = 'default-tenant',
    canonicalEntityId,
    attributeName,
    attributeValue,
    sourceSystem,
    externalRecordId,
    sourceUpdatedAt = new Date().toISOString(),
    retrievedAt = new Date().toISOString(),
    ingestionRunId = null,
    validationStatus = 'VALID',
    skipDbWrite = false
  }) {
    if (!canonicalEntityId || !attributeName || !sourceSystem) {
      throw new Error('canonicalEntityId, attributeName, and sourceSystem are required for provenance tracking');
    }

    const id = `prov-${crypto.createHash('md5').update(`${tenantId}:${canonicalEntityId}:${sourceSystem}:${attributeName}`).digest('hex')}`;

    const record = {
      id,
      tenant_id: tenantId,
      canonical_entity_id: canonicalEntityId,
      attribute_name: attributeName,
      attribute_value: attributeValue,
      source_system: sourceSystem,
      external_record_id: externalRecordId,
      source_updated_at: sourceUpdatedAt,
      retrieved_at: retrievedAt,
      ingestion_run_id: ingestionRunId,
      validation_status: validationStatus
    };

    // Store in memory table keyed by id
    db.memoryTables.source_attribute_values.set(`${tenantId}:${id}`, record);

    if (!skipDbWrite) {
      try {
        await db.query(
          `INSERT INTO source_attribute_values (id, tenant_id, canonical_entity_id, attribute_name, attribute_value, source_system, external_record_id, source_updated_at, retrieved_at, ingestion_run_id, validation_status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (tenant_id, id)
           DO UPDATE SET attribute_value = EXCLUDED.attribute_value, source_updated_at = EXCLUDED.source_updated_at, retrieved_at = EXCLUDED.retrieved_at, validation_status = EXCLUDED.validation_status`,
          [id, tenantId, canonicalEntityId, attributeName, JSON.stringify(attributeValue), sourceSystem, externalRecordId, sourceUpdatedAt, retrievedAt, ingestionRunId, validationStatus]
        );
      } catch (e) {}
    }

    return record;
  },

  /**
   * Flush a batch of provenance records to Neon Postgres in a single bulkQuery
   */
  async flushBatch(records = []) {
    if (!Array.isArray(records) || records.length === 0 || typeof db.bulkQuery !== 'function') return;
    const dedup = new Map();
    for (const r of records) {
      dedup.set(`${r.tenant_id}:${r.id}`, [
        r.id,
        r.tenant_id,
        r.canonical_entity_id,
        r.attribute_name,
        JSON.stringify(r.attribute_value),
        r.source_system,
        r.external_record_id,
        r.source_updated_at,
        r.retrieved_at,
        r.ingestion_run_id,
        r.validation_status
      ]);
    }
    const tuples = Array.from(dedup.values());
    try {
      await db.bulkQuery(
        `INSERT INTO source_attribute_values (id, tenant_id, canonical_entity_id, attribute_name, attribute_value, source_system, external_record_id, source_updated_at, retrieved_at, ingestion_run_id, validation_status) VALUES`,
        tuples,
        (b) => `($${b}, $${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9}, $${b + 10})`,
        `ON CONFLICT (tenant_id, id) DO UPDATE SET attribute_value = EXCLUDED.attribute_value, source_updated_at = EXCLUDED.source_updated_at, retrieved_at = EXCLUDED.retrieved_at, validation_status = EXCLUDED.validation_status`,
        60
      );
    } catch (e) {}
  },

  /**
   * Batch record multiple attributes from an entity's normalization
   */
  async recordEntityAttributes(tenantId, canonicalEntityId, attributes = {}, sourceSystem, externalRecordId, options = {}) {
    const results = [];
    for (const [key, val] of Object.entries(attributes)) {
      if (val !== undefined) {
        const res = await this.recordAttributeValue({
          tenantId,
          canonicalEntityId,
          attributeName: key,
          attributeValue: val,
          sourceSystem,
          externalRecordId,
          ...options
        });
        results.push(res);
      }
    }
    return results;
  },

  /**
   * Retrieve all competing source values for an entity's attributes
   */
  async getEntityProvenance(tenantId, canonicalEntityId) {
    const records = [];
    for (const val of db.memoryTables.source_attribute_values.values()) {
      if (val.tenant_id === tenantId && val.canonical_entity_id === canonicalEntityId) {
        records.push(val);
      }
    }
    return records;
  },

  /**
   * Retrieve competing values specifically for an attribute name (e.g. 'department' from BambooHR vs Google)
   */
  async getAttributeCompetingValues(tenantId, canonicalEntityId, attributeName) {
    const records = [];
    for (const val of db.memoryTables.source_attribute_values.values()) {
      if (val.tenant_id === tenantId && val.canonical_entity_id === canonicalEntityId && val.attribute_name === attributeName) {
        records.push(val);
      }
    }
    return records;
  }
};

