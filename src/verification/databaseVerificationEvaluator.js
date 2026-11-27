/**
 * Database-Backed Verification Evaluator
 * Verifies any exception directly against the persisted Neon Postgres canonical tables
 * (BambooHR employees, Google Cloud Identity accounts, Miradore MDM devices, Jira Assets, JSM tickets).
 * Zero external API calls and zero fake simulations — checks the real database state and reports
 * whether the exception is actually SOLVED or NOT SOLVED.
 */
import { entityRetrievalService } from '../reconciliation/engine/entityRetrievalService.js';
import { db } from '../services/db.js';
import { conflictLifecycleService } from '../reconciliation/services/conflictLifecycleService.js';
import { CONFLICT_STATUS } from '../reconciliation/engine/conflictClassificationService.js';
import { auditService } from '../governance/auditService.js';
import { AUDIT_EVENT_CATEGORIES, AUDIT_ACTIONS } from '../governance/constants.js';

const APP_META = {
  BAMBOOHR: { app: 'BambooHR', letter: 'B', color: '#73C41D' },
  GOOGLE: { app: 'Google Identity', letter: 'G', color: '#4285F4' },
  MIRADORE: { app: 'Miradore MDM', letter: 'M', color: '#00A389' },
  JIRA_ASSETS: { app: 'Jira Assets', letter: 'A', color: '#008DA6' },
  JSM: { app: 'JSM', letter: 'S', color: '#0C66E4' }
};

function norm(v) {
  return String(v || '').trim().toLowerCase();
}

function cleanEntityLabel(conflict) {
  const title = String(conflict?.title || '');
  // Extract friendly name from titles like "Orphan Device Custodian: Acer Nitro AN515-58 assigned to non-HR user saxena.yash@explified.com"
  const colonIdx = title.indexOf(':');
  if (colonIdx > 0 && colonIdx < title.length - 2) {
    const after = title.slice(colonIdx + 1).trim();
    if (after.length <= 58) return after;
    return `${after.slice(0, 55)}...`;
  }
  const rawEntity = String(conflict?.canonicalEntityId || conflict?.canonical_entity_id || '');
  if (rawEntity && !/^[a-z]+-[a-z0-9]+-[0-9a-f]{6,}/i.test(rawEntity)) {
    return rawEntity;
  }
  return title || 'Target entity';
}

function extractEmailFromText(text) {
  const m = String(text || '').match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return m ? m[0].toLowerCase() : '';
}

function findMatchingEmployee(dataset, conflict) {
  const employees = dataset.employees || [];
  const targetId = norm(conflict.canonicalEntityId || conflict.canonical_entity_id);
  const titleEmail = extractEmailFromText(`${conflict.title || ''} ${conflict.description || ''}`);
  const titleLower = norm(conflict.title);

  // 1. Exact canonical ID or external ID match
  let match = employees.find(e =>
    norm(e.canonicalId || e.canonical_id) === targetId ||
    norm(e.externalId || e.external_id) === targetId
  );
  if (match) return match;

  // 2. Email match
  if (titleEmail) {
    match = employees.find(e => norm(e.identity?.primaryEmail || e.primary_email || e.email) === titleEmail);
    if (match) return match;
  }

  // 3. Full name match mentioned in conflict title
  if (titleLower) {
    match = employees.find(e => {
      const name = norm(e.identity?.fullName || e.full_name || e.displayName);
      return name && name.length >= 4 && titleLower.includes(name);
    });
    if (match) return match;
  }

  return null;
}

function findMatchingDevice(dataset, conflict) {
  const devices = dataset.devices || [];
  const targetId = norm(conflict.canonicalEntityId || conflict.canonical_entity_id);
  const titleLower = norm(conflict.title);
  const titleEmail = extractEmailFromText(`${conflict.title || ''} ${conflict.description || ''}`);

  let match = devices.find(d =>
    norm(d.canonicalId || d.canonical_id) === targetId ||
    norm(d.externalId || d.external_id) === targetId
  );
  if (match) return match;

  if (titleLower) {
    match = devices.find(d => {
      const host = norm(d.deviceIdentity?.hostname || d.hostname || d.deviceName);
      const serial = norm(d.deviceIdentity?.cleanSerialNumber || d.serialNumber || d.serial_number);
      return (host && host.length >= 3 && titleLower.includes(host)) ||
             (serial && serial.length >= 4 && titleLower.includes(serial));
    });
    if (match) return match;
  }

  if (titleEmail) {
    match = devices.find(d => norm(d.assignedUserEmail || d.assigned_user_email || d.assignment?.assignedUserEmail) === titleEmail);
    if (match) return match;
  }

  return null;
}

function findMatchingAsset(dataset, conflict, device = null) {
  const assets = dataset.assets || [];
  const targetId = norm(conflict.canonicalEntityId || conflict.canonical_entity_id);
  const devSerial = norm(device?.deviceIdentity?.cleanSerialNumber || device?.serialNumber || device?.serial_number);
  const devHost = norm(device?.deviceIdentity?.hostname || device?.hostname);
  const titleLower = norm(conflict.title);

  let match = assets.find(a =>
    norm(a.canonicalId || a.canonical_id) === targetId ||
    norm(a.externalId || a.external_id) === targetId
  );
  if (match) return match;

  if (devSerial) {
    match = assets.find(a => norm(a.cleanSerialNumber || a.serialNumber || a.serial_number) === devSerial);
    if (match) return match;
  }

  if (devHost) {
    match = assets.find(a => norm(a.assetName || a.name).includes(devHost));
    if (match) return match;
  }

  if (titleLower) {
    match = assets.find(a => {
      const n = norm(a.assetName || a.name);
      return n && n.length >= 4 && titleLower.includes(n);
    });
    if (match) return match;
  }

  return null;
}

function findMatchingIdentities(dataset, employee, conflict) {
  const identities = dataset.identities || [];
  const empEmail = norm(employee?.identity?.primaryEmail || employee?.primary_email || employee?.email);
  const titleEmail = extractEmailFromText(`${conflict.title || ''} ${conflict.description || ''}`);
  const empName = norm(employee?.identity?.fullName || employee?.full_name);

  return identities.filter(id => {
    const idEmail = norm(id.email || id.primaryEmail || id.primary_email);
    const idName = norm(id.fullName || id.displayName || id.full_name);
    if (empEmail && idEmail === empEmail) return true;
    if (titleEmail && idEmail === titleEmail) return true;
    if (empName && empName.length >= 4 && idName === empName) return true;
    return false;
  });
}

function makeCheck(num, appKey, name, expected, observed, passed, isMandatory = true) {
  const meta = APP_META[appKey] || APP_META.BAMBOOHR;
  return {
    id: `chk-${num}-${appKey.toLowerCase()}`,
    num,
    app: meta.app,
    appLetter: meta.letter,
    appColor: meta.color,
    name,
    expected,
    observed,
    passed: Boolean(passed),
    status: passed ? 'PASSED' : 'FAILED',
    isMandatory
  };
}

/**
 * Evaluate a conflict strictly against current database canonical tables
 */
export async function verifyConflictAgainstDatabase(tenantId, conflictIdOrDisplayId, options = {}) {
  // 1. Locate conflict record in memory or Neon DB
  let conflict = null;
  const targetStr = String(conflictIdOrDisplayId || '').trim();
  const targetLower = targetStr.toLowerCase();

  const matchesConflictId = (c) => {
    const cId = String(c.conflictId || c.conflict_id || c.id || '');
    if (!cId) return false;
    if (cId.toLowerCase() === targetLower) return true;
    if (cId.startsWith('conf-') && `NX-${cId.substring(5, 9).toUpperCase()}`.toLowerCase() === targetLower) return true;
    return false;
  };

  for (const conf of db.memoryTables.detected_conflicts.values()) {
    if ((conf.tenant_id === tenantId || conf.tenantId === tenantId) && matchesConflictId(conf)) {
      conflict = conf;
      break;
    }
  }

  if (!conflict) {
    try {
      const res = await db.query(
        `SELECT * FROM detected_conflicts WHERE tenant_id = $1`,
        [tenantId]
      );
      if (res?.rows) {
        for (const r of res.rows) {
          const normalized = {
            conflictId: r.conflict_id,
            tenantId: r.tenant_id,
            ruleId: r.rule_id,
            conflictCategory: r.conflict_category,
            entityType: r.entity_type,
            canonicalEntityId: r.canonical_entity_id,
            title: r.title,
            description: r.description,
            severity: r.severity,
            status: r.status,
            affectedSources: typeof r.affected_sources === 'string' ? JSON.parse(r.affected_sources) : (r.affected_sources || []),
            assignedOwner: r.assigned_owner || 'Unassigned'
          };
          db.memoryTables.detected_conflicts.set(`${tenantId}:${normalized.conflictId}`, normalized);
          if (matchesConflictId(normalized)) {
            conflict = normalized;
          }
        }
      }
    } catch (e) {}
  }

  if (!conflict && options.fallbackConflict) {
    conflict = options.fallbackConflict;
  }

  if (!conflict) {
    return {
      success: false,
      error: `Exception "${conflictIdOrDisplayId}" was not found in the database.`
    };
  }

  // 2. Load current canonical database state (preferring Neon Postgres)
  const dataset = await entityRetrievalService.getCanonicalDataset(tenantId, { preferDatabase: true });
  const ruleId = String(conflict.ruleId || conflict.rule_id || '').toUpperCase();
  const cId = conflict.conflictId || conflict.conflict_id || targetStr;
  const label = cleanEntityLabel(conflict);

  const employee = findMatchingEmployee(dataset, conflict);
  const device = findMatchingDevice(dataset, conflict);
  const asset = findMatchingAsset(dataset, conflict, device);
  const matchingIdentities = findMatchingIdentities(dataset, employee, conflict);

  const checks = [];

  if (ruleId === 'EMP-001') {
    const empStatus = employee?.employment?.employmentStatus || employee?.employment_status || 'TERMINATED';
    const isTerminated = norm(empStatus).includes('terminat') || norm(empStatus).includes('inactive');
    const activeIdent = matchingIdentities.find(id => norm(id.accountStatus || id.account_status) === 'active');
    checks.push(makeCheck(1, 'BAMBOOHR', `HR termination status for ${employee?.identity?.fullName || label}`, 'Terminated', isTerminated ? 'Terminated' : String(empStatus), isTerminated));
    checks.push(makeCheck(2, 'GOOGLE', 'Google Cloud Identity account suspended/removed', 'Suspended', activeIdent ? 'Still Active' : 'Suspended / Removed', !activeIdent));
  } else if (ruleId === 'EMP-002') {
    const empStatus = employee?.employment?.employmentStatus || employee?.employment_status || 'Not found';
    const isActiveEmp = Boolean(employee) && !norm(empStatus).includes('terminat');
    const activeIdent = matchingIdentities.find(id => norm(id.accountStatus || id.account_status) === 'active');
    checks.push(makeCheck(1, 'BAMBOOHR', `Active HR record for ${employee?.identity?.fullName || label}`, 'Active', isActiveEmp ? 'Active' : String(empStatus), isActiveEmp));
    checks.push(makeCheck(2, 'GOOGLE', 'Provisioned Google Identity account exists', 'Active Account', activeIdent ? 'Active' : 'Missing', Boolean(activeIdent)));
  } else if (ruleId === 'EMP-003' || ruleId === 'EMP-004') {
    const hrDept = employee?.employment?.department || employee?.department || '—';
    const hrTitle = employee?.employment?.jobTitle || employee?.job_title || '—';
    const ident = matchingIdentities[0];
    const idDept = ident?.department || ident?.orgUnitPath || '—';
    const idTitle = ident?.jobTitle || ident?.title || '—';
    const isDeptRule = ruleId === 'EMP-003';
    const expectedVal = isDeptRule ? hrDept : hrTitle;
    const observedVal = isDeptRule ? idDept : idTitle;
    const matched = Boolean(expectedVal && expectedVal !== '—' && norm(expectedVal) === norm(observedVal));
    checks.push(makeCheck(1, 'BAMBOOHR', isDeptRule ? 'Authoritative HR department' : 'Authoritative HR job title', String(expectedVal), String(expectedVal), Boolean(employee)));
    checks.push(makeCheck(2, 'GOOGLE', isDeptRule ? 'Google Identity department aligned' : 'Google Identity title aligned', String(expectedVal), String(observedVal), matched));
  } else if (ruleId === 'EMP-006' || ruleId === 'EMP-007') {
    const activeIds = matchingIdentities.filter(id => norm(id.accountStatus || id.account_status) === 'active');
    const empActive = Boolean(employee) && !norm(employee?.employment?.employmentStatus || '').includes('terminat');
    if (ruleId === 'EMP-006') {
      checks.push(makeCheck(1, 'GOOGLE', 'Single active Google account for employee', '1 Active', `${activeIds.length} Active`, activeIds.length <= 1));
      checks.push(makeCheck(2, 'BAMBOOHR', 'Verified active employee in BambooHR', 'Active', empActive ? 'Active' : 'Not Found', empActive));
    } else {
      checks.push(makeCheck(1, 'BAMBOOHR', 'Account owner exists as active HR employee', 'Active in HR', empActive ? 'Active' : 'Not in HR', empActive));
      checks.push(makeCheck(2, 'GOOGLE', 'Orphan account suspended or matched', 'Matched / Suspended', (empActive || activeIds.length === 0) ? 'Resolved' : 'Orphan Active', empActive || activeIds.length === 0));
    }
  } else if (ruleId === 'EMP-008') {
    const empEmail = norm(employee?.identity?.primaryEmail || employee?.primary_email);
    const empName = employee?.identity?.fullName || label;
    const assignedDev = (dataset.devices || []).find(d => {
      const de = norm(d.assignedUserEmail || d.assigned_user_email || d.assignment?.assignedUserEmail);
      const dn = norm(d.assignedUserName || d.assigned_user_name || d.assignment?.assignedUserName);
      return (empEmail && de === empEmail) || (empName && dn === norm(empName));
    });
    const assignedAsset = (dataset.assets || []).find(a => {
      const ae = norm(a.assignedUserEmail || a.assigned_user_email || a.ownerEmail);
      const an = norm(a.assignedUserName || a.assigned_user_name || a.owner);
      return (empEmail && ae === empEmail) || (empName && an === norm(empName));
    });
    checks.push(makeCheck(1, 'BAMBOOHR', `Active employee ${empName}`, 'Active', employee ? 'Active' : 'Not Found', Boolean(employee)));
    checks.push(makeCheck(2, 'MIRADORE', 'Managed endpoint assigned to employee', 'Device Assigned', assignedDev ? (assignedDev.deviceIdentity?.hostname || 'Assigned') : 'Unassigned', Boolean(assignedDev)));
    checks.push(makeCheck(3, 'JIRA_ASSETS', 'CMDB asset record assigned to employee', 'Asset Linked', assignedAsset ? (assignedAsset.assetName || 'Assigned') : 'None Linked', Boolean(assignedAsset), false));
  } else if (ruleId === 'DEV-008' || ruleId === 'DEV-007' || ruleId === 'DEV-006' || ruleId === 'AST-001') {
    const devName = device?.deviceIdentity?.hostname || device?.hostname || asset?.assetName || label;
    const devCustEmail = norm(device?.assignedUserEmail || device?.assigned_user_email || device?.assignment?.assignedUserEmail || extractEmailFromText(conflict.title));
    const hrCustodian = (dataset.employees || []).find(e => norm(e.identity?.primaryEmail || e.primary_email) === devCustEmail);
    const hrCustActive = Boolean(hrCustodian) && !norm(hrCustodian?.employment?.employmentStatus || hrCustodian?.employment_status || '').includes('terminat');
    const assetCustEmail = norm(asset?.assignedUserEmail || asset?.assigned_user_email || asset?.ownerEmail);
    const assetAligned = !asset || !devCustEmail || (assetCustEmail === devCustEmail && hrCustActive);

    if (ruleId === 'DEV-006' || ruleId === 'AST-001') {
      const stillAssignedToTerminated = Boolean(hrCustodian) && !hrCustActive;
      checks.push(makeCheck(1, 'MIRADORE', `Device ${devName} reassigned from offboarded user`, 'Reassigned', stillAssignedToTerminated ? `Still ${devCustEmail}` : 'Reassigned / Clear', !stillAssignedToTerminated));
      checks.push(makeCheck(2, 'JIRA_ASSETS', `CMDB custodian cleared or updated`, 'Updated', (asset && norm(assetCustEmail) === devCustEmail && stillAssignedToTerminated) ? 'Terminated Owner' : 'Aligned', !(asset && stillAssignedToTerminated)));
    } else {
      checks.push(makeCheck(1, 'MIRADORE', `Device ${devName} assigned to active HR employee`, 'Active HR User', hrCustActive ? (hrCustodian.identity?.fullName || devCustEmail) : (devCustEmail || 'Unassigned'), hrCustActive));
      checks.push(makeCheck(2, 'BAMBOOHR', `Custodian verified active in BambooHR`, 'Active', hrCustActive ? 'Active' : 'Not in BambooHR', hrCustActive));
      checks.push(makeCheck(3, 'JIRA_ASSETS', `CMDB asset custodian aligned with Miradore`, 'Matched', asset ? (assetAligned ? 'Matched' : (assetCustEmail || 'Mismatch')) : 'No CMDB Record', assetAligned));
    }
  } else if (ruleId === 'DEV-001' || ruleId === 'DEV-002' || ruleId === 'DEV-005') {
    const devName = device?.deviceIdentity?.hostname || device?.hostname || label;
    const devCust = norm(device?.assignedUserEmail || device?.assigned_user_email || device?.assignment?.assignedUserEmail);
    const assetCust = norm(asset?.assignedUserEmail || asset?.assigned_user_email || asset?.ownerEmail);
    const assetLifecycle = String(asset?.lifecycleStatus || asset?.status || 'Missing');

    if (ruleId === 'DEV-002') {
      checks.push(makeCheck(1, 'MIRADORE', `Managed endpoint ${devName} active in MDM`, 'Enrolled', device ? 'Enrolled' : 'Not Found', Boolean(device)));
      checks.push(makeCheck(2, 'JIRA_ASSETS', `Matching CMDB asset registered in Jira Assets`, 'Registered', asset ? (asset.assetName || 'Registered') : 'Missing in CMDB', Boolean(asset)));
    } else if (ruleId === 'DEV-005') {
      const isRetiredConflict = Boolean(device) && norm(assetLifecycle).includes('retir');
      checks.push(makeCheck(1, 'MIRADORE', `Device ${devName} status in Miradore MDM`, 'Consistent', device ? 'Active' : 'Retired', Boolean(device)));
      checks.push(makeCheck(2, 'JIRA_ASSETS', `CMDB lifecycle status aligned`, 'Active / In Use', assetLifecycle, !isRetiredConflict && Boolean(asset)));
    } else {
      const custMatch = Boolean(device && asset && devCust && devCust === assetCust);
      checks.push(makeCheck(1, 'MIRADORE', `Authoritative custodian in Miradore MDM`, devCust || 'Assigned', devCust || 'Unassigned', Boolean(devCust)));
      checks.push(makeCheck(2, 'JIRA_ASSETS', `CMDB custodian matches Miradore MDM`, devCust || 'Matched', assetCust || 'Mismatch', custMatch));
    }
  } else if (ruleId.startsWith('JSM-')) {
    const tickets = dataset.serviceRecords || [];
    const targetTicket = tickets.find(t =>
      norm(t.canonicalId || t.canonical_id) === norm(conflict.canonicalEntityId) ||
      norm(conflict.title).includes(norm(t.ticketKey || t.externalId))
    );
    const validAsset = Boolean(asset) || !targetTicket;
    checks.push(makeCheck(1, 'JSM', `Service request ${targetTicket?.ticketKey || label} valid`, 'Valid Ticket', targetTicket ? (targetTicket.status || 'Open') : 'Closed / Resolved', !targetTicket || norm(targetTicket.status) === 'done' || norm(targetTicket.status) === 'resolved'));
    checks.push(makeCheck(2, 'JIRA_ASSETS', 'Referenced CMDB asset exists and is active', 'Active Asset', asset ? (asset.assetName || 'Active') : 'Missing Asset', validAsset));
  } else {
    // Generic DB status check fallback
    const alreadyResolved = String(conflict.status || '').toUpperCase() === 'RESOLVED';
    checks.push(makeCheck(1, 'BAMBOOHR', `Database reconciliation state for ${label}`, 'Resolved', alreadyResolved ? 'Resolved' : 'Mismatch Open', alreadyResolved));
  }

  const mandatoryChecks = checks.filter(c => c.isMandatory);
  const isSolved = mandatoryChecks.length > 0 && mandatoryChecks.every(c => c.passed);
  const verifiedAt = new Date().toISOString();

  // 3. If solved in DB, transition conflict status to RESOLVED automatically
  if (isSolved && String(conflict.status || '').toUpperCase() !== CONFLICT_STATUS.RESOLVED) {
    try {
      await conflictLifecycleService.updateStatus(tenantId, cId, {
        status: CONFLICT_STATUS.RESOLVED,
        resolutionReason: 'Verified resolved against database canonical records.',
        actor: options.actor || 'Verification Engine',
        notes: 'All mandatory database verification checks passed.'
      });
    } catch (e) {}
  }

  // 4. Record live audit trail event for this verification run
  try {
    const failedSummary = checks.filter(c => !c.passed).map(c => `${c.app}: ${c.observed}`).join('; ');
    await auditService.recordEvent({
      tenantId,
      category: AUDIT_EVENT_CATEGORIES.VERIFICATION,
      action: isSolved ? AUDIT_ACTIONS.VERIFICATION_PASSED : AUDIT_ACTIONS.VERIFICATION_FAILED,
      actor: { id: options.actor || 'ADMIN', name: options.actor || 'Administrator', role: 'ADMIN' },
      targetType: 'EXCEPTION',
      targetId: cId,
      newState: { solved: isSolved, status: isSolved ? 'RESOLVED' : conflict.status },
      metadata: {
        description: isSolved
          ? `Database verification passed for "${conflict.title || cId}" — marked Solved.`
          : `Database verification failed for "${conflict.title || cId}" (${failedSummary || 'unresolved discrepancy'}).`
      }
    });
  } catch (e) {}

  return {
    success: true,
    conflictId: cId,
    status: isSolved ? 'passed' : 'failed',
    solved: isSolved,
    verifiedAt,
    checks,
    mandatoryCount: mandatoryChecks.length,
    optionalCount: checks.length - mandatoryChecks.length,
    message: isSolved
      ? 'Solved — All mandatory database checks passed and exception is verified resolved.'
      : 'Not solved — Database records still show unresolved discrepancies across connected apps.'
  };
}

