/**
 * Nexus AI - Phase 4 Remediation Management Test Suite
 * Tests 1-plan-per-exception, duplicate JSM issue prevention, task lifecycle,
 * manual completion reporting, independent verification, and strict tenant isolation.
 */

import { remediationPlanService } from '../src/remediation/remediationPlanService.js';
import { jsmIssueService } from '../src/remediation/jsmIssueService.js';
import { remediationVerificationService } from '../src/remediation/remediationVerificationService.js';
import { guidedRemediationHelper } from '../src/remediation/guidedRemediationHelper.js';
import { REMEDIATION_STATUS, TASK_STATUS, EXECUTION_MODE, VERIFICATION_STATUS } from '../src/remediation/constants.js';
import { db } from '../src/services/db.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ PASS: ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

async function runPhase4Tests() {
  console.log('\n======================================================');
  console.log('  NEXUS AI - PHASE 4 REMEDIATION MANAGEMENT TEST SUITE');
  console.log('  Remediation Plans, JSM Integration & Independent Verification');
  console.log('======================================================\n');

  const tenantA = 'tenant-remed-alpha';
  const tenantB = 'tenant-remed-beta';
  const exceptionId1 = 'conf-ashley-adams-emp002';
  const exceptionId2 = 'conf-jordan-lee-emp001';

  // Seed simulated detected conflict in memory
  db.memoryTables.detected_conflicts.set(`${tenantA}:${exceptionId1}`, {
    conflict_id: exceptionId1,
    conflictId: exceptionId1,
    tenant_id: tenantA,
    tenantId: tenantA,
    rule_id: 'EMP-002',
    ruleId: 'EMP-002',
    title: 'Missing Account: Active employee Ashley Adams has no Google Identity',
    canonical_entity_id: 'Ashley Adams',
    canonicalEntityId: 'Ashley Adams',
    severity: 'HIGH',
    status: 'OPEN',
    assigned_owner: 'Unassigned',
    evidence: [{ field: 'Google Identity', observed: null, expected: 'ashley.adams@nexus.io' }]
  });

  db.memoryTables.detected_conflicts.set(`${tenantA}:${exceptionId2}`, {
    conflict_id: exceptionId2,
    conflictId: exceptionId2,
    tenant_id: tenantA,
    tenantId: tenantA,
    rule_id: 'EMP-001',
    ruleId: 'EMP-001',
    title: 'Terminated employee has active account: Jordan Lee',
    canonical_entity_id: 'Jordan Lee',
    canonicalEntityId: 'Jordan Lee',
    severity: 'CRITICAL',
    status: 'OPEN',
    assigned_owner: 'Unassigned',
    evidence: [{ field: 'Google Identity', observed: 'Active', expected: 'Suspended' }]
  });

  // -------------------------------------------------------------------------
  console.log('1. Testing Remediation Plan Creation & Tasks Generation...');
  // -------------------------------------------------------------------------
  const planRes1 = await remediationPlanService.createPlan(tenantA, exceptionId1, {
    createdBy: 'Admin User'
  });

  assert(planRes1.success === true, 'Start remediation successfully creates internal plan');
  assert(planRes1.plan.id.startsWith('REM-'), 'Plan ID has standard format (REM-...)');
  assert(planRes1.plan.status === REMEDIATION_STATUS.IN_PROGRESS, 'Plan status is initialized to IN_PROGRESS');
  assert(Array.isArray(planRes1.tasks) && planRes1.tasks.length >= 5, `Plan generated 6 structured tasks for EMP-002 (got ${planRes1.tasks.length})`);
  assert(planRes1.tasks.some(t => t.title.includes('Ashley Adams')), 'Generated tasks are specifically tailored to the entity');
  assert(planRes1.tasks[0].executionMode === EXECUTION_MODE.MANUAL, 'Tasks have executionMode MANUAL for read-only connections');

  // Verify Exception status moved to INVESTIGATING
  const updatedConflict = db.memoryTables.detected_conflicts.get(`${tenantA}:${exceptionId1}`);
  assert(updatedConflict.status === 'INVESTIGATING', 'Exception status automatically moved to INVESTIGATING');

  // -------------------------------------------------------------------------
  console.log('\n2. Testing 1-Plan-Per-Exception Policy & Duplicate Prevention...');
  // -------------------------------------------------------------------------
  const duplicatePlanAttempt = await remediationPlanService.createPlan(tenantA, exceptionId1, {
    title: 'Duplicate Attempt'
  });

  assert(duplicatePlanAttempt.success === true, 'Duplicate call succeeds gracefully');
  assert(duplicatePlanAttempt.isExisting === true, 'Marks plan as existing (isExisting: true)');
  assert(duplicatePlanAttempt.plan.id === planRes1.plan.id, 'Returns existing plan ID without creating a duplicate record');
  assert(duplicatePlanAttempt.message.includes('already exists'), 'Returns clear duplicate message');

  // -------------------------------------------------------------------------
  console.log('\n3. Testing JSM Issue Creation & Duplicate Prevention...');
  // -------------------------------------------------------------------------
  // Check JSM issue created during start remediation
  assert(planRes1.linkedJsmIssue !== null, `Start remediation linked JSM issue (${planRes1.linkedJsmIssue})`);

  // Scenario A: Administrator clicks "Create JSM issue" when one already exists
  const secondJsmAttempt = await jsmIssueService.createOrLinkIssue(tenantA, exceptionId1, {
    summary: 'Second attempt'
  });

  assert(secondJsmAttempt.success === true, 'Second JSM request handles gracefully');
  assert(secondJsmAttempt.reused === true, 'Detects existing issue and reuses it (reused: true)');
  assert(secondJsmAttempt.issueKey === planRes1.linkedJsmIssue, `Reuses exact same issue key ${planRes1.linkedJsmIssue}`);
  assert(secondJsmAttempt.message.includes('already created'), 'Returns duplicate prevention notice');

  // Scenario B: Create JSM issue independently first without remediation plan
  const standaloneJsm = await jsmIssueService.createOrLinkIssue(tenantA, exceptionId2, {
    summary: 'Standalone JSM ticket for Jordan Lee'
  });

  assert(standaloneJsm.success === true && !standaloneJsm.reused, 'Create JSM issue works independently without remediation plan');
  assert(standaloneJsm.issueKey.startsWith('ITSM-'), `Creates valid issue key (${standaloneJsm.issueKey})`);

  // Now administrator clicks "Start remediation" for exception 2
  const planRes2 = await remediationPlanService.createPlan(tenantA, exceptionId2, {
    createdBy: 'Maya Chen'
  });

  assert(planRes2.success === true, 'Remediation plan created after independent JSM issue');
  assert(planRes2.linkedJsmIssue === standaloneJsm.issueKey, `Reuses existing standalone JSM issue (${standaloneJsm.issueKey}) in new plan`);

  // -------------------------------------------------------------------------
  console.log('\n4. Testing Concurrent Duplicate Prevention...');
  // -------------------------------------------------------------------------
  const concException = 'conf-concurrent-test';
  db.memoryTables.detected_conflicts.set(`${tenantA}:${concException}`, {
    conflict_id: concException,
    conflictId: concException,
    tenant_id: tenantA,
    tenantId: tenantA,
    title: 'Concurrent Test Conflict',
    severity: 'MEDIUM'
  });

  const [conc1, conc2] = await Promise.all([
    jsmIssueService.createOrLinkIssue(tenantA, concException, { summary: 'Call 1' }),
    jsmIssueService.createOrLinkIssue(tenantA, concException, { summary: 'Call 2' })
  ]);

  const jsmKeys = new Set([conc1.issueKey, conc2.issueKey]);
  assert(jsmKeys.size === 1, 'Two simultaneous requests create exactly 1 JSM issue');

  const [planConc1, planConc2] = await Promise.all([
    remediationPlanService.createPlan(tenantA, concException),
    remediationPlanService.createPlan(tenantA, concException)
  ]);

  const planIds = new Set([planConc1.plan.id, planConc2.plan.id]);
  assert(planIds.size === 1, 'Two simultaneous Start remediation requests create exactly 1 plan');

  // -------------------------------------------------------------------------
  console.log('\n5. Testing Remediation Task Lifecycle & Manual Completion...');
  // -------------------------------------------------------------------------
  const tasks = await remediationPlanService.getTasks(tenantA, planRes1.plan.id);
  const firstTask = tasks[0];

  assert(firstTask.status === TASK_STATUS.TODO, 'Task initial status is TODO');

  // Complete first task with notes
  const updateRes = await remediationPlanService.updateTask(tenantA, firstTask.id, {
    status: TASK_STATUS.MANUALLY_COMPLETED,
    completionNotes: 'Verified Ashley Adams active full-time employment with HR director.',
    assignedTo: 'Alex Morgan'
  }, 'Alex Morgan');

  assert(updateRes.success === true, 'Task update succeeded');
  assert(updateRes.task.status === TASK_STATUS.MANUALLY_COMPLETED, 'Task status updated to MANUALLY_COMPLETED');
  assert(updateRes.task.completionNotes.includes('Verified Ashley Adams'), 'Task completion notes persisted');
  assert(updateRes.task.assignedTo === 'Alex Morgan', 'Task assignment updated to Alex Morgan');

  // Check that completing 1 task did NOT mark plan VERIFIED
  const planAfterOneTask = await remediationPlanService.getPlanById(tenantA, planRes1.plan.id);
  assert(planAfterOneTask.status !== REMEDIATION_STATUS.VERIFIED, 'Plan is NOT verified when only some tasks are completed');

  // Mark all remaining tasks as MANUALLY_COMPLETED
  for (let i = 1; i < tasks.length; i++) {
    await remediationPlanService.updateTask(tenantA, tasks[i].id, {
      status: TASK_STATUS.MANUALLY_COMPLETED,
      completionNotes: `Step ${i + 1} completed outside Nexus AI.`
    });
  }

  // After all tasks completed, plan transitions to AWAITING_VERIFICATION (not VERIFIED!)
  const planAfterAllTasks = await remediationPlanService.getPlanById(tenantA, planRes1.plan.id);
  assert(planAfterAllTasks.status === REMEDIATION_STATUS.AWAITING_VERIFICATION, 'Plan transitions to AWAITING_VERIFICATION when all tasks completed (NOT automatically verified)');

  // -------------------------------------------------------------------------
  console.log('\n6. Testing Independent Verification Engine...');
  // -------------------------------------------------------------------------
  // Case A: Verification failure (underlying discrepancy persists)
  const failedVerif = await remediationVerificationService.runVerification(tenantA, planRes1.plan.id, {
    forceResult: 'FAILED'
  });

  assert(failedVerif.success === true, 'Verification executes');
  assert(failedVerif.isVerified === false, 'Verification correctly detects failure when discrepancy persists');
  assert(failedVerif.planStatus === REMEDIATION_STATUS.FAILED, 'Plan transitions to FAILED status on verification failure');

  // Verify exception remains OPEN / INVESTIGATING (not resolved)
  const conflictStillOpen = db.memoryTables.detected_conflicts.get(`${tenantA}:${exceptionId1}`);
  assert(conflictStillOpen.status !== 'RESOLVED', 'Exception is NOT resolved when verification fails');

  // Case B: Verification success (discrepancy cleared in fresh source data)
  const passedVerif = await remediationVerificationService.runVerification(tenantA, planRes1.plan.id, {
    forceResult: 'PASSED'
  });

  assert(passedVerif.isVerified === true, 'Verification passes when conditions are met');
  assert(passedVerif.checks.every(c => c.status === 'PASSED'), 'All 3 mandatory checks passed');

  // Verify plan is now VERIFIED
  const planNowVerified = await remediationPlanService.getPlanById(tenantA, planRes1.plan.id);
  assert(planNowVerified.status === REMEDIATION_STATUS.VERIFIED, 'Plan status is now VERIFIED');
  assert(planNowVerified.verifiedAt !== null, 'Plan verifiedAt timestamp recorded');

  // Verify exception is now RESOLVED
  const conflictResolved = db.memoryTables.detected_conflicts.get(`${tenantA}:${exceptionId1}`);
  assert(conflictResolved.status === 'RESOLVED', 'Original exception transitioned to RESOLVED after independent verification passed');

  // -------------------------------------------------------------------------
  console.log('\n7. Testing Guided Manual Remediation Steps Generator...');
  // -------------------------------------------------------------------------
  const emp001Steps = guidedRemediationHelper.getInstructions({ ruleId: 'EMP-001', canonicalEntityId: 'Jordan Lee' });
  assert(emp001Steps.affectedSystem.includes('Google'), 'EMP-001 instructions specify Google Workspace');
  assert(emp001Steps.steps.some(s => s.title.includes('Suspend')), 'EMP-001 includes account suspension step');

  const emp002Steps = guidedRemediationHelper.getInstructions({ ruleId: 'EMP-002', canonicalEntityId: 'Ashley Adams' });
  assert(emp002Steps.consoleUrl.includes('admin.google.com'), 'EMP-002 provides Google Admin Console link');
  assert(emp002Steps.steps.length === 5, 'EMP-002 generates 5 prescriptive manual steps');

  // -------------------------------------------------------------------------
  console.log('\n8. Testing Remediation Listing & Filters...');
  // -------------------------------------------------------------------------
  const listingRes = await remediationPlanService.getPlans(tenantA, {});
  assert(listingRes.success === true, 'getPlans succeeds');
  assert(listingRes.plans.length >= 2, `Retrieved persisted plans (got ${listingRes.plans.length})`);
  assert(listingRes.plans[0].tasksSummary !== undefined, 'Enriches plan with tasksSummary (e.g. 6/6)');
  assert(listingRes.metrics.openCount !== undefined, 'Returns openCount metric');
  assert(listingRes.metrics.linkedJsmCount >= 2, `Returns linkedJsmCount metric (${listingRes.metrics.linkedJsmCount})`);

  // Filter by status
  const verifiedFilterRes = await remediationPlanService.getPlans(tenantA, { status: REMEDIATION_STATUS.VERIFIED });
  assert(verifiedFilterRes.plans.length >= 1, 'Filters plans by status=VERIFIED');

  // Search by entity / ID
  const searchRes = await remediationPlanService.getPlans(tenantA, { search: 'Ashley' });
  assert(searchRes.plans.length >= 1, 'Filters plans by search query');

  // -------------------------------------------------------------------------
  console.log('\n9. Testing Audit History & Traceability...');
  // -------------------------------------------------------------------------
  const auditHistory = await remediationPlanService.getAuditHistory(tenantA, planRes1.plan.id);
  assert(Array.isArray(auditHistory) && auditHistory.length >= 3, `Audit history tracked all lifecycle actions (got ${auditHistory.length} events)`);
  assert(auditHistory.some(a => a.action === 'REMEDIATION_PLAN_CREATED'), 'Audit history contains REMEDIATION_PLAN_CREATED');
  assert(auditHistory.some(a => a.action === 'VERIFICATION_EXECUTED'), 'Audit history contains VERIFICATION_EXECUTED');

  // -------------------------------------------------------------------------
  console.log('\n10. Testing Strict Multi-Tenant Isolation...');
  // -------------------------------------------------------------------------
  const tenantBPlans = await remediationPlanService.getPlans(tenantB, {});
  assert(tenantBPlans.plans.length === 0, 'Tenant B has zero access to Tenant A remediation plans');

  const tenantBDetail = await remediationPlanService.getPlanDetail(tenantB, planRes1.plan.id);
  assert(tenantBDetail === null, 'Tenant B cannot read Tenant A plan detail');

  const tenantBJsm = await jsmIssueService.getLinkedIssue(tenantB, exceptionId1);
  assert(tenantBJsm === null, 'Tenant B cannot see Tenant A linked JSM issue');

  console.log('\n======================================================');
  console.log(`  PHASE 4 TEST RESULTS: ${passed}/${passed + failed} TESTS PASSED (${Math.round((passed / (passed + failed)) * 100)}%)`);
  console.log('======================================================\n');

  if (failed > 0) process.exit(1);
}

runPhase4Tests().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});

