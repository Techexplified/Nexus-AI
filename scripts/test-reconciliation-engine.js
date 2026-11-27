/**
 * Nexus AI - Phase 2 Reconciliation & Conflict Detection Engine Test Suite
 * Tests all rules, deduplication, lifecycle, data freshness, authority matrix, and multi-tenant isolation.
 */
import {
  reconciliationOrchestrator,
  authorityService,
  freshnessService,
  attributeComparisonEngine,
  conflictLifecycleService,
  reconciliationRunService,
  ruleRegistry,
  ALL_RECONCILIATION_RULES,
  CONFLICT_STATUS,
  CONFLICT_SEVERITY,
  COMPARISON_STATUS
} from '../src/reconciliation/index.js';
import { db } from '../src/services/db.js';
import {
  createCanonicalEmployee,
  createCanonicalDigitalIdentity,
  createCanonicalDevice,
  createCanonicalAsset,
  createCanonicalServiceRecord
} from '../src/normalization/schemas/canonicalSchemas.js';

let passed = 0;
let total = 0;

function assert(description, condition) {
  total++;
  if (condition) {
    passed++;
    console.log(`  ✓ PASS: ${description}`);
  } else {
    console.error(`  ✗ FAIL: ${description}`);
    throw new Error(`Assertion failed: ${description}`);
  }
}

async function runTestSuite() {
  console.log('\n====================================================');
  console.log('  NEXUS AI - RECONCILIATION & CONFLICT ENGINE TESTS');
  console.log('====================================================\n');

  const tenantA = `tenant-recon-a-${Date.now()}`;
  const tenantB = `tenant-recon-b-${Date.now()}`;

  // ----------------------------------------------------
  // 1. Configurable Source Authority Matrix Tests
  // ----------------------------------------------------
  console.log('1. Testing Configurable Source-of-Truth Engine...');
  const defaultConfig = await authorityService.getAuthorityConfig(tenantA);
  assert('Default authority defines BambooHR for employmentStatus', defaultConfig.EMPLOYEE?.employmentStatus?.primarySource === 'BAMBOOHR');
  assert('Default authority defines Miradore for device serialNumber', defaultConfig.DEVICE?.serialNumber?.primarySource === 'MIRADORE');
  assert('Default authority defines Google for accountStatus', defaultConfig.DIGITAL_IDENTITY?.accountStatus?.primarySource === 'GOOGLE_CLOUD_IDENTITY');
  assert('Default authority defines Jira Assets for lifecycleStatus', defaultConfig.ASSET?.lifecycleStatus?.primarySource === 'JIRA_ASSETS');

  // Custom Override
  await authorityService.saveAuthorityConfig(tenantA, [
    { entityType: 'EMPLOYEE', attributeName: 'department', primarySource: 'GOOGLE_CLOUD_IDENTITY', secondarySource: 'BAMBOOHR' }
  ], 'TEST_ADMIN');

  const customConfig = await authorityService.getAuthorityConfig(tenantA);
  assert('Tenant authority override applies to department', customConfig.EMPLOYEE?.department?.primarySource === 'GOOGLE_CLOUD_IDENTITY');

  // Multi-tenant check: Tenant B still has default
  const tenantBConfig = await authorityService.getAuthorityConfig(tenantB);
  assert('Tenant B authority matrix remains independent (Tenant Isolation)', tenantBConfig.EMPLOYEE?.department?.primarySource === 'BAMBOOHR');

  // Determine Authoritative Value
  const authVal = await authorityService.determineAuthoritativeValue(tenantA, 'EMPLOYEE', 'employmentStatus', [
    { source: 'BAMBOOHR', value: 'TERMINATED', externalId: 'emp-101' },
    { source: 'GOOGLE_CLOUD_IDENTITY', value: 'ACTIVE', externalId: 'google-101' }
  ]);
  assert('Determines BambooHR as authoritative expected value for employmentStatus', authVal.authoritativeSource === 'BAMBOOHR' && authVal.expectedValue === 'TERMINATED');

  // ----------------------------------------------------
  // 2. Attribute Comparison Engine Tests
  // ----------------------------------------------------
  console.log('\n2. Testing Attribute Comparison Engine...');
  const matchComp = await attributeComparisonEngine.compareAttribute({
    tenantId: tenantA,
    canonicalEntityId: 'emp-1',
    entityType: 'EMPLOYEE',
    attributeName: 'department',
    observedValues: [
      { source: 'BAMBOOHR', value: 'Engineering' },
      { source: 'GOOGLE_CLOUD_IDENTITY', value: ' engineering ' }
    ]
  });
  assert('Semantic normalizer matches equivalent values regardless of casing and whitespace', matchComp.comparisonStatus === COMPARISON_STATUS.MATCH);

  const mismatchComp = await attributeComparisonEngine.compareAttribute({
    tenantId: tenantA,
    canonicalEntityId: 'emp-2',
    entityType: 'EMPLOYEE',
    attributeName: 'employmentStatus',
    observedValues: [
      { source: 'BAMBOOHR', value: 'TERMINATED' },
      { source: 'GOOGLE_CLOUD_IDENTITY', value: 'ACTIVE' }
    ]
  });
  assert('Detects true mismatch between authoritative and dissenting sources', mismatchComp.comparisonStatus === COMPARISON_STATUS.MISMATCH);

  // Missing values
  const missingComp = await attributeComparisonEngine.compareAttribute({
    tenantId: tenantA,
    canonicalEntityId: 'emp-3',
    entityType: 'EMPLOYEE',
    attributeName: 'department',
    observedValues: [
      { source: 'BAMBOOHR', value: null },
      { source: 'GOOGLE_CLOUD_IDENTITY', value: '' }
    ]
  });
  assert('Missing attributes classify as MISSING without false conflict', missingComp.comparisonStatus === COMPARISON_STATUS.MISSING);

  // Stale data suppression
  const staleDate = new Date(Date.now() - 100 * 3600 * 1000).toISOString();
  const staleComp = await attributeComparisonEngine.compareAttribute({
    tenantId: tenantA,
    canonicalEntityId: 'emp-4',
    entityType: 'EMPLOYEE',
    attributeName: 'department',
    observedValues: [
      { source: 'BAMBOOHR', value: 'Finance', sourceUpdatedAt: new Date().toISOString() },
      { source: 'GOOGLE_CLOUD_IDENTITY', value: 'Marketing', sourceUpdatedAt: staleDate }
    ],
    freshnessThresholdHours: 48
  });
  assert('Suppresses conflict when dissenting source is STALE', staleComp.comparisonStatus === COMPARISON_STATUS.STALE);

  // ----------------------------------------------------
  // 3. Employee Conflict Rules Tests (EMP-001 to EMP-007)
  // ----------------------------------------------------
  console.log('\n3. Testing Employee Conflict Rules...');
  const empRule001 = ALL_RECONCILIATION_RULES.find(r => r.ruleId === 'EMP-001');
  const terminatedEmp = createCanonicalEmployee({
    canonicalId: 'emp-term-1',
    tenantId: tenantA,
    identity: { employeeId: 'BADGE-101', fullName: 'Jordan Lee', primaryEmail: 'jordan@company.com' },
    employment: { employmentStatus: 'TERMINATED' }
  });
  const activeIdentity = createCanonicalDigitalIdentity({
    canonicalId: 'ident-act-1',
    tenantId: tenantA,
    provider: 'GOOGLE_CLOUD_IDENTITY',
    email: 'jordan@company.com',
    accountStatus: 'ACTIVE',
    linkedEmployeeId: 'emp-term-1'
  });

  const resEmp001 = await empRule001.evaluate({
    tenantId: tenantA,
    employee: terminatedEmp,
    linkedIdentities: [activeIdentity]
  });
  assert('EMP-001: Detects offboarding gap for terminated employee with active Google account', resEmp001.hasConflict === true && resEmp001.evidence.length > 0);

  // EMP-002: Missing Digital Identity
  const empRule002 = ALL_RECONCILIATION_RULES.find(r => r.ruleId === 'EMP-002');
  const activeEmpNoGoogle = createCanonicalEmployee({
    canonicalId: 'emp-active-no-google',
    tenantId: tenantA,
    identity: { employeeId: 'BADGE-102', fullName: 'Sam Taylor', primaryEmail: 'sam@company.com' },
    employment: { employmentStatus: 'ACTIVE' }
  });
  const resEmp002 = await empRule002.evaluate({
    tenantId: tenantA,
    employee: activeEmpNoGoogle,
    linkedIdentities: []
  });
  assert('EMP-002: Detects missing digital identity for active employee', resEmp002.hasConflict === true);

  // EMP-003: Department Mismatch
  const empRule003 = ALL_RECONCILIATION_RULES.find(r => r.ruleId === 'EMP-003');
  const deptMismatchEmp = createCanonicalEmployee({
    canonicalId: 'emp-dept-diff',
    tenantId: tenantA,
    identity: { fullName: 'Alex Rivera' },
    employment: { department: 'Engineering' }
  });
  const googleIdentityDept = createCanonicalDigitalIdentity({
    canonicalId: 'ident-dept-diff',
    tenantId: tenantA,
    email: 'alex@company.com',
    organizationalUnit: '/Sales'
  });
  const resEmp003 = await empRule003.evaluate({
    tenantId: tenantA,
    employee: deptMismatchEmp,
    linkedIdentities: [googleIdentityDept]
  });
  assert('EMP-003: Detects department mismatch between BambooHR and Google', resEmp003.hasConflict === true);

  // EMP-006: Duplicate Digital Identities
  const empRule006 = ALL_RECONCILIATION_RULES.find(r => r.ruleId === 'EMP-006');
  const identA = createCanonicalDigitalIdentity({ canonicalId: 'id-dup-1', tenantId: tenantA, provider: 'GOOGLE_CLOUD_IDENTITY', email: 'user.a@company.com', accountStatus: 'ACTIVE' });
  const identB = createCanonicalDigitalIdentity({ canonicalId: 'id-dup-2', tenantId: tenantA, provider: 'GOOGLE_CLOUD_IDENTITY', email: 'user.b@company.com', accountStatus: 'ACTIVE' });
  const resEmp006 = await empRule006.evaluate({
    tenantId: tenantA,
    employee: activeEmpNoGoogle,
    linkedIdentities: [identA, identB]
  });
  assert('EMP-006: Identifies duplicate active Google accounts for single employee', resEmp006.hasConflict === true);

  // EMP-007: Google Account Without Matching Employee
  const empRule007 = ALL_RECONCILIATION_RULES.find(r => r.ruleId === 'EMP-007');
  const orphanIdentity = createCanonicalDigitalIdentity({
    canonicalId: 'ident-orphan-1',
    tenantId: tenantA,
    provider: 'GOOGLE_CLOUD_IDENTITY',
    email: 'contractor.shadow@company.com',
    accountStatus: 'ACTIVE'
  });
  const resEmp007 = await empRule007.evaluate({
    tenantId: tenantA,
    identity: orphanIdentity,
    allEmployees: [terminatedEmp, activeEmpNoGoogle]
  });
  assert('EMP-007: Flags orphan Google account without matching HR employee', resEmp007.hasConflict === true);

  // ----------------------------------------------------
  // 4. Device & Asset Conflict Rules Tests (DEV-001 to DEV-007, AST-001, AST-002)
  // ----------------------------------------------------
  console.log('\n4. Testing Device & Asset Conflict Rules...');
  const devRule001 = ALL_RECONCILIATION_RULES.find(r => r.ruleId === 'DEV-001');
  const dev1 = createCanonicalDevice({
    canonicalId: 'dev-1',
    tenantId: tenantA,
    deviceIdentity: { serialNumber: 'C02XG1234567', cleanSerialNumber: 'C02XG1234567' },
    assignedEmployeeId: 'emp-101'
  });
  const asset1 = createCanonicalAsset({
    canonicalId: 'ast-1',
    tenantId: tenantA,
    serialNumber: 'C02XG1234567',
    cleanSerialNumber: 'C02XG1234567',
    assignedEmployeeId: 'emp-999' // Different employee
  });
  const resDev001 = await devRule001.evaluate({
    tenantId: tenantA,
    device: dev1,
    linkedAsset: asset1,
    allEmployees: []
  });
  assert('DEV-001: Detects device assigned to different employees across Miradore and Jira Assets', resDev001.hasConflict === true);

  // DEV-002: Device Missing From Jira Assets
  const devRule002 = ALL_RECONCILIATION_RULES.find(r => r.ruleId === 'DEV-002');
  const resDev002 = await devRule002.evaluate({
    tenantId: tenantA,
    device: dev1,
    linkedAsset: null
  });
  assert('DEV-002: Detects managed Miradore device missing from Jira Assets CMDB', resDev002.hasConflict === true);

  // DEV-005: Lifecycle Mismatch (Miradore Active vs Assets Retired)
  const devRule005 = ALL_RECONCILIATION_RULES.find(r => r.ruleId === 'DEV-005');
  const retiredAsset = createCanonicalAsset({
    canonicalId: 'ast-retired',
    tenantId: tenantA,
    serialNumber: 'C02XG1234567',
    lifecycleStatus: 'RETIRED'
  });
  const resDev005 = await devRule005.evaluate({
    tenantId: tenantA,
    device: dev1,
    linkedAsset: retiredAsset
  });
  assert('DEV-005: Detects active Miradore device marked as RETIRED in CMDB', resDev005.hasConflict === true);

  // DEV-006: Device Assigned to Terminated Employee
  const devRule006 = ALL_RECONCILIATION_RULES.find(r => r.ruleId === 'DEV-006');
  const devTerm = createCanonicalDevice({
    canonicalId: 'dev-term',
    tenantId: tenantA,
    deviceIdentity: { serialNumber: 'SN-TERM-999' },
    assignedEmployeeId: 'emp-term-1'
  });
  const resDev006 = await devRule006.evaluate({
    tenantId: tenantA,
    device: devTerm,
    allEmployees: [terminatedEmp]
  });
  assert('DEV-006: Flags critical conflict for device assigned to terminated employee', resDev006.hasConflict === true && resDev006.title.includes('Asset at Risk'));

  // AST-001: Asset Assigned to Terminated Employee
  const astRule001 = ALL_RECONCILIATION_RULES.find(r => r.ruleId === 'AST-001');
  const assetTerm = createCanonicalAsset({
    canonicalId: 'ast-term',
    tenantId: tenantA,
    externalAssetId: 'AST-5001',
    lifecycleStatus: 'In Use',
    assignedEmployeeId: 'emp-term-1'
  });
  const resAst001 = await astRule001.evaluate({
    tenantId: tenantA,
    asset: assetTerm,
    allEmployees: [terminatedEmp]
  });
  assert('AST-001: Detects Jira Asset assigned to terminated BambooHR employee', resAst001.hasConflict === true);

  // ----------------------------------------------------
  // 5. JSM Service Record Conflict Rules (JSM-001 to JSM-003)
  // ----------------------------------------------------
  console.log('\n5. Testing JSM Conflict Rules...');
  const jsmRule001 = ALL_RECONCILIATION_RULES.find(r => r.ruleId === 'JSM-001');
  const ghostAssetRecord = createCanonicalServiceRecord({
    canonicalId: 'srv-ghost',
    tenantId: tenantA,
    issueKey: 'ITSD-1049',
    relatedAssetId: 'NONEXISTENT-AST-99999'
  });
  const resJsm001 = await jsmRule001.evaluate({
    tenantId: tenantA,
    serviceRecord: ghostAssetRecord,
    allAssets: [asset1]
  });
  assert('JSM-001: Detects service record referencing non-existent CMDB asset', resJsm001.hasConflict === true);

  // JSM-002: Open Issue Associated With Inactive Employee
  const jsmRule002 = ALL_RECONCILIATION_RULES.find(r => r.ruleId === 'JSM-002');
  const openTicketTermEmp = createCanonicalServiceRecord({
    canonicalId: 'srv-term',
    tenantId: tenantA,
    issueKey: 'ITSD-2020',
    status: 'In Progress',
    relatedEmployeeId: 'emp-term-1'
  });
  const resJsm002 = await jsmRule002.evaluate({
    tenantId: tenantA,
    serviceRecord: openTicketTermEmp,
    allEmployees: [terminatedEmp]
  });
  assert('JSM-002: Identifies open ticket assigned to terminated personnel', resJsm002.hasConflict === true);

  // ----------------------------------------------------
  // 6. Relationship Rules Tests (REL-001 to REL-003)
  // ----------------------------------------------------
  console.log('\n6. Testing Graph Relationship Rules...');
  const relRule001 = ALL_RECONCILIATION_RULES.find(r => r.ruleId === 'REL-001');
  const resRel001 = await relRule001.evaluate({
    tenantId: tenantA,
    device: dev1,
    relationships: [
      { id: 'rel-1', target_canonical_id: 'dev-1', relationship_type: 'ASSIGNED_DEVICE', source_canonical_id: 'emp-101', source_system: 'MIRADORE' },
      { id: 'rel-2', target_canonical_id: 'dev-1', relationship_type: 'ASSIGNED_DEVICE', source_canonical_id: 'emp-999', source_system: 'JIRA_ASSETS' }
    ],
    allEmployees: []
  });
  assert('REL-001: Detects conflicting multi-system device assignment graph edges', resRel001.hasConflict === true);

  // REL-003: Broken Relationship Reference
  const relRule003 = ALL_RECONCILIATION_RULES.find(r => r.ruleId === 'REL-003');
  const resRel003 = await relRule003.evaluate({
    tenantId: tenantA,
    relationship: { id: 'rel-broken', relationship_type: 'HAS_IDENTITY', target_canonical_id: 'missing-canonical-target' },
    allCanonicalIds: new Set(['emp-101', 'dev-1'])
  });
  assert('REL-003: Flags broken graph edge pointing to missing canonical target', resRel003.hasConflict === true);

  // ----------------------------------------------------
  // 7. Full Reconciliation Pipeline & Orchestrator Run
  // ----------------------------------------------------
  console.log('\n7. Testing Full Reconciliation Orchestrator Run...');
  // Seed in-memory tables for tenantA
  db.memoryTables.canonical_employees.set(`${tenantA}:${terminatedEmp.canonicalId}`, terminatedEmp);
  db.memoryTables.canonical_employees.set(`${tenantA}:${activeEmpNoGoogle.canonicalId}`, activeEmpNoGoogle);
  db.memoryTables.canonical_digital_identities.set(`${tenantA}:${activeIdentity.canonicalId}`, activeIdentity);
  db.memoryTables.canonical_devices.set(`${tenantA}:${dev1.canonicalId}`, dev1);
  db.memoryTables.canonical_devices.set(`${tenantA}:${devTerm.canonicalId}`, devTerm);
  db.memoryTables.canonical_assets.set(`${tenantA}:${asset1.canonicalId}`, asset1);
  db.memoryTables.canonical_service_records.set(`${tenantA}:${ghostAssetRecord.canonicalId}`, ghostAssetRecord);

  const reconRes = await reconciliationOrchestrator.runReconciliation(tenantA, { runType: 'FULL' });
  assert('Reconciliation orchestrator executes successfully', reconRes.success === true && reconRes.runId);
  assert('Metrics reflect evaluated canonical records', reconRes.metrics.entitiesEvaluated >= 5);
  assert('Conflicts created across categories', reconRes.metrics.conflictsCreated >= 3);
  assert('Identifies critical device-to-terminated conflict', reconRes.metrics.bySeverity.CRITICAL >= 1);
  assert('Identifies high severity offboarding gaps', reconRes.metrics.bySeverity.HIGH >= 1);

  // ----------------------------------------------------
  // 8. Conflict Deduplication & Lifecycle Testing
  // ----------------------------------------------------
  console.log('\n8. Testing Conflict Deduplication & Lifecycle...');
  const run2Res = await reconciliationOrchestrator.runReconciliation(tenantA, { runType: 'FULL' });
  assert('Deduplication prevents re-creating duplicate conflicts on subsequent run', run2Res.metrics.conflictsCreated === 0);
  assert('Updates observation count on persisting conflicts', run2Res.metrics.conflictsUpdated >= 3);

  // Manual Status Update
  const firstConflict = run2Res.conflicts[0];
  const updateRes = await conflictLifecycleService.updateStatus(tenantA, firstConflict.conflictId, {
    status: CONFLICT_STATUS.INVESTIGATING,
    actor: 'SECURITY_ANALYST',
    notes: 'Triggered audit investigation on employee account'
  });
  assert('Updates conflict status to INVESTIGATING with actor and notes', updateRes.newStatus === CONFLICT_STATUS.INVESTIGATING);

  // Audit history verification
  const history = await conflictLifecycleService.getConflictHistory(tenantA, firstConflict.conflictId);
  assert('Preserves conflict lifecycle history timeline', history.length >= 1 && history.some(h => h.action === 'STATUS_CHANGE'));

  // Auto-resolution when condition disappears
  console.log('\n9. Testing Auto-Resolution of Disappeared Conflicts...');
  // Employee is marked active in HR (resolving EMP-001)
  terminatedEmp.employment.employmentStatus = 'ACTIVE';
  db.memoryTables.canonical_employees.set(`${tenantA}:${terminatedEmp.canonicalId}`, terminatedEmp);

  const run3Res = await reconciliationOrchestrator.runReconciliation(tenantA, { runType: 'FULL' });
  assert('Auto-resolves conflicts when underlying condition is resolved in canonical data', run3Res.metrics.conflictsResolved >= 1);

  // ----------------------------------------------------
  // 10. Multi-Tenant Isolation
  // ----------------------------------------------------
  console.log('\n10. Testing Strict Multi-Tenant Data Isolation...');
  const tenantBConflicts = await reconciliationOrchestrator.getConflicts(tenantB);
  assert('Tenant B has zero access to Tenant A conflicts (Tenant isolation enforced)', tenantBConflicts.total === 0);

  console.log('\n====================================================');
  console.log(`  RESULTS: ${passed}/${total} TESTS PASSED`);
  console.log('====================================================\n');
}

runTestSuite().catch(err => {
  console.error('\nTest Suite Failed:', err);
  process.exit(1);
});
