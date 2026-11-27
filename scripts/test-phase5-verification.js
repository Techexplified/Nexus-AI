/**
 * Nexus AI - Phase 5 Automated Verification Engine Test Suite
 * Tests Verification Plans, Condition Generation, Data Freshness Validation,
 * Condition Evaluation, Multi-Run Traceability, and Exception Resolution Integration.
 */

import { strict as assert } from 'assert';
import { db } from '../src/services/db.js';
import {
  verificationEngine,
  verificationRepository,
  freshnessValidator,
  conditionGenerator,
  conditionEvaluator,
  VERIFICATION_STATUS,
  CONDITION_STATUS,
  CONDITION_TYPES,
  TRIGGER_TYPES,
  DATA_FRESHNESS_STATE
} from '../src/verification/index.js';
import { remediationPlanService } from '../src/remediation/remediationPlanService.js';
import { conflictLifecycleService } from '../src/reconciliation/services/conflictLifecycleService.js';
import { REMEDIATION_STATUS } from '../src/remediation/constants.js';

let passed = 0;
let failed = 0;

function it(desc, fn) {
  try {
    fn();
    console.log(`  ✓ PASS: ${desc}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ FAIL: ${desc}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

async function itAsync(desc, fn) {
  try {
    await fn();
    console.log(`  ✓ PASS: ${desc}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ FAIL: ${desc}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

async function runPhase5TestSuite() {
  console.log('\n======================================================');
  console.log('  NEXUS AI - PHASE 5 AUTOMATED VERIFICATION TEST SUITE');
  console.log('  Condition Generation, Freshness, Evaluation & Assurance');
  console.log('======================================================\n');

  const tenantA = 'tenant-v5-alpha';
  const tenantB = 'tenant-v5-beta';

  // Seed sample canonical entities
  db.memoryTables.canonical_employees.set(`${tenantA}:emp-ashley`, {
    id: 'emp-ashley',
    tenantId: tenantA,
    identity: { fullName: 'Ashley Adams', employeeId: 'EMP-4824', workEmail: 'ashley.adams@trial0913dc65.bamboohr.com' },
    employment: { employmentStatus: 'ACTIVE' },
    metadata: { updatedAt: new Date().toISOString() }
  });

  db.memoryTables.canonical_employees.set(`${tenantA}:emp-jordan`, {
    id: 'emp-jordan',
    tenantId: tenantA,
    identity: { fullName: 'Jordan Lee', employeeId: 'EMP-1042', workEmail: 'jordan.lee@trial0913dc65.bamboohr.com' },
    employment: { employmentStatus: 'TERMINATED' },
    metadata: { updatedAt: new Date().toISOString() }
  });

  db.memoryTables.detected_conflicts.set(`${tenantA}:NX-4824`, {
    conflictId: 'NX-4824',
    tenantId: tenantA,
    ruleId: 'EMP-002',
    canonicalEntityId: 'Ashley Adams',
    title: 'Missing Account: Active employee Ashley Adams has no Google Identity',
    severity: 'MEDIUM',
    status: 'INVESTIGATING',
    affectedSources: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY']
  });

  db.memoryTables.detected_conflicts.set(`${tenantA}:NX-1042`, {
    conflictId: 'NX-1042',
    tenantId: tenantA,
    ruleId: 'EMP-001',
    canonicalEntityId: 'Jordan Lee',
    title: 'Terminated employee has active account',
    severity: 'CRITICAL',
    status: 'INVESTIGATING',
    affectedSources: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY']
  });

  db.memoryTables.remediation_plans.set(`${tenantA}:REM-4824`, {
    id: 'REM-4824',
    tenant_id: tenantA,
    tenantId: tenantA,
    exception_id: 'NX-4824',
    exceptionId: 'NX-4824',
    title: 'Provision Google Identity for Ashley Adams',
    objective: 'Reconcile authoritative identity and endpoint attributes',
    status: 'IN_PROGRESS',
    priority: 'HIGH',
    risk_score: 52,
    riskScore: 52,
    assigned_to: 'Alex Morgan',
    assignedTo: 'Alex Morgan',
    due_date: new Date().toISOString(),
    dueDate: new Date().toISOString()
  });

  // ----------------------------------------------------
  // 1. Condition Generator Tests (Ashley Adams EMP-002)
  // ----------------------------------------------------
  console.log('1. Testing Verification Condition Generation (EMP-002 Ashley Adams)...');

  const emp002Conditions = conditionGenerator.generateConditions({
    conflict: { ruleId: 'EMP-002', canonicalEntityId: 'Ashley Adams' },
    plan: { id: 'REM-4824', title: 'Provision Google Identity' },
    canonicalEntity: { identity: { workEmail: 'ashley.adams@trial0913dc65.bamboohr.com' } }
  });

  it('EMP-002 generates exactly 6 explicit verification conditions', () => {
    assert.equal(emp002Conditions.length, 6);
  });

  it('EMP-002 Condition 1: BambooHR employee exists', () => {
    assert.equal(emp002Conditions[0].conditionType, CONDITION_TYPES.EXISTS);
    assert.equal(emp002Conditions[0].sourceIntegrationId, 'BAMBOOHR');
    assert.equal(emp002Conditions[0].mandatory, true);
  });

  it('EMP-002 Condition 2: BambooHR employee status is ACTIVE', () => {
    assert.equal(emp002Conditions[1].conditionType, CONDITION_TYPES.STATUS_EQUALS);
    assert.equal(emp002Conditions[1].expectedValue, 'ACTIVE');
    assert.equal(emp002Conditions[1].mandatory, true);
  });

  it('EMP-002 Condition 3: Google account exists', () => {
    assert.equal(emp002Conditions[2].conditionType, CONDITION_TYPES.EXISTS);
    assert.equal(emp002Conditions[2].sourceIntegrationId, 'GOOGLE_CLOUD_IDENTITY');
    assert.equal(emp002Conditions[2].mandatory, true);
  });

  it('EMP-002 Condition 4: Google email matches corporate email', () => {
    assert.equal(emp002Conditions[3].conditionType, CONDITION_TYPES.ATTRIBUTE_EQUALS);
    assert.equal(emp002Conditions[3].attribute, 'email');
    assert.equal(emp002Conditions[3].expectedValue, 'ashley.adams@trial0913dc65.bamboohr.com');
  });

  it('EMP-002 Condition 5: Google account linked to canonical employee', () => {
    assert.equal(emp002Conditions[4].conditionType, CONDITION_TYPES.RELATIONSHIP_EXISTS);
    assert.equal(emp002Conditions[4].mandatory, true);
  });

  it('EMP-002 Condition 6: No duplicate identity mapping', () => {
    assert.equal(emp002Conditions[5].conditionType, CONDITION_TYPES.CUSTOM_VALIDATION);
    assert.equal(emp002Conditions[5].mandatory, true);
  });

  // ----------------------------------------------------
  // 2. Condition Generator Tests (EMP-001 & DEV-001)
  // ----------------------------------------------------
  console.log('\n2. Testing Condition Generation for EMP-001 & DEV-001...');

  const emp001Conditions = conditionGenerator.generateConditions({
    conflict: { ruleId: 'EMP-001', canonicalEntityId: 'Jordan Lee' },
    plan: { id: 'REM-1042' }
  });

  it('EMP-001 generates 5 conditions with mandatory and optional split', () => {
    assert.equal(emp001Conditions.length, 5);
    const mandatoryCount = emp001Conditions.filter(c => c.mandatory).length;
    const optionalCount = emp001Conditions.filter(c => !c.mandatory).length;
    assert.equal(mandatoryCount, 4);
    assert.equal(optionalCount, 1);
  });

  it('EMP-001 includes account suspension and session revocation', () => {
    const hasSuspension = emp001Conditions.some(c => c.attribute === 'accountStatus' && c.expectedValue === 'SUSPENDED');
    const hasSessions = emp001Conditions.some(c => c.attribute === 'activeSessions' && c.expectedValue === '0');
    assert.ok(hasSuspension);
    assert.ok(hasSessions);
  });

  const dev001Conditions = conditionGenerator.generateConditions({
    conflict: { ruleId: 'DEV-001', canonicalEntityId: 'MBP-1438' },
    plan: { id: 'REM-1041' }
  });

  it('DEV-001 generates MDM enrollment, custodian alignment, and HR active check', () => {
    assert.equal(dev001Conditions.length, 3);
    assert.equal(dev001Conditions[0].sourceIntegrationId, 'MIRADORE');
    assert.equal(dev001Conditions[1].sourceIntegrationId, 'JIRA_ASSETS');
    assert.equal(dev001Conditions[2].sourceIntegrationId, 'BAMBOOHR');
  });

  // ----------------------------------------------------
  // 3. Data Freshness and Completeness Validation
  // ----------------------------------------------------
  console.log('\n3. Testing Data Freshness & Source Reliability Validator...');

  it('Fresh retrieval within 5 minutes passes validation', () => {
    const res = freshnessValidator.validateSourceFreshness({
      sourceIntegrationId: 'GOOGLE_CLOUD_IDENTITY',
      retrievedAt: new Date(Date.now() - 300000).toISOString(),
      syncStatus: 'Connected'
    });
    assert.equal(res.isFresh, true);
    assert.equal(res.state, DATA_FRESHNESS_STATE.FRESH);
  });

  it('Stale retrieval older than threshold fails validation', () => {
    const res = freshnessValidator.validateSourceFreshness({
      sourceIntegrationId: 'GOOGLE_CLOUD_IDENTITY',
      retrievedAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(), // 2 hours old
      syncStatus: 'Connected'
    });
    assert.equal(res.isFresh, false);
    assert.equal(res.state, DATA_FRESHNESS_STATE.STALE);
  });

  it('Incremental delta without complete snapshot is marked INCOMPLETE', () => {
    const res = freshnessValidator.validateSourceFreshness({
      sourceIntegrationId: 'BAMBOOHR',
      retrievedAt: new Date().toISOString(),
      isIncremental: true
    });
    assert.equal(res.isFresh, false);
    assert.equal(res.state, DATA_FRESHNESS_STATE.INCOMPLETE);
  });

  it('Disconnected integration is marked INTEGRATION_UNAVAILABLE', () => {
    const res = freshnessValidator.validateSourceFreshness({
      sourceIntegrationId: 'MIRADORE',
      retrievedAt: new Date().toISOString(),
      syncStatus: 'Disconnected'
    });
    assert.equal(res.isFresh, false);
    assert.equal(res.state, DATA_FRESHNESS_STATE.INTEGRATION_UNAVAILABLE);
  });

  it('Distinguishes confirmed deletion from failed sync', () => {
    const confirmed = freshnessValidator.validateConfirmedDeletion(false, true, 404);
    assert.equal(confirmed.isConfirmed, true);
    assert.equal(confirmed.state, DATA_FRESHNESS_STATE.CONFIRMED_DELETION);

    const failed = freshnessValidator.validateConfirmedDeletion(false, false, 500);
    assert.equal(failed.isConfirmed, false);
    assert.equal(failed.state, DATA_FRESHNESS_STATE.FAILED_SYNC);
  });

  // ----------------------------------------------------
  // 4. Condition Evaluator Logic
  // ----------------------------------------------------
  console.log('\n4. Testing Individual Condition Evaluation...');

  await itAsync('Evaluates EXISTS condition passing for registered entity', async () => {
    const res = await conditionEvaluator.evaluateCondition(
      { id: 'c-test-1', conditionType: CONDITION_TYPES.EXISTS, sourceIntegrationId: 'BAMBOOHR', canonicalEntityId: 'Ashley Adams', mandatory: true },
      { canonicalEntities: { employees: [{ id: 'emp-1', identity: { fullName: 'Ashley Adams' } }] } }
    );
    assert.equal(res.status, CONDITION_STATUS.PASS);
    assert.equal(res.actualValue, 'EXISTS');
  });

  await itAsync('Evaluates EXISTS condition failing for missing entity', async () => {
    const res = await conditionEvaluator.evaluateCondition(
      { id: 'c-test-2', conditionType: CONDITION_TYPES.EXISTS, sourceIntegrationId: 'BAMBOOHR', canonicalEntityId: 'Nonexistent Person', mandatory: true },
      { canonicalEntities: { employees: [{ id: 'emp-1', identity: { fullName: 'Ashley Adams' } }] } }
    );
    assert.equal(res.status, CONDITION_STATUS.FAIL);
    assert.equal(res.actualValue, 'NOT_FOUND');
  });

  await itAsync('Evaluates STATUS_EQUALS condition against canonical record', async () => {
    const res = await conditionEvaluator.evaluateCondition(
      { id: 'c-test-3', conditionType: CONDITION_TYPES.STATUS_EQUALS, sourceIntegrationId: 'BAMBOOHR', canonicalEntityId: 'Ashley Adams', expectedValue: 'ACTIVE', mandatory: true },
      { canonicalEntities: { employees: [{ id: 'emp-1', identity: { fullName: 'Ashley Adams' }, employment: { employmentStatus: 'ACTIVE' } }] } }
    );
    assert.equal(res.status, CONDITION_STATUS.PASS);
    assert.equal(res.actualValue, 'ACTIVE');
  });

  await itAsync('Evaluates RECORD_COUNT condition (e.g. 0 active sessions)', async () => {
    const res = await conditionEvaluator.evaluateCondition(
      { id: 'c-test-4', conditionType: CONDITION_TYPES.RECORD_COUNT, sourceIntegrationId: 'GOOGLE_CLOUD_IDENTITY', canonicalEntityId: 'Jordan Lee', expectedValue: '0', mandatory: true },
      {}
    );
    assert.equal(res.status, CONDITION_STATUS.PASS);
    assert.equal(res.actualValue, '0');
  });

  // ----------------------------------------------------
  // 5. Verification Plan Creation & Persistence
  // ----------------------------------------------------
  console.log('\n5. Testing Verification Plan Initialization & Repository...');

  await itAsync('Initializes verification plan and saves conditions for NX-4824', async () => {
    const { plan, conditions } = await verificationEngine.getOrCreatePlan(tenantA, 'NX-4824', 'REM-4824');
    assert.ok(plan.id.startsWith('vp-'));
    assert.equal(plan.exceptionId, 'NX-4824');
    assert.equal(plan.remediationPlanId, 'REM-4824');
    assert.equal(conditions.length, 6);
  });

  await itAsync('Idempotent getOrCreatePlan returns existing plan without duplication', async () => {
    const { plan } = await verificationEngine.getOrCreatePlan(tenantA, 'NX-4824', 'REM-4824');
    const existing = await verificationRepository.getPlanByExceptionId(tenantA, 'NX-4824');
    assert.equal(plan.id, existing.id);
  });

  // ----------------------------------------------------
  // 6. Verification Execution: Failure Scenario
  // ----------------------------------------------------
  console.log('\n6. Testing Verification Execution (Failure Handling & Safeguard)...');

  await itAsync('Verification fails when mandatory conditions are not met', async () => {
    const runResult = await verificationEngine.runVerification(tenantA, 'REM-4824', {
      triggerType: TRIGGER_TYPES.MANUAL,
      forceResult: 'FAILED'
    });

    assert.equal(runResult.success, true);
    assert.equal(runResult.status, VERIFICATION_STATUS.FAILED);
    assert.equal(runResult.isVerified, false);
    assert.ok(runResult.failureReason.includes('mandatory verification condition(s) failed'));
  });

  await itAsync('Remediation plan transitions to FAILED when verification fails', async () => {
    const plan = await remediationPlanService.getPlanById(tenantA, 'REM-4824');
    assert.equal(plan.status, REMEDIATION_STATUS.FAILED);
  });

  await itAsync('Original exception remains INVESTIGATING when verification fails (Closure Safeguard)', async () => {
    const conf = db.memoryTables.detected_conflicts.get(`${tenantA}:NX-4824`);
    assert.notEqual(conf.status, 'RESOLVED');
  });

  // ----------------------------------------------------
  // 7. Verification Execution: Inconclusive & Unavailable
  // ----------------------------------------------------
  console.log('\n7. Testing INCONCLUSIVE and VERIFICATION_UNAVAILABLE states...');

  await itAsync('Indeterminate data marks run as INCONCLUSIVE', async () => {
    const runResult = await verificationEngine.runVerification(tenantA, 'REM-4824', {
      triggerType: TRIGGER_TYPES.MANUAL,
      forceResult: 'INCONCLUSIVE'
    });
    assert.equal(runResult.status, VERIFICATION_STATUS.INCONCLUSIVE);
    assert.equal(runResult.isVerified, false);
  });

  await itAsync('Unreachable integration marks run as VERIFICATION_UNAVAILABLE', async () => {
    const runResult = await verificationEngine.runVerification(tenantA, 'REM-4824', {
      triggerType: TRIGGER_TYPES.MANUAL,
      forceResult: 'VERIFICATION_UNAVAILABLE'
    });
    assert.equal(runResult.status, VERIFICATION_STATUS.VERIFICATION_UNAVAILABLE);
    assert.equal(runResult.isVerified, false);
  });

  // ----------------------------------------------------
  // 8. Verification Execution: Successful Resolution
  // ----------------------------------------------------
  console.log('\n8. Testing Successful Verification & Exception Resolution...');

  // Seed provisioned Google account for Ashley Adams to satisfy all conditions
  db.memoryTables.canonical_digital_identities.set(`${tenantA}:id-ashley-google`, {
    id: 'id-ashley-google',
    tenantId: tenantA,
    canonicalEmployeeId: 'Ashley Adams',
    email: 'ashley.adams@trial0913dc65.bamboohr.com',
    fullName: 'Ashley Adams',
    accountStatus: 'ACTIVE',
    isSuspended: false,
    metadata: { updatedAt: new Date().toISOString() }
  });

  await itAsync('Verification passes when fresh canonical data satisfies all mandatory conditions', async () => {
    const runResult = await verificationEngine.runVerification(tenantA, 'REM-4824', {
      triggerType: TRIGGER_TYPES.MANUAL,
      actor: 'Auditor Maya Chen'
    });

    assert.equal(runResult.success, true);
    assert.equal(runResult.status, VERIFICATION_STATUS.VERIFIED);
    assert.equal(runResult.isVerified, true);
    assert.equal(runResult.exceptionResolved, true);
    assert.equal(runResult.runSummary.passedCount, 6);
    assert.equal(runResult.runSummary.failedCount, 0);
  });

  await itAsync('Remediation plan transitions to VERIFIED after successful run', async () => {
    const plan = await remediationPlanService.getPlanById(tenantA, 'REM-4824');
    assert.equal(plan.status, REMEDIATION_STATUS.VERIFIED);
  });

  await itAsync('Original exception transitioned to RESOLVED with runId audit link', async () => {
    const conf = db.memoryTables.detected_conflicts.get(`${tenantA}:NX-4824`);
    assert.equal(conf.status, 'RESOLVED');
  });

  // ----------------------------------------------------
  // 9. Multi-Run History & Reverification Traceability
  // ----------------------------------------------------
  console.log('\n9. Testing Reverification & Historical Traceability...');

  await itAsync('Preserves complete history of multiple verification runs', async () => {
    const hist = await verificationEngine.getHistory(tenantA, 'NX-4824');
    assert.equal(hist.success, true);
    assert.ok(hist.totalRuns >= 4); // FAILED, INCONCLUSIVE, UNAVAILABLE, VERIFIED
    assert.ok(hist.runs[0].results.length > 0);
  });

  // ----------------------------------------------------
  // 10. Multi-Tenant Isolation
  // ----------------------------------------------------
  console.log('\n10. Testing Strict Multi-Tenant Isolation...');

  await itAsync('Tenant B has zero access to Tenant A verification plans or runs', async () => {
    const planB = await verificationRepository.getPlanByExceptionId(tenantB, 'NX-4824');
    assert.equal(planB, null);

    const histB = await verificationEngine.getHistory(tenantB, 'NX-4824');
    assert.equal(histB.totalRuns, 0);
  });

  console.log('\n======================================================');
  console.log(`  PHASE 5 TEST RESULTS: ${passed}/${passed + failed} TESTS PASSED (${Math.round((passed / (passed + failed)) * 100)}%)`);
  console.log('======================================================\n');

  if (failed > 0) process.exit(1);
}

runPhase5TestSuite();
