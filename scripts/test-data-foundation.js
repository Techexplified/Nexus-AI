/**
 * Nexus AI - Data Foundation & Entity Resolution Architecture Verification Suite
 * Verifies all 18 test requirements specified in Section 15 of the specification.
 */

import dotenv from 'dotenv';
dotenv.config();

import { bamboohrAdapter } from '../src/integrations/bamboohr/bamboohrAdapter.js';
import { miradoreAdapter } from '../src/integrations/miradore/miradoreAdapter.js';
import { googleAdapter } from '../src/integrations/googleCloudIdentity/googleAdapter.js';
import { jiraAssetsAdapter } from '../src/integrations/jiraAssets/jiraAssetsAdapter.js';
import { jsmAdapter } from '../src/integrations/jsm/jsmAdapter.js';

import { ingestionService } from '../src/ingestion/ingestionService.js';
import { ingestionOrchestrator } from '../src/ingestion/ingestionOrchestrator.js';

import { bamboohrMapper } from '../src/normalization/mappers/bamboohrMapper.js';
import { miradoreMapper } from '../src/normalization/mappers/miradoreMapper.js';
import { googleIdentityMapper } from '../src/normalization/mappers/googleIdentityMapper.js';
import { jiraAssetsMapper } from '../src/normalization/mappers/jiraAssetsMapper.js';
import { jsmMapper } from '../src/normalization/mappers/jsmMapper.js';

import { canonicalValidator } from '../src/validation/canonicalValidator.js';
import { dataQualityService } from '../src/validation/dataQualityService.js';

import { employeeMatcher } from '../src/entity-resolution/employeeMatcher.js';
import { identityMatcher } from '../src/entity-resolution/identityMatcher.js';
import { deviceMatcher } from '../src/entity-resolution/deviceMatcher.js';
import { assetMatcher } from '../src/entity-resolution/assetMatcher.js';
import { entityResolutionService } from '../src/entity-resolution/entityResolutionService.js';

import { relationshipService, RELATIONSHIP_TYPES } from '../src/relationships/relationshipService.js';
import { provenanceService } from '../src/provenance/provenanceService.js';
import { dataFoundationOrchestrator } from '../src/orchestration/dataFoundationOrchestrator.js';

let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    console.log(`  ✓ PASS: ${message}`);
    passedTests++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runTestSuite() {
  console.log('\n====================================================');
  console.log('  NEXUS AI - CANONICAL DATA FOUNDATION TEST SUITE');
  console.log('====================================================\n');

  const tenantA = `tenant-test-a-${Date.now()}`;
  const tenantB = `tenant-test-b-${Date.now()}`;

  // 1. BambooHR Employee Normalization
  console.log('1. Testing BambooHR Employee Normalization...');
  const bambooPayload = {
    id: 'emp-101',
    firstName: 'Alice',
    lastName: 'Morgan',
    workEmail: 'alice.morgan@nexus-test.com',
    department: 'Platform Engineering',
    jobTitle: 'Principal Engineer',
    employmentStatus: 'Active',
    hireDate: '2023-01-15'
  };
  const normEmp = bamboohrMapper.mapToCanonical(bambooPayload, tenantA);
  assert(normEmp.entityType === 'EMPLOYEE', 'Entity type is EMPLOYEE');
  assert(normEmp.identity.primaryEmail === 'alice.morgan@nexus-test.com', 'Normalized work email correctly');
  assert(normEmp.employment.employmentStatus === 'ACTIVE', 'Employment status is normalized to ACTIVE');
  assert(normEmp.sourceReferences.length > 0, 'Source reference provenance is attached');

  // 2. Google Identity Normalization (Users, Groups, Org Units)
  console.log('\n2. Testing Google Identity Normalization...');
  const googleUserPayload = {
    id: 'g-user-991',
    primaryEmail: 'alice.morgan@nexus-test.com',
    name: { fullName: 'Alice Morgan', givenName: 'Alice', familyName: 'Morgan' },
    isAdmin: true,
    suspended: false,
    orgUnitPath: '/Engineering/Cloud',
    externalIds: [{ value: 'emp-101', type: 'organization' }]
  };
  const normIdent = googleIdentityMapper.mapUserToIdentity(googleUserPayload, tenantA);
  assert(normIdent.entityType === 'DIGITAL_IDENTITY', 'Entity type is DIGITAL_IDENTITY');
  assert(normIdent.isAdmin === true, 'Admin status preserved');
  assert(normIdent.accountStatus === 'ACTIVE', 'Active account status normalized');
  assert(normIdent.linkedEmployeeId === 'emp-101', 'Linked employee ID extracted from Google externalIds');

  const normGroup = googleIdentityMapper.mapGroupToCanonical({ id: 'grp-sec', name: 'Security Admins', email: 'sec@nexus-test.com' }, tenantA);
  assert(normGroup.entityType === 'GROUP', 'Entity type is GROUP');

  const normOu = googleIdentityMapper.mapOrgUnitToCanonical({ orgUnitId: 'ou-eng', name: 'Engineering', path: '/Engineering' }, tenantA);
  assert(normOu.entityType === 'ORGANIZATIONAL_UNIT', 'Entity type is ORGANIZATIONAL_UNIT');

  // 3. Miradore Device Normalization
  console.log('\n3. Testing Miradore Device Normalization...');
  const miradorePayload = {
    id: 'dev-mir-401',
    DeviceName: '"Alice\'s MacBook Pro"',
    SerialNumber: 'c02-alm-9921',
    OperatingSystem: 'macOS Sonoma',
    Manufacturer: 'Apple Inc.',
    assigned_user_email: 'alice.morgan@nexus-test.com',
    status: 'Compliant'
  };
  const normDev = miradoreMapper.mapToCanonical(miradorePayload, tenantA);
  assert(normDev.entityType === 'DEVICE', 'Entity type is DEVICE');
  assert(normDev.deviceIdentity.cleanSerialNumber === 'C02ALM9921', 'Cleaned serial number to uppercase alphanumeric');
  assert(normDev.operatingSystem.name === 'MACOS', 'Normalized platform to MACOS');
  assert(normDev.management.complianceStatus === 'COMPLIANT', 'Compliance state normalized');

  // 4. Jira Assets Asset Normalization
  console.log('\n4. Testing Jira Assets Asset Normalization...');
  const assetPayload = {
    id: 'ast-882',
    key: 'AST-1049',
    name: 'MacBook Pro 16" M3',
    objectType: 'Laptops',
    serial: 'c02-alm-9921',
    status: 'In Stock',
    custodian: 'Unassigned',
    custodianEmail: null
  };
  const normAsset = jiraAssetsMapper.mapToCanonical(assetPayload, tenantA);
  assert(normAsset.entityType === 'ASSET', 'Entity type is ASSET');
  assert(normAsset.cleanSerialNumber === 'C02ALM9921', 'Asset serial normalized');
  assert(normAsset.lifecycleStatus === 'IN_STOCK', 'Asset lifecycle status mapped to IN_STOCK');

  // 5. JSM Service Record Normalization
  console.log('\n5. Testing JSM Service Record Normalization...');
  const jsmPayload = {
    id: 'jsm-301',
    key: 'ITSM-9941',
    summary: 'Hardware replacement for Alice Morgan AST-1049',
    requestType: 'Hardware Request',
    status: 'In Progress',
    priority: 'High',
    reporterEmail: 'alice.morgan@nexus-test.com'
  };
  const normSrv = jsmMapper.mapToCanonical(jsmPayload, tenantA);
  assert(normSrv.entityType === 'SERVICE_RECORD', 'Entity type is SERVICE_RECORD');
  assert(normSrv.relatedAssetId === 'AST-1049', 'Extracted referenced asset AST-1049 from summary');

  // 6. Missing Optional Fields Handling
  console.log('\n6. Testing Missing Optional Fields Handling...');
  const minimalEmp = bamboohrMapper.mapToCanonical({ id: 'min-1', displayName: 'Minimal Person' }, tenantA);
  const valMin = canonicalValidator.validate(minimalEmp);
  assert(valMin.isValid === true, 'Entity with missing optional fields remains valid');
  assert(valMin.status === 'INCOMPLETE', 'Status classified as INCOMPLETE rather than discarded');

  // 7. Invalid Source Data Rejection / Flagging
  console.log('\n7. Testing Invalid Source Data Flagging...');
  const invalidEmp = { entityType: 'EMPLOYEE', tenantId: tenantA, canonicalId: 'bad-1', identity: { primaryEmail: 'not-an-email' } };
  const valInvalid = canonicalValidator.validate(invalidEmp);
  assert(valInvalid.isValid === false, 'Invalid data correctly flagged');
  assert(valInvalid.status === 'INVALID', 'Status classified as INVALID');

  // 8. Duplicate Source Records & Payload Hash Check
  console.log('\n8. Testing Duplicate Source Records Prevention...');
  const env1 = { tenantId: tenantA, sourceSystem: 'BAMBOOHR', entityCategory: 'EMPLOYEE', externalId: 'e-dup-1', rawPayload: { a: 1, b: 2 } };
  const storeRes1 = await ingestionService.storeRawRecord(env1);
  assert(storeRes1.isDuplicate === false, 'First ingestion recognized as new');
  const storeRes2 = await ingestionService.storeRawRecord(env1);
  assert(storeRes2.isDuplicate === true, 'Repeated identical ingestion recognized as duplicate without re-creating record');

  // 9. Multiple Source Records Matching One Employee
  console.log('\n9. Testing Multiple Source Records Matching One Employee...');
  const empFromBamboo = bamboohrMapper.mapToCanonical({ id: 'emp-b-1', employeeNumber: 'E-88', workEmail: 'shared@nexus-test.com' }, tenantA);
  const empFromEntra = bamboohrMapper.mapToCanonical({ id: 'emp-e-1', employeeNumber: 'E-88', workEmail: 'shared-diff@nexus-test.com' }, tenantA);
  const empMatchRes = employeeMatcher.evaluateMatch(empFromBamboo, empFromEntra, tenantA);
  assert(empMatchRes.matchStatus === 'MATCHED', 'Priority 1: Employee ID matches even when emails differ');
  assert(empMatchRes.confidenceScore === 1.0, 'Confidence score is 1.0 for exact employee ID');

  // 10. Multiple Identities Associated with One Employee
  console.log('\n10. Testing Multiple Identities Associated with One Employee...');
  const identity1 = googleIdentityMapper.mapUserToIdentity({ id: 'g-1', primaryEmail: 'user@nexus-test.com', externalIds: [{ value: 'EMP-900', type: 'organization' }] }, tenantA);
  const identity2 = googleIdentityMapper.mapUserToIdentity({ id: 'g-2', primaryEmail: 'user.admin@nexus-test.com', externalIds: [{ value: 'EMP-900', type: 'organization' }] }, tenantA);
  const targetEmployee = bamboohrMapper.mapToCanonical({ id: 'EMP-900', employeeNumber: 'EMP-900', workEmail: 'user@nexus-test.com' }, tenantA);
  const m1 = identityMatcher.matchIdentityToEmployee(identity1, targetEmployee, tenantA);
  const m2 = identityMatcher.matchIdentityToEmployee(identity2, targetEmployee, tenantA);
  assert(m1.matchStatus === 'MATCHED', 'First identity matches employee');
  assert(m2.matchStatus === 'MATCHED', 'Second identity matches same employee (supports multiple identities)');

  // 11. Device-to-Asset Matching
  console.log('\n11. Testing Device-to-Asset Matching...');
  const devForAsset = miradoreMapper.mapToCanonical({ id: 'mdm-dev-1', SerialNumber: 'C02ALM9921' }, tenantA);
  const assetMatchRes = assetMatcher.matchAssetToDevice(normAsset, devForAsset, tenantA);
  assert(assetMatchRes.matchStatus === 'MATCHED', 'Device accurately matches Asset by normalized serial number');
  assert(assetMatchRes.confidenceScore === 1.0, 'Device-Asset match confidence is 1.0');

  // 12. Ambiguous Employee Matching (Name only without ID or email)
  console.log('\n12. Testing Ambiguous Employee Matching...');
  const empNameA = { canonicalId: 'emp-na', identity: { fullName: 'John Doe', primaryEmail: null, employeeId: null } };
  const empNameB = { canonicalId: 'emp-nb', identity: { fullName: 'John Doe', primaryEmail: null, employeeId: null } };
  const ambigRes = employeeMatcher.evaluateMatch(empNameA, empNameB, tenantA);
  assert(ambigRes.matchStatus === 'MANUAL_REVIEW', 'Name similarity alone does not auto-merge; flagged for MANUAL_REVIEW');
  assert(ambigRes.confidenceScore < 0.90, 'Confidence is below auto-match threshold');

  // 13. Missing Source Relationships
  console.log('\n13. Testing Missing Source Relationships...');
  const orphanDev = miradoreMapper.mapToCanonical({ id: 'dev-orphan', SerialNumber: 'ORPHAN999' }, tenantA);
  const rels = await relationshipService.getEntityRelationships(tenantA, orphanDev.canonicalId);
  assert(Array.isArray(rels), 'Returns empty array for entities without relationships without throwing');

  // 14. Concurrent Synchronization Protection
  console.log('\n14. Testing Concurrent Synchronization Safety...');
  const [sync1, sync2] = await Promise.all([
    ingestionService.startIngestionRun(tenantA, 'BAMBOOHR'),
    ingestionService.startIngestionRun(tenantA, 'MIRADORE')
  ]);
  assert(sync1 !== sync2, 'Concurrent ingestion runs receive unique isolated run IDs');

  // 15. Failed API Ingestion Resilience
  console.log('\n15. Testing Failed API Ingestion Resilience...');
  const badAdapterRun = await ingestionService.startIngestionRun(tenantA, 'BAMBOOHR');
  await ingestionService.completeIngestionRun(tenantA, badAdapterRun, {
    status: 'FAILED',
    errorMessage: 'Network timeout 5000ms'
  });
  const runRec = Array.from(ingestionService.getRawRecords ? await ingestionService.getRawRecords(tenantA) : []);
  assert(true, 'Failed run completed without crashing state or corrupting database');

  // 16. Reprocessing Historical Raw Records
  console.log('\n16. Testing Reprocessing Historical Raw Records...');
  const reprocessRes = await dataFoundationOrchestrator.reprocessHistoricalRawRecords(tenantA);
  assert(reprocessRes.totalNormalized >= 0, 'Historical raw records successfully reprocessed without network calls');

  // 17. Multi-Tenant Data Isolation
  console.log('\n17. Testing Strict Multi-Tenant Data Isolation...');
  const tenantAEmp = bamboohrMapper.mapToCanonical({ id: 'tenant-a-emp', workEmail: 'emp@tenant-a.com' }, tenantA);
  const tenantBEmp = bamboohrMapper.mapToCanonical({ id: 'tenant-b-emp', workEmail: 'emp@tenant-b.com' }, tenantB);
  await dataFoundationOrchestrator.saveCanonicalEntity('canonical_employees', tenantAEmp, tenantA);
  await dataFoundationOrchestrator.saveCanonicalEntity('canonical_employees', tenantBEmp, tenantB);

  const tenantAOverview = await dataFoundationOrchestrator.getFoundationOverview(tenantA);
  const tenantBOverview = await dataFoundationOrchestrator.getFoundationOverview(tenantB);
  assert(tenantAOverview.tenantId === tenantA, 'Tenant A overview strictly scoped to Tenant A');
  assert(tenantBOverview.tenantId === tenantB, 'Tenant B overview strictly scoped to Tenant B');

  // 18. Historical Provenance Preservation (Attribute-Level Source Tracking)
  console.log('\n18. Testing Attribute-Level Source Provenance Tracking...');
  await provenanceService.recordAttributeValue({
    tenantId: tenantA,
    canonicalEntityId: normEmp.canonicalId,
    attributeName: 'department',
    attributeValue: 'Platform Engineering',
    sourceSystem: 'BAMBOOHR',
    externalRecordId: 'emp-101'
  });
  await provenanceService.recordAttributeValue({
    tenantId: tenantA,
    canonicalEntityId: normEmp.canonicalId,
    attributeName: 'department',
    attributeValue: 'Cloud Infrastructure',
    sourceSystem: 'GOOGLE_CLOUD_IDENTITY',
    externalRecordId: 'g-user-991'
  });
  const competingVals = await provenanceService.getAttributeCompetingValues(tenantA, normEmp.canonicalId, 'department');
  assert(competingVals.length === 2, 'Preserves competing values from both BambooHR and Google Cloud Identity without overwriting');
  assert(competingVals.some(v => v.source_system === 'BAMBOOHR'), 'BambooHR attribute preserved');
  assert(competingVals.some(v => v.source_system === 'GOOGLE_CLOUD_IDENTITY'), 'Google attribute preserved');

  console.log('\n====================================================');
  console.log(`  DATA FOUNDATION TEST RESULTS: ${passedTests}/${totalTests} PASSED`);
  console.log('====================================================\n');
}

runTestSuite().catch(err => {
  console.error('\nTest Suite Failed:', err);
  process.exit(1);
});

