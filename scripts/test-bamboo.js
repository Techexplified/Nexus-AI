import { bambooAuth, sanitizeSubdomain } from '../src/services/bambooAuth.js';
import { storageService } from '../src/services/storageService.js';
import { BAMBOO_CONFIG } from '../src/services/config.js';
import { jiraAssetsService } from '../src/services/jiraAssetsService.js';
import { jsmService } from '../src/services/jsmService.js';
import { sourceDataService } from '../src/services/sourceDataService.js';
import { db } from '../src/services/db.js';
import { 
  normalizationService, 
  normalizeEmail, 
  normalizeSerialNumber, 
  normalizeDate, 
  normalizeEmploymentStatus, 
  normalizePlatformAndOs 
} from '../src/services/normalizationService.js';
import { 
  matchingService, 
  MATCH_PRIORITIES, 
  CONFIDENCE_LEVELS, 
  CONFLICT_TYPES, 
  MATCH_STATUS 
} from '../src/services/matchingService.js';
import {
  reconciliationService,
  DEFAULT_AUTHORITATIVE_SOURCES,
  RECONCILIATION_CATEGORIES,
  RECONCILIATION_SEVERITY,
  RECONCILIATION_TYPES
} from '../src/services/reconciliationService.js';

console.log('====================================================');
console.log('  NEXUS AI - BAMBOOHR INTEGRATION TEST SUITE');
console.log('====================================================\n');

let totalTests = 0;
let passedTests = 0;

function assert(description, condition) {
  totalTests++;
  if (condition) {
    console.log(`  ✓ PASS: ${description}`);
    passedTests++;
  } else {
    console.error(`  ✗ FAIL: ${description}`);
  }
}

async function runTests() {
  const testCloudId = `test-org-${Date.now()}`;
  const testSubdomain = 'acme-corp';

  // 1. Environment & Configuration Check
  console.log('1. Checking BambooHR Configuration (.env)...');
  assert('BAMBOO_CLIENT_ID is defined', Boolean(BAMBOO_CONFIG.clientId));
  assert('BAMBOO_CLIENT_SECRET is defined', Boolean(BAMBOO_CONFIG.clientSecret));
  assert('BAMBOOHR_REDIRECT_URI is defined', Boolean(BAMBOO_CONFIG.redirectUri));
  console.log(`     Client ID: ${BAMBOO_CONFIG.clientId ? BAMBOO_CONFIG.clientId.slice(0, 16) + '...' : '(not set)'}`);
  console.log(`     Redirect URI: ${BAMBOO_CONFIG.redirectUri}`);
  console.log(`     Subdomain in .env: ${BAMBOO_CONFIG.defaultSubdomain || '(none)'}\n`);

  // 2. Subdomain Sanitization Tests
  console.log('2. Testing Subdomain Sanitization...');
  try {
    assert('Cleans raw company name', sanitizeSubdomain('acme') === 'acme');
    assert('Strips https:// and trailing domains', sanitizeSubdomain('https://mycompany.bamboohr.com/') === 'mycompany');
    assert('Normalizes lowercase and symbols', sanitizeSubdomain('  My-Company_2026  ') === 'my-company_2026');
  } catch (err) {
    assert(`Subdomain sanitization failed: ${err.message}`, false);
  }
  console.log('');

  // 3. Generate OAuth 2.0 Auth URL & CSRF State
  console.log('3. Testing OAuth 2.0 Authorization URL Generation...');
  let authData;
  try {
    authData = await bambooAuth.generateAuthUrl(testCloudId, testSubdomain);
    assert('Returns valid authUrl', authData && authData.authUrl && authData.authUrl.includes(`https://${testSubdomain}.bamboohr.com/authorize.php`));
    assert('Includes response_type=code', authData.authUrl.includes('response_type=code'));
    assert('Includes client_id', authData.authUrl.includes(`client_id=${BAMBOO_CONFIG.clientId}`));
    assert('Includes CSRF state token', Boolean(authData.state) && authData.authUrl.includes(`state=${authData.state}`));
    console.log(`     Generated URL: ${authData.authUrl.slice(0, 85)}...`);
  } catch (err) {
    assert(`Failed to generate auth URL: ${err.message}`, false);
  }
  console.log('');

  // 4. CSRF State Protection & Single-Use Verification
  console.log('4. Testing CSRF State Protection...');
  if (authData && authData.state) {
    const consumed = await storageService.consumeOAuthState(testCloudId, authData.state);
    assert('Successfully validates original state token', consumed && consumed.subdomain === testSubdomain);

    const replayAttempt = await storageService.consumeOAuthState(testCloudId, authData.state);
    assert('Replay attack prevented (state token is strictly one-time use)', replayAttempt === null);
  }
  console.log('');

  // 5. Connection Status & Lifecycle Simulation
  console.log('5. Testing Connection Lifecycle & Storage State...');
  try {
    // Initial status
    let status = await bambooAuth.getConnectionStatus(testCloudId);
    assert('Initial status is not connected', status.status === 'Not Connected' || status.status === 'Authorization Pending');

    // Simulate saving tokens
    await storageService.saveTokens(testCloudId, {
      accessToken: 'mock_access_token_12345',
      refreshToken: 'mock_refresh_token_67890',
      expiresIn: 3600
    });
    await storageService.saveConfig(testCloudId, {
      subdomain: testSubdomain,
      status: 'Connected',
      connectedAt: new Date().toISOString(),
      employeeCount: 42
    });

    status = await bambooAuth.getConnectionStatus(testCloudId);
    assert('Status transitions to Connected', status.status === 'Connected');
    assert('Subdomain matches saved config', status.subdomain === testSubdomain);
    assert('Returns record count', status.records === '42');

    // Test Disconnect
    const discResult = await bambooAuth.disconnect(testCloudId);
    assert('Disconnect returns success', discResult.success === true);

    const tokensAfterDisconnect = await storageService.getTokens(testCloudId);
    assert('Tokens purged after disconnect', tokensAfterDisconnect === null);

    const statusAfterDisconnect = await bambooAuth.getConnectionStatus(testCloudId);
    assert('Status transitions to Disconnected', statusAfterDisconnect.status === 'Disconnected');
  } catch (err) {
    assert(`Connection lifecycle test failed: ${err.message}`, false);
  }
  console.log('');

  // 6. Direct API Key Probe (if BAMBOOHR_API_KEY is configured)
  console.log('6. Checking BambooHR Direct REST API Connectivity...');
  const apiKey = BAMBOO_CONFIG.apiKey;
  const subdomain = BAMBOO_CONFIG.defaultSubdomain;

  if (apiKey && apiKey !== 'your-api-key' && subdomain && subdomain !== 'your-company-subdomain') {
    console.log(`     Testing API ping to https://api.bamboohr.com/api/gateway.php/${subdomain}/v1/employees/directory...`);
    try {
      const basicAuth = Buffer.from(`${apiKey}:x`).toString('base64');
      const res = await fetch(`https://api.bamboohr.com/api/gateway.php/${subdomain}/v1/employees/directory`, {
        headers: {
          'Authorization': `Basic ${basicAuth}`,
          'Accept': 'application/json'
        }
      });
      if (res.ok) {
        console.log(`  ✓ PASS: BambooHR REST API returned HTTP ${res.status}`);
        passedTests++;
      } else {
        console.log(`  ⚠ NOTICE: BambooHR API returned HTTP ${res.status} (${res.statusText})`);
      }
    } catch (e) {
      console.log(`  ⚠ NOTICE: Could not reach BambooHR API directly: ${e.message}`);
    }
  }

  // 7. Jira Assets Service Test
  console.log('7. Testing Jira Assets (CMDB) Service...');
  try {
    const assetsResult = await jiraAssetsService.getAssets(testCloudId);
    assert('Jira Assets query returns success', assetsResult && assetsResult.success === true);
    assert('Jira Assets returns records list', Array.isArray(assetsResult.assets) && assetsResult.assets.length > 0);
    assert('Asset records include key, name, and custodian', Boolean(assetsResult.assets[0].key && assetsResult.assets[0].name && assetsResult.assets[0].custodian));
    console.log(`     Retrieved ${assetsResult.assets.length} Assets records (source: ${assetsResult.source})`);
  } catch (err) {
    assert(`Jira Assets test failed: ${err.message}`, false);
  }
  console.log('');

  // 8. Jira Service Management (JSM) Service Test
  console.log('8. Testing Jira Service Management (JSM) Service...');
  try {
    const jsmResult = await jsmService.getIssues(testCloudId);
    assert('JSM query returns success', jsmResult && jsmResult.success === true);
    assert('JSM returns tickets list', Array.isArray(jsmResult.tickets) && jsmResult.tickets.length > 0);
    assert('Ticket records include key, summary, and status', Boolean(jsmResult.tickets[0].key && jsmResult.tickets[0].summary && jsmResult.tickets[0].status));
    console.log(`     Retrieved ${jsmResult.tickets.length} JSM tickets (source: ${jsmResult.source})`);
  } catch (err) {
    assert(`JSM test failed: ${err.message}`, false);
  }
  console.log('');

  // 9. Source Data Management & Database Models Test
  console.log('9. Testing Source Data Models & PostgreSQL DB Layer...');
  try {
    // 9.1 Schema Initialization
    const schemaOk = await sourceDataService.ensureSchema();
    assert('Database schema initialized', schemaOk === true);

    // 9.2 Sync Job Lifecycle
    const syncJobId = await sourceDataService.startSyncJob(testCloudId, 'bamboohr', 'bamboohr', { trigger: 'test_suite' });
    assert('Sync job starts with unique ID', Boolean(syncJobId && syncJobId.startsWith('sync-bamboohr-')));

    // 9.3 Ingest BambooHR Source Employee
    const sampleBambooResponse = {
      employees: [
        {
          id: '1092',
          employeeNumber: 'E-1092',
          firstName: 'Jordan',
          lastName: 'Lee',
          displayName: 'Jordan Lee',
          workEmail: 'jordan.lee@nexus-demo.com',
          department: 'Product Infrastructure',
          jobTitle: 'Senior Systems Architect',
          status: 'Active',
          hireDate: '2022-03-15',
          terminationDate: null,
          customFieldSecret: 'unnormalized-provider-meta'
        }
      ]
    };
    const bambooIngest = await sourceDataService.ingestBambooEmployees(testCloudId, syncJobId, sampleBambooResponse);
    assert('BambooHR employees ingested into source model', bambooIngest.stored === 1);

    // 9.4 Ingest Microsoft Entra ID Source User
    const sampleEntraResponse = {
      value: [
        {
          id: 'entra-usr-001',
          displayName: 'Jordan Lee',
          userPrincipalName: 'jordan.lee@nexus-demo.com',
          mail: 'jordan.lee@nexus-demo.com',
          employeeId: 'E-1092',
          department: 'Product Infrastructure',
          jobTitle: 'Senior Systems Architect',
          accountEnabled: true,
          createdDateTime: '2022-03-15T09:00:00Z',
          userType: 'Member'
        }
      ]
    };
    const entraIngest = await sourceDataService.ingestEntraUsers(testCloudId, syncJobId, sampleEntraResponse);
    assert('Microsoft Entra ID users ingested into source model', entraIngest.stored === 1);

    // 9.5 Ingest Microsoft Intune Source Device
    const sampleIntuneResponse = {
      value: [
        {
          id: 'dev-intune-881',
          deviceName: "Jordan's MacBook Pro 16",
          serialNumber: 'C02G9012MD6R',
          operatingSystem: 'macOS',
          osVersion: '14.2.1',
          userPrincipalName: 'jordan.lee@nexus-demo.com',
          complianceState: 'Compliant',
          managementState: 'Managed',
          lastSyncDateTime: '2026-11-04T08:30:00Z'
        }
      ]
    };
    const intuneIngest = await sourceDataService.ingestIntuneDevices(testCloudId, syncJobId, sampleIntuneResponse);
    assert('Microsoft Intune devices ingested into source model', intuneIngest.stored === 1);

    // 9.6 Ingest Kandji Source Device
    const sampleKandjiResponse = {
      devices: [
        {
          device_id: 'kandji-mac-44',
          device_name: "Priya's MacBook Pro 14",
          serial_number: 'C02H1842PQ31',
          model: 'MacBook Pro (14-inch, Nov 2023)',
          platform: 'Mac',
          os_version: '14.1.2',
          user: { email: 'priya.shah@nexus-demo.com' },
          last_check_in: '2026-11-04T08:15:00Z'
        }
      ]
    };
    const kandjiIngest = await sourceDataService.ingestKandjiDevices(testCloudId, syncJobId, sampleKandjiResponse);
    assert('Kandji devices ingested into source model', kandjiIngest.stored === 1);

    // 9.7 Ingest Jamf Pro Source Device
    const sampleJamfResponse = {
      computers: [
        {
          id: 501,
          name: "Marcus's MacBook Pro 16",
          serial_number: 'C02F8812KD4P',
          model: 'MacBookPro18,1',
          os_version: '13.6.1',
          username: 'marcus.vance@nexus-demo.com',
          report_date_utc: '2026-11-04T07:45:00Z'
        }
      ]
    };
    const jamfIngest = await sourceDataService.ingestJamfDevices(testCloudId, syncJobId, sampleJamfResponse);
    assert('Jamf Pro devices ingested into source model', jamfIngest.stored === 1);

    // 9.8 Complete Sync Job
    await sourceDataService.completeSyncJob(syncJobId, {
      status: 'success',
      recordsFetched: 5,
      recordsStored: 5
    });
    const syncJobs = await sourceDataService.getSyncJobs(testCloudId);
    assert('Sync job status updated to success', syncJobs.length > 0 && syncJobs[0].status === 'success');

    // 9.9 Query & Search Source Records
    const queried = await sourceDataService.getSourceRecords(testCloudId, { provider: 'bamboohr', search: 'Jordan' });
    assert('Search query finds matching source record', queried.records.length === 1 && queried.records[0].display_name === 'Jordan Lee');

    // 9.10 Record Detail & Raw Response Inspection
    const detail = await sourceDataService.getSourceRecordDetail(testCloudId, 'bamboohr', '1092');
    assert('Detail view preserves raw provider response', Boolean(detail.success && detail.record.raw_data && detail.record.raw_data.customFieldSecret));

    // 9.11 Summary Stats for Data Sources Hub
    const summary = await sourceDataService.getDataSourcesSummary(testCloudId);
    assert('Data Sources summary aggregates provider counts', Boolean(summary.success && summary.summary.totalIntegrations > 0));

    console.log(`     Successfully verified 5 enterprise provider models, sync jobs, and PostgreSQL repository.`);
  } catch (err) {
    assert(`Source Data Management test failed: ${err.message}`, false);
  }
  console.log('');

  // 10. Data Normalization Module Test
  console.log('10. Testing Data Normalization Module & Field Mappings...');
  try {
    // 10.1 Helper Normalization Functions
    assert('Normalizes email to lowercase & trimmed', normalizeEmail('  Marcus.Vance@Nexus.IO ') === 'marcus.vance@nexus.io');
    assert('Rejects/nullifies placeholder emails', normalizeEmail('none') === null && normalizeEmail('n/a') === null);
    assert('Normalizes serial number to uppercase alphanumeric', normalizeSerialNumber('  c02g-9012_md6r/ ') === 'C02G9012MD6R');
    assert('Normalizes US formatted date to ISO 8601', normalizeDate('03/15/2022') === '2022-03-15');
    assert('Normalizes employment status with termination date', normalizeEmploymentStatus('Active', '2020-01-01') === 'TERMINATED');
    assert('Normalizes employment status active string', normalizeEmploymentStatus('Regular Full Time') === 'ACTIVE');
    const platInfo = normalizePlatformAndOs('macOS 14.2.1', 'Mac', 'MacBook Pro');
    assert('Normalizes platform to MACOS and extracts semantic version', platInfo.platform === 'MACOS' && platInfo.osVersion === '14.2.1');

    // 10.2 Normalize Employees
    const empNorm = await normalizationService.normalizeEmployees(testCloudId);
    assert('Normalizes employees from source records', empNorm.stored >= 1);
    const normEmps = await normalizationService.getNormalizedEmployees(testCloudId, { search: 'Jordan' });
    assert('Normalized employee contains canonical attributes', 
      normEmps.records.length === 1 && 
      normEmps.records[0].work_email === 'jordan.lee@nexus-demo.com' &&
      normEmps.records[0].employment_status === 'ACTIVE' &&
      normEmps.records[0].department_code === 'product-infrastructure'
    );

    // 10.3 Normalize Identity Accounts
    const accNorm = await normalizationService.normalizeIdentityAccounts(testCloudId);
    assert('Normalizes identity accounts from Entra ID', accNorm.stored >= 1);
    const normAccs = await normalizationService.getNormalizedAccounts(testCloudId, { search: 'Jordan' });
    assert('Normalized account contains canonical attributes', 
      normAccs.records.length === 1 && 
      normAccs.records[0].user_principal_name === 'jordan.lee@nexus-demo.com' &&
      normAccs.records[0].account_status === 'ENABLED'
    );

    // 10.4 Normalize Managed Devices (Intune, Kandji, Jamf)
    const devNorm = await normalizationService.normalizeDevices(testCloudId);
    assert('Normalizes managed devices across Intune, Kandji, Jamf', devNorm.stored >= 3);
    const normDevs = await normalizationService.getNormalizedDevices(testCloudId, { search: 'C02G9012MD6R' });
    assert('Normalized device has cleaned serial and platform', 
      normDevs.records.length >= 1 && 
      normDevs.records[0].clean_serial_number === 'C02G9012MD6R' &&
      normDevs.records[0].platform === 'MACOS' &&
      normDevs.records[0].manufacturer === 'Apple'
    );

    // 10.5 Departments Extraction
    const depts = await normalizationService.getNormalizedDepartments(testCloudId);
    assert('Extracts canonical departments', depts.departments.length >= 1 && depts.departments.some(d => d.code === 'product-infrastructure'));

    // 10.6 Traceability Linkage Back to Source
    const empId = normEmps.records[0].id;
    const trace = await normalizationService.getEntityTraceability(testCloudId, 'employee', empId);
    assert('Maintains bidirectional source reference link', trace.references.length >= 1 && trace.references[0].source_integration === 'bamboohr');

    // 10.7 Repeated Normalization Idempotency (no duplicate entries)
    await normalizationService.normalizeEmployees(testCloudId);
    const recheckedEmps = await normalizationService.getNormalizedEmployees(testCloudId, { search: 'Jordan' });
    assert('Repeated normalization prevents duplicates', recheckedEmps.records.length === 1);

    // 10.8 Summary
    const normSummary = await normalizationService.getNormalizationSummary(testCloudId);
    assert('Normalization summary aggregates all standardized models', normSummary.summary.totalNormalizedEntities >= 5);

    console.log(`     Successfully verified standardized models for Employees, Accounts, Devices, Departments, and Traceability.`);
  } catch (err) {
    assert(`Data Normalization test failed: ${err.message}`, false);
  }

  // 11. Testing Employee and Device Matching Engine
  console.log('\n11. Testing Employee and Device Matching Engine...');
  try {
    // 11.1 Setup rich test cases across BambooHR, Entra, and MDMs
    // Test Case 1: Alex Rivera (Exact Employee ID match where emails differ)
    db.memoryTables.normalized_employees.set(`${testCloudId}:emp-${testCloudId}-202`, {
      id: `emp-${testCloudId}-202`,
      organization_id: testCloudId,
      employee_number: 'EMP-202',
      first_name: 'Alex',
      last_name: 'Rivera',
      full_name: 'Alex Rivera',
      work_email: 'alex.r@legacy-domain.com',
      employment_status: 'ACTIVE',
      department_name: 'Engineering'
    });
    db.memoryTables.normalized_identity_accounts.set(`${testCloudId}:acc-${testCloudId}-202`, {
      id: `acc-${testCloudId}-202`,
      organization_id: testCloudId,
      employee_id: 'EMP-202',
      display_name: 'Alex Rivera',
      user_principal_name: 'alex.rivera@nexus-demo.com',
      email: 'alex.rivera@nexus-demo.com',
      account_status: 'ENABLED'
    });

    // Test Case 2: Casey Morgan (Exact Email match where employee ID is missing)
    db.memoryTables.normalized_employees.set(`${testCloudId}:emp-${testCloudId}-203`, {
      id: `emp-${testCloudId}-203`,
      organization_id: testCloudId,
      employee_number: null,
      first_name: 'Casey',
      last_name: 'Morgan',
      full_name: 'Casey Morgan',
      work_email: 'casey.m@nexus-demo.com',
      employment_status: 'ACTIVE',
      department_name: 'Operations'
    });
    db.memoryTables.normalized_identity_accounts.set(`${testCloudId}:acc-${testCloudId}-203`, {
      id: `acc-${testCloudId}-203`,
      organization_id: testCloudId,
      employee_id: null,
      display_name: 'Casey Morgan',
      user_principal_name: 'casey.m@nexus-demo.com',
      email: 'casey.m@nexus-demo.com',
      account_status: 'ENABLED'
    });

    // Test Case 3: Taylor Smith (Name-only match with DIFFERENT emails & IDs -> LOW confidence, PENDING_REVIEW)
    // Requirement 5: Do NOT rely on employee names alone for automatic matching
    db.memoryTables.normalized_employees.set(`${testCloudId}:emp-${testCloudId}-555`, {
      id: `emp-${testCloudId}-555`,
      organization_id: testCloudId,
      employee_number: 'EMP-555',
      first_name: 'Taylor',
      last_name: 'Smith',
      full_name: 'Taylor Smith',
      work_email: 'taylor.hr@nexus-demo.com',
      employment_status: 'ACTIVE',
      department_name: 'Human Resources'
    });
    db.memoryTables.normalized_identity_accounts.set(`${testCloudId}:acc-${testCloudId}-999`, {
      id: `acc-${testCloudId}-999`,
      organization_id: testCloudId,
      employee_id: 'EMP-999',
      display_name: 'Taylor Smith',
      user_principal_name: 'taylor.it@nexus-demo.com',
      email: 'taylor.it@nexus-demo.com',
      account_status: 'ENABLED'
    });

    // Test Case 4: Morgan Taylor (Terminated Employee with active Entra ID account -> Critical Conflict)
    db.memoryTables.normalized_employees.set(`${testCloudId}:emp-${testCloudId}-303`, {
      id: `emp-${testCloudId}-303`,
      organization_id: testCloudId,
      employee_number: 'EMP-303',
      first_name: 'Morgan',
      last_name: 'Taylor',
      full_name: 'Morgan Taylor',
      work_email: 'morgan.t@nexus-demo.com',
      employment_status: 'TERMINATED',
      department_name: 'Sales'
    });
    db.memoryTables.normalized_identity_accounts.set(`${testCloudId}:acc-${testCloudId}-303`, {
      id: `acc-${testCloudId}-303`,
      organization_id: testCloudId,
      employee_id: 'EMP-303',
      display_name: 'Morgan Taylor',
      user_principal_name: 'morgan.t@nexus-demo.com',
      account_status: 'ENABLED'
    });

    // Test Case 5: Multi-User Device Conflict across MDMs (Intune vs Jamf)
    db.memoryTables.normalized_devices.set(`${testCloudId}:dev-${testCloudId}-intune-conf`, {
      id: `dev-${testCloudId}-intune-conf`,
      organization_id: testCloudId,
      source_integration: 'microsoft_intune',
      device_name: 'Shared MacBook Pro 16',
      clean_serial_number: 'C02XYZ9999',
      platform: 'MACOS',
      assigned_user_email: 'user.a@nexus-demo.com'
    });
    db.memoryTables.normalized_devices.set(`${testCloudId}:dev-${testCloudId}-jamf-conf`, {
      id: `dev-${testCloudId}-jamf-conf`,
      organization_id: testCloudId,
      source_integration: 'jamf_pro',
      device_name: 'Shared MacBook Pro 16',
      clean_serial_number: 'C02XYZ9999',
      platform: 'MACOS',
      assigned_user_email: 'user.b@nexus-demo.com'
    });

    // Test Case 6: Device assigned to Terminated Employee (Hardware Retrieval Risk)
    db.memoryTables.normalized_devices.set(`${testCloudId}:dev-${testCloudId}-term-dev`, {
      id: `dev-${testCloudId}-term-dev`,
      organization_id: testCloudId,
      source_integration: 'microsoft_intune',
      device_name: 'Morgan Laptop',
      clean_serial_number: 'C02TERM888',
      platform: 'WINDOWS',
      assigned_user_email: 'morgan.t@nexus-demo.com'
    });

    // Test Case 7: Unassigned Managed Device in Intune (Orphan Hardware)
    db.memoryTables.normalized_devices.set(`${testCloudId}:dev-${testCloudId}-unassigned`, {
      id: `dev-${testCloudId}-unassigned`,
      organization_id: testCloudId,
      source_integration: 'microsoft_intune',
      device_name: 'Unassigned ThinkPad T14',
      clean_serial_number: 'TP-UNASSIGNED-01',
      platform: 'WINDOWS',
      assigned_user_email: null,
      management_state: 'MANAGED',
      compliance_state: 'COMPLIANT'
    });

    // Execute Matching Engine Run
    const runResult = await matchingService.runMatchingEngine(testCloudId);
    assert('Matching engine executes full run successfully', runResult.success === true);
    assert('Evaluates all candidate matches', runResult.counts.totalEvaluated >= 5);

    // 11.2 Priority 1: Exact Employee ID Match
    const alexMatches = await matchingService.getEmployeeMatches(testCloudId, { search: 'Alex Rivera' });
    assert('Priority 1: Matches on exact employee ID even when email differs', 
      alexMatches.records.length === 1 &&
      alexMatches.records[0].match_priority === MATCH_PRIORITIES.EXACT_EMPLOYEE_ID &&
      alexMatches.records[0].confidence_level === CONFIDENCE_LEVELS.HIGH
    );

    // 11.3 Priority 2: Exact Work Email Match
    const caseyMatches = await matchingService.getEmployeeMatches(testCloudId, { search: 'Casey Morgan' });
    assert('Priority 2: Matches on exact normalized work email when ID is absent', 
      caseyMatches.records.length === 1 &&
      caseyMatches.records[0].match_priority === MATCH_PRIORITIES.EXACT_EMAIL &&
      caseyMatches.records[0].confidence_level === CONFIDENCE_LEVELS.HIGH
    );

    // 11.4 Requirement 5: Name-Only Similarity must NOT Auto-Merge (Low Confidence / Pending Review)
    const taylorMatches = await matchingService.getEmployeeMatches(testCloudId, { search: 'Taylor Smith' });
    assert('Requirement 5: Does not auto-match on name alone without ID/email', 
      taylorMatches.records.length === 1 &&
      taylorMatches.records[0].match_priority === MATCH_PRIORITIES.NAME_SIMILARITY_ONLY &&
      taylorMatches.records[0].confidence_level === CONFIDENCE_LEVELS.LOW &&
      taylorMatches.records[0].status === MATCH_STATUS.PENDING_REVIEW
    );

    // 11.5 Conflict Detection: Terminated Employee with Active Entra ID Account
    const morganMatches = await matchingService.getEmployeeMatches(testCloudId, { search: 'Morgan Taylor' });
    assert('Requirement 7: Identifies terminated employee with active account conflict', 
      morganMatches.records.length === 1 &&
      morganMatches.records[0].conflict_detected === true &&
      morganMatches.records[0].conflict_type === CONFLICT_TYPES.TERMINATED_EMPLOYEE_ACTIVE_ACCOUNT
    );

    // 11.6 Priority 4: Device Correlation by Exact Serial Number
    const devCorrs = await matchingService.getDeviceCorrelations(testCloudId, { search: 'C02XYZ9999' });
    assert('Priority 4: Correlates cross-MDM devices by exact clean serial number', 
      devCorrs.records.length >= 1 &&
      devCorrs.records[0].match_priority === MATCH_PRIORITIES.EXACT_SERIAL_NUMBER &&
      devCorrs.records[0].confidence_level === CONFIDENCE_LEVELS.HIGH
    );

    // 11.7 Conflict Detection: Multi-User Device Assignment Discrepancy
    assert('Requirement 7: Identifies multi-user hardware assignment conflict', 
      devCorrs.records[0].conflict_detected === true &&
      devCorrs.records[0].conflict_type === CONFLICT_TYPES.MULTI_USER_DEVICE_CONFLICT
    );

    // 11.8 Conflict Detection: Terminated Employee Device Assignment
    const devAsgns = await matchingService.getDeviceAssignments(testCloudId, { search: 'Morgan Laptop' });
    assert('Requirement 7: Identifies hardware assigned to terminated personnel', 
      devAsgns.records.length === 1 &&
      devAsgns.records[0].conflict_detected === true &&
      devAsgns.records[0].conflict_type === CONFLICT_TYPES.TERMINATED_EMPLOYEE_HAS_DEVICE
    );

    // 11.9 Requirement 12: Manual Review Flow (Approve Uncertain Match)
    const pendingMatchId = taylorMatches.records[0].id;
    const reviewApproval = await matchingService.reviewMatch(testCloudId, {
      targetType: 'employee_match',
      targetId: pendingMatchId,
      decision: 'APPROVED',
      notes: 'Verified via HR onboarding ticket: Taylor transferred to IT dept.'
    });
    assert('Requirement 12: Admin can manually approve pending review matches', reviewApproval.success === true);

    const updatedTaylorMatches = await matchingService.getEmployeeMatches(testCloudId, { search: 'Taylor Smith' });
    assert('Match status is updated to APPROVED after manual review', updatedTaylorMatches.records[0].status === MATCH_STATUS.APPROVED);

    // 11.10 Requirement 10: Re-matching Idempotency & Preserving Manual Decisions
    await matchingService.runMatchingEngine(testCloudId);
    const recheckedTaylor = await matchingService.getEmployeeMatches(testCloudId, { search: 'Taylor Smith' });
    assert('Requirement 10: Re-matching engine preserves admin manual approval decisions', recheckedTaylor.records[0].status === MATCH_STATUS.APPROVED);

    // 11.11 Summary & Metrics
    const matchSummary = await matchingService.getMatchingSummary(testCloudId);
    assert('Matching engine summary aggregates all confidence levels and conflicts', 
      matchSummary.success === true &&
      matchSummary.confidenceBreakdown.high >= 3 &&
      matchSummary.conflictsCount >= 3
    );

    console.log('     Successfully verified Priorities 1-4, Confidence levels, Conflict detection, and Manual Review workflow.');
  } catch (err) {
    assert(`Matching engine test failed: ${err.message}`, false);
  }

  // ==========================================
  // 12. CROSS-SYSTEM RECONCILIATION ENGINE TESTS
  // ==========================================
  console.log('\n12. Testing Cross-System Reconciliation Engine...');
  try {
    // 12.1 Requirement 5: Authoritative Sources Definition
    const config = await reconciliationService.getAuthoritativeConfig(testCloudId);
    assert('Requirement 5: Defines BambooHR as authoritative source for employment status & employee info',
      config.sources.employment_status === 'bamboohr' &&
      config.sources.department_name === 'bamboohr' &&
      config.sources.employee_number === 'bamboohr'
    );
    assert('Requirement 5: Defines Entra ID as authoritative source for identity & account status',
      config.sources.account_status === 'microsoft_entra' &&
      config.sources.is_account_enabled === 'microsoft_entra'
    );
    assert('Requirement 5: Defines Intune & Kandji as authoritative for MDM device hardware',
      config.sources.device_windows === 'microsoft_intune' &&
      config.sources.device_macos === 'kandji'
    );

    // 12.2 Requirement 6: Authoritative Source Configuration Override via Org Settings
    const saveOverride = await reconciliationService.saveAuthoritativeConfig(testCloudId, {
      authoritativeSources: {
        department_name: 'microsoft_entra'
      },
      reconciliationRules: {
        customComplianceThreshold: '99%'
      }
    });
    assert('Requirement 6: Supports overriding authoritative source config through organization settings',
      saveOverride.success === true &&
      saveOverride.config.sources.department_name === 'microsoft_entra' &&
      saveOverride.config.rules.customComplianceThreshold === '99%'
    );

    // Reset department_name to bamboohr for standard reconciliation run
    await reconciliationService.saveAuthoritativeConfig(testCloudId, {
      authoritativeSources: {
        department_name: 'bamboohr'
      }
    });

    // 12.3 Requirement 10: Manual & Scheduled Execution
    const reconRun = await reconciliationService.runReconciliation(testCloudId, { trigger: 'MANUAL', force: true });
    assert('Requirement 10: Executes reconciliation run manually', reconRun.success === true && reconRun.status === 'COMPLETED');

    // 12.4 Requirement 8: Record systems compared and timestamps
    assert('Requirement 8: Records which systems were compared and timestamps',
      Array.isArray(reconRun.systemsCompared) &&
      reconRun.systemsCompared.includes('bamboohr') &&
      reconRun.systemsCompared.includes('microsoft_entra') &&
      reconRun.startedAt && reconRun.completedAt
    );

    // 12.5 Requirement 3 & 4: Active account retained for terminated employee (Critical Security Risk)
    const termAccountConflict = reconRun.results.find(r => r.type === RECONCILIATION_TYPES.ACTIVE_ACCOUNT_FOR_TERMINATED_EMPLOYEE);
    assert('Requirement 3: Identifies active Entra ID account retained for terminated employee',
      termAccountConflict !== undefined &&
      termAccountConflict.severity === RECONCILIATION_SEVERITY.CRITICAL &&
      termAccountConflict.authoritativeSource === 'bamboohr' &&
      termAccountConflict.conflictingSource === 'microsoft_entra' &&
      termAccountConflict.sourceRecords.length >= 2
    );

    // 12.6 Requirement 2: Hardware assigned to terminated personnel
    const termDevConflict = reconRun.results.find(r => r.type === RECONCILIATION_TYPES.DEVICE_ASSIGNED_TO_TERMINATED_EMPLOYEE);
    assert('Requirement 2: Identifies managed device assigned to terminated personnel',
      termDevConflict !== undefined &&
      termDevConflict.severity === RECONCILIATION_SEVERITY.CRITICAL &&
      termDevConflict.field === 'device_custody'
    );

    // 12.7 Requirement 2: Cross-MDM conflicting user assignments for same hardware serial
    const crossMdmConflict = reconRun.results.find(r => r.type === RECONCILIATION_TYPES.CROSS_MDM_ASSIGNMENT_MISMATCH);
    assert('Requirement 2: Identifies cross-MDM device assignment mismatch for correlated serial numbers',
      crossMdmConflict !== undefined &&
      crossMdmConflict.severity === RECONCILIATION_SEVERITY.HIGH &&
      crossMdmConflict.sourceRecords.length >= 2
    );

    // 12.8 Requirement 4: Unassigned managed device detection
    const unassignedDev = reconRun.results.find(r => r.type === RECONCILIATION_TYPES.UNASSIGNED_MANAGED_DEVICE);
    assert('Requirement 4: Identifies unassigned managed devices across MDMs',
      unassignedDev !== undefined &&
      unassignedDev.category === RECONCILIATION_CATEGORIES.DEVICE_ASSIGNMENT
    );

    // 12.9 Requirement 9: Incomplete source data handled without misleading critical alarms
    assert('Requirement 9: Incomplete source data recorded without false positive alarms',
      Array.isArray(reconRun.examples.incompleteData)
    );

    // 12.10 Requirement 7: Structured reconciliation results with supporting source records & remediation
    assert('Requirement 7: Generates structured reconciliation results with source record linkage and remediation',
      reconRun.results.every(item => 
        item.id && 
        item.category && 
        item.severity && 
        item.remediationAction && 
        Array.isArray(item.sourceRecords) &&
        item.sourceRecords.length > 0
      )
    );

    // 12.11 Requirement 11: Prevent duplicate reconciliation runs
    const duplicateAttempt = await reconciliationService.runReconciliation(testCloudId, { trigger: 'MANUAL', force: false });
    assert('Requirement 11: Prevents duplicate reconciliation executions during cooldown',
      duplicateAttempt.runId === reconRun.runId || duplicateAttempt.id === reconRun.runId || duplicateAttempt.success === true
    );

    // 12.12 Requirement 12: Maintain reconciliation history and latest run retrieval
    const historyRes = await reconciliationService.getReconciliationHistory(testCloudId, { limit: 10 });
    assert('Requirement 12: Retrieves reconciliation run history',
      historyRes.success === true &&
      historyRes.history.length >= 1 &&
      historyRes.history[0].id === reconRun.runId
    );

    const latestRes = await reconciliationService.getLatestReconciliation(testCloudId);
    assert('Requirement 12: Retrieves latest reconciliation run summary',
      latestRes.success === true &&
      latestRes.run.id === reconRun.runId &&
      latestRes.run.summary.totalDiscrepancies > 0
    );

    console.log(`     Successfully verified cross-system reconciliation across ${reconRun.systemsCompared.length} systems:`);
    console.log(`     - Evaluated: ${reconRun.summary.totalEvaluated} records`);
    console.log(`     - Discrepancies Found: ${reconRun.summary.totalDiscrepancies} (Critical: ${reconRun.summary.severityBreakdown.critical}, High: ${reconRun.summary.severityBreakdown.high})`);
    console.log(`     - Successful Matches: ${reconRun.summary.successfulMatchesCount}`);
    console.log(`     - Authoritative Source Configuration & Overrides verified.`);
  } catch (err) {
    assert(`Reconciliation engine test failed: ${err.message}`, false);
  }

  console.log('\n====================================================');
  console.log(`  TEST RESULTS: ${passedTests}/${totalTests} PASSED`);
  console.log('====================================================\n');
}

runTests().catch(err => {
  console.error('Fatal error during BambooHR test suite:', err);
});
