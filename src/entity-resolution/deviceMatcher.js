import { MATCH_METHODS, MATCH_STATUSES } from './matchingRules.js';
import { confidenceCalculator } from './confidenceCalculator.js';

export const deviceMatcher = {
  /**
   * Matches two device records
   */
  evaluateMatch(deviceA, deviceB, tenantId) {
    const serialA = (deviceA.deviceIdentity?.cleanSerialNumber || deviceA.deviceIdentity?.serialNumber || deviceA.serialNumber || '').trim().toUpperCase();
    const serialB = (deviceB.deviceIdentity?.cleanSerialNumber || deviceB.deviceIdentity?.serialNumber || deviceB.serialNumber || '').trim().toUpperCase();

    const uuidA = (deviceA.deviceIdentity?.hardwareUuid || deviceA.hardwareUuid || '').trim().toLowerCase();
    const uuidB = (deviceB.deviceIdentity?.hardwareUuid || deviceB.hardwareUuid || '').trim().toLowerCase();

    const hostA = (deviceA.deviceIdentity?.hostname || deviceA.hostname || '').trim().toLowerCase();
    const hostB = (deviceB.deviceIdentity?.hostname || deviceB.hostname || '').trim().toLowerCase();

    // 1. Clean Serial Number Match (Primary Authority)
    if (serialA && serialB && serialA === serialB && serialA !== 'NONE' && serialA !== 'UNKNOWN') {
      const calc = confidenceCalculator.calculateScore('EXACT_SERIAL');
      return {
        tenantId,
        canonicalId: deviceA.canonicalId,
        targetCanonicalId: deviceB.canonicalId,
        matchingMethod: MATCH_METHODS.SERIAL_NUMBER,
        confidenceScore: calc.score,
        matchStatus: MATCH_STATUSES.MATCHED,
        evidence: `Exact match on cleaned hardware serial number "${serialA}"`
      };
    }

    // 2. Hardware UUID Match
    if (uuidA && uuidB && uuidA === uuidB && uuidA.length > 8) {
      const calc = confidenceCalculator.calculateScore('HARDWARE_UUID');
      return {
        tenantId,
        canonicalId: deviceA.canonicalId,
        targetCanonicalId: deviceB.canonicalId,
        matchingMethod: MATCH_METHODS.HARDWARE_UUID,
        confidenceScore: calc.score,
        matchStatus: MATCH_STATUSES.MATCHED,
        evidence: `Exact match on hardware UUID "${uuidA}"`
      };
    }

    // 3. Hostname only: strictly prohibited from auto-merging!
    if (hostA && hostB && hostA === hostB && hostA.length > 3) {
      return {
        tenantId,
        canonicalId: deviceA.canonicalId,
        targetCanonicalId: deviceB.canonicalId,
        matchingMethod: 'HOSTNAME_SIMILARITY_ONLY',
        confidenceScore: 0.55,
        matchStatus: MATCH_STATUSES.MANUAL_REVIEW,
        evidence: `Hostname match only ("${hostA}") without matching serial or UUID. Requires manual confirmation.`
      };
    }

    return {
      tenantId,
      canonicalId: deviceA.canonicalId,
      targetCanonicalId: deviceB.canonicalId,
      matchingMethod: 'NONE',
      confidenceScore: 0.0,
      matchStatus: MATCH_STATUSES.UNMATCHED,
      evidence: 'No hardware identifiers match'
    };
  }
};

