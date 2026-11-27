import crypto from 'crypto';
import { db, initDbSchema } from './db.js';
import { storageService } from './storageService.js';
import { sanitizeLog } from './config.js';

// Strip secrets, bearer tokens, or sensitive hashes from raw data before returning to client
function sanitizeForViewer(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const clone = Array.isArray(obj) ? [...obj] : { ...obj };
  const sensitiveKeys = ['clientSecret', 'client_secret', 'accessToken', 'access_token', 'refreshToken', 'refresh_token', 'apiKey', 'api_key', 'password', 'client_secret'];
  
  for (const key of Object.keys(clone)) {
    if (sensitiveKeys.includes(key.toLowerCase())) {
      clone[key] = '[REDACTED_SECRET]';
    } else if (typeof clone[key] === 'object' && clone[key] !== null) {
      clone[key] = sanitizeForViewer(clone[key]);
    }
  }
  return clone;
}

// Coerce potentially nested provider objects (e.g. Miradore {Name, Email, Firstname, Lastname}) to a clean string
function safeStr(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (typeof val === 'object') {
    if (typeof val.Name === 'string' && val.Name.trim()) return val.Name.trim();
    if (typeof val.name === 'string' && val.name.trim()) return val.name.trim();
    const fn = typeof (val.Firstname ?? val.firstName ?? val.FirstName) === 'string' ? (val.Firstname ?? val.firstName ?? val.FirstName).trim() : '';
    const ln = typeof (val.Lastname ?? val.lastName ?? val.LastName) === 'string' ? (val.Lastname ?? val.lastName ?? val.LastName).trim() : '';
    if (fn || ln) return `${fn} ${ln}`.trim();
    if (typeof (val.Email ?? val.email) === 'string' && (val.Email ?? val.email).trim()) return (val.Email ?? val.email).trim();
  }
  return '';
}

export const sourceDataService = {
  /**
   * Ensure database schema is ready
   */
  async ensureSchema() {
    return initDbSchema();
  },

  /**
   * Start a new sync job record
   */
  async startSyncJob(organizationId, integrationId, provider, metadata = {}) {
    await this.ensureSchema();
    const jobId = `sync-${provider}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const sql = `
      INSERT INTO sync_jobs (id, organization_id, integration_id, provider, status, records_fetched, records_stored, metadata, started_at)
      VALUES ($1, $2, $3, $4, 'running', 0, 0, $5, NOW())
    `;
    const params = [jobId, organizationId, integrationId, provider, JSON.stringify(metadata)];

    try {
      await db.query(sql, params);
    } catch (e) {
      console.warn('startSyncJob query notice:', e.message);
    }

    // Also persist in local table map for rapid retrieval
    db.memoryTables.sync_jobs.set(jobId, {
      id: jobId,
      organization_id: organizationId,
      integration_id: integrationId,
      provider,
      status: 'running',
      records_fetched: 0,
      records_stored: 0,
      metadata,
      started_at: new Date().toISOString()
    });

    return jobId;
  },

  /**
   * Finish / update a sync job status
   */
  async completeSyncJob(jobId, { status = 'success', recordsFetched = 0, recordsStored = 0, errorMessage = null } = {}) {
    const sql = `
      UPDATE sync_jobs 
      SET status = $1, records_fetched = $2, records_stored = $3, error_message = $4, completed_at = NOW()
      WHERE id = $5
    `;
    try {
      await db.query(sql, [status, recordsFetched, recordsStored, errorMessage, jobId]);
    } catch (e) {
      console.warn('completeSyncJob query notice:', e.message);
    }

    const existing = db.memoryTables.sync_jobs.get(jobId);
    if (existing) {
      existing.status = status;
      existing.records_fetched = recordsFetched;
      existing.records_stored = recordsStored;
      existing.error_message = errorMessage;
      existing.completed_at = new Date().toISOString();
    }
  },

  /**
   * Retrieve recent sync jobs for an organization
   */
  async getSyncJobs(organizationId, { provider = null, limit = 20 } = {}) {
    await this.ensureSchema();
    let sql = `SELECT * FROM sync_jobs WHERE organization_id = $1`;
    const params = [organizationId];

    if (provider) {
      sql += ` AND provider = $2`;
      params.push(provider);
    }

    sql += ` ORDER BY started_at DESC LIMIT ${parseInt(limit, 10) || 20}`;

    try {
      const res = await db.query(sql, params);
      if (res && res.rows && res.rows.length > 0) {
        return res.rows;
      }
    } catch (e) {
      console.warn('getSyncJobs query notice:', e.message);
    }

    // Fallback to memory
    const list = [];
    for (const job of db.memoryTables.sync_jobs.values()) {
      if (job.organization_id === organizationId && (!provider || job.provider === provider)) {
        list.push(job);
      }
    }
    return list.sort((a, b) => new Date(b.started_at) - new Date(a.started_at)).slice(0, limit);
  },

  /**
   * Ingest BambooHR Employees into Source Data Model
   */
  async ingestBambooEmployees(organizationId, syncJobId, rawResponse) {
    await this.ensureSchema();
    const employees = Array.isArray(rawResponse?.employees) 
      ? rawResponse.employees 
      : (Array.isArray(rawResponse) ? rawResponse : []);

    let storedCount = 0;
    const nowIso = new Date().toISOString();
    const rowMap = new Map();

    for (const emp of employees) {
      const sourceRecordId = String(emp.id || emp.employeeNumber || emp.workEmail || `emp-${storedCount}`);
      const firstName = emp.firstName || emp.first_name || '';
      const lastName = emp.lastName || emp.last_name || '';
      const displayName = emp.displayName || `${firstName} ${lastName}`.trim() || 'Unnamed Employee';
      const workEmail = (emp.workEmail || emp.work_email || emp.email || '').toLowerCase();
      const employeeNumber = String(emp.employeeNumber || emp.employee_number || emp.id || '');
      const department = emp.department || '';
      const jobTitle = emp.jobTitle || emp.job_title || '';
      const employmentStatus = emp.status || emp.employmentStatus || (emp.terminationDate ? 'Terminated' : 'Active');
      const hireDate = emp.hireDate || emp.hire_date || '';
      const terminationDate = emp.terminationDate || emp.termination_date || null;
      const rawPayload = JSON.stringify(emp);

      const id = `bamboo-emp-${organizationId}-${sourceRecordId}`;
      rowMap.set(sourceRecordId, [
        id, organizationId, sourceRecordId,
        firstName, lastName, displayName, workEmail, employeeNumber, department,
        jobTitle, employmentStatus, hireDate, terminationDate, rawPayload,
        syncJobId
      ]);

      // Keep unified cache updated
      const memoryRecord = {
        id,
        organization_id: organizationId,
        integration_id: 'bamboohr',
        provider: 'bamboohr',
        source_record_id: sourceRecordId,
        source_record_type: 'employee',
        first_name: firstName,
        last_name: lastName,
        display_name: displayName,
        work_email: workEmail,
        employee_number: employeeNumber,
        department,
        job_title: jobTitle,
        employment_status: employmentStatus,
        hire_date: hireDate,
        termination_date: terminationDate,
        raw_data: emp,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      };

      db.memoryTables.source_bamboo_employees.set(`${organizationId}:${sourceRecordId}`, memoryRecord);

      // Unified source_records catalog
      db.memoryTables.source_records.set(`${organizationId}:bamboohr:employee:${sourceRecordId}`, {
        id: `sr-${id}`,
        organization_id: organizationId,
        integration_id: 'bamboohr',
        provider: 'bamboohr',
        source_record_id: sourceRecordId,
        source_record_type: 'employee',
        title: displayName,
        subtitle: `${jobTitle || 'Team Member'} · ${department || 'General'}`,
        status: employmentStatus,
        raw_data: emp,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      storedCount++;
    }

    await db.bulkQuery(
      `INSERT INTO source_bamboo_employees (
        id, organization_id, integration_id, provider, source_record_id, source_record_type,
        first_name, last_name, display_name, work_email, employee_number, department,
        job_title, employment_status, hire_date, termination_date, raw_data,
        fetched_at, last_updated_at, sync_job_id
      ) VALUES`,
      Array.from(rowMap.values()),
      (p) => `($${p}, $${p+1}, 'bamboohr', 'bamboohr', $${p+2}, 'employee', $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8}, $${p+9}, $${p+10}, $${p+11}, $${p+12}, $${p+13}, NOW(), NOW(), $${p+14})`,
      `ON CONFLICT (organization_id, provider, source_record_id)
      DO UPDATE SET
        first_name = EXCLUDED.first_name,
        last_name = EXCLUDED.last_name,
        display_name = EXCLUDED.display_name,
        work_email = EXCLUDED.work_email,
        employee_number = EXCLUDED.employee_number,
        department = EXCLUDED.department,
        job_title = EXCLUDED.job_title,
        employment_status = EXCLUDED.employment_status,
        hire_date = EXCLUDED.hire_date,
        termination_date = EXCLUDED.termination_date,
        raw_data = EXCLUDED.raw_data,
        last_updated_at = NOW(),
        sync_job_id = EXCLUDED.sync_job_id`,
      50
    );

    return { fetched: employees.length, stored: storedCount };
  },

  /**
   * Ingest Microsoft Entra ID Users
   */
  async ingestEntraUsers(organizationId, syncJobId, rawResponse) {
    await this.ensureSchema();
    const users = Array.isArray(rawResponse?.value) 
      ? rawResponse.value 
      : (Array.isArray(rawResponse) ? rawResponse : []);

    let storedCount = 0;
    const nowIso = new Date().toISOString();
    const rowMap = new Map();

    for (const u of users) {
      const sourceRecordId = String(u.id || u.userPrincipalName || `entra-${storedCount}`);
      const displayName = u.displayName || u.userPrincipalName || 'Unnamed User';
      const userPrincipalName = (u.userPrincipalName || '').toLowerCase();
      const mail = (u.mail || u.userPrincipalName || '').toLowerCase();
      const employeeId = u.employeeId ? String(u.employeeId) : null;
      const department = u.department || '';
      const jobTitle = u.jobTitle || '';
      const accountEnabled = u.accountEnabled !== false;
      const createdDateTime = u.createdDateTime || null;
      const rawPayload = JSON.stringify(u);

      const id = `entra-usr-${organizationId}-${sourceRecordId}`;
      rowMap.set(sourceRecordId, [
        id, organizationId, sourceRecordId,
        displayName, userPrincipalName, mail, employeeId, department, jobTitle,
        accountEnabled, createdDateTime, rawPayload, syncJobId
      ]);

      db.memoryTables.source_entra_users.set(`${organizationId}:${sourceRecordId}`, {
        id,
        organization_id: organizationId,
        integration_id: 'entra',
        provider: 'microsoft_entra',
        source_record_id: sourceRecordId,
        source_record_type: 'user',
        display_name: displayName,
        user_principal_name: userPrincipalName,
        mail,
        employee_id: employeeId,
        department,
        job_title: jobTitle,
        account_enabled: accountEnabled,
        created_date_time: createdDateTime,
        raw_data: u,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      db.memoryTables.source_records.set(`${organizationId}:microsoft_entra:user:${sourceRecordId}`, {
        id: `sr-${id}`,
        organization_id: organizationId,
        integration_id: 'entra',
        provider: 'microsoft_entra',
        source_record_id: sourceRecordId,
        source_record_type: 'user',
        title: displayName,
        subtitle: `${userPrincipalName} · ${department || 'General'}`,
        status: accountEnabled ? 'Enabled' : 'Disabled',
        raw_data: u,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      storedCount++;
    }

    await db.bulkQuery(
      `INSERT INTO source_entra_users (
        id, organization_id, integration_id, provider, source_record_id, source_record_type,
        display_name, user_principal_name, mail, employee_id, department, job_title,
        account_enabled, created_date_time, raw_data, fetched_at, last_updated_at, sync_job_id
      ) VALUES`,
      Array.from(rowMap.values()),
      (p) => `($${p}, $${p+1}, 'entra', 'microsoft_entra', $${p+2}, 'user', $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8}, $${p+9}, $${p+10}, $${p+11}, NOW(), NOW(), $${p+12})`,
      `ON CONFLICT (organization_id, provider, source_record_id)
      DO UPDATE SET
        display_name = EXCLUDED.display_name,
        user_principal_name = EXCLUDED.user_principal_name,
        mail = EXCLUDED.mail,
        employee_id = EXCLUDED.employee_id,
        department = EXCLUDED.department,
        job_title = EXCLUDED.job_title,
        account_enabled = EXCLUDED.account_enabled,
        created_date_time = EXCLUDED.created_date_time,
        raw_data = EXCLUDED.raw_data,
        last_updated_at = NOW(),
        sync_job_id = EXCLUDED.sync_job_id`,
      50
    );

    return { fetched: users.length, stored: storedCount };
  },

  /**
   * Ingest Google Cloud Identity Users
   */
  async ingestGoogleUsers(organizationId, syncJobId, rawResponse) {
    await this.ensureSchema();
    const users = Array.isArray(rawResponse?.users)
      ? rawResponse.users
      : (Array.isArray(rawResponse) ? rawResponse : []);

    let storedCount = 0;
    const nowIso = new Date().toISOString();
    const rowMap = new Map();

    for (const u of users) {
      const sourceRecordId = String(u.id || u.primaryEmail || `google-${storedCount}`);
      const primaryEmail = (u.primaryEmail || '').toLowerCase();
      const givenName = u.name?.givenName || u.givenName || '';
      const familyName = u.name?.familyName || u.familyName || '';
      const fullName = u.name?.fullName || `${givenName} ${familyName}`.trim() || primaryEmail || 'Unnamed User';
      const isAdmin = Boolean(u.isAdmin);
      const isSuspended = Boolean(u.suspended);
      const isArchived = Boolean(u.archived);
      const orgUnitPath = u.orgUnitPath || '/';
      const department = u.organizations?.[0]?.department || u.department || '';
      const jobTitle = u.organizations?.[0]?.title || u.jobTitle || '';
      const employeeId = u.externalIds?.find(id => id.type === 'organization' || id.type === 'custom')?.value || u.employeeId || null;
      const managerEmail = u.relations?.find(r => r.type === 'manager')?.value || u.manager || null;
      const lastLoginTime = u.lastLoginTime || null;
      const rawPayload = JSON.stringify(u);

      const id = `google-usr-${organizationId}-${sourceRecordId}`;
      rowMap.set(sourceRecordId, [
        id, organizationId, sourceRecordId,
        primaryEmail, fullName, givenName, familyName,
        isAdmin, isSuspended, isArchived, orgUnitPath,
        department, jobTitle, employeeId, managerEmail, lastLoginTime,
        rawPayload, syncJobId
      ]);

      db.memoryTables.source_google_users.set(`${organizationId}:${sourceRecordId}`, {
        id,
        organization_id: organizationId,
        integration_id: 'google_identity',
        provider: 'google_cloud_identity',
        source_record_id: sourceRecordId,
        source_record_type: 'user',
        primary_email: primaryEmail,
        full_name: fullName,
        given_name: givenName,
        family_name: familyName,
        is_admin: isAdmin,
        is_suspended: isSuspended,
        is_archived: isArchived,
        org_unit_path: orgUnitPath,
        department,
        job_title: jobTitle,
        employee_id: employeeId,
        manager_email: managerEmail,
        last_login_time: lastLoginTime,
        raw_data: u,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      db.memoryTables.source_records.set(`${organizationId}:google_cloud_identity:user:${sourceRecordId}`, {
        id: `sr-${id}`,
        organization_id: organizationId,
        integration_id: 'google_identity',
        provider: 'google_cloud_identity',
        source_record_id: sourceRecordId,
        source_record_type: 'user',
        title: fullName,
        subtitle: `${primaryEmail} · ${department || 'General'}`,
        status: isSuspended ? 'Suspended' : (isArchived ? 'Archived' : 'Active'),
        raw_data: u,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      storedCount++;
    }

    await db.bulkQuery(
      `INSERT INTO source_google_users (
        id, organization_id, integration_id, provider, source_record_id, source_record_type,
        primary_email, full_name, given_name, family_name, is_admin, is_suspended, is_archived,
        org_unit_path, department, job_title, employee_id, manager_email, last_login_time,
        raw_data, fetched_at, last_updated_at, sync_job_id
      ) VALUES`,
      Array.from(rowMap.values()),
      (p) => `($${p}, $${p+1}, 'google_identity', 'google_cloud_identity', $${p+2}, 'user', $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8}, $${p+9}, $${p+10}, $${p+11}, $${p+12}, $${p+13}, $${p+14}, $${p+15}, $${p+16}, NOW(), NOW(), $${p+17})`,
      `ON CONFLICT (organization_id, provider, source_record_id)
      DO UPDATE SET
        primary_email = EXCLUDED.primary_email,
        full_name = EXCLUDED.full_name,
        given_name = EXCLUDED.given_name,
        family_name = EXCLUDED.family_name,
        is_admin = EXCLUDED.is_admin,
        is_suspended = EXCLUDED.is_suspended,
        is_archived = EXCLUDED.is_archived,
        org_unit_path = EXCLUDED.org_unit_path,
        department = EXCLUDED.department,
        job_title = EXCLUDED.job_title,
        employee_id = EXCLUDED.employee_id,
        manager_email = EXCLUDED.manager_email,
        last_login_time = EXCLUDED.last_login_time,
        raw_data = EXCLUDED.raw_data,
        last_updated_at = NOW(),
        sync_job_id = EXCLUDED.sync_job_id`,
      50
    );

    return { fetched: users.length, stored: storedCount };
  },

  /**
   * Ingest Google Cloud Identity Groups
   */
  async ingestGoogleGroups(organizationId, syncJobId, rawResponse) {
    await this.ensureSchema();
    const groups = Array.isArray(rawResponse?.groups)
      ? rawResponse.groups
      : (Array.isArray(rawResponse) ? rawResponse : []);

    let storedCount = 0;
    const nowIso = new Date().toISOString();
    const rowMap = new Map();

    for (const g of groups) {
      const sourceRecordId = String(g.id || g.email || `group-${storedCount}`);
      const name = g.name || g.email || 'Unnamed Group';
      const email = (g.email || '').toLowerCase();
      const description = g.description || '';
      const memberCount = g.directMembersCount ? Number(g.directMembersCount) : (Array.isArray(g.members) ? g.members.length : 0);
      const membersJson = JSON.stringify(g.members || []);
      const rawPayload = JSON.stringify(g);

      const id = `google-grp-${organizationId}-${sourceRecordId}`;
      rowMap.set(sourceRecordId, [
        id, organizationId, sourceRecordId,
        name, email, description, memberCount, membersJson,
        rawPayload, syncJobId
      ]);

      db.memoryTables.source_google_groups.set(`${organizationId}:${sourceRecordId}`, {
        id,
        organization_id: organizationId,
        integration_id: 'google_identity',
        provider: 'google_cloud_identity',
        source_record_id: sourceRecordId,
        name,
        email,
        description,
        member_count: memberCount,
        members: g.members || [],
        raw_data: g,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      db.memoryTables.source_records.set(`${organizationId}:google_cloud_identity:group:${sourceRecordId}`, {
        id: `sr-${id}`,
        organization_id: organizationId,
        integration_id: 'google_identity',
        provider: 'google_cloud_identity',
        source_record_id: sourceRecordId,
        source_record_type: 'group',
        title: name,
        subtitle: `${email} · ${memberCount} member(s)`,
        status: 'Active',
        raw_data: g,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      storedCount++;
    }

    await db.bulkQuery(
      `INSERT INTO source_google_groups (
        id, organization_id, integration_id, provider, source_record_id,
        name, email, description, member_count, members,
        raw_data, fetched_at, last_updated_at, sync_job_id
      ) VALUES`,
      Array.from(rowMap.values()),
      (p) => `($${p}, $${p+1}, 'google_identity', 'google_cloud_identity', $${p+2}, $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8}, NOW(), NOW(), $${p+9})`,
      `ON CONFLICT (organization_id, provider, source_record_id)
      DO UPDATE SET
        name = EXCLUDED.name,
        email = EXCLUDED.email,
        description = EXCLUDED.description,
        member_count = EXCLUDED.member_count,
        members = EXCLUDED.members,
        raw_data = EXCLUDED.raw_data,
        last_updated_at = NOW(),
        sync_job_id = EXCLUDED.sync_job_id`,
      50
    );

    return { fetched: groups.length, stored: storedCount };
  },

  /**
   * Ingest Google Cloud Identity Organizational Units
   */
  async ingestGoogleOrgUnits(organizationId, syncJobId, rawResponse) {
    await this.ensureSchema();
    const orgUnits = Array.isArray(rawResponse?.organizationUnits)
      ? rawResponse.organizationUnits
      : (Array.isArray(rawResponse) ? rawResponse : []);

    let storedCount = 0;
    const nowIso = new Date().toISOString();
    const rowMap = new Map();

    for (const ou of orgUnits) {
      const sourceRecordId = String(ou.orgUnitId || ou.orgUnitPath || `ou-${storedCount}`);
      const name = ou.name || ou.orgUnitPath || 'Unnamed OU';
      const orgUnitPath = ou.orgUnitPath || '/';
      const parentOrgUnitId = ou.parentOrgUnitId || null;
      const rawPayload = JSON.stringify(ou);

      const id = `google-ou-${organizationId}-${sourceRecordId}`;
      rowMap.set(sourceRecordId, [
        id, organizationId, sourceRecordId,
        name, orgUnitPath, parentOrgUnitId,
        rawPayload, syncJobId
      ]);

      db.memoryTables.source_google_org_units.set(`${organizationId}:${sourceRecordId}`, {
        id,
        organization_id: organizationId,
        integration_id: 'google_identity',
        provider: 'google_cloud_identity',
        source_record_id: sourceRecordId,
        name,
        org_unit_path: orgUnitPath,
        parent_org_unit_id: parentOrgUnitId,
        raw_data: ou,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      db.memoryTables.source_records.set(`${organizationId}:google_cloud_identity:orgunit:${sourceRecordId}`, {
        id: `sr-${id}`,
        organization_id: organizationId,
        integration_id: 'google_identity',
        provider: 'google_cloud_identity',
        source_record_id: sourceRecordId,
        source_record_type: 'orgunit',
        title: name,
        subtitle: `Path: ${orgUnitPath}`,
        status: 'Active',
        raw_data: ou,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      storedCount++;
    }

    await db.bulkQuery(
      `INSERT INTO source_google_org_units (
        id, organization_id, integration_id, provider, source_record_id,
        name, org_unit_path, parent_org_unit_id,
        raw_data, fetched_at, last_updated_at, sync_job_id
      ) VALUES`,
      Array.from(rowMap.values()),
      (p) => `($${p}, $${p+1}, 'google_identity', 'google_cloud_identity', $${p+2}, $${p+3}, $${p+4}, $${p+5}, $${p+6}, NOW(), NOW(), $${p+7})`,
      `ON CONFLICT (organization_id, provider, source_record_id)
      DO UPDATE SET
        name = EXCLUDED.name,
        org_unit_path = EXCLUDED.org_unit_path,
        parent_org_unit_id = EXCLUDED.parent_org_unit_id,
        raw_data = EXCLUDED.raw_data,
        last_updated_at = NOW(),
        sync_job_id = EXCLUDED.sync_job_id`,
      50
    );

    return { fetched: orgUnits.length, stored: storedCount };
  },

  /**
   * Ingest Microsoft Intune Managed Devices
   */
  async ingestIntuneDevices(organizationId, syncJobId, rawResponse) {
    await this.ensureSchema();
    const devices = Array.isArray(rawResponse?.value) 
      ? rawResponse.value 
      : (Array.isArray(rawResponse) ? rawResponse : []);

    let storedCount = 0;
    const nowIso = new Date().toISOString();

    for (const dev of devices) {
      const sourceRecordId = String(dev.id || dev.serialNumber || `intune-${storedCount}`);
      const deviceName = dev.deviceName || dev.device_name || 'Unnamed Device';
      const serialNumber = dev.serialNumber || dev.serial_number || '';
      const operatingSystem = dev.operatingSystem || dev.os || '';
      const osVersion = dev.osVersion || dev.os_version || '';
      const userPrincipalName = (dev.userPrincipalName || dev.userEmail || '').toLowerCase();
      const complianceState = dev.complianceState || dev.compliance_state || 'Compliant';
      const managementState = dev.managementState || dev.management_state || 'Managed';
      const lastSyncDateTime = dev.lastSyncDateTime || dev.last_sync || null;
      const rawPayload = JSON.stringify(dev);

      const sql = `
        INSERT INTO source_intune_devices (
          id, organization_id, integration_id, provider, source_record_id, source_record_type,
          device_name, serial_number, operating_system, os_version, user_principal_name,
          compliance_state, management_state, last_sync_date_time, raw_data,
          fetched_at, last_updated_at, sync_job_id
        ) VALUES (
          $1, $2, 'intune', 'microsoft_intune', $3, 'device',
          $4, $5, $6, $7, $8,
          $9, $10, $11, $12,
          NOW(), NOW(), $13
        )
        ON CONFLICT (organization_id, provider, source_record_id)
        DO UPDATE SET
          device_name = EXCLUDED.device_name,
          serial_number = EXCLUDED.serial_number,
          operating_system = EXCLUDED.operating_system,
          os_version = EXCLUDED.os_version,
          user_principal_name = EXCLUDED.user_principal_name,
          compliance_state = EXCLUDED.compliance_state,
          management_state = EXCLUDED.management_state,
          last_sync_date_time = EXCLUDED.last_sync_date_time,
          raw_data = EXCLUDED.raw_data,
          last_updated_at = NOW(),
          sync_job_id = EXCLUDED.sync_job_id
      `;

      const id = `intune-dev-${organizationId}-${sourceRecordId}`;
      try {
        await db.query(sql, [
          id, organizationId, sourceRecordId,
          deviceName, serialNumber, operatingSystem, osVersion, userPrincipalName,
          complianceState, managementState, lastSyncDateTime, rawPayload, syncJobId
        ]);
      } catch (e) {}

      db.memoryTables.source_intune_devices.set(`${organizationId}:${sourceRecordId}`, {
        id,
        organization_id: organizationId,
        integration_id: 'intune',
        provider: 'microsoft_intune',
        source_record_id: sourceRecordId,
        source_record_type: 'device',
        device_name: deviceName,
        serial_number: serialNumber,
        operating_system: operatingSystem,
        os_version: osVersion,
        user_principal_name: userPrincipalName,
        compliance_state: complianceState,
        management_state: managementState,
        last_sync_date_time: lastSyncDateTime,
        raw_data: dev,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      db.memoryTables.source_records.set(`${organizationId}:microsoft_intune:device:${sourceRecordId}`, {
        id: `sr-${id}`,
        organization_id: organizationId,
        integration_id: 'intune',
        provider: 'microsoft_intune',
        source_record_id: sourceRecordId,
        source_record_type: 'device',
        title: deviceName,
        subtitle: `${operatingSystem} ${osVersion} · SN: ${serialNumber || 'N/A'}`,
        status: complianceState,
        raw_data: dev,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      storedCount++;
    }

    return { fetched: devices.length, stored: storedCount };
  },

  /**
   * Ingest Miradore Managed Devices
   */
  async ingestMiradoreDevices(organizationId, syncJobId, rawResponse) {
    await this.ensureSchema();
    const devices = Array.isArray(rawResponse?.devices)
      ? rawResponse.devices
      : (Array.isArray(rawResponse) ? rawResponse : []);

    // Clear stale Miradore entries for this organization so removed/old mock devices don't linger
    for (const [key, val] of db.memoryTables.source_miradore_devices.entries()) {
      if (val.organization_id === organizationId) {
        db.memoryTables.source_miradore_devices.delete(key);
      }
    }
    for (const [key, val] of db.memoryTables.source_records.entries()) {
      if (val.organization_id === organizationId && val.provider === 'miradore') {
        db.memoryTables.source_records.delete(key);
      }
    }
    try {
      await Promise.all([
        db.query(`DELETE FROM source_miradore_devices WHERE organization_id = $1`, [organizationId]),
        db.query(`DELETE FROM source_records WHERE organization_id = $1 AND provider = 'miradore'`, [organizationId])
      ]);
    } catch (e) {}

    let storedCount = 0;
    const storedRecords = [];
    const nowIso = new Date().toISOString();

    const miradoreRowMap = new Map();
    const sourceRecordRowMap = new Map();

    for (const dev of devices) {
      const inv = (dev.InvDevice && typeof dev.InvDevice === 'object' ? dev.InvDevice : null) ||
                  (dev.inv_device && typeof dev.inv_device === 'object' ? dev.inv_device : null) || {};
      const os = (dev.OperatingSystem && typeof dev.OperatingSystem === 'object' ? dev.OperatingSystem : null) ||
                 (dev.operating_system && typeof dev.operating_system === 'object' ? dev.operating_system : null) || {};
      const user = (dev.User && typeof dev.User === 'object' ? dev.User : null) ||
                   (dev.user && typeof dev.user === 'object' ? dev.user : null) || {};

      const sourceRecordId = safeStr(dev.ID ?? dev.id ?? inv.SerialNumber ?? inv.SerialNo) || `miradore-${storedCount}`;
      const serialNumber = safeStr(inv.SerialNumber ?? inv.SerialNo ?? dev.serialNumber ?? dev.serial_number ?? dev.SerialNo ?? dev.serialNo);
      const productName = safeStr(dev.ProductName ?? dev.productName ?? dev.MarketingName);
      let manufacturer = safeStr(inv.Manufacturer ?? dev.manufacturer);
      if (!manufacturer && productName) {
        if (/acer/i.test(productName)) manufacturer = 'Acer';
        else if (/apple|macbook|ipad|iphone/i.test(productName)) manufacturer = 'Apple';
        else if (/dell|latitude|xps/i.test(productName)) manufacturer = 'Dell';
        else if (/lenovo|thinkpad/i.test(productName)) manufacturer = 'Lenovo';
        else if (/hp|elitebook/i.test(productName)) manufacturer = 'HP';
        else if (/surface/i.test(productName)) manufacturer = 'Microsoft';
      }
      const model = safeStr(inv.Model ?? dev.model) || productName || '';
      const deviceName = safeStr(dev.DeviceName ?? dev.device_name) || productName || (manufacturer ? `${manufacturer} ${model}`.trim() : null) || 'Miradore Endpoint';
      const operatingSystem = safeStr(os.Name ?? dev.SoftwareVersion ?? dev.softwareVersion ?? dev.operatingSystem ?? dev.os);
      const osVersion = safeStr(os.Version ?? dev.osVersion ?? dev.os_version);
      const assignedUserEmail = safeStr(user.Email ?? user.email ?? dev.userEmail ?? dev.assigned_user_email ?? (typeof dev.User === 'string' && dev.User.includes('@') ? dev.User : '')).toLowerCase();
      const assignedUserName = safeStr(user) || safeStr(dev.assigned_user) || safeStr(dev.User) || '';
      const status = safeStr(dev.Status ?? dev.status) || 'Active';
      const onlineStatus = safeStr(dev.OnlineStatus ?? dev.online_status) || 'Online';
      const imei = safeStr(inv.IMEI ?? dev.imei);
      const lastReportDate = safeStr(inv.ReportDate ?? dev.LastReported ?? dev.lastReported ?? dev.last_report_date ?? dev.lastReportDate) || null;
      const customAttributes = Array.isArray(dev.CustomAttributes || dev.custom_attributes) ? (dev.CustomAttributes || dev.custom_attributes) : [];
      const rawPayload = JSON.stringify(dev);

      const id = `miradore-dev-${organizationId}-${sourceRecordId}`;
      miradoreRowMap.set(sourceRecordId, [
        id, organizationId, sourceRecordId,
        deviceName, serialNumber, model, manufacturer, operatingSystem, osVersion,
        assignedUserName, assignedUserEmail, status, onlineStatus, imei, lastReportDate,
        JSON.stringify(customAttributes), rawPayload, syncJobId
      ]);

      const recordObj = {
        id,
        organization_id: organizationId,
        integration_id: 'miradore',
        provider: 'miradore',
        source_record_id: sourceRecordId,
        source_record_type: 'device',
        device_name: deviceName,
        serial_number: serialNumber,
        model,
        manufacturer,
        operating_system: operatingSystem,
        os_version: osVersion,
        assigned_user: assignedUserName,
        assigned_user_email: assignedUserEmail,
        status,
        online_status: onlineStatus,
        imei,
        last_report_date: lastReportDate,
        custom_attributes: customAttributes,
        raw_data: dev,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      };

      db.memoryTables.source_miradore_devices.set(`${organizationId}:${sourceRecordId}`, recordObj);
      storedRecords.push(recordObj);

      const subtitle = `${manufacturer ? manufacturer + ' ' : ''}${model || operatingSystem} · SN: ${serialNumber || 'N/A'}`;
      db.memoryTables.source_records.set(`${organizationId}:miradore:device:${sourceRecordId}`, {
        id: `sr-${id}`,
        organization_id: organizationId,
        integration_id: 'miradore',
        provider: 'miradore',
        source_record_id: sourceRecordId,
        source_record_type: 'device',
        title: deviceName,
        subtitle,
        status,
        raw_data: dev,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      sourceRecordRowMap.set(sourceRecordId, [`sr-${id}`, organizationId, sourceRecordId, deviceName, subtitle, status, rawPayload, syncJobId]);

      storedCount++;
    }

    await db.bulkQuery(
      `INSERT INTO source_miradore_devices (
        id, organization_id, integration_id, provider, source_record_id, source_record_type,
        device_name, serial_number, model, manufacturer, operating_system, os_version,
        assigned_user, assigned_user_email, status, online_status, imei, last_report_date,
        custom_attributes, raw_data, fetched_at, last_updated_at, sync_job_id
      ) VALUES`,
      Array.from(miradoreRowMap.values()),
      (p) => `($${p}, $${p+1}, 'miradore', 'miradore', $${p+2}, 'device', $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8}, $${p+9}, $${p+10}, $${p+11}, $${p+12}, $${p+13}, $${p+14}, $${p+15}, $${p+16}, NOW(), NOW(), $${p+17})`,
      `ON CONFLICT (organization_id, provider, source_record_id)
      DO UPDATE SET
        device_name = EXCLUDED.device_name,
        serial_number = EXCLUDED.serial_number,
        model = EXCLUDED.model,
        manufacturer = EXCLUDED.manufacturer,
        operating_system = EXCLUDED.operating_system,
        os_version = EXCLUDED.os_version,
        assigned_user = EXCLUDED.assigned_user,
        assigned_user_email = EXCLUDED.assigned_user_email,
        status = EXCLUDED.status,
        online_status = EXCLUDED.online_status,
        imei = EXCLUDED.imei,
        last_report_date = EXCLUDED.last_report_date,
        custom_attributes = EXCLUDED.custom_attributes,
        raw_data = EXCLUDED.raw_data,
        last_updated_at = NOW(),
        sync_job_id = EXCLUDED.sync_job_id`,
      50
    );

    await db.bulkQuery(
      `INSERT INTO source_records (
        id, organization_id, integration_id, provider, source_record_id, source_record_type,
        title, subtitle, status, raw_data, fetched_at, last_updated_at, sync_job_id
      ) VALUES`,
      Array.from(sourceRecordRowMap.values()),
      (p) => `($${p}, $${p+1}, 'miradore', 'miradore', $${p+2}, 'device', $${p+3}, $${p+4}, $${p+5}, $${p+6}, NOW(), NOW(), $${p+7})`,
      `ON CONFLICT (organization_id, provider, source_record_type, source_record_id)
      DO UPDATE SET title = EXCLUDED.title, subtitle = EXCLUDED.subtitle, status = EXCLUDED.status, raw_data = EXCLUDED.raw_data, last_updated_at = NOW(), sync_job_id = EXCLUDED.sync_job_id`,
      50
    );

    return { fetched: devices.length, stored: storedCount, records: storedRecords };
  },

  /**
   * Ingest Kandji Managed Devices
   */
  async ingestKandjiDevices(organizationId, syncJobId, rawResponse) {
    await this.ensureSchema();
    const devices = Array.isArray(rawResponse?.devices) 
      ? rawResponse.devices 
      : (Array.isArray(rawResponse) ? rawResponse : []);

    let storedCount = 0;
    const nowIso = new Date().toISOString();

    for (const dev of devices) {
      const sourceRecordId = String(dev.device_id || dev.id || dev.serial_number || `kandji-${storedCount}`);
      const deviceName = dev.device_name || dev.deviceName || 'Unnamed Apple Device';
      const serialNumber = dev.serial_number || dev.serialNumber || '';
      const model = dev.model || dev.model_name || '';
      const platform = dev.platform || 'Mac';
      const osVersion = dev.os_version || dev.osVersion || '';
      const assignedUser = dev.user?.email || dev.assigned_user || dev.user_name || '';
      const lastInventoryUpdate = dev.last_check_in || dev.last_inventory_update || null;
      const rawPayload = JSON.stringify(dev);

      const sql = `
        INSERT INTO source_kandji_devices (
          id, organization_id, integration_id, provider, source_record_id, source_record_type,
          device_name, serial_number, model, platform, os_version, assigned_user,
          last_inventory_update, raw_data, fetched_at, last_updated_at, sync_job_id
        ) VALUES (
          $1, $2, 'kandji', 'kandji', $3, 'device',
          $4, $5, $6, $7, $8, $9,
          $10, $11, NOW(), NOW(), $12
        )
        ON CONFLICT (organization_id, provider, source_record_id)
        DO UPDATE SET
          device_name = EXCLUDED.device_name,
          serial_number = EXCLUDED.serial_number,
          model = EXCLUDED.model,
          platform = EXCLUDED.platform,
          os_version = EXCLUDED.os_version,
          assigned_user = EXCLUDED.assigned_user,
          last_inventory_update = EXCLUDED.last_inventory_update,
          raw_data = EXCLUDED.raw_data,
          last_updated_at = NOW(),
          sync_job_id = EXCLUDED.sync_job_id
      `;

      const id = `kandji-dev-${organizationId}-${sourceRecordId}`;
      try {
        await db.query(sql, [
          id, organizationId, sourceRecordId,
          deviceName, serialNumber, model, platform, osVersion, assignedUser,
          lastInventoryUpdate, rawPayload, syncJobId
        ]);
      } catch (e) {}

      db.memoryTables.source_kandji_devices.set(`${organizationId}:${sourceRecordId}`, {
        id,
        organization_id: organizationId,
        integration_id: 'kandji',
        provider: 'kandji',
        source_record_id: sourceRecordId,
        source_record_type: 'device',
        device_name: deviceName,
        serial_number: serialNumber,
        model,
        platform,
        os_version: osVersion,
        assigned_user: assignedUser,
        last_inventory_update: lastInventoryUpdate,
        raw_data: dev,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      db.memoryTables.source_records.set(`${organizationId}:kandji:device:${sourceRecordId}`, {
        id: `sr-${id}`,
        organization_id: organizationId,
        integration_id: 'kandji',
        provider: 'kandji',
        source_record_id: sourceRecordId,
        source_record_type: 'device',
        title: deviceName,
        subtitle: `${model || platform} · SN: ${serialNumber || 'N/A'}`,
        status: assignedUser ? 'Assigned' : 'Unassigned',
        raw_data: dev,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      storedCount++;
    }

    return { fetched: devices.length, stored: storedCount };
  },

  /**
   * Ingest Jamf Pro Managed Devices
   */
  async ingestJamfDevices(organizationId, syncJobId, rawResponse) {
    await this.ensureSchema();
    const devices = Array.isArray(rawResponse?.devices) 
      ? rawResponse.devices 
      : (Array.isArray(rawResponse?.computers) ? rawResponse.computers : (Array.isArray(rawResponse) ? rawResponse : []));

    let storedCount = 0;
    const nowIso = new Date().toISOString();

    for (const dev of devices) {
      const sourceRecordId = String(dev.id || dev.serial_number || dev.udid || `jamf-${storedCount}`);
      const deviceName = dev.name || dev.device_name || 'Unnamed Jamf Device';
      const serialNumber = dev.serial_number || dev.serialNumber || '';
      const model = dev.model || dev.model_identifier || '';
      const operatingSystem = dev.os_version ? `macOS ${dev.os_version}` : (dev.operating_system || 'macOS');
      const assignedUser = dev.username || dev.realname || dev.email || '';
      const lastInventoryUpdate = dev.report_date_utc || dev.last_contact_time || null;
      const rawPayload = JSON.stringify(dev);

      const sql = `
        INSERT INTO source_jamf_devices (
          id, organization_id, integration_id, provider, source_record_id, source_record_type,
          device_name, serial_number, model, operating_system, assigned_user,
          last_inventory_update, raw_data, fetched_at, last_updated_at, sync_job_id
        ) VALUES (
          $1, $2, 'jamf', 'jamf_pro', $3, 'device',
          $4, $5, $6, $7, $8,
          $9, $10, NOW(), NOW(), $11
        )
        ON CONFLICT (organization_id, provider, source_record_id)
        DO UPDATE SET
          device_name = EXCLUDED.device_name,
          serial_number = EXCLUDED.serial_number,
          model = EXCLUDED.model,
          operating_system = EXCLUDED.operating_system,
          assigned_user = EXCLUDED.assigned_user,
          last_inventory_update = EXCLUDED.last_inventory_update,
          raw_data = EXCLUDED.raw_data,
          last_updated_at = NOW(),
          sync_job_id = EXCLUDED.sync_job_id
      `;

      const id = `jamf-dev-${organizationId}-${sourceRecordId}`;
      try {
        await db.query(sql, [
          id, organizationId, sourceRecordId,
          deviceName, serialNumber, model, operatingSystem, assignedUser,
          lastInventoryUpdate, rawPayload, syncJobId
        ]);
      } catch (e) {}

      db.memoryTables.source_jamf_devices.set(`${organizationId}:${sourceRecordId}`, {
        id,
        organization_id: organizationId,
        integration_id: 'jamf',
        provider: 'jamf_pro',
        source_record_id: sourceRecordId,
        source_record_type: 'device',
        device_name: deviceName,
        serial_number: serialNumber,
        model,
        operating_system: operatingSystem,
        assigned_user: assignedUser,
        last_inventory_update: lastInventoryUpdate,
        raw_data: dev,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      db.memoryTables.source_records.set(`${organizationId}:jamf_pro:device:${sourceRecordId}`, {
        id: `sr-${id}`,
        organization_id: organizationId,
        integration_id: 'jamf',
        provider: 'jamf_pro',
        source_record_id: sourceRecordId,
        source_record_type: 'device',
        title: deviceName,
        subtitle: `${model || operatingSystem} · SN: ${serialNumber || 'N/A'}`,
        status: assignedUser ? 'Assigned' : 'Unassigned',
        raw_data: dev,
        fetched_at: nowIso,
        last_updated_at: nowIso,
        sync_job_id: syncJobId
      });

      storedCount++;
    }

    return { fetched: devices.length, stored: storedCount };
  },

  /**
   * Search, filter, and paginate source records for Integration Data Explorer
   */
  async getSourceRecords(organizationId, {
    provider = 'bamboohr',
    recordType = 'all',
    search = '',
    filterStatus = 'all',
    page = 1,
    pageSize = 25,
    sortBy = 'last_updated_at',
    sortDir = 'DESC'
  } = {}) {
    await this.ensureSchema();
    const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(pageSize, 10);
    const limit = parseInt(pageSize, 10) || 25;

    // First try querying dedicated provider table
    let records = [];
    let totalCount = 0;

    let targetMemoryMap = null;
    let pgTableName = null;
    if (provider === 'bamboohr') { targetMemoryMap = db.memoryTables.source_bamboo_employees; pgTableName = 'source_bamboo_employees'; }
    else if (provider === 'google_identity' || provider === 'google' || provider === 'google_cloud_identity') { targetMemoryMap = db.memoryTables.source_google_users; pgTableName = 'source_google_users'; }
    else if (provider === 'entra' || provider === 'microsoft_entra') { targetMemoryMap = db.memoryTables.source_entra_users; pgTableName = 'source_entra_users'; }
    else if (provider === 'intune' || provider === 'microsoft_intune') { targetMemoryMap = db.memoryTables.source_intune_devices; pgTableName = 'source_intune_devices'; }
    else if (provider === 'miradore') { targetMemoryMap = db.memoryTables.source_miradore_devices; pgTableName = 'source_miradore_devices'; }
    else if (provider === 'kandji') { targetMemoryMap = db.memoryTables.source_kandji_devices; pgTableName = 'source_kandji_devices'; }
    else if (provider === 'jamf' || provider === 'jamf_pro') { targetMemoryMap = db.memoryTables.source_jamf_devices; pgTableName = 'source_jamf_devices'; }

    // Try Neon Postgres first so persisted records survive Forge Lambda cold starts
    if (pgTableName) {
      try {
        const dbRes = await db.query(
          `SELECT * FROM ${pgTableName} WHERE organization_id = $1 ORDER BY last_updated_at DESC LIMIT 500`,
          [organizationId]
        );
        if (dbRes?.rows && dbRes.rows.length > 0) {
          records = dbRes.rows;
          if (targetMemoryMap) {
            for (const row of dbRes.rows) {
              if (row.source_record_id) {
                targetMemoryMap.set(`${organizationId}:${row.source_record_id}`, row);
              }
            }
          }
        }
      } catch (e) {}
    }

    if (records.length === 0) {
      if (targetMemoryMap) {
        for (const rec of targetMemoryMap.values()) {
          if (rec.organization_id === organizationId) {
            records.push(rec);
          }
        }
      } else {
        // Look in unified store
        for (const rec of db.memoryTables.source_records.values()) {
          if (rec.organization_id === organizationId && (provider === 'all' || rec.provider === provider || rec.integration_id === provider)) {
            records.push(rec);
          }
        }
      }
    }

    // Apply search
    if (search && search.trim()) {
      const q = search.toLowerCase().trim();
      records = records.filter(r => {
        const str = JSON.stringify(r).toLowerCase();
        return str.includes(q);
      });
    }

    // Apply status filter
    if (filterStatus && filterStatus !== 'all') {
      const s = filterStatus.toLowerCase();
      records = records.filter(r => {
        const st = (r.status || r.employment_status || r.compliance_state || '').toLowerCase();
        return st.includes(s);
      });
    }

    totalCount = records.length;

    // Apply sorting
    records.sort((a, b) => {
      const valA = a[sortBy] || a.display_name || a.device_name || a.title || '';
      const valB = b[sortBy] || b.display_name || b.device_name || b.title || '';
      if (sortDir.toUpperCase() === 'ASC') {
        return valA > valB ? 1 : -1;
      }
      return valA < valB ? 1 : -1;
    });

    const paginated = records.slice(offset, offset + limit).map(rec => ({
      ...rec,
      raw_data: sanitizeForViewer(rec.raw_data)
    }));

    return {
      success: true,
      provider,
      page: parseInt(page, 10),
      pageSize: limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit) || 1,
      records: paginated
    };
  },

  /**
   * Get single source record detail with raw JSON
   */
  async getSourceRecordDetail(organizationId, provider, sourceRecordId) {
    await this.ensureSchema();

    // Check specific table maps
    let match = null;
    const key = `${organizationId}:${sourceRecordId}`;

    if (provider === 'bamboohr') match = db.memoryTables.source_bamboo_employees.get(key);
    else if (provider === 'google_identity' || provider === 'google' || provider === 'google_cloud_identity') match = db.memoryTables.source_google_users.get(key) || db.memoryTables.source_google_groups.get(key) || db.memoryTables.source_google_org_units.get(key);
    else if (provider === 'entra' || provider === 'microsoft_entra') match = db.memoryTables.source_entra_users.get(key);
    else if (provider === 'miradore') match = db.memoryTables.source_miradore_devices.get(key);
    else if (provider === 'intune' || provider === 'microsoft_intune') match = db.memoryTables.source_intune_devices.get(key);
    else if (provider === 'kandji') match = db.memoryTables.source_kandji_devices.get(key);
    else if (provider === 'jamf' || provider === 'jamf_pro') match = db.memoryTables.source_jamf_devices.get(key);

    if (!match) {
      for (const rec of db.memoryTables.source_records.values()) {
        if (rec.organization_id === organizationId && String(rec.source_record_id) === String(sourceRecordId)) {
          match = rec;
          break;
        }
      }
    }

    if (!match) {
      return { success: false, error: `Record "${sourceRecordId}" not found for provider "${provider}".` };
    }

    return {
      success: true,
      record: {
        ...match,
        raw_data: sanitizeForViewer(match.raw_data)
      }
    };
  },

  /**
   * Helper to retrieve BambooHR employees
   */
  async getBambooEmployees(organizationId) {
    try {
      const { bambooAuth } = await import('./bambooAuth.js');
      const res = await bambooAuth.getEmployees(organizationId);
      return res?.employees || [];
    } catch (e) {
      return (await storageService.getEmployees(organizationId)) || [];
    }
  },

  /**
   * Helper to retrieve Miradore devices
   */
  async getMiradoreDevices(organizationId) {
    try {
      const { miradoreService } = await import('./miradoreService.js');
      return miradoreService.getDevices(organizationId);
    } catch (e) {
      return [];
    }
  },

  /**
   * Data Sources Hub Summary
   * Lists connected integrations, records count, last sync, status, failure info
   */
  async getDataSourcesSummary(organizationId) {
    await this.ensureSchema();
    const config = (await storageService.getConfig(organizationId)) || {};
    const miradoreConfig = (await storageService.getMiradoreConfig(organizationId)) || {};
    const googleConfig = (await storageService.getGoogleConfig(organizationId)) || {};
    const tokens = await storageService.getTokens(organizationId);
    const googleTokens = await storageService.getGoogleTokens(organizationId);

    // Count records per provider from tables/memory
    const bambooCount = Array.from(db.memoryTables.source_bamboo_employees.values())
      .filter(r => r.organization_id === organizationId).length;
    const googleCount = Array.from(db.memoryTables.source_google_users.values())
      .filter(r => r.organization_id === organizationId).length;
    const entraCount = Array.from(db.memoryTables.source_entra_users.values())
      .filter(r => r.organization_id === organizationId).length;
    const miradoreCount = Array.from(db.memoryTables.source_miradore_devices.values())
      .filter(r => r.organization_id === organizationId).length;
    const kandjiCount = Array.from(db.memoryTables.source_kandji_devices.values())
      .filter(r => r.organization_id === organizationId).length;
    const jamfCount = Array.from(db.memoryTables.source_jamf_devices.values())
      .filter(r => r.organization_id === organizationId).length;

    const isBambooConnected = config.status === 'Connected' || !!tokens?.accessToken || !!config.apiKey;
    const isGoogleConnected = googleConfig.status === 'Connected' || !!googleTokens?.accessToken || googleCount > 0;
    const isMiradoreConnected = miradoreConfig.status === 'Connected' || miradoreCount > 0 || !!(miradoreConfig.siteName && miradoreConfig.hasApiKey);

    const providers = [
      {
        id: 'bamboohr',
        name: 'BambooHR',
        category: 'HR & Org Directory',
        recordType: 'employee',
        letter: 'B',
        color: '#73C41D',
        status: isBambooConnected ? 'Connected' : 'Not Connected',
        recordCount: bambooCount || (config.employeeCount || 0),
        lastSync: config.lastSync || (isBambooConnected ? 'Just now' : 'Never'),
        lastError: config.lastError || null,
        supportedCategories: ['Employees', 'Departments', 'Job Titles', 'Employment Status']
      },
      {
        id: 'google_identity',
        name: 'Google Cloud Identity',
        category: 'Identity & Access',
        recordType: 'user',
        letter: 'G',
        color: '#4285F4',
        status: isGoogleConnected ? 'Connected' : (googleConfig.status || 'Not Configured'),
        recordCount: googleCount || (googleConfig.userCount || 0),
        lastSync: googleConfig.lastSync || (isGoogleConnected ? 'Just now' : 'Never'),
        lastError: googleConfig.lastError || null,
        supportedCategories: ['Users', 'Security Groups', 'Group Members', 'Organizational Units']
      },
      {
        id: 'entra',
        name: 'Microsoft Entra ID',
        category: 'Identity & Access',
        recordType: 'user',
        letter: 'M',
        color: '#0078D4',
        status: entraCount > 0 ? 'Connected' : 'Not Configured',
        recordCount: entraCount,
        lastSync: entraCount > 0 ? 'Just now' : 'Never',
        lastError: null,
        supportedCategories: ['Users', 'User Principal Names', 'Account Status', 'Licenses']
      },
      {
        id: 'miradore',
        name: 'Miradore MDM',
        category: 'Managed devices',
        recordType: 'device',
        letter: 'M',
        color: '#00A389',
        status: isMiradoreConnected ? 'Connected' : 'Not Configured',
        recordCount: miradoreCount || (miradoreConfig.deviceCount || 0),
        lastSync: miradoreConfig.lastSync || (isMiradoreConnected ? 'Just now' : 'Never'),
        lastError: null,
        supportedCategories: ['Managed Devices', 'Serial Numbers', 'Operating Systems', 'User Assignments']
      },
      {
        id: 'kandji',
        name: 'Kandji',
        category: 'Apple Device Management (MDM)',
        recordType: 'device',
        letter: 'K',
        color: '#2684FF',
        status: kandjiCount > 0 ? 'Connected' : 'Not Configured',
        recordCount: kandjiCount,
        lastSync: kandjiCount > 0 ? 'Just now' : 'Never',
        lastError: null,
        supportedCategories: ['macOS / iOS Devices', 'Serial Numbers', 'Hardware Models', 'Check-in Updates']
      },
      {
        id: 'jamf',
        name: 'Jamf Pro',
        category: 'Apple Enterprise Management',
        recordType: 'device',
        letter: 'J',
        color: '#F95738',
        status: jamfCount > 0 ? 'Connected' : 'Not Configured',
        recordCount: jamfCount,
        lastSync: jamfCount > 0 ? 'Just now' : 'Never',
        lastError: null,
        supportedCategories: ['Computers & Mobile', 'Serial Numbers', 'Assigned Users', 'Inventory Reports']
      },
      {
        id: 'jiraAssets',
        name: 'Jira Assets',
        category: 'CMDB Hardware Records',
        recordType: 'asset',
        letter: 'J',
        color: '#008DA6',
        status: config.jiraAssetsConnected === true ? 'Connected' : 'Not Connected',
        recordCount: config.jiraAssetsConnected === true && config.jiraAssetsCount ? parseInt(config.jiraAssetsCount, 10) : 0,
        lastSync: config.jiraAssetsConnected === true ? (config.jiraAssetsLastSync || 'Just now') : 'Never',
        lastError: null,
        supportedCategories: ['Laptops', 'Mobile Devices', 'Asset Schemas', 'Custodians']
      },
      {
        id: 'jsm',
        name: 'Jira Service Management',
        category: 'Service Desk & Requests',
        recordType: 'ticket',
        letter: 'J',
        color: '#172B4D',
        status: config.jsmConnected === true ? 'Connected' : 'Not Connected',
        recordCount: config.jsmConnected === true && config.jsmTicketsCount ? parseInt(config.jsmTicketsCount, 10) : 0,
        lastSync: config.jsmConnected === true ? (config.jsmLastSync || 'Just now') : 'Never',
        lastError: null,
        supportedCategories: ['Hardware Requests', 'Access Revocations', 'Service Requests', 'Incidents']
      }
    ];

    const totalRecords = providers.reduce((acc, p) => acc + (p.recordCount || 0), 0);
    const connectedCount = providers.filter(p => p.status === 'Connected').length;

    return {
      success: true,
      summary: {
        totalIntegrations: providers.length,
        connectedIntegrations: connectedCount,
        totalSourceRecords: totalRecords,
        lastUpdated: new Date().toISOString()
      },
      providers
    };
  }
};

