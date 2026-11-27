/**
 * Device Reconciliation Rules (DEV-001 through DEV-007)
 * Evaluates discrepancies between Miradore MDM, Jira Assets, and BambooHR.
 */
import { CONFLICT_CATEGORIES, CONFLICT_SEVERITY } from '../engine/conflictClassificationService.js';
import { conflictEvidenceService } from '../engine/conflictEvidenceService.js';
import { attributeComparisonEngine, COMPARISON_STATUS, SemanticNormalizers } from '../engine/attributeComparisonEngine.js';

export const deviceRules = [
  /**
   * DEV-001: Device Assigned to Different Employees
   * Miradore assigned employee differs from Jira Assets assigned employee.
   */
  {
    ruleId: 'DEV-001',
    ruleName: 'Device Assigned to Different Employees',
    description: 'The device assignment in Miradore MDM resolves to a different employee than recorded in Jira Assets.',
    entityType: 'DEVICE',
    category: CONFLICT_CATEGORIES.DEVICE_ASSIGNMENT,
    severity: CONFLICT_SEVERITY.HIGH,
    sourceSystems: ['MIRADORE', 'JIRA_ASSETS'],
    attributesEvaluated: ['assignedEmployeeId'],
    minConfidence: 0.75,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, device, linkedAsset, allEmployees = [] }) {
      if (!linkedAsset) return { hasConflict: false };

      const devAssigned = device.assignedEmployeeId || device.assigned_employee_id;
      const astAssigned = linkedAsset.assignedEmployeeId || linkedAsset.assigned_employee_id;

      if (!devAssigned || !astAssigned) return { hasConflict: false };

      if (devAssigned !== astAssigned) {
        const empDev = allEmployees.find(e => (e.canonicalId || e.canonical_id) === devAssigned || (e.identity?.employeeId || e.employee_id) === devAssigned);
        const empAst = allEmployees.find(e => (e.canonicalId || e.canonical_id) === astAssigned || (e.identity?.employeeId || e.employee_id) === astAssigned);

        const devEmpName = empDev?.identity?.fullName || empDev?.full_name || devAssigned;
        const astEmpName = empAst?.identity?.fullName || empAst?.full_name || astAssigned;

        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'assignedEmployeeId',
          authoritativeSource: 'MIRADORE',
          expectedValue: devEmpName,
          observedValues: [
            { source: 'MIRADORE', value: devEmpName, externalId: device.deviceIdentity?.serialNumber || device.serial_number },
            { source: 'JIRA_ASSETS', value: astEmpName, externalId: linkedAsset.externalAssetId || linkedAsset.external_asset_id }
          ],
          comparisonResult: 'MISMATCH',
          differenceDetails: `Device (SN: ${device.deviceIdentity?.serialNumber || device.serial_number}) is assigned to "${devEmpName}" in Miradore, but recorded as assigned to "${astEmpName}" in Jira Assets.`
        });

        return {
          hasConflict: true,
          title: `Conflicting Device Assignment: Serial ${device.deviceIdentity?.serialNumber || device.serial_number}`,
          description: `Miradore assigns device to ${devEmpName}, while Jira Assets records assignment to ${astEmpName}.`,
          relatedEntities: [
            { entityType: 'ASSET', canonicalId: linkedAsset.canonicalId || linkedAsset.canonical_id },
            { entityType: 'EMPLOYEE', canonicalId: devAssigned },
            { entityType: 'EMPLOYEE', canonicalId: astAssigned }
          ],
          affectedSources: ['MIRADORE', 'JIRA_ASSETS'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * DEV-002: Device Missing From Jira Assets
   * Managed/enrolled device exists in Miradore but has no record in Jira Assets.
   */
  {
    ruleId: 'DEV-002',
    ruleName: 'Device Missing From Jira Assets',
    description: 'An actively managed hardware device exists in Miradore MDM but is missing from Jira Assets CMDB.',
    entityType: 'DEVICE',
    category: CONFLICT_CATEGORIES.DEVICE_INVENTORY,
    severity: CONFLICT_SEVERITY.MEDIUM,
    sourceSystems: ['MIRADORE', 'JIRA_ASSETS'],
    attributesEvaluated: ['cmdbRegistration'],
    minConfidence: 0.70,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, device, linkedAsset }) {
      if (linkedAsset) return { hasConflict: false };

      const enrollStatus = (device.management?.enrollmentStatus || device.enrollment_status || 'ENROLLED').toUpperCase();
      if (enrollStatus !== 'ENROLLED' && enrollStatus !== 'ACTIVE') return { hasConflict: false };

      const serial = device.deviceIdentity?.cleanSerialNumber || device.clean_serial_number || device.serial_number;
      if (!serial) return { hasConflict: false };

      const evidence = conflictEvidenceService.buildEvidence({
        tenantId,
        attribute: 'cmdbRecord',
        authoritativeSource: 'MIRADORE',
        expectedValue: 'REGISTERED_IN_CMDB',
        observedValues: [
          { source: 'MIRADORE', value: 'ENROLLED', externalId: device.deviceIdentity?.externalDeviceId || device.external_device_id },
          { source: 'JIRA_ASSETS', value: null, externalId: null }
        ],
        comparisonResult: 'MISSING',
        differenceDetails: `Managed device "${device.deviceIdentity?.hostname || serial}" (SN: ${serial}) is enrolled in Miradore but missing from Jira Assets.`
      });

      return {
        hasConflict: true,
        title: `Asset Gap: Managed device ${device.deviceIdentity?.hostname || serial} missing from Jira Assets`,
        description: `Device is active and enrolled in Miradore MDM but has no registered hardware record in Jira Assets CMDB.`,
        relatedEntities: [],
        affectedSources: ['MIRADORE', 'JIRA_ASSETS'],
        evidence: [evidence]
      };
    }
  },

  /**
   * DEV-003: Asset Missing From Miradore
   * Active hardware asset in Jira Assets is not enrolled in Miradore MDM.
   */
  {
    ruleId: 'DEV-003',
    ruleName: 'Asset Missing From Miradore',
    description: 'An asset designated as an active managed device in Jira Assets is not enrolled in Miradore MDM.',
    entityType: 'ASSET',
    category: CONFLICT_CATEGORIES.ASSET_INVENTORY,
    severity: CONFLICT_SEVERITY.MEDIUM,
    sourceSystems: ['JIRA_ASSETS', 'MIRADORE'],
    attributesEvaluated: ['mdmEnrollment'],
    minConfidence: 0.70,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, asset, linkedDevice }) {
      if (linkedDevice) return { hasConflict: false };

      const category = (asset.assetCategory || asset.asset_category || '').toUpperCase();
      const lifecycle = (asset.lifecycleStatus || asset.lifecycle_status || '').toUpperCase();

      // Only evaluate hardware expected to be under MDM (Laptops, Desktops, Mobiles)
      const isMdmScope = category.includes('HARDWARE') || category.includes('LAPTOP') || category.includes('COMPUTER') || category.includes('MOBILE');
      const isActive = lifecycle === 'ACTIVE' || lifecycle === 'IN USE' || lifecycle === 'ASSIGNED';

      if (!isMdmScope || !isActive) return { hasConflict: false };

      const serial = asset.cleanSerialNumber || asset.clean_serial_number || asset.serial_number;
      if (!serial) return { hasConflict: false };

      const evidence = conflictEvidenceService.buildEvidence({
        tenantId,
        attribute: 'mdmEnrollment',
        authoritativeSource: 'JIRA_ASSETS',
        expectedValue: 'ENROLLED_IN_MDM',
        observedValues: [
          { source: 'JIRA_ASSETS', value: asset.assetStatus || asset.lifecycleStatus, externalId: asset.externalAssetId || asset.external_asset_id },
          { source: 'MIRADORE', value: null, externalId: null }
        ],
        comparisonResult: 'MISSING',
        differenceDetails: `Active hardware asset "${asset.assetName || serial}" (SN: ${serial}) is not enrolled in Miradore MDM.`
      });

      return {
        hasConflict: true,
        title: `MDM Gap: Hardware asset ${asset.assetName || serial} not enrolled in Miradore`,
        description: `Active laptop/device asset in Jira Assets is unmanaged in Miradore MDM. Requires enrollment or verification.`,
        relatedEntities: [],
        affectedSources: ['JIRA_ASSETS', 'MIRADORE'],
        evidence: [evidence]
      };
    }
  },

  /**
   * DEV-004: Device Serial Number Mismatch
   * Linked device and asset records have disagreeing serial numbers.
   */
  {
    ruleId: 'DEV-004',
    ruleName: 'Device Serial Number Mismatch',
    description: 'Linked device and asset records contain differing serial numbers.',
    entityType: 'DEVICE',
    category: CONFLICT_CATEGORIES.DEVICE_INVENTORY,
    severity: CONFLICT_SEVERITY.HIGH,
    sourceSystems: ['MIRADORE', 'JIRA_ASSETS'],
    attributesEvaluated: ['serialNumber'],
    minConfidence: 0.80,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, device, linkedAsset }) {
      if (!linkedAsset) return { hasConflict: false };

      const devRaw = device.deviceIdentity?.serialNumber || device.serial_number;
      const astRaw = linkedAsset.serialNumber || linkedAsset.serial_number;

      if (!devRaw || !astRaw) return { hasConflict: false };

      const devClean = SemanticNormalizers.serialNumber(devRaw);
      const astClean = SemanticNormalizers.serialNumber(astRaw);

      if (devClean && astClean && devClean !== astClean) {
        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'serialNumber',
          authoritativeSource: 'MIRADORE',
          expectedValue: devRaw,
          observedValues: [
            { source: 'MIRADORE', value: devRaw, externalId: device.deviceIdentity?.externalDeviceId || device.external_device_id },
            { source: 'JIRA_ASSETS', value: astRaw, externalId: linkedAsset.externalAssetId || linkedAsset.external_asset_id }
          ],
          comparisonResult: 'MISMATCH',
          differenceDetails: `Serial number mismatch: Miradore MDM reports "${devRaw}", but Jira Assets CMDB reports "${astRaw}".`
        });

        return {
          hasConflict: true,
          title: `Serial Number Discrepancy: ${device.deviceIdentity?.hostname || devRaw}`,
          description: `Disagreement between MDM hardware serial number (${devRaw}) and CMDB record (${astRaw}).`,
          relatedEntities: [{ entityType: 'ASSET', canonicalId: linkedAsset.canonicalId || linkedAsset.canonical_id }],
          affectedSources: ['MIRADORE', 'JIRA_ASSETS'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * DEV-005: Device Lifecycle Mismatch
   * Miradore shows active/enrolled, but Jira Assets indicates retired, disposed or inactive.
   */
  {
    ruleId: 'DEV-005',
    ruleName: 'Device Lifecycle Mismatch',
    description: 'Miradore indicates an actively enrolled device, but Jira Assets records the asset as retired, disposed, or inactive.',
    entityType: 'DEVICE',
    category: CONFLICT_CATEGORIES.DEVICE_LIFECYCLE,
    severity: CONFLICT_SEVERITY.HIGH,
    sourceSystems: ['MIRADORE', 'JIRA_ASSETS'],
    attributesEvaluated: ['lifecycleStatus'],
    minConfidence: 0.80,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, device, linkedAsset }) {
      if (!linkedAsset) return { hasConflict: false };

      const devStatus = (device.management?.enrollmentStatus || device.enrollment_status || '').toUpperCase();
      const astLifecycle = (linkedAsset.lifecycleStatus || linkedAsset.lifecycle_status || linkedAsset.assetStatus || '').toUpperCase();

      const isDevActive = devStatus === 'ENROLLED' || devStatus === 'ACTIVE';
      const isAstRetired = astLifecycle.includes('RETIRED') || astLifecycle.includes('DISPOSED') || astLifecycle.includes('LOST') || astLifecycle.includes('DECOMMISSIONED');

      if (isDevActive && isAstRetired) {
        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'lifecycleStatus',
          authoritativeSource: 'JIRA_ASSETS',
          expectedValue: astLifecycle,
          observedValues: [
            { source: 'MIRADORE', value: devStatus, externalId: device.deviceIdentity?.serialNumber || device.serial_number },
            { source: 'JIRA_ASSETS', value: astLifecycle, externalId: linkedAsset.externalAssetId || linkedAsset.external_asset_id }
          ],
          comparisonResult: 'MISMATCH',
          differenceDetails: `Device is actively enrolled in Miradore, but recorded as "${astLifecycle}" in Jira Assets.`
        });

        return {
          hasConflict: true,
          title: `Ghost Device: Active in Miradore but ${astLifecycle} in Jira Assets`,
          description: `Device (SN: ${device.deviceIdentity?.serialNumber || device.serial_number}) continues to check in with Miradore MDM despite being decommissioned or retired in CMDB.`,
          relatedEntities: [{ entityType: 'ASSET', canonicalId: linkedAsset.canonicalId || linkedAsset.canonical_id }],
          affectedSources: ['MIRADORE', 'JIRA_ASSETS'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * DEV-006: Device Assigned to Terminated Employee
   * Miradore device is assigned to an employee who has been terminated in BambooHR.
   */
  {
    ruleId: 'DEV-006',
    ruleName: 'Device Assigned to Terminated Employee',
    description: 'A managed device in Miradore remains assigned to an employee recorded as terminated in BambooHR.',
    entityType: 'DEVICE',
    category: CONFLICT_CATEGORIES.DEVICE_ASSIGNMENT,
    severity: CONFLICT_SEVERITY.CRITICAL,
    sourceSystems: ['BAMBOOHR', 'MIRADORE'],
    attributesEvaluated: ['employmentStatus', 'deviceAssignment'],
    minConfidence: 0.85,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, device, allEmployees = [] }) {
      const assignedId = device.assignedEmployeeId || device.assigned_employee_id;
      if (!assignedId) return { hasConflict: false };

      const emp = allEmployees.find(e => 
        (e.canonicalId || e.canonical_id) === assignedId || 
        (e.identity?.employeeId || e.employee_id) === assignedId ||
        (e.identity?.primaryEmail || e.primary_email || '').toLowerCase() === String(assignedId).toLowerCase()
      );

      if (!emp) return { hasConflict: false };

      const empStatus = (emp.employment?.employmentStatus || emp.employment_status || '').toUpperCase();
      if (empStatus === 'TERMINATED' || empStatus === 'INACTIVE') {
        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'deviceAssignment',
          authoritativeSource: 'BAMBOOHR',
          expectedValue: 'UNASSIGNED_OR_RETURNED',
          observedValues: [
            { source: 'BAMBOOHR', value: empStatus, externalId: emp.identity?.employeeId || emp.employee_id },
            { source: 'MIRADORE', value: `ASSIGNED_TO_${emp.identity?.fullName || emp.full_name}`, externalId: device.deviceIdentity?.serialNumber || device.serial_number }
          ],
          comparisonResult: 'MISMATCH',
          differenceDetails: `Device (SN: ${device.deviceIdentity?.serialNumber || device.serial_number}) remains assigned to terminated employee "${emp.identity?.fullName || emp.full_name}".`
        });

        return {
          hasConflict: true,
          title: `Hardware Asset at Risk: Device assigned to terminated employee ${emp.identity?.fullName || emp.full_name}`,
          description: `Device is still assigned to ${emp.identity?.fullName || emp.full_name} who was terminated in BambooHR. High risk of unrecovered company hardware.`,
          relatedEntities: [{ entityType: 'EMPLOYEE', canonicalId: emp.canonicalId || emp.canonical_id }],
          affectedSources: ['BAMBOOHR', 'MIRADORE'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * DEV-007: Device Without Assigned Employee
   * Enrolled device in Miradore has no assigned employee.
   */
  {
    ruleId: 'DEV-007',
    ruleName: 'Device Without Assigned Employee',
    description: 'An enrolled managed device in Miradore MDM has no assigned employee and is not marked as a shared kiosk.',
    entityType: 'DEVICE',
    category: CONFLICT_CATEGORIES.DEVICE_ASSIGNMENT,
    severity: CONFLICT_SEVERITY.LOW,
    sourceSystems: ['MIRADORE', 'BAMBOOHR', 'JIRA_ASSETS'],
    attributesEvaluated: ['assignedEmployeeId'],
    minConfidence: 0.70,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, device, linkedAsset }) {
      const devAssigned = device.assignedEmployeeId || device.assigned_employee_id;
      const astAssigned = linkedAsset?.assignedEmployeeId || linkedAsset?.assigned_employee_id;

      if (devAssigned || astAssigned) return { hasConflict: false };

      const enrollStatus = (device.management?.enrollmentStatus || device.enrollment_status || '').toUpperCase();
      if (enrollStatus !== 'ENROLLED' && enrollStatus !== 'ACTIVE' && enrollStatus !== 'ONLINE') return { hasConflict: false };

      // Exclude kiosks / servers
      const model = (device.deviceIdentity?.model || device.model || '').toUpperCase();
      if (model.includes('SERVER') || model.includes('KIOSK')) return { hasConflict: false };

      const serial = device.deviceIdentity?.serialNumber || device.serial_number;

      const evidence = conflictEvidenceService.buildEvidence({
        tenantId,
        attribute: 'assignedEmployeeId',
        authoritativeSource: 'MIRADORE',
        expectedValue: 'ASSIGNED',
        observedValues: [
          { source: 'MIRADORE', value: null, externalId: device.deviceIdentity?.externalDeviceId || device.external_device_id },
          { source: 'JIRA_ASSETS', value: astAssigned || null, externalId: linkedAsset?.externalAssetId }
        ],
        comparisonResult: 'MISSING',
        differenceDetails: `Active managed device (SN: ${serial}) is unassigned across both Miradore and Jira Assets.`
      });

      return {
        hasConflict: true,
        title: `Unassigned Hardware: Managed device ${device.deviceIdentity?.hostname || serial} has no owner`,
        description: `Enrolled device in Miradore has no recorded employee owner in MDM or CMDB.`,
        relatedEntities: linkedAsset ? [{ entityType: 'ASSET', canonicalId: linkedAsset.canonicalId || linkedAsset.canonical_id }] : [],
        affectedSources: ['MIRADORE', 'JIRA_ASSETS'],
        evidence: [evidence]
      };
    }
  },

  /**
   * DEV-008: Device Assigned to Non-Existent Employee
   * Enrolled device in Miradore has an assigned user who does not exist in BambooHR.
   */
  {
    ruleId: 'DEV-008',
    ruleName: 'Device Assigned to Non-Existent Employee',
    description: 'A managed device in Miradore MDM is assigned to an email or user that does not exist in the BambooHR HR directory.',
    entityType: 'DEVICE',
    category: CONFLICT_CATEGORIES.DEVICE_ASSIGNMENT,
    severity: CONFLICT_SEVERITY.HIGH,
    sourceSystems: ['MIRADORE', 'BAMBOOHR'],
    attributesEvaluated: ['assignedEmployeeId'],
    minConfidence: 0.75,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, device, allEmployees = [] }) {
      const devAssigned = device.assignedEmployeeId || device.assigned_employee_id;
      if (!devAssigned) return { hasConflict: false };

      const assignedStr = String(devAssigned).toLowerCase().trim();
      const matchedEmp = allEmployees.find(e => {
        const email = (e.identity?.primaryEmail || e.primary_email || '').toLowerCase().trim();
        const empId = (e.canonicalId || e.canonical_id || '').toLowerCase().trim();
        const badge = (e.identity?.employeeId || e.employee_id || '').toLowerCase().trim();
        return email === assignedStr || empId === assignedStr || badge === assignedStr;
      });

      if (!matchedEmp) {
        const serial = device.deviceIdentity?.cleanSerialNumber || device.clean_serial_number || device.serial_number || 'Unknown';
        const hostname = device.deviceIdentity?.hostname || `Device-${serial}`;

        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'assignedEmployeeId',
          authoritativeSource: 'BAMBOOHR',
          expectedValue: 'VERIFIED_HR_EMPLOYEE',
          observedValues: [
            { source: 'MIRADORE', value: devAssigned, externalId: device.deviceIdentity?.externalDeviceId || device.external_device_id },
            { source: 'BAMBOOHR', value: null, externalId: null }
          ],
          comparisonResult: 'MISMATCH',
          differenceDetails: `Managed device "${hostname}" (SN: ${serial}) is assigned to "${devAssigned}" in Miradore, but this user does not exist in BambooHR.`
        });

        return {
          hasConflict: true,
          title: `Orphan Device Custodian: ${hostname} assigned to non-HR user ${devAssigned}`,
          description: `Device is actively assigned to ${devAssigned} in Miradore MDM, but no matching employee profile exists in BambooHR. Requires custodian verification or re-assignment.`,
          relatedEntities: [],
          affectedSources: ['MIRADORE', 'BAMBOOHR'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  }
];

