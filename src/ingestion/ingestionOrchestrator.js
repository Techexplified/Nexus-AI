import { bamboohrAdapter } from '../integrations/bamboohr/bamboohrAdapter.js';
import { miradoreAdapter } from '../integrations/miradore/miradoreAdapter.js';
import { googleAdapter } from '../integrations/googleCloudIdentity/googleAdapter.js';
import { jiraAssetsAdapter } from '../integrations/jiraAssets/jiraAssetsAdapter.js';
import { jsmAdapter } from '../integrations/jsm/jsmAdapter.js';
import { ingestionService } from './ingestionService.js';
import { ingestionLogger } from './ingestionLogger.js';

export const ADAPTERS = {
  BAMBOOHR: bamboohrAdapter,
  MIRADORE: miradoreAdapter,
  GOOGLE_CLOUD_IDENTITY: googleAdapter,
  JIRA_ASSETS: jiraAssetsAdapter,
  JSM: jsmAdapter
};

export const ingestionOrchestrator = {
  getAdapter(sourceSystem) {
    const key = String(sourceSystem || '').toUpperCase();
    return ADAPTERS[key] || null;
  },

  /**
   * Ingest a single provider
   */
  async ingestProvider(tenantId, sourceSystem, options = {}) {
    const adapter = this.getAdapter(sourceSystem);
    if (!adapter) {
      throw new Error(`Unsupported source system adapter: ${sourceSystem}`);
    }

    const runId = await ingestionService.startIngestionRun(tenantId, sourceSystem);
    const logger = ingestionLogger.createRunLog(sourceSystem, tenantId, runId);

    try {
      const result = await adapter.ingest(tenantId, { ...options, runId });
      const envelopes = result.envelopes || [];

      // Store in raw storage layer
      const storageResults = await ingestionService.storeRawRecords(envelopes);
      const duplicates = storageResults.filter(r => r.isDuplicate).length;
      const newStored = storageResults.length - duplicates;

      await ingestionService.completeIngestionRun(tenantId, runId, {
        status: result.success ? 'COMPLETED' : 'FAILED',
        totalRetrieved: envelopes.length,
        totalNormalized: 0,
        totalFailed: result.success ? 0 : 1,
        errorMessage: result.error || null
      });

      logger.logSummary(result.success ? 'COMPLETED' : 'FAILED', envelopes.length, newStored, 0, result.error);

      return {
        success: result.success,
        runId,
        sourceSystem,
        totalRetrieved: envelopes.length,
        newStored,
        duplicates,
        envelopes,
        error: result.error || null
      };
    } catch (err) {
      await ingestionService.completeIngestionRun(tenantId, runId, {
        status: 'FAILED',
        totalRetrieved: 0,
        totalNormalized: 0,
        totalFailed: 1,
        errorMessage: err.message
      });
      logger.logSummary('FAILED', 0, 0, 1, err.message);
      throw err;
    }
  },

  /**
   * Ingest from connected systems concurrently (optionally scoped to options.sources)
   */
  async ingestAll(tenantId, options = {}) {
    const systems = Array.isArray(options.sources)
      ? options.sources.filter(s => ADAPTERS[s])
      : Object.keys(ADAPTERS);
    const results = {};
    let totalRetrieved = 0;
    let totalStored = 0;

    const settled = await Promise.allSettled(
      systems.map((sys) => this.ingestProvider(tenantId, sys, options).then((res) => ({ sys, res })))
    );

    settled.forEach((outcome, idx) => {
      const sys = systems[idx];
      if (outcome.status === 'fulfilled') {
        const res = outcome.value.res;
        results[sys] = res;
        totalRetrieved += res.totalRetrieved || 0;
        totalStored += res.newStored || 0;
      } else {
        results[sys] = {
          success: false,
          sourceSystem: sys,
          totalRetrieved: 0,
          error: outcome.reason?.message || String(outcome.reason)
        };
      }
    });

    return {
      success: true,
      tenantId,
      timestamp: new Date().toISOString(),
      totalRetrieved,
      totalStored,
      results
    };
  }
};

