import { createCanonicalAsset } from '../schemas/canonicalSchemas.js';
import { normalizeSerialNumber, normalizeEmail } from '../../services/normalizationService.js';

export const jiraAssetsMapper = {
  sourceSystem: 'JIRA_ASSETS',

  /**
   * Maps a Jira Assets (Insight) CMDB object to a Canonical Asset entity
   */
  mapToCanonical(rawPayload = {}, tenantId = 'default-tenant') {
    const raw = rawPayload.rawPayload || rawPayload.raw_data || rawPayload;
    const extId = String(raw.key || raw.id || raw.objectKey || 'unknown-asset');

    const rawSerial = raw.serial || raw.serialNumber || raw.SerialNumber || null;
    const cleanSerial = normalizeSerialNumber(rawSerial);

    const assetName = raw.name || raw.label || `Asset ${extId}`;
    const objectType = raw.objectType?.name || raw.objectType || 'Hardware';

    let assetCategory = 'Hardware';
    const lowerType = String(objectType).toLowerCase();
    if (lowerType.includes('laptop') || lowerType.includes('macbook') || lowerType.includes('computer')) {
      assetCategory = 'Laptops';
    } else if (lowerType.includes('mobile') || lowerType.includes('phone') || lowerType.includes('ipad')) {
      assetCategory = 'Mobile Devices';
    } else if (lowerType.includes('server') || lowerType.includes('cloud')) {
      assetCategory = 'Infrastructure';
    } else if (lowerType.includes('software') || lowerType.includes('license')) {
      assetCategory = 'Software License';
    }

    const custodianEmail = normalizeEmail(raw.custodianEmail || raw.custodian_email || raw.email || '');
    const custodian = raw.custodian || null;

    const assetStatus = raw.status || 'Active';
    let lifecycleStatus = 'DEPLOYED';
    if (String(assetStatus).toLowerCase().includes('stock') || String(assetStatus).toLowerCase().includes('pool')) {
      lifecycleStatus = 'IN_STOCK';
    } else if (String(assetStatus).toLowerCase().includes('retir') || String(assetStatus).toLowerCase().includes('dispos')) {
      lifecycleStatus = 'RETIRED';
    }

    const canonicalId = `asset-jira-${tenantId}-${cleanSerial || extId}`;

    const canonical = createCanonicalAsset({
      canonicalId,
      tenantId,
      externalAssetId: extId,
      objectType,
      assetName,
      assetCategory,
      serialNumber: rawSerial,
      cleanSerialNumber: cleanSerial,
      assetStatus,
      lifecycleStatus,
      assignedEmployeeId: custodianEmail || custodian,
      linkedDeviceId: cleanSerial ? `dev-miradore-${tenantId}-${cleanSerial}` : null,
      location: raw.location || null,
      sourceReferences: [
        {
          sourceSystem: this.sourceSystem,
          externalId: extId,
          sourceTable: 'jira_assets',
          retrievedAt: new Date().toISOString(),
          attributeSnapshot: {
            assetName,
            objectType,
            serialNumber: cleanSerial,
            assetStatus,
            custodian: custodianEmail || custodian
          }
        }
      ]
    });

    return canonical;
  }
};

