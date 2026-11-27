import { miradoreService } from '../../services/miradoreService.js';
import { isTestTenant } from '../../services/config.js';
import { createIngestionEnvelope } from '../../ingestion/ingestionService.js';
import { ingestionLogger } from '../../ingestion/ingestionLogger.js';

export const miradoreAdapter = {
  sourceSystem: 'MIRADORE',

  /**
   * Ingest managed devices from Miradore MDM
   */
  async ingest(tenantId, options = {}) {
    const { runId, connectionId } = options;
    ingestionLogger.info(this.sourceSystem, tenantId, 'Starting Miradore device ingestion');

    try {
      if (!isTestTenant(tenantId)) {
        const status = await miradoreService.getConnectionStatus(tenantId);
        if (status?.status !== 'Connected') {
          ingestionLogger.info(this.sourceSystem, tenantId, 'Skipping Miradore ingestion: connector not configured/connected');
          return {
            success: true,
            sourceSystem: this.sourceSystem,
            totalRetrieved: 0,
            envelopes: []
          };
        }
      }

      if (options.forceLiveSync) {
        try {
          await miradoreService.syncDevices(tenantId);
        } catch (syncErr) {
          ingestionLogger.info(this.sourceSystem, tenantId, `Miradore live sync fallback: ${syncErr.message}`);
        }
      }
      let devices = await miradoreService.getDevices(tenantId);
      if (isTestTenant(tenantId) && (!Array.isArray(devices) || devices.length === 0)) {
        // Trigger sync in test environments if not yet populated
        await miradoreService.syncDevices(tenantId, 'explified');
        devices = await miradoreService.getDevices(tenantId);
      }

      const envelopes = (devices || []).map(dev => {
        const extId = String(dev.id || dev.source_record_id || dev.serial_number || dev.SerialNumber || dev.DeviceName || 'unknown');
        const updatedAt = dev.last_updated_at || dev.last_report_date || dev.fetched_at || new Date().toISOString();
        return createIngestionEnvelope({
          tenantId,
          sourceSystem: this.sourceSystem,
          entityCategory: 'DEVICE',
          externalId: extId,
          sourceUpdatedAt: updatedAt,
          rawPayload: dev,
          connectionId,
          ingestionRunId: runId,
          ingestionStatus: 'SUCCESS'
        });
      });

      ingestionLogger.info(this.sourceSystem, tenantId, `Ingested ${envelopes.length} devices from Miradore`);
      return {
        success: true,
        sourceSystem: this.sourceSystem,
        totalRetrieved: envelopes.length,
        envelopes
      };
    } catch (err) {
      ingestionLogger.error(this.sourceSystem, tenantId, 'Miradore ingestion failed', err);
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

