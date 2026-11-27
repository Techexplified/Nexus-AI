/**
 * Entity Retrieval Service
 * Retrieves normalized canonical entities, graph relationships, and attribute provenance
 * scoped strictly to a tenant for reconciliation evaluation.
 */
import { db, initDbSchema } from '../../services/db.js';
import { EntityTypes } from '../../normalization/schemas/canonicalSchemas.js';

function parseJsonSafe(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try { return JSON.parse(val); } catch (e) { return fallback; }
  }
  return val;
}

function hydrateEmployeeRow(r) {
  if (r.identity && r.employment) return r;
  return {
    ...r,
    canonicalId: r.canonicalId || r.canonical_id,
    tenantId: r.tenantId || r.tenant_id,
    entityType: 'EMPLOYEE',
    identity: {
      employeeId: r.employee_id,
      firstName: r.first_name,
      lastName: r.last_name,
      fullName: r.full_name,
      primaryEmail: r.primary_email,
      secondaryEmail: r.secondary_email
    },
    employment: {
      department: r.department,
      designation: r.designation,
      employmentStatus: r.employment_status || 'ACTIVE',
      joiningDate: r.joining_date,
      terminationDate: r.termination_date,
      managerCanonicalId: r.manager_canonical_id,
      employeeType: r.employee_type
    },
    organization: {
      businessUnit: r.business_unit,
      location: r.location,
      country: r.country
    },
    sourceReferences: parseJsonSafe(r.source_references, []),
    metadata: { updatedAt: r.updated_at || r.last_normalized_at || new Date().toISOString() }
  };
}

function hydrateIdentityRow(r) {
  if (r.canonicalId && r.accountStatus !== undefined) return r;
  return {
    ...r,
    canonicalId: r.canonicalId || r.canonical_id,
    tenantId: r.tenantId || r.tenant_id,
    entityType: 'DIGITAL_IDENTITY',
    provider: r.provider || 'GOOGLE_CLOUD_IDENTITY',
    externalUserId: r.externalUserId || r.external_user_id,
    username: r.username,
    email: r.email,
    accountStatus: r.accountStatus || r.account_status || 'ACTIVE',
    isAdmin: r.isAdmin !== undefined ? r.isAdmin : Boolean(r.is_admin),
    organizationalUnit: r.organizationalUnit || r.organizational_unit,
    groups: parseJsonSafe(r.groups, []),
    linkedEmployeeId: r.linkedEmployeeId || r.linked_employee_id,
    sourceReferences: parseJsonSafe(r.source_references, []),
    metadata: { updatedAt: r.updated_at || new Date().toISOString() }
  };
}

function hydrateDeviceRow(r) {
  if (r.deviceIdentity && r.management) return r;
  return {
    ...r,
    canonicalId: r.canonicalId || r.canonical_id,
    tenantId: r.tenantId || r.tenant_id,
    entityType: 'DEVICE',
    deviceIdentity: {
      hostname: r.hostname,
      serialNumber: r.serial_number,
      cleanSerialNumber: r.clean_serial_number,
      hardwareUuid: r.hardware_uuid,
      manufacturer: r.manufacturer,
      model: r.model,
      externalDeviceId: r.external_device_id
    },
    operatingSystem: {
      name: r.os_name,
      version: r.os_version,
      architecture: r.os_architecture
    },
    management: {
      enrollmentStatus: r.enrollment_status,
      complianceStatus: r.compliance_status,
      lastCheckIn: r.last_check_in,
      managementProvider: r.management_provider || 'MIRADORE'
    },
    assignedEmployeeId: r.assignedEmployeeId || r.assigned_employee_id,
    sourceReferences: parseJsonSafe(r.source_references, []),
    metadata: { updatedAt: r.updated_at || new Date().toISOString() }
  };
}

function hydrateAssetRow(r) {
  if (r.canonicalId && r.assetName !== undefined) return r;
  return {
    ...r,
    canonicalId: r.canonicalId || r.canonical_id,
    tenantId: r.tenantId || r.tenant_id,
    entityType: 'ASSET',
    externalAssetId: r.externalAssetId || r.external_asset_id,
    objectType: r.objectType || r.object_type,
    assetName: r.assetName || r.asset_name,
    assetCategory: r.assetCategory || r.asset_category,
    serialNumber: r.serialNumber || r.serial_number,
    cleanSerialNumber: r.cleanSerialNumber || r.clean_serial_number,
    assetStatus: r.assetStatus || r.asset_status,
    lifecycleStatus: r.lifecycleStatus || r.lifecycle_status,
    assignedEmployeeId: r.assignedEmployeeId || r.assigned_employee_id,
    linkedDeviceId: r.linkedDeviceId || r.linked_device_id,
    location: r.location,
    sourceReferences: parseJsonSafe(r.source_references, []),
    metadata: { updatedAt: r.updated_at || new Date().toISOString() }
  };
}

function hydrateServiceRow(r) {
  if (r.canonicalId && r.issueKey !== undefined) return r;
  return {
    ...r,
    canonicalId: r.canonicalId || r.canonical_id,
    tenantId: r.tenantId || r.tenant_id,
    entityType: 'SERVICE_RECORD',
    issueKey: r.issueKey || r.issue_key,
    issueId: r.issueId || r.issue_id,
    issueType: r.issueType || r.issue_type,
    summary: r.summary,
    description: r.description,
    status: r.status,
    priority: r.priority,
    reporterIdentityId: r.reporterIdentityId || r.reporter_identity_id,
    assigneeIdentityId: r.assigneeIdentityId || r.assignee_identity_id,
    relatedEmployeeId: r.relatedEmployeeId || r.related_employee_id,
    relatedDeviceId: r.relatedDeviceId || r.related_device_id,
    relatedAssetId: r.relatedAssetId || r.related_asset_id,
    createdAt: r.createdAt || r.created_at,
    updatedAt: r.updatedAt || r.updated_at,
    sourceReferences: parseJsonSafe(r.source_references, []),
    metadata: { updatedAt: r.updated_at || new Date().toISOString() }
  };
}

export const entityRetrievalService = {
  /**
   * Retrieve all canonical entities for a tenant from database / memory store
   */
  async getCanonicalDataset(tenantId = 'default-tenant', options = {}) {
    await initDbSchema();
    const { preferDatabase = false } = options;

    const dataset = {
      employees: [],
      identities: [],
      devices: [],
      assets: [],
      serviceRecords: [],
      groups: [],
      orgUnits: [],
      relationships: [],
      provenance: []
    };

    const collectFromMap = (map, targetArray) => {
      for (const item of map.values()) {
        if (item.tenant_id === tenantId || item.tenantId === tenantId) {
          targetArray.push(item);
        }
      }
    };

    // When preferDatabase is true, read directly from Neon Postgres canonical tables first
    // (reconciling strictly from the real synced records persisted in the database)
    if (preferDatabase) {
      try {
        const [empRes, idRes, devRes, astRes, srvRes, relRes, provRes] = await Promise.all([
          db.query(`SELECT * FROM canonical_employees WHERE tenant_id = $1`, [tenantId]),
          db.query(`SELECT * FROM canonical_digital_identities WHERE tenant_id = $1`, [tenantId]),
          db.query(`SELECT * FROM canonical_devices WHERE tenant_id = $1`, [tenantId]),
          db.query(`SELECT * FROM canonical_assets WHERE tenant_id = $1`, [tenantId]),
          db.query(`SELECT * FROM canonical_service_records WHERE tenant_id = $1`, [tenantId]),
          db.query(`SELECT * FROM entity_relationships WHERE tenant_id = $1`, [tenantId]),
          db.query(`SELECT * FROM source_attribute_values WHERE tenant_id = $1`, [tenantId])
        ]);

        if (empRes?.rows?.length > 0) dataset.employees = empRes.rows.map(hydrateEmployeeRow);
        if (idRes?.rows?.length > 0) dataset.identities = idRes.rows.map(hydrateIdentityRow);
        if (devRes?.rows?.length > 0) dataset.devices = devRes.rows.map(hydrateDeviceRow);
        if (astRes?.rows?.length > 0) dataset.assets = astRes.rows.map(hydrateAssetRow);
        if (srvRes?.rows?.length > 0) dataset.serviceRecords = srvRes.rows.map(hydrateServiceRow);
        if (relRes?.rows?.length > 0) dataset.relationships = relRes.rows;
        if (provRes?.rows?.length > 0) dataset.provenance = provRes.rows;
      } catch (e) {
        console.warn('[EntityRetrieval] DB-first load notice:', e.message);
      }
    }

    // Fill any table not loaded from DB from in-memory canonical tables
    if (dataset.employees.length === 0) collectFromMap(db.memoryTables.canonical_employees, dataset.employees);
    if (dataset.identities.length === 0) collectFromMap(db.memoryTables.canonical_digital_identities, dataset.identities);
    if (dataset.devices.length === 0) collectFromMap(db.memoryTables.canonical_devices, dataset.devices);
    if (dataset.assets.length === 0) collectFromMap(db.memoryTables.canonical_assets, dataset.assets);
    if (dataset.serviceRecords.length === 0) collectFromMap(db.memoryTables.canonical_service_records, dataset.serviceRecords);
    if (dataset.groups.length === 0) collectFromMap(db.memoryTables.canonical_groups, dataset.groups);
    if (dataset.orgUnits.length === 0) collectFromMap(db.memoryTables.canonical_organizational_units, dataset.orgUnits);
    if (dataset.relationships.length === 0) collectFromMap(db.memoryTables.entity_relationships, dataset.relationships);
    if (dataset.provenance.length === 0) collectFromMap(db.memoryTables.source_attribute_values, dataset.provenance);

    // Fallback to SQL if memory table was empty and preferDatabase was false
    if (!preferDatabase) {
      if (dataset.employees.length === 0) {
        try {
          const empRes = await db.query(`SELECT * FROM canonical_employees WHERE tenant_id = $1`, [tenantId]);
          if (empRes.rows?.length) dataset.employees = empRes.rows.map(hydrateEmployeeRow);
        } catch (e) {}
      }
      if (dataset.identities.length === 0) {
        try {
          const idRes = await db.query(`SELECT * FROM canonical_digital_identities WHERE tenant_id = $1`, [tenantId]);
          if (idRes.rows?.length) dataset.identities = idRes.rows.map(hydrateIdentityRow);
        } catch (e) {}
      }
      if (dataset.devices.length === 0) {
        try {
          const devRes = await db.query(`SELECT * FROM canonical_devices WHERE tenant_id = $1`, [tenantId]);
          if (devRes.rows?.length) dataset.devices = devRes.rows.map(hydrateDeviceRow);
        } catch (e) {}
      }
      if (dataset.assets.length === 0) {
        try {
          const astRes = await db.query(`SELECT * FROM canonical_assets WHERE tenant_id = $1`, [tenantId]);
          if (astRes.rows?.length) dataset.assets = astRes.rows.map(hydrateAssetRow);
        } catch (e) {}
      }
      if (dataset.serviceRecords.length === 0) {
        try {
          const srvRes = await db.query(`SELECT * FROM canonical_service_records WHERE tenant_id = $1`, [tenantId]);
          if (srvRes.rows?.length) dataset.serviceRecords = srvRes.rows.map(hydrateServiceRow);
        } catch (e) {}
      }
      if (dataset.relationships.length === 0) {
        try {
          const relRes = await db.query(`SELECT * FROM entity_relationships WHERE tenant_id = $1`, [tenantId]);
          if (relRes.rows?.length) dataset.relationships = relRes.rows;
        } catch (e) {}
      }
    }

    // 3. If canonical tables are still empty, auto-trigger a quick Data Foundation cycle
    if (dataset.employees.length === 0 && dataset.devices.length === 0) {
      try {
        const { dataFoundationOrchestrator } = await import('../../orchestration/dataFoundationOrchestrator.js');
        await dataFoundationOrchestrator.runFullCycle(tenantId);
        collectFromMap(db.memoryTables.canonical_employees, dataset.employees);
        collectFromMap(db.memoryTables.canonical_digital_identities, dataset.identities);
        collectFromMap(db.memoryTables.canonical_devices, dataset.devices);
        collectFromMap(db.memoryTables.canonical_assets, dataset.assets);
        collectFromMap(db.memoryTables.canonical_service_records, dataset.serviceRecords);
        collectFromMap(db.memoryTables.canonical_groups, dataset.groups);
        collectFromMap(db.memoryTables.canonical_organizational_units, dataset.orgUnits);
        collectFromMap(db.memoryTables.entity_relationships, dataset.relationships);
        collectFromMap(db.memoryTables.source_attribute_values, dataset.provenance);
      } catch (ingestErr) {
        console.warn(`[EntityRetrieval] Auto Data Foundation cycle warning:`, ingestErr.message);
      }
    }

    return dataset;
  },

  /**
   * Find competing source attribute values for an entity
   */
  async getAttributeValuesForEntity(tenantId, canonicalEntityId, attributeName) {
    const values = [];
    for (const prov of db.memoryTables.source_attribute_values.values()) {
      if ((prov.tenant_id === tenantId || prov.tenantId === tenantId) &&
          (prov.canonical_entity_id === canonicalEntityId || prov.canonicalEntityId === canonicalEntityId) &&
          (prov.attribute_name === attributeName || prov.attributeName === attributeName)) {
        values.push({
          id: prov.id,
          source: prov.source_system || prov.sourceSystem,
          value: prov.attribute_value !== undefined ? prov.attribute_value : prov.attributeValue,
          externalId: prov.external_record_id || prov.externalRecordId,
          sourceUpdatedAt: prov.source_updated_at || prov.sourceUpdatedAt,
          retrievedAt: prov.retrieved_at || prov.retrievedAt
        });
      }
    }

    if (values.length === 0) {
      try {
        const res = await db.query(
          `SELECT id, source_system, attribute_value, external_record_id, source_updated_at, retrieved_at
           FROM source_attribute_values
           WHERE tenant_id = $1 AND canonical_entity_id = $2 AND attribute_name = $3`,
          [tenantId, canonicalEntityId, attributeName]
        );
        if (res.rows && res.rows.length > 0) {
          for (const r of res.rows) {
            values.push({
              id: r.id,
              source: r.source_system,
              value: r.attribute_value,
              externalId: r.external_record_id,
              sourceUpdatedAt: r.source_updated_at,
              retrievedAt: r.retrieved_at
            });
          }
        }
      } catch (e) {}
    }

    return values;
  },

  /**
   * Correlate Employee to Digital Identities using explicit links or email
   */
  resolveEmployeeIdentities(employee, identities = [], relationships = []) {
    const empId = employee.canonicalId || employee.canonical_id;
    const badgeId = employee.identity?.employeeId || employee.employee_id;
    const email = (employee.identity?.primaryEmail || employee.primary_email || '').toLowerCase().trim();

    return identities.filter(ident => {
      const linkedEmp = ident.linkedEmployeeId || ident.linked_employee_id;
      if (linkedEmp && (linkedEmp === empId || linkedEmp === badgeId)) return true;

      // Check relationships graph
      const hasGraphRel = relationships.some(r => 
        (r.source_canonical_id === empId || r.sourceCanonicalId === empId) &&
        (r.relationship_type === 'HAS_IDENTITY' || r.relationshipType === 'HAS_IDENTITY') &&
        (r.target_canonical_id === (ident.canonicalId || ident.canonical_id) || r.targetCanonicalId === (ident.canonicalId || ident.canonical_id))
      );
      if (hasGraphRel) return true;

      // Email match fallback
      const identEmail = (ident.email || '').toLowerCase().trim();
      return email && identEmail && email === identEmail;
    });
  },

  /**
   * Correlate Miradore Device to Jira Asset using clean serial number
   */
  resolveDeviceToAsset(device, assets = [], relationships = []) {
    const devId = device.canonicalId || device.canonical_id;
    const serial = device.deviceIdentity?.cleanSerialNumber || device.clean_serial_number;

    return assets.find(ast => {
      const astDevId = ast.linkedDeviceId || ast.linked_device_id;
      if (astDevId && astDevId === devId) return true;

      const hasGraphRel = relationships.some(r => 
        (r.source_canonical_id === devId || r.sourceCanonicalId === devId) &&
        (r.target_canonical_id === (ast.canonicalId || ast.canonical_id) || r.targetCanonicalId === (ast.canonicalId || ast.canonical_id))
      );
      if (hasGraphRel) return true;

      const astSerial = ast.cleanSerialNumber || ast.clean_serial_number;
      return serial && astSerial && serial === astSerial;
    });
  }
};

