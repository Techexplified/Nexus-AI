/**
 * Generic Attribute Comparison Engine
 * Compares multi-source attribute values using semantic normalizers,
 * timezone-aware date comparisons, and authoritative source rules.
 */
import { authorityService } from '../services/authorityService.js';
import { freshnessService, FRESHNESS_STATUSES } from '../services/freshnessService.js';

export const COMPARISON_STATUS = {
  MATCH: 'MATCH',
  MISMATCH: 'MISMATCH',
  MISSING: 'MISSING',
  STALE: 'STALE',
  UNKNOWN: 'UNKNOWN',
  NOT_APPLICABLE: 'NOT_APPLICABLE',
  NEEDS_REVIEW: 'NEEDS_REVIEW'
};

/**
 * Semantic Normalizers for safe comparisons across heterogeneous systems
 */
export const SemanticNormalizers = {
  // Email: Trim, lowercase
  email(val) {
    if (!val || typeof val !== 'string') return null;
    return val.trim().toLowerCase();
  },

  // Serial Number: Uppercase alphanumeric only, strip dashes/spaces/slashes
  serialNumber(val) {
    if (!val) return null;
    return String(val).replace(/[\s\-_/]/g, '').toUpperCase();
  },

  // Strings / Names / Titles: Trim, collapse multiple whitespace
  text(val) {
    if (val === null || val === undefined) return null;
    return String(val).trim().replace(/\s+/g, ' ');
  },

  // Case-insensitive text (e.g. Department, Status, OS names)
  caseInsensitiveText(val) {
    if (val === null || val === undefined) return null;
    return String(val).trim().replace(/\s+/g, ' ').toUpperCase();
  },

  // Dates: Parse to UTC YYYY-MM-DD
  date(val) {
    if (!val) return null;
    try {
      const d = new Date(val);
      if (isNaN(d.getTime())) return String(val).trim();
      return d.toISOString().split('T')[0];
    } catch (e) {
      return String(val).trim();
    }
  },

  // Booleans: 'true'/'false'/boolean
  boolean(val) {
    if (val === null || val === undefined) return null;
    if (typeof val === 'boolean') return val;
    const str = String(val).toLowerCase().trim();
    if (['true', 'yes', '1', 'active', 'enabled'].includes(str)) return true;
    if (['false', 'no', '0', 'inactive', 'disabled', 'suspended'].includes(str)) return false;
    return null;
  }
};

export const attributeComparisonEngine = {
  /**
   * Determine normalizer to apply for a given attribute name
   */
  getNormalizerForAttribute(attributeName) {
    const attr = String(attributeName).toLowerCase();
    if (attr.includes('email')) return SemanticNormalizers.email;
    if (attr.includes('serial')) return SemanticNormalizers.serialNumber;
    if (attr.includes('date')) return SemanticNormalizers.date;
    if (attr.includes('status') || attr.includes('department') || attr.includes('designation') || attr.includes('role')) {
      return SemanticNormalizers.caseInsensitiveText;
    }
    if (attr.includes('admin') || attr.includes('enabled') || attr.includes('active')) {
      return SemanticNormalizers.boolean;
    }
    return SemanticNormalizers.text;
  },

  /**
   * Compare observed values across source systems for a canonical entity attribute
   */
  async compareAttribute({
    tenantId = 'default-tenant',
    canonicalEntityId,
    entityType,
    attributeName,
    observedValues = [],
    customNormalizer = null,
    freshnessThresholdHours = null
  }) {
    const timestamp = new Date().toISOString();
    const normalizer = customNormalizer || this.getNormalizerForAttribute(attributeName);

    // 1. Filter and evaluate observed values
    const processedObservations = [];
    const actualValues = {};
    const provenanceReferences = [];

    for (const obs of observedValues) {
      const rawVal = obs.value;
      const normalizedVal = normalizer(rawVal);
      const isAvailable = rawVal !== null && rawVal !== undefined && String(rawVal).trim() !== '';

      const freshness = freshnessService.evaluateRecordFreshness(
        obs.source,
        obs.sourceUpdatedAt || obs.retrievedAt,
        freshnessThresholdHours
      );

      processedObservations.push({
        source: obs.source,
        rawValue: rawVal,
        value: normalizedVal,
        isAvailable,
        externalId: obs.externalId || null,
        sourceUpdatedAt: obs.sourceUpdatedAt || null,
        retrievedAt: obs.retrievedAt || null,
        freshnessStatus: freshness.freshnessStatus,
        ageHours: freshness.ageHours,
        provenanceId: obs.id || null
      });

      actualValues[obs.source] = rawVal;
      if (obs.id) provenanceReferences.push(obs.id);
    }

    // 2. Check for missing or insufficient observations
    const availableObservations = processedObservations.filter(o => o.isAvailable);

    if (availableObservations.length === 0) {
      return {
        comparisonStatus: COMPARISON_STATUS.MISSING,
        observedValues: processedObservations,
        authoritativeSource: null,
        expectedValue: null,
        actualValues,
        differenceDetails: `Attribute "${attributeName}" is missing or unpopulated across all evaluated sources.`,
        sourceProvenance: provenanceReferences,
        evaluationTimestamp: timestamp
      };
    }

    // If only one source has provided a value, no cross-system conflict exists
    if (availableObservations.length === 1) {
      const single = availableObservations[0];
      return {
        comparisonStatus: COMPARISON_STATUS.MATCH,
        observedValues: processedObservations,
        authoritativeSource: single.source,
        expectedValue: single.value,
        actualValues,
        differenceDetails: `Attribute observed only in ${single.source}; no conflicting secondary source exists.`,
        sourceProvenance: provenanceReferences,
        evaluationTimestamp: timestamp
      };
    }

    // 3. Determine Authoritative Expected Value
    const authResult = await authorityService.determineAuthoritativeValue(
      tenantId,
      entityType,
      attributeName,
      availableObservations
    );

    const authoritativeSource = authResult.authoritativeSource;
    const expectedValue = authResult.expectedValue;
    const expectedNormalized = normalizer(expectedValue);

    // 4. Check for Stale Source Observations
    const staleObservations = availableObservations.filter(o => o.freshnessStatus === FRESHNESS_STATUSES.STALE);
    const hasStaleData = staleObservations.length > 0;

    // 5. Compare each observed value with expected value
    const mismatches = [];
    for (const obs of availableObservations) {
      const isMatch = obs.value === expectedNormalized;
      if (!isMatch) {
        mismatches.push({
          source: obs.source,
          observedValue: obs.rawValue,
          normalizedObserved: obs.value,
          expectedValue: expectedValue,
          normalizedExpected: expectedNormalized,
          externalId: obs.externalId,
          sourceUpdatedAt: obs.sourceUpdatedAt,
          freshnessStatus: obs.freshnessStatus
        });
      }
    }

    // If values disagree, evaluate whether stale data explains the difference
    if (mismatches.length > 0) {
      if (hasStaleData) {
        return {
          comparisonStatus: COMPARISON_STATUS.STALE,
          observedValues: processedObservations,
          authoritativeSource,
          expectedValue,
          actualValues,
          differenceDetails: `Difference in "${attributeName}" observed, but participating sources (${staleObservations.map(s => s.source).join(', ')}) contain stale data. Suppressed conflict.`,
          sourceProvenance: provenanceReferences,
          evaluationTimestamp: timestamp
        };
      }

      const diffSummary = mismatches.map(m => 
        `${m.source} observed "${m.observedValue}" (expected authoritative ${authoritativeSource}: "${expectedValue}")`
      ).join('; ');

      return {
        comparisonStatus: COMPARISON_STATUS.MISMATCH,
        observedValues: processedObservations,
        authoritativeSource,
        expectedValue,
        actualValues,
        differenceDetails: `Attribute mismatch detected: ${diffSummary}.`,
        mismatches,
        sourceProvenance: provenanceReferences,
        evaluationTimestamp: timestamp
      };
    }

    return {
      comparisonStatus: COMPARISON_STATUS.MATCH,
      observedValues: processedObservations,
      authoritativeSource,
      expectedValue,
      actualValues,
      differenceDetails: `All ${availableObservations.length} sources agree on attribute value: "${expectedValue}".`,
      sourceProvenance: provenanceReferences,
      evaluationTimestamp: timestamp
    };
  }
};
