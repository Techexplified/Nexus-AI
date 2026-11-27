import { jiraAssetsService } from '../../services/jiraAssetsService.js';
import { storageService } from '../../services/storageService.js';
import { isTestTenant } from '../../services/config.js';
import { createIngestionEnvelope } from '../../ingestion/ingestionService.js';
import { ingestionLogger } from '../../ingestion/ingestionLogger.js';

export const jiraAssetsAdapter = {
  sourceSystem: 'JIRA_ASSETS',

  /**
   * Ingest CMDB assets from Jira Assets
   */
  async ingest(tenantId, options = {}) {
    const { runId, connectionId } = options;
    ingestionLogger.info(this.sourceSystem, tenantId, 'Starting Jira Assets ingestion');

    try {
      if (!isTestTenant(tenantId)) {
        const cfg = (await storageService.getConfig(tenantId)) || {};
        if (cfg.jiraAssetsConnected !== true) {
          ingestionLogger.info(this.sourceSystem, tenantId, 'Skipping Jira Assets ingestion: connector not connected');
          return {
            success: true,
            sourceSystem: this.sourceSystem,
            totalRetrieved: 0,
            envelopes: []
          };
        }
      }

      const assetData = await jiraAssetsService.getAssets(tenantId);
      const assets = assetData.assets || [];

      const envelopes = assets.map(asset => {
        const extId = String(asset.key || asset.id || 'unknown-asset');
        const updatedAt = asset.lastUpdated || new Date().toISOString();
        return createIngestionEnvelope({
          tenantId,
          sourceSystem: this.sourceSystem,
          entityCategory: 'ASSET',
          externalId: extId,
          sourceUpdatedAt: updatedAt,
          rawPayload: asset,
          connectionId,
          ingestionRunId: runId,
          ingestionStatus: 'SUCCESS'
        });
      });

      ingestionLogger.info(this.sourceSystem, tenantId, `Ingested ${envelopes.length} assets from Jira Assets`);
      return {
        success: true,
        sourceSystem: this.sourceSystem,
        totalRetrieved: envelopes.length,
        envelopes
      };
    } catch (err) {
      ingestionLogger.error(this.sourceSystem, tenantId, 'Jira Assets ingestion failed', err);
      return {
        success: false,
        sourceSystem: this.sourceSystem,
        totalRetrieved: 0,
        envelopes: [],
        error: err.message
      };
    }
  }
};

