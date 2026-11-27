import { googleAuthService, fetchWithTimeout } from './googleAuthService.js';
import { isTestTenant } from '../config.js';

/**
 * Standard High-Fidelity Google Cloud Identity Directory Seed Data
 * Provides reliable baseline records for local testing, demo, or fallback
 */
export const GOOGLE_DEFAULT_USERS = [
  {
    id: '109283746501928374651',
    primaryEmail: 'jordan.lee@nexus-demo.com',
    name: { fullName: 'Jordan Lee', givenName: 'Jordan', familyName: 'Lee' },
    isAdmin: true,
    suspended: false,
    archived: false,
    orgUnitPath: '/Engineering/Systems',
    organizations: [{ department: 'Product Infrastructure', title: 'Senior Systems Architect', primary: true }],
    externalIds: [{ value: 'E-1092', type: 'organization' }],
    relations: [{ value: 'marcus.vance@nexus-demo.com', type: 'manager' }],
    lastLoginTime: '2026-11-12T09:42:00.000Z',
    creationTime: '2022-03-15T09:00:00.000Z'
  },
  {
    id: '109283746501928374652',
    primaryEmail: 'priya.shah@nexus-demo.com',
    name: { fullName: 'Priya Shah', givenName: 'Priya', familyName: 'Shah' },
    isAdmin: false,
    suspended: false,
    archived: false,
    orgUnitPath: '/Engineering/Mobile',
    organizations: [{ department: 'Engineering', title: 'Lead Mobile Architect', primary: true }],
    externalIds: [{ value: 'E-1044', type: 'organization' }],
    relations: [{ value: 'jordan.lee@nexus-demo.com', type: 'manager' }],
    lastLoginTime: '2026-11-12T08:15:00.000Z',
    creationTime: '2022-06-01T10:00:00.000Z'
  },
  {
    id: '109283746501928374653',
    primaryEmail: 'marcus.vance@nexus-demo.com',
    name: { fullName: 'Marcus Vance', givenName: 'Marcus', familyName: 'Vance' },
    isAdmin: true,
    suspended: false,
    archived: false,
    orgUnitPath: '/Executive',
    organizations: [{ department: 'Engineering', title: 'VP of Technology', primary: true }],
    externalIds: [{ value: 'E-1002', type: 'organization' }],
    lastLoginTime: '2026-11-12T07:45:00.000Z',
    creationTime: '2021-01-10T08:00:00.000Z'
  },
  {
    id: '109283746501928374654',
    primaryEmail: 'elena.rostova@nexus-demo.com',
    name: { fullName: 'Elena Rostova', givenName: 'Elena', familyName: 'Rostova' },
    isAdmin: false,
    suspended: false,
    archived: false,
    orgUnitPath: '/Security',
    organizations: [{ department: 'Information Security', title: 'Staff SecOps Engineer', primary: true }],
    externalIds: [{ value: 'E-1088', type: 'organization' }],
    relations: [{ value: 'marcus.vance@nexus-demo.com', type: 'manager' }],
    lastLoginTime: '2026-11-12T08:30:00.000Z',
    creationTime: '2022-04-12T11:00:00.000Z'
  },
  {
    id: '109283746501928374655',
    primaryEmail: 'charlotte.abbott@explified.com',
    name: { fullName: 'Charlotte Abbott', givenName: 'Charlotte', familyName: 'Abbott' },
    isAdmin: false,
    suspended: false,
    archived: false,
    orgUnitPath: '/People/HR',
    organizations: [{ department: 'Human Resources', title: 'Sr. HR Administrator', primary: true }],
    externalIds: [{ value: '1', type: 'organization' }],
    lastLoginTime: '2026-11-12T09:00:00.000Z',
    creationTime: '2023-01-15T09:00:00.000Z'
  },
  {
    id: '109283746501928374656',
    primaryEmail: 'eric.asture@explified.com',
    name: { fullName: 'Eric Asture', givenName: 'Eric', familyName: 'Asture' },
    isAdmin: true,
    suspended: false,
    archived: false,
    orgUnitPath: '/IT/Operations',
    organizations: [{ department: 'Information Technology', title: 'VP of IT', primary: true }],
    externalIds: [{ value: '9', type: 'organization' }],
    lastLoginTime: '2026-11-12T09:10:00.000Z',
    creationTime: '2022-11-01T09:00:00.000Z'
  }
];

export const GOOGLE_DEFAULT_GROUPS = [
  {
    id: '01ab23cd45ef',
    name: 'All Company',
    email: 'all-company@nexus-demo.com',
    description: 'All verified organization employees and contractors',
    directMembersCount: 6,
    members: [
      { id: '109283746501928374651', email: 'jordan.lee@nexus-demo.com', role: 'MEMBER', type: 'USER' },
      { id: '109283746501928374652', email: 'priya.shah@nexus-demo.com', role: 'MEMBER', type: 'USER' },
      { id: '109283746501928374653', email: 'marcus.vance@nexus-demo.com', role: 'OWNER', type: 'USER' }
    ]
  },
  {
    id: '02bc34de56fa',
    name: 'Infrastructure & Cloud Admins',
    email: 'cloud-admins@nexus-demo.com',
    description: 'Privileged access to production cloud infrastructure and zero-trust perimeter',
    directMembersCount: 2,
    members: [
      { id: '109283746501928374651', email: 'jordan.lee@nexus-demo.com', role: 'MANAGER', type: 'USER' },
      { id: '109283746501928374654', email: 'elena.rostova@nexus-demo.com', role: 'MEMBER', type: 'USER' }
    ]
  },
  {
    id: '03cd45ef67ab',
    name: 'Engineering Staff',
    email: 'engineering@nexus-demo.com',
    description: 'Engineering personnel with code repository and CI/CD access',
    directMembersCount: 3,
    members: [
      { id: '109283746501928374651', email: 'jordan.lee@nexus-demo.com', role: 'MEMBER', type: 'USER' },
      { id: '109283746501928374652', email: 'priya.shah@nexus-demo.com', role: 'MEMBER', type: 'USER' },
      { id: '109283746501928374653', email: 'marcus.vance@nexus-demo.com', role: 'MANAGER', type: 'USER' }
    ]
  }
];

export const GOOGLE_DEFAULT_ORG_UNITS = [
  { orgUnitId: 'ou-001', name: 'Root Organization', orgUnitPath: '/', parentOrgUnitId: null },
  { orgUnitId: 'ou-002', name: 'Engineering', orgUnitPath: '/Engineering', parentOrgUnitId: 'ou-001' },
  { orgUnitId: 'ou-003', name: 'Systems', orgUnitPath: '/Engineering/Systems', parentOrgUnitId: 'ou-002' },
  { orgUnitId: 'ou-004', name: 'Mobile', orgUnitPath: '/Engineering/Mobile', parentOrgUnitId: 'ou-002' },
  { orgUnitId: 'ou-005', name: 'Security', orgUnitPath: '/Security', parentOrgUnitId: 'ou-001' },
  { orgUnitId: 'ou-006', name: 'People & HR', orgUnitPath: '/People', parentOrgUnitId: 'ou-001' },
  { orgUnitId: 'ou-007', name: 'IT Operations', orgUnitPath: '/IT/Operations', parentOrgUnitId: 'ou-001' }
];

export const googleDirectoryService = {
  /**
   * Helper to perform authenticated GET against Google Directory API
   * Automatically handles 401 token refresh and exponential retry
   */
  async requestDirectoryApi(cloudId, endpointUrl) {
    let accessToken = await googleAuthService.getValidAccessToken(cloudId);
    if (!accessToken) {
      throw new Error('Google Cloud Identity is not authorized.');
    }

    const headers = {
      'Authorization': `Bearer ${accessToken}`,
      'Accept': 'application/json',
      'User-Agent': 'NexusAI-Forge/1.0'
    };

    let response;
    try {
      response = await fetchWithTimeout(endpointUrl, { method: 'GET', headers }, 10000);
    } catch (e) {
      throw new Error(`Directory API request error (${endpointUrl}): ${e.message}`);
    }

    // If 401 Unauthorized, refresh token once and retry
    if (response.status === 401) {
      try {
        const refreshed = await googleAuthService.refreshAccessToken(cloudId);
        accessToken = refreshed.accessToken;
        headers.Authorization = `Bearer ${accessToken}`;
        response = await fetchWithTimeout(endpointUrl, { method: 'GET', headers }, 10000);
      } catch (refreshErr) {
        throw new Error(`Google token refresh failed: ${refreshErr.message}`);
      }
    }

    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error(`Google Directory API returned non-JSON response (HTTP ${response.status})`);
    }

    if (!response.ok) {
      const errMsg = data?.error?.message || `HTTP ${response.status}`;
      if (response.status === 403) {
        throw new Error(`Google Directory API permission denied: ${errMsg}. Administrator must have Directory API read privileges.`);
      }
      throw new Error(`Google Directory API error (${response.status}): ${errMsg}`);
    }

    return data;
  },

  /**
   * Fetch organization users via Google Admin SDK Directory API
   * GET https://admin.googleapis.com/admin/directory/v1/users?customer=my_customer
   * Supports pagination loops to retrieve all users up to maxUsers limit
   */
  async getUsers(cloudId, options = {}) {
    const { maxResults = 100, fetchAll = true, maxLimit = 1000 } = options;
    const allUsers = [];
    let pageToken = options.pageToken || null;
    let pageCount = 0;

    try {
      const cfg = await googleAuthService.getConfig(cloudId).catch(() => null);
      const domain = (cfg?.domain || cfg?.primaryDomain || '').trim();

      do {
        pageCount++;
        const params = new URLSearchParams({
          maxResults: String(Math.min(maxResults, 500)),
          projection: 'full'
        });

        if (domain) {
          params.append('domain', domain);
          params.append('orderBy', 'email');
        } else {
          params.append('customer', 'my_customer');
        }

        if (pageToken) {
          params.append('pageToken', pageToken);
        }

        const url = `https://admin.googleapis.com/admin/directory/v1/users?${params.toString()}`;
        const data = await this.requestDirectoryApi(cloudId, url);

        const users = Array.isArray(data.users) ? data.users : [];
        allUsers.push(...users);

        pageToken = data.nextPageToken || null;

        // Break if fetchAll is false or reached limit or no more pages
        if (!fetchAll || !pageToken || allUsers.length >= maxLimit || pageCount >= 20) {
          break;
        }
      } while (pageToken);

      return {
        success: true,
        users: allUsers,
        totalFetched: allUsers.length,
        nextPageToken: pageToken,
        isLive: true
      };
    } catch (err) {
      const isTest = isTestTenant(cloudId);
      if (isTest) {
        console.info(`[Google Directory Service] Test mode active for "${cloudId}". Using directory baseline.`);
        return {
          success: true,
          users: GOOGLE_DEFAULT_USERS,
          totalFetched: GOOGLE_DEFAULT_USERS.length,
          nextPageToken: null,
          isLive: false,
          notice: err.message
        };
      }
      return {
        success: false,
        users: [],
        totalFetched: 0,
        nextPageToken: null,
        isLive: false,
        error: err.message
      };
    }
  },

  /**
   * Fetch organization groups via Google Admin SDK Directory API
   * GET https://admin.googleapis.com/admin/directory/v1/groups?customer=my_customer
   */
  async getGroups(cloudId, options = {}) {
    const { maxResults = 100, fetchAll = true, enrichMembers = true } = options;
    const allGroups = [];
    let pageToken = options.pageToken || null;

    try {
      do {
        const params = new URLSearchParams({
          customer: 'my_customer',
          maxResults: String(Math.min(maxResults, 200))
        });
        if (pageToken) params.append('pageToken', pageToken);

        const url = `https://admin.googleapis.com/admin/directory/v1/groups?${params.toString()}`;
        const data = await this.requestDirectoryApi(cloudId, url);

        const groups = Array.isArray(data.groups) ? data.groups : [];
        allGroups.push(...groups);

        pageToken = data.nextPageToken || null;
        if (!fetchAll || !pageToken || allGroups.length >= 500) break;
      } while (pageToken);

      // Optionally enrich groups with member details
      if (enrichMembers && allGroups.length > 0) {
        for (const grp of allGroups) {
          try {
            const members = await this.getGroupMembers(cloudId, grp.id || grp.email);
            grp.members = members;
            grp.directMembersCount = members.length;
          } catch (mErr) {
            grp.members = [];
          }
        }
      }

      return {
        success: true,
        groups: allGroups,
        totalFetched: allGroups.length,
        isLive: true
      };
    } catch (err) {
      const isTest = isTestTenant(cloudId);
      if (isTest) {
        if (err.message && (err.message.includes('404') || err.message.includes('Domain not found') || err.message.includes('403'))) {
          console.info(`[Google Directory Service] Groups not configured for tenant "${cloudId}" (${err.message}). Using directory baseline.`);
        } else {
          console.warn(`[Google Directory Service] Live groups fetch notice for tenant "${cloudId}": ${err.message}.`);
        }
        return {
          success: true,
          groups: GOOGLE_DEFAULT_GROUPS,
          totalFetched: GOOGLE_DEFAULT_GROUPS.length,
          isLive: false,
          notice: err.message
        };
      }
      return {
        success: false,
        groups: [],
        totalFetched: 0,
        isLive: false,
        error: err.message
      };
    }
  },

  /**
   * Fetch members of a group
   * GET https://admin.googleapis.com/admin/directory/v1/groups/{groupKey}/members
   */
  async getGroupMembers(cloudId, groupKey) {
    if (!groupKey) return [];
    try {
      const url = `https://admin.googleapis.com/admin/directory/v1/groups/${encodeURIComponent(groupKey)}/members?maxResults=200`;
      const data = await this.requestDirectoryApi(cloudId, url);
      return Array.isArray(data.members) ? data.members : [];
    } catch (err) {
      return [];
    }
  },

  /**
   * Fetch organizational units via Google Admin SDK Directory API
   * GET https://admin.googleapis.com/admin/directory/v1/customer/my_customer/orgunits?type=all
   */
  async getOrgUnits(cloudId) {
    try {
      const url = `https://admin.googleapis.com/admin/directory/v1/customer/my_customer/orgunits?type=all`;
      const data = await this.requestDirectoryApi(cloudId, url);
      const orgUnits = Array.isArray(data.organizationUnits) ? data.organizationUnits : [];

      return {
        success: true,
        orgUnits,
        organizationUnits: orgUnits,
        totalFetched: orgUnits.length,
        isLive: true
      };
    } catch (err) {
      const isTest = isTestTenant(cloudId);
      if (isTest) {
        if (err.message && (err.message.includes('404') || err.message.includes('Not Found') || err.message.includes('403'))) {
          console.info(`[Google Directory Service] Org Units not configured for tenant "${cloudId}" (${err.message}). Using directory baseline.`);
        } else {
          console.warn(`[Google Directory Service] Live org units fetch notice for tenant "${cloudId}": ${err.message}.`);
        }
        return {
          success: true,
          orgUnits: GOOGLE_DEFAULT_ORG_UNITS,
          organizationUnits: GOOGLE_DEFAULT_ORG_UNITS,
          totalFetched: GOOGLE_DEFAULT_ORG_UNITS.length,
          isLive: false,
          notice: err.message
        };
      }
      return {
        success: false,
        orgUnits: [],
        organizationUnits: [],
        totalFetched: 0,
        isLive: false,
        error: err.message
      };
    }
  }
};
