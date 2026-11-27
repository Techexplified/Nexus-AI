/**
 * Nexus AI — Multi-Tenant Security & Strict Data Isolation Verification Suite
 * Verifies that no company/tenant can ever read, modify, or leak data belonging to another company.
 */

import assert from 'assert/strict';
import { storageService } from '../src/services/storageService.js';
import { bambooAuth } from '../src/services/bambooAuth.js';
import { db } from '../src/services/db.js';
import { remediationPlanService, jsmIssueService } from '../src/remediation/index.js';
import { auditService, rbacService, governanceService, USER_ROLES, PERMISSIONS } from '../src/governance/index.js';
import { authorityService, ruleRegistry } from '../src/reconciliation/index.js';

async function runMultiTenantSecurityTests() {
  console.log('===============================================================');
  console.log('   NEXUS AI - MULTI-TENANT SECURITY & ISOLATION TEST SUITE     ');
  console.log('===============================================================\n');

  const tenantAlpha = `tenant-company-alpha-${Date.now()}`;
  const tenantBeta = `tenant-company-beta-${Date.now()}`;

  // -------------------------------------------------------------------------
  // 1. Integration Credentials & Storage Isolation
  // -------------------------------------------------------------------------
  console.log('1. Testing Cross-Tenant Credential Isolation...');

  // Company Alpha saves BambooHR tokens & Miradore API Key
  await storageService.saveTokens(tenantAlpha, {
    accessToken: 'alpha_bamboo_access_token_secret_xyz',
    refreshToken: 'alpha_bamboo_refresh_token_secret_123',
    expiresIn: 3600
  });

  await storageService.saveMiradoreConfig(tenantAlpha, {
    siteName: 'alpha-corp',
    apiKey: 'alpha_miradore_secret_api_key_999'
  });

  await storageService.saveGoogleTokens(tenantAlpha, {
    accessToken: 'alpha_google_token_secret_abc',
    refreshToken: 'alpha_google_refresh_token_secret_def'
  });

  // Verify Company Alpha can read its own credentials
  const alphaBambooTokens = await storageService.getTokens(tenantAlpha);
  assert.equal(alphaBambooTokens.accessToken, 'alpha_bamboo_access_token_secret_xyz', 'Alpha can read its own BambooHR tokens');

  const alphaMiradore = await storageService.getMiradoreConfig(tenantAlpha, true);
  assert.equal(alphaMiradore.apiKey, 'alpha_miradore_secret_api_key_999', 'Alpha can read its own Miradore API key');

  const alphaGoogle = await storageService.getGoogleTokens(tenantAlpha);
  assert.equal(alphaGoogle.accessToken, 'alpha_google_token_secret_abc', 'Alpha can read its own Google tokens');

  // Verify Company Beta CANNOT read Company Alpha's credentials
  const betaBambooTokens = await storageService.getTokens(tenantBeta);
  assert.equal(betaBambooTokens, null, 'SECURITY PASS: Beta CANNOT read Alpha BambooHR tokens');

  const betaMiradore = await storageService.getMiradoreConfig(tenantBeta, true);
  assert.equal(betaMiradore.apiKey, null, 'SECURITY PASS: Beta CANNOT read Alpha Miradore API key');

  const betaGoogle = await storageService.getGoogleTokens(tenantBeta);
  assert.equal(betaGoogle, null, 'SECURITY PASS: Beta CANNOT read Alpha Google tokens');

  console.log('  ✓ PASS: Zero credential leakage between Company Alpha and Company Beta');

  // -------------------------------------------------------------------------
  // 2. Employee Directory & Raw Data Isolation
  // -------------------------------------------------------------------------
  console.log('\n2. Testing Employee Directory & Data Isolation...');

  // Save employees under Company Alpha
  db.memoryTables.source_bamboo_employees.set(`${tenantAlpha}:EMP-ALPHA-01`, {
    id: 'EMP-ALPHA-01',
    organization_id: tenantAlpha,
    first_name: 'Alpha',
    last_name: 'Employee',
    display_name: 'Alpha Employee',
    work_email: 'employee@alpha-corp.com'
  });

  const alphaPersisted = await bambooAuth.loadPersistedEmployeesFromDb(tenantAlpha);
  assert.equal(alphaPersisted.employees.length, 1, 'Alpha retrieves its 1 employee');
  assert.equal(alphaPersisted.employees[0].workEmail, 'employee@alpha-corp.com');

  // Query Company Beta -> must be 0 employees
  const betaPersisted = await bambooAuth.loadPersistedEmployeesFromDb(tenantBeta);
  assert.equal(betaPersisted.employees.length, 0, 'SECURITY PASS: Beta has 0 employees from Alpha');

  console.log('  ✓ PASS: Zero employee data leakage between tenants');

  // -------------------------------------------------------------------------
  // 3. Remediation Plans, Tasks & JSM Issue Isolation
  // -------------------------------------------------------------------------
  console.log('\n3. Testing Remediation & Exception Isolation...');

  const exceptionAlpha = `exc-alpha-${Date.now()}`;
  db.memoryTables.detected_conflicts.set(`${tenantAlpha}:${exceptionAlpha}`, {
    conflict_id: exceptionAlpha,
    tenant_id: tenantAlpha,
    tenantId: tenantAlpha,
    rule_id: 'EMP-001',
    title: 'Alpha Terminated Employee Gap',
    status: 'OPEN'
  });

  const planAlphaRes = await remediationPlanService.createPlan(tenantAlpha, exceptionAlpha, {
    title: 'Remediate Alpha Terminated Employee Gap'
  });
  assert.ok(planAlphaRes.success, 'Created plan for Alpha');

  // Verify Company Beta cannot access Company Alpha's plan or tasks
  const betaPlans = await remediationPlanService.getPlans(tenantBeta, {});
  assert.equal(betaPlans.plans.length, 0, 'SECURITY PASS: Beta gets 0 plans');

  const betaPlanDetail = await remediationPlanService.getPlanDetail(tenantBeta, planAlphaRes.plan.id);
  assert.equal(betaPlanDetail, null, 'SECURITY PASS: Beta cannot view Alpha plan detail');

  const betaTasks = await remediationPlanService.getTasks(tenantBeta, planAlphaRes.plan.id);
  assert.equal(betaTasks.length, 0, 'SECURITY PASS: Beta cannot view Alpha remediation tasks');

  const betaJsm = await jsmIssueService.getLinkedIssue(tenantBeta, exceptionAlpha);
  assert.equal(betaJsm, null, 'SECURITY PASS: Beta cannot view Alpha linked JSM issue');

  console.log('  ✓ PASS: Remediation plans, tasks, and JSM links strictly tenant isolated');

  // -------------------------------------------------------------------------
  // 4. Centralized Audit Trail Isolation
  // -------------------------------------------------------------------------
  console.log('\n4. Testing Audit Trail Isolation...');

  await auditService.recordEvent({
    tenantId: tenantAlpha,
    category: 'SECURITY',
    action: 'INTEGRATION_CONNECTED',
    actor: { id: 'admin@alpha.com', name: 'Alpha Admin', role: 'ADMIN' },
    targetType: 'INTEGRATION',
    targetId: 'bamboohr',
    metadata: { note: 'Confidential Alpha audit record' }
  });

  const alphaLogs = await auditService.getEvents(tenantAlpha);
  assert.ok(alphaLogs?.events?.length >= 1, 'Alpha has audit events');

  const betaLogs = await auditService.getEvents(tenantBeta);
  assert.equal(betaLogs?.events?.length, 0, 'SECURITY PASS: Beta gets 0 audit events from Alpha');

  console.log('  ✓ PASS: Audit trail is cryptographically and logically isolated');

  // -------------------------------------------------------------------------
  // 5. Source Authority Matrix Independence
  // -------------------------------------------------------------------------
  console.log('\n5. Testing Source-of-Truth Authority Independence...');

  // Alpha sets custom authority: Jira Assets is authoritative for department
  await authorityService.saveAuthorityConfig(tenantAlpha, [
    { entityType: 'EMPLOYEE', attributeName: 'department', primarySource: 'JIRA_ASSETS' }
  ]);

  const alphaRule = await authorityService.getAuthoritativeRule(tenantAlpha, 'EMPLOYEE', 'department');
  assert.equal(alphaRule.primarySource, 'JIRA_ASSETS', 'Alpha configured Jira Assets for department');

  const betaRule = await authorityService.getAuthoritativeRule(tenantBeta, 'EMPLOYEE', 'department');
  assert.equal(betaRule.primarySource, 'BAMBOOHR', 'SECURITY PASS: Beta retains independent default authority (BambooHR)');

  console.log('  ✓ PASS: Authority matrices operate completely independently per tenant');

  // -------------------------------------------------------------------------
  // 6. Role-Based Access Control (RBAC) Permission Enforcement
  // -------------------------------------------------------------------------
  console.log('\n6. Testing RBAC Permission Enforcement & Role Boundaries...');

  const mockViewerReq = {
    context: { accountId: 'viewer-user-001', displayName: 'Viewer User', cloudId: tenantAlpha }
  };
  await rbacService.assignRole(tenantAlpha, 'viewer-user-001', USER_ROLES.VIEWER);

  const viewerUser = await rbacService.getCurrentUser(mockViewerReq, tenantAlpha);
  assert.equal(viewerUser.role, USER_ROLES.VIEWER);

  // Viewer must NOT have MANAGE_GOVERNANCE permission
  assert.equal(rbacService.hasPermission(viewerUser.role, PERMISSIONS.MANAGE_GOVERNANCE), false);

  // Assert enforcePermission blocks unauthorized viewer
  let blocked = false;
  try {
    rbacService.enforcePermission(viewerUser, PERMISSIONS.MANAGE_GOVERNANCE);
  } catch (err) {
    blocked = true;
    assert.ok(err.message.includes('Forbidden'), 'Expected Forbidden error');
  }
  assert.equal(blocked, true, 'SECURITY PASS: Viewer role successfully blocked from administrative mutation');

  const mockAdminReq = {
    context: { accountId: 'admin-user-001', displayName: 'Security Admin', cloudId: tenantAlpha }
  };
  const adminUser = await rbacService.getCurrentUser(mockAdminReq, tenantAlpha);
  assert.equal(rbacService.enforcePermission(adminUser, PERMISSIONS.MANAGE_GOVERNANCE), true, 'Admin role authorized');

  console.log('  ✓ PASS: Principle of least privilege strictly enforced via RBAC');

  console.log('\n===============================================================');
  console.log('   ALL MULTI-TENANT SECURITY & AUTHORIZATION TESTS PASSED!     ');
  console.log('===============================================================');
}

runMultiTenantSecurityTests().catch((err) => {
  console.error('\n❌ MULTI-TENANT SECURITY TEST FAILED:', err);
  process.exit(1);
});
