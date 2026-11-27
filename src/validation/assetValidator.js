export const assetValidator = {
  validate(asset) {
    const issues = [];
    let status = 'VALID';

    if (!asset.tenantId) {
      issues.push({ field: 'tenantId', severity: 'CRITICAL', message: 'Missing tenantId' });
      status = 'INVALID';
    }
    if (!asset.canonicalId) {
      issues.push({ field: 'canonicalId', severity: 'CRITICAL', message: 'Missing canonicalId' });
      status = 'INVALID';
    }
    if (!asset.externalAssetId && !asset.assetName) {
      issues.push({ field: 'assetIdentity', severity: 'CRITICAL', message: 'Asset missing external asset ID and name' });
      status = 'INVALID';
    }

    if (!asset.serialNumber && asset.assetCategory === 'Laptops') {
      issues.push({ field: 'serialNumber', severity: 'WARNING', message: 'Hardware laptop asset missing serial number' });
      if (status === 'VALID') status = 'INCOMPLETE';
    }

    return {
      status,
      isValid: status === 'VALID' || status === 'INCOMPLETE',
      issues
    };
  }
};

