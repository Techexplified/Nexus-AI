import { MATCH_METHODS, MATCH_STATUSES } from './matchingRules.js';
import { confidenceCalculator } from './confidenceCalculator.js';

export const assetMatcher = {
  /**
   * Matches a Jira Asset to a Device
   */
  matchAssetToDevice(asset, device, tenantId) {
    // Check if asset is a hardware device category
    const assetSerial = (asset.cleanSerialNumber || asset.serialNumber || '').trim().toUpperCase();
    const devSerial = (device.deviceIdentity?.cleanSerialNumber || device.deviceIdentity?.serialNumber || device.serialNumber || '').trim().toUpperCase();

    // 1. Serial Number Match
    if (assetSerial && devSerial && assetSerial === devSerial && assetSerial !== 'NONE' && assetSerial !== 'UNKNOWN') {
      const calc = confidenceCalculator.calculateScore('EXACT_SERIAL');
      return {
        tenantId,
        assetCanonicalId: asset.canonicalId,
        deviceCanonicalId: device.canonicalId,
        matchingMethod: MATCH_METHODS.SERIAL_NUMBER,
        confidenceScore: calc.score,
        matchStatus: MATCH_STATUSES.MATCHED,
        evidence: `Exact match between Jira Asset and MDM Device on serial "${assetSerial}"`
      };
    }

    // 2. Explicit device link in asset
    if (asset.linkedDeviceId && (asset.linkedDeviceId === device.canonicalId || asset.linkedDeviceId === device.deviceIdentity?.externalDeviceId)) {
      const calc = confidenceCalculator.calculateScore('DEVICE_LINK');
      return {
        tenantId,
        assetCanonicalId: asset.canonicalId,
        deviceCanonicalId: device.canonicalId,
        matchingMethod: MATCH_METHODS.DEVICE_LINK,
        confidenceScore: calc.score,
        matchStatus: MATCH_STATUSES.MATCHED,
        evidence: `Direct CMDB reference link to device "${asset.linkedDeviceId}"`
      };
    }

    return {
      tenantId,
      assetCanonicalId: asset.canonicalId,
      deviceCanonicalId: device.canonicalId,
      matchingMethod: 'NONE',
      confidenceScore: 0.0,
      matchStatus: MATCH_STATUSES.UNMATCHED,
      evidence: 'No asset-device correlation found'
    };
  }
};

