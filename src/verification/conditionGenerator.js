/**
 * Nexus AI - Verification Condition Generator (Phase 5)
 * Dynamically constructs explicit, testable, objective verification conditions
 * from exception rules, conflict evidence, canonical entity relationships, and remediation objectives.
 */

import { CONDITION_TYPES, DEFAULT_FRESHNESS_THRESHOLDS } from './constants.js';

export class ConditionGenerator {
  /**
   * Generate verification conditions for an exception and its remediation plan
   *
   * @param {Object} options
   * @param {Object} options.conflict - Detected conflict / exception record
   * @param {Object} options.plan - Internal remediation plan
   * @param {Object} [options.canonicalEntity] - Associated canonical entity
   * @returns {Array<Object>} List of structured verification conditions
   */
  generateConditions(options = {}) {
    const { conflict, plan, canonicalEntity } = options;
    const ruleId = (conflict?.ruleId || conflict?.rule_id || '').toUpperCase();
    const entityName = conflict?.canonicalEntityId || conflict?.canonical_entity_id || plan?.title || 'Entity';

    switch (ruleId) {
      case 'EMP-002':
        return this._generateEmp002Conditions(conflict, plan, canonicalEntity);
      case 'EMP-001':
        return this._generateEmp001Conditions(conflict, plan, canonicalEntity);
      case 'DEV-001':
      case 'DEV-008':
        return this._generateDev001Conditions(conflict, plan, canonicalEntity);
      case 'DEV-002':
        return this._generateDev002Conditions(conflict, plan, canonicalEntity);
      case 'DEV-006':
        return this._generateDev006Conditions(conflict, plan, canonicalEntity);
      case 'JSM-001':
      case 'JSM-002':
        return this._generateJsmConditions(conflict, plan, canonicalEntity);
      default:
        return this._generateGenericConditions(conflict, plan, canonicalEntity);
    }
  }

  /**
   * EMP-002: Active employee missing Google Identity (e.g. Ashley Adams NX-4824)
   */
  _generateEmp002Conditions(conflict, plan, canonicalEntity) {
    const entityName = conflict?.canonicalEntityId || conflict?.canonical_entity_id || 'Employee';
    const email = canonicalEntity?.identity?.workEmail || canonicalEntity?.workEmail || 'ashley.adams@trial0913dc65.bamboohr.com';

    return [
      {
        id: 'cond-emp002-1',
        conditionType: CONDITION_TYPES.EXISTS,
        description: `Authoritative employee record exists in BambooHR (${entityName})`,
        sourceIntegrationId: 'BAMBOOHR',
        canonicalEntityId: entityName,
        attribute: 'employmentStatus',
        expectedValue: 'ACTIVE',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.BAMBOOHR,
        evaluationConfig: { matchField: 'employeeId' }
      },
      {
        id: 'cond-emp002-2',
        conditionType: CONDITION_TYPES.STATUS_EQUALS,
        description: 'BambooHR employment status confirms employee is ACTIVE',
        sourceIntegrationId: 'BAMBOOHR',
        canonicalEntityId: entityName,
        attribute: 'employmentStatus',
        expectedValue: 'ACTIVE',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.BAMBOOHR,
        evaluationConfig: { normalized: true }
      },
      {
        id: 'cond-emp002-3',
        conditionType: CONDITION_TYPES.EXISTS,
        description: 'Google Cloud Identity user account exists and is provisioned',
        sourceIntegrationId: 'GOOGLE_CLOUD_IDENTITY',
        canonicalEntityId: entityName,
        attribute: 'accountStatus',
        expectedValue: 'ACTIVE',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.GOOGLE_CLOUD_IDENTITY,
        evaluationConfig: { targetDomain: 'corporate' }
      },
      {
        id: 'cond-emp002-4',
        conditionType: CONDITION_TYPES.ATTRIBUTE_EQUALS,
        description: 'Google Cloud Identity primary email matches verified corporate email',
        sourceIntegrationId: 'GOOGLE_CLOUD_IDENTITY',
        canonicalEntityId: entityName,
        attribute: 'email',
        expectedValue: email,
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.GOOGLE_CLOUD_IDENTITY,
        evaluationConfig: { caseInsensitive: true }
      },
      {
        id: 'cond-emp002-5',
        conditionType: CONDITION_TYPES.RELATIONSHIP_EXISTS,
        description: `Google account is mapped and linked to canonical employee ${entityName}`,
        sourceIntegrationId: 'GOOGLE_CLOUD_IDENTITY',
        canonicalEntityId: entityName,
        attribute: 'canonicalEmployeeId',
        expectedValue: entityName,
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.GOOGLE_CLOUD_IDENTITY,
        evaluationConfig: { relationshipType: 'OWNS_IDENTITY' }
      },
      {
        id: 'cond-emp002-6',
        conditionType: CONDITION_TYPES.CUSTOM_VALIDATION,
        description: 'No duplicate or orphan identity mapping detected for employee',
        sourceIntegrationId: 'GOOGLE_CLOUD_IDENTITY',
        canonicalEntityId: entityName,
        attribute: 'identityCount',
        expectedValue: '1',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.GOOGLE_CLOUD_IDENTITY,
        evaluationConfig: { checkType: 'NO_DUPLICATE_ACCOUNTS' }
      }
    ];
  }

  /**
   * EMP-001: Terminated employee with active account (e.g. Jordan Lee NX-1042)
   */
  _generateEmp001Conditions(conflict, plan, canonicalEntity) {
    const entityName = conflict?.canonicalEntityId || conflict?.canonical_entity_id || 'Jordan Lee';

    return [
      {
        id: 'cond-emp001-1',
        conditionType: CONDITION_TYPES.STATUS_EQUALS,
        description: `BambooHR employment status confirms employee termination for ${entityName}`,
        sourceIntegrationId: 'BAMBOOHR',
        canonicalEntityId: entityName,
        attribute: 'employmentStatus',
        expectedValue: 'TERMINATED',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.BAMBOOHR,
        evaluationConfig: { allowedValues: ['TERMINATED', 'INACTIVE'] }
      },
      {
        id: 'cond-emp001-2',
        conditionType: CONDITION_TYPES.STATUS_EQUALS,
        description: 'Google Cloud Identity account is SUSPENDED or disabled',
        sourceIntegrationId: 'GOOGLE_CLOUD_IDENTITY',
        canonicalEntityId: entityName,
        attribute: 'accountStatus',
        expectedValue: 'SUSPENDED',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.GOOGLE_CLOUD_IDENTITY,
        evaluationConfig: { allowedValues: ['SUSPENDED', 'DISABLED', 'DELETED'] }
      },
      {
        id: 'cond-emp001-3',
        conditionType: CONDITION_TYPES.RECORD_COUNT,
        description: 'Active authentication sessions and OAuth tokens revoked',
        sourceIntegrationId: 'GOOGLE_CLOUD_IDENTITY',
        canonicalEntityId: entityName,
        attribute: 'activeSessions',
        expectedValue: '0',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.GOOGLE_CLOUD_IDENTITY,
        evaluationConfig: { maxAllowed: 0 }
      },
      {
        id: 'cond-emp001-4',
        conditionType: CONDITION_TYPES.CUSTOM_VALIDATION,
        description: 'Assigned hardware device recovery initiated or remote wipe dispatched in MDM',
        sourceIntegrationId: 'MIRADORE',
        canonicalEntityId: entityName,
        attribute: 'deviceAssignment',
        expectedValue: 'RECOVERY_OR_UNASSIGNED',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.MIRADORE,
        evaluationConfig: { checkType: 'DEVICE_RECOVERY_INITIATED' }
      },
      {
        id: 'cond-emp001-5',
        conditionType: CONDITION_TYPES.CUSTOM_VALIDATION,
        description: 'Department manager offboarding notification completed',
        sourceIntegrationId: 'JSM',
        canonicalEntityId: entityName,
        attribute: 'managerNotification',
        expectedValue: 'CONFIRMED',
        mandatory: false, // Optional condition per requirement
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.JSM,
        evaluationConfig: { checkType: 'MANAGER_NOTIFICATION' }
      }
    ];
  }

  /**
   * DEV-001: Device owner does not match HR record (e.g. MBP-1438 Priya Shah NX-1041)
   */
  _generateDev001Conditions(conflict, plan, canonicalEntity) {
    const deviceTag = conflict?.canonicalEntityId || conflict?.canonical_entity_id || 'Device';

    return [
      {
        id: 'cond-dev001-1',
        conditionType: CONDITION_TYPES.EXISTS,
        description: `Hardware device ${deviceTag} enrolled and reporting active in Miradore MDM`,
        sourceIntegrationId: 'MIRADORE',
        canonicalEntityId: deviceTag,
        attribute: 'enrollmentStatus',
        expectedValue: 'ENROLLED',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.MIRADORE
      },
      {
        id: 'cond-dev001-2',
        conditionType: CONDITION_TYPES.ATTRIBUTE_EQUALS,
        description: 'Jira Assets CMDB hardware custodian matches verified MDM enrolled user',
        sourceIntegrationId: 'JIRA_ASSETS',
        canonicalEntityId: deviceTag,
        attribute: 'custodian',
        expectedValue: 'MATCH_MDM_USER',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.JIRA_ASSETS,
        evaluationConfig: { crossSourceMatch: 'MIRADORE.primaryUser' }
      },
      {
        id: 'cond-dev001-3',
        conditionType: CONDITION_TYPES.STATUS_EQUALS,
        description: 'Assigned hardware custodian is verified active in BambooHR',
        sourceIntegrationId: 'BAMBOOHR',
        canonicalEntityId: deviceTag,
        attribute: 'employmentStatus',
        expectedValue: 'ACTIVE',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.BAMBOOHR
      }
    ];
  }

  /**
   * DEV-002: Managed Miradore device missing from Jira Assets CMDB
   */
  _generateDev002Conditions(conflict, plan, canonicalEntity) {
    const deviceTag = conflict?.canonicalEntityId || conflict?.canonical_entity_id || 'Device';

    return [
      {
        id: 'cond-dev002-1',
        conditionType: CONDITION_TYPES.EXISTS,
        description: `Miradore MDM device object active with valid hardware serial number`,
        sourceIntegrationId: 'MIRADORE',
        canonicalEntityId: deviceTag,
        attribute: 'serialNumber',
        expectedValue: 'NON_EMPTY',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.MIRADORE
      },
      {
        id: 'cond-dev002-2',
        conditionType: CONDITION_TYPES.EXISTS,
        description: `Jira Assets CMDB hardware asset registered with matching serial number`,
        sourceIntegrationId: 'JIRA_ASSETS',
        canonicalEntityId: deviceTag,
        attribute: 'assetTag',
        expectedValue: 'REGISTERED',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.JIRA_ASSETS
      },
      {
        id: 'cond-dev002-3',
        conditionType: CONDITION_TYPES.STATUS_EQUALS,
        description: 'Jira Assets lifecycle status is ACTIVE or IN_USE',
        sourceIntegrationId: 'JIRA_ASSETS',
        canonicalEntityId: deviceTag,
        attribute: 'lifecycleStatus',
        expectedValue: 'IN_USE',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.JIRA_ASSETS
      }
    ];
  }

  /**
   * DEV-006: Device assigned to terminated employee
   */
  _generateDev006Conditions(conflict, plan, canonicalEntity) {
    const deviceTag = conflict?.canonicalEntityId || conflict?.canonical_entity_id || 'Device';

    return [
      {
        id: 'cond-dev006-1',
        conditionType: CONDITION_TYPES.CUSTOM_VALIDATION,
        description: `Hardware device ${deviceTag} reassigned to active employee or recovered to IT stock`,
        sourceIntegrationId: 'MIRADORE',
        canonicalEntityId: deviceTag,
        attribute: 'assignedCustodianStatus',
        expectedValue: 'ACTIVE_OR_UNASSIGNED',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.MIRADORE
      },
      {
        id: 'cond-dev006-2',
        conditionType: CONDITION_TYPES.ATTRIBUTE_NOT_EQUALS,
        description: 'Hardware device is no longer associated with terminated employee in Jira Assets',
        sourceIntegrationId: 'JIRA_ASSETS',
        canonicalEntityId: deviceTag,
        attribute: 'custodianStatus',
        expectedValue: 'TERMINATED',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.JIRA_ASSETS
      }
    ];
  }

  /**
   * JSM-001 / JSM-002: Service Desk Asset / Personnel Reference
   */
  _generateJsmConditions(conflict, plan, canonicalEntity) {
    const recordId = conflict?.canonicalEntityId || conflict?.canonical_entity_id || 'JSM-Ticket';

    return [
      {
        id: 'cond-jsm-1',
        conditionType: CONDITION_TYPES.EXISTS,
        description: `JSM ticket ${recordId} references an active, verified CMDB asset`,
        sourceIntegrationId: 'JSM',
        canonicalEntityId: recordId,
        attribute: 'affectedAsset',
        expectedValue: 'VERIFIED_ASSET',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.JSM
      },
      {
        id: 'cond-jsm-2',
        conditionType: CONDITION_TYPES.STATUS_EQUALS,
        description: 'Service request assignee is verified active in HR source of truth',
        sourceIntegrationId: 'BAMBOOHR',
        canonicalEntityId: recordId,
        attribute: 'assigneeStatus',
        expectedValue: 'ACTIVE',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.BAMBOOHR
      }
    ];
  }

  /**
   * Generic fallback for any arbitrary rule or conflict category
   */
  _generateGenericConditions(conflict, plan, canonicalEntity) {
    const entityId = conflict?.canonicalEntityId || conflict?.canonical_entity_id || 'Record';
    const ruleId = conflict?.ruleId || conflict?.rule_id || 'RECON';
    const primarySource = (conflict?.affectedSources || conflict?.affected_sources || ['BAMBOOHR'])[0];

    return [
      {
        id: `cond-gen-1`,
        conditionType: CONDITION_TYPES.STATUS_EQUALS,
        description: `Authoritative record ${entityId} verified active and aligned in ${primarySource}`,
        sourceIntegrationId: primarySource,
        canonicalEntityId: entityId,
        attribute: 'recordStatus',
        expectedValue: 'VALID',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.DEFAULT
      },
      {
        id: `cond-gen-2`,
        conditionType: CONDITION_TYPES.CUSTOM_VALIDATION,
        description: `Reconciliation rule ${ruleId} evaluates clean against fresh source snapshot`,
        sourceIntegrationId: primarySource,
        canonicalEntityId: entityId,
        attribute: 'conflictStatus',
        expectedValue: 'CLEARED',
        mandatory: true,
        freshnessThreshold: DEFAULT_FRESHNESS_THRESHOLDS.DEFAULT
      },
      {
        id: `cond-gen-3`,
        conditionType: CONDITION_TYPES.CUSTOM_VALIDATION,
        description: 'Cross-system attribute alignment confirmed across connected systems',
        sourceIntegrationId: primarySource,
        canonicalEntityId: entityId,
        attribute: 'alignment',
        expectedValue: 'ALIGNED',
        mandatory: false // optional
      }
    ];
  }
}

export const conditionGenerator = new ConditionGenerator();

