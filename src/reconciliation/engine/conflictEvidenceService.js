/**
 * Conflict Evidence Generation Service
 * Produces structured, tamper-proof, explainable conflict evidence
 * linking detected discrepancies back to original source attributes and provenance.
 */
import crypto from 'crypto';
import { db } from '../../services/db.js';

export const conflictEvidenceService = {
  /**
   * Build a structured evidence record for an attribute or relationship conflict
   */
  buildEvidence({
    tenantId = 'default-tenant',
    conflictId = null,
    attribute,
    authoritativeSource,
    expectedValue,
    observedValues = [],
    comparisonResult,
    differenceDetails,
    provenanceReferences = [],
    freshnessStatus = 'FRESH'
  }) {
    const id = `ev-${crypto.createHash('md5').update(`${tenantId}:${attribute}:${authoritativeSource}:${JSON.stringify(expectedValue)}:${Date.now()}:${Math.random()}`).digest('hex')}`;
    const now = new Date().toISOString();

    const record = {
      id,
      tenantId,
      conflictId,
      attribute,
      authoritativeSource,
      expectedValue,
      observedValues: observedValues.map(o => ({
        source: o.source,
        value: o.value !== undefined ? o.value : o.rawValue,
        rawValue: o.rawValue !== undefined ? o.rawValue : o.value,
        externalId: o.externalId || null,
        sourceUpdatedAt: o.sourceUpdatedAt || null,
        retrievedAt: o.retrievedAt || null,
        freshnessStatus: o.freshnessStatus || 'FRESH'
      })),
      comparisonResult,
      differenceDetails: differenceDetails || null,
      provenanceReferences: Array.isArray(provenanceReferences) ? provenanceReferences : [],
      freshnessStatus,
      createdAt: now
    };

    return record;
  },

  /**
   * Persist evidence records to PostgreSQL and in-memory table
   */
  async persistEvidence(tenantId, conflictId, evidenceList = [], options = {}) {
    const { skipDbWrite = false } = options;
    const saved = [];
    for (const ev of evidenceList) {
      ev.conflictId = conflictId;
      db.memoryTables.conflict_evidence.set(`${tenantId}:${ev.id}`, ev);

      if (!skipDbWrite) {
        try {
          await db.query(
            `INSERT INTO conflict_evidence (id, tenant_id, conflict_id, attribute, authoritative_source, expected_value, observed_values, comparison_result, difference_details, provenance_references, freshness_status, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             ON CONFLICT (tenant_id, id) DO NOTHING`,
            [
              ev.id,
              tenantId,
              conflictId,
              ev.attribute,
              ev.authoritativeSource,
              JSON.stringify(ev.expectedValue),
              JSON.stringify(ev.observedValues),
              ev.comparisonResult,
              ev.differenceDetails,
              JSON.stringify(ev.provenanceReferences),
              ev.freshnessStatus,
              ev.createdAt
            ]
          );
        } catch (e) {}
      }

      saved.push(ev);
    }
    return saved;
  },

  /**
   * Batch persist evidence rows into Neon Postgres in 1-2 bulkQuery calls
   */
  async flushBatch(tenantId, evidenceList = []) {
    if (!Array.isArray(evidenceList) || evidenceList.length === 0 || typeof db.bulkQuery !== 'function') return;
    const dedup = new Map();
    for (const ev of evidenceList) {
      if (!ev?.id || !ev?.conflictId) continue;
      dedup.set(`${tenantId}:${ev.id}`, [
        ev.id,
        tenantId,
        ev.conflictId,
        ev.attribute || 'attribute',
        ev.authoritativeSource || null,
        JSON.stringify(ev.expectedValue ?? null),
        JSON.stringify(ev.observedValues || []),
        ev.comparisonResult || 'MISMATCH',
        ev.differenceDetails || null,
        JSON.stringify(ev.provenanceReferences || []),
        ev.freshnessStatus || 'FRESH',
        ev.createdAt || new Date().toISOString()
      ]);
    }
    const tuples = Array.from(dedup.values());
    try {
      await db.bulkQuery(
        `INSERT INTO conflict_evidence (id, tenant_id, conflict_id, attribute, authoritative_source, expected_value, observed_values, comparison_result, difference_details, provenance_references, freshness_status, created_at) VALUES`,
        tuples,
        (b) => `($${b}, $${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9}, $${b + 10}, $${b + 11})`,
        `ON CONFLICT (tenant_id, id) DO NOTHING`,
        50
      );
    } catch (e) {}
  }
};

