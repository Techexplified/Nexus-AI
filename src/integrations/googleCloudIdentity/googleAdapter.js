import { googleDirectoryService } from '../../services/googleIdentity/googleDirectoryService.js';
import { googleAuthService } from '../../services/googleIdentity/googleAuthService.js';
import { isTestTenant } from '../../services/config.js';
import { createIngestionEnvelope } from '../../ingestion/ingestionService.js';
import { ingestionLogger } from '../../ingestion/ingestionLogger.js';

export const googleAdapter = {
  sourceSystem: 'GOOGLE_CLOUD_IDENTITY',

  /**
   * Ingest users, groups, and organizational units from Google Cloud Identity
   */
  async ingest(tenantId, options = {}) {
    const { runId, connectionId } = options;
    ingestionLogger.info(this.sourceSystem, tenantId, 'Starting Google Cloud Identity ingestion');

    try {
      if (!isTestTenant(tenantId)) {
        const status = await googleAuthService.getConnectionStatus(tenantId);
        if (status?.status !== 'Connected') {
          ingestionLogger.info(this.sourceSystem, tenantId, 'Skipping Google Cloud Identity ingestion: connector not connected');
          return {
            success: true,
            sourceSystem: this.sourceSystem,
            totalRetrieved: 0,
            envelopes: []
          };
        }
      }

      const envelopes = [];

      // 1. Ingest Users (Digital Identities)
      const userRes = await googleDirectoryService.getUsers(tenantId);
      const users = userRes.users || [];
      for (const u of users) {
        const extId = String(u.id || u.primaryEmail || 'unknown-user');
        envelopes.push(
          createIngestionEnvelope({
            tenantId,
            sourceSystem: this.sourceSystem,
            entityCategory: 'DIGITAL_IDENTITY',
            externalId: extId,
            sourceUpdatedAt: u.lastLoginTime || u.creationTime || new Date().toISOString(),
            rawPayload: u,
            connectionId,
            ingestionRunId: runId,
            ingestionStatus: 'SUCCESS'
          })
        );
      }

      // 2. Ingest Groups
      const groupRes = await googleDirectoryService.getGroups(tenantId);
      const groups = groupRes.groups || [];
      for (const g of groups) {
        const extId = String(g.id || g.email || g.name || 'unknown-group');
        envelopes.push(
          createIngestionEnvelope({
            tenantId,
            sourceSystem: this.sourceSystem,
            entityCategory: 'GROUP',
            externalId: extId,
            sourceUpdatedAt: new Date().toISOString(),
            rawPayload: g,
            connectionId,
            ingestionRunId: runId,
            ingestionStatus: 'SUCCESS'
          })
        );
      }

      // 3. Ingest Organizational Units
      const ouRes = await googleDirectoryService.getOrgUnits(tenantId);
      const orgUnits = ouRes.orgUnits || ouRes.organizationUnits || [];
      for (const ou of orgUnits) {
        const extId = String(ou.orgUnitId || ou.orgUnitPath || ou.name || 'unknown-ou');
        envelopes.push(
          createIngestionEnvelope({
            tenantId,
            sourceSystem: this.sourceSystem,
            entityCategory: 'ORGANIZATIONAL_UNIT',
            externalId: extId,
            sourceUpdatedAt: new Date().toISOString(),
            rawPayload: ou,
            connectionId,
            ingestionRunId: runId,
            ingestionStatus: 'SUCCESS'
          })
        );
      }

      ingestionLogger.info(this.sourceSystem, tenantId, `Ingested ${envelopes.length} records (${users.length} users, ${groups.length} groups, ${orgUnits.length} OUs)`);
      return {
        success: true,
        sourceSystem: this.sourceSystem,
        totalRetrieved: envelopes.length,
        breakdown: {
          users: users.length,
          groups: groups.length,
          orgUnits: orgUnits.length
        },
        envelopes
      };
    } catch (err) {
      ingestionLogger.error(this.sourceSystem, tenantId, 'Google Cloud Identity ingestion failed', err);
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

