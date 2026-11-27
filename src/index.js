import Resolver from '@forge/resolver';
import api, { webTrigger, route, asUser, asApp } from '@forge/api';
import { db } from './services/db.js';
import { isTestTenant } from './services/config.js';
import { personalDataReportingService } from './governance/personalDataReportingService.js';
import { bambooAuth } from './services/bambooAuth.js';
import { miradoreService } from './services/miradoreService.js';
import { storageService } from './services/storageService.js';
import { connectorSyncStateService } from './services/connectorSyncStateService.js';
import { emailNotificationService } from './services/emailNotificationService.js';
import { jiraAssetsService } from './services/jiraAssetsService.js';
import { jsmService } from './services/jsmService.js';
import { sourceDataService } from './services/sourceDataService.js';
import { normalizationService } from './services/normalizationService.js';
import { matchingService } from './services/matchingService.js';
import { reconciliationService } from './services/reconciliationService.js';
import { googleIdentityService } from './services/googleIdentity/index.js';
import { dataFoundationOrchestrator } from './orchestration/dataFoundationOrchestrator.js';
import { relationshipService } from './relationships/relationshipService.js';
import { provenanceService } from './provenance/provenanceService.js';
import { dataQualityService } from './validation/dataQualityService.js';
import {
  reconciliationOrchestrator,
  authorityService,
  conflictLifecycleService,
  reconciliationRunService,
  ruleRegistry
} from './reconciliation/index.js';
import {
  intelligenceService,
  riskRepository,
  analysisRepository,
  aiAnalysisService,
  analysisJobQueue
} from './intelligence/index.js';
import {
  remediationPlanService,
  jsmIssueService,
  remediationVerificationService,
  guidedRemediationHelper,
  REMEDIATION_STATUS,
  TASK_STATUS
} from './remediation/index.js';
import {
  verificationEngine,
  verificationRepository,
  freshnessValidator,
  conditionGenerator,
  conditionEvaluator,
  VERIFICATION_STATUS,
  CONDITION_STATUS,
  TRIGGER_TYPES
} from './verification/index.js';
import { verifyConflictAgainstDatabase } from './verification/databaseVerificationEvaluator.js';
import {
  auditService,
  rbacService,
  governanceService,
  systemHealthService,
  AUDIT_EVENT_CATEGORIES,
  AUDIT_ACTIONS,
  USER_ROLES,
  PERMISSIONS
} from './governance/index.js';

const ResolverClass = Resolver?.default || Resolver;
const resolver = new ResolverClass();

function scopeCloudIdByEnv(baseCloudId, environmentType) {
  const clean = String(baseCloudId || 'default-org').trim() || 'default-org';
  const env = String(environmentType || '').trim().toLowerCase();
  if (env === 'production') return `${clean}__prod`;
  if (env === 'staging') return `${clean}__staging`;
  return clean;
}

// Helper to extract Cloud ID (Tenant ID) safely with environment isolation
// Enforces cryptographic Forge context extraction without permitting caller spoofing
function getCloudId(req) {
  let baseCloudId = 'default-org';
  if (req?.context?.cloudId) {
    baseCloudId = String(req.context.cloudId).trim();
  } else if (req?.context?.installContext) {
    // Try extracting cloudId from installContext ARI (ari:cloud:jira::site/<cloudId>)
    const match = String(req.context.installContext).match(/site\/([a-zA-Z0-9_-]+)/);
    if (match?.[1]) {
      baseCloudId = match[1];
    } else if (req?.context?.siteUrl) {
      baseCloudId = String(req.context.siteUrl).trim();
    }
  } else if (req?.context?.siteUrl) {
    baseCloudId = String(req.context.siteUrl).trim();
  }
  return scopeCloudIdByEnv(baseCloudId, req?.context?.environmentType);
}

// ==========================================
// BAMBOOHR RESOLVERS
// ==========================================

// Track last logged BambooHR getStatus per tenant to prevent log flooding while polling Authorization Pending
const lastLoggedBambooStatus = new Map();

// Resolver: Get BambooHR Connection Status
resolver.define('bamboohr:getStatus', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const status = await bambooAuth.getConnectionStatus(cloudId);
    const logSignature = `${status.status}|${status.records}|${status.subdomain || 'none'}`;
    if (status.status !== 'Authorization Pending' || lastLoggedBambooStatus.get(cloudId) !== logSignature) {
      lastLoggedBambooStatus.set(cloudId, logSignature);
      console.log(`[BambooHR] getStatus: ${status.status} (${status.records} employees, subdomain: "${status.subdomain || 'none'}")`);
    }
    return { success: true, data: status };
  } catch (err) {
    console.error('Error in bamboohr:getStatus:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Generate OAuth Authorization URL
resolver.define('bamboohr:getAuthUrl', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { subdomain, clientId, clientSecret, scopes } = req.payload || {};
    console.log(`[BambooHR] Generating OAuth authorization URL for subdomain "${subdomain}"...`);
    const result = await bambooAuth.generateAuthUrl(cloudId, subdomain, { clientId, clientSecret, scopes });
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in bamboohr:getAuthUrl:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get BambooHR Webtrigger Callback URL
resolver.define('bamboohr:getWebtriggerUrl', async () => {
  try {
    if (webTrigger && typeof webTrigger.getUrl === 'function') {
      const url = await webTrigger.getUrl('bamboo-oauth-callback');
      return { success: true, url };
    }
    return { success: false, error: 'Webtrigger URL generation not available in current environment' };
  } catch (err) {
    console.warn('Error in bamboohr:getWebtriggerUrl:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Exchange Authorization Code for Tokens
resolver.define('bamboohr:exchangeCode', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { code, state, subdomain } = req.payload || {};
    console.log(`[BambooHR] Exchanging authorization code for tokens (subdomain: "${subdomain}")...`);
    const result = await bambooAuth.exchangeAuthorizationCode(cloudId, { code, state, subdomain });
    console.log(`[BambooHR] Token exchange succeeded: ${result.success ? 'SUCCESS' : 'FAILED'}`);
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in bamboohr:exchangeCode:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Fetch Live BambooHR Employee Directory
resolver.define('bamboohr:getEmployees', async (req) => {
  try {
    const cloudId = getCloudId(req);
    console.log(`[BambooHR] getEmployees invoked for tenant "${cloudId}"...`);
    const result = await bambooAuth.getEmployees(cloudId);
    console.log(`[BambooHR] Returned ${result?.employees?.length || 0} employees.`);
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in bamboohr:getEmployees:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Save Subdomain, Scopes, and Tenant Settings
resolver.define('bamboohr:saveConfig', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { subdomain, apiKey, scopes } = req.payload || {};
    console.log(`[BambooHR] saveConfig for tenant "${cloudId}" (subdomain: "${subdomain}").`);
    const update = {};
    if (subdomain !== undefined) {
      update.subdomain = subdomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\.bamboohr\.com.*$/, '').replace(/[^a-z0-9_-]/g, '');
    }
    if (apiKey !== undefined) {
      update.apiKey = apiKey.trim();
    }
    if (scopes !== undefined) {
      update.scopes = scopes.trim();
    }
    const result = await storageService.saveConfig(cloudId, update);
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in bamboohr:saveConfig:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Disconnect BambooHR Integration
resolver.define('bamboohr:disconnect', async (req) => {
  try {
    const cloudId = getCloudId(req);
    console.log(`[BambooHR] Disconnect requested for tenant "${cloudId}".`);
    const result = await bambooAuth.disconnect(cloudId);
    console.log(`[BambooHR] Disconnected successfully for tenant "${cloudId}".`);
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in bamboohr:disconnect:', err.message);
    return { success: false, error: err.message };
  }
});

// ==========================================
// MIRADORE MDM RESOLVERS
// ==========================================

// Resolver: Get Miradore Connection Status
resolver.define('miradore:getStatus', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const status = await miradoreService.getConnectionStatus(cloudId);
    console.log(`[Miradore MDM] getStatus for tenant "${cloudId}": ${status.status} (${status.records} records, last sync: ${status.lastSync})`);
    return { success: true, data: status };
  } catch (err) {
    console.error('Error in miradore:getStatus:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Save Miradore Configuration
resolver.define('miradore:saveConfig', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { siteName, apiKey, baseUrl } = req.payload || {};
    console.log(`[Miradore MDM] saveConfig for tenant "${cloudId}" (site: "${siteName}", baseUrl: "${baseUrl || 'default'}").`);
    const config = await storageService.saveMiradoreConfig(cloudId, {
      siteName: miradoreService.sanitizeSite(siteName),
      apiKey: apiKey ? apiKey.trim() : undefined,
      baseUrl: baseUrl ? baseUrl.trim() : undefined
    });
    return { success: true, data: config };
  } catch (err) {
    console.error('Error in miradore:saveConfig:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Test Miradore Connection
resolver.define('miradore:testConnection', async (req) => {
  try {
    const cloudId = getCloudId(req);
    let { siteName, apiKey, baseUrl } = req.payload || {};

    // Fall back to saved config if not provided in payload
    if (!siteName || !apiKey) {
      const saved = await storageService.getMiradoreConfig(cloudId, true);
      siteName = siteName || saved?.siteName;
      apiKey = apiKey || saved?.apiKey;
      baseUrl = baseUrl || saved?.baseUrl;
    }

    console.log(`[Miradore MDM] testConnection invoked for tenant "${cloudId}" (site: "${siteName}")...`);
    const result = await miradoreService.testConnection({ siteName, apiKey, baseUrl });
    console.log(`[Miradore MDM] testConnection result: ${result.success ? 'SUCCESS' : 'FAILED'} - ${result.message || result.error}`);
    if (result.success) {
      await storageService.saveMiradoreConfig(cloudId, {
        siteName: result.siteName,
        status: 'Connected',
        hasApiKey: true
      });
    }
    return result;
  } catch (err) {
    console.error('Error in miradore:testConnection:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Sync Devices from Miradore (always fetches live from Miradore API and saves to DB)
resolver.define('miradore:syncDevices', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { siteName, apiKey, baseUrl } = req.payload || {};
    console.log(`[Miradore MDM] syncDevices invoked for tenant "${cloudId}" (site: "${siteName || 'saved'}")...`);
    const result = await miradoreService.syncDevices(cloudId, {
      siteName: siteName ? miradoreService.sanitizeSite(siteName) : undefined,
      apiKey: apiKey && apiKey.trim().length > 0 ? apiKey.trim() : undefined,
      baseUrl: baseUrl ? baseUrl.trim() : undefined,
      triggeredBy: 'manual_ui_sync'
    });
    console.log(`[Miradore MDM] syncDevices completed: fetched ${result.devicesFetched}, stored ${result.devicesStored} in database.`);
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in miradore:syncDevices:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Miradore Devices (reads persisted DB records, or syncs live when forceLive/refresh or DB empty)
resolver.define('miradore:getDevices', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { search = '', limit = 50, forceLive = false } = req.payload || {};
    console.log(`[Miradore MDM] getDevices invoked (cloudId: "${cloudId}", forceLive: ${forceLive}, search: "${search}", limit: ${limit}).`);
    await sourceDataService.ensureSchema();

    // If explicitly requesting live refresh, sync directly from Miradore API and persist to DB
    if (forceLive) {
      console.log(`[Miradore MDM] forceLive=true requested, executing live provider sync...`);
      const syncResult = await miradoreService.syncDevices(cloudId, { triggeredBy: 'live_refresh' });
      const liveRows = syncResult.devices || [];
      console.log(`[Miradore MDM] Returning ${liveRows.length} live synced device(s).`);
      return { success: true, data: liveRows.slice(0, limit), total: liveRows.length, source: 'live_api' };
    }

    // Do not return shared DB rows when Miradore is not connected in this Forge environment
    if (!isTestTenant(cloudId)) {
      const miradoreStatus = await miradoreService.getConnectionStatus(cloudId);
      if (miradoreStatus?.status !== 'Connected') {
        return { success: true, data: [], total: 0, source: 'not_connected' };
      }
    }

    // 1. Check PostgreSQL database first so persisted data survives across Forge cold starts
    let devices = [];
    try {
      const dbRes = await db.query(
        `SELECT * FROM source_miradore_devices WHERE organization_id = $1 ORDER BY last_updated_at DESC LIMIT $2`,
        [cloudId, limit]
      );
      if (dbRes?.rows && dbRes.rows.length > 0) {
        for (const row of dbRes.rows) {
          if (row.source_record_id) {
            db.memoryTables.source_miradore_devices.set(`${cloudId}:${row.source_record_id}`, row);
          }
          devices.push(row);
        }
      }
    } catch (e) {}

    // 2. Fallback to in-memory store if DB query returned empty
    if (devices.length === 0 && db?.memoryTables?.source_miradore_devices) {
      for (const dev of db.memoryTables.source_miradore_devices.values()) {
        if (dev.organization_id === cloudId) {
          devices.push(dev);
        }
      }
    }

    // Apply search filter if provided
    if (devices.length > 0) {
      const q = search.trim().toLowerCase();
      const filtered = q
        ? devices.filter(dev =>
            (dev.device_name && dev.device_name.toLowerCase().includes(q)) ||
            (dev.serial_number && dev.serial_number.toLowerCase().includes(q)) ||
            (dev.assigned_user && dev.assigned_user.toLowerCase().includes(q)) ||
            (dev.assigned_user_email && dev.assigned_user_email.toLowerCase().includes(q))
          )
        : devices;
      console.log(`[Miradore MDM] Found ${filtered.length} device(s) in database repository.`);
      return { success: true, data: filtered.slice(0, limit), total: filtered.length, source: 'database' };
    }

    // 3. If nothing is in DB yet, fetch live from Miradore API and save to DB
    console.log(`[Miradore MDM] No devices in database repository. Fetching live from Miradore API...`);
    const syncResult = await miradoreService.syncDevices(cloudId, { triggeredBy: 'auto_sync' });
    const liveDevices = syncResult.devices || [];
    console.log(`[Miradore MDM] Live API sync complete. Returning ${liveDevices.length} device(s).`);
    return { success: true, data: liveDevices.slice(0, limit), total: liveDevices.length, source: 'live_api' };
  } catch (err) {
    console.error('Error in miradore:getDevices:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Disconnect Miradore
resolver.define('miradore:disconnect', async (req) => {
  try {
    const cloudId = getCloudId(req);
    console.log(`[Miradore MDM] Disconnect requested for tenant "${cloudId}".`);
    const result = await miradoreService.disconnect(cloudId);
    console.log(`[Miradore MDM] Disconnected successfully for tenant "${cloudId}".`);
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in miradore:disconnect:', err.message);
    return { success: false, error: err.message };
  }
});

// ==========================================
// GOOGLE CLOUD IDENTITY RESOLVERS (MULTI-TENANT)
// ==========================================

// Resolver: Get Google Cloud Identity Connection Status
resolver.define('googleIdentity:getStatus', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const status = await googleIdentityService.getConnectionStatus(cloudId);
    const isConnected = status.status === 'Connected';
    const dbSync = isConnected
      ? await connectorSyncStateService.getSyncState(cloudId, 'google_identity')
      : null;
    const lastSyncAt = isConnected ? (dbSync?.lastSyncedAt || status.lastSyncAt || null) : null;
    const enriched = {
      ...status,
      lastSyncAt,
      lastSync: lastSyncAt ? connectorSyncStateService.formatSyncTimestamp(lastSyncAt) : 'Never'
    };
    if (enriched.status !== 'Authorization Pending') {
      console.log(`[Google Cloud Identity] getStatus for tenant "${cloudId}": ${enriched.status} (${enriched.userCount} users, lastSync: "${enriched.lastSync}")`);
    }
    return { success: true, data: enriched };
  } catch (err) {
    console.error('Error in googleIdentity:getStatus:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Generate OAuth 2.0 Authorization URL with PKCE & CSRF State
resolver.define('googleIdentity:getAuthUrl', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { clientId, clientSecret, redirectUri, scopes } = req.payload || {};
    console.log(`[Google Cloud Identity] Generating OAuth authorization URL for tenant "${cloudId}"...`);
    const result = await googleIdentityService.generateAuthUrl(cloudId, { clientId, clientSecret, redirectUri, scopes });
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in googleIdentity:getAuthUrl:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Google Cloud Identity Webtrigger Callback URL
resolver.define('googleIdentity:getWebtriggerUrl', async () => {
  try {
    if (webTrigger && typeof webTrigger.getUrl === 'function') {
      const url = await webTrigger.getUrl('google-oauth-callback');
      return { success: true, url };
    }
    return { success: false, error: 'Webtrigger URL generation not available in current environment' };
  } catch (err) {
    console.warn('Error in googleIdentity:getWebtriggerUrl:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Exchange Authorization Code for Access & Refresh Tokens
resolver.define('googleIdentity:exchangeCode', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { code, state, codeVerifier } = req.payload || {};
    console.log(`[Google Cloud Identity] Exchanging authorization code for tenant "${cloudId}" (verifier passed: ${Boolean(codeVerifier)})...`);
    const result = await googleIdentityService.exchangeAuthorizationCode(cloudId, { code, state, codeVerifier });
    console.log(`[Google Cloud Identity] Token exchange result: ${result.success ? 'SUCCESS' : 'FAILED'} (Admin: ${result.adminEmail})`);

    // Trigger initial directory synchronization automatically
    try {
      console.log(`[Google Cloud Identity] Initiating automatic initial directory sync...`);
      await googleIdentityService.syncDirectory(cloudId, { triggeredBy: 'initial_oauth_sync' });
    } catch (syncErr) {
      console.warn('[Google Cloud Identity] Initial directory sync notice:', syncErr.message);
    }

    return { success: true, data: result };
  } catch (err) {
    console.error('Error in googleIdentity:exchangeCode:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Test Google Connection & Directory API Access
resolver.define('googleIdentity:testConnection', async (req) => {
  try {
    const cloudId = getCloudId(req);
    console.log(`[Google Cloud Identity] Testing connection for tenant "${cloudId}"...`);
    const result = await googleIdentityService.testConnection(cloudId);
    return result;
  } catch (err) {
    console.error('Error in googleIdentity:testConnection:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Sync Directory (Users, Groups, Org Units) from Google Cloud Identity
resolver.define('googleIdentity:syncDirectory', async (req) => {
  try {
    const cloudId = getCloudId(req);
    console.log(`[Google Cloud Identity] Directory sync invoked for tenant "${cloudId}"...`);
    const result = await googleIdentityService.syncDirectory(cloudId, { triggeredBy: 'manual_ui_sync' });
    const syncedAtIso = new Date().toISOString();
    await connectorSyncStateService.recordSync(cloudId, 'google_identity', {
      recordCount: result?.users?.stored ?? result?.userCount ?? 0,
      status: 'Connected',
      syncedAt: syncedAtIso
    });
    return {
      success: true,
      data: {
        ...result,
        lastSyncAt: syncedAtIso,
        lastSync: connectorSyncStateService.formatSyncTimestamp(syncedAtIso)
      }
    };
  } catch (err) {
    console.error('Error in googleIdentity:syncDirectory:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Google Users (persisted in DB/memory or live fetch)
resolver.define('googleIdentity:getUsers', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { search = '', limit = 100, forceLive = false } = req.payload || {};
    console.log(`[Google Cloud Identity] getUsers for tenant "${cloudId}" (search: "${search}", forceLive: ${forceLive})...`);

    if (forceLive) {
      const syncResult = await googleIdentityService.syncDirectory(cloudId, { triggeredBy: 'user_inspect_live' });
      const users = await googleIdentityService.getUsers(cloudId);
      return { success: true, data: users.users || [], total: users.totalFetched, source: 'live_api' };
    }

    // Do not return shared DB rows when Google Cloud Identity is not connected in this Forge environment
    if (!isTestTenant(cloudId)) {
      const googleStatus = await googleIdentityService.getConnectionStatus(cloudId);
      if (googleStatus?.status !== 'Connected') {
        return { success: true, data: [], total: 0, source: 'not_connected' };
      }
    }

    // 1. Check PostgreSQL first
    let users = [];
    try {
      const dbRes = await db.query(
        `SELECT * FROM source_google_users WHERE organization_id = $1 ORDER BY last_updated_at DESC LIMIT $2`,
        [cloudId, limit]
      );
      if (dbRes?.rows && dbRes.rows.length > 0) {
        for (const row of dbRes.rows) {
          users.push(row.raw_data || row);
          db.memoryTables.source_google_users.set(`${cloudId}:${row.source_record_id}`, row);
        }
      }
    } catch (e) {}

    // 2. Check Memory store
    if (users.length === 0) {
      for (const rec of db.memoryTables.source_google_users.values()) {
        if (rec.organization_id === cloudId) {
          users.push(rec.raw_data || rec);
        }
      }
    }

    // 3. If empty, query directory service (live or default trial directory)
    if (users.length === 0) {
      const dirRes = await googleIdentityService.getUsers(cloudId);
      users = dirRes.users || [];
    }

    const filtered = search
      ? users.filter(u => {
          const q = search.toLowerCase();
          const name = (u.name?.fullName || u.full_name || '').toLowerCase();
          const email = (u.primaryEmail || u.primary_email || '').toLowerCase();
          const dept = (u.organizations?.[0]?.department || u.department || '').toLowerCase();
          return name.includes(q) || email.includes(q) || dept.includes(q);
        })
      : users;

    return {
      success: true,
      data: filtered.slice(0, limit),
      total: filtered.length,
      source: 'database'
    };
  } catch (err) {
    console.error('Error in googleIdentity:getUsers:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Google Groups
resolver.define('googleIdentity:getGroups', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const groupsRes = await googleIdentityService.getGroups(cloudId);
    return { success: true, data: groupsRes.groups || [], total: groupsRes.totalFetched };
  } catch (err) {
    console.error('Error in googleIdentity:getGroups:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Google Organizational Units
resolver.define('googleIdentity:getOrgUnits', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const ouRes = await googleIdentityService.getOrgUnits(cloudId);
    return { success: true, data: ouRes.organizationUnits || [], total: ouRes.totalFetched };
  } catch (err) {
    console.error('Error in googleIdentity:getOrgUnits:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Save Google Cloud Identity Configuration
resolver.define('googleIdentity:saveConfig', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const payload = req.payload || {};
    const updated = await storageService.saveGoogleConfig(cloudId, payload);
    return { success: true, data: updated };
  } catch (err) {
    console.error('Error in googleIdentity:saveConfig:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Disconnect Google Cloud Identity
resolver.define('googleIdentity:disconnect', async (req) => {
  try {
    const cloudId = getCloudId(req);
    console.log(`[Google Cloud Identity] Disconnect requested for tenant "${cloudId}".`);
    const result = await googleIdentityService.disconnect(cloudId);
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in googleIdentity:disconnect:', err.message);
    return { success: false, error: err.message };
  }
});

// ==========================================
// JIRA ASSETS (CMDB) RESOLVERS
// ==========================================

// Resolver: Explicitly Connect Jira Assets via Live REST API Check
resolver.define('jiraAssets:connect', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const result = await jiraAssetsService.connect(cloudId);
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in jiraAssets:connect:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Disconnect Jira Assets Integration
resolver.define('jiraAssets:disconnect', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const result = await jiraAssetsService.disconnect(cloudId);
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in jiraAssets:disconnect:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Fetch Live Jira Assets & Hardware Records
resolver.define('jiraAssets:getAssets', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const result = await jiraAssetsService.getAssets(cloudId);
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in jiraAssets:getAssets:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Jira Assets Status (strictly requires explicit user connection)
resolver.define('jiraAssets:getStatus', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const [config, dbSync] = await Promise.all([
      storageService.getConfig(cloudId),
      connectorSyncStateService.getSyncState(cloudId, 'jiraAssets')
    ]);
    const cfg = config || {};
    const isConnected = cfg.jiraAssetsConnected === true;
    const lastSyncAt = isConnected ? (dbSync?.lastSyncedAt || cfg.jiraAssetsLastSyncAt || null) : null;
    const count = isConnected
      ? ((dbSync?.recordCount !== undefined && dbSync?.recordCount !== null)
          ? dbSync.recordCount
          : (cfg.jiraAssetsCount !== undefined && cfg.jiraAssetsCount !== null ? cfg.jiraAssetsCount : 0))
      : 0;
    return {
      success: true,
      data: {
        id: 'jiraAssets',
        name: 'Jira Assets',
        category: 'Asset records',
        letter: 'J',
        color: '#008DA6',
        status: isConnected ? 'Connected' : 'Not Connected',
        records: `${count}`,
        lastSync: isConnected && lastSyncAt ? connectorSyncStateService.formatSyncTimestamp(lastSyncAt) : 'Never',
        lastSyncAt,
        freq: 'Hourly'
      }
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// ==========================================
// JIRA SERVICE MANAGEMENT (JSM) RESOLVERS
// ==========================================

// Resolver: Explicitly Connect JSM via Live REST API Check
resolver.define('jsm:connect', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const result = await jsmService.connect(cloudId);
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in jsm:connect:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Disconnect JSM Integration
resolver.define('jsm:disconnect', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const result = await jsmService.disconnect(cloudId);
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in jsm:disconnect:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Fetch Live JSM Tickets & Service Requests
resolver.define('jsm:getIssues', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const result = await jsmService.getIssues(cloudId);
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in jsm:getIssues:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get JSM Status (strictly requires explicit user connection)
resolver.define('jsm:getStatus', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const [config, dbSync] = await Promise.all([
      storageService.getConfig(cloudId),
      connectorSyncStateService.getSyncState(cloudId, 'jsm')
    ]);
    const cfg = config || {};
    const isConnected = cfg.jsmConnected === true;
    const lastSyncAt = isConnected ? (dbSync?.lastSyncedAt || cfg.jsmLastSyncAt || null) : null;
    const count = isConnected
      ? ((dbSync?.recordCount !== undefined && dbSync?.recordCount !== null)
          ? dbSync.recordCount
          : (cfg.jsmTicketsCount !== undefined && cfg.jsmTicketsCount !== null ? cfg.jsmTicketsCount : 0))
      : 0;
    return {
      success: true,
      data: {
        id: 'jsm',
        name: 'Jira Service Management',
        category: 'Issues & workflows',
        letter: 'J',
        color: '#0C66E4',
        status: isConnected ? 'Connected' : 'Not Connected',
        records: `${count}`,
        lastSync: isConnected && lastSyncAt ? connectorSyncStateService.formatSyncTimestamp(lastSyncAt) : 'Never',
        lastSyncAt,
        freq: 'Hourly'
      }
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Resolver: Get All Connector DB Sync Timestamps in One Call
resolver.define('sync:getConnectorSyncStates', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const states = await connectorSyncStateService.getAllSyncStates(cloudId);
    const formatted = {};
    for (const [id, st] of Object.entries(states)) {
      formatted[id] = {
        ...st,
        lastSync: st.lastSyncedAt ? connectorSyncStateService.formatSyncTimestamp(st.lastSyncedAt) : 'Never'
      };
    }
    return { success: true, states: formatted };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Helper: Resolve the workspace administrator's email for ANY tenant (cached Jira admin -> live /rest/api/3/myself -> explicit Jira account)
async function resolveTenantAdminContact(cloudId, req = null, explicitEmail = null, explicitName = null) {
  const govSettings = await governanceService.getSettings(cloudId).catch(() => ({}));
  const savedNotif = govSettings?.notifications || {};
  const cachedAdmin = (await storageService.get(`tenant:${cloudId}:admin_profile`).catch(() => null)) || {};

  let adminEmail = (cachedAdmin.email || explicitEmail || savedNotif.adminEmail || '').trim();
  let adminName = cachedAdmin.displayName || explicitName || req?.context?.displayName || 'Administrator';

  if (!adminEmail && req) {
    try {
      const reqFn = (typeof asUser === 'function' ? asUser() : null)?.requestJira ||
                    (typeof asApp === 'function' ? asApp() : null)?.requestJira ||
                    api?.requestJira;
      if (typeof reqFn === 'function') {
        const res = await reqFn(route`/rest/api/3/myself`);
        if (res && res.ok) {
          const u = await res.json();
          if (u?.emailAddress) {
            adminEmail = u.emailAddress.trim();
            adminName = u.displayName || adminName;
            await storageService.set(`tenant:${cloudId}:admin_profile`, {
              accountId: u.accountId || null,
              displayName: adminName,
              email: adminEmail,
              updatedAt: new Date().toISOString()
            }).catch(() => {});
          }
        }
      }
    } catch (e) {}
  }

  if (!adminEmail) {
    adminEmail = 'atlassian@explified.com';
  }

  return { adminEmail, adminName, savedNotif };
}

// Helper: Build and send a Weekly / Daily / Hourly Admin Summary Digest for any tenant
async function sendTenantAdminDigest(cloudId, { adminEmail, adminName, digestLabel = 'Weekly' } = {}) {
  const [conflictsRes, metrics, plansRes, rawStates] = await Promise.all([
    reconciliationOrchestrator.getConflicts(cloudId, { limit: 15, offset: 0 }).catch(() => ({ conflicts: [] })),
    reconciliationOrchestrator.getMetrics(cloudId).catch(() => ({})),
    remediationPlanService.getPlans(cloudId, {}).catch(() => ({})),
    connectorSyncStateService.getAllSyncStates(cloudId).catch(() => ({}))
  ]);

  const connectorStates = {};
  for (const [id, st] of Object.entries(rawStates || {})) {
    connectorStates[id] = {
      ...st,
      lastSync: st.lastSyncedAt ? connectorSyncStateService.formatSyncTimestamp(st.lastSyncedAt) : 'Never'
    };
  }

  return emailNotificationService.sendWeeklyAdminDigest({
    adminEmail,
    adminName,
    digestLabel,
    metrics: metrics || {},
    topConflicts: conflictsRes?.conflicts || [],
    remediationSummary: {
      openCount: plansRes?.metrics?.openCount ?? 0,
      verifiedCount: plansRes?.metrics?.verifiedCount ?? 0
    },
    connectorStates
  });
}

// Resolver: Send Test Notification Email via Resend API to the tenant's admin email
resolver.define('notifications:sendTestEmail', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { adminEmail: inputEmail, adminName: inputName, digestFrequency } = req.payload || {};
    const { adminEmail, adminName, savedNotif } = await resolveTenantAdminContact(cloudId, req, inputEmail, inputName);
    const result = await emailNotificationService.sendTestNotification({
      adminEmail,
      adminName,
      digestFrequency: digestFrequency || savedNotif.emailDigest || 'weekly'
    });
    return result;
  } catch (err) {
    console.error('Error in notifications:sendTestEmail:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Send Weekly Admin Summary Digest Email immediately on demand
resolver.define('notifications:sendWeeklyDigest', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { adminEmail: inputEmail, adminName: inputName } = req.payload || {};
    const { adminEmail, adminName } = await resolveTenantAdminContact(cloudId, req, inputEmail, inputName);
    const result = await sendTenantAdminDigest(cloudId, {
      adminEmail,
      adminName,
      digestLabel: 'Weekly'
    });
    if (result?.success) {
      await storageService.set(`tenant:${cloudId}:last_digest_sent_at`, new Date().toISOString()).catch(() => {});
    }
    return result;
  } catch (err) {
    console.error('Error in notifications:sendWeeklyDigest:', err.message);
    return { success: false, error: err.message };
  }
});

// ==========================================
// AUDIT & GENERAL RESOLVERS
// ==========================================

// Resolver: Get Centralized Audit Trail Events (Phase 6 — always merges live DB audit_events + conflict_history + normalized connector logs)
resolver.define('audit:getEvents', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const payload = req.payload || {};

    // 1. Primary: Load all live persisted events from Centralized Audit Service (Neon Postgres `audit_events` + memory)
    const auditRes = await auditService.getEvents(cloudId, payload);
    const primaryEvents = Array.isArray(auditRes?.events) ? auditRes.events : [];

    // 2. Also load recent `conflict_history` from Neon Postgres + memory (assignments, status updates, resolutions)
    const historyMap = new Map();
    for (const h of db.memoryTables.conflict_history.values()) {
      if ((h.tenant_id === cloudId || h.tenantId === cloudId) && h.id) {
        historyMap.set(h.id, h);
      }
    }
    try {
      const histDb = await db.query(
        `SELECT id, conflict_id, action, previous_status, new_status, actor, notes, created_at
         FROM conflict_history
         WHERE tenant_id = $1
         ORDER BY created_at DESC
         LIMIT 40`,
        [cloudId]
      );
      if (histDb?.rows) {
        for (const r of histDb.rows) {
          if (!historyMap.has(r.id)) {
            historyMap.set(r.id, {
              id: r.id,
              conflictId: r.conflict_id,
              action: r.action,
              previousStatus: r.previous_status,
              newStatus: r.new_status,
              actor: r.actor,
              notes: r.notes,
              createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()
            });
          }
        }
      }
    } catch (e) {}

    // Avoid duplicating conflict_history rows that are already recorded in primary `audit_events` within 3 seconds
    const isDuplicateOfPrimary = (targetId, tsMs) => {
      return primaryEvents.some(pe => {
        const peTarget = pe.targetId || pe.excId;
        const peMs = new Date(pe.timestamp || pe.created_at || 0).getTime();
        return targetId && peTarget === targetId && Math.abs(peMs - tsMs) < 3000;
      });
    };

    const mappedHistory = [];
    for (const h of historyMap.values()) {
      const act = String(h.action || '').toUpperCase();
      // Skip noisy bulk DETECTED rows when user wants live action trail
      if (act === 'DETECTED') continue;
      const createdTime = h.createdAt || h.created_at || new Date().toISOString();
      const tsMs = new Date(createdTime).getTime();
      if (isDuplicateOfPrimary(h.conflictId, tsMs)) continue;

      let type = 'remediation';
      let iconType = 'user';
      let title = 'Exception updated';
      if (act === 'STATUS_CHANGE' || act === 'MANUAL_STATUS_UPDATE') {
        if (h.newStatus === 'RESOLVED') {
          iconType = 'success';
          title = 'Exception resolved';
        } else if (h.newStatus === 'FALSE_POSITIVE') {
          iconType = 'user';
          title = 'Marked false positive';
        } else {
          iconType = 'user';
          title = `Status changed to ${h.newStatus}`;
        }
      } else if (act === 'OWNER_ASSIGNED') {
        iconType = 'user';
        title = 'Exception owner assigned';
      } else if (act === 'JSM_ISSUE_CREATED') {
        iconType = 'sync';
        title = 'JSM issue linked';
      } else if (act === 'VERIFICATION_FAILED') {
        type = 'verification';
        iconType = 'warning';
        title = 'Verification failed';
      } else if (act === 'AUTO_RESOLVED') {
        type = 'verification';
        iconType = 'success';
        title = 'Exception auto-resolved';
      }

      const diffMs = Date.now() - tsMs;
      const timeGroup = diffMs < 24 * 60 * 60 * 1000 ? 'today' : (diffMs < 7 * 24 * 60 * 60 * 1000 ? '7d' : '30d');

      mappedHistory.push({
        id: h.id || `hist-${tsMs}`,
        time: connectorSyncStateService.formatSyncTimestamp(createdTime),
        timestamp: createdTime,
        type,
        timeGroup,
        iconType,
        title,
        actor: h.actor || 'Administrator',
        actorRole: 'ADMIN',
        desc: h.notes || `${h.conflictId || 'Exception'} updated.`,
        excId: h.conflictId || null,
        targetId: h.conflictId || null,
        action: act,
        hasLink: Boolean(h.conflictId),
        isVerified: true
      });
    }

    // 3. Also normalize recent connector storage events (capped to 10 so legacy sync spam never hides live user actions)
    const rawStorageEvents = ((await storageService.getAuditEvents(cloudId)) || []).slice(0, 10);
    const mappedStorage = rawStorageEvents.map((se, idx) => {
      const ts = se.timestamp || se.createdAt || new Date().toISOString();
      const diffMs = Date.now() - new Date(ts).getTime();
      const timeGroup = diffMs < 24 * 60 * 60 * 1000 ? 'today' : (diffMs < 7 * 24 * 60 * 60 * 1000 ? '7d' : '30d');
      const rawAct = String(se.action || 'INTEGRATION_EVENT').toUpperCase();
      const friendlyTitle = se.title || (
        rawAct === 'SYNCHRONIZED_DEVICES' ? 'Miradore MDM devices synced' :
        rawAct === 'DISCONNECTED_INTEGRATION' ? `${se.target || 'Integration'} disconnected` :
        rawAct === 'CONNECTED_INTEGRATION' ? `${se.target || 'Integration'} connected` :
        rawAct.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
      );
      return {
        id: se.id || `stor-${idx}-${ts}`,
        time: connectorSyncStateService.formatSyncTimestamp(ts),
        timestamp: ts,
        type: 'integration',
        timeGroup,
        iconType: rawAct.includes('FAIL') || rawAct.includes('DISCONNECT') ? 'warning' : 'sync',
        title: friendlyTitle,
        actor: se.actor || 'Nexus AI',
        actorRole: 'SYSTEM',
        desc: se.desc || se.summary || `${se.target || 'Integration'} event recorded.`,
        targetId: se.target || null,
        action: rawAct,
        metadata: se.details || {},
        hasLink: false,
        isVerified: false
      };
    });

    const all = [...primaryEvents, ...mappedHistory, ...mappedStorage];
    all.sort((a, b) => new Date(b.timestamp || b.created_at || 0) - new Date(a.timestamp || a.created_at || 0));

    return { success: true, events: all.slice(0, 100), data: all.slice(0, 100) };
  } catch (err) {
    console.error('Error in audit:getEvents:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Export Immutable Audit Trail (Phase 6)
resolver.define('audit:export', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const format = req.payload?.format || 'csv';
    return await auditService.exportAuditTrail(cloudId, format);
  } catch (err) {
    console.error('Error in audit:export:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Tenant Governance Settings (Phase 6)
resolver.define('governance:getSettings', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const settings = await governanceService.getSettings(cloudId);
    return { success: true, settings };
  } catch (err) {
    console.error('Error in governance:getSettings:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Update Tenant Governance Settings (Phase 6)
resolver.define('governance:updateSettings', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const user = await rbacService.getCurrentUser(req, cloudId);
    rbacService.enforcePermission(user, PERMISSIONS.MANAGE_GOVERNANCE);
    const actor = req.context?.displayName || req.payload?.actor || user.displayName || 'Administrator';
    const settingsPayload = req.payload?.settings ? req.payload.settings : (req.payload || {});
    const res = await governanceService.updateSettings(cloudId, settingsPayload, actor);
    return res;
  } catch (err) {
    console.error('Error in governance:updateSettings:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get System Health & Background Job Monitoring (Phase 6)
resolver.define('governance:getHealth', async (req) => {
  try {
    const cloudId = getCloudId(req);
    return await systemHealthService.getSystemHealth(cloudId);
  } catch (err) {
    console.error('Error in governance:getHealth:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Execute Data Retention Pruning (Phase 6)
resolver.define('governance:executeRetention', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const user = await rbacService.getCurrentUser(req, cloudId);
    rbacService.enforcePermission(user, PERMISSIONS.MANAGE_GOVERNANCE);
    return await governanceService.executeDataRetention(cloudId);
  } catch (err) {
    console.error('Error in governance:executeRetention:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Current User RBAC Role & Permissions (Phase 6)
resolver.define('rbac:getCurrentUser', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const user = await rbacService.getCurrentUser(req, cloudId);
    return { success: true, user };
  } catch (err) {
    console.error('Error in rbac:getCurrentUser:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Assign User RBAC Role (Phase 6)
resolver.define('rbac:assignRole', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const user = await rbacService.getCurrentUser(req, cloudId);
    rbacService.enforcePermission(user, PERMISSIONS.MANAGE_GOVERNANCE);
    const { accountId, role } = req.payload || {};
    const res = await rbacService.assignRole(cloudId, accountId, role);
    return { success: true, ...res };
  } catch (err) {
    console.error('Error in rbac:assignRole:', err.message);
    return { success: false, error: err.message };
  }
});

// Legacy test resolver
resolver.define('getText', (req) => {
  return 'Hello from Nexus AI backend!';
});

// ==========================================
// SOURCE DATA MANAGEMENT RESOLVERS
// ==========================================

// Resolver: Get Data Sources Summary
resolver.define('sourceData:getSummary', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const summary = await sourceDataService.getDataSourcesSummary(cloudId);
    return summary;
  } catch (err) {
    console.error('Error in sourceData:getSummary:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Paginated & Filtered Source Records
resolver.define('sourceData:getRecords', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const options = req.payload || {};
    const result = await sourceDataService.getSourceRecords(cloudId, options);
    return result;
  } catch (err) {
    console.error('Error in sourceData:getRecords:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Single Source Record Detail & Raw JSON
resolver.define('sourceData:getRecordDetail', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { provider, sourceRecordId } = req.payload || {};
    if (!sourceRecordId) {
      return { success: false, error: 'sourceRecordId is required' };
    }
    const result = await sourceDataService.getSourceRecordDetail(cloudId, provider || 'bamboohr', sourceRecordId);
    return result;
  } catch (err) {
    console.error('Error in sourceData:getRecordDetail:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Synchronization History & Jobs
resolver.define('sourceData:getSyncJobs', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { provider, limit } = req.payload || {};
    const jobs = await sourceDataService.getSyncJobs(cloudId, { provider, limit });
    return { success: true, jobs };
  } catch (err) {
    console.error('Error in sourceData:getSyncJobs:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Trigger Live Synchronization for an Integration
resolver.define('sourceData:triggerSync', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { provider } = req.payload || {};

    if (provider === 'bamboohr') {
      const res = await bambooAuth.getEmployees(cloudId);
      return { success: true, message: `BambooHR sync completed: ${res.count} employees fetched and stored in Postgres.`, count: res.count };
    }

    if (provider === 'google_identity' || provider === 'google' || provider === 'googleCloudIdentity') {
      const res = await googleIdentityService.syncDirectory(cloudId, { triggeredBy: 'data_sources_sync' });
      return { success: true, message: `Google Cloud Identity sync completed: ${res.users.stored} users and ${res.groups.stored} groups stored in database.`, count: res.users.stored };
    }

    if (provider === 'miradore') {
      const res = await miradoreService.syncDevices(cloudId, { triggeredBy: 'data_sources_sync' });
      return { success: true, message: `Miradore MDM sync completed: ${res.devicesStored} device(s) fetched live and stored in database.`, count: res.devicesStored };
    }

    if (provider === 'jiraAssets') {
      const res = await jiraAssetsService.getAssets(cloudId);
      return { success: true, message: `Jira Assets sync completed: ${res.count} hardware assets stored.`, count: res.count };
    }

    if (provider === 'jsm') {
      const res = await jsmService.getIssues(cloudId);
      return { success: true, message: `Jira Service Management sync completed: ${res.count} service requests stored.`, count: res.count };
    }

    return { 
      success: false, 
      error: `Integration "${provider}" does not have active API credentials configured. Please configure in Settings.` 
    };
  } catch (err) {
    console.error('Error in sourceData:triggerSync:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Ingest Raw Source Data Batch (e.g. for Intune/Entra/Kandji/Jamf integrations)
resolver.define('sourceData:ingestBatch', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { provider, data } = req.payload || {};
    const syncJobId = await sourceDataService.startSyncJob(cloudId, provider, provider, { manualIngest: true });

    let result = { fetched: 0, stored: 0 };
    if (provider === 'bamboohr') {
      result = await sourceDataService.ingestBambooEmployees(cloudId, syncJobId, data);
    } else if (provider === 'entra' || provider === 'microsoft_entra') {
      result = await sourceDataService.ingestEntraUsers(cloudId, syncJobId, data);
    } else if (provider === 'intune' || provider === 'microsoft_intune') {
      result = await sourceDataService.ingestIntuneDevices(cloudId, syncJobId, data);
    } else if (provider === 'kandji') {
      result = await sourceDataService.ingestKandjiDevices(cloudId, syncJobId, data);
    } else if (provider === 'jamf' || provider === 'jamf_pro') {
      result = await sourceDataService.ingestJamfDevices(cloudId, syncJobId, data);
    }

    await sourceDataService.completeSyncJob(syncJobId, {
      status: 'success',
      recordsFetched: result.fetched,
      recordsStored: result.stored
    });

    // Automatically trigger normalization on ingested batch
    try {
      await normalizationService.runFullNormalization(cloudId);
    } catch (normErr) {
      console.warn('Batch normalization notice:', normErr.message);
    }

    return { success: true, syncJobId, ...result };
  } catch (err) {
    console.error('Error in sourceData:ingestBatch:', err.message);
    return { success: false, error: err.message };
  }
});

// ==========================================
// DATA NORMALIZATION RESOLVERS
// ==========================================

// Resolver: Execute Full Normalization Pipeline
resolver.define('normalization:run', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const result = await normalizationService.runFullNormalization(cloudId);
    return result;
  } catch (err) {
    console.error('Error in normalization:run:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Normalization Engine Summary
resolver.define('normalization:getSummary', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const summary = await normalizationService.getNormalizationSummary(cloudId);
    return summary;
  } catch (err) {
    console.error('Error in normalization:getSummary:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Normalized Employees
resolver.define('normalization:getEmployees', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const options = req.payload || {};
    const result = await normalizationService.getNormalizedEmployees(cloudId, options);
    return result;
  } catch (err) {
    console.error('Error in normalization:getEmployees:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Normalized Identity Accounts
resolver.define('normalization:getAccounts', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const options = req.payload || {};
    const result = await normalizationService.getNormalizedAccounts(cloudId, options);
    return result;
  } catch (err) {
    console.error('Error in normalization:getAccounts:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Normalized Managed Devices
resolver.define('normalization:getDevices', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const options = req.payload || {};
    const result = await normalizationService.getNormalizedDevices(cloudId, options);
    return result;
  } catch (err) {
    console.error('Error in normalization:getDevices:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Normalized Departments
resolver.define('normalization:getDepartments', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const result = await normalizationService.getNormalizedDepartments(cloudId);
    return result;
  } catch (err) {
    console.error('Error in normalization:getDepartments:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Entity Source Traceability
resolver.define('normalization:getTraceability', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { entityType, entityId } = req.payload || {};
    if (!entityId) {
      return { success: false, error: 'entityId is required' };
    }
    const result = await normalizationService.getEntityTraceability(cloudId, entityType, entityId);
    return result;
  } catch (err) {
    console.error('Error in normalization:getTraceability:', err.message);
    return { success: false, error: err.message };
  }
});

// ==========================================
// EMPLOYEE & DEVICE MATCHING RESOLVERS
// ==========================================

// Resolver: Run Matching Engine
resolver.define('matching:run', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const result = await matchingService.runMatchingEngine(cloudId);
    return result;
  } catch (err) {
    console.error('Error in matching:run:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Matching Summary
resolver.define('matching:getSummary', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const summary = await matchingService.getMatchingSummary(cloudId);
    return summary;
  } catch (err) {
    console.error('Error in matching:getSummary:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Employee <-> Account Matches
resolver.define('matching:getEmployeeMatches', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const options = req.payload || {};
    const result = await matchingService.getEmployeeMatches(cloudId, options);
    return result;
  } catch (err) {
    console.error('Error in matching:getEmployeeMatches:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Cross-MDM Device Correlations
resolver.define('matching:getDeviceCorrelations', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const options = req.payload || {};
    const result = await matchingService.getDeviceCorrelations(cloudId, options);
    return result;
  } catch (err) {
    console.error('Error in matching:getDeviceCorrelations:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Device Assignments
resolver.define('matching:getDeviceAssignments', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const options = req.payload || {};
    const result = await matchingService.getDeviceAssignments(cloudId, options);
    return result;
  } catch (err) {
    console.error('Error in matching:getDeviceAssignments:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Conflicts & Anomalies
resolver.define('matching:getConflicts', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const result = await matchingService.getMatchingConflicts(cloudId);
    return result;
  } catch (err) {
    console.error('Error in matching:getConflicts:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Manual Review Action (Approve / Reject)
resolver.define('matching:reviewMatch', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const payload = req.payload || {};
    const result = await matchingService.reviewMatch(cloudId, payload);
    return result;
  } catch (err) {
    console.error('Error in matching:reviewMatch:', err.message);
    return { success: false, error: err.message };
  }
});

// ==========================================
// RECONCILIATION & CONFLICT DETECTION RESOLVERS
// ==========================================

// Helper: Frequency-controlled integrated app sync -> Neon DB ONLY (zero reconciliation/AI overhead)
async function syncIntegratedAppsToDatabase(tenantId, { force = false } = {}) {
  const schedule = (await storageService.get(`tenant:${tenantId}:sync_schedule`)) || {
    interval: '1h',
    autoReconcileOnSync: true,
    lastIntegratedSyncAt: null
  };

  if (!force) {
    if (schedule.interval === 'manual') {
      return {
        success: true,
        skipped: true,
        reason: 'Sync schedule is set to Manual only — skipping external API calls.',
        schedule
      };
    }

    const intervalMs = parseScheduleIntervalMs(schedule.interval);
    const lastSyncMs = schedule.lastIntegratedSyncAt ? new Date(schedule.lastIntegratedSyncAt).getTime() : 0;
    if (lastSyncMs > 0 && (Date.now() - lastSyncMs) < (intervalMs - 60000)) {
      return {
        success: true,
        skipped: true,
        reason: `Already synced within configured frequency (${schedule.interval}).`,
        lastSyncedAt: schedule.lastIntegratedSyncAt,
        schedule
      };
    }
  }

  // Determine which integrations are actually connected so we NEVER auto-connect disabled integrations
  const [bambooSt, googleSt, miradoreSt, tenantCfg] = await Promise.all([
    bambooAuth.getConnectionStatus(tenantId).catch(() => ({})),
    googleIdentityService.getConnectionStatus(tenantId).catch(() => ({})),
    miradoreService.getConnectionStatus(tenantId).catch(() => ({})),
    storageService.getConfig(tenantId).catch(() => ({}))
  ]);
  const connectedMap = {
    bamboohr: bambooSt?.status === 'Connected',
    google_identity: googleSt?.status === 'Connected',
    miradore: miradoreSt?.status === 'Connected',
    jiraAssets: tenantCfg?.jiraAssetsConnected === true,
    jsm: tenantCfg?.jsmConnected === true
  };
  const activeAdapterKeys = [];
  if (connectedMap.bamboohr) activeAdapterKeys.push('BAMBOOHR');
  if (connectedMap.google_identity) activeAdapterKeys.push('GOOGLE_CLOUD_IDENTITY');
  if (connectedMap.miradore) activeAdapterKeys.push('MIRADORE');
  if (connectedMap.jiraAssets) activeAdapterKeys.push('JIRA_ASSETS');
  if (connectedMap.jsm) activeAdapterKeys.push('JSM');

  // Purge any leftover stale records for disconnected integrations so fake/disconnected data cannot leak into reconciliation
  if (!isTestTenant(tenantId)) {
    const purgePromises = [];
    if (!connectedMap.miradore) {
      for (const [k, v] of db.memoryTables.source_miradore_devices.entries()) {
        if (k.startsWith(`${tenantId}:`) || v?.organization_id === tenantId) db.memoryTables.source_miradore_devices.delete(k);
      }
      for (const [k, v] of db.memoryTables.normalized_devices.entries()) {
        if ((k.startsWith(`${tenantId}:`) || v?.organization_id === tenantId) && String(v?.source_system || v?.sourceSystem || '').toUpperCase().includes('MIRADORE')) {
          db.memoryTables.normalized_devices.delete(k);
        }
      }
      purgePromises.push(
        db.query(`DELETE FROM source_miradore_devices WHERE organization_id = $1`, [tenantId]).catch(() => {}),
        db.query(`DELETE FROM normalized_devices WHERE organization_id = $1 AND source_system ILIKE '%miradore%'`, [tenantId]).catch(() => {})
      );
    }
    if (!connectedMap.bamboohr) {
      for (const [k, v] of db.memoryTables.source_bamboo_employees.entries()) {
        if (k.startsWith(`${tenantId}:`) || v?.organization_id === tenantId) db.memoryTables.source_bamboo_employees.delete(k);
      }
      for (const [k, v] of db.memoryTables.normalized_employees.entries()) {
        if (k.startsWith(`${tenantId}:`) || v?.organization_id === tenantId) db.memoryTables.normalized_employees.delete(k);
      }
      purgePromises.push(
        db.query(`DELETE FROM source_bamboo_employees WHERE organization_id = $1`, [tenantId]).catch(() => {}),
        db.query(`DELETE FROM normalized_employees WHERE organization_id = $1`, [tenantId]).catch(() => {})
      );
    }
    if (!connectedMap.google_identity) {
      for (const [k, v] of db.memoryTables.source_google_users.entries()) {
        if (k.startsWith(`${tenantId}:`) || v?.organization_id === tenantId) db.memoryTables.source_google_users.delete(k);
      }
      for (const [k, v] of db.memoryTables.canonical_digital_identities.entries()) {
        if (k.startsWith(`${tenantId}:`) || v?.organization_id === tenantId) db.memoryTables.canonical_digital_identities.delete(k);
      }
      purgePromises.push(
        db.query(`DELETE FROM source_google_users WHERE organization_id = $1`, [tenantId]).catch(() => {}),
        db.query(`DELETE FROM canonical_digital_identities WHERE organization_id = $1`, [tenantId]).catch(() => {})
      );
    }
    if (purgePromises.length > 0) {
      await Promise.allSettled(purgePromises);
    }

    // Also strip any cached snapshot conflicts referencing disconnected sources
    try {
      const snapKey = `tenant:${tenantId}:reconciliation_snapshot`;
      const snap = await storageService.get(snapKey);
      if (snap && Array.isArray(snap.conflicts) && snap.conflicts.length > 0) {
        const disconnectedSystems = new Set();
        if (!connectedMap.miradore) disconnectedSystems.add('MIRADORE');
        if (!connectedMap.bamboohr) disconnectedSystems.add('BAMBOOHR');
        if (!connectedMap.google_identity) disconnectedSystems.add('GOOGLE_CLOUD_IDENTITY');
        if (!connectedMap.jiraAssets) disconnectedSystems.add('JIRA_ASSETS');
        if (!connectedMap.jsm) disconnectedSystems.add('JSM');

        const filteredConflicts = snap.conflicts.filter((c) => {
          const srcs = (c.affectedSources || c.affected_sources || []).map(s => String(s).toUpperCase());
          return !srcs.some(s => disconnectedSystems.has(s));
        });
        if (filteredConflicts.length !== snap.conflicts.length) {
          for (const [k, v] of db.memoryTables.reconciliation_conflicts.entries()) {
            const cTenant = v?.tenant_id || v?.tenantId;
            if (k.startsWith(`${tenantId}:`) || cTenant === tenantId) {
              const srcs = (v?.affectedSources || v?.affected_sources || []).map(s => String(s).toUpperCase());
              if (srcs.some(s => disconnectedSystems.has(s))) {
                db.memoryTables.reconciliation_conflicts.delete(k);
              }
            }
          }
          await storageService.set(snapKey, { ...snap, conflicts: filteredConflicts }).catch(() => {});
        }
      }
    } catch (e) {}
  }

  console.log(`[Integrated App Sync] Syncing connected apps (${activeAdapterKeys.join(', ') || 'none'}) -> Database ONLY for tenant "${tenantId}" (force=${force})...`);
  const syncRes = activeAdapterKeys.length > 0
    ? await dataFoundationOrchestrator.runFullCycle(tenantId, { forceLiveSync: true, sources: activeAdapterKeys })
    : { counts: { employees: 0, identities: 0, devices: 0, assets: 0, serviceRecords: 0 }, errors: [] };
  const syncedAtIso = new Date().toISOString();

  // Persist per-connector sync timestamps in Neon DB ONLY for connected integrations
  const sourceToConnectorId = {
    BAMBOOHR: 'bamboohr',
    GOOGLE_CLOUD_IDENTITY: 'google_identity',
    MIRADORE: 'miradore',
    JIRA_ASSETS: 'jiraAssets',
    JSM: 'jsm'
  };
  const ingestionCounts = {
    bamboohr: syncRes?.counts?.employees ?? 0,
    google_identity: syncRes?.counts?.identities ?? 0,
    miradore: syncRes?.counts?.devices ?? 0,
    jiraAssets: syncRes?.counts?.assets ?? 0,
    jsm: syncRes?.counts?.serviceRecords ?? 0
  };

  await Promise.all(
    Object.values(sourceToConnectorId)
      .filter((connId) => connectedMap[connId])
      .map((connId) =>
        connectorSyncStateService.recordSync(tenantId, connId, {
          recordCount: ingestionCounts[connId] || 0,
          status: 'Connected',
          syncedAt: syncedAtIso
        }).catch(() => {})
      )
  );

  // Alert administrators if any connector failed and alertIntegrationDegraded is active
  if (syncRes && Array.isArray(syncRes.errors) && syncRes.errors.length > 0) {
    try {
      const { adminEmail, adminName, savedNotif } = await resolveTenantAdminContact(tenantId);
      if (savedNotif.alertIntegrationDegraded !== false && adminEmail) {
        for (const errItem of syncRes.errors.slice(0, 2)) {
          emailNotificationService.sendIntegrationDegradationAlert({
            adminEmail,
            adminName,
            connectorId: errItem.source || 'connector',
            connectorName: errItem.source ? String(errItem.source).replace(/_/g, ' ') : 'Enterprise Connector',
            errorDetails: errItem.message || errItem.error || 'Connection or data synchronization failed.'
          }).catch(e => console.warn('[Notifications] Integration degradation alert error:', e.message));
        }
      }
    } catch (e) {}
  }

  // Persist lastIntegratedSyncAt so frequency gating is enforced across all invocations
  const updatedSchedule = {
    ...schedule,
    lastIntegratedSyncAt: syncedAtIso,
    updatedAt: syncedAtIso
  };
  await storageService.set(`tenant:${tenantId}:sync_schedule`, updatedSchedule);

  const states = await connectorSyncStateService.getAllSyncStates(tenantId);
  const formattedStates = {};
  for (const [id, st] of Object.entries(states)) {
    formattedStates[id] = {
      ...st,
      lastSync: st.lastSyncedAt ? connectorSyncStateService.formatSyncTimestamp(st.lastSyncedAt) : 'Never'
    };
  }

  return {
    success: true,
    skipped: false,
    syncedAt: syncedAtIso,
    totalRetrieved: syncRes?.ingestionSummary?.totalRetrieved || 0,
    totalStored: syncRes?.ingestionSummary?.totalStored || 0,
    totalNormalized: syncRes?.totalNormalized || 0,
    connectorStates: formattedStates,
    schedule: updatedSchedule
  };
}

// Resolver: Frequency-controlled Sync of Integrated Apps -> Database ONLY
resolver.define('sync:syncIntegratedApps', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { force = false } = req.payload || {};
    try {
      const existingTenants = (await storageService.get('nexus:active_tenants')) || [];
      if (Array.isArray(existingTenants) && !existingTenants.includes(cloudId)) {
        await storageService.set('nexus:active_tenants', [...existingTenants, cloudId]);
      }
    } catch (e) {}

    const syncResult = await syncIntegratedAppsToDatabase(cloudId, { force: Boolean(force) });
    if (syncResult?.success && !syncResult?.skipped) {
      const { adminName } = await resolveTenantAdminContact(cloudId, req);
      await auditService.recordEvent({
        tenantId: cloudId,
        category: AUDIT_EVENT_CATEGORIES.INTEGRATION,
        action: 'INTEGRATION_SYNCED',
        actor: { id: adminName, name: adminName, role: 'ADMIN' },
        targetType: 'INTEGRATIONS',
        targetId: 'all-connectors',
        newState: { totalRetrieved: syncResult.totalRetrieved, totalNormalized: syncResult.totalNormalized },
        metadata: {
          description: `Synced ${syncResult.totalRetrieved || 0} records from connected apps into database.`
        }
      }).catch(() => {});
    }
    return syncResult;
  } catch (err) {
    console.error('Error in sync:syncIntegratedApps:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Execute Cross-System Reconciliation strictly from Database (zero external app API calls by default)
resolver.define('reconciliation:run', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const options = req.payload || {};
    // Default to DB-only reconciliation so requests never exceed Forge's 25s timeout.
    // Integrated app sync happens strictly on the Connections schedule or explicit "Run sync now".
    const syncBeforeReconcile = options.syncBeforeReconcile === true;
    const forceLiveSync = options.forceLiveSync === true;
    console.log(`[Reconciliation Engine] Executing ${syncBeforeReconcile ? 'Live App Sync -> DB -> Reconciliation' : 'Database-Only Reconciliation'} for tenant "${cloudId}"...`);

    // Remember tenant cloudId for scheduled background syncs
    try {
      const existingTenants = (await storageService.get('nexus:active_tenants')) || [];
      if (Array.isArray(existingTenants) && !existingTenants.includes(cloudId)) {
        await storageService.set('nexus:active_tenants', [...existingTenants, cloudId]);
      }
    } catch (e) {}

    // Run canonical reconciliation orchestrator against synced database records
    const canonicalResult = await reconciliationOrchestrator.runReconciliation(cloudId, {
      ...options,
      syncBeforeReconcile,
      forceLiveSync,
      preferDatabase: !syncBeforeReconcile,
      enableAI: options.enableAI === true
    });

    // Dispatch immediate Resend alert email according to configured alert triggers & frequency
    try {
      const { adminEmail, adminName, savedNotif } = await resolveTenantAdminContact(cloudId, req, options.adminEmail);
      const detectedList = canonicalResult?.conflicts || [];
      const hasCriticalOrHigh = detectedList.some(c =>
        ['CRITICAL', 'HIGH'].includes(String(c.severity || '').toUpperCase())
      );
      const isRealtime = savedNotif.emailDigest === 'realtime';
      const isCriticalAlertEnabled = savedNotif.alertCritical !== false;

      // Deliver instant alert if Critical & High trigger is active or digest is set to real-time
      if (adminEmail && detectedList.length > 0 && ((isCriticalAlertEnabled && hasCriticalOrHigh) || isRealtime)) {
        await Promise.race([
          emailNotificationService.sendReconciliationAlert({
            adminEmail,
            conflicts: detectedList,
            totalActive: canonicalResult?.metrics?.totalActiveConflicts ?? detectedList.length,
            runType: options.runType || 'MANUAL'
          }),
          new Promise(resolve => setTimeout(resolve, 3500))
        ]);
      }
    } catch (emailErr) {
      console.warn('[Notifications] Email alert notice:', emailErr.message);
    }

    // Record live audit event for this reconciliation run
    try {
      const { adminName } = await resolveTenantAdminContact(cloudId, req);
      await auditService.recordEvent({
        tenantId: cloudId,
        category: AUDIT_EVENT_CATEGORIES.EXCEPTION,
        action: 'RECONCILIATION_RUN',
        actor: { id: adminName, name: adminName, role: 'ADMIN' },
        targetType: 'RECONCILIATION_RUN',
        targetId: canonicalResult?.runId || 'reconciliation',
        newState: {
          entitiesEvaluated: canonicalResult?.metrics?.entitiesEvaluated ?? 0,
          activeConflicts: canonicalResult?.metrics?.totalActiveConflicts ?? 0
        },
        metadata: {
          description: `Reconciliation evaluated ${canonicalResult?.metrics?.entitiesEvaluated ?? 0} database entities and found ${canonicalResult?.metrics?.totalActiveConflicts ?? 0} active conflicts.`
        }
      });
    } catch (e) {}

    return canonicalResult;
  } catch (err) {
    console.error('Error in reconciliation:run:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Sync & Reconciliation Schedule Settings
resolver.define('sync:getSchedule', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const schedule = (await storageService.get(`tenant:${cloudId}:sync_schedule`)) || {
      interval: '1h',
      autoReconcileOnSync: true,
      updatedAt: new Date().toISOString()
    };
    const latestRun = await reconciliationRunService.getLatestRun(cloudId);
    return {
      success: true,
      schedule,
      latestRun
    };
  } catch (err) {
    console.error('Error in sync:getSchedule:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Save Sync & Reconciliation Schedule Settings
resolver.define('sync:saveSchedule', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { interval = '1h', autoReconcileOnSync = true } = req.payload || {};
    const existing = (await storageService.get(`tenant:${cloudId}:sync_schedule`)) || {};
    const schedule = {
      ...existing,
      interval,
      autoReconcileOnSync,
      updatedAt: new Date().toISOString()
    };
    await storageService.set(`tenant:${cloudId}:sync_schedule`, schedule);
    try {
      const { adminName } = await resolveTenantAdminContact(cloudId, req);
      await auditService.recordEvent({
        tenantId: cloudId,
        category: AUDIT_EVENT_CATEGORIES.GOVERNANCE,
        action: 'SYNC_SCHEDULE_UPDATED',
        actor: { id: adminName, name: adminName, role: 'ADMIN' },
        targetType: 'SYNC_SCHEDULE',
        targetId: cloudId,
        newState: { interval, autoReconcileOnSync },
        metadata: {
          description: `Auto-sync schedule set to "${interval === 'manual' ? 'Manual only' : `Every ${interval}`}" (auto-reconcile: ${autoReconcileOnSync ? 'ON' : 'OFF'}).`
        }
      });
    } catch (e) {}
    try {
      const existingTenants = (await storageService.get('nexus:active_tenants')) || [];
      if (Array.isArray(existingTenants) && !existingTenants.includes(cloudId)) {
        await storageService.set('nexus:active_tenants', [...existingTenants, cloudId]);
      }
    } catch (e) {}
    return { success: true, schedule };
  } catch (err) {
    console.error('Error in sync:saveSchedule:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Latest Reconciliation Results & Metrics
resolver.define('reconciliation:getLatest', async (req) => {
  try {
    const cloudId = getCloudId(req);
    if (!isTestTenant(cloudId)) {
      const onboarded = await storageService.get(`tenant:${cloudId}:onboarding_completed`);
      if (onboarded !== true) {
        return { success: true, totalActiveConflicts: 0, totalResolvedConflicts: 0, totalEvaluatedRecords: 0, resolutionRate: 100, byStatus: {}, bySeverity: {} };
      }
    }
    const metrics = await reconciliationOrchestrator.getMetrics(cloudId);
    return { success: true, ...metrics };
  } catch (err) {
    console.error('Error in reconciliation:getLatest:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Filtered Conflicts List for Exception Center
resolver.define('reconciliation:getConflicts', async (req) => {
  try {
    const cloudId = getCloudId(req);
    if (!isTestTenant(cloudId)) {
      const onboarded = await storageService.get(`tenant:${cloudId}:onboarding_completed`);
      if (onboarded !== true) {
        return { success: true, conflicts: [], total: 0 };
      }
    }
    const filters = req.payload || {};
    const result = await reconciliationOrchestrator.getConflicts(cloudId, filters);
    return { success: true, ...result };
  } catch (err) {
    console.error('Error in reconciliation:getConflicts:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Single Conflict Details with Traceable Evidence & History
resolver.define('reconciliation:getConflictDetail', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const conflictId = req.payload?.conflictId || req.payload?.id;
    if (!conflictId) throw new Error('conflictId is required');

    const result = await reconciliationOrchestrator.getConflictDetail(cloudId, conflictId);
    if (!result) return { success: false, error: 'Conflict not found' };
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in reconciliation:getConflictDetail:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Update Conflict Status / Owner (Acknowledge, Investigate, Resolve, False Positive, Assign)
resolver.define('reconciliation:updateConflictStatus', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { conflictId, id, status, resolutionReason, notes, actor, assignedOwner } = req.payload || {};
    const targetId = conflictId || id;
    if (!targetId) throw new Error('conflictId is required');
    if (!status && assignedOwner === undefined) throw new Error('status or assignedOwner is required');

    const normStatus = status ? String(status).trim().toUpperCase().replace(/\s+/g, '_') : null;

    // Critical Verification Gate: Manual "Resolve Conflict" MUST be validated against live canonical data
    if (normStatus === 'RESOLVED') {
      const verifyRes = await verifyConflictAgainstDatabase(cloudId, targetId, {
        actor: actor || 'JIRA_USER'
      });

      if (!verifyRes || verifyRes.solved === false || verifyRes.isSolved === false) {
        const failedChecks = (verifyRes?.checks || []).filter(c => !c.passed);
        const reason = failedChecks.length > 0
          ? `${failedChecks[0].description || failedChecks[0].name}: ${failedChecks[0].observed || 'Check failed'}`
          : (verifyRes?.message || 'Active discrepancies still exist in source records.');

        return {
          success: false,
          error: `Resolution rejected. The original conflict still exists: ${reason}`,
          checks: verifyRes?.checks || [],
          solved: false
        };
      }
    }

    const result = await conflictLifecycleService.updateStatus(cloudId, targetId, {
      status: normStatus || status,
      resolutionReason,
      notes,
      actor: actor || 'JIRA_USER',
      assignedOwner
    });
    return result;
  } catch (err) {
    console.error('Error in reconciliation:updateConflictStatus:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Source of Truth Authority Matrix
resolver.define('reconciliation:getAuthorityConfig', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const config = await authorityService.getAuthorityConfig(cloudId);
    return { success: true, config };
  } catch (err) {
    console.error('Error in reconciliation:getAuthorityConfig:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Save Source Authority Configuration Overrides
resolver.define('reconciliation:saveAuthorityConfig', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const user = await rbacService.getCurrentUser(req, cloudId);
    rbacService.enforcePermission(user, PERMISSIONS.MANAGE_GOVERNANCE);
    const { overrides, rules, updatedBy } = req.payload || {};
    const rulesList = Array.isArray(overrides) ? overrides : (Array.isArray(rules) ? rules : []);
    const result = await authorityService.saveAuthorityConfig(cloudId, rulesList, updatedBy || user.displayName);
    return result;
  } catch (err) {
    console.error('Error in reconciliation:saveAuthorityConfig:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get All Reconciliation Rules with Enablement State
resolver.define('reconciliation:getRules', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const rules = await ruleRegistry.getRulesForTenant(cloudId);
    return { success: true, rules };
  } catch (err) {
    console.error('Error in reconciliation:getRules:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Enable or Disable a Reconciliation Rule
resolver.define('reconciliation:toggleRule', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const user = await rbacService.getCurrentUser(req, cloudId);
    rbacService.enforcePermission(user, PERMISSIONS.RUN_RECONCILIATION);
    const { ruleId, isEnabled } = req.payload || {};
    if (!ruleId) throw new Error('ruleId is required');

    const result = await ruleRegistry.toggleRule(cloudId, ruleId, isEnabled);
    try {
      const { adminName } = await resolveTenantAdminContact(cloudId, req);
      await auditService.recordEvent({
        tenantId: cloudId,
        category: AUDIT_EVENT_CATEGORIES.GOVERNANCE,
        action: 'RULE_UPDATED',
        actor: { id: adminName, name: adminName, role: 'ADMIN' },
        targetType: 'DETECTION_RULE',
        targetId: ruleId,
        newState: { isEnabled: Boolean(isEnabled) },
        metadata: { description: `Detection rule ${ruleId} ${isEnabled ? 'enabled' : 'disabled'}.` }
      });
    } catch (e) {}
    return result;
  } catch (err) {
    console.error('Error in reconciliation:toggleRule:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Reconciliation History (default latest 5 runs)
resolver.define('reconciliation:getHistory', async (req) => {
  try {
    const cloudId = getCloudId(req);
    if (!isTestTenant(cloudId)) {
      const onboarded = await storageService.get(`tenant:${cloudId}:onboarding_completed`);
      if (onboarded !== true) {
        return { success: true, history: [] };
      }
    }
    const { limit = 5 } = req.payload || {};
    const history = await reconciliationRunService.getRunHistory(cloudId, limit);
    return { success: true, history };
  } catch (err) {
    console.error('Error in reconciliation:getHistory:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Exception Center Summary Metrics
resolver.define('reconciliation:getMetrics', async (req) => {
  try {
    const cloudId = getCloudId(req);
    if (!isTestTenant(cloudId)) {
      const onboarded = await storageService.get(`tenant:${cloudId}:onboarding_completed`);
      if (onboarded !== true) {
        return { success: true, totalActiveConflicts: 0, totalResolvedConflicts: 0, totalEvaluatedRecords: 0, resolutionRate: 100, byStatus: {}, bySeverity: {} };
      }
    }
    const metrics = await reconciliationOrchestrator.getMetrics(cloudId);
    return { success: true, data: metrics };
  } catch (err) {
    console.error('Error in reconciliation:getMetrics:', err.message);
    return { success: false, error: err.message };
  }
});

// Backwards-compatible aliases for older UI bindings
resolver.define('reconciliation:getConfig', async (req) => {
  const cloudId = getCloudId(req);
  const result = await reconciliationService.getAuthoritativeConfig(cloudId);
  return { success: true, config: result };
});

resolver.define('reconciliation:saveConfig', async (req) => {
  const cloudId = getCloudId(req);
  return reconciliationService.saveAuthoritativeConfig(cloudId, req.payload || {});
});

// Resolver: Update Rule Severity
resolver.define('reconciliation:updateRuleSeverity', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { ruleId, severity } = req.payload || {};
    if (!ruleId || !severity) throw new Error('ruleId and severity are required');

    const result = await ruleRegistry.updateRuleSeverity(cloudId, ruleId, severity);
    try {
      const { adminName } = await resolveTenantAdminContact(cloudId, req);
      await auditService.recordEvent({
        tenantId: cloudId,
        category: AUDIT_EVENT_CATEGORIES.GOVERNANCE,
        action: 'RULE_UPDATED',
        actor: { id: adminName, name: adminName, role: 'ADMIN' },
        targetType: 'DETECTION_RULE',
        targetId: ruleId,
        newState: { severity },
        metadata: { description: `Detection rule ${ruleId} severity changed to ${severity}.` }
      });
    } catch (e) {}
    return result;
  } catch (err) {
    console.error('Error in reconciliation:updateRuleSeverity:', err.message);
    return { success: false, error: err.message };
  }
});

// ==========================================
// PHASE 3: AI INTELLIGENCE & RISK RESOLVERS
// ==========================================

// Resolver: Get Risk Score Breakdown for an Exception
resolver.define('intelligence:getRiskScore', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const exceptionId = req.payload?.exceptionId || req.payload?.id;
    if (!exceptionId) throw new Error('exceptionId is required');

    const score = await riskRepository.getRiskScore(cloudId, exceptionId);
    return { success: true, data: score };
  } catch (err) {
    console.error('Error in intelligence:getRiskScore:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get AI Analysis for an Exception
resolver.define('intelligence:getAIAnalysis', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const exceptionId = req.payload?.exceptionId || req.payload?.id;
    if (!exceptionId) throw new Error('exceptionId is required');

    const analysis = await analysisRepository.getAnalysis(cloudId, exceptionId);
    const job = await analysisRepository.getJobByException(cloudId, exceptionId);
    return { success: true, data: analysis, job };
  } catch (err) {
    console.error('Error in intelligence:getAIAnalysis:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Manually Trigger AI Re-Analysis for an Exception
resolver.define('intelligence:triggerReanalysis', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const exceptionId = req.payload?.exceptionId || req.payload?.id;
    if (!exceptionId) throw new Error('exceptionId is required');

    let detail = await reconciliationOrchestrator.getConflictDetail(cloudId, exceptionId);
    if (!detail || !detail.conflict) {
      const altId = String(exceptionId).startsWith('NX-')
        ? exceptionId
        : (String(exceptionId).startsWith('conf-') ? `NX-${exceptionId.substring(5, 9).toUpperCase()}` : null);
      if (altId && altId !== exceptionId) {
        detail = await reconciliationOrchestrator.getConflictDetail(cloudId, altId);
      }
    }
    if (!detail || !detail.conflict) throw new Error(`Conflict ${exceptionId} not found`);

    const result = await aiAnalysisService.analyzeException(
      cloudId,
      detail.conflict,
      detail.evidence || [],
      { forceReanalyze: true }
    );
    return result;
  } catch (err) {
    console.error('Error in intelligence:triggerReanalysis:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Tenant Risk Configuration (Weights & Thresholds)
resolver.define('intelligence:getTenantRiskConfig', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const config = await riskRepository.getTenantRiskConfig(cloudId);
    return { success: true, data: config };
  } catch (err) {
    console.error('Error in intelligence:getTenantRiskConfig:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Save Tenant Risk Configuration
resolver.define('intelligence:saveTenantRiskConfig', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const config = req.payload || {};
    const saved = await riskRepository.saveTenantRiskConfig(cloudId, config);
    // Invalidate cached risk scores so new weights & tier cutoffs immediately take effect
    for (const key of Array.from(db.memoryTables.exception_risk_scores.keys())) {
      if (key.startsWith(`${cloudId}:`)) {
        db.memoryTables.exception_risk_scores.delete(key);
      }
    }
    try {
      await db.query(`DELETE FROM exception_risk_scores WHERE tenant_id = $1`, [cloudId]);
    } catch (e) {}
    try {
      const { adminName } = await resolveTenantAdminContact(cloudId, req);
      await auditService.recordEvent({
        tenantId: cloudId,
        category: AUDIT_EVENT_CATEGORIES.GOVERNANCE,
        action: 'RISK_CONFIG_UPDATED',
        actor: { id: adminName, name: adminName, role: 'ADMIN' },
        targetType: 'RISK_CONFIG',
        targetId: cloudId,
        newState: { factorWeights: saved?.factorWeights, thresholds: saved?.thresholds },
        metadata: { description: `Risk scoring weights and tier cutoffs updated by ${adminName}.` }
      });
    } catch (e) {}
    return { success: true, data: saved };
  } catch (err) {
    console.error('Error in intelligence:saveTenantRiskConfig:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Phase 3 Risk & AI Metrics for Dashboard and Analytics
resolver.define('intelligence:getMetrics', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const active = await reconciliationOrchestrator.getActiveConflicts(cloudId);
    const metrics = await intelligenceService.getIntelligenceMetrics(cloudId, active);
    return { success: true, data: metrics };
  } catch (err) {
    console.error('Error in intelligence:getMetrics:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Process Enqueued Analysis Jobs Batch
resolver.define('intelligence:processJobs', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const batchSize = req.payload?.batchSize || 5;
    const result = await analysisJobQueue.processPendingJobs(cloudId, batchSize);
    return { success: true, ...result };
  } catch (err) {
    console.error('Error in intelligence:processJobs:', err.message);
    return { success: false, error: err.message };
  }
});

// ==========================================
// REMEDIATION & JSM RESOLVERS (Phase 4)
// ==========================================

// Resolver: Get Persisted Remediation Plans Listing with metrics and filters
resolver.define('remediation:getPlans', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const filters = req.payload || {};
    const result = await remediationPlanService.getPlans(cloudId, filters);
    return result;
  } catch (err) {
    console.error('Error in remediation:getPlans:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Single Remediation Plan Detail (tasks, linked JSM, instructions, verification, audit)
resolver.define('remediation:getPlanDetail', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { planId, id, exceptionId } = req.payload || {};
    const targetId = planId || id || exceptionId;
    if (!targetId) throw new Error('planId or exceptionId is required');

    const result = await remediationPlanService.getPlanDetail(cloudId, targetId);
    if (!result) return { success: false, error: 'Remediation plan not found' };
    return result;
  } catch (err) {
    console.error('Error in remediation:getPlanDetail:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Create Remediation Plan for an Exception (Enforces 1-plan-per-exception)
resolver.define('remediation:createPlan', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { exceptionId, conflictId, id, planData = {} } = req.payload || {};
    const targetId = exceptionId || conflictId || id;
    if (!targetId) throw new Error('exceptionId is required');

    const result = await remediationPlanService.createPlan(cloudId, targetId, planData);
    return result;
  } catch (err) {
    console.error('Error in remediation:createPlan:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Update Remediation Task (status, notes, assignee, due date)
resolver.define('remediation:updateTask', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { taskId, updates = {}, actor = 'Alex Morgan' } = req.payload || {};
    if (!taskId) throw new Error('taskId is required');

    const result = await remediationPlanService.updateTask(cloudId, taskId, updates, actor);
    return result;
  } catch (err) {
    console.error('Error in remediation:updateTask:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Update Remediation Plan Status
resolver.define('remediation:updatePlanStatus', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { planId, status, actor = 'Alex Morgan', reason } = req.payload || {};
    if (!planId || !status) throw new Error('planId and status are required');

    const result = await remediationPlanService.updatePlanStatus(cloudId, planId, status, actor, reason);
    return result;
  } catch (err) {
    console.error('Error in remediation:updatePlanStatus:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Create & Link JSM Issue (Independent behavior with strict duplicate prevention)
resolver.define('remediation:createJsmIssue', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { taskId, conflictId, exceptionId, remediationPlanId, summary, description, actor } = req.payload || {};
    const targetConflictId = exceptionId || conflictId || (taskId ? taskId.replace(/^T-/, '') : null);
    if (!targetConflictId) throw new Error('exceptionId or conflictId is required');

    const result = await jsmIssueService.createOrLinkIssue(cloudId, targetConflictId, {
      remediationPlanId,
      summary,
      description,
      actor: actor || 'Alex Morgan'
    });

    return result;
  } catch (err) {
    console.error('Error in remediation:createJsmIssue:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Linked JSM Issue for Exception
resolver.define('remediation:getLinkedJsmIssue', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { exceptionId, conflictId } = req.payload || {};
    const targetId = exceptionId || conflictId;
    if (!targetId) throw new Error('exceptionId is required');

    const issue = await jsmIssueService.getLinkedIssue(cloudId, targetId);
    return { success: true, issue };
  } catch (err) {
    console.error('Error in remediation:getLinkedJsmIssue:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Run Independent Verification on Remediation Plan
resolver.define('remediation:verifyPlan', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { planId, actor, forceResult } = req.payload || {};
    if (!planId) throw new Error('planId is required');

    const result = await remediationVerificationService.runVerification(cloudId, planId, { actor, forceResult });
    return result;
  } catch (err) {
    console.error('Error in remediation:verifyPlan:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Remediation Audit History
resolver.define('remediation:getAuditHistory', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { planId } = req.payload || {};
    if (!planId) throw new Error('planId is required');

    const history = await remediationPlanService.getAuditHistory(cloudId, planId);
    return { success: true, history };
  } catch (err) {
    console.error('Error in remediation:getAuditHistory:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Remediation Tasks (hybrid: returns active plan tasks or derived tasks)
resolver.define('remediation:getTasks', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const plansRes = await remediationPlanService.getPlans(cloudId, {});
    const persistedPlans = plansRes.plans || [];

    // If persisted plans exist, extract their tasks
    const tasks = [];
    for (const plan of persistedPlans) {
      const planTasks = await remediationPlanService.getTasks(cloudId, plan.id);
      for (const pt of planTasks) {
        tasks.push({
          id: pt.id,
          task: pt.title,
          entity: plan.title,
          excId: plan.exceptionId.startsWith('conf-') ? `NX-${plan.exceptionId.substring(5, 9).toUpperCase()}` : plan.exceptionId,
          rawExcId: plan.exceptionId,
          planId: plan.id,
          owner: pt.assignedTo || plan.assignedTo || 'Unassigned',
          deadline: pt.dueDate || plan.dueDate || 'In 3 days',
          isOverdue: plan.priority === 'CRITICAL',
          jsmIssue: plan.jsmIssueKey || null,
          status: pt.status,
          priority: pt.priority,
          executionMode: pt.executionMode,
          completionNotes: pt.completionNotes
        });
      }
    }

    if (tasks.length > 0) {
      return { success: true, tasks };
    }

    // Fallback: derive dynamically from active investigating conflicts
    const conflicts = await reconciliationOrchestrator.getConflicts(cloudId, { limit: 100 });
    const allConflicts = conflicts.conflicts || [];
    const conflictItems = allConflicts.filter(c => {
      const st = (c.status || '').toUpperCase();
      return st === 'INVESTIGATING' || st === 'REMEDIATING' || st === 'IN_PROGRESS';
    });

    const derived = conflictItems.map((c) => {
      const conflictId = c.conflictId || c.conflict_id;
      const displayExcId = conflictId.startsWith('conf-')
        ? `NX-${conflictId.substring(5, 9).toUpperCase()}`
        : conflictId;
      const ruleId = c.ruleId || c.rule_id || '';
      const severity = (c.severity || 'HIGH').toUpperCase();
      const status = (c.status || 'OPEN').toUpperCase();

      let taskTitle = c.title || 'Resolve cross-system discrepancy';
      if (ruleId === 'EMP-001') taskTitle = 'Disable account & revoke active sessions';
      else if (ruleId === 'EMP-002') taskTitle = 'Provision missing digital identity in directory';
      else if (ruleId === 'EMP-003') taskTitle = 'Align department and organizational unit';
      else if (ruleId === 'EMP-008') taskTitle = 'Provision and assign hardware device to active employee';
      else if (ruleId === 'DEV-001') taskTitle = 'Confirm authoritative device owner';
      else if (ruleId === 'DEV-002') taskTitle = 'Create missing asset record in Jira Assets';
      else if (ruleId === 'DEV-006') taskTitle = 'Retrieve hardware device from offboarded user';
      else if (ruleId === 'DEV-007') taskTitle = 'Assign managed device to verified employee or retire';
      else if (ruleId === 'DEV-008') taskTitle = 'Verify device custodian with HR or reassign device';
      else if (ruleId === 'IDN-001') taskTitle = 'Add employee to mandatory security group';
      else if (ruleId === 'JSM-001') taskTitle = 'Relink ticket to valid CMDB asset';

      let entityName = c.canonicalEntityId || c.canonical_entity_id || 'Canonical Record';
      const isCritical = severity === 'CRITICAL';
      const deadline = isCritical ? 'Today, 18:00' : (severity === 'HIGH' ? 'Tomorrow' : 'In 3 days');

      return {
        id: `T-${displayExcId}`,
        task: taskTitle,
        entity: entityName,
        excId: displayExcId,
        rawExcId: conflictId,
        planId: `REM-${displayExcId}`,
        owner: c.assignedOwner || c.assigned_owner || 'Unassigned',
        deadline,
        isOverdue: isCritical,
        jsmIssue: c.linkedIssue || c.linked_issue || null,
        status: status === 'INVESTIGATING' ? 'Investigating' : status,
        severity: c.severity,
        rawConflict: c
      };
    });

    return { success: true, tasks: derived };
  } catch (err) {
    console.error('Error in remediation:getTasks:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Assign Remediation Task to an Owner
resolver.define('remediation:assignTask', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { taskId, conflictId, owner = 'Alex Morgan' } = req.payload || {};
    const targetConflictId = conflictId || (taskId ? taskId.replace(/^T-/, '') : null);
    if (!targetConflictId) throw new Error('conflictId or taskId is required');

    await conflictLifecycleService.updateStatus(cloudId, targetConflictId, {
      assignedOwner: owner,
      actor: owner,
      notes: `Assigned task to ${owner}`
    });

    return { success: true, conflictId: targetConflictId, owner };
  } catch (err) {
    console.error('Error in remediation:assignTask:', err.message);
    return { success: false, error: err.message };
  }
});

// ==========================================
// VERIFICATION RESOLVERS
// ==========================================

// ==========================================
// PHASE 5: AUTOMATED VERIFICATION RESOLVERS
// ==========================================

// Resolver: Get Verification Plans for Exceptions
resolver.define('verification:getPlans', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { conflictId } = req.payload || {};

    const conflictsResult = await reconciliationOrchestrator.getConflicts(cloudId, { limit: 50 });
    const conflicts = conflictsResult.conflicts || [];

    const selected = (conflictId && conflicts.find(c => (c.conflictId || c.conflict_id || c.id) === conflictId)) || conflicts[0] || null;

    if (!selected) {
      return { success: true, plans: [], activeConflicts: [], checks: [] };
    }

    const cId = selected.conflictId || selected.conflict_id || selected.id;
    const { plan: verifPlan, conditions } = await verificationEngine.getOrCreatePlan(cloudId, cId);
    const latestRun = await verificationRepository.getLatestRun(cloudId, verifPlan.id);
    const runResults = latestRun ? await verificationRepository.getConditionResults(latestRun.id) : [];

    const checks = conditions.map((c, idx) => {
      const res = runResults.find(r => (r.conditionId || r.condition_id) === c.id);
      return {
        id: c.id,
        num: idx + 1,
        name: c.description,
        type: c.mandatory ? 'Mandatory' : 'Optional',
        expected: c.expectedValue || 'Synchronized',
        observed: res?.actualValue || 'Awaiting check',
        status: res?.status || 'PENDING',
        isMandatory: c.mandatory !== false,
        sourceIntegration: c.sourceIntegrationId,
        conditionType: c.conditionType
      };
    });

    return {
      success: true,
      conflictId: cId,
      verificationPlanId: verifPlan.id,
      selectedConflict: selected,
      title: `${cId} · ${selected.title}`,
      status: verifPlan.status,
      latestRun,
      checks,
      mandatoryCount: checks.filter(c => c.isMandatory).length,
      optionalCount: checks.filter(c => !c.isMandatory).length,
      activeConflicts: conflicts.map(c => ({
        id: c.conflictId || c.conflict_id || c.id,
        title: `${c.conflictId || c.conflict_id || c.id} — ${c.canonicalEntityId || c.title}`
      }))
    };
  } catch (err) {
    console.error('Error in verification:getPlans:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Run Comprehensive Independent Verification
resolver.define('verification:runVerification', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { planId, conflictId, actor, forceResult, triggerType = 'MANUAL' } = req.payload || {};
    const targetId = planId || conflictId;
    if (!targetId) throw new Error('planId or conflictId is required');

    const result = await verificationEngine.runVerification(cloudId, targetId, {
      actor: actor || 'Nexus AI Verification Engine',
      forceResult,
      triggerType
    });

    // Alert Jira admin if verification gate failed and trigger is enabled
    if (result && (result.status === 'FAILED' || result.success === false)) {
      try {
        const { adminEmail, adminName, savedNotif } = await resolveTenantAdminContact(cloudId, req);
        if (savedNotif.alertVerifFailure !== false && adminEmail) {
          emailNotificationService.sendVerificationFailureAlert({
            adminEmail,
            adminName,
            exceptionId: targetId,
            planId,
            failureReason: result.failureReason || result.message || 'Automated verification check failed against live source records.',
            checks: result.checks || []
          }).catch(e => console.warn('[Notifications] Verification failure alert notice:', e.message));
        }
      } catch (e) {}
    }

    return result;
  } catch (err) {
    console.error('Error in verification:runVerification:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Run Real Database-Backed Verification Check for Exception UI (zero simulation, checks Neon DB directly)
resolver.define('verification:runCheck', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { conflictId, rawConflictId, displayId, ruleId, title, entity, actor } = req.payload || {};
    const targetId = rawConflictId || conflictId || displayId;
    if (!targetId) throw new Error('conflictId is required');

    const result = await verifyConflictAgainstDatabase(cloudId, targetId, {
      actor: actor || req.context?.displayName || 'Administrator',
      fallbackConflict: (title || ruleId) ? {
        conflictId: targetId,
        ruleId: ruleId || '',
        title: title || '',
        canonicalEntityId: entity || ''
      } : null
    });

    if (result && result.solved === false) {
      try {
        const { adminEmail, adminName, savedNotif } = await resolveTenantAdminContact(cloudId, req);
        if (savedNotif.alertVerifFailure !== false && adminEmail) {
          emailNotificationService.sendVerificationFailureAlert({
            adminEmail,
            adminName,
            exceptionId: targetId,
            failureReason: result.message || 'Database checks still show active discrepancies.',
            checks: result.checks || []
          }).catch(e => console.warn('[Notifications] Verification failure alert notice:', e.message));
        }
      } catch (e) {}
    }

    return result;
  } catch (err) {
    console.error('Error in verification:runCheck:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Verification History for a Plan or Exception
resolver.define('verification:getHistory', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { planId, conflictId } = req.payload || {};
    const targetId = planId || conflictId;
    if (!targetId) throw new Error('planId or conflictId is required');

    const history = await verificationEngine.getHistory(cloudId, targetId);
    return history;
  } catch (err) {
    console.error('Error in verification:getHistory:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Verification Conditions for a Plan
resolver.define('verification:getConditions', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { planId } = req.payload || {};
    if (!planId) throw new Error('planId is required');

    const conditions = await verificationRepository.getConditions(cloudId, planId);
    return { success: true, conditions };
  } catch (err) {
    console.error('Error in verification:getConditions:', err.message);
    return { success: false, error: err.message };
  }
});

// ==========================================
// DATA FOUNDATION RESOLVERS
// ==========================================

// Resolver: Get Data Foundation Overview
resolver.define('dataFoundation:getOverview', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const overview = await dataFoundationOrchestrator.getFoundationOverview(cloudId);
    return { success: true, data: overview };
  } catch (err) {
    console.error('Error in dataFoundation:getOverview:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Run Full Synchronization Cycle (Ingestion + Normalization + Matching)
resolver.define('dataFoundation:runSync', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const result = await dataFoundationOrchestrator.runFullCycle(cloudId, req.payload || {});
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in dataFoundation:runSync:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Reprocess Historical Raw Records (Idempotent replay)
resolver.define('dataFoundation:reprocess', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const result = await dataFoundationOrchestrator.reprocessHistoricalRawRecords(cloudId, req.payload || {});
    return { success: true, data: result };
  } catch (err) {
    console.error('Error in dataFoundation:reprocess:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Canonical Entities
resolver.define('dataFoundation:getEntities', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { entityType = 'employees', limit = 100 } = req.payload || {};
    const tableKey = `canonical_${entityType.toLowerCase()}`;
    const tableMap = db.memoryTables[tableKey] || db.memoryTables.canonical_employees;
    const items = [];
    for (const item of tableMap.values()) {
      if (item.tenant_id === cloudId || !item.tenant_id) {
        items.push(item);
        if (items.length >= limit) break;
      }
    }
    return { success: true, data: { items, total: items.length } };
  } catch (err) {
    console.error('Error in dataFoundation:getEntities:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Entity Graph Relationships
resolver.define('dataFoundation:getRelationships', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { canonicalId } = req.payload || {};
    const rels = canonicalId 
      ? await relationshipService.getEntityRelationships(cloudId, canonicalId)
      : await relationshipService.getAllRelationships(cloudId);
    return { success: true, data: rels };
  } catch (err) {
    console.error('Error in dataFoundation:getRelationships:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Attribute-Level Provenance
resolver.define('dataFoundation:getProvenance', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const { canonicalId } = req.payload || {};
    const prov = await provenanceService.getEntityProvenance(cloudId, canonicalId);
    return { success: true, data: prov };
  } catch (err) {
    console.error('Error in dataFoundation:getProvenance:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Data Quality Report
resolver.define('dataFoundation:getQualityReport', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const report = await dataQualityService.getQualityReport(cloudId);
    return { success: true, data: report };
  } catch (err) {
    console.error('Error in dataFoundation:getQualityReport:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Get Authenticated Jira Cloud User Profile
resolver.define('user:getCurrent', async (req) => {
  try {
    const reqFn = (typeof asUser === 'function' ? asUser() : null)?.requestJira ||
                  (typeof asApp === 'function' ? asApp() : null)?.requestJira ||
                  api?.requestJira;
    if (typeof reqFn === 'function') {
      const res = await reqFn(route`/rest/api/3/myself`);
      if (res && res.ok) {
        const u = await res.json();
        const cloudId = getCloudId(req);
        if (u?.accountId) {
          await personalDataReportingService.trackAccount(cloudId, u.accountId).catch(() => {});
        }
        if (u?.emailAddress) {
          await storageService.set(`tenant:${cloudId}:admin_profile`, {
            accountId: u.accountId || null,
            displayName: u.displayName || 'Administrator',
            email: u.emailAddress.trim(),
            updatedAt: new Date().toISOString()
          }).catch(() => {});
        }
        return {
          success: true,
          user: {
            accountId: u.accountId,
            displayName: u.displayName || 'Administrator',
            email: u.emailAddress || '',
            avatarUrl: u.avatarUrls?.['48x48'] || u.avatarUrls?.['32x32'] || u.avatarUrls?.['24x24'] || null,
            role: 'Admin'
          }
        };
      }
    }
  } catch (err) {
    console.warn('user:getCurrent: failed to query /rest/api/3/myself:', err.message);
  }

  const accountId = req.context?.accountId;
  return {
    success: true,
    user: {
      accountId: accountId || 'default-admin',
      displayName: req.context?.siteUrl ? 'Workspace Admin' : 'Admin User',
      email: '',
      avatarUrl: null,
      role: 'Admin'
    }
  };
});

// Resolver: Check if site-specific Onboarding & Guided Setup has been completed
resolver.define('onboarding:getStatus', async (req) => {
  try {
    const cloudId = getCloudId(req);
    const isCompleted = await storageService.get(`tenant:${cloudId}:onboarding_completed`);
    return {
      success: true,
      completed: isCompleted === true,
      cloudId
    };
  } catch (err) {
    console.error('Error in onboarding:getStatus:', err.message);
    return { success: false, completed: false, error: err.message };
  }
});

// Resolver: Mark site-specific Onboarding & Guided Setup as completed
resolver.define('onboarding:complete', async (req) => {
  try {
    const cloudId = getCloudId(req);
    await storageService.set(`tenant:${cloudId}:onboarding_completed`, true);
    return {
      success: true,
      completed: true,
      cloudId
    };
  } catch (err) {
    console.error('Error in onboarding:complete:', err.message);
    return { success: false, error: err.message };
  }
});

// Resolver: Reset site-specific Onboarding (to allow re-testing or re-running setup)
resolver.define('onboarding:reset', async (req) => {
  try {
    const cloudId = getCloudId(req);
    await storageService.set(`tenant:${cloudId}:onboarding_completed`, false);
    await Promise.allSettled([
      bambooAuth.disconnect(cloudId),
      googleIdentityService.disconnect(cloudId),
      miradoreService.disconnect(cloudId),
      jiraAssetsService.disconnect(cloudId),
      jsmService.disconnect(cloudId),
      storageService.saveConfig(cloudId, {
        jiraAssetsConnected: false,
        jiraAssetsCount: 0,
        jiraAssetsLastSyncAt: null,
        jiraAssetsLastSync: 'Never',
        jsmConnected: false,
        jsmTicketsCount: 0,
        jsmLastSyncAt: null,
        jsmLastSync: 'Never',
        employeeCount: 0,
        lastSyncAt: null,
        lastSync: 'Never',
        status: 'Not Connected'
      }),
      connectorSyncStateService.recordSync(cloudId, 'jiraAssets', { recordCount: 0, status: 'Not Connected', syncedAt: null }),
      connectorSyncStateService.recordSync(cloudId, 'jsm', { recordCount: 0, status: 'Not Connected', syncedAt: null }),
      connectorSyncStateService.recordSync(cloudId, 'bamboohr', { recordCount: 0, status: 'Not Connected', syncedAt: null }),
      connectorSyncStateService.recordSync(cloudId, 'google_identity', { recordCount: 0, status: 'Not Connected', syncedAt: null }),
      connectorSyncStateService.recordSync(cloudId, 'miradore', { recordCount: 0, status: 'Not Connected', syncedAt: null }),
      storageService.delete(`tenant:${cloudId}:reconciliation_snapshot`),
      storageService.delete(`tenant:${cloudId}:remediation_plans`),
      storageService.delete(`tenant:${cloudId}:jsm_links`),
      db.query(`DELETE FROM source_bamboo_employees WHERE organization_id = $1`, [cloudId]).catch(() => {}),
      db.query(`DELETE FROM source_miradore_devices WHERE organization_id = $1`, [cloudId]).catch(() => {}),
      db.query(`DELETE FROM source_google_users WHERE organization_id = $1`, [cloudId]).catch(() => {}),
      db.query(`DELETE FROM normalized_employees WHERE organization_id = $1`, [cloudId]).catch(() => {}),
      db.query(`DELETE FROM normalized_devices WHERE organization_id = $1`, [cloudId]).catch(() => {}),
      db.query(`DELETE FROM canonical_digital_identities WHERE organization_id = $1`, [cloudId]).catch(() => {}),
      db.query(`DELETE FROM canonical_assets WHERE organization_id = $1`, [cloudId]).catch(() => {}),
      db.query(`DELETE FROM canonical_service_records WHERE organization_id = $1`, [cloudId]).catch(() => {}),
      db.query(`DELETE FROM reconciliation_conflicts WHERE tenant_id = $1`, [cloudId]).catch(() => {}),
      db.query(`DELETE FROM reconciliation_runs WHERE organization_id = $1`, [cloudId]).catch(() => {})
    ]);
    for (const tbl of Object.values(db.memoryTables || {})) {
      if (!(tbl instanceof Map)) continue;
      for (const [k, v] of tbl.entries()) {
        if (k.startsWith(`${cloudId}:`) || v?.tenantId === cloudId || v?.tenant_id === cloudId || v?.organizationId === cloudId || v?.organization_id === cloudId) {
          tbl.delete(k);
        }
      }
    }
    return {
      success: true,
      completed: false,
      cloudId
    };
  } catch (err) {
    console.error('Error in onboarding:reset:', err.message);
    return { success: false, error: err.message };
  }
});

export const handler = resolver.getDefinitions();

/**
 * Public Webtrigger Handler for Google OAuth 2.0 Callback
 * Receives redirect from Google, exchanges authorization code, and completes tenant connection
 */
export async function googleCallbackHandler(request) {
  try {
    const query = request?.queryParameters || {};
    const code = Array.isArray(query.code) ? query.code[0] : query.code;
    const state = Array.isArray(query.state) ? query.state[0] : query.state;
    const error = Array.isArray(query.error) ? query.error[0] : query.error;

    if (error) {
      return {
        body: `<!DOCTYPE html><html><body style="font-family:sans-serif;text-align:center;padding:50px;">
          <h2 style="color:#BF2600;">Google Authorization Denied</h2>
          <p>${error === 'access_denied' ? 'The organization administrator denied permissions.' : error}</p>
          <p>You can close this tab and return to Nexus AI.</p>
        </body></html>`,
        headers: { 'Content-Type': ['text/html'] },
        statusCode: 400
      };
    }

    if (!code) {
      return {
        body: `<!DOCTYPE html><html><body style="font-family:sans-serif;text-align:center;padding:50px;">
          <h2 style="color:#BF2600;">Missing Authorization Code</h2>
          <p>Google callback did not supply an authorization code.</p>
        </body></html>`,
        headers: { 'Content-Type': ['text/html'] },
        statusCode: 400
      };
    }

    // Exchange code for tokens (look up originating tenant from CSRF state)
    let tenantCloudId = 'default-org';
    if (state) {
      try {
        const peeked = await storageService.peekGoogleOAuthState(null, state);
        if (peeked?.cloudId) {
          tenantCloudId = peeked.cloudId;
        }
      } catch (e) {}
    }

    const result = await googleIdentityService.exchangeAuthorizationCode(tenantCloudId, { code, state });

    return {
      body: `<!DOCTYPE html><html><head><title>Google Cloud Identity Connected</title></head>
        <body style="font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:60px 20px;background:#FAFBFC;">
          <div style="max-width:500px;margin:0 auto;background:#fff;border:1px solid #DCDFE4;border-radius:12px;padding:32px;box-shadow:0 4px 12px rgba(0,0,0,0.06);">
            <div style="font-size:48px;margin-bottom:12px;">✅</div>
            <h2 style="color:#172B4D;margin:0 0 8px 0;">Google Cloud Identity Connected!</h2>
            <p style="color:#626F86;font-size:14px;margin-bottom:24px;">Your Google Workspace directory has been authorized. Closing this window and returning to Nexus AI...</p>
            <button onclick="window.close()" style="background:#0C66E4;color:#fff;border:none;border-radius:6px;padding:10px 20px;font-weight:600;cursor:pointer;">Close Window</button>
          </div>
          <script>
            try {
              if (window.opener) {
                window.opener.postMessage({ type: 'GOOGLE_AUTH_SUCCESS', adminEmail: ${JSON.stringify(result?.adminEmail || null)} }, '*');
              }
              try { localStorage.setItem('nexus_google_auth_success', Date.now().toString()); } catch (e) {}
              setTimeout(() => { window.close(); }, 1200);
            } catch(e) {}
          </script>
        </body></html>`,
      headers: { 'Content-Type': ['text/html'] },
      statusCode: 200
    };
  } catch (err) {
    return {
      body: `<!DOCTYPE html><html><body style="font-family:sans-serif;text-align:center;padding:50px;">
        <h2 style="color:#BF2600;">Connection Error</h2>
        <p>${err.message}</p>
        <button onclick="window.close()" style="margin-top:16px;padding:8px 16px;">Close</button>
      </body></html>`,
      headers: { 'Content-Type': ['text/html'] },
      statusCode: 500
    };
  }
}

/**
 * Public Webtrigger Handler for BambooHR OAuth 2.0 Callback
 * Receives redirect from BambooHR, exchanges code, and saves connection tokens
 */
export async function bambooCallbackHandler(request) {
  try {
    const query = request?.queryParameters || {};
    const code = Array.isArray(query.code) ? query.code[0] : query.code;
    const state = Array.isArray(query.state) ? query.state[0] : query.state;
    const error = Array.isArray(query.error) ? query.error[0] : query.error;

    if (error) {
      return {
        body: `<!DOCTYPE html><html><body style="font-family:sans-serif;text-align:center;padding:50px;">
          <h2 style="color:#BF2600;">BambooHR Authorization Denied</h2>
          <p>${error}</p>
          <p>You can close this tab and return to Nexus AI.</p>
        </body></html>`,
        headers: { 'Content-Type': ['text/html'] },
        statusCode: 400
      };
    }

    if (!code) {
      return {
        body: `<!DOCTYPE html><html><body style="font-family:sans-serif;text-align:center;padding:50px;">
          <h2 style="color:#BF2600;">Missing Authorization Code</h2>
          <p>BambooHR callback did not supply an authorization code.</p>
        </body></html>`,
        headers: { 'Content-Type': ['text/html'] },
        statusCode: 400
      };
    }

    // Exchange code for tokens (look up originating tenant from CSRF state)
    let tenantCloudId = 'default-org';
    if (state) {
      try {
        const peeked = await storageService.peekOAuthState(null, state);
        if (peeked?.cloudId) {
          tenantCloudId = peeked.cloudId;
        }
      } catch (e) {}
    }

    const result = await bambooAuth.exchangeAuthorizationCode(tenantCloudId, { code, state });

    return {
      body: `<!DOCTYPE html><html><head><title>BambooHR Connected</title></head>
        <body style="font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:60px 20px;background:#FAFBFC;">
          <div style="max-width:500px;margin:0 auto;background:#fff;border:1px solid #DCDFE4;border-radius:12px;padding:32px;box-shadow:0 4px 12px rgba(0,0,0,0.06);">
            <div style="font-size:48px;margin-bottom:12px;">🌿</div>
            <h2 style="color:#172B4D;margin:0 0 8px 0;">BambooHR Connected!</h2>
            <p style="color:#626F86;font-size:14px;margin-bottom:24px;">Your BambooHR organization has been successfully authorized. Closing this window and returning to Nexus AI...</p>
            <button onclick="window.close()" style="background:#73C41D;color:#fff;border:none;border-radius:6px;padding:10px 20px;font-weight:600;cursor:pointer;">Close Window</button>
          </div>
          <script>
            try {
              if (window.opener) {
                window.opener.postMessage({ type: 'BAMBOO_AUTH_SUCCESS' }, '*');
              }
              try { localStorage.setItem('nexus_bamboo_auth_success', Date.now().toString()); } catch (e) {}
              setTimeout(() => { window.close(); }, 1200);
            } catch(e) {}
          </script>
        </body></html>`,
      headers: { 'Content-Type': ['text/html'] },
      statusCode: 200
    };
  } catch (err) {
    return {
      body: `<!DOCTYPE html><html><body style="font-family:sans-serif;text-align:center;padding:50px;">
        <h2 style="color:#BF2600;">BambooHR Connection Error</h2>
        <p>${err.message}</p>
        <button onclick="window.close()" style="margin-top:16px;padding:8px 16px;">Close</button>
      </body></html>`,
      headers: { 'Content-Type': ['text/html'] },
      statusCode: 500
    };
  }
}

/**
 * Scheduled Sync & Reconciliation Trigger Handler
 * Runs on Forge scheduledTrigger:
 *   1. Checks each active tenant's schedule interval & last run timestamp
 *   2. Step 1: Syncs fresh live data from all integrated apps into database
 *   3. Step 2: Reconciles strictly from that freshly synced database data and persists conflicts
 */
function parseScheduleIntervalMs(interval) {
  switch (interval) {
    case '30m': return 30 * 60 * 1000;
    case '1h': return 60 * 60 * 1000;
    case '2h': return 2 * 60 * 60 * 1000;
    case '6h': return 6 * 60 * 60 * 1000;
    case '12h': return 12 * 60 * 60 * 1000;
    case '24h': return 24 * 60 * 60 * 1000;
    default: return 60 * 60 * 1000;
  }
}

export async function scheduledSyncHandler(event, context) {
  try {
    const rawContextCloudId = context?.cloudId || event?.context?.cloudId;
    const contextCloudId = rawContextCloudId
      ? scopeCloudIdByEnv(rawContextCloudId, context?.environmentType || event?.context?.environmentType)
      : null;
    const storedTenants = (await storageService.get('nexus:active_tenants')) || [];
    const tenantSet = new Set(Array.isArray(storedTenants) ? storedTenants : []);
    if (contextCloudId) tenantSet.add(contextCloudId);
    if (tenantSet.size === 0) tenantSet.add('default-org');

    const results = [];
    const digestIntervalMap = {
      hourly: 60 * 60 * 1000,
      daily: 24 * 60 * 60 * 1000,
      weekly: 7 * 24 * 60 * 60 * 1000
    };

    for (const tenantId of tenantSet) {
      try {
        // 0. Poll Jira Personal Data Reporting API (once per 24h per tenant)
        await personalDataReportingService.pollAndProcess(tenantId).catch(() => {});

        // 1. Strictly sync integrated apps -> database ONLY when tenant's configured Connections frequency is due
        const syncRes = await syncIntegratedAppsToDatabase(tenantId, { force: false });

        // 2. Check if scheduled Weekly / Daily / Hourly Admin Email Digest is due for this tenant
        let digestResult = null;
        try {
          const { adminEmail, adminName, savedNotif } = await resolveTenantAdminContact(tenantId);
          const digestMode = savedNotif.emailDigest || 'weekly';
          const digestMs = digestIntervalMap[digestMode];
          if (adminEmail && digestMs) {
            const lastDigestIso = await storageService.get(`tenant:${tenantId}:last_digest_sent_at`).catch(() => null);
            const lastDigestMs = lastDigestIso ? new Date(lastDigestIso).getTime() : 0;
            if (!lastDigestMs || (Date.now() - lastDigestMs) >= (digestMs - 120000)) {
              const digestLabel = digestMode === 'weekly' ? 'Weekly' : digestMode === 'daily' ? 'Daily' : 'Hourly';
              digestResult = await sendTenantAdminDigest(tenantId, { adminEmail, adminName, digestLabel });
              if (digestResult?.success) {
                await storageService.set(`tenant:${tenantId}:last_digest_sent_at`, new Date().toISOString()).catch(() => {});
              }
            }
          }

          // 3. Check JSM Remediation SLA Warnings (tasks within 2 hours of SLA deadline)
          if (adminEmail && savedNotif.alertSlaWarning !== false) {
            try {
              const plansRes = await remediationPlanService.getPlans(tenantId, {}).catch(() => ({}));
              const plans = plansRes?.plans || [];
              const now = Date.now();
              const twoHoursMs = 2 * 60 * 60 * 1000;
              for (const plan of plans) {
                if (['RESOLVED', 'VERIFIED', 'CANCELLED'].includes(String(plan.status || '').toUpperCase())) continue;
                for (const t of (plan.tasks || [])) {
                  if (['RESOLVED', 'VERIFIED', 'COMPLETED'].includes(String(t.status || '').toUpperCase())) continue;
                  if (t.dueDate || t.due_date) {
                    const dueMs = new Date(t.dueDate || t.due_date).getTime();
                    const diff = dueMs - now;
                    if (diff > 0 && diff <= twoHoursMs) {
                      const alertKey = `tenant:${tenantId}:sla_alert:${t.id || t.taskId}`;
                      const alreadyAlerted = await storageService.get(alertKey).catch(() => null);
                      if (!alreadyAlerted) {
                        const mins = Math.max(1, Math.round(diff / 60000));
                        await emailNotificationService.sendSlaWarningAlert({
                          adminEmail,
                          adminName,
                          taskTitle: t.title || 'Remediation Action',
                          planId: plan.id,
                          remainingTime: mins < 60 ? `${mins} minutes` : `${(mins / 60).toFixed(1)} hours`,
                          assignee: t.assignedTo || plan.assignedTo || 'Unassigned'
                        }).catch(() => {});
                        await storageService.set(alertKey, true).catch(() => {});
                      }
                    }
                  }
                }
              }
            } catch (slaErr) {
              console.warn('[SLA Alert] SLA evaluation notice:', slaErr.message);
            }
          }
        } catch (digestErr) {
          console.warn(`[Scheduled Digest] Tenant "${tenantId}" notice:`, digestErr.message);
        }

        results.push({
          tenantId,
          success: Boolean(syncRes?.success),
          skipped: Boolean(syncRes?.skipped),
          reason: syncRes?.reason || null,
          totalRetrieved: syncRes?.totalRetrieved ?? 0,
          syncedAt: syncRes?.syncedAt || null,
          digestSent: Boolean(digestResult?.success)
        });
      } catch (tenantErr) {
        console.warn(`[Scheduled Sync] Tenant "${tenantId}" error:`, tenantErr.message);
        results.push({ tenantId, success: false, error: tenantErr.message });
      }
    }

    return { success: true, executedAt: new Date().toISOString(), results };
  } catch (err) {
    console.error('[Scheduled Sync] Fatal handler error:', err.message);
    return { success: false, error: err.message };
  }
}
