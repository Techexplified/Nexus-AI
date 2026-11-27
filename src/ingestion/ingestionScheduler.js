import { ingestionOrchestrator } from './ingestionOrchestrator.js';

const lastSyncMap = new Map();
const COOLDOWN_MS = 10000; // 10s cooldown to prevent redundant overlapping API hammering

export const ingestionScheduler = {
  canTriggerSync(tenantId, sourceSystem = 'ALL') {
    const key = `${tenantId}:${sourceSystem}`;
    const last = lastSyncMap.get(key) || 0;
    return Date.now() - last > COOLDOWN_MS;
  },

  recordSyncTrigger(tenantId, sourceSystem = 'ALL') {
    const key = `${tenantId}:${sourceSystem}`;
    lastSyncMap.set(key, Date.now());
  },

  async triggerSync(tenantId, sourceSystem = 'ALL', options = {}) {
    if (!this.canTriggerSync(tenantId, sourceSystem) && !options.force) {
      return {
        skipped: true,
        reason: 'Sync is cooling down. Please wait a few seconds before triggering another run.'
      };
    }

    this.recordSyncTrigger(tenantId, sourceSystem);

    if (sourceSystem === 'ALL') {
      return ingestionOrchestrator.ingestAll(tenantId, options);
    } else {
      return ingestionOrchestrator.ingestProvider(tenantId, sourceSystem, options);
    }
  }
};

