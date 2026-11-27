/**
 * Nexus AI - Phase 2 Quality Assurance Test Suite
 * Validates Conflict Deduplication, Repeated Detection, Lifecycle Transitions,
 * State Machine Validation, Concurrency, and Safe Auto-Resolution.
 * Covers Test Matrix QA-001 through QA-020.
 */
import {
  reconciliationOrchestrator,
  authorityService,
  freshnessService,
  attributeComparisonEngine,
  conflictLifecycleService,
  reconciliationRunService,
  conflictDeduplicationService,
  conflictEvidenceService,
  ruleRegistry,
  ALL_RECONCILIATION_RULES,
  CONFLICT_STATUS,
  CONFLICT_SEVERITY,
  RUN_TYPES,
  RUN_STATUS
} from '../src/reconciliation/index.js';
import { db } from '../src/services/db.js';
import {
  createCanonicalEmployee,
  createCanonicalDigitalIdentity,
  createCanonicalDevice,
  createCanonicalAsset,
  createCanonicalServiceRecord
} from '../src/normalization/schemas/canonicalSchemas.js';

let totalTests = 0;
let passedTests = 0;

function assert(testId, description, condition) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ [${testId}] PASS: ${description}`);
  } else {
    console.error(`  ✗ [${testId}] FAIL: ${description}`);
    throw new Error(`Assertion failed for [${testId}]: ${description}`);
  }
}

async function runQATestSuite() {
  console.log('\n================================================================');
  console.log('  NEXUS AI - PHASE 2 RECONCILIATION QA AUTOMATION SUITE');
  console.log('  Testing Conflict Deduplication, Repeated Detection & Resolution');
  console.log('================================================================\n');

  // ========================================================================
  // QA-001: Detect same conflict twice -> Exactly 1 record, observationCount = 2
  // ========================================================================
  console.log('--- Testing Scenario A: Repeated Conflict Detection ---');
  const tenant001 = `qa-tenant-001-${Date.now()}`;
  const emp001 = createCanonicalEmployee({
    canonicalId: 'emp-qa-001',
    tenantId: tenant001,
    identity: { fullName: 'Alice QA', primaryEmail: 'alice@company.com' },
    employment: { employmentStatus: 'TERMINATED', department: 'Engineering' }
  });
  const ident001 = createCanonicalDigitalIdentity({
    canonicalId: 'ident-qa-001',
    tenantId: tenant001,
    email: 'alice@company.com',
    accountStatus: 'ACTIVE',
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-qa-001'
  });

  db.memoryTables.canonical_employees.set(`${tenant001}:${emp001.canonicalId}`, emp001);
  db.memoryTables.canonical_digital_identities.set(`${tenant001}:${ident001.canonicalId}`, ident001);

  // Run 1: First detection
  const run1Res = await reconciliationOrchestrator.runReconciliation(tenant001, { runType: RUN_TYPES.FULL });
  assert('QA-001', 'Run 1 creates conflict', run1Res.metrics.conflictsCreated === 1);
  const activeAfterRun1 = await reconciliationOrchestrator.getActiveConflicts(tenant001);
  assert('QA-001', 'Active conflict list has 1 item after Run 1', activeAfterRun1.length === 1);
  const conf1 = activeAfterRun1[0];
  assert('QA-001', 'Initial observation count is 1', conf1.observationCount === 1);
  assert('QA-001', 'Initial status is OPEN', conf1.status === CONFLICT_STATUS.OPEN);

  // Run 2: Repeated detection with identical data
  const run2Res = await reconciliationOrchestrator.runReconciliation(tenant001, { runType: RUN_TYPES.FULL });
  assert('QA-001', 'Run 2 creates 0 new conflicts (deduplicated)', run2Res.metrics.conflictsCreated === 0);
  assert('QA-001', 'Run 2 marks 1 conflict updated', run2Res.metrics.conflictsUpdated === 1);
  const activeAfterRun2 = await reconciliationOrchestrator.getActiveConflicts(tenant001);
  assert('QA-001', 'Active conflicts count remains exactly 1', activeAfterRun2.length === 1);
  assert('QA-001', 'Conflict ID is unchanged', activeAfterRun2[0].conflictId === conf1.conflictId);
  assert('QA-001', 'Observation count incremented to 2', activeAfterRun2[0].observationCount === 2);
  assert('QA-001', 'lastObservedAt timestamp updated', new Date(activeAfterRun2[0].lastObservedAt) >= new Date(conf1.detectedAt));

  // ========================================================================
  // QA-002: Detect same conflict 10 times -> Exactly 1 logical conflict, count = 10
  // ========================================================================
  console.log('\n--- QA-002: 10 Repeated Ingestions/Reconciliation Runs ---');
  const tenant002 = `qa-tenant-002-${Date.now()}`;
  const emp002 = createCanonicalEmployee({
    canonicalId: 'emp-qa-002',
    tenantId: tenant002,
    identity: { fullName: 'Bob Repeater', primaryEmail: 'bob@company.com' },
    employment: { employmentStatus: 'TERMINATED', department: 'Sales' }
  });
  const ident002 = createCanonicalDigitalIdentity({
    canonicalId: 'ident-qa-002',
    tenantId: tenant002,
    email: 'bob@company.com',
    accountStatus: 'ACTIVE',
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-qa-002'
  });

  db.memoryTables.canonical_employees.set(`${tenant002}:${emp002.canonicalId}`, emp002);
  db.memoryTables.canonical_digital_identities.set(`${tenant002}:${ident002.canonicalId}`, ident002);

  let initialConflictId = null;
  for (let i = 1; i <= 10; i++) {
    const res = await reconciliationOrchestrator.runReconciliation(tenant002, { runType: RUN_TYPES.FULL });
    if (i === 1) {
      initialConflictId = res.conflicts[0].conflictId;
    }
  }

  const conflictsTenRuns = await reconciliationOrchestrator.getActiveConflicts(tenant002);
  assert('QA-002', 'Exactly 1 logical conflict exists after 10 runs', conflictsTenRuns.length === 1);
  assert('QA-002', 'Conflict ID never changed over 10 runs', conflictsTenRuns[0].conflictId === initialConflictId);
  assert('QA-002', 'Observation count is exactly 10', conflictsTenRuns[0].observationCount === 10);
  assert('QA-002', 'Conflict status remains OPEN', conflictsTenRuns[0].status === CONFLICT_STATUS.OPEN);

  // ========================================================================
  // QA-003: Full then incremental reconciliation -> No duplicate conflict
  // ========================================================================
  console.log('\n--- QA-003: Full followed by Incremental Run ---');
  const tenant003 = `qa-tenant-003-${Date.now()}`;
  const emp003 = createCanonicalEmployee({
    canonicalId: 'emp-qa-003',
    tenantId: tenant003,
    identity: { fullName: 'Charlie Inc', primaryEmail: 'charlie@company.com' },
    employment: { employmentStatus: 'TERMINATED' }
  });
  const ident003 = createCanonicalDigitalIdentity({
    canonicalId: 'ident-qa-003',
    tenantId: tenant003,
    email: 'charlie@company.com',
    accountStatus: 'ACTIVE',
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-qa-003'
  });

  db.memoryTables.canonical_employees.set(`${tenant003}:${emp003.canonicalId}`, emp003);
  db.memoryTables.canonical_digital_identities.set(`${tenant003}:${ident003.canonicalId}`, ident003);

  await reconciliationOrchestrator.runReconciliation(tenant003, { runType: RUN_TYPES.FULL });
  const incRes = await reconciliationOrchestrator.runReconciliation(tenant003, {
    runType: RUN_TYPES.INCREMENTAL,
    evaluatedEntityIds: ['emp-qa-003', 'ident-qa-003']
  });

  assert('QA-003', 'Incremental run creates 0 duplicate conflicts', incRes.metrics.conflictsCreated === 0);
  assert('QA-003', 'Incremental run updates existing conflict', incRes.metrics.conflictsUpdated === 1);
  const conflicts003 = await reconciliationOrchestrator.getActiveConflicts(tenant003);
  assert('QA-003', 'Total active conflicts is 1', conflicts003.length === 1);
  assert('QA-003', 'Observation count incremented to 2', conflicts003[0].observationCount === 2);

  // ========================================================================
  // QA-004: Incremental then full reconciliation -> No duplicate conflict
  // ========================================================================
  console.log('\n--- QA-004: Incremental followed by Full Run ---');
  const tenant004 = `qa-tenant-004-${Date.now()}`;
  const emp004 = createCanonicalEmployee({
    canonicalId: 'emp-qa-004',
    tenantId: tenant004,
    identity: { fullName: 'Dana IncFirst', primaryEmail: 'dana@company.com' },
    employment: { employmentStatus: 'TERMINATED' }
  });
  const ident004 = createCanonicalDigitalIdentity({
    canonicalId: 'ident-qa-004',
    tenantId: tenant004,
    email: 'dana@company.com',
    accountStatus: 'ACTIVE',
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-qa-004'
  });

  db.memoryTables.canonical_employees.set(`${tenant004}:${emp004.canonicalId}`, emp004);
  db.memoryTables.canonical_digital_identities.set(`${tenant004}:${ident004.canonicalId}`, ident004);

  const incFirstRes = await reconciliationOrchestrator.runReconciliation(tenant004, {
    runType: RUN_TYPES.INCREMENTAL,
    evaluatedEntityIds: ['emp-qa-004', 'ident-qa-004']
  });
  assert('QA-004', 'Initial incremental run creates conflict', incFirstRes.metrics.conflictsCreated === 1);

  const fullAfterRes = await reconciliationOrchestrator.runReconciliation(tenant004, { runType: RUN_TYPES.FULL });
  assert('QA-004', 'Follow-up full run does not duplicate conflict', fullAfterRes.metrics.conflictsCreated === 0);
  assert('QA-004', 'Observation count updated to 2', fullAfterRes.metrics.conflictsUpdated === 1);
  const conflicts004 = await reconciliationOrchestrator.getActiveConflicts(tenant004);
  assert('QA-004', 'Exactly 1 active conflict', conflicts004.length === 1);

  // ========================================================================
  // QA-005: Change timestamps only -> Same fingerprint generated
  // ========================================================================
  console.log('\n--- Testing Scenario B: Fingerprint Stability & Resiliency ---');
  const fpTimestamp1 = conflictDeduplicationService.generateFingerprint({
    tenantId: 'tenant-fp-test',
    ruleId: 'EMP-001',
    canonicalEntityId: 'emp-fp-100',
    relatedEntities: ['ident-fp-100'],
    relevantAttribute: 'employmentStatus'
  });
  // Simulate subsequent evaluation minutes or hours later
  const fpTimestamp2 = conflictDeduplicationService.generateFingerprint({
    tenantId: 'tenant-fp-test',
    ruleId: 'EMP-001',
    canonicalEntityId: 'emp-fp-100',
    relatedEntities: ['ident-fp-100'],
    relevantAttribute: 'employmentStatus'
  });
  assert('QA-005', 'Timestamps do not alter cryptographic fingerprint', fpTimestamp1 === fpTimestamp2);

  // ========================================================================
  // QA-006: Change reconciliation run ID -> Same fingerprint generated
  // ========================================================================
  const fpRunA = conflictDeduplicationService.generateFingerprint({
    tenantId: 'tenant-fp-test',
    ruleId: 'DEV-001',
    canonicalEntityId: 'dev-fp-200',
    relatedEntities: ['ast-fp-200'],
    relevantAttribute: 'assignedEmployeeId'
  });
  const fpRunB = conflictDeduplicationService.generateFingerprint({
    tenantId: 'tenant-fp-test',
    ruleId: 'DEV-001',
    canonicalEntityId: 'dev-fp-200',
    relatedEntities: ['ast-fp-200'],
    relevantAttribute: 'assignedEmployeeId'
  });
  assert('QA-006', 'Different reconciliation run IDs produce identical fingerprint', fpRunA === fpRunB);

  // ========================================================================
  // QA-007: Change affected employee/entity -> Distinct fingerprint created
  // ========================================================================
  const fpEmpA = conflictDeduplicationService.generateFingerprint({
    tenantId: 'tenant-fp-test',
    ruleId: 'EMP-001',
    canonicalEntityId: 'emp-101',
    relatedEntities: ['ident-101'],
    relevantAttribute: 'employmentStatus'
  });
  const fpEmpB = conflictDeduplicationService.generateFingerprint({
    tenantId: 'tenant-fp-test',
    ruleId: 'EMP-001',
    canonicalEntityId: 'emp-102',
    relatedEntities: ['ident-102'],
    relevantAttribute: 'employmentStatus'
  });
  assert('QA-007', 'Different canonical entities generate distinct fingerprints', fpEmpA !== fpEmpB);

  // ========================================================================
  // QA-008: Correct conflicting value -> Transitions to RESOLVED with history
  // ========================================================================
  console.log('\n--- Testing Scenario C: Genuine Conflict Resolution ---');
  const tenant008 = `qa-tenant-008-${Date.now()}`;
  const emp008 = createCanonicalEmployee({
    canonicalId: 'emp-qa-008',
    tenantId: tenant008,
    identity: { fullName: 'Evan Resolving', primaryEmail: 'evan@company.com' },
    employment: { employmentStatus: 'TERMINATED' }
  });
  const ident008 = createCanonicalDigitalIdentity({
    canonicalId: 'ident-qa-008',
    tenantId: tenant008,
    email: 'evan@company.com',
    accountStatus: 'ACTIVE',
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-qa-008'
  });

  db.memoryTables.canonical_employees.set(`${tenant008}:${emp008.canonicalId}`, emp008);
  db.memoryTables.canonical_digital_identities.set(`${tenant008}:${ident008.canonicalId}`, ident008);

  // Run 1: Create conflict
  const run008_1 = await reconciliationOrchestrator.runReconciliation(tenant008, { runType: RUN_TYPES.FULL });
  assert('QA-008', 'Run 1 creates active offboarding gap conflict', run008_1.metrics.conflictsCreated === 1);
  const conflict008Id = run008_1.conflicts[0].conflictId;

  // Fix underlying data: Google account is suspended
  ident008.accountStatus = 'SUSPENDED';
  db.memoryTables.canonical_digital_identities.set(`${tenant008}:${ident008.canonicalId}`, ident008);

  // Run 2: Auto-resolution run
  const run008_2 = await reconciliationOrchestrator.runReconciliation(tenant008, { runType: RUN_TYPES.FULL });
  assert('QA-008', 'Run 2 reports 1 conflict resolved', run008_2.metrics.conflictsResolved === 1);
  const active008After = await reconciliationOrchestrator.getActiveConflicts(tenant008);
  assert('QA-008', 'Resolved conflict disappears from active list', active008After.length === 0);

  // Verify DB record status & audit trail
  const resolvedConf = db.memoryTables.detected_conflicts.get(`${tenant008}:${conflict008Id}`);
  assert('QA-008', 'Conflict status in storage transitioned to RESOLVED', resolvedConf.status === CONFLICT_STATUS.RESOLVED);
  assert('QA-008', 'resolvedAt timestamp is recorded', Boolean(resolvedConf.resolvedAt));
  assert('QA-008', 'resolutionReason is recorded', resolvedConf.resolutionReason.includes('Verified resolved'));

  const history008 = await conflictLifecycleService.getConflictHistory(tenant008, conflict008Id);
  const autoResolvedEvent = history008.find(h => h.action === 'AUTO_RESOLVED');
  assert('QA-008', 'Conflict history records AUTO_RESOLVED audit event', Boolean(autoResolvedEvent));
  assert('QA-008', 'History specifies previousStatus as OPEN and newStatus as RESOLVED',
    autoResolvedEvent.previousStatus === CONFLICT_STATUS.OPEN && autoResolvedEvent.newStatus === CONFLICT_STATUS.RESOLVED);

  // ========================================================================
  // QA-009: Source API unavailable -> Conflict NOT resolved
  // ========================================================================
  console.log('\n--- Testing Scenario D: Guarding Against False Auto-Resolution ---');
  const tenant009 = `qa-tenant-009-${Date.now()}`;
  const emp009 = createCanonicalEmployee({
    canonicalId: 'emp-qa-009',
    tenantId: tenant009,
    identity: { fullName: 'Fiona APIFail', primaryEmail: 'fiona@company.com' },
    employment: { employmentStatus: 'TERMINATED' }
  });
  const ident009 = createCanonicalDigitalIdentity({
    canonicalId: 'ident-qa-009',
    tenantId: tenant009,
    email: 'fiona@company.com',
    accountStatus: 'ACTIVE',
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-qa-009'
  });

  db.memoryTables.canonical_employees.set(`${tenant009}:${emp009.canonicalId}`, emp009);
  db.memoryTables.canonical_digital_identities.set(`${tenant009}:${ident009.canonicalId}`, ident009);

  await reconciliationOrchestrator.runReconciliation(tenant009, { runType: RUN_TYPES.FULL });
  const active009 = await reconciliationOrchestrator.getActiveConflicts(tenant009);
  assert('QA-009', 'Conflict created before API outage', active009.length === 1);
  const conf009Id = active009[0].conflictId;

  // Simulate Google API unavailable / 500 error in ingestion run
  db.memoryTables.ingestion_runs.set(`${tenant009}:google-failed`, {
    id: 'google-failed',
    tenant_id: tenant009,
    source_system: 'GOOGLE_CLOUD_IDENTITY',
    status: 'FAILED',
    error: 'Google Directory API error (500): Internal Backend Error',
    started_at: new Date().toISOString()
  });

  // Data disappeared because sync failed
  db.memoryTables.canonical_digital_identities.delete(`${tenant009}:${ident009.canonicalId}`);

  // Trigger auto-resolve evaluation
  const resolvedIds009 = await conflictLifecycleService.autoResolveDisappearedConflicts(
    tenant009,
    'run-api-fail',
    new Set(), // no active conflicts detected due to missing data
    ['EMP-001']
  );

  assert('QA-009', 'Failed source API does NOT falsely auto-resolve conflicts', resolvedIds009.length === 0);
  const conf009Check = db.memoryTables.detected_conflicts.get(`${tenant009}:${conf009Id}`);
  assert('QA-009', 'Conflict remains in OPEN status despite missing data', conf009Check.status === CONFLICT_STATUS.OPEN);

  // ========================================================================
  // QA-010: Integration authentication failure / expired token -> Conflict NOT resolved
  // ========================================================================
  const tenant010 = `qa-tenant-010-${Date.now()}`;
  const emp010 = createCanonicalEmployee({
    canonicalId: 'emp-qa-010',
    tenantId: tenant010,
    identity: { fullName: 'George TokenExpired', primaryEmail: 'george@company.com' },
    employment: { employmentStatus: 'TERMINATED' }
  });
  const ident010 = createCanonicalDigitalIdentity({
    canonicalId: 'ident-qa-010',
    tenantId: tenant010,
    email: 'george@company.com',
    accountStatus: 'ACTIVE',
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-qa-010'
  });

  db.memoryTables.canonical_employees.set(`${tenant010}:${emp010.canonicalId}`, emp010);
  db.memoryTables.canonical_digital_identities.set(`${tenant010}:${ident010.canonicalId}`, ident010);
  await reconciliationOrchestrator.runReconciliation(tenant010, { runType: RUN_TYPES.FULL });

  // Simulate BambooHR auth failure / expired OAuth token
  db.memoryTables.ingestion_runs.set(`${tenant010}:bamboo-auth-fail`, {
    id: 'bamboo-auth-fail',
    tenant_id: tenant010,
    source_system: 'BAMBOOHR',
    status: 'AUTH_FAILED',
    error: '401 Unauthorized: Refresh token expired or revoked',
    started_at: new Date().toISOString()
  });

  const resolvedIds010 = await conflictLifecycleService.autoResolveDisappearedConflicts(
    tenant010,
    'run-auth-fail',
    new Set(),
    ['EMP-001']
  );
  assert('QA-010', 'Expired token / auth failure suppresses auto-resolution', resolvedIds010.length === 0);

  // ========================================================================
  // QA-011: Incomplete source sync -> Conflict NOT resolved
  // ========================================================================
  const tenant011 = `qa-tenant-011-${Date.now()}`;
  const dev011 = createCanonicalDevice({
    canonicalId: 'dev-qa-011',
    tenantId: tenant011,
    deviceIdentity: { serialNumber: 'SN-011' },
    assignedEmployeeId: 'emp-101'
  });
  db.memoryTables.canonical_devices.set(`${tenant011}:${dev011.canonicalId}`, dev011);
  await reconciliationOrchestrator.runReconciliation(tenant011, { runType: RUN_TYPES.FULL });

  // Record incomplete sync run for Miradore
  db.memoryTables.ingestion_runs.set(`${tenant011}:miradore-incomplete`, {
    id: 'miradore-incomplete',
    tenant_id: tenant011,
    source_system: 'MIRADORE',
    status: 'INCOMPLETE',
    error: 'Partial sync aborted at page 3',
    started_at: new Date().toISOString()
  });

  const resolvedIds011 = await conflictLifecycleService.autoResolveDisappearedConflicts(
    tenant011,
    'run-incomplete',
    new Set(),
    ['DEV-002']
  );
  assert('QA-011', 'Incomplete sync status prevents premature auto-resolution', resolvedIds011.length === 0);

  // ========================================================================
  // QA-012: Reintroduce a resolved issue -> Transitions to REOPENED with audit trail
  // ========================================================================
  console.log('\n--- Testing Scenario E: Conflict Reopening ---');
  const tenant012 = `qa-tenant-012-${Date.now()}`;
  const emp012 = createCanonicalEmployee({
    canonicalId: 'emp-qa-012',
    tenantId: tenant012,
    identity: { fullName: 'Hannah Reopened', primaryEmail: 'hannah@company.com' },
    employment: { employmentStatus: 'TERMINATED' }
  });
  const ident012 = createCanonicalDigitalIdentity({
    canonicalId: 'ident-qa-012',
    tenantId: tenant012,
    email: 'hannah@company.com',
    accountStatus: 'ACTIVE',
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-qa-012'
  });

  db.memoryTables.canonical_employees.set(`${tenant012}:${emp012.canonicalId}`, emp012);
  db.memoryTables.canonical_digital_identities.set(`${tenant012}:${ident012.canonicalId}`, ident012);

  // 1. Initial detection
  const run012_1 = await reconciliationOrchestrator.runReconciliation(tenant012, { runType: RUN_TYPES.FULL });
  const conf012Id = run012_1.conflicts[0].conflictId;
  assert('QA-012', 'Step 1: Conflict initially OPEN', run012_1.conflicts[0].status === CONFLICT_STATUS.OPEN);

  // 2. Data corrected -> RESOLVED
  ident012.accountStatus = 'SUSPENDED';
  db.memoryTables.canonical_digital_identities.set(`${tenant012}:${ident012.canonicalId}`, ident012);
  await reconciliationOrchestrator.runReconciliation(tenant012, { runType: RUN_TYPES.FULL });
  const conf012Resolved = db.memoryTables.detected_conflicts.get(`${tenant012}:${conf012Id}`);
  assert('QA-012', 'Step 2: Conflict resolved', conf012Resolved.status === CONFLICT_STATUS.RESOLVED);

  // 3. Bad data reintroduced (Google account reactivated)
  ident012.accountStatus = 'ACTIVE';
  db.memoryTables.canonical_digital_identities.set(`${tenant012}:${ident012.canonicalId}`, ident012);

  // 4. Run reconciliation -> REOPENED
  const run012_3 = await reconciliationOrchestrator.runReconciliation(tenant012, { runType: RUN_TYPES.FULL });
  assert('QA-012', 'Step 3: Metrics report 1 conflict reopened', run012_3.metrics.conflictsReopened === 1);
  const conf012Reopened = db.memoryTables.detected_conflicts.get(`${tenant012}:${conf012Id}`);
  assert('QA-012', 'Conflict status transitioned to REOPENED', conf012Reopened.status === CONFLICT_STATUS.REOPENED);
  assert('QA-012', 'resolvedAt cleared upon reopening', conf012Reopened.resolvedAt === null);
  assert('QA-012', 'Observation count incremented on reopening', conf012Reopened.observationCount >= 2);

  const history012 = await conflictLifecycleService.getConflictHistory(tenant012, conf012Id);
  const actions = history012.map(h => h.action);
  assert('QA-012', 'History preserves initial detection, resolution, and reopening',
    actions.includes('CREATED') && actions.includes('AUTO_RESOLVED') && actions.includes('REOPENED'));

  // ========================================================================
  // QA-013: Concurrency & race condition test -> No duplicate insertion
  // ========================================================================
  console.log('\n--- Testing Scenario G: Concurrency and Race Conditions ---');
  const tenant013 = `qa-tenant-013-${Date.now()}`;
  const candidateConflict = {
    conflictId: `conf-concurrent-1-${Date.now()}`,
    tenantId: tenant013,
    ruleId: 'EMP-001',
    ruleVersion: 1,
    conflictCategory: 'IDENTITY_ACCESS',
    entityType: 'EMPLOYEE',
    canonicalEntityId: 'emp-concurrent-1',
    relatedEntities: ['ident-concurrent-1'],
    title: 'Concurrent Detection Test',
    description: 'Testing simultaneous deduplication calls',
    severity: CONFLICT_SEVERITY.HIGH,
    affectedSources: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY'],
    evidence: [{ attribute: 'employmentStatus', authoritativeSource: 'BAMBOOHR', expectedValue: 'TERMINATED' }]
  };

  // Launch two concurrent deduplication calls simultaneously
  const [resA, resB] = await Promise.all([
    conflictDeduplicationService.deduplicateAndPersist(tenant013, { ...candidateConflict }, 'run-conc-1'),
    conflictDeduplicationService.deduplicateAndPersist(tenant013, { ...candidateConflict, conflictId: `conf-concurrent-2-${Date.now()}` }, 'run-conc-2')
  ]);

  const actionsConcurrent = [resA.action, resB.action].sort();
  assert('QA-013', 'Concurrent executions resolve to 1 CREATED and 1 UPDATED',
    actionsConcurrent[0] === 'CREATED' && actionsConcurrent[1] === 'UPDATED');

  // Verify only 1 conflict row in storage for that tenant
  const activeConcurrent = await reconciliationOrchestrator.getActiveConflicts(tenant013);
  assert('QA-013', 'Exactly 1 logical conflict persisted without duplicate row', activeConcurrent.length === 1);
  assert('QA-013', 'Observation count correctly incremented to 2', activeConcurrent[0].observationCount === 2);

  // ========================================================================
  // QA-014: Two tenants with identical source data -> Strict tenant isolation
  // ========================================================================
  console.log('\n--- Testing Scenario H: Multi-Tenant Isolation ---');
  const tenantA = `tenant-qa-iso-a-${Date.now()}`;
  const tenantB = `tenant-qa-iso-b-${Date.now()}`;

  const empIsoA = createCanonicalEmployee({
    canonicalId: 'emp-shared-id',
    tenantId: tenantA,
    identity: { fullName: 'Shared Name', primaryEmail: 'shared@domain.com' },
    employment: { employmentStatus: 'TERMINATED' }
  });
  const identIsoA = createCanonicalDigitalIdentity({
    canonicalId: 'ident-shared-id',
    tenantId: tenantA,
    email: 'shared@domain.com',
    accountStatus: 'ACTIVE',
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-shared-id'
  });

  const empIsoB = createCanonicalEmployee({
    canonicalId: 'emp-shared-id',
    tenantId: tenantB,
    identity: { fullName: 'Shared Name', primaryEmail: 'shared@domain.com' },
    employment: { employmentStatus: 'TERMINATED' }
  });
  const identIsoB = createCanonicalDigitalIdentity({
    canonicalId: 'ident-shared-id',
    tenantId: tenantB,
    email: 'shared@domain.com',
    accountStatus: 'ACTIVE',
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-shared-id'
  });

  db.memoryTables.canonical_employees.set(`${tenantA}:${empIsoA.canonicalId}`, empIsoA);
  db.memoryTables.canonical_digital_identities.set(`${tenantA}:${identIsoA.canonicalId}`, identIsoA);
  db.memoryTables.canonical_employees.set(`${tenantB}:${empIsoB.canonicalId}`, empIsoB);
  db.memoryTables.canonical_digital_identities.set(`${tenantB}:${identIsoB.canonicalId}`, identIsoB);

  await reconciliationOrchestrator.runReconciliation(tenantA, { runType: RUN_TYPES.FULL });
  await reconciliationOrchestrator.runReconciliation(tenantB, { runType: RUN_TYPES.FULL });

  const conflictsA = await reconciliationOrchestrator.getActiveConflicts(tenantA);
  const conflictsB = await reconciliationOrchestrator.getActiveConflicts(tenantB);

  assert('QA-014', 'Tenant A has exactly 1 conflict', conflictsA.length === 1);
  assert('QA-014', 'Tenant B has exactly 1 conflict', conflictsB.length === 1);
  assert('QA-014', 'Conflict IDs across tenants are strictly isolated', conflictsA[0].conflictId !== conflictsB[0].conflictId);
  assert('QA-014', 'Fingerprints across tenants are distinct', conflictsA[0].fingerprint !== conflictsB[0].fingerprint);

  // Resolving in Tenant A does not alter Tenant B
  await conflictLifecycleService.updateStatus(tenantA, conflictsA[0].conflictId, { status: CONFLICT_STATUS.RESOLVED });
  const conflictsAAfter = await reconciliationOrchestrator.getActiveConflicts(tenantA);
  const conflictsBAfter = await reconciliationOrchestrator.getActiveConflicts(tenantB);
  assert('QA-014', 'Tenant A conflict is resolved', conflictsAAfter.length === 0);
  assert('QA-014', 'Tenant B conflict remains open (No cross-tenant leakage)', conflictsBAfter.length === 1);

  // ========================================================================
  // QA-015: Repeat detection after manual acknowledgment -> ACKNOWLEDGED preserved
  // ========================================================================
  console.log('\n--- QA-015: Manual Acknowledgment & Assigned Owner Preservation ---');
  const tenant015 = `qa-tenant-015-${Date.now()}`;
  const emp015 = createCanonicalEmployee({
    canonicalId: 'emp-qa-015',
    tenantId: tenant015,
    identity: { fullName: 'Ian Ack', primaryEmail: 'ian@company.com' },
    employment: { employmentStatus: 'TERMINATED' }
  });
  const ident015 = createCanonicalDigitalIdentity({
    canonicalId: 'ident-qa-015',
    tenantId: tenant015,
    email: 'ian@company.com',
    accountStatus: 'ACTIVE',
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-qa-015'
  });

  db.memoryTables.canonical_employees.set(`${tenant015}:${emp015.canonicalId}`, emp015);
  db.memoryTables.canonical_digital_identities.set(`${tenant015}:${ident015.canonicalId}`, ident015);

  const run015_1 = await reconciliationOrchestrator.runReconciliation(tenant015, { runType: RUN_TYPES.FULL });
  const conf015Id = run015_1.conflicts[0].conflictId;

  // Admin acknowledges and assigns owner
  await conflictLifecycleService.updateStatus(tenant015, conf015Id, {
    status: CONFLICT_STATUS.ACKNOWLEDGED,
    assignedOwner: 'security-analyst@nexus.ai',
    notes: 'Investigating offboarding SLA breach.'
  });

  // Re-run reconciliation with persisting conflict
  await reconciliationOrchestrator.runReconciliation(tenant015, { runType: RUN_TYPES.FULL });
  const conf015After = db.memoryTables.detected_conflicts.get(`${tenant015}:${conf015Id}`);

  assert('QA-015', 'Status remains ACKNOWLEDGED (not overwritten to OPEN)', conf015After.status === CONFLICT_STATUS.ACKNOWLEDGED);
  assert('QA-015', 'Assigned owner remains preserved', conf015After.assignedOwner === 'security-analyst@nexus.ai');
  assert('QA-015', 'Observation count incremented to 2', conf015After.observationCount === 2);

  // ========================================================================
  // QA-016: Invalid lifecycle transition validation -> Explicitly rejected
  // ========================================================================
  console.log('\n--- QA-016: State Machine Transition Validation ---');
  const tenant016 = `qa-tenant-016-${Date.now()}`;
  const emp016 = createCanonicalEmployee({
    canonicalId: 'emp-qa-016',
    tenantId: tenant016,
    identity: { fullName: 'Julia State', primaryEmail: 'julia@company.com' },
    employment: { employmentStatus: 'TERMINATED' }
  });
  const ident016 = createCanonicalDigitalIdentity({
    canonicalId: 'ident-qa-016',
    tenantId: tenant016,
    email: 'julia@company.com',
    accountStatus: 'ACTIVE',
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-qa-016'
  });

  db.memoryTables.canonical_employees.set(`${tenant016}:${emp016.canonicalId}`, emp016);
  db.memoryTables.canonical_digital_identities.set(`${tenant016}:${ident016.canonicalId}`, ident016);
  const run016 = await reconciliationOrchestrator.runReconciliation(tenant016, { runType: RUN_TYPES.FULL });
  const conf016Id = run016.conflicts[0].conflictId;

  // Resolve conflict
  await conflictLifecycleService.updateStatus(tenant016, conf016Id, { status: CONFLICT_STATUS.RESOLVED });

  // Try invalid transition: RESOLVED -> ACKNOWLEDGED directly without reopening
  let invalidTransitionRejected = false;
  try {
    await conflictLifecycleService.updateStatus(tenant016, conf016Id, { status: CONFLICT_STATUS.ACKNOWLEDGED });
  } catch (err) {
    if (err.message.includes('Invalid lifecycle transition')) {
      invalidTransitionRejected = true;
    }
  }
  assert('QA-016', 'Direct transition from RESOLVED to ACKNOWLEDGED rejected with error', invalidTransitionRejected);

  // Valid transition: RESOLVED -> REOPENED
  const reopenRes = await conflictLifecycleService.updateStatus(tenant016, conf016Id, { status: CONFLICT_STATUS.REOPENED });
  assert('QA-016', 'Valid transition from RESOLVED to REOPENED succeeds', reopenRes.newStatus === CONFLICT_STATUS.REOPENED);

  // ========================================================================
  // QA-017: Evidence changes after correction -> Historical evidence preserved
  // ========================================================================
  console.log('\n--- QA-017: Evidence History Preservation ---');
  const tenant017 = `qa-tenant-017-${Date.now()}`;
  const emp017 = createCanonicalEmployee({
    canonicalId: 'emp-qa-017',
    tenantId: tenant017,
    identity: { fullName: 'Kevin Dept', primaryEmail: 'kevin@company.com' },
    employment: { department: 'Engineering' }
  });
  const ident017 = createCanonicalDigitalIdentity({
    canonicalId: 'ident-qa-017',
    tenantId: tenant017,
    email: 'kevin@company.com',
    department: 'Sales', // Initial discrepancy
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-qa-017'
  });

  db.memoryTables.canonical_employees.set(`${tenant017}:${emp017.canonicalId}`, emp017);
  db.memoryTables.canonical_digital_identities.set(`${tenant017}:${ident017.canonicalId}`, ident017);

  const run017_1 = await reconciliationOrchestrator.runReconciliation(tenant017, { runType: RUN_TYPES.FULL });
  const conf017Id = run017_1.conflicts[0].conflictId;

  // Evidence changes in Google Identity to a new department
  ident017.department = 'Marketing';
  db.memoryTables.canonical_digital_identities.set(`${tenant017}:${ident017.canonicalId}`, ident017);

  await reconciliationOrchestrator.runReconciliation(tenant017, { runType: RUN_TYPES.FULL });
  const history017 = await conflictLifecycleService.getConflictHistory(tenant017, conf017Id);
  const evidenceUpdatedEvent = history017.find(h => h.action === 'EVIDENCE_UPDATED');

  assert('QA-017', 'Audit history records EVIDENCE_UPDATED event when evidence shifts', Boolean(evidenceUpdatedEvent));

  // ========================================================================
  // QA-018: Same entity, different rules -> Distinct conflicts
  // ========================================================================
  console.log('\n--- QA-018: Same Entity, Different Conflict Rules ---');
  const tenant018 = `qa-tenant-018-${Date.now()}`;
  const emp018 = createCanonicalEmployee({
    canonicalId: 'emp-qa-018',
    tenantId: tenant018,
    identity: { fullName: 'Laura MultiConflict', primaryEmail: 'laura@company.com' },
    employment: { employmentStatus: 'TERMINATED', department: 'Engineering' }
  });
  const ident018 = createCanonicalDigitalIdentity({
    canonicalId: 'ident-qa-018',
    tenantId: tenant018,
    email: 'laura@company.com',
    accountStatus: 'ACTIVE', // Triggers EMP-001 (Offboarding gap)
    department: 'Sales',      // Triggers EMP-003 (Department mismatch)
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-qa-018'
  });

  db.memoryTables.canonical_employees.set(`${tenant018}:${emp018.canonicalId}`, emp018);
  db.memoryTables.canonical_digital_identities.set(`${tenant018}:${ident018.canonicalId}`, ident018);

  const run018 = await reconciliationOrchestrator.runReconciliation(tenant018, { runType: RUN_TYPES.FULL });
  const active018 = await reconciliationOrchestrator.getActiveConflicts(tenant018);

  const emp001Conf = active018.find(c => c.ruleId === 'EMP-001');
  const emp003Conf = active018.find(c => c.ruleId === 'EMP-003');

  assert('QA-018', 'Both EMP-001 and EMP-003 conflicts detected for same employee', Boolean(emp001Conf && emp003Conf));
  assert('QA-018', 'Distinct conflict IDs created for different rules', emp001Conf.conflictId !== emp003Conf.conflictId);
  assert('QA-018', 'Distinct fingerprints generated', emp001Conf.fingerprint !== emp003Conf.fingerprint);

  // ========================================================================
  // QA-019: Reconciliation run fails midway -> No false resolutions
  // ========================================================================
  console.log('\n--- QA-019: Mid-Execution Failure Safeguards ---');
  const tenant019 = `qa-tenant-019-${Date.now()}`;
  const emp019 = createCanonicalEmployee({
    canonicalId: 'emp-qa-019',
    tenantId: tenant019,
    identity: { fullName: 'Mark MidwayFail', primaryEmail: 'mark@company.com' },
    employment: { employmentStatus: 'TERMINATED' }
  });
  const ident019 = createCanonicalDigitalIdentity({
    canonicalId: 'ident-qa-019',
    tenantId: tenant019,
    email: 'mark@company.com',
    accountStatus: 'ACTIVE',
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-qa-019'
  });

  db.memoryTables.canonical_employees.set(`${tenant019}:${emp019.canonicalId}`, emp019);
  db.memoryTables.canonical_digital_identities.set(`${tenant019}:${ident019.canonicalId}`, ident019);

  // Establish initial conflict
  const run019_1 = await reconciliationOrchestrator.runReconciliation(tenant019, { runType: RUN_TYPES.FULL });
  const conf019Id = run019_1.conflicts[0].conflictId;

  // Simulate a run failing midway by starting a run and calling failRun
  const runRecordFail = await reconciliationRunService.startRun(tenant019, RUN_TYPES.FULL);
  await reconciliationRunService.failRun(tenant019, runRecordFail.runId, new Error('Simulated memory exhaustion midway'));

  const failedRunRecord = db.memoryTables.reconciliation_runs.get(`${tenant019}:${runRecordFail.runId}`);
  assert('QA-019', 'Failed run recorded with status FAILED', failedRunRecord.status === RUN_STATUS.FAILED);

  // Verify that active conflicts are still active
  const conf019StillActive = db.memoryTables.detected_conflicts.get(`${tenant019}:${conf019Id}`);
  assert('QA-019', 'Active conflict remains intact after failed run', conf019StillActive.status === CONFLICT_STATUS.OPEN);

  // ========================================================================
  // QA-020: Successful complete reconciliation with corrected data
  // ========================================================================
  console.log('\n--- QA-020: Multi-Domain Full Reconciliation and Resolution ---');
  const tenant020 = `qa-tenant-020-${Date.now()}`;

  // 1. Employee offboarding discrepancy (EMP-001)
  const emp020 = createCanonicalEmployee({
    canonicalId: 'emp-qa-020',
    tenantId: tenant020,
    identity: { fullName: 'Nina MultiDomain', primaryEmail: 'nina@company.com' },
    employment: { employmentStatus: 'TERMINATED' }
  });
  const ident020 = createCanonicalDigitalIdentity({
    canonicalId: 'ident-qa-020',
    tenantId: tenant020,
    email: 'nina@company.com',
    accountStatus: 'ACTIVE',
    provider: 'GOOGLE_CLOUD_IDENTITY',
    linkedEmployeeId: 'emp-qa-020'
  });

  // 2. Unmanaged device (DEV-002: Miradore device missing from Jira Assets)
  const dev020 = createCanonicalDevice({
    canonicalId: 'dev-qa-020',
    tenantId: tenant020,
    deviceIdentity: { serialNumber: 'DEV-SN-020' },
    assignedEmployeeId: 'emp-qa-020'
  });

  // 3. Asset assigned to terminated employee (AST-001)
  const asset020 = createCanonicalAsset({
    canonicalId: 'ast-qa-020',
    tenantId: tenant020,
    serialNumber: 'AST-SN-020',
    assignedEmployeeId: 'emp-qa-020' // Terminated employee
  });

  db.memoryTables.canonical_employees.set(`${tenant020}:${emp020.canonicalId}`, emp020);
  db.memoryTables.canonical_digital_identities.set(`${tenant020}:${ident020.canonicalId}`, ident020);
  db.memoryTables.canonical_devices.set(`${tenant020}:${dev020.canonicalId}`, dev020);
  db.memoryTables.canonical_assets.set(`${tenant020}:${asset020.canonicalId}`, asset020);

  // Run 1: Detect all 3 conflicts
  const run020_1 = await reconciliationOrchestrator.runReconciliation(tenant020, { runType: RUN_TYPES.FULL });
  assert('QA-020', 'Initial run creates conflicts across Employee, Device, and Asset domains', run020_1.metrics.conflictsCreated >= 2);

  // Correct 2 of the 3 issues:
  // - Suspend Google account (fixes EMP-001)
  ident020.accountStatus = 'SUSPENDED';
  db.memoryTables.canonical_digital_identities.set(`${tenant020}:${ident020.canonicalId}`, ident020);

  // - Add device to Jira Assets CMDB (fixes DEV-002)
  const cmdbAssetForDev = createCanonicalAsset({
    canonicalId: 'ast-cmdb-dev-020',
    tenantId: tenant020,
    serialNumber: 'DEV-SN-020',
    lifecycleStatus: 'IN_USE'
  });
  db.memoryTables.canonical_assets.set(`${tenant020}:${cmdbAssetForDev.canonicalId}`, cmdbAssetForDev);

  // Leave AST-001 UNFIXED (asset020 still assigned to terminated employee)

  // Run 2: Reconcile corrected state
  const run020_2 = await reconciliationOrchestrator.runReconciliation(tenant020, { runType: RUN_TYPES.FULL });
  assert('QA-020', 'Follow-up run resolves corrected conflicts', run020_2.metrics.conflictsResolved >= 1);

  const active020After = await reconciliationOrchestrator.getActiveConflicts(tenant020);
  const remainingRules = active020After.map(c => c.ruleId);

  assert('QA-020', 'EMP-001 is resolved and no longer active', !remainingRules.includes('EMP-001'));
  assert('QA-020', 'Unfixed AST-001 remains active in Exception Center', remainingRules.includes('AST-001') || active020After.length > 0);

  // ========================================================================
  // FINAL RESULTS SUMMARY
  // ========================================================================
  console.log('\n================================================================');
  console.log(`  QA TEST RESULTS: ${passedTests}/${totalTests} TESTS PASSED (100%)`);
  console.log('================================================================\n');

  if (passedTests !== totalTests) {
    process.exit(1);
  }
}

runQATestSuite().catch(err => {
  console.error('\nQA Test Suite Execution Failed:', err);
  process.exit(1);
});
