import { db } from '../../services/db.js';

export const DEFAULT_FACTOR_WEIGHTS = {
  severity: 0.25,
  businessImpact: 0.25,
  dataConfidence: 0.15,
  exposureAccess: 0.15,
  persistence: 0.10,
  scope: 0.10
};

export const DEFAULT_THRESHOLDS = {
  CRITICAL: 80,
  HIGH: 60,
  MEDIUM: 30,
  LOW: 0
};

export class RiskScoringEngine {
  constructor() {
    this.version = '1.0';
  }

  /**
   * Calculate deterministic risk score (0-100) for a detected conflict
   * @param {Object} conflict - The detected conflict record
   * @param {Array} evidenceList - The evidence items associated with the conflict
   * @param {Object} options - Optional overrides (weights, tenantConfig)
   * @returns {Object} Calculated risk score breakdown
   */
  calculateRiskScore(conflict, evidenceList = [], options = {}) {
    if (!conflict) throw new Error('conflict is required for risk scoring');

    const weights = this._normalizeWeights(options.factorWeights || DEFAULT_FACTOR_WEIGHTS);
    const thresholds = options.thresholds || DEFAULT_THRESHOLDS;

    // 1. Factor A: Severity (25%)
    const severityFactor = this._calculateSeverityFactor(conflict);

    // 2. Factor B: Business Impact (25%)
    const businessImpactFactor = this._calculateBusinessImpactFactor(conflict, evidenceList);

    // 3. Factor C: Data Confidence (15%)
    const dataConfidenceFactor = this._calculateDataConfidenceFactor(conflict, evidenceList);

    // 4. Factor D: Exposure and Access Impact (15%)
    const exposureAccessFactor = this._calculateExposureAccessFactor(conflict, evidenceList);

    // 5. Factor E: Persistence (10%)
    const persistenceFactor = this._calculatePersistenceFactor(conflict);

    // 6. Factor F: Scope (10%)
    const scopeFactor = this._calculateScopeFactor(conflict);

    // Calculate raw weighted score
    const weightedScore = (
      severityFactor.score * weights.severity +
      businessImpactFactor.score * weights.businessImpact +
      dataConfidenceFactor.score * weights.dataConfidence +
      exposureAccessFactor.score * weights.exposureAccess +
      persistenceFactor.score * weights.persistence +
      scopeFactor.score * weights.scope
    );

    // Round to whole integer (0-100)
    const finalScore = Math.max(0, Math.min(100, Math.round(weightedScore)));

    // Determine Risk Level based on thresholds
    let riskLevel = 'LOW';
    if (finalScore >= thresholds.CRITICAL) {
      riskLevel = 'CRITICAL';
    } else if (finalScore >= thresholds.HIGH) {
      riskLevel = 'HIGH';
    } else if (finalScore >= thresholds.MEDIUM) {
      riskLevel = 'MEDIUM';
    }

    // Determine provisional status if data confidence is notably low or evidence is incomplete
    const isProvisional = dataConfidenceFactor.score < 50 || dataConfidenceFactor.evidenceCount === 0;
    const overallConfidence = Math.max(0.2, Math.min(1.0, Number((dataConfidenceFactor.score / 100).toFixed(2))));

    return {
      exceptionId: conflict.conflictId || conflict.conflict_id || conflict.id,
      score: finalScore,
      riskLevel,
      scoringVersion: this.version,
      calculatedAt: new Date().toISOString(),
      confidence: overallConfidence,
      isProvisional,
      factorScores: {
        severity: {
          score: severityFactor.score,
          weight: weights.severity,
          contribution: Number((severityFactor.score * weights.severity).toFixed(2)),
          explanation: severityFactor.explanation
        },
        businessImpact: {
          score: businessImpactFactor.score,
          weight: weights.businessImpact,
          contribution: Number((businessImpactFactor.score * weights.businessImpact).toFixed(2)),
          explanation: businessImpactFactor.explanation
        },
        dataConfidence: {
          score: dataConfidenceFactor.score,
          weight: weights.dataConfidence,
          contribution: Number((dataConfidenceFactor.score * weights.dataConfidence).toFixed(2)),
          explanation: dataConfidenceFactor.explanation
        },
        exposureAccess: {
          score: exposureAccessFactor.score,
          weight: weights.exposureAccess,
          contribution: Number((exposureAccessFactor.score * weights.exposureAccess).toFixed(2)),
          explanation: exposureAccessFactor.explanation
        },
        persistence: {
          score: persistenceFactor.score,
          weight: weights.persistence,
          contribution: Number((persistenceFactor.score * weights.persistence).toFixed(2)),
          explanation: persistenceFactor.explanation
        },
        scope: {
          score: scopeFactor.score,
          weight: weights.scope,
          contribution: Number((scopeFactor.score * weights.scope).toFixed(2)),
          explanation: scopeFactor.explanation
        }
      },
      explanation: {
        summary: `Risk score ${finalScore}/100 (${riskLevel}) driven primarily by ${this._getTopContributor(severityFactor, businessImpactFactor, exposureAccessFactor)}.`,
        provisionalReason: isProvisional ? 'Score is provisional due to incomplete or stale evidence data.' : null
      }
    };
  }

  _calculateSeverityFactor(conflict) {
    const sev = String(conflict.severity || 'MEDIUM').toUpperCase();
    switch (sev) {
      case 'CRITICAL':
        return { score: 100, explanation: 'Rule configuration classifies this anomaly as CRITICAL severity.' };
      case 'HIGH':
        return { score: 75, explanation: 'Rule configuration classifies this anomaly as HIGH severity.' };
      case 'MEDIUM':
        return { score: 50, explanation: 'Rule configuration classifies this anomaly as MEDIUM severity.' };
      case 'LOW':
      default:
        return { score: 25, explanation: 'Rule configuration classifies this anomaly as LOW severity.' };
    }
  }

  _calculateBusinessImpactFactor(conflict, evidenceList) {
    const sev = String(conflict.severity || '').toUpperCase();
    const cat = String(conflict.conflictCategory || conflict.conflict_category || '').toUpperCase();
    const ruleId = String(conflict.ruleId || conflict.rule_id || '').toUpperCase();
    const title = String(conflict.title || '').toLowerCase();
    const desc = String(conflict.description || '').toLowerCase();

    // 1. Offboarding gap: Terminated employee with active account / access
    if (ruleId.includes('EMP-001') || title.includes('terminated') || desc.includes('terminated')) {
      return { score: 100, explanation: 'Critical offboarding gap: Terminated employee account/identity remains active.' };
    }

    // If marked as LOW severity and not a critical offboarding anomaly, impact is minimal
    if (sev === 'LOW') {
      return { score: 20, explanation: 'Low business impact: Minor operational or descriptive variation.' };
    }

    // 2. Device assigned to wrong employee or unassigned terminated employee
    if (ruleId.includes('DEV-001') || ruleId.includes('DEV-006') || title.includes('device owner') || desc.includes('device')) {
      if (ruleId.includes('DEV-006') || desc.includes('terminated')) {
        return { score: 95, explanation: 'Managed physical device retained by terminated personnel.' };
      }
      return { score: 85, explanation: 'Device ownership discrepancy between MDM and HR records.' };
    }

    // 3. Unmanaged / unencrypted device / rogue device
    if (ruleId.includes('DEV-002') || title.includes('unencrypted') || title.includes('unmanaged')) {
      return { score: 80, explanation: 'Unmanaged or unencrypted device active without CMDB registration.' };
    }

    // 4. Identity unexpected access, admin privilege, or group mismatch
    if (cat.includes('DIGITAL_IDENTITY') || cat.includes('ACCESS') || title.includes('mfa') || desc.includes('mfa')) {
      return { score: 75, explanation: 'Security posture inconsistency affecting identity authentication or access privileges.' };
    }

    // 5. Asset ownership or lifecycle mismatch
    if (cat.includes('ASSET') || ruleId.includes('AST-')) {
      return { score: 65, explanation: 'Asset inventory CMDB status mismatch with operational reality.' };
    }

    // 6. JSM ticket referencing invalid or non-existent asset
    if (cat.includes('SERVICE_RECORD') || ruleId.includes('JSM-')) {
      return { score: 55, explanation: 'Operational ITSM record refers to disconnected or decommissioned configuration items.' };
    }

    return { score: 50, explanation: 'Standard cross-system attribute discrepancy.' };
  }

  _calculateDataConfidenceFactor(conflict, evidenceList) {
    let score = 70;
    const notes = [];

    const rawEv = (evidenceList && evidenceList.length > 0) ? evidenceList : conflict.evidence;
    let evidence = [];
    if (Array.isArray(rawEv)) {
      evidence = rawEv;
    } else if (typeof rawEv === 'string') {
      try { evidence = JSON.parse(rawEv); } catch { evidence = []; }
    } else if (rawEv && typeof rawEv === 'object') {
      evidence = [rawEv];
    }
    const evidenceCount = evidence.length;

    if (evidenceCount === 0) {
      return {
        score: 30,
        evidenceCount: 0,
        explanation: 'Low confidence: No explicit evidence comparison items attached.'
      };
    }

    // Check evidence completeness
    const hasAuthoritative = evidence.some(e => e.authoritativeSource || e.authoritative_source);
    const hasObserved = evidence.some(e => {
      const vals = e.observedValues || e.observed_values;
      return Array.isArray(vals) ? vals.length > 0 : !!vals;
    });

    if (hasAuthoritative && hasObserved) {
      score += 20;
      notes.push('Authoritative source and observed system records verified.');
    } else {
      score -= 15;
      notes.push('Partial evidence: Missing authoritative or observed value pairs.');
    }

    // Check freshness status
    const hasStale = evidence.some(e => (e.freshnessStatus || e.freshness_status) === 'STALE');
    if (hasStale) {
      score -= 25;
      notes.push('One or more source records are stale.');
    } else {
      score += 10;
      notes.push('All source records are fresh.');
    }

    const finalScore = Math.max(10, Math.min(100, score));
    return {
      score: finalScore,
      evidenceCount,
      explanation: notes.join(' ') || 'Evidence verified from canonical ingestion sources.'
    };
  }

  _calculateExposureAccessFactor(conflict, evidenceList) {
    let score = 20;
    const factors = [];

    const entityType = String(conflict.entityType || conflict.entity_type || '').toUpperCase();
    const desc = (conflict.description || '').toLowerCase();
    const title = (conflict.title || '').toLowerCase();

    // 1. Digital identity involved
    if (entityType.includes('DIGITAL_IDENTITY') || entityType.includes('EMPLOYEE') || desc.includes('account') || desc.includes('google')) {
      score += 35;
      factors.push('Active user account or directory identity involved.');
    }

    // 2. Privileged access / admin group / MFA disabled
    if (desc.includes('admin') || title.includes('admin') || title.includes('mfa') || desc.includes('mfa') || desc.includes('privileged')) {
      score += 35;
      factors.push('Privileged administrative account or security gate affected.');
    }

    // 3. Unmanaged or non-compliant device
    if (entityType.includes('DEVICE') || title.includes('unmanaged') || desc.includes('non-compliant') || desc.includes('unencrypted')) {
      score += 25;
      factors.push('Hardware endpoint with network access potential.');
    }

    const finalScore = Math.max(10, Math.min(100, score));
    return {
      score: finalScore,
      explanation: factors.join(' ') || 'Minimal direct external exposure detected in current telemetry.'
    };
  }

  _calculatePersistenceFactor(conflict) {
    const obsCount = conflict.observationCount || conflict.observation_count || 1;
    let score = 25;
    const reasons = [];

    if (obsCount >= 10) {
      score = 100;
      reasons.push(`Persisted across ${obsCount} reconciliation runs.`);
    } else if (obsCount >= 5) {
      score = 75;
      reasons.push(`Persisted across ${obsCount} reconciliation runs.`);
    } else if (obsCount >= 2) {
      score = 50;
      reasons.push(`Detected repeatedly across ${obsCount} reconciliation runs.`);
    } else {
      score = 25;
      reasons.push('Newly detected anomaly in current run.');
    }

    // Check age
    const detectedAt = conflict.detectedAt || conflict.detected_at;
    if (detectedAt) {
      const ageHours = (Date.now() - new Date(detectedAt).getTime()) / (1000 * 60 * 60);
      if (ageHours > 720) { // 30+ days
        score = Math.min(100, score + 25);
        reasons.push('Unresolved for over 30 days.');
      } else if (ageHours > 168) { // 7+ days
        score = Math.min(100, score + 15);
        reasons.push('Unresolved for over 7 days.');
      }
    }

    return {
      score,
      explanation: reasons.join(' ')
    };
  }

  _calculateScopeFactor(conflict) {
    const sources = conflict.affectedSources || conflict.affected_sources || [];
    const related = conflict.relatedEntities || conflict.related_entities || [];

    let score = 20;
    const reasons = [];

    // System span
    if (sources.length >= 3) {
      score += 45;
      reasons.push(`Affects ${sources.length} enterprise systems.`);
    } else if (sources.length === 2) {
      score += 30;
      reasons.push('Cross-system anomaly spanning 2 enterprise platforms.');
    } else {
      score += 15;
      reasons.push('Single source discrepancy.');
    }

    // Related entities span
    const relatedCount = Array.isArray(related) ? related.length : 0;
    if (relatedCount >= 3) {
      score += 35;
      reasons.push(`Impacts ${relatedCount} downstream canonical entities.`);
    } else if (relatedCount >= 1) {
      score += 20;
      reasons.push(`Linked to ${relatedCount} related entity.`);
    }

    const finalScore = Math.max(10, Math.min(100, score));
    return {
      score: finalScore,
      explanation: reasons.join(' ')
    };
  }

  _normalizeWeights(weights) {
    const total = Object.values(weights).reduce((sum, w) => sum + (Number(w) || 0), 0);
    if (total === 0) return DEFAULT_FACTOR_WEIGHTS;

    const normalized = {};
    for (const [key, val] of Object.entries(weights)) {
      normalized[key] = (Number(val) || 0) / total;
    }
    return normalized;
  }

  _getTopContributor(sev, biz, exp) {
    if (biz.score >= sev.score && biz.score >= exp.score) return 'business impact';
    if (exp.score >= sev.score) return 'exposure & access risks';
    return 'severity classification';
  }
}

export const riskScoringEngine = new RiskScoringEngine();
