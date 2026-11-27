/**
 * Employee Reconciliation Rules (EMP-001 through EMP-007)
 * Evaluates inconsistencies between BambooHR (HR source of truth) and Google Cloud Identity.
 */
import { CONFLICT_CATEGORIES, CONFLICT_SEVERITY } from '../engine/conflictClassificationService.js';
import { conflictEvidenceService } from '../engine/conflictEvidenceService.js';
import { attributeComparisonEngine, COMPARISON_STATUS } from '../engine/attributeComparisonEngine.js';

export const employeeRules = [
  /**
   * EMP-001: Terminated Employee With Active Google Account
   * Critical offboarding security check: BambooHR says TERMINATED, but Google account is ACTIVE/enabled.
   */
  {
    ruleId: 'EMP-001',
    ruleName: 'Terminated Employee With Active Google Account',
    description: 'The employee is recorded as terminated in BambooHR, but their Google Cloud Identity account remains active.',
    entityType: 'EMPLOYEE',
    category: CONFLICT_CATEGORIES.EMPLOYMENT_LIFECYCLE,
    severity: CONFLICT_SEVERITY.HIGH,
    sourceSystems: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY'],
    attributesEvaluated: ['employmentStatus', 'accountStatus'],
    minConfidence: 0.75,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, employee, linkedIdentities = [], provenanceValues = {} }) {
      const empStatus = (employee.employment?.employmentStatus || employee.employment_status || '').toUpperCase();
      if (empStatus !== 'TERMINATED' && empStatus !== 'INACTIVE') {
        return { hasConflict: false };
      }

      const activeGoogleIdentity = linkedIdentities.find(id => {
        const status = (id.accountStatus || id.account_status || '').toUpperCase();
        return status === 'ACTIVE' || status === 'ENABLED' || id.isSuspended === false;
      });

      if (!activeGoogleIdentity) {
        return { hasConflict: false };
      }

      // Build traceable evidence
      const evidence = conflictEvidenceService.buildEvidence({
        tenantId,
        attribute: 'employmentStatus',
        authoritativeSource: 'BAMBOOHR',
        expectedValue: 'TERMINATED',
        observedValues: [
          {
            source: 'BAMBOOHR',
            value: empStatus,
            externalId: employee.identity?.employeeId || employee.employee_id,
            sourceUpdatedAt: employee.metadata?.updatedAt
          },
          {
            source: 'GOOGLE_CLOUD_IDENTITY',
            value: activeGoogleIdentity.accountStatus || activeGoogleIdentity.account_status || 'ACTIVE',
            externalId: activeGoogleIdentity.externalUserId || activeGoogleIdentity.external_user_id || activeGoogleIdentity.email,
            sourceUpdatedAt: activeGoogleIdentity.metadata?.updatedAt
          }
        ],
        comparisonResult: 'MISMATCH',
        differenceDetails: `BambooHR reports employee "${employee.identity?.fullName || employee.full_name}" is TERMINATED, but Google Cloud Identity account "${activeGoogleIdentity.email}" remains ACTIVE.`
      });

      return {
        hasConflict: true,
        title: `Offboarding Gap: Terminated employee ${employee.identity?.fullName || employee.full_name} has active Google account`,
        description: `Employee was terminated in BambooHR, but Google Cloud Identity account (${activeGoogleIdentity.email}) is still active. Requires immediate access revocation.`,
        relatedEntities: [{ entityType: 'DIGITAL_IDENTITY', canonicalId: activeGoogleIdentity.canonicalId || activeGoogleIdentity.canonical_id }],
        affectedSources: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY'],
        evidence: [evidence]
      };
    }
  },

  /**
   * EMP-002: Missing Digital Identity
   * Active employee in BambooHR with no matching Google Cloud Identity.
   */
  {
    ruleId: 'EMP-002',
    ruleName: 'Missing Digital Identity',
    description: 'An active employee exists in BambooHR, but no corresponding Google Cloud Identity account could be found.',
    entityType: 'EMPLOYEE',
    category: CONFLICT_CATEGORIES.DIGITAL_IDENTITY,
    severity: CONFLICT_SEVERITY.MEDIUM,
    sourceSystems: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY'],
    attributesEvaluated: ['digitalIdentityLink'],
    minConfidence: 0.70,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, employee, linkedIdentities = [] }) {
      const empStatus = (employee.employment?.employmentStatus || employee.employment_status || '').toUpperCase();
      if (empStatus !== 'ACTIVE') {
        return { hasConflict: false };
      }

      // Check if employee has any linked Google identity
      const hasGoogle = linkedIdentities.some(id => String(id.provider).toUpperCase().includes('GOOGLE'));
      if (hasGoogle) {
        return { hasConflict: false };
      }

      const evidence = conflictEvidenceService.buildEvidence({
        tenantId,
        attribute: 'digitalIdentity',
        authoritativeSource: 'BAMBOOHR',
        expectedValue: 'PROVISIONED',
        observedValues: [
          {
            source: 'BAMBOOHR',
            value: 'ACTIVE',
            externalId: employee.identity?.employeeId || employee.employee_id
          },
          {
            source: 'GOOGLE_CLOUD_IDENTITY',
            value: null,
            externalId: null
          }
        ],
        comparisonResult: 'MISSING',
        differenceDetails: `Active employee "${employee.identity?.fullName || employee.full_name}" has no corresponding Google Workspace identity.`
      });

      return {
        hasConflict: true,
        title: `Missing Account: Active employee ${employee.identity?.fullName || employee.full_name} has no Google Identity`,
        description: `Active employee in BambooHR does not have a provisioned Google Cloud Identity account.`,
        relatedEntities: [],
        affectedSources: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY'],
        evidence: [evidence]
      };
    }
  },

  /**
   * EMP-003: Department Mismatch
   * BambooHR department differs from Google Cloud Identity department.
   */
  {
    ruleId: 'EMP-003',
    ruleName: 'Department Mismatch',
    description: 'The employee department in BambooHR does not match the department recorded in Google Cloud Identity.',
    entityType: 'EMPLOYEE',
    category: CONFLICT_CATEGORIES.EMPLOYEE_INFORMATION,
    severity: CONFLICT_SEVERITY.LOW,
    sourceSystems: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY'],
    attributesEvaluated: ['department'],
    minConfidence: 0.80,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, employee, linkedIdentities = [], provenanceValues = [] }) {
      const hrDept = employee.employment?.department || employee.department;
      if (!hrDept) return { hasConflict: false };

      const googleIdentity = linkedIdentities.find(id => String(id.provider).toUpperCase().includes('GOOGLE'));
      if (!googleIdentity) return { hasConflict: false };

      // Look up department in provenance or identity
      const googleDeptProv = provenanceValues.find(p => p.source === 'GOOGLE_CLOUD_IDENTITY' && p.attribute === 'department');
      const googleDept = googleDeptProv?.value || googleIdentity.department || googleIdentity.organizationalUnit;

      if (!googleDept) return { hasConflict: false };

      const comp = await attributeComparisonEngine.compareAttribute({
        tenantId,
        canonicalEntityId: employee.canonicalId || employee.canonical_id,
        entityType: 'EMPLOYEE',
        attributeName: 'department',
        observedValues: [
          { source: 'BAMBOOHR', value: hrDept, externalId: employee.identity?.employeeId || employee.employee_id },
          { source: 'GOOGLE_CLOUD_IDENTITY', value: googleDept, externalId: googleIdentity.externalUserId || googleIdentity.email }
        ]
      });

      if (comp.comparisonStatus === COMPARISON_STATUS.MISMATCH) {
        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'department',
          authoritativeSource: comp.authoritativeSource || 'BAMBOOHR',
          expectedValue: comp.expectedValue,
          observedValues: comp.observedValues,
          comparisonResult: 'MISMATCH',
          differenceDetails: comp.differenceDetails
        });

        return {
          hasConflict: true,
          title: `Department Mismatch: ${employee.identity?.fullName || employee.full_name}`,
          description: `BambooHR records department as "${hrDept}", while Google Cloud Identity records "${googleDept}".`,
          relatedEntities: [{ entityType: 'DIGITAL_IDENTITY', canonicalId: googleIdentity.canonicalId || googleIdentity.canonical_id }],
          affectedSources: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * EMP-004: Designation Mismatch
   * Job title / designation differs between BambooHR and Google.
   */
  {
    ruleId: 'EMP-004',
    ruleName: 'Designation Mismatch',
    description: 'The job title or designation in BambooHR differs from Google Cloud Identity.',
    entityType: 'EMPLOYEE',
    category: CONFLICT_CATEGORIES.EMPLOYEE_INFORMATION,
    severity: CONFLICT_SEVERITY.LOW,
    sourceSystems: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY'],
    attributesEvaluated: ['designation'],
    minConfidence: 0.80,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, employee, linkedIdentities = [], provenanceValues = [] }) {
      const hrTitle = employee.employment?.designation || employee.designation;
      if (!hrTitle) return { hasConflict: false };

      const googleIdentity = linkedIdentities.find(id => String(id.provider).toUpperCase().includes('GOOGLE'));
      if (!googleIdentity) return { hasConflict: false };

      const googleTitleProv = provenanceValues.find(p => p.source === 'GOOGLE_CLOUD_IDENTITY' && p.attribute === 'designation');
      const googleTitle = googleTitleProv?.value || googleIdentity.jobTitle || googleIdentity.designation;
      if (!googleTitle) return { hasConflict: false };

      const comp = await attributeComparisonEngine.compareAttribute({
        tenantId,
        canonicalEntityId: employee.canonicalId || employee.canonical_id,
        entityType: 'EMPLOYEE',
        attributeName: 'designation',
        observedValues: [
          { source: 'BAMBOOHR', value: hrTitle, externalId: employee.identity?.employeeId || employee.employee_id },
          { source: 'GOOGLE_CLOUD_IDENTITY', value: googleTitle, externalId: googleIdentity.externalUserId || googleIdentity.email }
        ]
      });

      if (comp.comparisonStatus === COMPARISON_STATUS.MISMATCH) {
        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'designation',
          authoritativeSource: comp.authoritativeSource || 'BAMBOOHR',
          expectedValue: comp.expectedValue,
          observedValues: comp.observedValues,
          comparisonResult: 'MISMATCH',
          differenceDetails: comp.differenceDetails
        });

        return {
          hasConflict: true,
          title: `Designation Mismatch: ${employee.identity?.fullName || employee.full_name}`,
          description: `BambooHR records job title as "${hrTitle}", but Google Cloud Identity records "${googleTitle}".`,
          relatedEntities: [{ entityType: 'DIGITAL_IDENTITY', canonicalId: googleIdentity.canonicalId || googleIdentity.canonical_id }],
          affectedSources: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * EMP-005: Manager Mismatch
   * Reporting manager references resolve to different employees across HR and Identity.
   */
  {
    ruleId: 'EMP-005',
    ruleName: 'Manager Mismatch',
    description: 'Reporting manager reference in BambooHR differs from the manager assigned in Google Cloud Identity.',
    entityType: 'EMPLOYEE',
    category: CONFLICT_CATEGORIES.ORGANIZATIONAL_HIERARCHY,
    severity: CONFLICT_SEVERITY.MEDIUM,
    sourceSystems: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY'],
    attributesEvaluated: ['managerId'],
    minConfidence: 0.75,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, employee, linkedIdentities = [], allEmployees = [] }) {
      const hrMgrId = employee.employment?.managerCanonicalId || employee.manager_canonical_id;
      if (!hrMgrId) return { hasConflict: false };

      const googleIdentity = linkedIdentities.find(id => String(id.provider).toUpperCase().includes('GOOGLE'));
      if (!googleIdentity || !googleIdentity.managerEmail) return { hasConflict: false };

      const googleMgrEmp = allEmployees.find(e => 
        (e.identity?.primaryEmail || e.primary_email || '').toLowerCase() === googleIdentity.managerEmail.toLowerCase()
      );
      if (!googleMgrEmp) return { hasConflict: false };

      const googleMgrId = googleMgrEmp.canonicalId || googleMgrEmp.canonical_id;
      if (hrMgrId !== googleMgrId) {
        const hrMgr = allEmployees.find(e => (e.canonicalId || e.canonical_id) === hrMgrId);
        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'manager',
          authoritativeSource: 'BAMBOOHR',
          expectedValue: hrMgr?.identity?.fullName || hrMgrId,
          observedValues: [
            { source: 'BAMBOOHR', value: hrMgr?.identity?.fullName || hrMgrId, externalId: hrMgrId },
            { source: 'GOOGLE_CLOUD_IDENTITY', value: googleMgrEmp.identity?.fullName || googleMgrEmp.primary_email, externalId: googleIdentity.managerEmail }
          ],
          comparisonResult: 'MISMATCH',
          differenceDetails: `Reporting manager mismatch: BambooHR reports manager as "${hrMgr?.identity?.fullName || hrMgrId}", whereas Google Cloud Identity points to "${googleMgrEmp.identity?.fullName || googleIdentity.managerEmail}".`
        });

        return {
          hasConflict: true,
          title: `Manager Hierarchy Mismatch: ${employee.identity?.fullName || employee.full_name}`,
          description: `Discrepancy in reporting structure between BambooHR and Google Cloud Identity.`,
          relatedEntities: [{ entityType: 'EMPLOYEE', canonicalId: googleMgrId }],
          affectedSources: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * EMP-006: Duplicate Digital Identities
   * Multiple active Google accounts linked to a single employee.
   */
  {
    ruleId: 'EMP-006',
    ruleName: 'Duplicate Digital Identities',
    description: 'Multiple active Google Cloud Identity accounts appear to represent the same employee.',
    entityType: 'EMPLOYEE',
    category: CONFLICT_CATEGORIES.DIGITAL_IDENTITY,
    severity: CONFLICT_SEVERITY.HIGH,
    sourceSystems: ['GOOGLE_CLOUD_IDENTITY'],
    attributesEvaluated: ['accountCount'],
    minConfidence: 0.85,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, employee, linkedIdentities = [] }) {
      const activeGoogleAccounts = linkedIdentities.filter(id => {
        const isGoogle = String(id.provider).toUpperCase().includes('GOOGLE');
        const status = (id.accountStatus || id.account_status || 'ACTIVE').toUpperCase();
        return isGoogle && status === 'ACTIVE';
      });

      if (activeGoogleAccounts.length > 1) {
        const emails = activeGoogleAccounts.map(a => a.email).join(', ');
        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'digitalIdentities',
          authoritativeSource: 'GOOGLE_CLOUD_IDENTITY',
          expectedValue: 1,
          observedValues: activeGoogleAccounts.map(a => ({
            source: 'GOOGLE_CLOUD_IDENTITY',
            value: a.email,
            externalId: a.externalUserId || a.external_user_id
          })),
          comparisonResult: 'MISMATCH',
          differenceDetails: `Single employee "${employee.identity?.fullName || employee.full_name}" is linked to ${activeGoogleAccounts.length} active Google accounts: ${emails}.`
        });

        return {
          hasConflict: true,
          title: `Duplicate Accounts: ${employee.identity?.fullName || employee.full_name} has ${activeGoogleAccounts.length} active identities`,
          description: `Found multiple active Google Workspace accounts (${emails}) linked to this single employee.`,
          relatedEntities: activeGoogleAccounts.map(a => ({ entityType: 'DIGITAL_IDENTITY', canonicalId: a.canonicalId || a.canonical_id })),
          affectedSources: ['GOOGLE_CLOUD_IDENTITY'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * EMP-007: Google Account Without Matching Employee
   * Active Google Cloud Identity account with no linked BambooHR employee record (Orphan identity).
   */
  {
    ruleId: 'EMP-007',
    ruleName: 'Google Account Without Matching Employee',
    description: 'An active Google Cloud Identity account has no corresponding employee record in BambooHR.',
    entityType: 'DIGITAL_IDENTITY',
    category: CONFLICT_CATEGORIES.DIGITAL_IDENTITY,
    severity: CONFLICT_SEVERITY.MEDIUM,
    sourceSystems: ['GOOGLE_CLOUD_IDENTITY', 'BAMBOOHR'],
    attributesEvaluated: ['linkedEmployeeId'],
    minConfidence: 0.70,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, identity, allEmployees = [] }) {
      if (!String(identity.provider).toUpperCase().includes('GOOGLE')) {
        return { hasConflict: false };
      }

      const status = (identity.accountStatus || identity.account_status || 'ACTIVE').toUpperCase();
      if (status !== 'ACTIVE') {
        return { hasConflict: false };
      }

      // Check if linked to any employee
      const linkedEmpId = identity.linkedEmployeeId || identity.linked_employee_id;
      const email = (identity.email || '').toLowerCase().trim();

      const matchedEmp = allEmployees.find(e => 
        (linkedEmpId && ((e.canonicalId || e.canonical_id) === linkedEmpId || (e.identity?.employeeId || e.employee_id) === linkedEmpId)) ||
        ((e.identity?.primaryEmail || e.primary_email || '').toLowerCase().trim() === email)
      );

      if (!matchedEmp) {
        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'employeeLink',
          authoritativeSource: 'BAMBOOHR',
          expectedValue: 'ASSOCIATED_EMPLOYEE',
          observedValues: [
            { source: 'GOOGLE_CLOUD_IDENTITY', value: identity.email, externalId: identity.externalUserId || identity.external_user_id },
            { source: 'BAMBOOHR', value: null, externalId: null }
          ],
          comparisonResult: 'MISSING',
          differenceDetails: `Active Google account "${identity.email}" has no associated employee record in BambooHR.`
        });

        return {
          hasConflict: true,
          title: `Unmatched Identity: Google account ${identity.email} has no HR employee record`,
          description: `An active Google account exists without an authorized corresponding employee in BambooHR. Requires investigation for contractor or service account categorization.`,
          relatedEntities: [],
          affectedSources: ['GOOGLE_CLOUD_IDENTITY', 'BAMBOOHR'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * EMP-008: Active Employee Without Assigned Hardware
   * Active employee in BambooHR has no assigned managed device in Miradore MDM or asset in Jira Assets.
   */
  {
    ruleId: 'EMP-008',
    ruleName: 'Active Employee Without Assigned Hardware',
    description: 'An active employee is recorded in BambooHR, but has no assigned managed device in Miradore MDM or hardware asset in Jira Assets.',
    entityType: 'EMPLOYEE',
    category: CONFLICT_CATEGORIES.DEVICE_ASSIGNMENT,
    severity: CONFLICT_SEVERITY.MEDIUM,
    sourceSystems: ['BAMBOOHR', 'MIRADORE', 'JIRA_ASSETS'],
    attributesEvaluated: ['assignedHardware'],
    minConfidence: 0.70,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, employee, allDevices = [], allAssets = [], relationships = [] }) {
      const empStatus = (employee.employment?.employmentStatus || employee.employment_status || '').toUpperCase();
      if (empStatus !== 'ACTIVE') {
        return { hasConflict: false };
      }

      const empId = employee.canonicalId || employee.canonical_id;
      const email = (employee.identity?.primaryEmail || employee.primary_email || '').toLowerCase().trim();
      const empBadge = (employee.identity?.employeeId || employee.employee_id || '').toLowerCase().trim();

      // Check if employee has any assigned device in Miradore
      const matchedDevice = allDevices.find(dev => {
        const assigned = (dev.assignedEmployeeId || dev.assigned_employee_id || '').toLowerCase().trim();
        return assigned && (assigned === empId.toLowerCase() || assigned === email || assigned === empBadge);
      });

      // Check if employee has any assigned asset in Jira Assets
      const matchedAsset = allAssets.find(ast => {
        const assigned = (ast.assignedEmployeeId || ast.assigned_employee_id || '').toLowerCase().trim();
        return assigned && (assigned === empId.toLowerCase() || assigned === email || assigned === empBadge);
      });

      // Check graph relationships for ASSIGNED_DEVICE
      const hasDeviceRel = (relationships || []).some(r => 
        (r.sourceCanonicalId === empId || r.source_canonical_id === empId) &&
        (r.relationshipType === 'ASSIGNED_DEVICE' || r.relationship_type === 'ASSIGNED_DEVICE')
      );

      if (!matchedDevice && !matchedAsset && !hasDeviceRel) {
        const empName = employee.identity?.fullName || employee.full_name || 'Employee';
        const jobTitle = employee.identity?.jobTitle || employee.job_title || 'Staff';
        const department = employee.identity?.department || employee.department || 'General';

        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'assignedHardware',
          authoritativeSource: 'BAMBOOHR',
          expectedValue: 'PROVISIONED_DEVICE',
          observedValues: [
            {
              source: 'BAMBOOHR',
              value: 'ACTIVE',
              externalId: employee.identity?.employeeId || employee.employee_id,
              sourceUpdatedAt: employee.metadata?.updatedAt
            },
            {
              source: 'MIRADORE',
              value: null,
              externalId: null
            },
            {
              source: 'JIRA_ASSETS',
              value: null,
              externalId: null
            }
          ],
          comparisonResult: 'MISSING',
          differenceDetails: `Active employee "${empName}" (${jobTitle}, ${department}) has no assigned device in Miradore MDM or hardware asset in Jira Assets.`
        });

        return {
          hasConflict: true,
          title: `Unassigned Hardware Gap: Active employee ${empName} has no assigned device`,
          description: `Employee ${empName} is active in BambooHR, but has no provisioned device in Miradore MDM or recorded hardware asset in Jira Assets. Hardware provisioning may be pending or unrecorded.`,
          relatedEntities: [],
          affectedSources: ['BAMBOOHR', 'MIRADORE', 'JIRA_ASSETS'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  }
];

