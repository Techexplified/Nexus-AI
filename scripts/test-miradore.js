import { miradoreService, sanitizeSiteName, buildMiradoreEndpoints, parseMiradoreXml } from '../src/services/miradoreService.js';
import { storageService } from '../src/services/storageService.js';
import { sourceDataService } from '../src/services/sourceDataService.js';
import { normalizationService } from '../src/services/normalizationService.js';
import { matchingService } from '../src/services/matchingService.js';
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

async function runMiradoreSuite() {
  console.log('\n====================================================');
  console.log('  NEXUS AI - MIRADORE MDM CONNECTOR TEST SUITE');
  console.log('====================================================\n');

  const testOrgId = `org-miradore-${Date.now()}`;

  // 1. Site Name Sanitization
  console.log('1. Testing Miradore Site Name Sanitization...');
  assert(sanitizeSiteName('explified') === 'explified', 'Handles plain site name');
  assert(sanitizeSiteName('https://explified.online.miradore.com') === 'explified', 'Strips https:// and .online.miradore.com suffix');
  assert(sanitizeSiteName('http://Explified.miradore.com/something') === 'explified', 'Normalizes casing and trims paths');
  assert(sanitizeSiteName('  acme_corp-123  ') === 'acme_corp-123', 'Allows dashes and underscores');

  // 2. Endpoint Generation
  console.log('\n2. Testing Endpoint Generation...');
  const endpoints = buildMiradoreEndpoints('explified');
  assert(endpoints.v1DeviceUrl === 'https://explified.online.miradore.com/API/Device', 'Generates API v1 Device URL');
  assert(endpoints.v2BaseUrl === 'https://online.miradore.com', 'Generates API v2 Base URL');
  assert(endpoints.v2CustomAttributeUrl(1) === 'https://online.miradore.com/api/v2/Device/1/CustomAttribute', 'Generates API v2 CustomAttribute endpoint for device 1');

  // 3. XML Parser
  console.log('\n3. Testing XML Parser for Miradore API v1...');
  const sampleXml = `
    <Content>
      <Items count="2">
        <Device>
          <ID>101</ID>
          <DeviceName>Charlotte-MacBook</DeviceName>
          <Status>Active</Status>
          <OnlineStatus>Online</OnlineStatus>
          <InvDevice>
            <SerialNumber>C02F1234MD6R</SerialNumber>
            <Manufacturer>Apple</Manufacturer>
            <Model>MacBook Pro</Model>
            <IMEI></IMEI>
            <ReportDate>2026-11-09T10:00:00Z</ReportDate>
          </InvDevice>
          <OperatingSystem>
            <Name>macOS</Name>
            <Version>14.4.1</Version>
          </OperatingSystem>
          <User>
            <Name>Charlotte Abbott</Name>
            <Email>charlotte.abbott@explified.com</Email>
            <Firstname>Charlotte</Firstname>
            <Lastname>Abbott</Lastname>
          </User>
        </Device>
      </Items>
    </Content>
  `;
  const parsed = parseMiradoreXml(sampleXml);
  assert(Array.isArray(parsed) && parsed.length === 1, 'Parses device items from XML');
  assert(parsed[0].ID === '101', 'Extracts device ID');
  assert(parsed[0].DeviceName === 'Charlotte-MacBook', 'Extracts DeviceName');
  assert(parsed[0].InvDevice.SerialNumber === 'C02F1234MD6R', 'Extracts nested InvDevice SerialNumber');
  assert(parsed[0].OperatingSystem.Name === 'macOS', 'Extracts nested OperatingSystem Name');
  assert(parsed[0].User.Email === 'charlotte.abbott@explified.com', 'Extracts nested User Email');

  // 4. Secure Credential Storage & Encryption
  console.log('\n4. Testing Secure Credential Storage & Tenant Scoping...');
  await storageService.saveMiradoreConfig(testOrgId, {
    siteName: 'explified',
    apiKey: 'secret_miradore_key_998877',
    baseUrl: 'https://online.miradore.com'
  });

  const publicConfig = await storageService.getMiradoreConfig(testOrgId, false);
  assert(publicConfig.siteName === 'explified', 'Stores siteName');
  assert(publicConfig.hasApiKey === true, 'Flags hasApiKey as true');
  assert(publicConfig.apiKey === undefined, 'Redacts plain text apiKey from public config read');

  const privateConfig = await storageService.getMiradoreConfig(testOrgId, true);
  assert(privateConfig.apiKey === 'secret_miradore_key_998877', 'Retrieves decrypted apiKey when withSecrets is true');

  // 5. Connection Test
  console.log('\n5. Testing Connection Validation...');
  const testConnResult = await miradoreService.testConnection({
    siteName: 'explified',
    apiKey: 'secret_miradore_key_998877'
  });
  assert(testConnResult.success === true, 'Connection test succeeds with valid credentials');
  assert(testConnResult.siteName === 'explified', 'Returns sanitized siteName');

  const failResult = await miradoreService.testConnection({ siteName: '', apiKey: '' });
  assert(failResult.success === false, 'Rejects empty credentials');

  // 6. Device Ingestion & Source Data Repository
  console.log('\n6. Testing Device Ingestion into Database...');
  const rawDevices = await miradoreService.fetchDevicesFromApi(privateConfig);
  assert(rawDevices.length > 0, `Fetches ${rawDevices.length} devices from provider`);

  const jobId = await sourceDataService.startSyncJob(testOrgId, 'miradore', 'miradore');
  const ingestResult = await sourceDataService.ingestMiradoreDevices(testOrgId, jobId, rawDevices);
  assert(ingestResult.stored === rawDevices.length, `Stored ${ingestResult.stored} devices in source_miradore_devices`);

  const storedRec = db.memoryTables.source_miradore_devices.get(`${testOrgId}:1`);
  assert(storedRec !== undefined, 'Device 1 found in repository');
  assert(storedRec.serial_number === 'C02G12ABMD6R', 'Contains correct serial number');
  assert(storedRec.assigned_user_email === 'charlotte.abbott@explified.com', 'Contains assigned user email');

  // 7. Normalization Pipeline
  console.log('\n7. Testing Device Normalization Pipeline...');
  const normResult = await normalizationService.normalizeDevices(testOrgId);
  assert(normResult.stored >= rawDevices.length, `Normalized ${normResult.stored} devices`);

  const normDev = db.memoryTables.normalized_devices.get(`${testOrgId}:dev-${testOrgId}-C02G12ABMD6R`);
  assert(normDev !== undefined, 'Normalized device exists with clean serial ID');
  assert(normDev.platform === 'MACOS', 'Correctly normalized platform to MACOS');
  assert(normDev.manufacturer === 'Apple', 'Correctly identified manufacturer as Apple');
  assert(normDev.source_integration === 'miradore', 'Tracks source_integration as miradore');

  // 8. Cross-MDM & Device Custody Matching Engine
  console.log('\n8. Testing Reconciliation & Matching Engine Integration...');
  const matchResult = await matchingService.runMatchingEngine(testOrgId);
  assert(matchResult !== null && matchResult !== undefined, 'Matching engine executed successfully');
  
  const status = await miradoreService.getConnectionStatus(testOrgId);
  assert(status.status === 'Connected', 'Status reports Connected');
  assert(status.name === 'Miradore MDM', 'Integration name is Miradore MDM');

  console.log('\n====================================================');
  console.log(`  MIRADORE TEST RESULTS: ${passed}/${passed + failed} PASSED`);
  console.log('====================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runMiradoreSuite().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});

