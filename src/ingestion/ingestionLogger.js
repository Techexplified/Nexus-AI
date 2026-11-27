/**
 * Ingestion Logger
 * Standardized audit logging for ingestion runs with timing, metrics, and error traces.
 */

export const ingestionLogger = {
  info(sourceSystem, tenantId, message, metadata = {}) {
    const ts = new Date().toISOString();
    console.log(`[INGESTION INFO] [${ts}] [${sourceSystem}] [Tenant: ${tenantId}] ${message}`, Object.keys(metadata).length ? JSON.stringify(metadata) : '');
  },

  warn(sourceSystem, tenantId, message, metadata = {}) {
    const ts = new Date().toISOString();
    console.warn(`[INGESTION WARN] [${ts}] [${sourceSystem}] [Tenant: ${tenantId}] ${message}`, Object.keys(metadata).length ? JSON.stringify(metadata) : '');
  },

  error(sourceSystem, tenantId, message, error = null, metadata = {}) {
    const ts = new Date().toISOString();
    const errDetails = error ? (error.stack || error.message || String(error)) : '';
    console.error(`[INGESTION ERROR] [${ts}] [${sourceSystem}] [Tenant: ${tenantId}] ${message} ${errDetails}`, Object.keys(metadata).length ? JSON.stringify(metadata) : '');
  },

  createRunLog(sourceSystem, tenantId, runId) {
    const startTime = Date.now();
    return {
      runId,
      sourceSystem,
      tenantId,
      startTime,
      logSummary(status, totalRetrieved, totalNormalized, totalFailed, error = null) {
        const durationMs = Date.now() - startTime;
        console.log(`[INGESTION RUN SUMMARY] [${sourceSystem}] Run ${runId} finished in ${durationMs}ms: status=${status}, retrieved=${totalRetrieved}, normalized=${totalNormalized}, failed=${totalFailed}${error ? `, error=${error}` : ''}`);
        return {
          runId,
          sourceSystem,
          tenantId,
          durationMs,
          status,
          totalRetrieved,
          totalNormalized,
          totalFailed,
          error: error ? String(error) : null
        };
      }
    };
  }
};

