import { db, initDbSchema } from './db.js';
import { sanitizeLog } from './config.js';
import { matchingService } from './matchingService.js';

// ==========================================
// 1. DATA NORMALIZATION HELPERS
// ==========================================

/**
 * Normalizes email addresses:
 * - Trims whitespace
 * - Converts to lower-case
 * - Rejects/Nullifies placeholder strings (n/a, none, null, -, etc.)
 * - Validates standard RFC 5322 structure
 */
export function normalizeEmail(input) {
  if (!input || typeof input !== 'string') return null;
  const cleaned = input.trim().toLowerCase();
  const placeholders = ['none', 'n/a', 'na', 'null', 'undefined', '-', '--', 'no-email', 'noemail', 'unknown'];
  if (placeholders.includes(cleaned)) return null;

  // RFC 5322 basic pattern
  const emailRegex = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i;
  if (!emailRegex.test(cleaned)) return null;

  return cleaned;
}

/**
 * Normalizes person and entity names:
 * - Collapses repeated spaces
 * - Trims edges
 * - Preserves international accents
 */
export function normalizeName(input) {
  if (!input || typeof input !== 'string') return '';
  return input.trim().replace(/\s+/g, ' ');
}

/**
 * Normalizes device names:
 * - Strips wrapping quotes (""Jordan's MacBook"")
 * - Cleans redundant whitespace
 */
export function normalizeDeviceName(input, fallback = 'Unnamed Device') {
  if (!input || typeof input !== 'string') return fallback;
  const unquoted = input.trim().replace(/^["']+|["']+$/g, '').replace(/\s+/g, ' ');
  return unquoted || fallback;
}

/**
 * Normalizes hardware serial numbers:
 * - Strips whitespace, hyphens, and slashes
 * - Converts to UPPERCASE alphanumeric
 * Crucial for cross-system correlation (Intune <-> Kandji <-> Jamf <-> Jira Assets)
 */
export function normalizeSerialNumber(input) {
  if (!input || typeof input !== 'string') return null;
  const cleaned = input.trim().replace(/[\s\-_/]/g, '').toUpperCase();
  const placeholders = ['NONE', 'NA', 'NULL', 'UNKNOWN', '0', 'DEFAULT', 'TBD'];
  if (!cleaned || placeholders.includes(cleaned)) return null;
  return cleaned;
}

/**
 * Normalizes calendar dates into ISO 8601 standard `YYYY-MM-DD`
 * Handles `YYYY-MM-DD`, `MM/DD/YYYY`, and timestamps
 */
export function normalizeDate(input) {
  if (!input) return null;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed || ['null', 'undefined', 'none', 'n/a', '0000-00-00'].includes(trimmed.toLowerCase())) {
      return null;
    }
    // Match direct YYYY-MM-DD
    const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
      const year = isoMatch[1];
      const month = isoMatch[2].padStart(2, '0');
      const day = isoMatch[3].padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
    // Match MM/DD/YYYY
    const usMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (usMatch) {
      const month = usMatch[1].padStart(2, '0');
      const day = usMatch[2].padStart(2, '0');
      const year = usMatch[3];
      return `${year}-${month}-${day}`;
    }
  }

  try {
    const d = new Date(input);
    if (!isNaN(d.getTime())) {
      return d.toISOString().split('T')[0];
    }
  } catch (e) {}

  return null;
}

/**
 * Normalizes timestamps into ISO 8601 UTC strings
 */
export function normalizeTimestamp(input) {
  if (!input) return null;
  try {
    const d = new Date(input);
    if (!isNaN(d.getTime())) {
      return d.toISOString();
    }
  } catch (e) {}
  return null;
}

/**
 * Normalizes employment statuses into canonical enums:
 * 'ACTIVE' | 'TERMINATED' | 'ON_LEAVE' | 'INACTIVE' | 'UNKNOWN'
 */
export function normalizeEmploymentStatus(statusStr, terminationDate = null) {
  // If termination date exists and is in the past, authoritative status is TERMINATED
  if (terminationDate) {
    const termIso = normalizeDate(terminationDate);
    if (termIso && new Date(termIso).getTime() <= Date.now()) {
      return 'TERMINATED';
    }
  }

  if (!statusStr || typeof statusStr !== 'string') {
    return 'UNKNOWN';
  }

  const s = statusStr.trim().toLowerCase();
  if (s.includes('terminat') || s.includes('inactive') || s.includes('former') || s.includes('dismiss') || s.includes('resign') || s.includes('separat')) {
    return 'TERMINATED';
  }
  if (s.includes('leave') || s.includes('sabbatical') || s.includes('parental') || s.includes('fmla')) {
    return 'ON_LEAVE';
  }
  if (s.includes('active') || s.includes('employed') || s.includes('regular') || s.includes('full time') || s.includes('full-time') || s.includes('part time') || s.includes('part-time') || s.includes('contract') || s.includes('intern')) {
    return 'ACTIVE';
  }

  return 'UNKNOWN';
}

/**
 * Normalizes identity account status into canonical enum:
 * 'ENABLED' | 'DISABLED' | 'SUSPENDED' | 'DELETED'
 */
export function normalizeAccountStatus(isAccountEnabled, rawStatus = null) {
  if (rawStatus) {
    const s = String(rawStatus).toLowerCase();
    if (s.includes('disable') || s.includes('block') || s.includes('lock')) return 'DISABLED';
    if (s.includes('suspend')) return 'SUSPENDED';
    if (s.includes('delete') || s.includes('deprovision')) return 'DELETED';
    if (s.includes('enable') || s.includes('active')) return 'ENABLED';
  }
  return isAccountEnabled !== false ? 'ENABLED' : 'DISABLED';
}

/**
 * Normalizes platform, OS name, and OS semantic version:
 * Returns { platform, osName, osVersion }
 */
export function normalizePlatformAndOs(rawOs, rawPlatform = '', model = '') {
  const osInput = (typeof rawOs === 'object' && rawOs !== null) ? (rawOs.Name || rawOs.name || '') : (rawOs || '');
  const osStr = String(osInput || '').toLowerCase();
  const platInput = (typeof rawPlatform === 'object' && rawPlatform !== null) ? (rawPlatform.Name || rawPlatform.name || '') : (rawPlatform || '');
  const platStr = String(platInput || '').toLowerCase();
  const modelInput = (typeof model === 'object' && model !== null) ? (model.Name || model.name || '') : (model || '');
  const modelStr = String(modelInput || '').toLowerCase();

  let platform = 'OTHER';
  let osName = typeof osInput === 'string' && osInput ? osInput : 'Unknown';
  let osVersion = (typeof rawOs === 'object' && rawOs !== null) ? (rawOs.Version || rawOs.version || null) : null;

  // Extract semantic version digits (e.g. "14.2.1" from "macOS 14.2.1" or "10.0.22631.3007")
  if (!osVersion) {
    const verMatch = String(osInput || '').match(/(\d+(?:\.\d+)+)/);
    if (verMatch) {
      osVersion = verMatch[1];
    }
  }

  if (osStr.includes('mac') || platStr.includes('mac') || modelStr.includes('macbook') || modelStr.includes('imac') || modelStr.includes('mac mini') || modelStr.includes('mac pro')) {
    platform = 'MACOS';
    osName = 'macOS';
  } else if (osStr.includes('win') || platStr.includes('win')) {
    platform = 'WINDOWS';
    osName = 'Windows';
  } else if (osStr.includes('iphone') || platStr.includes('ios') || osStr === 'ios' || modelStr.includes('iphone')) {
    platform = 'IOS';
    osName = 'iOS';
  } else if (osStr.includes('ipad') || platStr.includes('ipados') || modelStr.includes('ipad')) {
    platform = 'IPADOS';
    osName = 'iPadOS';
  } else if (osStr.includes('android') || platStr.includes('android')) {
    platform = 'ANDROID';
    osName = 'Android';
  } else if (osStr.includes('linux') || platStr.includes('linux')) {
    platform = 'LINUX';
    osName = 'Linux';
  }

  return {
    platform,
    osName,
    osVersion: osVersion || (rawOs ? rawOs.trim() : null)
  };
}

/**
 * Normalizes compliance state into canonical enum:
 * 'COMPLIANT' | 'NON_COMPLIANT' | 'GRACE_PERIOD' | 'UNKNOWN'
 */
export function normalizeComplianceState(input) {
  if (!input || typeof input !== 'string') return 'UNKNOWN';
  const s = input.trim().toLowerCase();
  if (['compliant', 'true', 'passed', 'healthy', 'secure'].includes(s)) {
    return 'COMPLIANT';
  }
  if (['noncompliant', 'non-compliant', 'false', 'failed', 'risk', 'compromised'].includes(s)) {
    return 'NON_COMPLIANT';
  }
  if (['ingraceperiod', 'grace period', 'warning'].includes(s)) {
    return 'GRACE_PERIOD';
  }
  return 'UNKNOWN';
}

/**
 * Generates URL-friendly slug for department codes
 */
export function slugifyDepartment(deptName) {
  if (!deptName || typeof deptName !== 'string') return 'general';
  return deptName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'general';
}

// ==========================================
// 2. DATA NORMALIZATION SERVICE
// ==========================================

export const normalizationService = {
  /**
   * Ensure database schema is ready
   */
  async ensureSchema() {
    return initDbSchema();
  },

  /**
   * Normalize all Employees from Source Records (e.g. BambooHR)
   */
  async normalizeEmployees(organizationId) {
    await this.ensureSchema();
    const sourceTable = db.memoryTables.source_bamboo_employees;
    const nowIso = new Date().toISOString();

    let processed = 0;
    let stored = 0;
    const errors = [];
    const empRowMap = new Map();

    // Collect source records for this organization
    const sourceRecords = [];
    for (const rec of sourceTable.values()) {
      if (rec.organization_id === organizationId) {
        sourceRecords.push(rec);
      }
    }

    for (const src of sourceRecords) {
      processed++;
      try {
        const raw = src.raw_data || {};
        const sourceRecordId = String(src.source_record_id || raw.id || src.employee_number);
        const firstName = normalizeName(src.first_name || raw.firstName || raw.first_name);
        const lastName = normalizeName(src.last_name || raw.lastName || raw.last_name);
        const fullName = normalizeName(src.display_name || raw.displayName || `${firstName} ${lastName}`);
        const workEmail = normalizeEmail(src.work_email || raw.workEmail || raw.work_email || raw.email);
        const personalEmail = normalizeEmail(raw.personalEmail || raw.personal_email || raw.homeEmail);
        const employeeNumber = String(src.employee_number || raw.employeeNumber || raw.employee_number || '').trim() || null;
        const departmentName = normalizeName(src.department || raw.department || 'General');
        const departmentCode = slugifyDepartment(departmentName);
        const jobTitle = normalizeName(src.job_title || raw.jobTitle || raw.job_title);
        const hireDate = normalizeDate(src.hire_date || raw.hireDate || raw.hire_date);
        const terminationDate = normalizeDate(src.termination_date || raw.terminationDate || raw.termination_date);
        const employmentStatus = normalizeEmploymentStatus(src.employment_status || raw.status || raw.employmentStatus, terminationDate);
        const location = normalizeName(raw.location || raw.office || raw.city || 'Headquarters');
        const managerEmail = normalizeEmail(raw.supervisorEmail || raw.managerEmail || raw.supervisor);

        const id = `emp-${organizationId}-${sourceRecordId}`;
        const sourceMetadata = {
          original_provider: src.provider || 'bamboohr',
          source_record_id: sourceRecordId,
          sync_job_id: src.sync_job_id || null,
          unmapped_fields: { ...raw }
        };

        empRowMap.set(sourceRecordId, [
          id, organizationId, sourceRecordId,
          employeeNumber, firstName, lastName, fullName,
          workEmail, personalEmail, departmentCode, departmentName,
          jobTitle, employmentStatus, hireDate,
          terminationDate, location, managerEmail, JSON.stringify(sourceMetadata)
        ]);

        const normalizedRecord = {
          id,
          organization_id: organizationId,
          source_integration: 'bamboohr',
          source_record_id: sourceRecordId,
          employee_number: employeeNumber,
          first_name: firstName,
          last_name: lastName,
          full_name: fullName,
          work_email: workEmail,
          personal_email: personalEmail,
          department_code: departmentCode,
          department_name: departmentName,
          job_title: jobTitle,
          employment_status: employmentStatus,
          employment_type: 'FULL_TIME',
          hire_date: hireDate,
          termination_date: terminationDate,
          location,
          manager_email: managerEmail,
          source_metadata: sourceMetadata,
          normalized_at: nowIso,
          last_synced_at: nowIso
        };

        db.memoryTables.normalized_employees.set(`${organizationId}:${id}`, normalizedRecord);

        // Department extraction
        if (departmentName) {
          const deptId = `dept-${organizationId}-${departmentCode}`;
          db.memoryTables.normalized_departments.set(`${organizationId}:${departmentCode}`, {
            id: deptId,
            organization_id: organizationId,
            code: departmentCode,
            name: departmentName,
            source_integration: 'bamboohr',
            active_employee_count: (db.memoryTables.normalized_departments.get(`${organizationId}:${departmentCode}`)?.active_employee_count || 0) + 1,
            updated_at: nowIso
          });
        }

        // Traceability Linkage
        const refId = `ref-emp-${id}-bamboohr`;
        db.memoryTables.normalized_source_references.set(`${organizationId}:employee:${id}:bamboohr`, {
          id: refId,
          organization_id: organizationId,
          normalized_entity_type: 'employee',
          normalized_entity_id: id,
          source_integration: 'bamboohr',
          source_table: 'source_bamboo_employees',
          source_record_id: sourceRecordId,
          source_fetched_at: src.fetched_at,
          sync_job_id: src.sync_job_id,
          linked_at: nowIso
        });

        stored++;
      } catch (err) {
        errors.push({ id: src.id, error: err.message });
      }
    }

    await db.bulkQuery(
      `INSERT INTO normalized_employees (
        id, organization_id, source_integration, source_record_id,
        employee_number, first_name, last_name, full_name,
        work_email, personal_email, department_code, department_name,
        job_title, employment_status, employment_type, hire_date,
        termination_date, location, manager_email, source_metadata,
        normalized_at, last_synced_at
      ) VALUES`,
      Array.from(empRowMap.values()),
      (p) => `($${p}, $${p+1}, 'bamboohr', $${p+2}, $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8}, $${p+9}, $${p+10}, $${p+11}, $${p+12}, 'FULL_TIME', $${p+13}, $${p+14}, $${p+15}, $${p+16}, $${p+17}, NOW(), NOW())`,
      `ON CONFLICT (organization_id, source_integration, source_record_id)
      DO UPDATE SET
        employee_number = EXCLUDED.employee_number,
        first_name = EXCLUDED.first_name,
        last_name = EXCLUDED.last_name,
        full_name = EXCLUDED.full_name,
        work_email = EXCLUDED.work_email,
        personal_email = EXCLUDED.personal_email,
        department_code = EXCLUDED.department_code,
        department_name = EXCLUDED.department_name,
        job_title = EXCLUDED.job_title,
        employment_status = EXCLUDED.employment_status,
        hire_date = EXCLUDED.hire_date,
        termination_date = EXCLUDED.termination_date,
        location = EXCLUDED.location,
        manager_email = EXCLUDED.manager_email,
        source_metadata = EXCLUDED.source_metadata,
        normalized_at = NOW()`,
      50
    );

    return { processed, stored, errors };
  },

  /**
   * Normalize Identity Accounts from Microsoft Entra ID
   */
  async normalizeIdentityAccounts(organizationId) {
    await this.ensureSchema();
    const nowIso = new Date().toISOString();

    let processed = 0;
    let stored = 0;
    const errors = [];
    const accRowMap = new Map();

    // 1. Process Google Cloud Identity Users
    const googleUsers = [];
    if (db.memoryTables.source_google_users) {
      for (const rec of db.memoryTables.source_google_users.values()) {
        if (rec.organization_id === organizationId) googleUsers.push(rec);
      }
    }

    for (const src of googleUsers) {
      processed++;
      try {
        const raw = src.raw_data || {};
        const sourceRecordId = String(src.source_record_id || src.id || raw.id || src.primary_email);
        const email = normalizeEmail(src.primary_email || raw.primaryEmail) || (src.primary_email || '').toLowerCase();
        const upn = email;
        const givenName = normalizeName(src.given_name || raw.name?.givenName);
        const familyName = normalizeName(src.family_name || raw.name?.familyName);
        const displayName = normalizeName(src.full_name || raw.name?.fullName || `${givenName || ''} ${familyName || ''}`.trim() || email);
        const employeeId = String(src.employee_id || raw.externalIds?.find(id => id.type === 'organization' || id.type === 'custom')?.value || '').trim() || null;
        const department = normalizeName(src.department || raw.organizations?.[0]?.department || 'General');
        const jobTitle = normalizeName(src.job_title || raw.organizations?.[0]?.title);
        const isAccountEnabled = !src.is_suspended && !src.is_archived && !raw.suspended && !raw.archived;
        const accountStatus = isAccountEnabled ? 'ACTIVE' : (src.is_suspended || raw.suspended ? 'SUSPENDED' : 'ARCHIVED');
        const accountType = (src.is_admin || raw.isAdmin) ? 'ADMIN' : 'MEMBER';
        const createdAtProvider = normalizeTimestamp(raw.creationTime || src.fetched_at);
        const lastSignInAt = normalizeTimestamp(src.last_login_time || raw.lastLoginTime);

        const id = `acc-${organizationId}-${sourceRecordId}`;
        const sourceMetadata = {
          original_provider: 'google_cloud_identity',
          source_record_id: sourceRecordId,
          sync_job_id: src.sync_job_id || null,
          org_unit_path: src.org_unit_path || raw.orgUnitPath || '/',
          manager_email: src.manager_email || raw.relations?.find(r => r.type === 'manager')?.value || null,
          is_admin: Boolean(src.is_admin || raw.isAdmin),
          unmapped_fields: { ...raw }
        };

        accRowMap.set(`google:${sourceRecordId}`, [
          id, organizationId, 'google_identity', sourceRecordId,
          sourceRecordId, upn, email, displayName,
          givenName, familyName, employeeId, department,
          jobTitle, accountStatus, isAccountEnabled, accountType,
          createdAtProvider, lastSignInAt, JSON.stringify(sourceMetadata)
        ]);

        const normalizedRecord = {
          id,
          organization_id: organizationId,
          source_integration: 'google_identity',
          source_record_id: sourceRecordId,
          account_id: sourceRecordId,
          user_principal_name: upn,
          email,
          display_name: displayName,
          first_name: givenName,
          last_name: familyName,
          employee_id: employeeId,
          department,
          job_title: jobTitle,
          account_status: accountStatus,
          is_account_enabled: isAccountEnabled,
          account_type: accountType,
          created_at_provider: createdAtProvider,
          last_sign_in_at: lastSignInAt,
          source_metadata: sourceMetadata,
          normalized_at: nowIso
        };

        db.memoryTables.normalized_identity_accounts.set(`${organizationId}:${id}`, normalizedRecord);

        // Traceability Linkage
        const refId = `ref-acc-${id}-google`;
        db.memoryTables.normalized_source_references.set(`${organizationId}:identity_account:${id}:google_identity`, {
          id: refId,
          organization_id: organizationId,
          normalized_entity_type: 'identity_account',
          normalized_entity_id: id,
          source_integration: 'google_identity',
          source_table: 'source_google_users',
          source_record_id: sourceRecordId,
          source_fetched_at: src.fetched_at,
          sync_job_id: src.sync_job_id,
          linked_at: nowIso
        });

        stored++;
      } catch (err) {
        errors.push({ id: src.id, error: err.message });
      }
    }

    // 2. Process Microsoft Entra ID Users (Preserved for backwards-compatibility)
    const sourceTable = db.memoryTables.source_entra_users;
    const sourceRecords = [];
    if (sourceTable) {
      for (const rec of sourceTable.values()) {
        if (rec.organization_id === organizationId) {
          sourceRecords.push(rec);
        }
      }
    }

    for (const src of sourceRecords) {
      processed++;
      try {
        const raw = src.raw_data || {};
        const sourceRecordId = String(src.source_record_id || raw.id || src.user_principal_name);
        const upn = normalizeEmail(src.user_principal_name || raw.userPrincipalName) || (src.user_principal_name || '').toLowerCase();
        const email = normalizeEmail(src.mail || raw.mail || upn);
        const displayName = normalizeName(src.display_name || raw.displayName || upn);
        const firstName = normalizeName(raw.givenName || raw.firstName);
        const lastName = normalizeName(raw.surname || raw.lastName);
        const employeeId = String(src.employee_id || raw.employeeId || '').trim() || null;
        const department = normalizeName(src.department || raw.department || 'General');
        const jobTitle = normalizeName(src.job_title || raw.jobTitle);
        const isAccountEnabled = src.account_enabled !== false && raw.accountEnabled !== false;
        const accountStatus = normalizeAccountStatus(isAccountEnabled, raw.accountStatus);
        const accountType = raw.userType === 'Guest' ? 'GUEST' : 'MEMBER';
        const createdAtProvider = normalizeTimestamp(src.created_date_time || raw.createdDateTime);
        const lastSignInAt = normalizeTimestamp(raw.signInActivity?.lastSignInDateTime || raw.lastSignInDateTime);

        const id = `acc-${organizationId}-${sourceRecordId}`;
        const sourceMetadata = {
          original_provider: 'microsoft_entra',
          source_record_id: sourceRecordId,
          sync_job_id: src.sync_job_id || null,
          unmapped_fields: { ...raw }
        };

        accRowMap.set(`entra:${sourceRecordId}`, [
          id, organizationId, 'microsoft_entra', sourceRecordId,
          sourceRecordId, upn, email, displayName,
          firstName, lastName, employeeId, department,
          jobTitle, accountStatus, isAccountEnabled, accountType,
          createdAtProvider, lastSignInAt, JSON.stringify(sourceMetadata)
        ]);

        const normalizedRecord = {
          id,
          organization_id: organizationId,
          source_integration: 'microsoft_entra',
          source_record_id: sourceRecordId,
          account_id: sourceRecordId,
          user_principal_name: upn,
          email,
          display_name: displayName,
          first_name: firstName,
          last_name: lastName,
          employee_id: employeeId,
          department,
          job_title: jobTitle,
          account_status: accountStatus,
          is_account_enabled: isAccountEnabled,
          account_type: accountType,
          created_at_provider: createdAtProvider,
          last_sign_in_at: lastSignInAt,
          source_metadata: sourceMetadata,
          normalized_at: nowIso
        };

        db.memoryTables.normalized_identity_accounts.set(`${organizationId}:${id}`, normalizedRecord);

        // Traceability Linkage
        const refId = `ref-acc-${id}-entra`;
        db.memoryTables.normalized_source_references.set(`${organizationId}:identity_account:${id}:microsoft_entra`, {
          id: refId,
          organization_id: organizationId,
          normalized_entity_type: 'identity_account',
          normalized_entity_id: id,
          source_integration: 'microsoft_entra',
          source_table: 'source_entra_users',
          source_record_id: sourceRecordId,
          source_fetched_at: src.fetched_at,
          sync_job_id: src.sync_job_id,
          linked_at: nowIso
        });

        stored++;
      } catch (err) {
        errors.push({ id: src.id, error: err.message });
      }
    }

    if (accRowMap.size > 0) {
      await db.bulkQuery(
        `INSERT INTO normalized_identity_accounts (
          id, organization_id, source_integration, source_record_id,
          account_id, user_principal_name, email, display_name,
          first_name, last_name, employee_id, department,
          job_title, account_status, is_account_enabled, account_type,
          created_at_provider, last_sign_in_at, source_metadata, normalized_at
        ) VALUES`,
        Array.from(accRowMap.values()),
        (p) => `($${p}, $${p+1}, $${p+2}, $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8}, $${p+9}, $${p+10}, $${p+11}, $${p+12}, $${p+13}, $${p+14}, $${p+15}, $${p+16}, $${p+17}, $${p+18}, NOW())`,
        `ON CONFLICT (organization_id, source_integration, source_record_id)
        DO UPDATE SET
          account_id = EXCLUDED.account_id,
          user_principal_name = EXCLUDED.user_principal_name,
          email = EXCLUDED.email,
          display_name = EXCLUDED.display_name,
          first_name = EXCLUDED.first_name,
          last_name = EXCLUDED.last_name,
          employee_id = EXCLUDED.employee_id,
          department = EXCLUDED.department,
          job_title = EXCLUDED.job_title,
          account_status = EXCLUDED.account_status,
          is_account_enabled = EXCLUDED.is_account_enabled,
          account_type = EXCLUDED.account_type,
          created_at_provider = EXCLUDED.created_at_provider,
          last_sign_in_at = EXCLUDED.last_sign_in_at,
          source_metadata = EXCLUDED.source_metadata,
          normalized_at = NOW()`,
        50
      );
    }

    return { processed, stored, errors };
  },

  /**
   * Normalize Managed Devices across Intune, Kandji, and Jamf Pro
   */
  async normalizeDevices(organizationId, options = {}) {
    await this.ensureSchema();
    const nowIso = new Date().toISOString();
    const targetProvider = options?.provider || null;

    let processed = 0;
    let stored = 0;
    const errors = [];
    const devRowMap = new Map();

    // Helper to process a device source entry
    const processDeviceRecord = async (src, provider, table) => {
      processed++;
      try {
        const raw = src.raw_data || {};
        const sourceRecordId = String(src.source_record_id || raw.id || raw.ID || raw.device_id || raw.serial_number);
        const deviceName = normalizeDeviceName(src.device_name || raw.deviceName || raw.DeviceName || raw.device_name || raw.name);
        const rawSerial = src.serial_number || raw.serialNumber || raw.InvDevice?.SerialNumber || raw.serial_number;
        const cleanSerial = normalizeSerialNumber(rawSerial);
        const model = normalizeName(src.model || raw.model || raw.InvDevice?.Model || raw.model_name || raw.model_identifier || 'Standard Endpoint');
        const rawOs = src.operating_system || raw.operatingSystem || raw.OperatingSystem?.Name || raw.os || raw.os_version;
        const rawPlatform = src.platform || raw.platform;
        const { platform, osName, osVersion } = normalizePlatformAndOs(rawOs, rawPlatform, model);

        const assignedUserEmail = normalizeEmail(
          src.user_principal_name || src.assigned_user_email || (typeof src.assigned_user === 'string' ? src.assigned_user : '') || raw.userPrincipalName || raw.userEmail || raw.user?.email || raw.User?.Email || raw.username || raw.email
        );
        const rawUserName = raw.user?.name || raw.User?.Name || (typeof src.assigned_user === 'string' ? src.assigned_user : '') || raw.assigned_user_name || raw.realname;
        const assignedUserName = normalizeName(rawUserName);
        const complianceState = normalizeComplianceState(src.compliance_state || raw.complianceState || raw.compliance_state);
        const managementState = raw.managementState || raw.management_state || 'MANAGED';
        const lastCheckIn = normalizeTimestamp(src.last_sync_date_time || src.last_inventory_update || src.last_report_date || raw.lastSyncDateTime || raw.last_check_in || raw.report_date_utc || raw.InvDevice?.ReportDate);

        // Derive manufacturer
        let manufacturer = src.manufacturer || raw.manufacturer || raw.InvDevice?.Manufacturer || 'Unknown';
        if (manufacturer === 'Unknown' || !manufacturer) {
          if (platform === 'MACOS' || platform === 'IOS' || platform === 'IPADOS' || model.toLowerCase().includes('apple')) {
            manufacturer = 'Apple';
          } else if (model.toLowerCase().includes('acer')) {
            manufacturer = 'Acer';
          } else if (model.toLowerCase().includes('dell') || model.toLowerCase().includes('xps') || model.toLowerCase().includes('latitude')) {
            manufacturer = 'Dell';
          } else if (model.toLowerCase().includes('lenovo') || model.toLowerCase().includes('thinkpad')) {
            manufacturer = 'Lenovo';
          } else if (model.toLowerCase().includes('hp') || model.toLowerCase().includes('elitebook')) {
            manufacturer = 'HP';
          } else if (model.toLowerCase().includes('surface')) {
            manufacturer = 'Microsoft';
          }
        }

        const id = `dev-${organizationId}-${cleanSerial || sourceRecordId}`;
        const sourceMetadata = {
          original_provider: provider,
          source_record_id: sourceRecordId,
          sync_job_id: src.sync_job_id || null,
          unmapped_fields: { ...raw }
        };

        devRowMap.set(`${provider}:${sourceRecordId}`, [
          id, organizationId, provider, sourceRecordId,
          deviceName, rawSerial, cleanSerial, model,
          manufacturer, platform, osName, osVersion,
          assignedUserEmail, assignedUserName, complianceState,
          managementState, lastCheckIn, JSON.stringify(sourceMetadata)
        ]);

        const normalizedRecord = {
          id,
          organization_id: organizationId,
          source_integration: provider,
          source_record_id: sourceRecordId,
          device_name: deviceName,
          serial_number: rawSerial,
          clean_serial_number: cleanSerial,
          model,
          manufacturer,
          platform,
          os_name: osName,
          os_version: osVersion,
          assigned_user_email: assignedUserEmail,
          assigned_user_name: assignedUserName,
          compliance_state: complianceState,
          management_state: managementState,
          last_check_in_at: lastCheckIn,
          source_metadata: sourceMetadata,
          normalized_at: nowIso
        };

        db.memoryTables.normalized_devices.set(`${organizationId}:${id}`, normalizedRecord);

        // Traceability Linkage
        const refId = `ref-dev-${id}-${provider}`;
        db.memoryTables.normalized_source_references.set(`${organizationId}:device:${id}:${provider}`, {
          id: refId,
          organization_id: organizationId,
          normalized_entity_type: 'device',
          normalized_entity_id: id,
          source_integration: provider,
          source_table: table,
          source_record_id: sourceRecordId,
          source_fetched_at: src.fetched_at,
          sync_job_id: src.sync_job_id,
          linked_at: nowIso
        });

        stored++;
      } catch (err) {
        errors.push({ id: src.id, provider, error: err.message });
      }
    };

    // 1. Process Microsoft Intune Devices
    if (!targetProvider || targetProvider === 'microsoft_intune' || targetProvider === 'intune') {
      for (const rec of db.memoryTables.source_intune_devices.values()) {
        if (rec.organization_id === organizationId) {
          await processDeviceRecord(rec, 'microsoft_intune', 'source_intune_devices');
        }
      }
    }

    // 2. Process Kandji Devices
    if (!targetProvider || targetProvider === 'kandji') {
      for (const rec of db.memoryTables.source_kandji_devices.values()) {
        if (rec.organization_id === organizationId) {
          await processDeviceRecord(rec, 'kandji', 'source_kandji_devices');
        }
      }
    }

    // 3. Process Jamf Pro Devices
    if (!targetProvider || targetProvider === 'jamf_pro' || targetProvider === 'jamf') {
      for (const rec of db.memoryTables.source_jamf_devices.values()) {
        if (rec.organization_id === organizationId) {
          await processDeviceRecord(rec, 'jamf_pro', 'source_jamf_devices');
        }
      }
    }

    // 4. Process Miradore MDM Devices
    if (!targetProvider || targetProvider === 'miradore') {
      for (const rec of db.memoryTables.source_miradore_devices.values()) {
        if (rec.organization_id === organizationId) {
          await processDeviceRecord(rec, 'miradore', 'source_miradore_devices');
        }
      }
    }

    await db.bulkQuery(
      `INSERT INTO normalized_devices (
        id, organization_id, source_integration, source_record_id,
        device_name, serial_number, clean_serial_number, model,
        manufacturer, platform, os_name, os_version,
        assigned_user_email, assigned_user_name, compliance_state,
        management_state, last_check_in_at, source_metadata, normalized_at
      ) VALUES`,
      Array.from(devRowMap.values()),
      (p) => `($${p}, $${p+1}, $${p+2}, $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8}, $${p+9}, $${p+10}, $${p+11}, $${p+12}, $${p+13}, $${p+14}, $${p+15}, $${p+16}, $${p+17}, NOW())`,
      `ON CONFLICT (organization_id, source_integration, source_record_id)
      DO UPDATE SET
        device_name = EXCLUDED.device_name,
        serial_number = EXCLUDED.serial_number,
        clean_serial_number = EXCLUDED.clean_serial_number,
        model = EXCLUDED.model,
        manufacturer = EXCLUDED.manufacturer,
        platform = EXCLUDED.platform,
        os_name = EXCLUDED.os_name,
        os_version = EXCLUDED.os_version,
        assigned_user_email = EXCLUDED.assigned_user_email,
        assigned_user_name = EXCLUDED.assigned_user_name,
        compliance_state = EXCLUDED.compliance_state,
        management_state = EXCLUDED.management_state,
        last_check_in_at = EXCLUDED.last_check_in_at,
        source_metadata = EXCLUDED.source_metadata,
        normalized_at = NOW()`,
      50
    );

    return { processed, stored, errors };
  },

  /**
   * Run full data normalization pipeline across all sources
   */
  async runFullNormalization(organizationId) {
    await this.ensureSchema();

    const empResult = await this.normalizeEmployees(organizationId);
    const accResult = await this.normalizeIdentityAccounts(organizationId);
    const devResult = await this.normalizeDevices(organizationId);

    // Automatically trigger employee and device matching
    let matchingResult = null;
    try {
      matchingResult = await matchingService.runMatchingEngine(organizationId);
    } catch (mErr) {
      console.warn('Matching engine auto-trigger notice:', mErr.message);
    }

    return {
      success: true,
      timestamp: new Date().toISOString(),
      employees: empResult,
      identityAccounts: accResult,
      devices: devResult,
      matching: matchingResult,
      totalNormalized: empResult.stored + accResult.stored + devResult.stored
    };
  },

  /**
   * Query Normalized Employees
   */
  async getNormalizedEmployees(organizationId, {
    search = '',
    status = 'all',
    department = 'all',
    page = 1,
    pageSize = 25,
    sortBy = 'full_name',
    sortDir = 'ASC'
  } = {}) {
    await this.ensureSchema();
    let records = [];

    for (const emp of db.memoryTables.normalized_employees.values()) {
      if (emp.organization_id === organizationId) {
        records.push(emp);
      }
    }

    // Search filter
    if (search && search.trim()) {
      const q = search.toLowerCase().trim();
      records = records.filter(e => 
        (e.full_name || '').toLowerCase().includes(q) ||
        (e.work_email || '').toLowerCase().includes(q) ||
        (e.employee_number || '').toLowerCase().includes(q) ||
        (e.job_title || '').toLowerCase().includes(q) ||
        (e.department_name || '').toLowerCase().includes(q)
      );
    }

    // Status filter
    if (status && status !== 'all') {
      records = records.filter(e => e.employment_status === status);
    }

    // Department filter
    if (department && department !== 'all') {
      records = records.filter(e => e.department_code === department || e.department_name === department);
    }

    const totalCount = records.length;
    records.sort((a, b) => {
      const valA = a[sortBy] || '';
      const valB = b[sortBy] || '';
      return sortDir.toUpperCase() === 'DESC' ? (valA < valB ? 1 : -1) : (valA > valB ? 1 : -1);
    });

    const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(pageSize, 10);
    const paginated = records.slice(offset, offset + parseInt(pageSize, 10));

    return {
      success: true,
      page: parseInt(page, 10),
      pageSize: parseInt(pageSize, 10),
      totalCount,
      totalPages: Math.ceil(totalCount / parseInt(pageSize, 10)) || 1,
      records: paginated
    };
  },

  /**
   * Query Normalized Identity Accounts
   */
  async getNormalizedAccounts(organizationId, {
    search = '',
    status = 'all',
    page = 1,
    pageSize = 25,
    sortBy = 'display_name',
    sortDir = 'ASC'
  } = {}) {
    await this.ensureSchema();
    let records = [];

    for (const acc of db.memoryTables.normalized_identity_accounts.values()) {
      if (acc.organization_id === organizationId) {
        records.push(acc);
      }
    }

    if (search && search.trim()) {
      const q = search.toLowerCase().trim();
      records = records.filter(a => 
        (a.display_name || '').toLowerCase().includes(q) ||
        (a.user_principal_name || '').toLowerCase().includes(q) ||
        (a.email || '').toLowerCase().includes(q) ||
        (a.employee_id || '').toLowerCase().includes(q)
      );
    }

    if (status && status !== 'all') {
      records = records.filter(a => a.account_status === status);
    }

    const totalCount = records.length;
    records.sort((a, b) => {
      const valA = a[sortBy] || '';
      const valB = b[sortBy] || '';
      return sortDir.toUpperCase() === 'DESC' ? (valA < valB ? 1 : -1) : (valA > valB ? 1 : -1);
    });

    const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(pageSize, 10);
    const paginated = records.slice(offset, offset + parseInt(pageSize, 10));

    return {
      success: true,
      page: parseInt(page, 10),
      pageSize: parseInt(pageSize, 10),
      totalCount,
      totalPages: Math.ceil(totalCount / parseInt(pageSize, 10)) || 1,
      records: paginated
    };
  },

  /**
   * Query Normalized Managed Devices
   */
  async getNormalizedDevices(organizationId, {
    search = '',
    platform = 'all',
    compliance = 'all',
    page = 1,
    pageSize = 25,
    sortBy = 'device_name',
    sortDir = 'ASC'
  } = {}) {
    await this.ensureSchema();
    let records = [];

    for (const dev of db.memoryTables.normalized_devices.values()) {
      if (dev.organization_id === organizationId) {
        records.push(dev);
      }
    }

    if (search && search.trim()) {
      const q = search.toLowerCase().trim();
      records = records.filter(d => 
        (d.device_name || '').toLowerCase().includes(q) ||
        (d.clean_serial_number || '').toLowerCase().includes(q) ||
        (d.serial_number || '').toLowerCase().includes(q) ||
        (d.assigned_user_email || '').toLowerCase().includes(q) ||
        (d.model || '').toLowerCase().includes(q)
      );
    }

    if (platform && platform !== 'all') {
      records = records.filter(d => d.platform === platform);
    }

    if (compliance && compliance !== 'all') {
      records = records.filter(d => d.compliance_state === compliance);
    }

    const totalCount = records.length;
    records.sort((a, b) => {
      const valA = a[sortBy] || '';
      const valB = b[sortBy] || '';
      return sortDir.toUpperCase() === 'DESC' ? (valA < valB ? 1 : -1) : (valA > valB ? 1 : -1);
    });

    const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(pageSize, 10);
    const paginated = records.slice(offset, offset + parseInt(pageSize, 10));

    return {
      success: true,
      page: parseInt(page, 10),
      pageSize: parseInt(pageSize, 10),
      totalCount,
      totalPages: Math.ceil(totalCount / parseInt(pageSize, 10)) || 1,
      records: paginated
    };
  },

  /**
   * Query Normalized Departments
   */
  async getNormalizedDepartments(organizationId) {
    await this.ensureSchema();
    const depts = [];
    for (const d of db.memoryTables.normalized_departments.values()) {
      if (d.organization_id === organizationId) {
        depts.push(d);
      }
    }
    return { success: true, departments: depts.sort((a, b) => a.name.localeCompare(b.name)) };
  },

  /**
   * Query Traceability Link: Links normalized entity back to raw source records
   */
  async getEntityTraceability(organizationId, entityType, entityId) {
    await this.ensureSchema();
    const references = [];

    for (const ref of db.memoryTables.normalized_source_references.values()) {
      if (ref.organization_id === organizationId && ref.normalized_entity_id === entityId) {
        references.push(ref);
      }
    }

    return {
      success: true,
      entityId,
      entityType,
      references
    };
  },

  /**
   * Normalization Engine Summary & Stats
   */
  async getNormalizationSummary(organizationId) {
    await this.ensureSchema();
    const employeeCount = Array.from(db.memoryTables.normalized_employees.values())
      .filter(e => e.organization_id === organizationId).length;
    const accountCount = Array.from(db.memoryTables.normalized_identity_accounts.values())
      .filter(a => a.organization_id === organizationId).length;
    const deviceCount = Array.from(db.memoryTables.normalized_devices.values())
      .filter(d => d.organization_id === organizationId).length;
    const departmentCount = Array.from(db.memoryTables.normalized_departments.values())
      .filter(d => d.organization_id === organizationId).length;

    return {
      success: true,
      summary: {
        totalEmployees: employeeCount,
        totalIdentityAccounts: accountCount,
        totalManagedDevices: deviceCount,
        totalDepartments: departmentCount,
        totalNormalizedEntities: employeeCount + accountCount + deviceCount,
        lastNormalizedAt: new Date().toISOString()
      }
    };
  }
};
