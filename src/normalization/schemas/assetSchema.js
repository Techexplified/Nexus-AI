import { createCanonicalAsset } from './canonicalSchemas.js';

export const assetSchema = {
  entityType: 'ASSET',
  create: createCanonicalAsset,
  validate(asset) {
    const errors = [];
    if (!asset.tenantId) errors.push('Missing tenantId');
    if (!asset.canonicalId) errors.push('Missing canonicalId');
    if (!asset.externalAssetId && !asset.assetName) {
      errors.push('Asset must have externalAssetId or assetName');
    }
    return {
      isValid: errors.length === 0,
      errors
    };
  }
};

