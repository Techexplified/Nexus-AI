/**
 * Configurable Source-of-Truth Engine
 * Manages tenant-specific source authority matrix for cross-system reconciliation.
 * Allows determining expected authoritative values while preserving all observed values.
 */
import { db } from '../../services/db.js';
import { SourceSystems, EntityTypes } from '../../normalization/schemas/canonicalSchemas.js';

export const DEFAULT_AUTHORITY_MATRIX = {
  // Employee Core Attributes
  EMPLOYEE: {
    employeeId: {
      primarySource: SourceSystems.BAMBOOHR,
      secondarySource: SourceSystems.JIRA_ASSETS,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'Employee badge/ID number authoritative in HR'
    },
    employmentStatus: {
      primarySource: SourceSystems.BAMBOOHR,
      secondarySource: SourceSystems.GOOGLE_CLOUD_IDENTITY,
      tieBreaker: 'AUTHORITATIVE_HR_TRUMPS_ALL',
      description: 'Employment lifecycle (ACTIVE, TERMINATED) authoritative in BambooHR'
    },
    department: {
      primarySource: SourceSystems.BAMBOOHR,
      secondarySource: SourceSystems.GOOGLE_CLOUD_IDENTITY,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'Department assignment authoritative in BambooHR'
    },
    designation: {
      primarySource: SourceSystems.BAMBOOHR,
      secondarySource: SourceSystems.GOOGLE_CLOUD_IDENTITY,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'Job designation/title authoritative in BambooHR'
    },
    fullName: {
      primarySource: SourceSystems.BAMBOOHR,
      secondarySource: SourceSystems.GOOGLE_CLOUD_IDENTITY,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'Legal employee name authoritative in HR'
    },
    managerId: {
      primarySource: SourceSystems.BAMBOOHR,
      secondarySource: SourceSystems.GOOGLE_CLOUD_IDENTITY,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'Organizational reporting line authoritative in BambooHR'
    }
  },

  // Digital Identity Attributes
  DIGITAL_IDENTITY: {
    accountStatus: {
      primarySource: SourceSystems.GOOGLE_CLOUD_IDENTITY,
      secondarySource: SourceSystems.JSM,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'Account enabled/suspended status authoritative in Google Cloud Identity'
    },
    groupMembership: {
      primarySource: SourceSystems.GOOGLE_CLOUD_IDENTITY,
      secondarySource: null,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'Google Directory group memberships'
    },
    organizationalUnit: {
      primarySource: SourceSystems.GOOGLE_CLOUD_IDENTITY,
      secondarySource: null,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'Google Directory Org Unit placement'
    }
  },

  // Device & MDM Attributes
  DEVICE: {
    serialNumber: {
      primarySource: SourceSystems.MIRADORE,
      secondarySource: SourceSystems.JIRA_ASSETS,
      tieBreaker: 'HARDWARE_QUERY',
      description: 'Hardware serial number authoritative in Miradore MDM'
    },
    enrollmentStatus: {
      primarySource: SourceSystems.MIRADORE,
      secondarySource: SourceSystems.JIRA_ASSETS,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'MDM enrollment status authoritative in Miradore'
    },
    complianceStatus: {
      primarySource: SourceSystems.MIRADORE,
      secondarySource: SourceSystems.JIRA_ASSETS,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'Device compliance policy state authoritative in Miradore'
    },
    assignedEmployeeId: {
      primarySource: SourceSystems.MIRADORE,
      secondarySource: SourceSystems.JIRA_ASSETS,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'Active device assignment authoritative in MDM'
    }
  },

  // Enterprise Asset Management (CMDB)
  ASSET: {
    lifecycleStatus: {
      primarySource: SourceSystems.JIRA_ASSETS,
      secondarySource: SourceSystems.MIRADORE,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'Asset lifecycle (In Use, Retired, Disposed) authoritative in Jira Assets'
    },
    assetOwnership: {
      primarySource: SourceSystems.JIRA_ASSETS,
      secondarySource: SourceSystems.BAMBOOHR,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'Asset financial & organizational ownership authoritative in Jira Assets'
    },
    serialNumber: {
      primarySource: SourceSystems.JIRA_ASSETS,
      secondarySource: SourceSystems.MIRADORE,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'Recorded serial number in CMDB'
    }
  },

  // Service Management
  SERVICE_RECORD: {
    serviceRequestStatus: {
      primarySource: SourceSystems.JSM,
      secondarySource: null,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'JSM ticket status authoritative in Jira Service Management'
    },
    incidentStatus: {
      primarySource: SourceSystems.JSM,
      secondarySource: null,
      tieBreaker: 'LATEST_TIMESTAMP',
      description: 'JSM incident lifecycle state'
    }
  }
};

export const authorityService = {
  /**
   * Get the complete source authority configuration for a tenant.
   * Merges system defaults with any tenant-specific custom overrides.
   */
  async getAuthorityConfig(tenantId = 'default-tenant') {
    const customRules = new Map();

    // Query in-memory table
    for (const rule of db.memoryTables.source_authority_rules.values()) {
      if (rule.tenant_id === tenantId) {
        customRules.set(`${rule.entity_type}:${rule.attribute_name}`, rule);
      }
    }

    // Attempt PostgreSQL query if available
    try {
      const res = await db.query(
        `SELECT entity_type, attribute_name, primary_source, secondary_source, tie_breaker, is_custom, updated_by, updated_at
         FROM source_authority_rules
         WHERE tenant_id = $1`,
        [tenantId]
      );
      if (res.rows && res.rows.length > 0) {
        for (const row of res.rows) {
          customRules.set(`${row.entity_type}:${row.attribute_name}`, {
            entity_type: row.entity_type,
            attribute_name: row.attribute_name,
            primary_source: row.primary_source,
            secondary_source: row.secondary_source,
            tie_breaker: row.tie_breaker,
            is_custom: row.is_custom,
            updated_by: row.updated_by,
            updated_at: row.updated_at
          });
        }
      }
    } catch (e) {}

    // Deep copy default matrix and apply custom overrides
    const config = JSON.parse(JSON.stringify(DEFAULT_AUTHORITY_MATRIX));

    for (const [key, rule] of customRules.entries()) {
      const [entityType, attrName] = key.split(':');
      if (!config[entityType]) config[entityType] = {};
      config[entityType][attrName] = {
        primarySource: rule.primary_source,
        secondarySource: rule.secondary_source,
        tieBreaker: rule.tie_breaker || 'LATEST_TIMESTAMP',
        isCustom: true,
        updatedBy: rule.updated_by || 'ADMIN',
        updatedAt: rule.updated_at
      };
    }

    return config;
  },

  /**
   * Save custom authority rules for a tenant.
   */
  async saveAuthorityConfig(tenantId = 'default-tenant', overrides = [], updatedBy = 'ADMIN') {
    const now = new Date().toISOString();
    const updated = [];

    for (const rule of overrides) {
      const { entityType, attributeName, primarySource, secondarySource, tieBreaker = 'LATEST_TIMESTAMP' } = rule;
      if (!entityType || !attributeName || !primarySource) continue;

      const id = `auth-${tenantId}-${entityType}-${attributeName}`;
      const record = {
        id,
        tenant_id: tenantId,
        entity_type: entityType.toUpperCase(),
        attribute_name: attributeName,
        primary_source: primarySource.toUpperCase(),
        secondary_source: secondarySource ? secondarySource.toUpperCase() : null,
        tie_breaker: tieBreaker,
        is_custom: true,
        updated_by: updatedBy,
        updated_at: now
      };

      db.memoryTables.source_authority_rules.set(`${tenantId}:${entityType}:${attributeName}`, record);

      try {
        await db.query(
          `INSERT INTO source_authority_rules (id, tenant_id, entity_type, attribute_name, primary_source, secondary_source, tie_breaker, is_custom, updated_by, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (tenant_id, entity_type, attribute_name)
           DO UPDATE SET primary_source = EXCLUDED.primary_source, secondary_source = EXCLUDED.secondary_source,
                         tie_breaker = EXCLUDED.tie_breaker, is_custom = true, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`,
          [id, tenantId, record.entity_type, record.attribute_name, record.primary_source, record.secondary_source, tieBreaker, true, updatedBy, now]
        );
      } catch (e) {}

      updated.push(record);
    }

    return { success: true, tenantId, updatedCount: updated.length, updated };
  },

  /**
   * Get authoritative rule for an attribute.
   */
  async getAuthoritativeRule(tenantId, entityType, attributeName) {
    const config = await this.getAuthorityConfig(tenantId);
    const entityRules = config[entityType] || {};
    return entityRules[attributeName] || {
      primarySource: null,
      secondarySource: null,
      tieBreaker: 'LATEST_TIMESTAMP'
    };
  },

  /**
   * Determine expected authoritative value among competing observed source values.
   * Never mutates or overwrites source values; records which authority rule applied.
   */
  async determineAuthoritativeValue(tenantId, entityType, attributeName, observedValues = []) {
    if (!Array.isArray(observedValues) || observedValues.length === 0) {
      return {
        authoritativeSource: null,
        expectedValue: null,
        ruleApplied: 'NO_OBSERVED_VALUES',
        isTied: false
      };
    }

    const rule = await this.getAuthoritativeRule(tenantId, entityType, attributeName);

    // 1. Check if Primary Source has a non-null observed value
    if (rule.primarySource) {
      const primaryObs = observedValues.find(o => String(o.source).toUpperCase() === String(rule.primarySource).toUpperCase() && o.value !== null && o.value !== undefined && o.value !== '');
      if (primaryObs) {
        return {
          authoritativeSource: rule.primarySource,
          expectedValue: primaryObs.value,
          ruleApplied: `PRIMARY_SOURCE_${rule.primarySource}`,
          externalId: primaryObs.externalId || null,
          sourceUpdatedAt: primaryObs.sourceUpdatedAt || null,
          isTied: false
        };
      }
    }

    // 2. Check Secondary Source if Primary is missing or null
    if (rule.secondarySource) {
      const secondaryObs = observedValues.find(o => String(o.source).toUpperCase() === String(rule.secondarySource).toUpperCase() && o.value !== null && o.value !== undefined && o.value !== '');
      if (secondaryObs) {
        return {
          authoritativeSource: rule.secondarySource,
          expectedValue: secondaryObs.value,
          ruleApplied: `SECONDARY_FALLBACK_${rule.secondarySource}`,
          externalId: secondaryObs.externalId || null,
          sourceUpdatedAt: secondaryObs.sourceUpdatedAt || null,
          isTied: false
        };
      }
    }

    // 3. Fallback to Latest Timestamp if no designated winner
    const sortedByDate = [...observedValues].filter(o => o.value !== null && o.value !== undefined).sort((a, b) => {
      const timeA = new Date(a.sourceUpdatedAt || a.retrievedAt || 0).getTime();
      const timeB = new Date(b.sourceUpdatedAt || b.retrievedAt || 0).getTime();
      return timeB - timeA;
    });

    if (sortedByDate.length > 0) {
      const latest = sortedByDate[0];
      return {
        authoritativeSource: latest.source,
        expectedValue: latest.value,
        ruleApplied: 'TIE_BREAKER_LATEST_TIMESTAMP',
        externalId: latest.externalId || null,
        sourceUpdatedAt: latest.sourceUpdatedAt || null,
        isTied: sortedByDate.length > 1
      };
    }

    return {
      authoritativeSource: null,
      expectedValue: null,
      ruleApplied: 'ALL_VALUES_EMPTY',
      isTied: false
    };
  }
};

