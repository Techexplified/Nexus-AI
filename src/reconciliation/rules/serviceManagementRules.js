/**
 * Jira Service Management (JSM) Conflict Rules (JSM-001 through JSM-003)
 * Evaluates service desk tickets, incidents, and requests against Assets, Devices, and HR.
 */
import { CONFLICT_CATEGORIES, CONFLICT_SEVERITY } from '../engine/conflictClassificationService.js';
import { conflictEvidenceService } from '../engine/conflictEvidenceService.js';

export const serviceManagementRules = [
  /**
   * JSM-001: Issue References Nonexistent Asset
   * JSM issue references an asset identifier that does not exist in Jira Assets.
   */
  {
    ruleId: 'JSM-001',
    ruleName: 'Issue References Nonexistent Asset',
    description: 'A Jira Service Management ticket references an asset key or serial number that does not exist in Jira Assets CMDB.',
    entityType: 'SERVICE_RECORD',
    category: CONFLICT_CATEGORIES.SERVICE_RECORD_REFERENCE,
    severity: CONFLICT_SEVERITY.MEDIUM,
    sourceSystems: ['JSM', 'JIRA_ASSETS'],
    attributesEvaluated: ['relatedAssetId'],
    minConfidence: 0.80,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, serviceRecord, allAssets = [] }) {
      const referencedAssetId = serviceRecord.relatedAssetId || serviceRecord.related_asset_id;
      if (!referencedAssetId) return { hasConflict: false };

      const assetExists = allAssets.some(a => 
        (a.canonicalId || a.canonical_id) === referencedAssetId ||
        (a.externalAssetId || a.external_asset_id) === referencedAssetId ||
        (a.assetName || a.asset_name) === referencedAssetId ||
        (a.serialNumber || a.serial_number) === referencedAssetId
      );

      if (!assetExists) {
        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'referencedAsset',
          authoritativeSource: 'JIRA_ASSETS',
          expectedValue: 'VALID_CMDB_ASSET',
          observedValues: [
            { source: 'JSM', value: referencedAssetId, externalId: serviceRecord.issueKey || serviceRecord.issue_key },
            { source: 'JIRA_ASSETS', value: null, externalId: null }
          ],
          comparisonResult: 'MISSING',
          differenceDetails: `JSM ticket "${serviceRecord.issueKey || serviceRecord.issue_key}" references asset "${referencedAssetId}" which does not exist in Jira Assets CMDB.`
        });

        return {
          hasConflict: true,
          title: `Broken Asset Reference: JSM ticket ${serviceRecord.issueKey || serviceRecord.issue_key}`,
          description: `JSM ticket references an unknown asset identifier (${referencedAssetId}) not present in the CMDB.`,
          relatedEntities: [],
          affectedSources: ['JSM', 'JIRA_ASSETS'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * JSM-002: Open Issue Associated With Inactive Employee
   * An open JSM issue has an assignee or reporter who is terminated in BambooHR.
   */
  {
    ruleId: 'JSM-002',
    ruleName: 'Open Issue Associated With Inactive Employee',
    description: 'An open service request or incident in JSM is assigned to or requested by a terminated employee.',
    entityType: 'SERVICE_RECORD',
    category: CONFLICT_CATEGORIES.SERVICE_RECORD_REFERENCE,
    severity: CONFLICT_SEVERITY.LOW,
    sourceSystems: ['JSM', 'BAMBOOHR'],
    attributesEvaluated: ['relatedEmployeeId', 'status'],
    minConfidence: 0.75,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, serviceRecord, allEmployees = [] }) {
      const status = (serviceRecord.status || '').toUpperCase();
      const isClosed = status === 'RESOLVED' || status === 'CLOSED' || status === 'DONE' || status === 'CANCELED';
      if (isClosed) return { hasConflict: false };

      const empId = serviceRecord.relatedEmployeeId || serviceRecord.related_employee_id || serviceRecord.assigneeIdentityId;
      if (!empId) return { hasConflict: false };

      const emp = allEmployees.find(e => 
        (e.canonicalId || e.canonical_id) === empId || 
        (e.identity?.employeeId || e.employee_id) === empId ||
        (e.identity?.primaryEmail || e.primary_email || '').toLowerCase() === String(empId).toLowerCase()
      );

      if (!emp) return { hasConflict: false };

      const empStatus = (emp.employment?.employmentStatus || emp.employment_status || '').toUpperCase();
      if (empStatus === 'TERMINATED' || empStatus === 'INACTIVE') {
        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'ticketAssignment',
          authoritativeSource: 'BAMBOOHR',
          expectedValue: 'ACTIVE_EMPLOYEE',
          observedValues: [
            { source: 'BAMBOOHR', value: empStatus, externalId: emp.identity?.employeeId || emp.employee_id },
            { source: 'JSM', value: serviceRecord.status, externalId: serviceRecord.issueKey || serviceRecord.issue_key }
          ],
          comparisonResult: 'MISMATCH',
          differenceDetails: `Open JSM ticket "${serviceRecord.issueKey}" remains associated with terminated employee "${emp.identity?.fullName || emp.full_name}".`
        });

        return {
          hasConflict: true,
          title: `Orphaned JSM Ticket: ${serviceRecord.issueKey || serviceRecord.issue_key} associated with terminated employee`,
          description: `Open ticket is associated with ${emp.identity?.fullName || emp.full_name} who was terminated in BambooHR. Requires ticket reassignment.`,
          relatedEntities: [{ entityType: 'EMPLOYEE', canonicalId: emp.canonicalId || emp.canonical_id }],
          affectedSources: ['JSM', 'BAMBOOHR'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * JSM-003: Device Incident References Wrong Employee
   * JSM device incident context references an employee different from the validated device assignment.
   */
  {
    ruleId: 'JSM-003',
    ruleName: 'Device Incident References Wrong Employee',
    description: 'A JSM incident regarding a device associates the ticket with an employee who is not the assigned owner in Miradore.',
    entityType: 'SERVICE_RECORD',
    category: CONFLICT_CATEGORIES.SERVICE_RECORD_REFERENCE,
    severity: CONFLICT_SEVERITY.MEDIUM,
    sourceSystems: ['JSM', 'MIRADORE', 'JIRA_ASSETS'],
    attributesEvaluated: ['relatedEmployeeId', 'relatedDeviceId'],
    minConfidence: 0.75,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, serviceRecord, allDevices = [], allEmployees = [] }) {
      const devId = serviceRecord.relatedDeviceId || serviceRecord.related_device_id;
      const ticketEmpId = serviceRecord.relatedEmployeeId || serviceRecord.related_employee_id;

      if (!devId || !ticketEmpId) return { hasConflict: false };

      const dev = allDevices.find(d => 
        (d.canonicalId || d.canonical_id) === devId ||
        (d.deviceIdentity?.serialNumber || d.serial_number) === devId ||
        (d.deviceIdentity?.cleanSerialNumber || d.clean_serial_number) === devId
      );

      if (!dev) return { hasConflict: false };

      const assignedEmpId = dev.assignedEmployeeId || dev.assigned_employee_id;
      if (!assignedEmpId) return { hasConflict: false };

      if (assignedEmpId !== ticketEmpId) {
        const ticketEmp = allEmployees.find(e => (e.canonicalId || e.canonical_id) === ticketEmpId || (e.identity?.employeeId || e.employee_id) === ticketEmpId);
        const actualEmp = allEmployees.find(e => (e.canonicalId || e.canonical_id) === assignedEmpId || (e.identity?.employeeId || e.employee_id) === assignedEmpId);

        const ticketName = ticketEmp?.identity?.fullName || ticketEmp?.full_name || ticketEmpId;
        const actualName = actualEmp?.identity?.fullName || actualEmp?.full_name || assignedEmpId;

        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'incidentDeviceOwner',
          authoritativeSource: 'MIRADORE',
          expectedValue: actualName,
          observedValues: [
            { source: 'MIRADORE', value: actualName, externalId: dev.deviceIdentity?.serialNumber || dev.serial_number },
            { source: 'JSM', value: ticketName, externalId: serviceRecord.issueKey || serviceRecord.issue_key }
          ],
          comparisonResult: 'MISMATCH',
          differenceDetails: `JSM incident references employee "${ticketName}", but device (SN: ${dev.deviceIdentity?.serialNumber || dev.serial_number}) is assigned to "${actualName}" in Miradore.`
        });

        return {
          hasConflict: true,
          title: `Device Context Mismatch on JSM ${serviceRecord.issueKey || serviceRecord.issue_key}`,
          description: `Ticket context attributes device issue to ${ticketName}, but MDM authoritative record confirms device is assigned to ${actualName}.`,
          relatedEntities: [
            { entityType: 'DEVICE', canonicalId: dev.canonicalId || dev.canonical_id },
            { entityType: 'EMPLOYEE', canonicalId: actualEmp?.canonicalId || assignedEmpId }
          ],
          affectedSources: ['JSM', 'MIRADORE'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  }
];

