import { jsmService } from '../../services/jsmService.js';
import { storageService } from '../../services/storageService.js';
import { isTestTenant } from '../../services/config.js';
import { createIngestionEnvelope } from '../../ingestion/ingestionService.js';
import { ingestionLogger } from '../../ingestion/ingestionLogger.js';

export const jsmAdapter = {
  sourceSystem: 'JSM',

  /**
   * Ingest Service Requests & Incidents from Jira Service Management
   */
  async ingest(tenantId, options = {}) {
    const { runId, connectionId } = options;
    ingestionLogger.info(this.sourceSystem, tenantId, 'Starting JSM ticket ingestion');

    try {
      if (!isTestTenant(tenantId)) {
        const cfg = (await storageService.getConfig(tenantId)) || {};
        if (cfg.jsmConnected !== true) {
          ingestionLogger.info(this.sourceSystem, tenantId, 'Skipping JSM ingestion: connector not connected');
          return {
            success: true,
            sourceSystem: this.sourceSystem,
            totalRetrieved: 0,
            envelopes: []
          };
        }
      }

      const issueData = await jsmService.getIssues(tenantId);
      const tickets = issueData.tickets || [];

      const envelopes = tickets.map(ticket => {
        const extId = String(ticket.key || ticket.id || 'unknown-ticket');
        const updatedAt = ticket.created || new Date().toISOString();
        return createIngestionEnvelope({
          tenantId,
          sourceSystem: this.sourceSystem,
          entityCategory: 'SERVICE_RECORD',
          externalId: extId,
          sourceUpdatedAt: updatedAt,
          rawPayload: ticket,
          connectionId,
          ingestionRunId: runId,
          ingestionStatus: 'SUCCESS'
        });
      });

      ingestionLogger.info(this.sourceSystem, tenantId, `Ingested ${envelopes.length} tickets from JSM`);
      return {
        success: true,
        sourceSystem: this.sourceSystem,
        totalRetrieved: envelopes.length,
        envelopes
      };
    } catch (err) {
      ingestionLogger.error(this.sourceSystem, tenantId, 'JSM ingestion failed', err);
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

