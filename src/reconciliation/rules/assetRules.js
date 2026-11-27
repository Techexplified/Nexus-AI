/**
 * Enterprise Asset Conflict Rules (AST-001, AST-002)
 * Evaluates Jira Assets CMDB records against HR employment lifecycle and MDM enrollment.
 */
import { CONFLICT_CATEGORIES, CONFLICT_SEVERITY } from '../engine/conflictClassificationService.js';
import { conflictEvidenceService } from '../engine/conflictEvidenceService.js';

export const assetRules = [
  /**
   * AST-001: Asset Assigned to Terminated Employee
   * Jira Asset remains assigned to an employee confirmed terminated in BambooHR.
   */
  {
    ruleId: 'AST-001',
    ruleName: 'Asset Assigned to Terminated Employee',
    description: 'A hardware or software asset in Jira Assets remains assigned to an employee who has been terminated in BambooHR.',
    entityType: 'ASSET',
    category: CONFLICT_CATEGORIES.ASSET_OWNERSHIP,
    severity: CONFLICT_SEVERITY.HIGH,
    sourceSystems: ['BAMBOOHR', 'JIRA_ASSETS'],
    attributesEvaluated: ['assignedEmployeeId', 'employmentStatus'],
    minConfidence: 0.80,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, asset, allEmployees = [] }) {
      const assignedEmpId = asset.assignedEmployeeId || asset.assigned_employee_id;
      if (!assignedEmpId) return { hasConflict: false };

      const emp = allEmployees.find(e => 
        (e.canonicalId || e.canonical_id) === assignedEmpId || 
        (e.identity?.employeeId || e.employee_id) === assignedEmpId ||
        (e.identity?.primaryEmail || e.primary_email || '').toLowerCase() === String(assignedEmpId).toLowerCase()
      );

      if (!emp) return { hasConflict: false };

      const empStatus = (emp.employment?.employmentStatus || emp.employment_status || '').toUpperCase();
      const assetLifecycle = (asset.lifecycleStatus || asset.lifecycle_status || asset.assetStatus || '').toUpperCase();

      const isAssigned = assetLifecycle === 'ACTIVE' || assetLifecycle === 'IN USE' || assetLifecycle === 'ASSIGNED';

      if ((empStatus === 'TERMINATED' || empStatus === 'INACTIVE') && isAssigned) {
        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'assetAssignment',
          authoritativeSource: 'BAMBOOHR',
          expectedValue: 'UNASSIGNED_OR_RETURNED',
          observedValues: [
            { source: 'BAMBOOHR', value: empStatus, externalId: emp.identity?.employeeId || emp.employee_id },
            { source: 'JIRA_ASSETS', value: `ASSIGNED_TO_${emp.identity?.fullName || emp.full_name}`, externalId: asset.externalAssetId || asset.external_asset_id }
          ],
          comparisonResult: 'MISMATCH',
          differenceDetails: `Asset "${asset.assetName || asset.externalAssetId}" remains assigned to terminated employee "${emp.identity?.fullName || emp.full_name}".`
        });

        return {
          hasConflict: true,
          title: `Asset Recovery Gap: Asset assigned to terminated employee ${emp.identity?.fullName || emp.full_name}`,
          description: `Jira Asset ${asset.externalAssetId || asset.assetName} is still marked as assigned to ${emp.identity?.fullName || emp.full_name} who was terminated in BambooHR.`,
          relatedEntities: [{ entityType: 'EMPLOYEE', canonicalId: emp.canonicalId || emp.canonical_id }],
          affectedSources: ['BAMBOOHR', 'JIRA_ASSETS'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * AST-002: Asset Has No Matching Device
   * Hardware asset in CMDB representing an active managed machine has no corresponding MDM device.
   */
  {
    ruleId: 'AST-002',
    ruleName: 'Asset Has No Matching Device',
    description: 'An asset in Jira Assets is designated as a managed computer/laptop, but no matching device exists in Miradore MDM.',
    entityType: 'ASSET',
    category: CONFLICT_CATEGORIES.ASSET_INVENTORY,
    severity: CONFLICT_SEVERITY.MEDIUM,
    sourceSystems: ['JIRA_ASSETS', 'MIRADORE'],
    attributesEvaluated: ['linkedDeviceId', 'serialNumber'],
    minConfidence: 0.70,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, asset, linkedDevice }) {
      if (linkedDevice) return { hasConflict: false };

      const category = (asset.assetCategory || asset.asset_category || '').toUpperCase();
      const lifecycle = (asset.lifecycleStatus || asset.lifecycle_status || asset.assetStatus || '').toUpperCase();

      const isManagedType = category.includes('LAPTOP') || category.includes('DESKTOP') || category.includes('HARDWARE') || category.includes('COMPUTER');
      const isActivelyUsed = lifecycle === 'ACTIVE' || lifecycle === 'IN USE' || lifecycle === 'ASSIGNED';

      if (isManagedType && isActivelyUsed) {
        const serial = asset.cleanSerialNumber || asset.clean_serial_number || asset.serial_number;

        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'deviceLink',
          authoritativeSource: 'JIRA_ASSETS',
          expectedValue: 'LINKED_MDM_DEVICE',
          observedValues: [
            { source: 'JIRA_ASSETS', value: serial || asset.assetName, externalId: asset.externalAssetId || asset.external_asset_id },
            { source: 'MIRADORE', value: null, externalId: null }
          ],
          comparisonResult: 'MISSING',
          differenceDetails: `Hardware asset "${asset.assetName || asset.externalAssetId}" has no matching enrolled device in Miradore MDM.`
        });

        return {
          hasConflict: true,
          title: `Unlinked CMDB Asset: ${asset.assetName || asset.externalAssetId} not found in Miradore`,
          description: `Hardware asset recorded in Jira Assets has no corresponding MDM device telemetry in Miradore.`,
          relatedEntities: [],
          affectedSources: ['JIRA_ASSETS', 'MIRADORE'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  }
];

