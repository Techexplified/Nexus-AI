import api, { route, asUser, asApp } from '@forge/api';
import { storageService } from './storageService.js';
import { connectorSyncStateService } from './connectorSyncStateService.js';
import { isTestTenant } from './config.js';

/**
 * Jira Service Management (JSM) Service
 * Queries JSM Service Desk requests and Jira issues via Atlassian Forge REST API.
 */

const getSampleIso = (hoursAgo = 0) => new Date(Date.now() - hoursAgo * 3600000).toISOString();

// Fallback high-fidelity JSM requests for development, sandbox, or Jira sites before tickets are logged
const SAMPLE_JSM_TICKETS = [
  {
    id: 'jsm-101',
    key: 'ITSM-2381',
    summary: 'Hardware Custodian Verification - MBP-1438 (Priya Shah)',
    requestType: 'Hardware Request',
    project: 'IT Service Management (ITSM)',
    status: 'In Progress',
    statusColor: '#0052CC',
    priority: 'High',
    priorityColor: '#BF2600',
    reporter: 'Maya Chen',
    reporterEmail: 'm.chen@nexus.io',
    assignee: 'Maya Chen',
    assigneeEmail: 'm.chen@nexus.io',
    created: getSampleIso(2),
    sla: 'Within SLA (2h remaining)',
    slaBreached: false
  },
  {
    id: 'jsm-102',
    key: 'JSM-4902',
    summary: 'Offboarding Access Revocation - Jordan Lee (Terminated worker)',
    requestType: 'Access & Identity',
    project: 'Global Service Desk (JSM)',
    status: 'Open',
    statusColor: '#BF2600',
    priority: 'Highest',
    priorityColor: '#BF2600',
    reporter: 'HR Automation Gateway',
    reporterEmail: 'hr-sync@nexus.io',
    assignee: 'Unassigned',
    assigneeEmail: null,
    created: getSampleIso(4),
    sla: 'SLA at Risk (35m remaining)',
    slaBreached: false
  },
  {
    id: 'jsm-103',
    key: 'ITSM-2376',
    summary: 'Create Missing Asset Record - Dell XPS WIN-9281',
    requestType: 'Asset Provisioning',
    project: 'IT Service Management (ITSM)',
    status: 'In Progress',
    statusColor: '#0052CC',
    priority: 'High',
    priorityColor: '#BF2600',
    reporter: 'Alex Morgan',
    reporterEmail: 'a.morgan@nexus.io',
    assignee: 'Alex Morgan',
    assigneeEmail: 'a.morgan@nexus.io',
    created: getSampleIso(26),
    sla: 'Within SLA',
    slaBreached: false
  },
  {
    id: 'jsm-104',
    key: 'ITSM-2365',
    summary: 'Mobile Device Patch & MDM Alignment - IPHN-7742 (Sam Rivera)',
    requestType: 'Mobile Support',
    project: 'IT Service Management (ITSM)',
    status: 'Waiting for Customer',
    statusColor: '#974F0C',
    priority: 'Medium',
    priorityColor: '#FF8B00',
    reporter: 'Nina Patel',
    reporterEmail: 'n.patel@nexus.io',
    assignee: 'Nina Patel',
    assigneeEmail: 'n.patel@nexus.io',
    created: getSampleIso(48),
    sla: 'Customer Pending',
    slaBreached: false
  },
  {
    id: 'jsm-105',
    key: 'JSM-4889',
    summary: 'Administrative Cloud Account MFA Enforcement Review',
    requestType: 'Security Incident',
    project: 'Global Service Desk (JSM)',
    status: 'Under Review',
    statusColor: '#6554C0',
    priority: 'Highest',
    priorityColor: '#BF2600',
    reporter: 'Nexus AI Automated Guard',
    reporterEmail: 'security@nexus.io',
    assignee: 'DevOps Security Team',
    assigneeEmail: 'secops@nexus.io',
    created: getSampleIso(28),
    sla: 'Within SLA',
    slaBreached: false
  },
  {
    id: 'jsm-106',
    key: 'ITSM-2350',
    summary: 'New Employee Laptop & Peripherals Kit Delivery (Engineering)',
    requestType: 'Equipment Request',
    project: 'IT Service Management (ITSM)',
    status: 'Resolved',
    statusColor: '#006644',
    priority: 'Low',
    priorityColor: '#44546F',
    reporter: 'Marcus Vance',
    reporterEmail: 'm.vance@nexus.io',
    assignee: 'Alex Morgan',
    assigneeEmail: 'a.morgan@nexus.io',
    created: getSampleIso(72),
    sla: 'Met SLA (Resolved in 4h)',
    slaBreached: false
  }
];

export const jsmService = {
  /**
   * Explicitly tests live connectivity to Jira Service Management REST API and connects the tenant
   */
  async connect(cloudId) {
    const reqFn = (typeof asUser === 'function' ? asUser() : null)?.requestJira ||
                  (typeof asApp === 'function' ? asApp() : null)?.requestJira ||
                  api?.requestJira;

    const isTest = isTestTenant(cloudId);
    let apiReachable = false;
    let apiError = null;

    if (typeof reqFn === 'function') {
      try {
        // Verify live Jira Service Desk or Search REST API access in real time
        let probeRes = await reqFn(route`/rest/servicedeskapi/servicedesk`);
        if (!probeRes || !probeRes.ok) {
          probeRes = await reqFn(route`/rest/api/3/search?jql=order by created DESC&maxResults=1&fields=summary`);
        }
        if (probeRes && probeRes.ok) {
          apiReachable = true;
        } else if (probeRes) {
          apiError = `Jira Service Management API returned HTTP ${probeRes.status}. Verify read:jira-work and read:servicedesk-request permissions.`;
        }
      } catch (err) {
        apiError = err?.message || 'Unable to communicate with Jira Service Management REST API.';
      }
    } else if (!isTest) {
      apiError = 'Jira Cloud Forge API context is unavailable in standalone mode. Open inside Jira Cloud to connect live.';
    }

    if (!apiReachable && !isTest) {
      throw new Error(apiError || 'Failed to connect to Jira Service Management REST API.');
    }

    await storageService.saveConfig(cloudId, {
      jsmConnected: true,
      jsmConnectedAt: new Date().toISOString()
    });

    const issuesResult = await this.getIssues(cloudId, { markConnected: true });
    await storageService.logAuditEvent(cloudId, {
      type: 'auth',
      iconType: 'success',
      title: 'Jira Service Management Connected',
      desc: `Connected Jira Service Management REST API (${issuesResult.count || 0} tickets discovered).`,
      actor: 'Nexus AI'
    });

    return {
      ...issuesResult,
      connected: true
    };
  },

  /**
   * Disconnects Jira Service Management integration for this tenant
   */
  async disconnect(cloudId) {
    await Promise.all([
      storageService.saveConfig(cloudId, {
        jsmConnected: false,
        jsmTicketsCount: 0,
        jsmLastSync: 'Never',
        jsmLastSyncAt: null
      }),
      connectorSyncStateService.recordSync(cloudId, 'jsm', {
        recordCount: 0,
        status: 'Not Connected',
        syncedAt: null
      })
    ]);
    return { success: true, status: 'Not Connected' };
  },

  /**
   * Fetches Live Tickets & Service Requests from Jira Cloud REST API
   */
  async getIssues(cloudId, options = {}) {
    let liveTickets = null;
    let rawResponse = null;

    try {
      const reqFn = (typeof asUser === 'function' ? asUser() : null)?.requestJira ||
                    (typeof asApp === 'function' ? asApp() : null)?.requestJira ||
                    api?.requestJira;

      if (typeof reqFn === 'function') {
        // Query recent Jira issues & service desk requests
        const searchRes = await reqFn(route`/rest/api/3/search?jql=order by created DESC&maxResults=50&fields=summary,issuetype,status,priority,reporter,assignee,created,project`);
        if (searchRes && searchRes.ok) {
          const searchData = await searchRes.json();
          rawResponse = searchData;
          const issues = searchData.issues || [];

          if (issues.length > 0) {
            liveTickets = issues.map((issue) => {
              const f = issue.fields || {};
              const statusName = f.status?.name || 'Open';
              const statusCategory = f.status?.statusCategory?.key || 'new';
              let statusColor = '#0052CC';
              if (statusCategory === 'done') statusColor = '#006644';
              else if (statusCategory === 'indeterminate') statusColor = '#0052CC';
              else statusColor = '#44546F';

              const priorityName = f.priority?.name || 'Medium';
              let priorityColor = '#FF8B00';
              if (['Highest', 'High', 'Critical'].includes(priorityName)) priorityColor = '#BF2600';
              else if (['Low', 'Lowest'].includes(priorityName)) priorityColor = '#44546F';

              return {
                id: issue.id,
                key: issue.key,
                summary: f.summary || 'No summary provided',
                requestType: f.issuetype?.name || 'Service Request',
                project: f.project?.name || 'Jira Service Management',
                status: statusName,
                statusColor,
                priority: priorityName,
                priorityColor,
                reporter: f.reporter?.displayName || 'Jira User',
                reporterEmail: f.reporter?.emailAddress || null,
                assignee: f.assignee?.displayName || 'Unassigned',
                assigneeEmail: f.assignee?.emailAddress || null,
                created: f.created ? new Date(f.created).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recently',
                sla: statusCategory === 'done' ? 'Resolved' : 'Active SLA',
                slaBreached: false
              };
            });
          }
        }
      }
    } catch (err) {
      console.warn('Error querying live Jira Service Management REST API:', err.message);
    }

    const isLive = Boolean(liveTickets && liveTickets.length > 0);
    const isTest = isTestTenant(cloudId);
    const finalTickets = isLive ? liveTickets : (isTest ? SAMPLE_JSM_TICKETS : []);
    const existingCfg = (await storageService.getConfig(cloudId)) || {};
    const isExplicitlyConnected = Boolean(options.markConnected || existingCfg.jsmConnected === true);

    // NEVER auto-connect JSM on background reads — only persist Connected sync state when explicitly connected
    const syncedAtIso = new Date().toISOString();
    if (isExplicitlyConnected) {
      await Promise.all([
        storageService.saveConfig(cloudId, {
          jsmConnected: true,
          jsmTicketsCount: finalTickets.length,
          jsmLastSync: connectorSyncStateService.formatSyncTimestamp(syncedAtIso),
          jsmLastSyncAt: syncedAtIso
        }),
        connectorSyncStateService.recordSync(cloudId, 'jsm', {
          recordCount: finalTickets.length,
          status: 'Connected',
          syncedAt: syncedAtIso
        })
      ]);
    }

    return {
      success: true,
      count: finalTickets.length,
      isLive,
      source: isLive ? 'Jira Cloud REST API' : (isTest ? 'Authoritative Service Desk Schema (Test)' : 'Jira Service Management REST API'),
      tickets: finalTickets,
      raw: rawResponse || {
        total: finalTickets.length,
        issues: finalTickets,
        note: isLive ? 'Live Jira Service Management REST API integration active.' : (isTest ? 'Test mode JSM tickets mock active.' : 'No service requests found on this site.')
      },
      fetchedAt: new Date().toISOString()
    };
  }
};

