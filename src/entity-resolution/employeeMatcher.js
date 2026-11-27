import { MATCH_METHODS, MATCH_STATUSES } from './matchingRules.js';
import { confidenceCalculator } from './confidenceCalculator.js';

export const employeeMatcher = {
  /**
   * Evaluates match between two employee representations or employee + external user
   */
  evaluateMatch(employeeA, employeeB, tenantId) {
    const idA = employeeA.identity?.employeeId || employeeA.employeeId;
    const idB = employeeB.identity?.employeeId || employeeB.employeeId;

    const emailA = (employeeA.identity?.primaryEmail || employeeA.primaryEmail || employeeA.email || '').toLowerCase().trim();
    const emailB = (employeeB.identity?.primaryEmail || employeeB.primaryEmail || employeeB.email || '').toLowerCase().trim();

    const nameA = (employeeA.identity?.fullName || employeeA.fullName || employeeA.name || '').toLowerCase().trim();
    const nameB = (employeeB.identity?.fullName || employeeB.fullName || employeeB.name || '').toLowerCase().trim();

    const deptA = (employeeA.employment?.department || employeeA.department || '').toLowerCase().trim();
    const deptB = (employeeB.employment?.department || employeeB.department || '').toLowerCase().trim();

    // Priority 1: Same verified employee ID
    if (idA && idB && idA === idB) {
      const calc = confidenceCalculator.calculateScore('EXACT_ID');
      return {
        tenantId,
        canonicalId: employeeA.canonicalId,
        targetCanonicalId: employeeB.canonicalId,
        matchingMethod: MATCH_METHODS.VERIFIED_EMPLOYEE_ID,
        confidenceScore: calc.score,
        matchStatus: MATCH_STATUSES.MATCHED,
        evidence: `Exact match on employeeId "${idA}"`
      };
    }

    // Priority 2: Same verified corporate email
    if (emailA && emailB && emailA === emailB) {
      const calc = confidenceCalculator.calculateScore('VERIFIED_EMAIL');
      return {
        tenantId,
        canonicalId: employeeA.canonicalId,
        targetCanonicalId: employeeB.canonicalId,
        matchingMethod: MATCH_METHODS.VERIFIED_EMAIL,
        confidenceScore: calc.score,
        matchStatus: MATCH_STATUSES.MATCHED,
        evidence: `Exact match on verified email "${emailA}"`
      };
    }

    // Priority 3: Name plus department (Supporting Attributes)
    if (nameA && nameB && nameA === nameB && deptA && deptB && deptA === deptB) {
      const calc = confidenceCalculator.calculateScore('SUPPORTING_ATTRIBUTES', { departmentMatches: true });
      return {
        tenantId,
        canonicalId: employeeA.canonicalId,
        targetCanonicalId: employeeB.canonicalId,
        matchingMethod: MATCH_METHODS.NAME_AND_DEPARTMENT,
        confidenceScore: calc.score,
        matchStatus: MATCH_STATUSES.POSSIBLE_MATCH,
        evidence: `Match on name "${nameA}" and department "${deptA}" (requires manual confirmation)`
      };
    }

    // Name alone: Candidate discovery only. Strictly prohibited from auto-merging!
    if (nameA && nameB && nameA === nameB) {
      return {
        tenantId,
        canonicalId: employeeA.canonicalId,
        targetCanonicalId: employeeB.canonicalId,
        matchingMethod: 'NAME_SIMILARITY_ONLY',
        confidenceScore: 0.50,
        matchStatus: MATCH_STATUSES.MANUAL_REVIEW,
        evidence: `Name match only ("${nameA}") without matching email or ID. Unresolved candidate.`
      };
    }

    return {
      tenantId,
      canonicalId: employeeA.canonicalId,
      targetCanonicalId: employeeB.canonicalId,
      matchingMethod: 'NONE',
      confidenceScore: 0.0,
      matchStatus: MATCH_STATUSES.UNMATCHED,
      evidence: 'No matching identifiers found'
    };
  }
};

