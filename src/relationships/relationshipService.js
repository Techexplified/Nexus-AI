import crypto from 'crypto';
import { db } from '../services/db.js';

export const RELATIONSHIP_TYPES = {
  HAS_IDENTITY: 'HAS_IDENTITY',
  ASSIGNED_DEVICE: 'ASSIGNED_DEVICE',
  OWNS_ASSET: 'OWNS_ASSET',
  REPRESENTED_BY: 'REPRESENTED_BY',
  MEMBER_OF: 'MEMBER_OF',
  BELONGS_TO: 'BELONGS_TO',
  REPORTED_BY: 'REPORTED_BY',
  ASSIGNED_TO: 'ASSIGNED_TO',
  REFERENCES_DEVICE: 'REFERENCES_DEVICE',
  REFERENCES_ASSET: 'REFERENCES_ASSET'
};

export const relationshipService = {
  /**
   * Create or update a graph relationship between two canonical entities
   */
  async createRelationship({
    tenantId = 'default-tenant',
    sourceCanonicalId,
    relationshipType,
    targetCanonicalId,
    sourceSystem = 'NEXUS_AI',
    externalRelationshipId = null,
    confidence = 1.0,
    validFrom = new Date().toISOString(),
    validTo = null,
    skipDbWrite = false
  }) {
    if (!sourceCanonicalId || !targetCanonicalId || !relationshipType) {
      throw new Error('sourceCanonicalId, targetCanonicalId, and relationshipType are required to create a relationship');
    }

    const id = `rel-${crypto.createHash('md5').update(`${tenantId}:${sourceCanonicalId}:${relationshipType}:${targetCanonicalId}`).digest('hex')}`;
    const now = new Date().toISOString();

    const record = {
      id,
      tenant_id: tenantId,
      source_canonical_id: sourceCanonicalId,
      relationship_type: relationshipType,
      target_canonical_id: targetCanonicalId,
      source_system: sourceSystem,
      external_relationship_id: externalRelationshipId,
      confidence: parseFloat(confidence) || 1.0,
      valid_from: validFrom,
      valid_to: validTo,
      created_at: now,
      updated_at: now
    };

    db.memoryTables.entity_relationships.set(`${tenantId}:${id}`, record);

    if (!skipDbWrite) {
      try {
        await db.query(
          `INSERT INTO entity_relationships (id, tenant_id, source_canonical_id, relationship_type, target_canonical_id, source_system, external_relationship_id, confidence, valid_from, valid_to, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           ON CONFLICT (tenant_id, id)
           DO UPDATE SET confidence = EXCLUDED.confidence, valid_to = EXCLUDED.valid_to, updated_at = EXCLUDED.updated_at`,
          [id, tenantId, sourceCanonicalId, relationshipType, targetCanonicalId, sourceSystem, externalRelationshipId, record.confidence, validFrom, validTo, now, now]
        );
      } catch (e) {}
    }

    return record;
  },

  /**
   * Flush a batch of relationships to Neon Postgres in a single bulkQuery
   */
  async flushBatch(records = []) {
    if (!Array.isArray(records) || records.length === 0 || typeof db.bulkQuery !== 'function') return;
    const dedup = new Map();
    for (const r of records) {
      dedup.set(`${r.tenant_id}:${r.id}`, [
        r.id,
        r.tenant_id,
        r.source_canonical_id,
        r.relationship_type,
        r.target_canonical_id,
        r.source_system,
        r.external_relationship_id,
        r.confidence,
        r.valid_from,
        r.valid_to,
        r.created_at,
        r.updated_at
      ]);
    }
    const tuples = Array.from(dedup.values());
    try {
      await db.bulkQuery(
        `INSERT INTO entity_relationships (id, tenant_id, source_canonical_id, relationship_type, target_canonical_id, source_system, external_relationship_id, confidence, valid_from, valid_to, created_at, updated_at) VALUES`,
        tuples,
        (b) => `($${b}, $${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9}, $${b + 10}, $${b + 11})`,
        `ON CONFLICT (tenant_id, id) DO UPDATE SET confidence = EXCLUDED.confidence, valid_to = EXCLUDED.valid_to, updated_at = EXCLUDED.updated_at`,
        60
      );
    } catch (e) {}
  },

  /**
   * Bulk generate relationships from matched entities
   */
  async generateRelationshipsForTenant({ employees = [], identities = [], devices = [], assets = [], serviceRecords = [], groups = [] }, tenantId = 'default-tenant') {
    const relationships = [];

    // 1. Employee -> HAS_IDENTITY -> Digital Identity
    for (const ident of identities) {
      if (ident.linkedEmployeeId) {
        const emp = employees.find(e => e.canonicalId === ident.linkedEmployeeId || e.identity?.employeeId === ident.linkedEmployeeId);
        if (emp) {
          const rel = await this.createRelationship({
            tenantId,
            sourceCanonicalId: emp.canonicalId,
            relationshipType: RELATIONSHIP_TYPES.HAS_IDENTITY,
            targetCanonicalId: ident.canonicalId,
            sourceSystem: ident.provider || 'GOOGLE_CLOUD_IDENTITY',
            confidence: 1.0,
            skipDbWrite: true
          });
          relationships.push(rel);
        }
      }
    }

    // 2. Employee -> ASSIGNED_DEVICE -> Device
    for (const dev of devices) {
      if (dev.assignedEmployeeId) {
        const emp = employees.find(e => 
          (e.identity?.primaryEmail && e.identity.primaryEmail.toLowerCase() === dev.assignedEmployeeId.toLowerCase()) ||
          e.canonicalId === dev.assignedEmployeeId
        );
        if (emp) {
          const rel = await this.createRelationship({
            tenantId,
            sourceCanonicalId: emp.canonicalId,
            relationshipType: RELATIONSHIP_TYPES.ASSIGNED_DEVICE,
            targetCanonicalId: dev.canonicalId,
            sourceSystem: dev.management?.managementProvider || 'MIRADORE',
            confidence: 0.95,
            skipDbWrite: true
          });
          relationships.push(rel);
        }
      }
    }

    // 3. Device -> REPRESENTED_BY -> Asset
    for (const asset of assets) {
      if (asset.cleanSerialNumber) {
        const dev = devices.find(d => d.deviceIdentity?.cleanSerialNumber === asset.cleanSerialNumber);
        if (dev) {
          const rel = await this.createRelationship({
            tenantId,
            sourceCanonicalId: dev.canonicalId,
            relationshipType: RELATIONSHIP_TYPES.REPRESENTED_BY,
            targetCanonicalId: asset.canonicalId,
            sourceSystem: 'JIRA_ASSETS',
            confidence: 1.0,
            skipDbWrite: true
          });
          relationships.push(rel);
        }
      }
    }

    // 4. Service Record relationships
    for (const srv of serviceRecords) {
      if (srv.relatedAssetId) {
        const asset = assets.find(a => a.externalAssetId === srv.relatedAssetId);
        if (asset) {
          const rel = await this.createRelationship({
            tenantId,
            sourceCanonicalId: srv.canonicalId,
            relationshipType: RELATIONSHIP_TYPES.REFERENCES_ASSET,
            targetCanonicalId: asset.canonicalId,
            sourceSystem: 'JSM',
            confidence: 0.90,
            skipDbWrite: true
          });
          relationships.push(rel);
        }
      }
      if (srv.relatedDeviceId) {
        const dev = devices.find(d => (d.deviceIdentity?.hostname || '').includes(srv.relatedDeviceId));
        if (dev) {
          const rel = await this.createRelationship({
            tenantId,
            sourceCanonicalId: srv.canonicalId,
            relationshipType: RELATIONSHIP_TYPES.REFERENCES_DEVICE,
            targetCanonicalId: dev.canonicalId,
            sourceSystem: 'JSM',
            confidence: 0.85,
            skipDbWrite: true
          });
          relationships.push(rel);
        }
      }
    }

    await this.flushBatch(relationships);
    return relationships;
  },

  /**
   * Query relationships for a specific canonical entity
   */
  async getEntityRelationships(tenantId, canonicalId) {
    const results = [];
    for (const rel of db.memoryTables.entity_relationships.values()) {
      if (rel.tenant_id === tenantId && (rel.source_canonical_id === canonicalId || rel.target_canonical_id === canonicalId)) {
        results.push(rel);
      }
    }
    return results;
  },

  /**
   * Get all relationships for a tenant
   */
  async getAllRelationships(tenantId) {
    const results = [];
    for (const rel of db.memoryTables.entity_relationships.values()) {
      if (rel.tenant_id === tenantId) {
        results.push(rel);
      }
    }
    return results;
  }
};

