/**
 * Google Identity and Group Conflict Rules (IDN-001 through IDN-004)
 * Evaluates Google Cloud Identity accounts, security group memberships, and Org Unit placements.
 */
import { CONFLICT_CATEGORIES, CONFLICT_SEVERITY } from '../engine/conflictClassificationService.js';
import { conflictEvidenceService } from '../engine/conflictEvidenceService.js';

export const identityRules = [
  /**
   * IDN-001: Employee Missing From Required Group
   * Policy-driven check: All active employees or specific departments must belong to required groups.
   */
  {
    ruleId: 'IDN-001',
    ruleName: 'Employee Missing From Required Group',
    description: 'An employee does not belong to a policy-required Google Group for their department or organizational level.',
    entityType: 'EMPLOYEE',
    category: CONFLICT_CATEGORIES.ACCESS_AND_GROUP_MEMBERSHIP,
    severity: CONFLICT_SEVERITY.MEDIUM,
    sourceSystems: ['GOOGLE_CLOUD_IDENTITY', 'BAMBOOHR'],
    attributesEvaluated: ['groups'],
    minConfidence: 0.75,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, employee, linkedIdentities = [], groupPolicies = [] }) {
      const empStatus = (employee.employment?.employmentStatus || employee.employment_status || '').toUpperCase();
      if (empStatus === 'TERMINATED' || empStatus === 'INACTIVE') {
        return { hasConflict: false };
      }

      const googleIdentity = linkedIdentities.find(id => String(id.provider).toUpperCase().includes('GOOGLE'));
      if (!googleIdentity) return { hasConflict: false };

      const userGroups = Array.isArray(googleIdentity.groups) ? googleIdentity.groups.map(g => (typeof g === 'string' ? g : g.name || g.email).toLowerCase()) : [];
      const dept = (employee.employment?.department || employee.department || '').toLowerCase();

      // Default baseline policy: e.g. engineering must be in "eng-team" or "engineering"
      const defaultPolicies = [
        { department: 'engineering', requiredGroup: 'engineering' },
        { department: 'sales', requiredGroup: 'sales' },
        { department: 'finance', requiredGroup: 'finance' }
      ];

      const activePolicies = groupPolicies.length > 0 ? groupPolicies : defaultPolicies;
      const policy = activePolicies.find(p => p.department && dept.includes(p.department.toLowerCase()));

      if (policy && policy.requiredGroup) {
        const hasGroup = userGroups.some(g => g.includes(policy.requiredGroup.toLowerCase()));
        if (!hasGroup) {
          const evidence = conflictEvidenceService.buildEvidence({
            tenantId,
            attribute: 'groupMembership',
            authoritativeSource: 'POLICY',
            expectedValue: policy.requiredGroup,
            observedValues: [
              { source: 'BAMBOOHR', value: dept, externalId: employee.identity?.employeeId || employee.employee_id },
              { source: 'GOOGLE_CLOUD_IDENTITY', value: userGroups.join(', ') || 'NONE', externalId: googleIdentity.email }
            ],
            comparisonResult: 'MISSING',
            differenceDetails: `Employee in department "${dept}" is missing required Google Group "${policy.requiredGroup}".`
          });

          return {
            hasConflict: true,
            title: `Missing Group Access: ${employee.identity?.fullName || employee.full_name} not in ${policy.requiredGroup}`,
            description: `Employee belongs to ${dept} in HR, but Google account (${googleIdentity.email}) is not enrolled in the mandatory group "${policy.requiredGroup}".`,
            relatedEntities: [{ entityType: 'DIGITAL_IDENTITY', canonicalId: googleIdentity.canonicalId || googleIdentity.canonical_id }],
            affectedSources: ['GOOGLE_CLOUD_IDENTITY', 'BAMBOOHR'],
            evidence: [evidence]
          };
        }
      }

      return { hasConflict: false };
    }
  },

  /**
   * IDN-002: Unexpected Group Membership
   * Employee belongs to a high-privilege group (e.g. Domain Admins, Security Admins) without authorization.
   */
  {
    ruleId: 'IDN-002',
    ruleName: 'Unexpected Group Membership',
    description: 'An employee belongs to a restricted or administrative Google Group without authorization.',
    entityType: 'DIGITAL_IDENTITY',
    category: CONFLICT_CATEGORIES.ACCESS_AND_GROUP_MEMBERSHIP,
    severity: CONFLICT_SEVERITY.HIGH,
    sourceSystems: ['GOOGLE_CLOUD_IDENTITY', 'BAMBOOHR'],
    attributesEvaluated: ['groups', 'isAdmin'],
    minConfidence: 0.80,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, identity, linkedEmployee }) {
      if (!String(identity.provider).toUpperCase().includes('GOOGLE')) return { hasConflict: false };

      const userGroups = Array.isArray(identity.groups) ? identity.groups.map(g => (typeof g === 'string' ? g : g.name || g.email).toLowerCase()) : [];
      const isAdminGroup = userGroups.some(g => g.includes('admin') || g.includes('sec-ops') || g.includes('super-users'));

      if (isAdminGroup && linkedEmployee) {
        const role = (linkedEmployee.employment?.designation || linkedEmployee.designation || '').toLowerCase();
        const dept = (linkedEmployee.employment?.department || linkedEmployee.department || '').toLowerCase();

        const isAuthorizedRole = role.includes('admin') || role.includes('devops') || role.includes('security') || role.includes('lead') || dept.includes('it');

        if (!isAuthorizedRole) {
          const evidence = conflictEvidenceService.buildEvidence({
            tenantId,
            attribute: 'adminGroupMembership',
            authoritativeSource: 'POLICY',
            expectedValue: 'STANDARD_USER_GROUPS',
            observedValues: [
              { source: 'GOOGLE_CLOUD_IDENTITY', value: userGroups.join(', '), externalId: identity.email },
              { source: 'BAMBOOHR', value: role, externalId: linkedEmployee.identity?.employeeId || linkedEmployee.employee_id }
            ],
            comparisonResult: 'MISMATCH',
            differenceDetails: `Employee with non-IT title "${role}" belongs to privileged administrative group.`
          });

          return {
            hasConflict: true,
            title: `Privileged Access Violation: Non-admin user ${identity.email} in admin group`,
            description: `Employee role "${role}" in department "${dept}" does not warrant membership in privileged administrative groups. Potential privilege escalation.`,
            relatedEntities: [{ entityType: 'EMPLOYEE', canonicalId: linkedEmployee.canonicalId || linkedEmployee.canonical_id }],
            affectedSources: ['GOOGLE_CLOUD_IDENTITY', 'BAMBOOHR'],
            evidence: [evidence]
          };
        }
      }

      return { hasConflict: false };
    }
  },

  /**
   * IDN-003: Organizational Unit Mismatch
   * BambooHR department does not match Google OU path.
   */
  {
    ruleId: 'IDN-003',
    ruleName: 'Organizational Unit Mismatch',
    description: 'The employee department in BambooHR does not align with their Google Cloud Identity Organizational Unit.',
    entityType: 'EMPLOYEE',
    category: CONFLICT_CATEGORIES.ORGANIZATIONAL_HIERARCHY,
    severity: CONFLICT_SEVERITY.LOW,
    sourceSystems: ['GOOGLE_CLOUD_IDENTITY', 'BAMBOOHR'],
    attributesEvaluated: ['organizationalUnit', 'department'],
    minConfidence: 0.75,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, employee, linkedIdentities = [] }) {
      const googleIdentity = linkedIdentities.find(id => String(id.provider).toUpperCase().includes('GOOGLE'));
      if (!googleIdentity || !googleIdentity.organizationalUnit) return { hasConflict: false };

      const hrDept = (employee.employment?.department || employee.department || '').toLowerCase();
      const ouPath = (googleIdentity.organizationalUnit || '').toLowerCase();

      if (hrDept && ouPath && !ouPath.includes(hrDept) && !ouPath.includes('root') && ouPath !== '/') {
        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'organizationalUnit',
          authoritativeSource: 'BAMBOOHR',
          expectedValue: `/${hrDept}`,
          observedValues: [
            { source: 'BAMBOOHR', value: hrDept, externalId: employee.identity?.employeeId || employee.employee_id },
            { source: 'GOOGLE_CLOUD_IDENTITY', value: googleIdentity.organizationalUnit, externalId: googleIdentity.email }
          ],
          comparisonResult: 'MISMATCH',
          differenceDetails: `Employee in BambooHR department "${hrDept}" is placed under Google Org Unit "${googleIdentity.organizationalUnit}".`
        });

        return {
          hasConflict: true,
          title: `Org Unit Misplacement: ${employee.identity?.fullName || employee.full_name}`,
          description: `Google Directory Org Unit (${googleIdentity.organizationalUnit}) does not reflect BambooHR department (${hrDept}).`,
          relatedEntities: [{ entityType: 'DIGITAL_IDENTITY', canonicalId: googleIdentity.canonicalId || googleIdentity.canonical_id }],
          affectedSources: ['GOOGLE_CLOUD_IDENTITY', 'BAMBOOHR'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * IDN-004: Suspended Account With Active Employee
   * Active employee in BambooHR has a suspended account in Google Cloud Identity.
   */
  {
    ruleId: 'IDN-004',
    ruleName: 'Suspended Account With Active Employee',
    description: 'An active employee in BambooHR has a suspended Google Cloud Identity account.',
    entityType: 'EMPLOYEE',
    category: CONFLICT_CATEGORIES.DIGITAL_IDENTITY,
    severity: CONFLICT_SEVERITY.MEDIUM,
    sourceSystems: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY'],
    attributesEvaluated: ['accountStatus', 'employmentStatus'],
    minConfidence: 0.80,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, employee, linkedIdentities = [] }) {
      const empStatus = (employee.employment?.employmentStatus || employee.employment_status || '').toUpperCase();
      if (empStatus !== 'ACTIVE') return { hasConflict: false };

      const suspendedGoogleIdentity = linkedIdentities.find(id => {
        const isGoogle = String(id.provider).toUpperCase().includes('GOOGLE');
        const accStatus = (id.accountStatus || id.account_status || '').toUpperCase();
        return isGoogle && (accStatus === 'SUSPENDED' || accStatus === 'DISABLED' || id.isSuspended === true);
      });

      if (suspendedGoogleIdentity) {
        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'accountStatus',
          authoritativeSource: 'BAMBOOHR',
          expectedValue: 'ACTIVE',
          observedValues: [
            { source: 'BAMBOOHR', value: empStatus, externalId: employee.identity?.employeeId || employee.employee_id },
            { source: 'GOOGLE_CLOUD_IDENTITY', value: suspendedGoogleIdentity.accountStatus || 'SUSPENDED', externalId: suspendedGoogleIdentity.email }
          ],
          comparisonResult: 'MISMATCH',
          differenceDetails: `Active employee "${employee.identity?.fullName || employee.full_name}" has a suspended Google account "${suspendedGoogleIdentity.email}".`
        });

        return {
          hasConflict: true,
          title: `Account Suspended: Active employee ${employee.identity?.fullName || employee.full_name} is locked out`,
          description: `Employee is actively employed in BambooHR, but their Google Cloud Identity account (${suspendedGoogleIdentity.email}) is currently suspended. Requires review to prevent business interruption.`,
          relatedEntities: [{ entityType: 'DIGITAL_IDENTITY', canonicalId: suspendedGoogleIdentity.canonicalId || suspendedGoogleIdentity.canonical_id }],
          affectedSources: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  }
];

