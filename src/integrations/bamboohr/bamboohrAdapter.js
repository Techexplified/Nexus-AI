import { bambooAuth } from '../../services/bambooAuth.js';
import { storageService } from '../../services/storageService.js';
import { isTestTenant } from '../../services/config.js';
import { createIngestionEnvelope } from '../../ingestion/ingestionService.js';
import { ingestionLogger } from '../../ingestion/ingestionLogger.js';

export const bamboohrAdapter = {
  sourceSystem: 'BAMBOOHR',

  /**
   * Ingest employees from BambooHR for a given tenant
   */
  async ingest(tenantId, options = {}) {
    const { runId, connectionId } = options;
    ingestionLogger.info(this.sourceSystem, tenantId, 'Starting BambooHR employee ingestion');

    try {
      if (!isTestTenant(tenantId)) {
        const status = await bambooAuth.getConnectionStatus(tenantId);
        if (status?.status !== 'Connected') {
          ingestionLogger.info(this.sourceSystem, tenantId, 'Skipping BambooHR ingestion: connector not connected');
          return {
            success: true,
            sourceSystem: this.sourceSystem,
            totalRetrieved: 0,
            envelopes: []
          };
        }
      }

      let employees = [];
      try {
        const res = await bambooAuth.getEmployees(tenantId);
        employees = res?.employees || [];
      } catch (e) {
        const persisted = await bambooAuth.loadPersistedEmployeesFromDb(tenantId);
        employees = persisted.employees?.length > 0
          ? persisted.employees
          : ((await storageService.getEmployees(tenantId)) || []);
      }

      const envelopes = (employees || []).map(emp => {
        const extId = String(emp.id || emp.source_record_id || emp.employeeNumber || emp.employee_number || emp.employeeId || 'unknown');
        const updatedAt = emp.last_updated_at || emp.fetched_at || new Date().toISOString();
        return createIngestionEnvelope({
          tenantId,
          sourceSystem: this.sourceSystem,
          entityCategory: 'EMPLOYEE',
          externalId: extId,
          sourceUpdatedAt: updatedAt,
          rawPayload: emp,
          connectionId,
          ingestionRunId: runId,
          ingestionStatus: 'SUCCESS'
        });
      });

      ingestionLogger.info(this.sourceSystem, tenantId, `Ingested ${envelopes.length} employees from BambooHR`);
      return {
        success: true,
        sourceSystem: this.sourceSystem,
        totalRetrieved: envelopes.length,
        envelopes
      };
    } catch (err) {
      ingestionLogger.error(this.sourceSystem, tenantId, 'BambooHR ingestion failed', err);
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

