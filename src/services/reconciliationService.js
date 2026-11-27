import { db, initDbSchema } from './db.js';
import { sanitizeLog } from './config.js';
import { normalizeEmail, normalizeSerialNumber } from './normalizationService.js';
import { matchingService } from './matchingService.js';

// ==========================================
// 1. AUTHORITATIVE SOURCES & CONSTANTS
// ==========================================

export const DEFAULT_AUTHORITATIVE_SOURCES = {
  // Employee Core Attributes -> BambooHR is System of Record
  employment_status: 'bamboohr',
  first_name: 'bamboohr',
  last_name: 'bamboohr',
  full_name: 'bamboohr',
  employee_number: 'bamboohr',
  job_title: 'bamboohr',
  department_name: 'bamboohr',
  hire_date: 'bamboohr',
  termination_date: 'bamboohr',
  manager_email: 'bamboohr',

  // Identity & Access -> Microsoft Entra ID is System of Record
  account_status: 'microsoft_entra',
  is_account_enabled: 'microsoft_entra',
  user_principal_name: 'microsoft_entra',
  account_type: 'microsoft_entra',
  last_sign_in_at: 'microsoft_entra',

  // Device Management:
  // Miradore MDM & Intune & Kandji
  device_miradore: 'miradore',
  device_compliance_miradore: 'miradore',
  device_windows: 'microsoft_intune',
  device_compliance_windows: 'microsoft_intune',
  device_management_windows: 'microsoft_intune',

  // macOS & Apple -> Kandji / Jamf Pro
  device_macos: 'kandji',
  device_ios: 'kandji',

  // Enterprise Assets & Hardware Inventory -> Jira Assets
  jira_assets: 'jira_assets'
};

export const RECONCILIATION_CATEGORIES = {
  ACCOUNT_STATUS: 'ACCOUNT_STATUS',
  EMPLOYEE_IDENTITY: 'EMPLOYEE_IDENTITY',
  DEVICE_ASSIGNMENT: 'DEVICE_ASSIGNMENT',
  MISSING_RECORD: 'MISSING_RECORD',
  DATA_HYGIENE: 'DATA_HYGIENE'
};

export const RECONCILIATION_SEVERITY = {
  CRITICAL: 'CRITICAL',
  HIGH: 'HIGH',
  MEDIUM: 'MEDIUM',
  LOW: 'LOW',
  INFO: 'INFO'
};

export const RECONCILIATION_TYPES = {
  // Account vs Employment Status
  ACTIVE_ACCOUNT_FOR_TERMINATED_EMPLOYEE: 'ACTIVE_ACCOUNT_FOR_TERMINATED_EMPLOYEE',
  DISABLED_ACCOUNT_FOR_ACTIVE_EMPLOYEE: 'DISABLED_ACCOUNT_FOR_ACTIVE_EMPLOYEE',

  // Attribute Mismatches
  ATTRIBUTE_MISMATCH: 'ATTRIBUTE_MISMATCH',
  DEPARTMENT_MISMATCH: 'DEPARTMENT_MISMATCH',
  JOB_TITLE_MISMATCH: 'JOB_TITLE_MISMATCH',
  NAME_MISMATCH: 'NAME_MISMATCH',

  // Missing Records
  ORPHAN_ACCOUNT: 'ORPHAN_ACCOUNT',
  MISSING_IN_HR: 'MISSING_IN_HR',
  MISSING_IN_IDENTITY: 'MISSING_IN_IDENTITY',

  // Device & Asset Inconsistencies
  DEVICE_ASSIGNED_TO_TERMINATED_EMPLOYEE: 'DEVICE_ASSIGNED_TO_TERMINATED_EMPLOYEE',
  CROSS_MDM_ASSIGNMENT_MISMATCH: 'CROSS_MDM_ASSIGNMENT_MISMATCH',
  UNASSIGNED_MANAGED_DEVICE: 'UNASSIGNED_MANAGED_DEVICE',
  ACTIVE_EMPLOYEE_WITHOUT_DEVICE: 'ACTIVE_EMPLOYEE_WITHOUT_DEVICE',

  // Incomplete / Outdated Data
  INCOMPLETE_SOURCE_DATA: 'INCOMPLETE_SOURCE_DATA'
};

// In-memory run locks to prevent concurrent duplicate executions per tenant
const runningReconciliations = new Set();
const lastRunTimestamps = new Map();

export const reconciliationService = {
  /**
   * Ensure database schema is ready
   */
  async ensureSchema() {
    return initDbSchema();
  },

  /**
   * 1. GET AUTHORITATIVE CONFIGURATION FOR AN ORGANIZATION
   * Retrieves default authoritative sources merged with tenant overrides.
   */
  async getAuthoritativeConfig(organizationId) {
    await this.ensureSchema();

    let customSources = {};
    let customRules = {};

    // Check memory store
    if (db.memoryTables.organization_settings.has(organizationId)) {
      const stored = db.memoryTables.organization_settings.get(organizationId);
      customSources = stored.authoritative_sources || {};
      customRules = stored.reconciliation_rules || {};
    }

    // Check database
    try {
      const res = await db.query(
        `SELECT authoritative_sources, reconciliation_rules, settings 
         FROM organization_settings WHERE organization_id = $1`,
        [organizationId]
      );
      if (res && res.rows && res.rows.length > 0) {
        const row = res.rows[0];
        customSources = typeof row.authoritative_sources === 'string'
          ? JSON.parse(row.authoritative_sources)
          : (row.authoritative_sources || {});
        customRules = typeof row.reconciliation_rules === 'string'
          ? JSON.parse(row.reconciliation_rules)
          : (row.reconciliation_rules || {});
      }
    } catch (e) {
      // In-memory fallback is already ready
    }

    return {
      sources: {
        ...DEFAULT_AUTHORITATIVE_SOURCES,
        ...customSources
      },
      rules: {
        ignoreEmptyAttributes: true,
        caseInsensitiveMatching: true,
        alertOnTerminatedUsersHoldingHardware: true,
        alertOnOrphanAccounts: true,
        alertOnActiveAccountForTerminatedUser: true,
        ...customRules
      }
    };
  },

  /**
   * Save / Override Authoritative Sources & Rules for an Organization
   */
  async saveAuthoritativeConfig(organizationId, { authoritativeSources = {}, reconciliationRules = {} } = {}) {
    await this.ensureSchema();

    const record = {
      organization_id: organizationId,
      authoritative_sources: authoritativeSources,
      reconciliation_rules: reconciliationRules,
      updated_at: new Date().toISOString()
    };

    db.memoryTables.organization_settings.set(organizationId, record);

    try {
      await db.query(`
        INSERT INTO organization_settings (
          organization_id, authoritative_sources, reconciliation_rules, updated_at
        ) VALUES ($1, $2, $3, NOW())
        ON CONFLICT (organization_id) DO UPDATE SET
          authoritative_sources = EXCLUDED.authoritative_sources,
          reconciliation_rules = EXCLUDED.reconciliation_rules,
          updated_at = NOW()
      `, [
        organizationId,
        JSON.stringify(authoritativeSources),
        JSON.stringify(reconciliationRules)
      ]);
    } catch (e) {}

    return {
      success: true,
      organizationId,
      config: await this.getAuthoritativeConfig(organizationId)
    };
  },

  /**
   * Helper: Load all normalized data and matching relationships for an organization
   */
  async loadReconciliationDataset(organizationId) {
    const employees = [];
    const accounts = [];
    const devices = [];
    const matchedEmps = [];
    const matchedDevs = [];
    const matchedAsgns = [];

    // 1. Employees
    for (const emp of db.memoryTables.normalized_employees.values()) {
      if (emp.organization_id === organizationId) employees.push(emp);
    }
    // 2. Identity Accounts
    for (const acc of db.memoryTables.normalized_identity_accounts.values()) {
      if (acc.organization_id === organizationId) accounts.push(acc);
    }
    // 3. Devices
    for (const dev of db.memoryTables.normalized_devices.values()) {
      if (dev.organization_id === organizationId) devices.push(dev);
    }
    // 4. Matched Employees
    for (const m of db.memoryTables.matched_employees.values()) {
      if (m.organization_id === organizationId) matchedEmps.push(m);
    }
    // 5. Matched Devices
    for (const m of db.memoryTables.matched_devices.values()) {
      if (m.organization_id === organizationId) matchedDevs.push(m);
    }
    // 6. Matched Device Assignments
    for (const m of db.memoryTables.matched_device_assignments.values()) {
      if (m.organization_id === organizationId) matchedAsgns.push(m);
    }

    // Try reading from database if memory is empty
    if (employees.length === 0 || accounts.length === 0) {
      try {
        const empRes = await db.query('SELECT * FROM normalized_employees WHERE organization_id = $1', [organizationId]);
        if (empRes?.rows) employees.push(...empRes.rows);

        const accRes = await db.query('SELECT * FROM normalized_identity_accounts WHERE organization_id = $1', [organizationId]);
        if (accRes?.rows) accounts.push(...accRes.rows);

        const devRes = await db.query('SELECT * FROM normalized_devices WHERE organization_id = $1', [organizationId]);
        if (devRes?.rows) devices.push(...devRes.rows);

        const mEmpRes = await db.query('SELECT * FROM matched_employees WHERE organization_id = $1', [organizationId]);
        if (mEmpRes?.rows) matchedEmps.push(...mEmpRes.rows);

        const mDevRes = await db.query('SELECT * FROM matched_devices WHERE organization_id = $1', [organizationId]);
        if (mDevRes?.rows) matchedDevs.push(...mDevRes.rows);

        const mAsgnRes = await db.query('SELECT * FROM matched_device_assignments WHERE organization_id = $1', [organizationId]);
        if (mAsgnRes?.rows) matchedAsgns.push(...mAsgnRes.rows);
      } catch (e) {}
    }

    return {
      employees,
      accounts,
      devices,
      matchedEmps,
      matchedDevs,
      matchedAsgns
    };
  },

  /**
   * 2. CORE RECONCILIATION ENGINE EXECUTION
   * Compares employee, account, and device records using authoritative sources.
   * Prevents duplicates, handles incomplete data gracefully, and logs complete history.
   */
  async runReconciliation(organizationId, options = {}) {
    const {
      trigger = 'MANUAL', // 'MANUAL' | 'SCHEDULED'
      force = false,
      now = new Date()
    } = options;

    await this.ensureSchema();

    // 1. Check Execution Throttling & Deduplication (Requirements 10 & 11)
    if (runningReconciliations.has(organizationId)) {
      return {
        success: false,
        status: 'ALREADY_RUNNING',
        message: 'A reconciliation run is currently in progress for this organization.'
      };
    }

    const lastRunTime = lastRunTimestamps.get(organizationId);
    if (!force && lastRunTime && (now.getTime() - lastRunTime < 5000)) {
      // Cooldown to prevent spamming duplicate runs
      const latest = await this.getLatestReconciliation(organizationId);
      if (latest) return latest;
    }

    runningReconciliations.add(organizationId);
    lastRunTimestamps.set(organizationId, now.getTime());

    const runId = `recon-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
    const startedAt = now.toISOString();

    try {
      // 2. Load Configuration & Dataset
      const config = await this.getAuthoritativeConfig(organizationId);
      const dataset = await this.loadReconciliationDataset(organizationId);

      const systemsComparedSet = new Set(['bamboohr', 'microsoft_entra']);
      for (const dev of dataset.devices) {
        if (dev.source_integration) systemsComparedSet.add(dev.source_integration);
      }
      const systemsCompared = Array.from(systemsComparedSet);

      const items = [];
      const successfulMatches = [];
      const mismatches = [];
      const missingRecords = [];
      const incompleteDataRecords = [];

      // Create quick lookup indices
      const empById = new Map();
      const empByEmail = new Map();
      const empByNumber = new Map();

      for (const emp of dataset.employees) {
        empById.set(emp.id, emp);
        const normEmail = normalizeEmail(emp.work_email);
        if (normEmail) empByEmail.set(normEmail, emp);
        if (emp.employee_number) empByNumber.set(emp.employee_number.trim().toLowerCase(), emp);
      }

      const accById = new Map();
      const accByEmail = new Map();
      const accByEmpId = new Map();

      for (const acc of dataset.accounts) {
        accById.set(acc.id, acc);
        const normEmail = normalizeEmail(acc.email || acc.user_principal_name);
        if (normEmail) accByEmail.set(normEmail, acc);
        if (acc.employee_id) accByEmpId.set(acc.employee_id.trim().toLowerCase(), acc);
      }

      // Map paired matches
      const pairedEmployeeAccounts = [];
      const pairedEmpIds = new Set();
      const pairedAccIds = new Set();

      // Check matched_employees table first
      for (const match of dataset.matchedEmps) {
        if (match.employee_id && match.identity_account_id) {
          const emp = empById.get(match.employee_id);
          const acc = accById.get(match.identity_account_id);
          if (emp && acc) {
            pairedEmployeeAccounts.push({ emp, acc, matchRecord: match });
            pairedEmpIds.add(emp.id);
            pairedAccIds.add(acc.id);
          }
        }
      }

      // Fallback pairing for any unmatched records using deterministic IDs/email
      for (const emp of dataset.employees) {
        if (pairedEmpIds.has(emp.id)) continue;

        let matchedAcc = null;
        if (emp.employee_number && accByEmpId.has(emp.employee_number.trim().toLowerCase())) {
          matchedAcc = accByEmpId.get(emp.employee_number.trim().toLowerCase());
        } else if (emp.work_email && accByEmail.has(normalizeEmail(emp.work_email))) {
          matchedAcc = accByEmail.get(normalizeEmail(emp.work_email));
        }

        if (matchedAcc && !pairedAccIds.has(matchedAcc.id)) {
          pairedEmployeeAccounts.push({ emp, acc: matchedAcc, matchRecord: null });
          pairedEmpIds.add(emp.id);
          pairedAccIds.add(matchedAcc.id);
        }
      }

      // -------------------------------------------------------------
      // COMPARISON 1 & 3: EMPLOYEE IDENTITY & ACCOUNT STATUS RECONCILIATION
      // -------------------------------------------------------------
      for (const pair of pairedEmployeeAccounts) {
        const { emp, acc } = pair;
        const empStatus = (emp.employment_status || 'ACTIVE').toUpperCase();
        const isTerminated = empStatus === 'TERMINATED' || empStatus === 'INACTIVE';
        const isAccountActive = acc.is_account_enabled === true || (acc.account_status || 'ENABLED').toUpperCase() === 'ENABLED';

        // Check 1: Account Status vs Employment Status (Requirement 3)
        if (isTerminated && isAccountActive) {
          const item = {
            id: `recon-stat-${emp.id}-${acc.id}`,
            category: RECONCILIATION_CATEGORIES.ACCOUNT_STATUS,
            type: RECONCILIATION_TYPES.ACTIVE_ACCOUNT_FOR_TERMINATED_EMPLOYEE,
            severity: RECONCILIATION_SEVERITY.CRITICAL,
            title: `Active Entra ID account retained for terminated employee (${emp.full_name || emp.work_email})`,
            description: `Employee was marked as ${empStatus} in BambooHR (authoritative system), but their Microsoft Entra ID account (${acc.user_principal_name || acc.email}) remains ENABLED. This creates an immediate unauthorized access risk.`,
            entityType: 'EMPLOYEE',
            entityId: emp.id,
            authoritativeSource: config.sources.employment_status || 'bamboohr',
            authoritativeValue: {
              status: empStatus,
              terminationDate: emp.termination_date || null
            },
            conflictingSource: config.sources.account_status || 'microsoft_entra',
            conflictingValue: {
              accountStatus: acc.account_status || 'ENABLED',
              isAccountEnabled: acc.is_account_enabled
            },
            field: 'employment_status',
            sourceRecords: [
              { integration: 'bamboohr', table: 'normalized_employees', recordId: emp.source_record_id, id: emp.id },
              { integration: 'microsoft_entra', table: 'normalized_identity_accounts', recordId: acc.source_record_id, id: acc.id }
            ],
            remediationAction: 'Immediately disable identity account in Microsoft Entra ID, revoke existing OAuth/session tokens, and retrieve assigned credentials.',
            status: 'OPEN',
            detectedAt: startedAt
          };
          items.push(item);
          mismatches.push(item);
        } else if (!isTerminated && !isAccountActive) {
          // Active employee with disabled identity account
          const item = {
            id: `recon-stat-${emp.id}-${acc.id}`,
            category: RECONCILIATION_CATEGORIES.ACCOUNT_STATUS,
            type: RECONCILIATION_TYPES.DISABLED_ACCOUNT_FOR_ACTIVE_EMPLOYEE,
            severity: RECONCILIATION_SEVERITY.WARNING,
            title: `Disabled identity account for active personnel (${emp.full_name || emp.work_email})`,
            description: `Employee is actively employed in BambooHR, but their Microsoft Entra ID account is DISABLED. The employee may experience unexpected system lockouts.`,
            entityType: 'EMPLOYEE',
            entityId: emp.id,
            authoritativeSource: config.sources.employment_status || 'bamboohr',
            authoritativeValue: { status: empStatus },
            conflictingSource: config.sources.account_status || 'microsoft_entra',
            conflictingValue: { accountStatus: acc.account_status || 'DISABLED', isAccountEnabled: acc.is_account_enabled },
            field: 'account_status',
            sourceRecords: [
              { integration: 'bamboohr', table: 'normalized_employees', recordId: emp.source_record_id, id: emp.id },
              { integration: 'microsoft_entra', table: 'normalized_identity_accounts', recordId: acc.source_record_id, id: acc.id }
            ],
            remediationAction: 'Verify whether the employee is on temporary administrative leave or re-enable their Entra ID account.',
            status: 'OPEN',
            detectedAt: startedAt
          };
          items.push(item);
          mismatches.push(item);
        } else {
          // Status reconciled cleanly!
          successfulMatches.push({
            type: 'IDENTITY_STATUS_MATCH',
            employeeId: emp.id,
            accountId: acc.id,
            employeeName: emp.full_name,
            email: emp.work_email,
            status: empStatus
          });
        }

        // Check 2: Core Attribute Discrepancies (Department, Job Title, Full Name) (Requirement 1 & 5)
        // Authoritative source for department: config.sources.department_name
        const empDept = (emp.department_name || '').trim();
        const accDept = (acc.department || '').trim();

        if (empDept && accDept) {
          if (empDept.toLowerCase() !== accDept.toLowerCase()) {
            const authoritativeSys = config.sources.department_name || 'bamboohr';
            const authDept = authoritativeSys === 'bamboohr' ? empDept : accDept;
            const conflictDept = authoritativeSys === 'bamboohr' ? accDept : empDept;
            const conflictSys = authoritativeSys === 'bamboohr' ? 'microsoft_entra' : 'bamboohr';

            const item = {
              id: `recon-dept-${emp.id}-${acc.id}`,
              category: RECONCILIATION_CATEGORIES.EMPLOYEE_IDENTITY,
              type: RECONCILIATION_TYPES.DEPARTMENT_MISMATCH,
              severity: RECONCILIATION_SEVERITY.MEDIUM,
              title: `Department mismatch for ${emp.full_name || emp.work_email}`,
              description: `Authoritative source (${authoritativeSys}) designates department as "${authDept}", but ${conflictSys} reports "${conflictDept}".`,
              entityType: 'EMPLOYEE',
              entityId: emp.id,
              authoritativeSource: authoritativeSys,
              authoritativeValue: authDept,
              conflictingSource: conflictSys,
              conflictingValue: conflictDept,
              field: 'department',
              sourceRecords: [
                { integration: 'bamboohr', table: 'normalized_employees', recordId: emp.source_record_id, id: emp.id },
                { integration: 'microsoft_entra', table: 'normalized_identity_accounts', recordId: acc.source_record_id, id: acc.id }
              ],
              remediationAction: `Update department attribute in ${conflictSys} to match authoritative value "${authDept}".`,
              status: 'OPEN',
              detectedAt: startedAt
            };
            items.push(item);
            mismatches.push(item);
          } else {
            successfulMatches.push({
              type: 'DEPARTMENT_MATCH',
              employeeId: emp.id,
              department: empDept
            });
          }
        } else if (!empDept || !accDept) {
          // Incomplete source data handling (Requirement 9)
          incompleteDataRecords.push({
            entityType: 'EMPLOYEE',
            entityId: emp.id,
            field: 'department',
            missingIn: !empDept ? 'bamboohr' : 'microsoft_entra',
            notes: 'One of the systems has an empty or unpopulated department field; not treated as a conflict.'
          });
        }

        // Job Title Comparison
        const empTitle = (emp.job_title || '').trim();
        const accTitle = (acc.job_title || '').trim();

        if (empTitle && accTitle) {
          if (empTitle.toLowerCase() !== accTitle.toLowerCase()) {
            const authoritativeSys = config.sources.job_title || 'bamboohr';
            const authTitle = authoritativeSys === 'bamboohr' ? empTitle : accTitle;
            const conflictTitle = authoritativeSys === 'bamboohr' ? accTitle : empTitle;
            const conflictSys = authoritativeSys === 'bamboohr' ? 'microsoft_entra' : 'bamboohr';

            const item = {
              id: `recon-title-${emp.id}-${acc.id}`,
              category: RECONCILIATION_CATEGORIES.EMPLOYEE_IDENTITY,
              type: RECONCILIATION_TYPES.JOB_TITLE_MISMATCH,
              severity: RECONCILIATION_SEVERITY.LOW,
              title: `Job Title discrepancy for ${emp.full_name || emp.work_email}`,
              description: `Authoritative source (${authoritativeSys}) specifies "${authTitle}", while ${conflictSys} lists "${conflictTitle}".`,
              entityType: 'EMPLOYEE',
              entityId: emp.id,
              authoritativeSource: authoritativeSys,
              authoritativeValue: authTitle,
              conflictingSource: conflictSys,
              conflictingValue: conflictTitle,
              field: 'job_title',
              sourceRecords: [
                { integration: 'bamboohr', table: 'normalized_employees', recordId: emp.source_record_id, id: emp.id },
                { integration: 'microsoft_entra', table: 'normalized_identity_accounts', recordId: acc.source_record_id, id: acc.id }
              ],
              remediationAction: `Align job title in ${conflictSys} with authoritative title "${authTitle}".`,
              status: 'OPEN',
              detectedAt: startedAt
            };
            items.push(item);
            mismatches.push(item);
          } else {
            successfulMatches.push({
              type: 'JOB_TITLE_MATCH',
              employeeId: emp.id,
              jobTitle: empTitle
            });
          }
        }
      }

      // -------------------------------------------------------------
      // COMPARISON 2: MISSING RECORDS & UNMATCHED ACCOUNTS (Requirement 4)
      // -------------------------------------------------------------

      // 1. Orphan Identity Accounts (Present in Entra ID, Missing in BambooHR)
      for (const acc of dataset.accounts) {
        if (!pairedAccIds.has(acc.id)) {
          const isEnabled = acc.is_account_enabled === true || (acc.account_status || 'ENABLED').toUpperCase() === 'ENABLED';
          const item = {
            id: `recon-orphan-${acc.id}`,
            category: RECONCILIATION_CATEGORIES.MISSING_RECORD,
            type: RECONCILIATION_TYPES.ORPHAN_ACCOUNT,
            severity: isEnabled ? RECONCILIATION_SEVERITY.HIGH : RECONCILIATION_SEVERITY.MEDIUM,
            title: `Orphan Entra ID account without corresponding HR employee (${acc.user_principal_name || acc.email})`,
            description: `Active directory account exists in Microsoft Entra ID but could not be correlated with any active employee record in BambooHR. This may indicate a contractor account, vendor access, or un-deprovisioned former staff.`,
            entityType: 'ACCOUNT',
            entityId: acc.id,
            authoritativeSource: 'bamboohr',
            authoritativeValue: null,
            conflictingSource: 'microsoft_entra',
            conflictingValue: {
              userPrincipalName: acc.user_principal_name,
              displayName: acc.display_name,
              status: acc.account_status,
              isEnabled
            },
            field: 'identity_account',
            sourceRecords: [
              { integration: 'microsoft_entra', table: 'normalized_identity_accounts', recordId: acc.source_record_id, id: acc.id }
            ],
            remediationAction: 'Investigate whether account belongs to external contractor, service account, or decommission if identity is orphaned.',
            status: 'OPEN',
            detectedAt: startedAt
          };
          items.push(item);
          missingRecords.push(item);
        }
      }

      // 2. Missing in Identity (Active BambooHR employee with no Entra ID account)
      for (const emp of dataset.employees) {
        if (!pairedEmpIds.has(emp.id)) {
          const empStatus = (emp.employment_status || 'ACTIVE').toUpperCase();
          if (empStatus === 'ACTIVE') {
            const item = {
              id: `recon-no-identity-${emp.id}`,
              category: RECONCILIATION_CATEGORIES.MISSING_RECORD,
              type: RECONCILIATION_TYPES.MISSING_IN_IDENTITY,
              severity: RECONCILIATION_SEVERITY.MEDIUM,
              title: `Active employee missing Microsoft Entra ID account (${emp.full_name || emp.work_email})`,
              description: `Employee is actively on payroll in BambooHR, but no provisioned Entra ID identity account was found. Onboarding may be incomplete.`,
              entityType: 'EMPLOYEE',
              entityId: emp.id,
              authoritativeSource: 'bamboohr',
              authoritativeValue: {
                fullName: emp.full_name,
                email: emp.work_email,
                department: emp.department_name,
                hireDate: emp.hire_date
              },
              conflictingSource: 'microsoft_entra',
              conflictingValue: null,
              field: 'identity_account',
              sourceRecords: [
                { integration: 'bamboohr', table: 'normalized_employees', recordId: emp.source_record_id, id: emp.id }
              ],
              remediationAction: 'Provision standard Microsoft Entra ID account and assign departmental access licenses.',
              status: 'OPEN',
              detectedAt: startedAt
            };
            items.push(item);
            missingRecords.push(item);
          }
        }
      }

      // -------------------------------------------------------------
      // COMPARISON 3: EMPLOYEE-DEVICE ASSIGNMENT RECONCILIATION (Requirement 2 & 4)
      // -------------------------------------------------------------

      // Build cross-MDM device correlations map by clean_serial_number
      const devicesBySerial = new Map();
      for (const dev of dataset.devices) {
        const cleanSerial = normalizeSerialNumber(dev.clean_serial_number || dev.serial_number);
        if (cleanSerial) {
          if (!devicesBySerial.has(cleanSerial)) devicesBySerial.set(cleanSerial, []);
          devicesBySerial.get(cleanSerial).push(dev);
        }
      }

      for (const dev of dataset.devices) {
        const assignedEmail = normalizeEmail(dev.assigned_user_email);
        const assignedEmp = assignedEmail ? empByEmail.get(assignedEmail) : null;

        // Check 1: Hardware assigned to Terminated Employee (Requirement 2)
        if (assignedEmp) {
          const empStatus = (assignedEmp.employment_status || 'ACTIVE').toUpperCase();
          if (empStatus === 'TERMINATED' || empStatus === 'INACTIVE') {
            const item = {
              id: `recon-dev-term-${dev.id}-${assignedEmp.id}`,
              category: RECONCILIATION_CATEGORIES.DEVICE_ASSIGNMENT,
              type: RECONCILIATION_TYPES.DEVICE_ASSIGNED_TO_TERMINATED_EMPLOYEE,
              severity: RECONCILIATION_SEVERITY.CRITICAL,
              title: `Managed device assigned to terminated employee (${dev.device_name} -> ${assignedEmp.full_name})`,
              description: `Device "${dev.device_name}" (${dev.platform}, Serial: ${dev.clean_serial_number || dev.serial_number || 'N/A'}) managed by ${dev.source_integration} is currently assigned to ${assignedEmp.full_name}, who was terminated on ${assignedEmp.termination_date || 'N/A'}. Asset recovery has not been executed.`,
              entityType: 'DEVICE',
              entityId: dev.id,
              authoritativeSource: 'bamboohr',
              authoritativeValue: {
                employeeStatus: empStatus,
                employeeName: assignedEmp.full_name,
                terminationDate: assignedEmp.termination_date
              },
              conflictingSource: dev.source_integration,
              conflictingValue: {
                deviceName: dev.device_name,
                serialNumber: dev.clean_serial_number || dev.serial_number,
                assignedUserEmail: dev.assigned_user_email,
                managementState: dev.management_state
              },
              field: 'device_custody',
              sourceRecords: [
                { integration: dev.source_integration, table: 'normalized_devices', recordId: dev.source_record_id, id: dev.id },
                { integration: 'bamboohr', table: 'normalized_employees', recordId: assignedEmp.source_record_id, id: assignedEmp.id }
              ],
              remediationAction: 'Issue remote lock command via MDM and dispatch an IT asset recovery kit to the former employee.',
              status: 'OPEN',
              detectedAt: startedAt
            };
            items.push(item);
            mismatches.push(item);
          } else {
            successfulMatches.push({
              type: 'DEVICE_ASSIGNMENT_CONFIRMED',
              deviceId: dev.id,
              deviceName: dev.device_name,
              employeeId: assignedEmp.id,
              employeeName: assignedEmp.full_name,
              platform: dev.platform
            });
          }
        } else if (!assignedEmail) {
          // Unassigned Managed Device (Requirement 4)
          // Intune, Kandji, Jamf, Jira Assets
          const item = {
            id: `recon-dev-unassigned-${dev.id}`,
            category: RECONCILIATION_CATEGORIES.DEVICE_ASSIGNMENT,
            type: RECONCILIATION_TYPES.UNASSIGNED_MANAGED_DEVICE,
            severity: RECONCILIATION_SEVERITY.LOW,
            title: `Unassigned managed device in ${dev.source_integration} (${dev.device_name})`,
            description: `Active managed hardware "${dev.device_name}" (Serial: ${dev.clean_serial_number || dev.serial_number || 'N/A'}, Platform: ${dev.platform}) has no primary assigned custodian.`,
            entityType: 'DEVICE',
            entityId: dev.id,
            authoritativeSource: dev.source_integration,
            authoritativeValue: null,
            conflictingSource: dev.source_integration,
            conflictingValue: {
              deviceName: dev.device_name,
              serialNumber: dev.clean_serial_number || dev.serial_number,
              managementState: dev.management_state,
              complianceState: dev.compliance_state
            },
            field: 'assigned_user',
            sourceRecords: [
              { integration: dev.source_integration, table: 'normalized_devices', recordId: dev.source_record_id, id: dev.id }
            ],
            remediationAction: 'Assign hardware asset to an active personnel member or mark as pooled inventory.',
            status: 'OPEN',
            detectedAt: startedAt
          };
          items.push(item);
          missingRecords.push(item);
        }
      }

      // Check Cross-MDM Custodian Inconsistencies (Requirement 2: Compare employee-device assignments across Intune, Kandji, Jamf Pro)
      for (const [serial, devsWithSameSerial] of devicesBySerial.entries()) {
        if (devsWithSameSerial.length > 1) {
          // Hardware correlated across multiple MDMs or Jira Assets
          const userEmails = new Set();
          const providers = [];
          for (const d of devsWithSameSerial) {
            const email = normalizeEmail(d.assigned_user_email);
            if (email) userEmails.add(email);
            providers.push(d.source_integration);
          }

          if (userEmails.size > 1) {
            // Discrepancy: same physical hardware assigned to two different people across MDMs
            const devNames = devsWithSameSerial.map(d => `${d.source_integration}: ${d.assigned_user_email}`).join(', ');
            const item = {
              id: `recon-cross-mdm-${serial}`,
              category: RECONCILIATION_CATEGORIES.DEVICE_ASSIGNMENT,
              type: RECONCILIATION_TYPES.CROSS_MDM_ASSIGNMENT_MISMATCH,
              severity: RECONCILIATION_SEVERITY.HIGH,
              title: `Conflicting user assignments across MDMs for Serial #${serial}`,
              description: `The physical device with serial number ${serial} is enrolled in multiple systems with conflicting assigned users: ${devNames}.`,
              entityType: 'DEVICE',
              entityId: devsWithSameSerial[0].id,
              authoritativeSource: devsWithSameSerial[0].source_integration,
              authoritativeValue: devsWithSameSerial[0].assigned_user_email,
              conflictingSource: devsWithSameSerial[1].source_integration,
              conflictingValue: devsWithSameSerial[1].assigned_user_email,
              field: 'assigned_user_email',
              sourceRecords: devsWithSameSerial.map(d => ({
                integration: d.source_integration,
                table: 'normalized_devices',
                recordId: d.source_record_id,
                id: d.id
              })),
              remediationAction: 'Check physical possession of hardware and re-assign the correct single custodian in both MDMs.',
              status: 'OPEN',
              detectedAt: startedAt
            };
            items.push(item);
            mismatches.push(item);
          } else if (userEmails.size === 1) {
            successfulMatches.push({
              type: 'CROSS_MDM_DEVICE_CORRELATED',
              serialNumber: serial,
              assignedUser: Array.from(userEmails)[0],
              providers
            });
          }
        }
      }

      // -------------------------------------------------------------
      // COMPILE STRUCTURED SUMMARY & METRICS
      // -------------------------------------------------------------
      const completedAt = new Date().toISOString();
      const durationMs = new Date(completedAt).getTime() - new Date(startedAt).getTime();

      let criticalCount = 0;
      let highCount = 0;
      let mediumCount = 0;
      let lowCount = 0;
      let infoCount = 0;

      for (const it of items) {
        if (it.severity === RECONCILIATION_SEVERITY.CRITICAL) criticalCount++;
        else if (it.severity === RECONCILIATION_SEVERITY.HIGH) highCount++;
        else if (it.severity === RECONCILIATION_SEVERITY.MEDIUM) mediumCount++;
        else if (it.severity === RECONCILIATION_SEVERITY.LOW) lowCount++;
        else if (it.severity === RECONCILIATION_SEVERITY.INFO) infoCount++;
      }

      const summary = {
        totalEvaluated: dataset.employees.length + dataset.accounts.length + dataset.devices.length,
        totalDiscrepancies: items.length,
        successfulMatchesCount: successfulMatches.length,
        mismatchesCount: mismatches.length,
        missingRecordsCount: missingRecords.length,
        incompleteDataCount: incompleteDataRecords.length,
        severityBreakdown: {
          critical: criticalCount,
          high: highCount,
          medium: mediumCount,
          low: lowCount,
          info: infoCount
        },
        recordsCount: {
          employees: dataset.employees.length,
          accounts: dataset.accounts.length,
          devices: dataset.devices.length
        },
        durationMs
      };

      const reconciliationRun = {
        id: runId,
        organization_id: organizationId,
        trigger_type: trigger,
        status: 'COMPLETED',
        systems_compared: systemsCompared,
        summary,
        results: items,
        examples: {
          successfulMatches: successfulMatches.slice(0, 5),
          mismatches: mismatches.slice(0, 5),
          missingRecords: missingRecords.slice(0, 5),
          incompleteData: incompleteDataRecords.slice(0, 5)
        },
        started_at: startedAt,
        completed_at: completedAt
      };

      // 3. Persist run to Memory Store
      db.memoryTables.reconciliation_runs.set(`${organizationId}:${runId}`, reconciliationRun);

      // 4. Persist run to Database
      try {
        await db.query(`
          INSERT INTO reconciliation_runs (
            id, organization_id, trigger_type, status, systems_compared, summary, results, started_at, completed_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        `, [
          runId,
          organizationId,
          trigger,
          'COMPLETED',
          JSON.stringify(systemsCompared),
          JSON.stringify(summary),
          JSON.stringify(items),
          startedAt,
          completedAt
        ]);

        // Also track into sync_jobs for unified operations log
        await db.query(`
          INSERT INTO sync_jobs (
            id, organization_id, integration_id, provider, status, records_fetched, records_stored, metadata, started_at, completed_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        `, [
          `sync-recon-${runId}`,
          organizationId,
          'reconciliation',
          'cross_system_engine',
          'SUCCESS',
          summary.totalEvaluated,
          items.length,
          JSON.stringify({ summary }),
          startedAt,
          completedAt
        ]);
      } catch (e) {
        console.warn('Could not persist reconciliation run to Neon DB:', e.message);
      }

      return {
        success: true,
        runId,
        organizationId,
        triggerType: trigger,
        status: 'COMPLETED',
        systemsCompared,
        startedAt,
        completedAt,
        summary,
        results: items,
        examples: reconciliationRun.examples
      };

    } finally {
      runningReconciliations.delete(organizationId);
    }
  },

  /**
   * 3. GET RECONCILIATION HISTORY FOR AN ORGANIZATION (Requirement 12)
   */
  async getReconciliationHistory(organizationId, options = {}) {
    await this.ensureSchema();
    const { limit = 20, offset = 0 } = options;

    const history = [];

    // Check memory store
    for (const [key, run] of db.memoryTables.reconciliation_runs.entries()) {
      if (run.organization_id === organizationId) {
        history.push({
          id: run.id,
          triggerType: run.trigger_type,
          status: run.status,
          systemsCompared: run.systems_compared,
          summary: run.summary,
          startedAt: run.started_at,
          completedAt: run.completed_at
        });
      }
    }

    // Check NeonDB
    try {
      const res = await db.query(`
        SELECT id, trigger_type, status, systems_compared, summary, started_at, completed_at
        FROM reconciliation_runs
        WHERE organization_id = $1
        ORDER BY started_at DESC
        LIMIT $2 OFFSET $3
      `, [organizationId, limit, offset]);

      if (res && res.rows && res.rows.length > 0) {
        return {
          success: true,
          total: res.rows.length,
          history: res.rows.map(r => ({
            id: r.id,
            triggerType: r.trigger_type,
            status: r.status,
            systemsCompared: typeof r.systems_compared === 'string' ? JSON.parse(r.systems_compared) : r.systems_compared,
            summary: typeof r.summary === 'string' ? JSON.parse(r.summary) : r.summary,
            startedAt: r.started_at,
            completedAt: r.completed_at
          }))
        };
      }
    } catch (e) {}

    // Sort descending by startedAt
    history.sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));

    return {
      success: true,
      total: history.length,
      history: history.slice(offset, offset + limit)
    };
  },

  /**
   * 4. GET SPECIFIC RECONCILIATION RUN DETAILS BY ID
   */
  async getReconciliationRunById(organizationId, runId) {
    await this.ensureSchema();

    // Check memory store
    const memKey = `${organizationId}:${runId}`;
    if (db.memoryTables.reconciliation_runs.has(memKey)) {
      return {
        success: true,
        run: db.memoryTables.reconciliation_runs.get(memKey)
      };
    }

    // Check NeonDB
    try {
      const res = await db.query(`
        SELECT id, trigger_type, status, systems_compared, summary, results, started_at, completed_at
        FROM reconciliation_runs
        WHERE organization_id = $1 AND id = $2
      `, [organizationId, runId]);

      if (res && res.rows && res.rows.length > 0) {
        const row = res.rows[0];
        return {
          success: true,
          run: {
            id: row.id,
            organizationId,
            triggerType: row.trigger_type,
            status: row.status,
            systemsCompared: typeof row.systems_compared === 'string' ? JSON.parse(row.systems_compared) : row.systems_compared,
            summary: typeof row.summary === 'string' ? JSON.parse(row.summary) : row.summary,
            results: typeof row.results === 'string' ? JSON.parse(row.results) : row.results,
            startedAt: row.started_at,
            completedAt: row.completed_at
          }
        };
      }
    } catch (e) {}

    return {
      success: false,
      error: `Reconciliation run ${runId} not found.`
    };
  },

  /**
   * 5. GET LATEST RECONCILIATION RUN SUMMARY
   */
  async getLatestReconciliation(organizationId) {
    await this.ensureSchema();

    // Check NeonDB first for most recent
    try {
      const res = await db.query(`
        SELECT id, trigger_type, status, systems_compared, summary, results, started_at, completed_at
        FROM reconciliation_runs
        WHERE organization_id = $1
        ORDER BY started_at DESC
        LIMIT 1
      `, [organizationId]);

      if (res && res.rows && res.rows.length > 0) {
        const row = res.rows[0];
        return {
          success: true,
          run: {
            id: row.id,
            organizationId,
            triggerType: row.trigger_type,
            status: row.status,
            systemsCompared: typeof row.systems_compared === 'string' ? JSON.parse(row.systems_compared) : row.systems_compared,
            summary: typeof row.summary === 'string' ? JSON.parse(row.summary) : row.summary,
            results: typeof row.results === 'string' ? JSON.parse(row.results) : row.results,
            startedAt: row.started_at,
            completedAt: row.completed_at
          }
        };
      }
    } catch (e) {}

    // Check memory store
    let latestRun = null;
    for (const run of db.memoryTables.reconciliation_runs.values()) {
      if (run.organization_id === organizationId) {
        if (!latestRun || new Date(run.started_at) > new Date(latestRun.started_at)) {
          latestRun = run;
        }
      }
    }

    if (latestRun) {
      return {
        success: true,
        run: latestRun
      };
    }

    return {
      success: false,
      message: 'No reconciliation run recorded yet.'
    };
  }
};

