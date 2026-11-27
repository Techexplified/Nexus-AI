import { CONFIDENCE_LEVELS, MATCH_STATUSES, MATCH_THRESHOLDS } from './matchingRules.js';

export const confidenceCalculator = {
  calculateScore(method, additionalFactors = {}) {
    let baseScore = CONFIDENCE_LEVELS[method] || 0.50;

    // Adjust based on corroborating evidence
    if (additionalFactors.emailMatches && method !== 'VERIFIED_EMAIL') {
      baseScore = Math.min(1.0, baseScore + 0.05);
    }
    if (additionalFactors.departmentMatches && method === 'NAME_AND_DEPARTMENT') {
      baseScore = Math.min(0.85, baseScore + 0.10);
    }

    let status = MATCH_STATUSES.UNMATCHED;
    if (baseScore >= MATCH_THRESHOLDS.AUTO_MATCH_MIN) {
      status = MATCH_STATUSES.MATCHED;
    } else if (baseScore >= MATCH_THRESHOLDS.POSSIBLE_MATCH_MIN) {
      status = additionalFactors.requiresAdminReview ? MATCH_STATUSES.MANUAL_REVIEW : MATCH_STATUSES.POSSIBLE_MATCH;
    }

    return {
      score: parseFloat(baseScore.toFixed(2)),
      status
    };
  }
};

