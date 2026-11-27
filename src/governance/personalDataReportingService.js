import api, { asApp, route } from '@forge/api';
import { storageService } from '../services/storageService.js';

const REPORT_INTERVAL_MS = 24 * 60 * 60 * 1000;
const MAX_BATCH_SIZE = 90;

/**
 * Implements Atlassian's Jira Personal Data Reporting API (`POST /rest/api/3/app/report-accounts`).
 * Tracks stored Jira accountIds per tenant, periodically polls Atlassian for closed/updated accounts,
 * and erases or refreshes stored personal data accordingly.
 */
export const personalDataReportingService = {
  async trackAccount(tenantId = 'default-org', accountId) {
    if (!accountId || accountId === 'default-admin' || accountId === 'alex-morgan-admin') return;
    const key = `tenant:${tenantId}:tracked_jira_accounts`;
    const existing = (await storageService.get(key)) || {};
    const next = {
      ...(typeof existing === 'object' && !Array.isArray(existing) ? existing : {}),
      [String(accountId)]: new Date().toISOString()
    };
    await storageService.set(key, next).catch(() => {});
  },

  async eraseAccountData(tenantId, accountId) {
    if (!accountId) return;
    const key = `tenant:${tenantId}:tracked_jira_accounts`;
    const tracked = (await storageService.get(key)) || {};
    if (tracked && typeof tracked === 'object' && tracked[accountId]) {
      delete tracked[accountId];
      await storageService.set(key, tracked).catch(() => {});
    }

    const adminProfile = await storageService.get(`tenant:${tenantId}:admin_profile`).catch(() => null);
    if (adminProfile && adminProfile.accountId === accountId) {
      const deletedEmail = adminProfile.email;
      await storageService.delete(`tenant:${tenantId}:admin_profile`).catch(() => {});
      if (deletedEmail) {
        const notifCfg = await storageService.get(`tenant:${tenantId}:notification_config`).catch(() => null);
        if (notifCfg && notifCfg.adminEmail === deletedEmail) {
          await storageService.set(`tenant:${tenantId}:notification_config`, {
            ...notifCfg,
            adminEmail: ''
          }).catch(() => {});
        }
      }
    }
  },

  async refreshAccountData(tenantId, accountId, requestJira) {
    const nowIso = new Date().toISOString();
    const key = `tenant:${tenantId}:tracked_jira_accounts`;
    const tracked = (await storageService.get(key)) || {};
    if (tracked && typeof tracked === 'object') {
      tracked[accountId] = nowIso;
      await storageService.set(key, tracked).catch(() => {});
    }

    const adminProfile = await storageService.get(`tenant:${tenantId}:admin_profile`).catch(() => null);
    if (adminProfile && adminProfile.accountId === accountId && typeof requestJira === 'function') {
      try {
        const res = await requestJira(route`/rest/api/3/user?accountId=${accountId}`);
        if (res && res.ok) {
          const user = await res.json();
          await storageService.set(`tenant:${tenantId}:admin_profile`, {
            accountId,
            displayName: user.displayName || 'Administrator',
            email: (user.emailAddress || '').trim(),
            updatedAt: nowIso
          }).catch(() => {});
        }
      } catch (e) {}
    }
  },

  async pollAndProcess(tenantId = 'default-org', { force = false } = {}) {
    if (!force) {
      const lastIso = await storageService.get(`tenant:${tenantId}:last_pd_report_at`).catch(() => null);
      if (lastIso) {
        const elapsed = Date.now() - new Date(lastIso).getTime();
        if (!isNaN(elapsed) && elapsed < REPORT_INTERVAL_MS) {
          return { skipped: true, reason: 'within_24h_interval' };
        }
      }
    }

    const tracked = (await storageService.get(`tenant:${tenantId}:tracked_jira_accounts`)) || {};
    const adminProfile = await storageService.get(`tenant:${tenantId}:admin_profile`).catch(() => null);

    const accountMap = new Map();
    if (tracked && typeof tracked === 'object' && !Array.isArray(tracked)) {
      for (const [id, updatedAt] of Object.entries(tracked)) {
        if (id) accountMap.set(id, updatedAt || new Date().toISOString());
      }
    }
    if (adminProfile?.accountId && !accountMap.has(adminProfile.accountId)) {
      accountMap.set(adminProfile.accountId, adminProfile.updatedAt || new Date().toISOString());
    }

    if (accountMap.size === 0) {
      return { checked: 0, closed: 0, updated: 0 };
    }

    const requestJira = (typeof asApp === 'function' ? asApp() : null)?.requestJira || api?.requestJira;
    if (typeof requestJira !== 'function') {
      return { checked: 0, closed: 0, updated: 0, skipped: true };
    }

    const entries = Array.from(accountMap.entries()).map(([accountId, updatedAt]) => ({
      accountId,
      updatedAt
    }));

    let closedCount = 0;
    let updatedCount = 0;

    for (let i = 0; i < entries.length; i += MAX_BATCH_SIZE) {
      const batch = entries.slice(i, i + MAX_BATCH_SIZE);
      const res = await requestJira(route`/rest/api/3/app/report-accounts`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ accounts: batch })
      });

      if (!res || !res.ok) continue;
      const data = await res.json().catch(() => ({}));
      const reported = Array.isArray(data?.accounts) ? data.accounts : [];

      for (const item of reported) {
        if (!item?.accountId) continue;
        if (item.status === 'closed') {
          await this.eraseAccountData(tenantId, item.accountId);
          closedCount += 1;
        } else if (item.status === 'updated') {
          await this.refreshAccountData(tenantId, item.accountId, requestJira);
          updatedCount += 1;
        }
      }
    }

    await storageService.set(`tenant:${tenantId}:last_pd_report_at`, new Date().toISOString()).catch(() => {});
    return { checked: entries.length, closed: closedCount, updated: updatedCount };
  }
};

