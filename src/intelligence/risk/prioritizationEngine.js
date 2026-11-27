export class PrioritizationEngine {
  /**
   * Calculate priority recommendation (P0, P1, P2, P3) for an exception
   * @param {Object} conflict - The conflict record
   * @param {Object} riskScoreData - The computed risk score record
   * @returns {Object} Priority recommendation details
   */
  calculatePriority(conflict, riskScoreData) {
    const score = riskScoreData?.score ?? (conflict.severity === 'CRITICAL' ? 85 : conflict.severity === 'HIGH' ? 70 : 45);
    const severity = String(conflict.severity || 'MEDIUM').toUpperCase();
    const obsCount = conflict.observationCount || conflict.observation_count || 1;
    const ruleId = String(conflict.ruleId || conflict.rule_id || '').toUpperCase();
    const status = String(conflict.status || 'OPEN').toUpperCase();

    let priority = 'P2';
    let rationale = '';

    // P0: Immediate Attention
    // Criteria:
    // - Score >= 80 (CRITICAL risk level)
    // - OR (CRITICAL rule severity AND score >= 75)
    // - OR Critical offboarding gap (EMP-001) / Privileged exposure
    if (score >= 80 || (severity === 'CRITICAL' && score >= 70) || ruleId.includes('EMP-001')) {
      priority = 'P0';
      rationale = 'Immediate attention: High business/security impact or active offboarding gap with active credentials.';
    }
    // P1: High Priority
    // Criteria:
    // - Score >= 60 (HIGH risk level)
    // - OR HIGH rule severity with score >= 50
    // - OR Persisted across >= 5 reconciliation runs without resolution
    else if (score >= 60 || severity === 'HIGH' || obsCount >= 5) {
      priority = 'P1';
      rationale = 'High priority: Substantial data or custody discrepancy requiring active administrative remediation.';
    }
    // P2: Normal Priority
    // Criteria:
    // - Score >= 30 (MEDIUM risk level)
    // - Standard operational discrepancies
    else if (score >= 30 || severity === 'MEDIUM') {
      priority = 'P2';
      rationale = 'Normal priority: Operational discrepancy to be remediated in regular sync and audit cycle.';
    }
    // P3: Low Priority
    // Criteria:
    // - Score < 30 (LOW risk level)
    else {
      priority = 'P3';
      rationale = 'Low priority: Minor metadata inconsistency or low-exposure configuration divergence.';
    }

    return {
      priority,
      rank: priority === 'P0' ? 0 : priority === 'P1' ? 1 : priority === 'P2' ? 2 : 3,
      rationale,
      isUnderInvestigation: status === 'INVESTIGATING' || status === 'ACKNOWLEDGED',
      calculatedAt: new Date().toISOString()
    };
  }

  /**
   * Sort a list of exceptions by Priority and Risk Score deterministically
   */
  sortExceptions(exceptions) {
    return [...exceptions].sort((a, b) => {
      // 1. Priority rank (P0 < P1 < P2 < P3)
      const rankA = a.priorityRank ?? (a.priority === 'P0' ? 0 : a.priority === 'P1' ? 1 : a.priority === 'P2' ? 2 : 3);
      const rankB = b.priorityRank ?? (b.priority === 'P0' ? 0 : b.priority === 'P1' ? 1 : b.priority === 'P2' ? 2 : 3);
      if (rankA !== rankB) return rankA - rankB;

      // 2. Risk score (descending)
      const scoreA = a.riskScore ?? a.risk ?? 0;
      const scoreB = b.riskScore ?? b.risk ?? 0;
      if (scoreA !== scoreB) return scoreB - scoreA;

      // 3. Severity rank (descending)
      const sevMap = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
      const sevA = sevMap[String(a.severity || '').toUpperCase()] || 0;
      const sevB = sevMap[String(b.severity || '').toUpperCase()] || 0;
      if (sevA !== sevB) return sevB - sevA;

      // 4. Observation count (descending)
      const obsA = a.observationCount || 1;
      const obsB = b.observationCount || 1;
      if (obsA !== obsB) return obsB - obsA;

      // 5. Stable string identifier tie-break
      const idA = String(a.conflictId || a.id || '');
      const idB = String(b.conflictId || b.id || '');
      return idA.localeCompare(idB);
    });
  }
}

export const prioritizationEngine = new PrioritizationEngine();

