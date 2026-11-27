import { MATCH_METHODS, MATCH_STATUSES } from './matchingRules.js';
import { confidenceCalculator } from './confidenceCalculator.js';

export const identityMatcher = {
  /**
   * Matches a Digital Identity to an Employee
   */
  matchIdentityToEmployee(identity, employee, tenantId) {
    const identEmail = (identity.email || '').toLowerCase().trim();
    const empEmail = (employee.identity?.primaryEmail || employee.primaryEmail || '').toLowerCase().trim();
    const empSecEmail = (employee.identity?.secondaryEmail || employee.secondaryEmail || '').toLowerCase().trim();

    const identEmpId = identity.linkedEmployeeId || null;
    const empId = employee.identity?.employeeId || employee.employeeId || null;

    // 1. Employee ID Match
    if (identEmpId && empId && identEmpId === empId) {
      const calc = confidenceCalculator.calculateScore('EXACT_ID');
      return {
        tenantId,
        canonicalId: employee.canonicalId,
        identityCanonicalId: identity.canonicalId,
        matchingMethod: MATCH_METHODS.VERIFIED_EMPLOYEE_ID,
        confidenceScore: calc.score,
        matchStatus: MATCH_STATUSES.MATCHED,
        evidence: `Matched identity linkedEmployeeId "${identEmpId}" to employeeId`
      };
    }

    // 2. Primary Email Match
    if (identEmail && empEmail && identEmail === empEmail) {
      const calc = confidenceCalculator.calculateScore('VERIFIED_EMAIL');
      return {
        tenantId,
        canonicalId: employee.canonicalId,
        identityCanonicalId: identity.canonicalId,
        matchingMethod: MATCH_METHODS.VERIFIED_EMAIL,
        confidenceScore: calc.score,
        matchStatus: MATCH_STATUSES.MATCHED,
        evidence: `Matched identity email "${identEmail}" to employee work email`
      };
    }

    // 3. Secondary Email Match
    if (identEmail && empSecEmail && identEmail === empSecEmail) {
      return {
        tenantId,
        canonicalId: employee.canonicalId,
        identityCanonicalId: identity.canonicalId,
        matchingMethod: 'SECONDARY_EMAIL',
        confidenceScore: 0.85,
        matchStatus: MATCH_STATUSES.POSSIBLE_MATCH,
        evidence: `Matched identity email to employee secondary email "${empSecEmail}"`
      };
    }

    return {
      tenantId,
      canonicalId: employee.canonicalId,
      identityCanonicalId: identity.canonicalId,
      matchingMethod: 'NONE',
      confidenceScore: 0.0,
      matchStatus: MATCH_STATUSES.UNMATCHED,
      evidence: 'No matching identity credentials'
    };
  }
};

