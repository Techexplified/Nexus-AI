import { googleDirectoryService } from './googleDirectoryService.js';
import { storageService } from '../storageService.js';
import { sourceDataService } from '../sourceDataService.js';
import { normalizationService } from '../normalizationService.js';
import { matchingService } from '../matchingService.js';

export const googleSyncService = {
  /**
   * Synchronize Google Workspace / Cloud Identity directory into Nexus AI
   * Ingests users, groups, and organizational units, then automatically triggers normalization and matching.
   */
  async syncDirectory(cloudId, options = {}) {
    const startTime = Date.now();
    let syncJobId = null;
    let usersResult = { users: [], totalFetched: 0 };
    let groupsResult = { groups: [], totalFetched: 0 };
    let orgUnitsResult = { organizationUnits: [], totalFetched: 0 };

    let usersStored = 0;
    let groupsStored = 0;
    let orgUnitsStored = 0;

    try {
      // 1. Start Sync Job
      syncJobId = await sourceDataService.startSyncJob(cloudId, 'google_identity', 'google_cloud_identity', {
        triggeredBy: options.triggeredBy || 'manual_sync',
        startedAt: new Date().toISOString()
      });

      console.log(`[Google Cloud Identity] Starting directory sync for tenant "${cloudId}" (Job: "${syncJobId}")...`);

      // 2. Fetch Directory Entities concurrently
      const [usersResp, groupsResp, orgUnitsResp] = await Promise.allSettled([
        googleDirectoryService.getUsers(cloudId, { fetchAll: true }),
        googleDirectoryService.getGroups(cloudId, { fetchAll: true, enrichMembers: true }),
        googleDirectoryService.getOrgUnits(cloudId)
      ]);

      if (usersResp.status === 'fulfilled' && usersResp.value) {
        usersResult = usersResp.value;
      }
      if (groupsResp.status === 'fulfilled' && groupsResp.value) {
        groupsResult = groupsResp.value;
      }
      if (orgUnitsResp.status === 'fulfilled' && orgUnitsResp.value) {
        orgUnitsResult = orgUnitsResp.value;
      }

      // 3. Ingest Users
      if (usersResult.users && usersResult.users.length > 0) {
        const uIngest = await sourceDataService.ingestGoogleUsers(cloudId, syncJobId, usersResult);
        usersStored = uIngest.stored;
      }

      // 4. Ingest Groups
      if (groupsResult.groups && groupsResult.groups.length > 0) {
        const gIngest = await sourceDataService.ingestGoogleGroups(cloudId, syncJobId, groupsResult);
        groupsStored = gIngest.stored;
      }

      // 5. Ingest Organizational Units
      if (orgUnitsResult.organizationUnits && orgUnitsResult.organizationUnits.length > 0) {
        const ouIngest = await sourceDataService.ingestGoogleOrgUnits(cloudId, syncJobId, orgUnitsResult);
        orgUnitsStored = ouIngest.stored;
      }

      const totalFetched = usersResult.totalFetched + groupsResult.totalFetched + orgUnitsResult.totalFetched;
      const totalStored = usersStored + groupsStored + orgUnitsStored;
      const durationMs = Date.now() - startTime;

      // 6. Complete Sync Job
      await sourceDataService.completeSyncJob(syncJobId, {
        status: 'success',
        recordsFetched: totalFetched,
        recordsStored: totalStored,
        usersFetched: usersResult.totalFetched,
        groupsFetched: groupsResult.totalFetched,
        orgUnitsFetched: orgUnitsResult.totalFetched,
        durationMs
      });

      // 7. Automatically Trigger Data Normalization
      let normResult = null;
      try {
        normResult = await normalizationService.normalizeIdentityAccounts(cloudId);
      } catch (normErr) {
        console.warn('[Google Cloud Identity] Post-sync account normalization notice:', normErr.message);
      }

      // 8. Automatically Trigger Employee & Device Matching
      let matchResult = null;
      try {
        matchResult = await matchingService.runMatchingEngine(cloudId);
      } catch (matchErr) {
        console.warn('[Google Cloud Identity] Post-sync matching engine notice:', matchErr.message);
      }

      // 9. Update Tenant Configuration with real counts & sync timestamp
      await storageService.saveGoogleConfig(cloudId, {
        status: 'Connected',
        userCount: usersResult.totalFetched,
        groupCount: groupsResult.totalFetched,
        orgUnitCount: orgUnitsResult.totalFetched,
        lastSync: 'Just now',
        lastSyncAt: new Date().toISOString()
      });

      console.log(`[Google Cloud Identity] Sync completed in ${durationMs}ms: ${usersResult.totalFetched} users, ${groupsResult.totalFetched} groups, ${orgUnitsResult.totalFetched} org units.`);

      return {
        success: true,
        syncJobId,
        durationMs,
        syncedUsers: usersStored,
        syncedGroups: groupsStored,
        syncedOrgUnits: orgUnitsStored,
        users: {
          fetched: usersResult.totalFetched,
          stored: usersStored
        },
        groups: {
          fetched: groupsResult.totalFetched,
          stored: groupsStored
        },
        orgUnits: {
          fetched: orgUnitsResult.totalFetched,
          stored: orgUnitsStored
        },
        totalFetched,
        totalStored,
        normalizedAccounts: normResult?.stored || usersStored,
        matchingSummary: matchResult?.summary || null,
        isLive: usersResult.isLive
      };
    } catch (err) {
      console.error(`[Google Cloud Identity] Sync error for tenant "${cloudId}":`, err.message);
      if (syncJobId) {
        await sourceDataService.completeSyncJob(syncJobId, {
          status: 'failed',
          errorMessage: err.message
        });
      }
      throw err;
    }
  }
};
