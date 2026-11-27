import { db, initDbSchema } from '../services/db.js';
import { ingestionOrchestrator } from '../ingestion/ingestionOrchestrator.js';
import { bamboohrMapper } from '../normalization/mappers/bamboohrMapper.js';
import { miradoreMapper } from '../normalization/mappers/miradoreMapper.js';
import { googleIdentityMapper } from '../normalization/mappers/googleIdentityMapper.js';
import { jiraAssetsMapper } from '../normalization/mappers/jiraAssetsMapper.js';
import { jsmMapper } from '../normalization/mappers/jsmMapper.js';
import { dataQualityService } from '../validation/dataQualityService.js';
import { provenanceService } from '../provenance/provenanceService.js';
import { entityResolutionService } from '../entity-resolution/entityResolutionService.js';
import { relationshipService } from '../relationships/relationshipService.js';
import { ingestionLogger } from '../ingestion/ingestionLogger.js';

function toValidIsoTimestamp(val) {
  if (!val) return new Date().toISOString();
  const d = new Date(val);
  if (!isNaN(d.getTime())) return d.toISOString();
  return new Date().toISOString();
}

export const dataFoundationOrchestrator = {
  /**
   * Run full data foundation cycle: Ingestion -> Raw Storage -> Canonical Normalization -> Validation -> Provenance -> Entity Resolution -> Relationships
   */
  async runFullCycle(tenantId = 'default-tenant', options = {}) {
    await initDbSchema();
    ingestionLogger.info('DATA_FOUNDATION', tenantId, 'Starting full Data Foundation synchronization cycle');

    // 1. Ingestion Layer: Fetch live data from all 5 integrations and batch-store in raw_source_records
    const ingestionRes = await ingestionOrchestrator.ingestAll(tenantId, options);
    const rawEnvelopes = [];
    for (const res of Object.values(ingestionRes.results || {})) {
      if (Array.isArray(res.envelopes)) {
        rawEnvelopes.push(...res.envelopes);
      }
    }

    // 2. Normalize and Process raw envelopes into canonical database tables
    const processingRes = await this.processEnvelopes(tenantId, rawEnvelopes, options);

    return {
      success: true,
      tenantId,
      timestamp: new Date().toISOString(),
      ingestionSummary: {
        totalRetrieved: ingestionRes.totalRetrieved,
        totalStored: ingestionRes.totalStored,
        sources: Object.keys(ingestionRes.results || {})
      },
      ...processingRes
    };
  },

  /**
   * Reprocess existing raw records stored in database (without making external API calls)
   */
  async reprocessHistoricalRawRecords(tenantId = 'default-tenant', options = {}) {
    ingestionLogger.info('DATA_FOUNDATION', tenantId, 'Reprocessing historical raw records from database');

    const rawRecords = [];
    for (const rec of db.memoryTables.raw_source_records.values()) {
      if (rec.tenant_id === tenantId) {
        rawRecords.push({
          tenantId: rec.tenant_id,
          sourceSystem: rec.source_system,
          entityCategory: rec.entity_category,
          externalId: rec.external_id,
          retrievedAt: rec.retrieved_at,
          sourceUpdatedAt: rec.source_updated_at,
          rawPayload: rec.raw_payload,
          connectionId: rec.connection_id,
          ingestionRunId: rec.ingestion_run_id
        });
      }
    }

    return this.processEnvelopes(tenantId, rawRecords, { ...options, isReprocess: true });
  },

  /**
   * Process raw envelopes into canonical entities, validate, attach provenance, and generate relationships
   */
  async processEnvelopes(tenantId, envelopes = [], options = {}) {
    const canonicalEntities = {
      employees: [],
      identities: [],
      devices: [],
      assets: [],
      serviceRecords: [],
      groups: [],
      orgUnits: []
    };

    let totalNormalized = 0;
    let totalFailed = 0;
    const validationBatch = [];
    const provenanceBatch = [];

    for (const env of envelopes) {
      try {
        const sys = String(env.sourceSystem).toUpperCase();
        const cat = String(env.entityCategory).toUpperCase();

        if (sys === 'BAMBOOHR' && cat === 'EMPLOYEE') {
          const emp = bamboohrMapper.mapToCanonical(env, tenantId);
          db.memoryTables.canonical_employees?.set(`${tenantId}:${emp.canonicalId}`, { ...emp, tenant_id: tenantId });
          const valRes = await dataQualityService.recordValidation(tenantId, emp, { skipDbWrite: true });
          if (valRes?.record) validationBatch.push(valRes.record);
          const provRes = await provenanceService.recordEntityAttributes(tenantId, emp.canonicalId, {
            fullName: emp.identity?.fullName,
            primaryEmail: emp.identity?.primaryEmail,
            employmentStatus: emp.employment?.employmentStatus,
            department: emp.employment?.department
          }, sys, env.externalId, { skipDbWrite: true });
          provenanceBatch.push(...provRes);
          canonicalEntities.employees.push(emp);
          totalNormalized++;
        } else if (sys === 'MIRADORE' && cat === 'DEVICE') {
          const dev = miradoreMapper.mapToCanonical(env, tenantId);
          db.memoryTables.canonical_devices?.set(`${tenantId}:${dev.canonicalId}`, { ...dev, tenant_id: tenantId });
          const valRes = await dataQualityService.recordValidation(tenantId, dev, { skipDbWrite: true });
          if (valRes?.record) validationBatch.push(valRes.record);
          const provRes = await provenanceService.recordEntityAttributes(tenantId, dev.canonicalId, {
            hostname: dev.deviceIdentity?.hostname,
            serialNumber: dev.deviceIdentity?.cleanSerialNumber,
            complianceStatus: dev.management?.complianceStatus
          }, sys, env.externalId, { skipDbWrite: true });
          provenanceBatch.push(...provRes);
          canonicalEntities.devices.push(dev);
          totalNormalized++;
        } else if (sys === 'GOOGLE_CLOUD_IDENTITY') {
          if (cat === 'DIGITAL_IDENTITY') {
            const ident = googleIdentityMapper.mapUserToIdentity(env, tenantId);
            db.memoryTables.canonical_digital_identities?.set(`${tenantId}:${ident.canonicalId}`, { ...ident, tenant_id: tenantId });
            const valRes = await dataQualityService.recordValidation(tenantId, ident, { skipDbWrite: true });
            if (valRes?.record) validationBatch.push(valRes.record);
            const provRes = await provenanceService.recordEntityAttributes(tenantId, ident.canonicalId, {
              email: ident.email,
              accountStatus: ident.accountStatus,
              isAdmin: ident.isAdmin
            }, sys, env.externalId, { skipDbWrite: true });
            provenanceBatch.push(...provRes);
            canonicalEntities.identities.push(ident);
            totalNormalized++;
          } else if (cat === 'GROUP') {
            const grp = googleIdentityMapper.mapGroupToCanonical(env, tenantId);
            db.memoryTables.canonical_groups?.set(`${tenantId}:${grp.canonicalId}`, { ...grp, tenant_id: tenantId });
            const valRes = await dataQualityService.recordValidation(tenantId, grp, { skipDbWrite: true });
            if (valRes?.record) validationBatch.push(valRes.record);
            canonicalEntities.groups.push(grp);
            totalNormalized++;
          } else if (cat === 'ORGANIZATIONAL_UNIT') {
            const ou = googleIdentityMapper.mapOrgUnitToCanonical(env, tenantId);
            db.memoryTables.canonical_organizational_units?.set(`${tenantId}:${ou.canonicalId}`, { ...ou, tenant_id: tenantId });
            const valRes = await dataQualityService.recordValidation(tenantId, ou, { skipDbWrite: true });
            if (valRes?.record) validationBatch.push(valRes.record);
            canonicalEntities.orgUnits.push(ou);
            totalNormalized++;
          }
        } else if (sys === 'JIRA_ASSETS' && cat === 'ASSET') {
          const asset = jiraAssetsMapper.mapToCanonical(env, tenantId);
          db.memoryTables.canonical_assets?.set(`${tenantId}:${asset.canonicalId}`, { ...asset, tenant_id: tenantId });
          const valRes = await dataQualityService.recordValidation(tenantId, asset, { skipDbWrite: true });
          if (valRes?.record) validationBatch.push(valRes.record);
          const provRes = await provenanceService.recordEntityAttributes(tenantId, asset.canonicalId, {
            assetName: asset.assetName,
            serialNumber: asset.cleanSerialNumber,
            assetStatus: asset.assetStatus
          }, sys, env.externalId, { skipDbWrite: true });
          provenanceBatch.push(...provRes);
          canonicalEntities.assets.push(asset);
          totalNormalized++;
        } else if (sys === 'JSM' && cat === 'SERVICE_RECORD') {
          const srv = jsmMapper.mapToCanonical(env, tenantId);
          db.memoryTables.canonical_service_records?.set(`${tenantId}:${srv.canonicalId}`, { ...srv, tenant_id: tenantId });
          const valRes = await dataQualityService.recordValidation(tenantId, srv, { skipDbWrite: true });
          if (valRes?.record) validationBatch.push(valRes.record);
          const provRes = await provenanceService.recordEntityAttributes(tenantId, srv.canonicalId, {
            issueKey: srv.issueKey,
            status: srv.status,
            priority: srv.priority
          }, sys, env.externalId, { skipDbWrite: true });
          provenanceBatch.push(...provRes);
          canonicalEntities.serviceRecords.push(srv);
          totalNormalized++;
        }
      } catch (err) {
        totalFailed++;
        ingestionLogger.error('NORMALIZATION', tenantId, `Failed to normalize record: ${env.externalId}`, err);
      }
    }

    // 3. Entity Resolution Engine: Match records across integrations BEFORE persisting canonical entities
    // so linkedEmployeeId / linkedDeviceId are written to Neon Postgres cleanly
    const resolutionRes = await entityResolutionService.resolveEntities({
      employees: canonicalEntities.employees,
      identities: canonicalEntities.identities,
      devices: canonicalEntities.devices,
      assets: canonicalEntities.assets
    }, tenantId);

    // Batch-flush all canonical entities, validations, provenance, and relationships concurrently to stay well under Forge's 25s limit
    const [, , , relationships] = await Promise.all([
      this.flushCanonicalEntitiesBatch(tenantId, canonicalEntities),
      dataQualityService.flushBatch(validationBatch),
      provenanceService.flushBatch(provenanceBatch),
      relationshipService.generateRelationshipsForTenant({
        employees: canonicalEntities.employees,
        identities: canonicalEntities.identities,
        devices: canonicalEntities.devices,
        assets: canonicalEntities.assets,
        serviceRecords: canonicalEntities.serviceRecords,
        groups: canonicalEntities.groups
      }, tenantId)
    ]);

    // 5. Data Quality Report
    const qualityReport = await dataQualityService.getQualityReport(tenantId);

    return {
      tenantId,
      totalNormalized,
      totalFailed,
      counts: {
        employees: canonicalEntities.employees.length,
        identities: canonicalEntities.identities.length,
        devices: canonicalEntities.devices.length,
        assets: canonicalEntities.assets.length,
        serviceRecords: canonicalEntities.serviceRecords.length,
        groups: canonicalEntities.groups.length,
        orgUnits: canonicalEntities.orgUnits.length
      },
      entityResolution: resolutionRes.stats,
      relationshipsCount: relationships.length,
      qualityScore: qualityReport.qualityScore,
      qualityReport
    };
  },

  /**
   * Helper to persist canonical entity into table
   */
  async saveCanonicalEntity(tableName, entity, tenantId) {
    const key = `${tenantId}:${entity.canonicalId}`;
    db.memoryTables[tableName]?.set(key, { ...entity, tenant_id: tenantId });

    try {
      if (tableName === 'canonical_employees') {
        await db.query(
          `INSERT INTO canonical_employees (canonical_id, tenant_id, employee_id, first_name, last_name, full_name, primary_email, secondary_email, department, designation, employment_status, joining_date, termination_date, manager_canonical_id, employee_type, business_unit, location, country, source_references)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
           ON CONFLICT (tenant_id, canonical_id) DO UPDATE SET full_name = EXCLUDED.full_name, primary_email = EXCLUDED.primary_email, employment_status = EXCLUDED.employment_status, updated_at = NOW()`,
          [entity.canonicalId, tenantId, entity.identity?.employeeId, entity.identity?.firstName, entity.identity?.lastName, entity.identity?.fullName, entity.identity?.primaryEmail, entity.identity?.secondaryEmail, entity.employment?.department, entity.employment?.designation, entity.employment?.employmentStatus, entity.employment?.joiningDate, entity.employment?.terminationDate, entity.employment?.managerCanonicalId, entity.employment?.employeeType, entity.organization?.businessUnit, entity.organization?.location, entity.organization?.country, JSON.stringify(entity.sourceReferences || [])]
        );
      } else if (tableName === 'canonical_digital_identities') {
        await db.query(
          `INSERT INTO canonical_digital_identities (canonical_id, tenant_id, provider, external_user_id, username, email, account_status, is_admin, organizational_unit, groups, linked_employee_id, source_references)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           ON CONFLICT (tenant_id, canonical_id) DO UPDATE SET email = EXCLUDED.email, account_status = EXCLUDED.account_status, updated_at = NOW()`,
          [entity.canonicalId, tenantId, entity.provider, entity.externalUserId, entity.username, entity.email, entity.accountStatus, entity.isAdmin, entity.organizationalUnit, JSON.stringify(entity.groups || []), entity.linkedEmployeeId, JSON.stringify(entity.sourceReferences || [])]
        );
      } else if (tableName === 'canonical_devices') {
        await db.query(
          `INSERT INTO canonical_devices (canonical_id, tenant_id, hostname, serial_number, clean_serial_number, hardware_uuid, manufacturer, model, external_device_id, os_name, os_version, os_architecture, enrollment_status, compliance_status, last_check_in, management_provider, assigned_employee_id, source_references)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
           ON CONFLICT (tenant_id, canonical_id) DO UPDATE SET hostname = EXCLUDED.hostname, compliance_status = EXCLUDED.compliance_status, updated_at = NOW()`,
          [entity.canonicalId, tenantId, entity.deviceIdentity?.hostname, entity.deviceIdentity?.serialNumber, entity.deviceIdentity?.cleanSerialNumber, entity.deviceIdentity?.hardwareUuid, entity.deviceIdentity?.manufacturer, entity.deviceIdentity?.model, entity.deviceIdentity?.externalDeviceId, entity.operatingSystem?.name, entity.operatingSystem?.version, entity.operatingSystem?.architecture, entity.management?.enrollmentStatus, entity.management?.complianceStatus, entity.management?.lastCheckIn, entity.management?.managementProvider, entity.assignedEmployeeId, JSON.stringify(entity.sourceReferences || [])]
        );
      } else if (tableName === 'canonical_assets') {
        await db.query(
          `INSERT INTO canonical_assets (canonical_id, tenant_id, external_asset_id, object_type, asset_name, asset_category, serial_number, clean_serial_number, asset_status, lifecycle_status, assigned_employee_id, linked_device_id, location, source_references)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           ON CONFLICT (tenant_id, canonical_id) DO UPDATE SET asset_name = EXCLUDED.asset_name, asset_status = EXCLUDED.asset_status, updated_at = NOW()`,
          [entity.canonicalId, tenantId, entity.externalAssetId, entity.objectType, entity.assetName, entity.assetCategory, entity.serialNumber, entity.cleanSerialNumber, entity.assetStatus, entity.lifecycleStatus, entity.assignedEmployeeId, entity.linkedDeviceId, entity.location, JSON.stringify(entity.sourceReferences || [])]
        );
      } else if (tableName === 'canonical_service_records') {
        await db.query(
          `INSERT INTO canonical_service_records (canonical_id, tenant_id, issue_key, issue_id, issue_type, summary, description, status, priority, reporter_identity_id, assignee_identity_id, related_employee_id, related_device_id, related_asset_id, created_at, updated_at, source_references)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
           ON CONFLICT (tenant_id, canonical_id) DO UPDATE SET status = EXCLUDED.status, summary = EXCLUDED.summary, updated_at = NOW()`,
          [entity.canonicalId, tenantId, entity.issueKey, entity.issueId, entity.issueType, entity.summary, entity.description, entity.status, entity.priority, entity.reporterIdentityId, entity.assigneeIdentityId, entity.relatedEmployeeId, entity.relatedDeviceId, entity.relatedAssetId, toValidIsoTimestamp(entity.createdAt), toValidIsoTimestamp(entity.updatedAt), JSON.stringify(entity.sourceReferences || [])]
        );
      }
    } catch (e) {}
  },

  /**
   * Batch-flush all canonical entities into Neon Postgres (1 bulkQuery per table instead of N sequential calls)
   */
  async flushCanonicalEntitiesBatch(tenantId, canonicalEntities = {}) {
    if (typeof db.bulkQuery !== 'function') return;

    const dedupById = (arr) => {
      const m = new Map();
      for (const item of arr || []) {
        if (item?.canonicalId) m.set(item.canonicalId, item);
      }
      return Array.from(m.values());
    };

    try {
      const employees = dedupById(canonicalEntities.employees);
      if (employees.length > 0) {
        const tuples = employees.map((entity) => [
          entity.canonicalId, tenantId, entity.identity?.employeeId || null, entity.identity?.firstName || null,
          entity.identity?.lastName || null, entity.identity?.fullName || null, entity.identity?.primaryEmail || null,
          entity.identity?.secondaryEmail || null, entity.employment?.department || null, entity.employment?.designation || null,
          entity.employment?.employmentStatus || 'ACTIVE', entity.employment?.joiningDate || null, entity.employment?.terminationDate || null,
          entity.employment?.managerCanonicalId || null, entity.employment?.employeeType || null, entity.organization?.businessUnit || null,
          entity.organization?.location || null, entity.organization?.country || null, JSON.stringify(entity.sourceReferences || [])
        ]);
        await db.bulkQuery(
          `INSERT INTO canonical_employees (canonical_id, tenant_id, employee_id, first_name, last_name, full_name, primary_email, secondary_email, department, designation, employment_status, joining_date, termination_date, manager_canonical_id, employee_type, business_unit, location, country, source_references) VALUES`,
          tuples,
          (b) => `($${b}, $${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9}, $${b + 10}, $${b + 11}, $${b + 12}, $${b + 13}, $${b + 14}, $${b + 15}, $${b + 16}, $${b + 17}, $${b + 18})`,
          `ON CONFLICT (tenant_id, canonical_id) DO UPDATE SET full_name = EXCLUDED.full_name, primary_email = EXCLUDED.primary_email, department = EXCLUDED.department, designation = EXCLUDED.designation, employment_status = EXCLUDED.employment_status, source_references = EXCLUDED.source_references, updated_at = NOW()`,
          40
        );
      }

      const identities = dedupById(canonicalEntities.identities);
      if (identities.length > 0) {
        const tuples = identities.map((entity) => [
          entity.canonicalId, tenantId, entity.provider || 'GOOGLE_CLOUD_IDENTITY', entity.externalUserId || null,
          entity.username || null, entity.email || null, entity.accountStatus || 'ACTIVE', Boolean(entity.isAdmin),
          entity.organizationalUnit || null, JSON.stringify(entity.groups || []), entity.linkedEmployeeId || null,
          JSON.stringify(entity.sourceReferences || [])
        ]);
        await db.bulkQuery(
          `INSERT INTO canonical_digital_identities (canonical_id, tenant_id, provider, external_user_id, username, email, account_status, is_admin, organizational_unit, groups, linked_employee_id, source_references) VALUES`,
          tuples,
          (b) => `($${b}, $${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9}, $${b + 10}, $${b + 11})`,
          `ON CONFLICT (tenant_id, canonical_id) DO UPDATE SET email = EXCLUDED.email, account_status = EXCLUDED.account_status, organizational_unit = EXCLUDED.organizational_unit, linked_employee_id = EXCLUDED.linked_employee_id, source_references = EXCLUDED.source_references, updated_at = NOW()`,
          40
        );
      }

      const devices = dedupById(canonicalEntities.devices);
      if (devices.length > 0) {
        const tuples = devices.map((entity) => [
          entity.canonicalId, tenantId, entity.deviceIdentity?.hostname || null, entity.deviceIdentity?.serialNumber || null,
          entity.deviceIdentity?.cleanSerialNumber || null, entity.deviceIdentity?.hardwareUuid || null,
          entity.deviceIdentity?.manufacturer || null, entity.deviceIdentity?.model || null, entity.deviceIdentity?.externalDeviceId || null,
          entity.operatingSystem?.name || null, entity.operatingSystem?.version || null, entity.operatingSystem?.architecture || null,
          entity.management?.enrollmentStatus || null, entity.management?.complianceStatus || null, entity.management?.lastCheckIn || null,
          entity.management?.managementProvider || 'MIRADORE', entity.assignedEmployeeId || null, JSON.stringify(entity.sourceReferences || [])
        ]);
        await db.bulkQuery(
          `INSERT INTO canonical_devices (canonical_id, tenant_id, hostname, serial_number, clean_serial_number, hardware_uuid, manufacturer, model, external_device_id, os_name, os_version, os_architecture, enrollment_status, compliance_status, last_check_in, management_provider, assigned_employee_id, source_references) VALUES`,
          tuples,
          (b) => `($${b}, $${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9}, $${b + 10}, $${b + 11}, $${b + 12}, $${b + 13}, $${b + 14}, $${b + 15}, $${b + 16}, $${b + 17})`,
          `ON CONFLICT (tenant_id, canonical_id) DO UPDATE SET hostname = EXCLUDED.hostname, compliance_status = EXCLUDED.compliance_status, assigned_employee_id = EXCLUDED.assigned_employee_id, source_references = EXCLUDED.source_references, updated_at = NOW()`,
          40
        );
      }

      const assets = dedupById(canonicalEntities.assets);
      if (assets.length > 0) {
        const tuples = assets.map((entity) => [
          entity.canonicalId, tenantId, entity.externalAssetId || null, entity.objectType || null, entity.assetName || null,
          entity.assetCategory || null, entity.serialNumber || null, entity.cleanSerialNumber || null, entity.assetStatus || null,
          entity.lifecycleStatus || null, entity.assignedEmployeeId || null, entity.linkedDeviceId || null, entity.location || null,
          JSON.stringify(entity.sourceReferences || [])
        ]);
        await db.bulkQuery(
          `INSERT INTO canonical_assets (canonical_id, tenant_id, external_asset_id, object_type, asset_name, asset_category, serial_number, clean_serial_number, asset_status, lifecycle_status, assigned_employee_id, linked_device_id, location, source_references) VALUES`,
          tuples,
          (b) => `($${b}, $${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9}, $${b + 10}, $${b + 11}, $${b + 12}, $${b + 13})`,
          `ON CONFLICT (tenant_id, canonical_id) DO UPDATE SET asset_name = EXCLUDED.asset_name, asset_status = EXCLUDED.asset_status, assigned_employee_id = EXCLUDED.assigned_employee_id, linked_device_id = EXCLUDED.linked_device_id, source_references = EXCLUDED.source_references, updated_at = NOW()`,
          40
        );
      }

      const serviceRecords = dedupById(canonicalEntities.serviceRecords);
      if (serviceRecords.length > 0) {
        const tuples = serviceRecords.map((entity) => [
          entity.canonicalId, tenantId, entity.issueKey || null, entity.issueId || null, entity.issueType || null,
          entity.summary || null, entity.description || null, entity.status || null, entity.priority || null,
          entity.reporterIdentityId || null, entity.assigneeIdentityId || null, entity.relatedEmployeeId || null,
          entity.relatedDeviceId || null, entity.relatedAssetId || null, toValidIsoTimestamp(entity.createdAt),
          toValidIsoTimestamp(entity.updatedAt), JSON.stringify(entity.sourceReferences || [])
        ]);
        await db.bulkQuery(
          `INSERT INTO canonical_service_records (canonical_id, tenant_id, issue_key, issue_id, issue_type, summary, description, status, priority, reporter_identity_id, assignee_identity_id, related_employee_id, related_device_id, related_asset_id, created_at, updated_at, source_references) VALUES`,
          tuples,
          (b) => `($${b}, $${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9}, $${b + 10}, $${b + 11}, $${b + 12}, $${b + 13}, $${b + 14}, $${b + 15}, $${b + 16})`,
          `ON CONFLICT (tenant_id, canonical_id) DO UPDATE SET status = EXCLUDED.status, summary = EXCLUDED.summary, updated_at = NOW()`,
          40
        );
      }
    } catch (e) {
      console.warn('[DataFoundation] Batch canonical flush notice:', e.message);
    }
  },

  /**
   * Get complete Data Foundation summary for the dashboard
   */
  async getFoundationOverview(tenantId = 'default-tenant') {
    const counts = {
      employees: 0,
      identities: 0,
      devices: 0,
      assets: 0,
      serviceRecords: 0,
      groups: 0,
      orgUnits: 0
    };

    for (const e of db.memoryTables.canonical_employees.values()) if (e.tenant_id === tenantId) counts.employees++;
    for (const e of db.memoryTables.canonical_digital_identities.values()) if (e.tenant_id === tenantId) counts.identities++;
    for (const e of db.memoryTables.canonical_devices.values()) if (e.tenant_id === tenantId) counts.devices++;
    for (const e of db.memoryTables.canonical_assets.values()) if (e.tenant_id === tenantId) counts.assets++;
    for (const e of db.memoryTables.canonical_service_records.values()) if (e.tenant_id === tenantId) counts.serviceRecords++;
    for (const e of db.memoryTables.canonical_groups.values()) if (e.tenant_id === tenantId) counts.groups++;
    for (const e of db.memoryTables.canonical_organizational_units.values()) if (e.tenant_id === tenantId) counts.orgUnits++;

    // Integration ingestion statuses
    const integrations = [
      { id: 'bamboohr', name: 'BambooHR', category: 'HR Information', status: 'Connected', records: counts.employees },
      { id: 'miradore', name: 'Miradore MDM', category: 'Device Management', status: 'Connected', records: counts.devices },
      { id: 'google_identity', name: 'Google Cloud Identity', category: 'Directory & Groups', status: 'Connected', records: counts.identities + counts.groups + counts.orgUnits },
      { id: 'jira_assets', name: 'Jira Assets', category: 'CMDB & Assets', status: 'Connected', records: counts.assets },
      { id: 'jsm', name: 'Jira Service Management', category: 'Service Records', status: 'Connected', records: counts.serviceRecords }
    ];

    const qualityReport = await dataQualityService.getQualityReport(tenantId);
    const relationships = await relationshipService.getAllRelationships(tenantId);

    return {
      tenantId,
      integrations,
      counts,
      relationshipsCount: relationships.length,
      quality: qualityReport
    };
  }
};

