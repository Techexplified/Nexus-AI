import { employeeMatcher } from './employeeMatcher.js';
import { identityMatcher } from './identityMatcher.js';
import { deviceMatcher } from './deviceMatcher.js';
import { assetMatcher } from './assetMatcher.js';
import { MATCH_STATUSES } from './matchingRules.js';

export const entityResolutionService = {
  /**
   * Run full entity resolution across all normalized entities for a tenant
   */
  async resolveEntities({ employees = [], identities = [], devices = [], assets = [] }, tenantId = 'default-tenant') {
    const matchedEmployees = [];
    const matchedIdentities = [];
    const matchedDevices = [];
    const matchedAssets = [];

    const stats = {
      totalEvaluated: 0,
      matched: 0,
      possibleMatch: 0,
      unmatched: 0,
      manualReview: 0
    };

    const updateStats = (status) => {
      stats.totalEvaluated++;
      if (status === MATCH_STATUSES.MATCHED) stats.matched++;
      else if (status === MATCH_STATUSES.POSSIBLE_MATCH) stats.possibleMatch++;
      else if (status === MATCH_STATUSES.MANUAL_REVIEW) stats.manualReview++;
      else stats.unmatched++;
    };

    // 1. Resolve Identities -> Employees
    for (const ident of identities) {
      let bestMatch = null;
      for (const emp of employees) {
        const res = identityMatcher.matchIdentityToEmployee(ident, emp, tenantId);
        if (res.matchStatus === MATCH_STATUSES.MATCHED) {
          bestMatch = res;
          break;
        } else if (res.matchStatus === MATCH_STATUSES.POSSIBLE_MATCH && !bestMatch) {
          bestMatch = res;
        }
      }

      if (bestMatch) {
        updateStats(bestMatch.matchStatus);
        matchedIdentities.push({
          tenantId,
          canonicalId: bestMatch.canonicalId,
          identityId: ident.canonicalId,
          sourceReferences: [
            ...(ident.sourceReferences || []),
            { sourceSystem: ident.provider, externalId: ident.externalUserId }
          ],
          matchingMethod: bestMatch.matchingMethod,
          confidenceScore: bestMatch.confidenceScore,
          matchStatus: bestMatch.matchStatus,
          evidence: bestMatch.evidence
        });
      } else {
        updateStats(MATCH_STATUSES.UNMATCHED);
      }
    }

    // 2. Resolve Assets -> Devices
    for (const asset of assets) {
      let bestMatch = null;
      for (const dev of devices) {
        const res = assetMatcher.matchAssetToDevice(asset, dev, tenantId);
        if (res.matchStatus === MATCH_STATUSES.MATCHED) {
          bestMatch = res;
          break;
        }
      }

      if (bestMatch) {
        updateStats(bestMatch.matchStatus);
        matchedAssets.push({
          tenantId,
          canonicalId: asset.canonicalId,
          deviceCanonicalId: bestMatch.deviceCanonicalId,
          sourceReferences: [
            ...(asset.sourceReferences || []),
            { sourceSystem: 'JIRA_ASSETS', externalId: asset.externalAssetId }
          ],
          matchingMethod: bestMatch.matchingMethod,
          confidenceScore: bestMatch.confidenceScore,
          matchStatus: bestMatch.matchStatus,
          evidence: bestMatch.evidence
        });
      } else {
        updateStats(MATCH_STATUSES.UNMATCHED);
      }
    }

    // 3. Correlate Devices
    for (let i = 0; i < devices.length; i++) {
      for (let j = i + 1; j < devices.length; j++) {
        const devA = devices[i];
        const devB = devices[j];
        const res = deviceMatcher.evaluateMatch(devA, devB, tenantId);
        if (res.matchStatus !== MATCH_STATUSES.UNMATCHED) {
          updateStats(res.matchStatus);
          matchedDevices.push(res);
        }
      }
    }

    return {
      tenantId,
      resolvedAt: new Date().toISOString(),
      stats,
      matchedEmployees,
      matchedIdentities,
      matchedDevices,
      matchedAssets
    };
  }
};

