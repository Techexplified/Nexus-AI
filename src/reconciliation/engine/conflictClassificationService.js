/**
 * Conflict Classification Service
 * Standardizes categorization, severity scoring, and structured formatting
 * for cross-system reconciliation conflicts.
 */
import crypto from 'crypto';

export const CONFLICT_CATEGORIES = {
  EMPLOYEE_INFORMATION: 'EMPLOYEE_INFORMATION',
  EMPLOYMENT_LIFECYCLE: 'EMPLOYMENT_LIFECYCLE',
  DIGITAL_IDENTITY: 'DIGITAL_IDENTITY',
  ACCESS_AND_GROUP_MEMBERSHIP: 'ACCESS_AND_GROUP_MEMBERSHIP',
  DEVICE_ASSIGNMENT: 'DEVICE_ASSIGNMENT',
  DEVICE_INVENTORY: 'DEVICE_INVENTORY',
  DEVICE_LIFECYCLE: 'DEVICE_LIFECYCLE',
  ASSET_OWNERSHIP: 'ASSET_OWNERSHIP',
  ASSET_INVENTORY: 'ASSET_INVENTORY',
  ORGANIZATIONAL_HIERARCHY: 'ORGANIZATIONAL_HIERARCHY',
  SERVICE_RECORD_REFERENCE: 'SERVICE_RECORD_REFERENCE',
  RELATIONSHIP_INCONSISTENCY: 'RELATIONSHIP_INCONSISTENCY',
  DATA_QUALITY: 'DATA_QUALITY'
};

export const CONFLICT_SEVERITY = {
  CRITICAL: 'CRITICAL',
  HIGH: 'HIGH',
  MEDIUM: 'MEDIUM',
  LOW: 'LOW',
  INFO: 'INFO'
};

export const CONFLICT_STATUS = {
  OPEN: 'OPEN',
  ACKNOWLEDGED: 'ACKNOWLEDGED',
  INVESTIGATING: 'INVESTIGATING',
  RESOLVED: 'RESOLVED',
  FALSE_POSITIVE: 'FALSE_POSITIVE',
  REOPENED: 'REOPENED'
};

export const conflictClassificationService = {
  /**
   * Create a standardized detected conflict object
   */
  createConflict({
    tenantId = 'default-tenant',
    ruleId,
    ruleVersion = 1,
    conflictCategory,
    entityType,
    canonicalEntityId,
    relatedEntities = [],
    title,
    description,
    severity = CONFLICT_SEVERITY.MEDIUM,
    status = CONFLICT_STATUS.OPEN,
    affectedSources = [],
    evidence = [],
    reconciliationRunId = null,
    detectedAt = null,
    lastObservedAt = null,
    fingerprint = null
  }) {
    const now = new Date().toISOString();
    const conflictId = `conf-${crypto.createHash('md5').update(`${tenantId}:${ruleId}:${canonicalEntityId}:${Date.now()}:${Math.random()}`).digest('hex').substring(0, 16)}`;

    // Ensure valid category
    const category = CONFLICT_CATEGORIES[conflictCategory] || CONFLICT_CATEGORIES.DATA_QUALITY;

    return {
      conflictId,
      tenantId,
      fingerprint,
      ruleId,
      ruleVersion: parseInt(ruleVersion) || 1,
      conflictCategory: category,
      entityType: String(entityType).toUpperCase(),
      canonicalEntityId,
      relatedEntities: Array.isArray(relatedEntities) ? relatedEntities : [],
      title: title || `${ruleId} - Inconsistency Detected`,
      description: description || 'Cross-system discrepancy identified during reconciliation.',
      severity: CONFLICT_SEVERITY[severity] || CONFLICT_SEVERITY.MEDIUM,
      status: CONFLICT_STATUS[status] || CONFLICT_STATUS.OPEN,
      affectedSources: Array.from(new Set(affectedSources.map(s => String(s).toUpperCase()))),
      evidence: Array.isArray(evidence) ? evidence : [],
      detectedAt: detectedAt || now,
      lastObservedAt: lastObservedAt || now,
      observationCount: 1,
      assignedOwner: 'Unassigned',
      resolvedAt: null,
      resolutionReason: null,
      reconciliationRunId,
      createdAt: now,
      updatedAt: now
    };
  }
};

