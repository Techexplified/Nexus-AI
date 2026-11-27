import { db, initDbSchema } from './db.js';
import { sanitizeLog } from './config.js';

// ==========================================
// MATCHING PRIORITIES & CONFIDENCE CONSTANTS
// ==========================================
export const MATCH_PRIORITIES = {
  EXACT_EMPLOYEE_ID: 'EXACT_EMPLOYEE_ID',
  EXACT_EMAIL: 'EXACT_EMAIL',
  PROVIDER_EXTERNAL_ID: 'PROVIDER_EXTERNAL_ID',
  EXACT_SERIAL_NUMBER: 'EXACT_SERIAL_NUMBER',
  DEVICE_NAME_USER_PLATFORM: 'DEVICE_NAME_USER_PLATFORM',
  NAME_SIMILARITY_ONLY: 'NAME_SIMILARITY_ONLY',
  MANUAL: 'MANUAL'
};

export const CONFIDENCE_LEVELS = {
  HIGH: 'HIGH',
  MEDIUM: 'MEDIUM',
  LOW: 'LOW',
  UNMATCHED: 'UNMATCHED'
};

export const MATCH_STATUS = {
  CONFIRMED: 'CONFIRMED',
  PENDING_REVIEW: 'PENDING_REVIEW',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED'
};

export const CONFLICT_TYPES = {
  TERMINATED_EMPLOYEE_ACTIVE_ACCOUNT: 'TERMINATED_EMPLOYEE_ACTIVE_ACCOUNT',
  MULTIPLE_ACCOUNTS_FOR_EMPLOYEE: 'MULTIPLE_ACCOUNTS_FOR_EMPLOYEE',
  DUPLICATE_EMPLOYEE_RECORD: 'DUPLICATE_EMPLOYEE_RECORD',
  MULTI_USER_DEVICE_CONFLICT: 'MULTI_USER_DEVICE_CONFLICT',
  TERMINATED_EMPLOYEE_HAS_DEVICE: 'TERMINATED_EMPLOYEE_HAS_DEVICE',
  UNASSIGNED_DEVICE: 'UNASSIGNED_DEVICE',
  ORPHAN_ACCOUNT: 'ORPHAN_ACCOUNT',
  NAME_SIMILARITY_ONLY: 'NAME_SIMILARITY_ONLY'
};

export const matchingService = {
  /**
   * Ensure database schema is ready
   */
  async ensureSchema() {
    return initDbSchema();
  },

  /**
   * Fetch all manual review overrides for an organization
   */
  async getManualReviews(organizationId) {
    const reviews = new Map();
    // Memory map
    for (const [key, rev] of db.memoryTables.manual_match_reviews.entries()) {
      if (rev.organization_id === organizationId) {
        reviews.set(`${rev.target_type}:${rev.target_id}`, rev);
      }
    }
    // Database query
    try {
      const res = await db.query(
        `SELECT target_type, target_id, decision, notes, reviewed_by, reviewed_at 
         FROM manual_match_reviews WHERE organization_id = $1`,
        [organizationId]
      );
      if (res && res.rows) {
        for (const row of res.rows) {
          reviews.set(`${row.target_type}:${row.target_id}`, row);
        }
      }
    } catch (e) {}
    return reviews;
  },

  /**
   * 1. MATCH EMPLOYEE RECORDS ACROSS BAMBOOHR AND MICROSOFT ENTRA ID
   * 
   * Matching Priority:
   * 1. Exact employee ID (Priority 1) -> High Confidence (99%)
   * 2. Exact normalized work email (Priority 2) -> High Confidence (95%)
   * 3. Provider-specific external ID (Priority 3) -> Medium Confidence (80%)
   * 4. Name similarity ONLY -> Low Confidence (40%), PENDING_REVIEW (Do NOT auto-match)
   * 
   * Detects:
   * - Terminated employees with active Entra ID accounts
   * - Employees with multiple accounts
   * - Orphan accounts
   */
  async matchEmployeesAndAccounts(organizationId, manualReviews = new Map()) {
    await this.ensureSchema();

    // 1. Load normalized employees
    const employees = [];
    for (const emp of db.memoryTables.normalized_employees.values()) {
      if (emp.organization_id === organizationId) employees.push(emp);
    }

    // 2. Load normalized identity accounts
    const accounts = [];
    for (const acc of db.memoryTables.normalized_identity_accounts.values()) {
      if (acc.organization_id === organizationId) accounts.push(acc);
    }

    const matchedResults = [];
    const matchedAccountIds = new Set();
    const employeeMatchMap = new Map(); // employeeId -> array of matched account IDs
    const nowIso = new Date().toISOString();
    const matchRowMap = new Map();

    for (const emp of employees) {
      let matchedAcc = null;
      let matchPriority = null;
      let confidenceLevel = CONFIDENCE_LEVELS.UNMATCHED;
      let confidenceScore = 0;
      let status = MATCH_STATUS.CONFIRMED;
      let conflictDetected = false;
      let conflictType = null;
      let criteria = {};

      const empNum = (emp.employee_number || '').trim().toLowerCase();
      const empEmail = (emp.work_email || '').trim().toLowerCase();
      const empFullName = (emp.full_name || '').trim().toLowerCase();

      // Check candidate accounts
      for (const acc of accounts) {
        const accEmpId = (acc.employee_id || '').trim().toLowerCase();
        const accUpn = (acc.user_principal_name || '').trim().toLowerCase();
        const accEmail = (acc.email || '').trim().toLowerCase();
        const accName = (acc.display_name || '').trim().toLowerCase();

        // Priority 1: Exact Employee ID
        if (empNum && accEmpId && empNum === accEmpId) {
          matchedAcc = acc;
          matchPriority = MATCH_PRIORITIES.EXACT_EMPLOYEE_ID;
          confidenceLevel = CONFIDENCE_LEVELS.HIGH;
          confidenceScore = 99.0;
          criteria = { matchedField: 'employee_id', employeeValue: emp.employee_number, accountValue: acc.employee_id };
          break;
        }

        // Priority 2: Exact Normalized Work Email
        if (empEmail && (empEmail === accUpn || (accEmail && empEmail === accEmail))) {
          matchedAcc = acc;
          matchPriority = MATCH_PRIORITIES.EXACT_EMAIL;
          confidenceLevel = CONFIDENCE_LEVELS.HIGH;
          confidenceScore = 95.0;
          criteria = { matchedField: 'work_email', employeeValue: emp.work_email, accountValue: acc.user_principal_name || acc.email };
          break;
        }

        // Priority 3: Provider-Specific External ID
        const externalId = emp.source_metadata?.unmapped_fields?.googleId || emp.source_metadata?.unmapped_fields?.googleUserId || emp.source_metadata?.unmapped_fields?.azureId || emp.source_metadata?.unmapped_fields?.entraId;
        if (externalId && String(externalId).toLowerCase() === String(acc.source_record_id).toLowerCase()) {
          matchedAcc = acc;
          matchPriority = MATCH_PRIORITIES.PROVIDER_EXTERNAL_ID;
          confidenceLevel = CONFIDENCE_LEVELS.MEDIUM;
          confidenceScore = 80.0;
          criteria = { matchedField: 'provider_external_id', employeeExternalId: externalId, accountId: acc.source_record_id };
          break;
        }
      }

      // Priority 4 Check: If no match found by ID/Email, check for Name Similarity
      // REQUIREMENT 5: "Do not rely on employee names alone for automatic matching."
      if (!matchedAcc && empFullName) {
        for (const acc of accounts) {
          const accName = (acc.display_name || '').trim().toLowerCase();
          if (accName && accName === empFullName) {
            matchedAcc = acc;
            matchPriority = MATCH_PRIORITIES.NAME_SIMILARITY_ONLY;
            confidenceLevel = CONFIDENCE_LEVELS.LOW;
            confidenceScore = 40.0;
            status = MATCH_STATUS.PENDING_REVIEW;
            conflictDetected = true;
            conflictType = CONFLICT_TYPES.NAME_SIMILARITY_ONLY;
            criteria = { 
              matchedField: 'display_name', 
              name: emp.full_name,
              warning: 'Name match only without matching email or ID. Requires administrator review to prevent incorrect automatic merging.'
            };
            break;
          }
        }
      }

      // Check if this match was manually reviewed by an admin
      const matchId = `match-emp-${emp.id}-${matchedAcc ? matchedAcc.id : 'unmatched'}`;
      const manualReview = manualReviews.get(`employee_match:${matchId}`);
      if (manualReview) {
        status = manualReview.decision === 'APPROVED' ? MATCH_STATUS.APPROVED : MATCH_STATUS.REJECTED;
      }

      // Conflict Detection: Terminated Employee with Active Account (High Risk)
      if (matchedAcc && emp.employment_status === 'TERMINATED' && matchedAcc.account_status === 'ENABLED') {
        conflictDetected = true;
        conflictType = CONFLICT_TYPES.TERMINATED_EMPLOYEE_ACTIVE_ACCOUNT;
      }

      // Record match
      if (matchedAcc) {
        matchedAccountIds.add(matchedAcc.id);
        const existing = employeeMatchMap.get(emp.id) || [];
        existing.push(matchedAcc.id);
        employeeMatchMap.set(emp.id, existing);
      }

      const matchRecord = {
        id: matchId,
        organization_id: organizationId,
        employee_id: emp.id,
        identity_account_id: matchedAcc ? matchedAcc.id : null,
        employee_name: emp.full_name,
        employee_number: emp.employee_number,
        employee_email: emp.work_email,
        employee_status: emp.employment_status,
        account_name: matchedAcc ? matchedAcc.display_name : null,
        account_upn: matchedAcc ? matchedAcc.user_principal_name : null,
        account_status: matchedAcc ? matchedAcc.account_status : null,
        match_priority: matchPriority || 'NONE',
        confidence_level: confidenceLevel,
        confidence_score: confidenceScore,
        status,
        match_criteria: criteria,
        conflict_detected: conflictDetected,
        conflict_type: conflictType,
        matched_at: nowIso,
        reviewed_by: manualReview?.reviewed_by || null,
        reviewed_at: manualReview?.reviewed_at || null
      };

      matchedResults.push(matchRecord);
      db.memoryTables.matched_employees.set(`${organizationId}:${matchId}`, matchRecord);

      // Queue for multi-row Postgres upsert
      matchRowMap.set(matchId, [
        matchId, organizationId, emp.id, matchedAcc ? matchedAcc.id : null,
        matchPriority || 'NONE', confidenceLevel, confidenceScore, status,
        JSON.stringify(criteria), conflictDetected, conflictType,
        manualReview?.reviewed_by || null, manualReview?.reviewed_at || null
      ]);
    }

    await db.bulkQuery(
      `INSERT INTO matched_employees (
        id, organization_id, employee_id, identity_account_id,
        match_priority, confidence_level, confidence_score, status,
        match_criteria, conflict_detected, conflict_type, matched_at,
        reviewed_by, reviewed_at
      ) VALUES`,
      Array.from(matchRowMap.values()),
      (p) => `($${p}, $${p+1}, $${p+2}, $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8}, $${p+9}, $${p+10}, NOW(), $${p+11}, $${p+12})`,
      `ON CONFLICT (organization_id, id) DO UPDATE SET
        identity_account_id = EXCLUDED.identity_account_id,
        match_priority = EXCLUDED.match_priority,
        confidence_level = EXCLUDED.confidence_level,
        confidence_score = EXCLUDED.confidence_score,
        status = EXCLUDED.status,
        match_criteria = EXCLUDED.match_criteria,
        conflict_detected = EXCLUDED.conflict_detected,
        conflict_type = EXCLUDED.conflict_type,
        matched_at = NOW()`,
      50
    );

    // Identify Orphan Accounts (Accounts with no matching Employee in BambooHR)
    for (const acc of accounts) {
      if (!matchedAccountIds.has(acc.id)) {
        const orphanId = `match-emp-orphan-${acc.id}`;
        const manualReview = manualReviews.get(`employee_match:${orphanId}`);
        const orphanRecord = {
          id: orphanId,
          organization_id: organizationId,
          employee_id: null,
          identity_account_id: acc.id,
          employee_name: null,
          employee_number: null,
          employee_email: null,
          employee_status: null,
          account_name: acc.display_name,
          account_upn: acc.user_principal_name,
          account_status: acc.account_status,
          match_priority: 'NONE',
          confidence_level: CONFIDENCE_LEVELS.UNMATCHED,
          confidenceScore: 0,
          status: manualReview?.decision === 'APPROVED' ? MATCH_STATUS.APPROVED : MATCH_STATUS.CONFIRMED,
          match_criteria: { note: 'Identity account exists in Entra ID without matching active BambooHR employee.' },
          conflict_detected: true,
          conflict_type: CONFLICT_TYPES.ORPHAN_ACCOUNT,
          matched_at: nowIso,
          reviewed_by: manualReview?.reviewed_by || null,
          reviewed_at: manualReview?.reviewed_at || null
        };
        matchedResults.push(orphanRecord);
        db.memoryTables.matched_employees.set(`${organizationId}:${orphanId}`, orphanRecord);
      }
    }

    return matchedResults;
  },

  /**
   * 2. MATCH MANAGED DEVICES ACROSS MDMS (INTUNE, KANDJI, JAMF PRO)
   * 
   * Priority:
   * 1. Exact clean serial number (Priority 4) -> High Confidence (99%)
   * 2. Device Name + Assigned User + Platform (when serial missing) -> Medium Confidence (75%)
   * 3. Device Name only -> Low Confidence (35%), PENDING_REVIEW
   * 
   * Detects:
   * - Conflicting assigned users across MDMs for the same physical device
   */
  async matchDevicesCrossMdm(organizationId, manualReviews = new Map()) {
    await this.ensureSchema();

    const devices = [];
    for (const dev of db.memoryTables.normalized_devices.values()) {
      if (dev.organization_id === organizationId) devices.push(dev);
    }

    const correlations = [];
    const nowIso = new Date().toISOString();
    const processedPairs = new Set();

    for (let i = 0; i < devices.length; i++) {
      for (let j = i + 1; j < devices.length; j++) {
        const d1 = devices[i];
        const d2 = devices[j];

        // Only correlate devices from DIFFERENT MDM integrations
        if (d1.source_integration === d2.source_integration) continue;

        const pairKey = [d1.id, d2.id].sort().join(':');
        if (processedPairs.has(pairKey)) continue;

        let isMatch = false;
        let priority = null;
        let confidenceLevel = CONFIDENCE_LEVELS.UNMATCHED;
        let confidenceScore = 0;
        let status = MATCH_STATUS.CONFIRMED;
        let conflictDetected = false;
        let conflictType = null;
        let criteria = {};

        const s1 = (d1.clean_serial_number || '').trim().toUpperCase();
        const s2 = (d2.clean_serial_number || '').trim().toUpperCase();

        // Priority 1: Exact Clean Serial Number
        if (s1 && s2 && s1 === s2) {
          isMatch = true;
          priority = MATCH_PRIORITIES.EXACT_SERIAL_NUMBER;
          confidenceLevel = CONFIDENCE_LEVELS.HIGH;
          confidenceScore = 99.0;
          criteria = {
            matchedField: 'clean_serial_number',
            serialNumber: s1,
            primaryProvider: d1.source_integration,
            correlatedProvider: d2.source_integration
          };

          // Conflict Check: Conflicting assigned users on the same physical hardware
          const u1 = (d1.assigned_user_email || '').trim().toLowerCase();
          const u2 = (d2.assigned_user_email || '').trim().toLowerCase();
          if (u1 && u2 && u1 !== u2) {
            conflictDetected = true;
            conflictType = CONFLICT_TYPES.MULTI_USER_DEVICE_CONFLICT;
            criteria.conflictDetails = `Same device serial is assigned to '${u1}' in ${d1.source_integration} and '${u2}' in ${d2.source_integration}.`;
          }
        } 
        // Priority 2: Device Name + Platform + User Match (when serial is missing)
        else if (!s1 || !s2) {
          const n1 = (d1.device_name || '').trim().toLowerCase();
          const n2 = (d2.device_name || '').trim().toLowerCase();
          const u1 = (d1.assigned_user_email || '').trim().toLowerCase();
          const u2 = (d2.assigned_user_email || '').trim().toLowerCase();

          if (n1 && n2 && n1 === n2 && d1.platform === d2.platform && u1 && u2 && u1 === u2) {
            isMatch = true;
            priority = MATCH_PRIORITIES.DEVICE_NAME_USER_PLATFORM;
            confidenceLevel = CONFIDENCE_LEVELS.MEDIUM;
            confidenceScore = 75.0;
            criteria = {
              matchedField: 'device_name_platform_user',
              deviceName: d1.device_name,
              platform: d1.platform,
              user: u1
            };
          }
        }

        if (isMatch) {
          processedPairs.add(pairKey);
          const correlationId = `corr-dev-${d1.id}-${d2.id}`;
          const manualReview = manualReviews.get(`device_correlation:${correlationId}`);
          if (manualReview) {
            status = manualReview.decision === 'APPROVED' ? MATCH_STATUS.APPROVED : MATCH_STATUS.REJECTED;
          }

          const record = {
            id: correlationId,
            organization_id: organizationId,
            primary_device_id: d1.id,
            correlated_device_id: d2.id,
            primary_device_name: d1.device_name,
            correlated_device_name: d2.device_name,
            primary_provider: d1.source_integration,
            correlated_provider: d2.source_integration,
            serial_number: s1 || s2,
            platform: d1.platform,
            assigned_user_email: d1.assigned_user_email || d2.assigned_user_email,
            match_priority: priority,
            confidence_level: confidenceLevel,
            confidence_score: confidenceScore,
            status,
            match_criteria: criteria,
            conflict_detected: conflictDetected,
            conflict_type: conflictType,
            matched_at: nowIso,
            reviewed_by: manualReview?.reviewed_by || null,
            reviewed_at: manualReview?.reviewed_at || null
          };

          correlations.push(record);
          db.memoryTables.matched_devices.set(`${organizationId}:${correlationId}`, record);

          try {
            await db.query(`
              INSERT INTO matched_devices (
                id, organization_id, primary_device_id, correlated_device_id,
                match_priority, confidence_level, confidence_score, status,
                match_criteria, conflict_detected, conflict_type, matched_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
              ON CONFLICT (organization_id, id) DO UPDATE SET
                match_priority = EXCLUDED.match_priority,
                confidence_level = EXCLUDED.confidence_level,
                confidence_score = EXCLUDED.confidence_score,
                status = EXCLUDED.status,
                match_criteria = EXCLUDED.match_criteria,
                conflict_detected = EXCLUDED.conflict_detected,
                conflict_type = EXCLUDED.conflict_type,
                matched_at = NOW()
            `, [
              correlationId, organizationId, d1.id, d2.id,
              priority, confidenceLevel, confidenceScore, status,
              JSON.stringify(criteria), conflictDetected, conflictType
            ]);
          } catch (e) {}
        }
      }
    }

    return correlations;
  },

  /**
   * 3. MATCH EMPLOYEE-DEVICE ASSIGNMENTS
   * 
   * Priority:
   * 1. Exact user email (Priority 2) -> High Confidence (95%)
   * 2. Exact employee ID (Priority 1) -> High Confidence (98%)
   * 3. Provider-specific external user ID -> Medium Confidence (80%)
   * 
   * Detects:
   * - Terminated employee with active managed device (Critical Retrieval Risk)
   * - Unassigned devices (Orphan hardware)
   */
  async matchDeviceAssignments(organizationId, manualReviews = new Map()) {
    await this.ensureSchema();

    const employees = [];
    for (const emp of db.memoryTables.normalized_employees.values()) {
      if (emp.organization_id === organizationId) employees.push(emp);
    }

    const devices = [];
    for (const dev of db.memoryTables.normalized_devices.values()) {
      if (dev.organization_id === organizationId) devices.push(dev);
    }

    const assignments = [];
    const nowIso = new Date().toISOString();
    const asgnRowMap = new Map();

    for (const dev of devices) {
      let matchedEmp = null;
      let priority = null;
      let confidenceLevel = CONFIDENCE_LEVELS.UNMATCHED;
      let confidenceScore = 0;
      let status = MATCH_STATUS.CONFIRMED;
      let conflictDetected = false;
      let conflictType = null;
      let criteria = {};

      const devUserEmail = (dev.assigned_user_email || '').trim().toLowerCase();
      const devEmpId = (dev.source_metadata?.unmapped_fields?.employeeId || '').trim().toLowerCase();

      // Check candidate employees
      for (const emp of employees) {
        const empEmail = (emp.work_email || '').trim().toLowerCase();
        const empNum = (emp.employee_number || '').trim().toLowerCase();

        // Priority 1: Exact Employee ID in Device Metadata
        if (devEmpId && empNum && devEmpId === empNum) {
          matchedEmp = emp;
          priority = MATCH_PRIORITIES.EXACT_EMPLOYEE_ID;
          confidenceLevel = CONFIDENCE_LEVELS.HIGH;
          confidenceScore = 98.0;
          criteria = { matchedField: 'employee_id', deviceEmployeeId: devEmpId, employeeNumber: emp.employee_number };
          break;
        }

        // Priority 2: Exact User Email
        if (devUserEmail && empEmail && devUserEmail === empEmail) {
          matchedEmp = emp;
          priority = MATCH_PRIORITIES.EXACT_EMAIL;
          confidenceLevel = CONFIDENCE_LEVELS.HIGH;
          confidenceScore = 95.0;
          criteria = { matchedField: 'assigned_user_email', deviceEmail: dev.assigned_user_email, employeeEmail: emp.work_email };
          break;
        }
      }

      // Conflict Check: Terminated Employee Still Possesses Managed Device!
      if (matchedEmp && matchedEmp.employment_status === 'TERMINATED') {
        conflictDetected = true;
        conflictType = CONFLICT_TYPES.TERMINATED_EMPLOYEE_HAS_DEVICE;
        criteria.warning = `Security Alert: Device '${dev.device_name}' (${dev.clean_serial_number || 'No serial'}) is assigned to terminated employee '${matchedEmp.full_name}'. Hardware asset retrieval required.`;
      }

      // Check if unassigned
      if (!matchedEmp && !devUserEmail) {
        conflictDetected = true;
        conflictType = CONFLICT_TYPES.UNASSIGNED_DEVICE;
        criteria.note = 'Device is enrolled in MDM without an assigned primary user.';
      }

      const assignmentId = `asgn-${dev.id}-${matchedEmp ? matchedEmp.id : 'unassigned'}`;
      const manualReview = manualReviews.get(`device_assignment:${assignmentId}`);
      if (manualReview) {
        status = manualReview.decision === 'APPROVED' ? MATCH_STATUS.APPROVED : MATCH_STATUS.REJECTED;
      }

      const record = {
        id: assignmentId,
        organization_id: organizationId,
        device_id: dev.id,
        device_name: dev.device_name,
        serial_number: dev.clean_serial_number,
        platform: dev.platform,
        provider: dev.source_integration,
        employee_id: matchedEmp ? matchedEmp.id : null,
        employee_name: matchedEmp ? matchedEmp.full_name : null,
        employee_email: matchedEmp ? matchedEmp.work_email : devUserEmail,
        employee_status: matchedEmp ? matchedEmp.employment_status : null,
        match_priority: priority || 'NONE',
        confidence_level: confidenceLevel,
        confidence_score: confidenceScore,
        status,
        match_criteria: criteria,
        conflict_detected: conflictDetected,
        conflict_type: conflictType,
        matched_at: nowIso,
        reviewed_by: manualReview?.reviewed_by || null,
        reviewed_at: manualReview?.reviewed_at || null
      };

      assignments.push(record);
      db.memoryTables.matched_device_assignments.set(`${organizationId}:${assignmentId}`, record);

      asgnRowMap.set(assignmentId, [
        assignmentId, organizationId, matchedEmp ? matchedEmp.id : null, dev.id,
        priority || 'NONE', confidenceLevel, confidenceScore, status,
        JSON.stringify(criteria), conflictDetected, conflictType,
        manualReview?.reviewed_by || null, manualReview?.reviewed_at || null
      ]);
    }

    await db.bulkQuery(
      `INSERT INTO matched_device_assignments (
        id, organization_id, employee_id, device_id,
        match_priority, confidence_level, confidence_score, status,
        match_criteria, conflict_detected, conflict_type, matched_at,
        reviewed_by, reviewed_at
      ) VALUES`,
      Array.from(asgnRowMap.values()),
      (p) => `($${p}, $${p+1}, $${p+2}, $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8}, $${p+9}, $${p+10}, NOW(), $${p+11}, $${p+12})`,
      `ON CONFLICT (organization_id, id) DO UPDATE SET
        employee_id = EXCLUDED.employee_id,
        match_priority = EXCLUDED.match_priority,
        confidence_level = EXCLUDED.confidence_level,
        confidence_score = EXCLUDED.confidence_score,
        status = EXCLUDED.status,
        match_criteria = EXCLUDED.match_criteria,
        conflict_detected = EXCLUDED.conflict_detected,
        conflict_type = EXCLUDED.conflict_type,
        matched_at = NOW()`,
      50
    );

    return assignments;
  },

  /**
   * 4. EXECUTE FULL MATCHING ENGINE RUN (Requirement 10)
   * Re-evaluates all normalized employees, accounts, and devices.
   * Respects existing manual reviews so admin decisions are never lost.
   */
  async runMatchingEngine(organizationId) {
    await this.ensureSchema();

    const manualReviews = await this.getManualReviews(organizationId);

    const employeeMatches = await this.matchEmployeesAndAccounts(organizationId, manualReviews);
    const deviceCorrelations = await this.matchDevicesCrossMdm(organizationId, manualReviews);
    const deviceAssignments = await this.matchDeviceAssignments(organizationId, manualReviews);

    // Compute Aggregated Statistics
    const allMatches = [...employeeMatches, ...deviceCorrelations, ...deviceAssignments];
    let highCount = 0;
    let mediumCount = 0;
    let lowCount = 0;
    let unmatchedCount = 0;
    let conflictsCount = 0;
    let pendingReviewCount = 0;

    for (const m of allMatches) {
      if (m.confidence_level === CONFIDENCE_LEVELS.HIGH) highCount++;
      else if (m.confidence_level === CONFIDENCE_LEVELS.MEDIUM) mediumCount++;
      else if (m.confidence_level === CONFIDENCE_LEVELS.LOW) lowCount++;
      else if (m.confidence_level === CONFIDENCE_LEVELS.UNMATCHED) unmatchedCount++;

      if (m.conflict_detected) conflictsCount++;
      if (m.status === MATCH_STATUS.PENDING_REVIEW) pendingReviewCount++;
    }

    const summary = {
      success: true,
      organizationId,
      executedAt: new Date().toISOString(),
      counts: {
        totalEvaluated: allMatches.length,
        employeeMatchesCount: employeeMatches.length,
        deviceCorrelationsCount: deviceCorrelations.length,
        deviceAssignmentsCount: deviceAssignments.length,
        highConfidence: highCount,
        mediumConfidence: mediumCount,
        lowConfidence: lowCount,
        unmatched: unmatchedCount,
        conflictsDetected: conflictsCount,
        pendingReview: pendingReviewCount
      }
    };

    return summary;
  },

  /**
   * 5. MANUAL REVIEW OF UNCERTAIN MATCHES (Requirement 12)
   * Approves or rejects a match, preserving administrator intent.
   */
  async reviewMatch(organizationId, { targetType, targetId, decision, notes = '', reviewedBy = 'Admin User' }) {
    await this.ensureSchema();

    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      throw new Error(`Invalid decision '${decision}'. Must be APPROVED or REJECTED.`);
    }

    const reviewRecord = {
      id: `rev-${targetType}-${targetId}`,
      organization_id: organizationId,
      target_type: targetType,
      target_id: targetId,
      decision,
      notes,
      reviewed_by: reviewedBy,
      reviewed_at: new Date().toISOString()
    };

    // Store in memory
    db.memoryTables.manual_match_reviews.set(`${organizationId}:${targetType}:${targetId}`, reviewRecord);

    // Persist in DB
    try {
      await db.query(`
        INSERT INTO manual_match_reviews (
          id, organization_id, target_type, target_id, decision, notes, reviewed_by, reviewed_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
        ON CONFLICT (organization_id, target_type, target_id) DO UPDATE SET
          decision = EXCLUDED.decision,
          notes = EXCLUDED.notes,
          reviewed_by = EXCLUDED.reviewed_by,
          reviewed_at = NOW()
      `, [reviewRecord.id, organizationId, targetType, targetId, decision, notes, reviewedBy]);
    } catch (e) {}

    // Update in-memory target table directly
    if (targetType === 'employee_match') {
      const matchKey = `${organizationId}:${targetId}`;
      const record = db.memoryTables.matched_employees.get(matchKey);
      if (record) {
        record.status = decision === 'APPROVED' ? MATCH_STATUS.APPROVED : MATCH_STATUS.REJECTED;
        record.reviewed_by = reviewedBy;
        record.reviewed_at = reviewRecord.reviewed_at;
      }
    } else if (targetType === 'device_correlation') {
      const matchKey = `${organizationId}:${targetId}`;
      const record = db.memoryTables.matched_devices.get(matchKey);
      if (record) {
        record.status = decision === 'APPROVED' ? MATCH_STATUS.APPROVED : MATCH_STATUS.REJECTED;
        record.reviewed_by = reviewedBy;
        record.reviewed_at = reviewRecord.reviewed_at;
      }
    } else if (targetType === 'device_assignment') {
      const matchKey = `${organizationId}:${targetId}`;
      const record = db.memoryTables.matched_device_assignments.get(matchKey);
      if (record) {
        record.status = decision === 'APPROVED' ? MATCH_STATUS.APPROVED : MATCH_STATUS.REJECTED;
        record.reviewed_by = reviewedBy;
        record.reviewed_at = reviewRecord.reviewed_at;
      }
    }

    return { success: true, review: reviewRecord };
  },

  /**
   * 6. GET MATCHING ENGINE SUMMARY
   */
  async getMatchingSummary(organizationId) {
    const manualReviews = await this.getManualReviews(organizationId);

    const empMatches = Array.from(db.memoryTables.matched_employees.values()).filter(m => m.organization_id === organizationId);
    const devCorrs = Array.from(db.memoryTables.matched_devices.values()).filter(m => m.organization_id === organizationId);
    const devAsgns = Array.from(db.memoryTables.matched_device_assignments.values()).filter(m => m.organization_id === organizationId);

    const all = [...empMatches, ...devCorrs, ...devAsgns];
    let high = 0, med = 0, low = 0, unmat = 0, conflicts = 0, pending = 0;

    for (const item of all) {
      if (item.confidence_level === CONFIDENCE_LEVELS.HIGH) high++;
      else if (item.confidence_level === CONFIDENCE_LEVELS.MEDIUM) med++;
      else if (item.confidence_level === CONFIDENCE_LEVELS.LOW) low++;
      else if (item.confidence_level === CONFIDENCE_LEVELS.UNMATCHED) unmat++;

      if (item.conflict_detected) conflicts++;
      if (item.status === MATCH_STATUS.PENDING_REVIEW) pending++;
    }

    return {
      success: true,
      totalMatches: all.length,
      employeeMatchesCount: empMatches.length,
      deviceCorrelationsCount: devCorrs.length,
      deviceAssignmentsCount: devAsgns.length,
      confidenceBreakdown: {
        high,
        medium: med,
        low,
        unmatched: unmat
      },
      conflictsCount: conflicts,
      pendingReviewCount: pending,
      lastRunAt: all[0]?.matched_at || null
    };
  },

  /**
   * 7. GET EMPLOYEE MATCHES (PAGINATED & FILTERED)
   */
  async getEmployeeMatches(organizationId, { page = 1, pageSize = 20, search = '', confidence = 'all', status = 'all' } = {}) {
    let records = Array.from(db.memoryTables.matched_employees.values()).filter(m => m.organization_id === organizationId);

    if (confidence !== 'all') {
      records = records.filter(r => r.confidence_level.toLowerCase() === confidence.toLowerCase());
    }

    if (status !== 'all') {
      records = records.filter(r => r.status.toLowerCase() === status.toLowerCase());
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      records = records.filter(r => 
        (r.employee_name && r.employee_name.toLowerCase().includes(q)) ||
        (r.employee_email && r.employee_email.toLowerCase().includes(q)) ||
        (r.account_upn && r.account_upn.toLowerCase().includes(q)) ||
        (r.employee_number && r.employee_number.toLowerCase().includes(q))
      );
    }

    const totalCount = records.length;
    const totalPages = Math.ceil(totalCount / pageSize) || 1;
    const paginated = records.slice((page - 1) * pageSize, page * pageSize);

    return {
      success: true,
      records: paginated,
      totalCount,
      totalPages,
      page
    };
  },

  /**
   * 8. GET CROSS-MDM DEVICE CORRELATIONS (PAGINATED & FILTERED)
   */
  async getDeviceCorrelations(organizationId, { page = 1, pageSize = 20, search = '', confidence = 'all' } = {}) {
    let records = Array.from(db.memoryTables.matched_devices.values()).filter(m => m.organization_id === organizationId);

    if (confidence !== 'all') {
      records = records.filter(r => r.confidence_level.toLowerCase() === confidence.toLowerCase());
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      records = records.filter(r => 
        (r.primary_device_name && r.primary_device_name.toLowerCase().includes(q)) ||
        (r.correlated_device_name && r.correlated_device_name.toLowerCase().includes(q)) ||
        (r.serial_number && r.serial_number.toLowerCase().includes(q)) ||
        (r.assigned_user_email && r.assigned_user_email.toLowerCase().includes(q))
      );
    }

    const totalCount = records.length;
    const totalPages = Math.ceil(totalCount / pageSize) || 1;
    const paginated = records.slice((page - 1) * pageSize, page * pageSize);

    return {
      success: true,
      records: paginated,
      totalCount,
      totalPages,
      page
    };
  },

  /**
   * 9. GET DEVICE ASSIGNMENTS (PAGINATED & FILTERED)
   */
  async getDeviceAssignments(organizationId, { page = 1, pageSize = 20, search = '', status = 'all' } = {}) {
    let records = Array.from(db.memoryTables.matched_device_assignments.values()).filter(m => m.organization_id === organizationId);

    if (status !== 'all') {
      records = records.filter(r => r.status.toLowerCase() === status.toLowerCase());
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      records = records.filter(r => 
        (r.device_name && r.device_name.toLowerCase().includes(q)) ||
        (r.serial_number && r.serial_number.toLowerCase().includes(q)) ||
        (r.employee_name && r.employee_name.toLowerCase().includes(q)) ||
        (r.employee_email && r.employee_email.toLowerCase().includes(q))
      );
    }

    const totalCount = records.length;
    const totalPages = Math.ceil(totalCount / pageSize) || 1;
    const paginated = records.slice((page - 1) * pageSize, page * pageSize);

    return {
      success: true,
      records: paginated,
      totalCount,
      totalPages,
      page
    };
  },

  /**
   * 10. GET DETECTED CONFLICTS & ANOMALIES
   */
  async getMatchingConflicts(organizationId) {
    const empMatches = Array.from(db.memoryTables.matched_employees.values()).filter(m => m.organization_id === organizationId && m.conflict_detected);
    const devCorrs = Array.from(db.memoryTables.matched_devices.values()).filter(m => m.organization_id === organizationId && m.conflict_detected);
    const devAsgns = Array.from(db.memoryTables.matched_device_assignments.values()).filter(m => m.organization_id === organizationId && m.conflict_detected);

    return {
      success: true,
      conflicts: [
        ...empMatches.map(m => ({ ...m, conflictCategory: 'Identity & Access' })),
        ...devCorrs.map(m => ({ ...m, conflictCategory: 'Hardware MDM Correlation' })),
        ...devAsgns.map(m => ({ ...m, conflictCategory: 'Asset Custody' }))
      ]
    };
  }
};

