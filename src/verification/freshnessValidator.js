/**
 * Nexus AI - Data Freshness & Source Validation Service (Phase 5)
 * Validates freshness, completeness, and reliability of source system evidence.
 * Ensures the verification engine never trusts stale detection-time snapshots.
 */

import { DATA_FRESHNESS_STATE, DEFAULT_FRESHNESS_THRESHOLDS } from './constants.js';

export class FreshnessValidator {
  /**
   * Validate whether source data for a given integration is sufficiently fresh and reliable.
   *
   * @param {Object} options
   * @param {string} options.sourceIntegrationId - e.g. 'GOOGLE_CLOUD_IDENTITY', 'BAMBOOHR'
   * @param {string|number|Date} options.retrievedAt - When the record was retrieved from the source
   * @param {string|number|Date} [options.sourceUpdatedAt] - Last modified timestamp in the external source
   * @param {string} [options.syncStatus] - Connection status ('Connected', 'Syncing', 'Error', 'Disconnected')
   * @param {number} [options.customThresholdMs] - Optional custom threshold override
   * @param {boolean} [options.isIncremental] - Whether this was an incomplete incremental sync
   * @returns {Object} { isFresh: boolean, state: string, ageMs: number, reason: string }
   */
  validateSourceFreshness(options = {}) {
    const {
      sourceIntegrationId,
      retrievedAt,
      sourceUpdatedAt,
      syncStatus = 'Connected',
      customThresholdMs,
      isIncremental = false
    } = options;

    const threshold = customThresholdMs ||
      DEFAULT_FRESHNESS_THRESHOLDS[sourceIntegrationId] ||
      DEFAULT_FRESHNESS_THRESHOLDS.DEFAULT;

    // 1. Connection check: Is integration unavailable or failing?
    const normalizedStatus = (syncStatus || '').toLowerCase();
    if (normalizedStatus === 'error' || normalizedStatus === 'disconnected' || normalizedStatus === 'failed') {
      return {
        isFresh: false,
        state: DATA_FRESHNESS_STATE.INTEGRATION_UNAVAILABLE,
        ageMs: Infinity,
        reason: `Integration "${sourceIntegrationId}" is unavailable or reporting an error status (${syncStatus}).`
      };
    }

    // 2. Incremental snapshot check
    if (isIncremental) {
      return {
        isFresh: false,
        state: DATA_FRESHNESS_STATE.INCOMPLETE,
        ageMs: 0,
        reason: `Source data is from an incomplete incremental delta, not a verified canonical snapshot.`
      };
    }

    // 3. Retrieval timestamp check
    if (!retrievedAt) {
      return {
        isFresh: false,
        state: DATA_FRESHNESS_STATE.STALE,
        ageMs: Infinity,
        reason: `No retrieval timestamp associated with source evidence.`
      };
    }

    const retrievedTime = new Date(retrievedAt).getTime();
    if (isNaN(retrievedTime)) {
      return {
        isFresh: false,
        state: DATA_FRESHNESS_STATE.STALE,
        ageMs: Infinity,
        reason: `Invalid retrieval timestamp: ${retrievedAt}`
      };
    }

    const now = Date.now();
    const ageMs = Math.max(0, now - retrievedTime);

    if (ageMs > threshold) {
      const minutesAgo = Math.round(ageMs / 60000);
      const thresholdMinutes = Math.round(threshold / 60000);
      return {
        isFresh: false,
        state: DATA_FRESHNESS_STATE.STALE,
        ageMs,
        reason: `Source record is stale (${minutesAgo}m old, threshold is ${thresholdMinutes}m). Requires fresh sync.`
      };
    }

    return {
      isFresh: true,
      state: DATA_FRESHNESS_STATE.FRESH,
      ageMs,
      reason: `Data verified fresh (${Math.round(ageMs / 1000)}s old, threshold is ${Math.round(threshold / 60000)}m).`
    };
  }

  /**
   * Validate whether an integration deletion is confirmed vs missing due to sync failure.
   */
  validateConfirmedDeletion(recordFound, syncSuccess, httpStatusCode) {
    if (!recordFound && syncSuccess && (httpStatusCode === 404 || httpStatusCode === 200)) {
      return {
        isConfirmed: true,
        state: DATA_FRESHNESS_STATE.CONFIRMED_DELETION,
        reason: 'Record deletion confirmed by authoritative source query.'
      };
    }
    if (!recordFound && !syncSuccess) {
      return {
        isConfirmed: false,
        state: DATA_FRESHNESS_STATE.FAILED_SYNC,
        reason: 'Record was not found, but source synchronization failed or timed out. Deletion cannot be confirmed.'
      };
    }
    return {
      isConfirmed: false,
      state: DATA_FRESHNESS_STATE.FRESH,
      reason: 'Record remains active in source.'
    };
  }
}

export const freshnessValidator = new FreshnessValidator();

