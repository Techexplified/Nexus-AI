export class ResponseValidator {
  /**
   * Validate and normalize raw LLM output into trusted structured analysis
   * @param {string|Object} rawOutput - Raw string or parsed object from AIProvider
   * @param {Array} allowedEvidenceIds - Set of valid evidence IDs for reference checking
   * @returns {Object} Validated structured analysis
   */
  validate(rawOutput, allowedEvidenceIds = []) {
    let parsed;

    if (typeof rawOutput === 'object' && rawOutput !== null) {
      parsed = rawOutput;
    } else if (typeof rawOutput === 'string') {
      let cleaned = rawOutput.trim();
      // Remove any markdown code block wrapper if present
      if (cleaned.startsWith('```json')) {
        cleaned = cleaned.replace(/^```json\s*/i, '').replace(/\s*```$/, '');
      } else if (cleaned.startsWith('```')) {
        cleaned = cleaned.replace(/^```\s*/, '').replace(/\s*```$/, '');
      }
      try {
        parsed = JSON.parse(cleaned);
      } catch (err) {
        throw new Error(`AI response is not valid JSON: ${err.message}. Raw output snippet: ${cleaned.substring(0, 150)}`);
      }
    } else {
      throw new Error('AI response is neither a valid JSON string nor an object');
    }

    if (!parsed || typeof parsed !== 'object') {
      throw new Error('AI response root must be a valid JSON object');
    }

    // 1. Validate summary
    if (!parsed.summary || typeof parsed.summary !== 'string' || parsed.summary.trim().length === 0) {
      throw new Error('AI response is missing required non-empty "summary" string');
    }
    const summary = parsed.summary.trim();

    // 2. Validate rootCauseHypotheses
    if (!Array.isArray(parsed.rootCauseHypotheses) || parsed.rootCauseHypotheses.length === 0) {
      throw new Error('AI response must contain at least one hypothesis in "rootCauseHypotheses"');
    }

    const validAllowedIds = new Set(allowedEvidenceIds.map(String));
    const normalizedHypotheses = parsed.rootCauseHypotheses.map((h, idx) => {
      if (!h || typeof h !== 'object') {
        throw new Error(`Hypothesis at index ${idx} must be a valid object`);
      }
      if (!h.description || typeof h.description !== 'string') {
        throw new Error(`Hypothesis at index ${idx} is missing a valid "description"`);
      }

      const rawConf = Number(h.confidence);
      const confidence = (!isNaN(rawConf) && rawConf >= 0 && rawConf <= 1) ? Number(rawConf.toFixed(2)) : 0.75;

      // Filter evidence references to verified IDs
      const rawEvidenceIds = Array.isArray(h.evidenceIds) ? h.evidenceIds.map(String) : [];
      const verifiedEvidenceIds = validAllowedIds.size > 0
        ? rawEvidenceIds.filter(id => validAllowedIds.has(id))
        : rawEvidenceIds;

      return {
        description: h.description.trim(),
        confidence,
        evidenceIds: verifiedEvidenceIds.length > 0 ? verifiedEvidenceIds : Array.from(validAllowedIds).slice(0, 1),
        type: 'HYPOTHESIS' // Enforce HYPOTHESIS classification
      };
    });

    // 3. Validate businessImpact
    const bi = parsed.businessImpact || {};
    const biDesc = typeof bi.description === 'string' && bi.description.trim().length > 0
      ? bi.description.trim()
      : 'Potential operational or access consistency impact.';
    const validLevels = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
    const biLevel = validLevels.includes(String(bi.level).toUpperCase())
      ? String(bi.level).toUpperCase()
      : 'HIGH';

    const businessImpact = {
      description: biDesc,
      level: biLevel
    };

    // 4. Validate recommendedActions
    const rawActions = Array.isArray(parsed.recommendedActions) ? parsed.recommendedActions : [];
    if (rawActions.length === 0) {
      throw new Error('AI response must provide at least one recommended action in "recommendedActions"');
    }

    const recommendedActions = rawActions.map((act, idx) => {
      if (typeof act === 'string') {
        return {
          title: `Action step ${idx + 1}`,
          description: act.trim(),
          priority: 'HIGH',
          requiresHumanApproval: true
        };
      }
      return {
        title: act.title ? String(act.title).trim() : `Remediation Step ${idx + 1}`,
        description: act.description ? String(act.description).trim() : 'Review configuration discrepancy.',
        priority: validLevels.includes(String(act.priority).toUpperCase()) ? String(act.priority).toUpperCase() : 'HIGH',
        requiresHumanApproval: true // Strictly enforce requirement of human approval
      };
    });

    // 5. Limitations & Metadata
    const limitations = Array.isArray(parsed.limitations)
      ? parsed.limitations.map(String).map(s => s.trim()).filter(Boolean)
      : ['Analysis based on currently synchronized source records.'];

    return {
      summary,
      rootCauseHypotheses: normalizedHypotheses,
      businessImpact,
      recommendedActions,
      limitations,
      analysisVersion: parsed.analysisVersion || '1.0'
    };
  }
}

export const responseValidator = new ResponseValidator();

