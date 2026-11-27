/**
 * Canonical Schema Definitions for Nexus AI Data Foundation
 * Defines provider-independent canonical entity models representing enterprise real-world entities.
 */

export const EntityTypes = {
  EMPLOYEE: 'EMPLOYEE',
  DIGITAL_IDENTITY: 'DIGITAL_IDENTITY',
  DEVICE: 'DEVICE',
  ASSET: 'ASSET',
  SERVICE_RECORD: 'SERVICE_RECORD',
  GROUP: 'GROUP',
  ORGANIZATIONAL_UNIT: 'ORGANIZATIONAL_UNIT'
};

export const SourceSystems = {
  BAMBOOHR: 'BAMBOOHR',
  MIRADORE: 'MIRADORE',
  GOOGLE_CLOUD_IDENTITY: 'GOOGLE_CLOUD_IDENTITY',
  JIRA_ASSETS: 'JIRA_ASSETS',
  JSM: 'JSM'
};

export function createCanonicalEmployee({
  canonicalId,
  tenantId,
  identity = {},
  employment = {},
  organization = {},
  sourceReferences = [],
  metadata = {}
}) {
  const now = new Date().toISOString();
  return {
    entityType: EntityTypes.EMPLOYEE,
    canonicalId: canonicalId || `emp_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    tenantId: tenantId || 'default-org',
    identity: {
      employeeId: identity.employeeId ?? null,
      firstName: identity.firstName ?? null,
      lastName: identity.lastName ?? null,
      fullName: identity.fullName ?? null,
      primaryEmail: identity.primaryEmail ?? null,
      secondaryEmail: identity.secondaryEmail ?? null
    },
    employment: {
      department: employment.department ?? null,
      designation: employment.designation ?? null,
      employmentStatus: employment.employmentStatus ?? 'UNKNOWN',
      joiningDate: employment.joiningDate ?? null,
      terminationDate: employment.terminationDate ?? null,
      managerCanonicalId: employment.managerCanonicalId ?? null,
      employeeType: employment.employeeType ?? 'FULL_TIME'
    },
    organization: {
      businessUnit: organization.businessUnit ?? null,
      location: organization.location ?? null,
      country: organization.country ?? null
    },
    sourceReferences: Array.isArray(sourceReferences) ? sourceReferences : [],
    metadata: {
      createdAt: metadata.createdAt || now,
      updatedAt: metadata.updatedAt || now,
      lastNormalizedAt: now
    }
  };
}

export function createCanonicalDigitalIdentity({
  canonicalId,
  tenantId,
  provider,
  externalUserId,
  username,
  email,
  department = null,
  accountStatus,
  isAdmin = false,
  organizationalUnit = null,
  groups = [],
  linkedEmployeeId = null,
  sourceReferences = [],
  metadata = {}
}) {
  const now = new Date().toISOString();
  return {
    entityType: EntityTypes.DIGITAL_IDENTITY,
    canonicalId: canonicalId || `ident_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    tenantId: tenantId || 'default-org',
    provider: provider || SourceSystems.GOOGLE_CLOUD_IDENTITY,
    externalUserId: externalUserId ? String(externalUserId) : null,
    username: username || null,
    email: email || null,
    department: department || null,
    accountStatus: accountStatus || 'ACTIVE',
    isAdmin: Boolean(isAdmin),
    organizationalUnit: organizationalUnit || null,
    groups: Array.isArray(groups) ? groups : [],
    linkedEmployeeId: linkedEmployeeId || null,
    sourceReferences: Array.isArray(sourceReferences) ? sourceReferences : [],
    metadata: {
      createdAt: metadata.createdAt || now,
      updatedAt: metadata.updatedAt || now,
      lastNormalizedAt: now
    }
  };
}

export function createCanonicalDevice({
  canonicalId,
  tenantId,
  deviceIdentity = {},
  operatingSystem = {},
  management = {},
  assignedEmployeeId = null,
  sourceReferences = [],
  metadata = {}
}) {
  const now = new Date().toISOString();
  return {
    entityType: EntityTypes.DEVICE,
    canonicalId: canonicalId || `dev_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    tenantId: tenantId || 'default-org',
    deviceIdentity: {
      hostname: deviceIdentity.hostname ?? null,
      serialNumber: deviceIdentity.serialNumber ?? null,
      cleanSerialNumber: deviceIdentity.cleanSerialNumber ?? (deviceIdentity.serialNumber ? String(deviceIdentity.serialNumber).replace(/[\s\-_/]/g, '').toUpperCase() : null),
      hardwareUuid: deviceIdentity.hardwareUuid ?? null,
      manufacturer: deviceIdentity.manufacturer ?? null,
      model: deviceIdentity.model ?? null,
      externalDeviceId: deviceIdentity.externalDeviceId ? String(deviceIdentity.externalDeviceId) : null
    },
    operatingSystem: {
      name: operatingSystem.name ?? null,
      version: operatingSystem.version ?? null,
      architecture: operatingSystem.architecture ?? null
    },
    management: {
      enrollmentStatus: management.enrollmentStatus ?? 'ENROLLED',
      complianceStatus: management.complianceStatus ?? 'UNKNOWN',
      lastCheckIn: management.lastCheckIn ?? null,
      managementProvider: management.managementProvider ?? SourceSystems.MIRADORE
    },
    assignedEmployeeId: assignedEmployeeId || null,
    sourceReferences: Array.isArray(sourceReferences) ? sourceReferences : [],
    metadata: {
      createdAt: metadata.createdAt || now,
      updatedAt: metadata.updatedAt || now,
      lastNormalizedAt: now
    }
  };
}

export function createCanonicalAsset({
  canonicalId,
  tenantId,
  externalAssetId,
  objectType = 'Asset',
  assetName,
  assetCategory = 'Hardware',
  serialNumber = null,
  cleanSerialNumber = null,
  assetStatus = 'In Use',
  lifecycleStatus = 'Active',
  assignedEmployeeId = null,
  linkedDeviceId = null,
  location = null,
  cost = null,
  sourceReferences = [],
  metadata = {}
}) {
  const now = new Date().toISOString();
  return {
    entityType: EntityTypes.ASSET,
    canonicalId: canonicalId || `asset_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    tenantId: tenantId || 'default-org',
    externalAssetId: externalAssetId ? String(externalAssetId) : null,
    objectType: objectType || 'Asset',
    assetName: assetName || null,
    assetCategory: assetCategory || 'Hardware',
    serialNumber: serialNumber || null,
    cleanSerialNumber: cleanSerialNumber ?? (serialNumber ? String(serialNumber).replace(/[\s\-_/]/g, '').toUpperCase() : null),
    assetStatus: assetStatus || 'In Use',
    lifecycleStatus: lifecycleStatus || 'Active',
    assignedEmployeeId: assignedEmployeeId || null,
    linkedDeviceId: linkedDeviceId || null,
    location: location || null,
    cost: cost || null,
    sourceReferences: Array.isArray(sourceReferences) ? sourceReferences : [],
    metadata: {
      createdAt: metadata.createdAt || now,
      updatedAt: metadata.updatedAt || now,
      lastNormalizedAt: now
    }
  };
}

export function createCanonicalServiceRecord({
  canonicalId,
  tenantId,
  issueKey,
  issueId,
  issueType = 'Service Request',
  summary,
  description = null,
  status = 'Open',
  priority = 'Medium',
  reporterIdentityId = null,
  assigneeIdentityId = null,
  relatedEmployeeId = null,
  relatedDeviceId = null,
  relatedAssetId = null,
  createdAt = null,
  updatedAt = null,
  sourceReferences = [],
  metadata = {}
}) {
  const now = new Date().toISOString();
  return {
    entityType: EntityTypes.SERVICE_RECORD,
    canonicalId: canonicalId || `srv_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    tenantId: tenantId || 'default-org',
    issueKey: issueKey || null,
    issueId: issueId ? String(issueId) : null,
    issueType: issueType || 'Service Request',
    summary: summary || null,
    description: description || null,
    status: status || 'Open',
    priority: priority || 'Medium',
    reporterIdentityId: reporterIdentityId || null,
    assigneeIdentityId: assigneeIdentityId || null,
    relatedEmployeeId: relatedEmployeeId || null,
    relatedDeviceId: relatedDeviceId || null,
    relatedAssetId: relatedAssetId || null,
    createdAt: createdAt || now,
    updatedAt: updatedAt || now,
    sourceReferences: Array.isArray(sourceReferences) ? sourceReferences : [],
    metadata: {
      createdAt: metadata.createdAt || now,
      updatedAt: metadata.updatedAt || now,
      lastNormalizedAt: now
    }
  };
}

export function createCanonicalGroup({
  canonicalId,
  tenantId,
  externalGroupId,
  name,
  email = null,
  description = null,
  memberCount = 0,
  members = [],
  sourceReferences = [],
  metadata = {}
}) {
  const now = new Date().toISOString();
  return {
    entityType: EntityTypes.GROUP,
    canonicalId: canonicalId || `grp_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    tenantId: tenantId || 'default-org',
    externalGroupId: externalGroupId ? String(externalGroupId) : null,
    name: name || null,
    email: email || null,
    description: description || null,
    memberCount: typeof memberCount === 'number' ? memberCount : 0,
    members: Array.isArray(members) ? members : [],
    sourceReferences: Array.isArray(sourceReferences) ? sourceReferences : [],
    metadata: {
      createdAt: metadata.createdAt || now,
      updatedAt: metadata.updatedAt || now,
      lastNormalizedAt: now
    }
  };
}

export function createCanonicalOrganizationalUnit({
  canonicalId,
  tenantId,
  externalOrgUnitId,
  name,
  path,
  parentCanonicalId = null,
  parentOrgUnitPath = null,
  sourceReferences = [],
  metadata = {}
}) {
  const now = new Date().toISOString();
  return {
    entityType: EntityTypes.ORGANIZATIONAL_UNIT,
    canonicalId: canonicalId || `ou_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    tenantId: tenantId || 'default-org',
    externalOrgUnitId: externalOrgUnitId ? String(externalOrgUnitId) : null,
    name: name || null,
    path: path || '/',
    parentCanonicalId: parentCanonicalId || null,
    parentOrgUnitPath: parentOrgUnitPath || null,
    sourceReferences: Array.isArray(sourceReferences) ? sourceReferences : [],
    metadata: {
      createdAt: metadata.createdAt || now,
      updatedAt: metadata.updatedAt || now,
      lastNormalizedAt: now
    }
  };
}

