import api, { route, asUser, asApp } from '@forge/api';
import { storageService } from './storageService.js';
import { connectorSyncStateService } from './connectorSyncStateService.js';
import { db } from './db.js';
import { isTestTenant } from './config.js';
import { 
  normalizeSerialNumber, 
  normalizeEmail, 
  normalizeComplianceState, 
  normalizeDeviceName 
} from './normalizationService.js';

/**
 * Jira Assets (formerly Insight) Service
 * Queries JSM Assets workspace and CMDB objects via Atlassian Forge REST API.
 */

// Fallback high-fidelity asset records for development, sandbox, or Jira sites without active Assets CMDB schemas
// Mapped to actual BambooHR employee directory (trial0913dc65.bamboohr.com)
const SAMPLE_ASSETS = [
  {
    id: 'ast-101',
    key: 'AST-09412',
    name: 'MacBook Pro 16" (M3 Max - 64GB)',
    objectType: 'Laptops',
    custodian: 'Eric Asture',
    custodianEmail: 'eric.asture@trial0913dc65.bamboohr.com',
    status: 'Compliant',
    statusColor: '#006644',
    serial: 'C02EA9012MD1',
    manufacturer: 'Apple',
    model: 'MacBookPro18,1',
    cost: '$3,899',
    location: 'Dublin, Ireland',
    lastUpdated: 'Today, 08:30'
  },
  {
    id: 'ast-102',
    key: 'AST-09413',
    name: 'Dell XPS 15 9530 (i9 - 32GB)',
    objectType: 'Laptops',
    custodian: 'Charlotte Abbott',
    custodianEmail: 'charlotte.abbott@trial0913dc65.bamboohr.com',
    status: 'Compliant',
    statusColor: '#006644',
    serial: '8XKCABB01L9',
    manufacturer: 'Dell',
    model: 'XPS 15 9530',
    cost: '$2,499',
    location: 'London, UK',
    lastUpdated: 'Today, 08:15'
  },
  {
    id: 'ast-103',
    key: 'AST-09414',
    name: 'MacBook Pro 14" (M3 Pro - 18GB)',
    objectType: 'Laptops',
    custodian: 'Maja Andev',
    custodianEmail: 'maja.andev@trial0913dc65.bamboohr.com',
    status: 'Compliant',
    statusColor: '#006644',
    serial: 'C02MAJA8821P',
    manufacturer: 'Apple',
    model: 'MacBookPro19,2',
    cost: '$2,399',
    location: 'Berlin, Germany',
    lastUpdated: 'Yesterday, 17:45'
  },
  {
    id: 'ast-104',
    key: 'AST-09415',
    name: 'Lenovo ThinkPad X1 Carbon Gen 11',
    objectType: 'Laptops',
    custodian: 'Preston Booth',
    custodianEmail: 'preston.booth@trial0913dc65.bamboohr.com',
    status: 'Compliant',
    statusColor: '#006644',
    serial: 'PFBOOTH212',
    manufacturer: 'Lenovo',
    model: 'ThinkPad X1',
    cost: '$2,199',
    location: 'London, UK',
    lastUpdated: 'Yesterday, 16:20'
  },
  {
    id: 'ast-105',
    key: 'AST-09416',
    name: 'MacBook Pro 16" (M2 Pro - 32GB)',
    objectType: 'Laptops',
    custodian: 'Lindsay Hadaway',
    custodianEmail: 'lindsay.hadaway@trial0913dc65.bamboohr.com',
    status: 'Compliant',
    statusColor: '#006644',
    serial: 'C02HADA5301',
    manufacturer: 'Apple',
    model: 'MacBookPro18,2',
    cost: '$3,199',
    location: 'Athens, Greece',
    lastUpdated: '2 days ago'
  },
  {
    id: 'ast-106',
    key: 'AST-09417',
    name: 'MacBook Pro 14" (M2 Max - 32GB)',
    objectType: 'Laptops',
    custodian: 'Holly Hartley',
    custodianEmail: 'holly.hartley@trial0913dc65.bamboohr.com',
    status: 'Compliant',
    statusColor: '#006644',
    serial: 'C02HART107X',
    manufacturer: 'Apple',
    model: 'MacBookPro18,3',
    cost: '$2,899',
    location: 'London, UK',
    lastUpdated: '3 days ago'
  },
  {
    id: 'ast-107',
    key: 'AST-09418',
    name: 'MacBook Air 15" M2 (16GB)',
    objectType: 'Laptops',
    custodian: 'Marie Hamm',
    custodianEmail: 'marie.hamm@trial0913dc65.bamboohr.com',
    status: 'Compliant',
    statusColor: '#006644',
    serial: 'C02HAMM4199',
    manufacturer: 'Apple',
    model: 'MacBookAir15,1',
    cost: '$1,699',
    location: 'London, UK',
    lastUpdated: '3 days ago'
  },
  {
    id: 'ast-108',
    key: 'AST-09419',
    name: 'Dell Precision 5680 Workstation',
    objectType: 'Laptops',
    custodian: 'Adam Hunter',
    custodianEmail: 'adam.hunter@trial0913dc65.bamboohr.com',
    status: 'Compliant',
    statusColor: '#006644',
    serial: '9YHUNTER401',
    manufacturer: 'Dell',
    model: 'Precision 5680',
    cost: '$3,450',
    location: 'London, UK',
    lastUpdated: '4 days ago'
  },
  {
    id: 'ast-109',
    key: 'AST-09420',
    name: 'MacBook Pro 16" (M1 Max)',
    objectType: 'Laptops',
    custodian: 'Michael Jarsdel',
    custodianEmail: 'michael.jarsdel@trial0913dc65.bamboohr.com',
    status: 'Compliant',
    statusColor: '#006644',
    serial: 'C02JARS4402',
    manufacturer: 'Apple',
    model: 'MacBookPro18,1',
    cost: '$3,299',
    location: 'London, UK',
    lastUpdated: 'Oct 24, 2026'
  },
  {
    id: 'ast-110',
    key: 'AST-09421',
    name: 'Lenovo ThinkPad P1 Gen 6',
    objectType: 'Laptops',
    custodian: 'Anthony Larsen',
    custodianEmail: 'anthony.larsen@trial0913dc65.bamboohr.com',
    status: 'Compliant',
    statusColor: '#006644',
    serial: 'PFLARSEN391',
    manufacturer: 'Lenovo',
    model: 'ThinkPad P1',
    cost: '$2,950',
    location: 'London, UK',
    lastUpdated: 'Oct 22, 2026'
  },
  {
    id: 'ast-111',
    key: 'AST-09422',
    name: 'HP EliteBook 840 G10',
    objectType: 'Laptops',
    custodian: 'Dallon Christensen',
    custodianEmail: 'dallon.christensen@trial0913dc65.bamboohr.com',
    status: 'Compliant',
    statusColor: '#006644',
    serial: '5CGCHRIS751',
    manufacturer: 'HP',
    model: 'EliteBook 840 G10',
    cost: '$1,899',
    location: 'Athens, Greece',
    lastUpdated: 'Oct 20, 2026'
  },
  {
    id: 'ast-112',
    key: 'AST-09423',
    name: 'Dell Latitude 7440 Ultrabook',
    objectType: 'Laptops',
    custodian: 'Yasmine Dean',
    custodianEmail: 'yasmine.dean@trial0913dc65.bamboohr.com',
    status: 'Compliant',
    statusColor: '#006644',
    serial: '7XKDEAN5810',
    manufacturer: 'Dell',
    model: 'Latitude 7440',
    cost: '$1,750',
    location: 'Dubai, UAE',
    lastUpdated: 'Oct 19, 2026'
  },
  {
    id: 'ast-113',
    key: 'AST-09424',
    name: 'MacBook Air 13" M2',
    objectType: 'Laptops',
    custodian: 'Ashley Adams',
    custodianEmail: 'ashley.adams@trial0913dc65.bamboohr.com',
    status: 'Compliant',
    statusColor: '#006644',
    serial: 'C02ADAMS021',
    manufacturer: 'Apple',
    model: 'MacBookAir14,2',
    cost: '$1,299',
    location: 'London, UK',
    lastUpdated: 'Oct 18, 2026'
  },
  {
    id: 'ast-114',
    key: 'AST-09425',
    name: 'iPhone 15 Pro 256GB Enterprise',
    objectType: 'Mobile Devices',
    custodian: 'Eric Asture',
    custodianEmail: 'eric.asture@trial0913dc65.bamboohr.com',
    status: 'Compliant',
    statusColor: '#006644',
    serial: 'DNQASTURE99',
    manufacturer: 'Apple',
    model: 'iPhone 15 Pro',
    cost: '$1,099',
    location: 'Dublin, Ireland',
    lastUpdated: 'Oct 15, 2026'
  },
  // Unassigned IT Depot Hardware (Test Case for Unassigned Hardware Alert)
  {
    id: 'ast-115',
    key: 'AST-09426',
    name: 'Dell XPS 13 Plus (In Stock Depot)',
    objectType: 'Laptops',
    custodian: null,
    custodianEmail: null,
    status: 'In Stock',
    statusColor: '#6554C0',
    serial: '8XKUNASGN01',
    manufacturer: 'Dell',
    model: 'XPS 13 Plus 9320',
    cost: '$1,650',
    location: 'Dublin IT Depot',
    lastUpdated: 'Today, 09:00'
  },
  {
    id: 'ast-116',
    key: 'AST-09427',
    name: 'MacBook Pro 14" M3 (Spare Pool)',
    objectType: 'Laptops',
    custodian: null,
    custodianEmail: null,
    status: 'In Stock',
    statusColor: '#6554C0',
    serial: 'C02UNASGN02',
    manufacturer: 'Apple',
    model: 'MacBookPro19,1',
    cost: '$1,999',
    location: 'London HQ IT Storage',
    lastUpdated: 'Yesterday, 14:10'
  }
];

export const jiraAssetsService = {
  /**
   * Retrieves Assets Workspace ID from JSM REST API
   */
  async getWorkspaceId() {
    try {
      const reqFn = (typeof asUser === 'function' ? asUser() : null)?.requestJira ||
                    (typeof asApp === 'function' ? asApp() : null)?.requestJira ||
                    api?.requestJira;

      if (typeof reqFn !== 'function') return null;

      // Primary endpoint for JSM Assets workspace
      const response = await reqFn(route`/rest/servicedeskapi/assets/workspace`);
      if (response && response.ok) {
        const data = await response.json();
        const list = data.values || (Array.isArray(data) ? data : []);
        if (list.length > 0 && list[0].workspaceId) {
          return list[0].workspaceId;
        }
      }

      // Legacy fallback endpoint
      const legacyRes = await reqFn(route`/rest/servicedeskapi/insight/workspace`);
      if (legacyRes && legacyRes.ok) {
        const legacyData = await legacyRes.json();
        const list = legacyData.values || (Array.isArray(legacyData) ? legacyData : []);
        if (list.length > 0 && list[0].workspaceId) {
          return list[0].workspaceId;
        }
      }
    } catch (err) {
      console.warn('Jira Assets workspace check notice:', err.message);
    }
    return null;
  },

  /**
   * Explicitly tests live connectivity to Jira Assets (Insight) REST API and connects the tenant
   */
  async connect(cloudId) {
    const reqFn = (typeof asUser === 'function' ? asUser() : null)?.requestJira ||
                  (typeof asApp === 'function' ? asApp() : null)?.requestJira ||
                  api?.requestJira;

    const isTest = isTestTenant(cloudId);
    let apiReachable = false;
    let workspaceId = null;
    let apiError = null;

    if (typeof reqFn === 'function') {
      try {
        let wsRes = await reqFn(route`/rest/servicedeskapi/assets/workspace`);
        if (!wsRes || (!wsRes.ok && wsRes.status === 404)) {
          wsRes = await reqFn(route`/rest/servicedeskapi/insight/workspace`);
        }
        if (wsRes && wsRes.ok) {
          apiReachable = true;
          const data = await wsRes.json().catch(() => ({}));
          const list = data.values || (Array.isArray(data) ? data : []);
          if (list.length > 0 && list[0].workspaceId) {
            workspaceId = list[0].workspaceId;
          }
        } else if (wsRes) {
          if (wsRes.status === 401 || wsRes.status === 403) {
            apiError = `Jira Assets permission denied (HTTP ${wsRes.status}). Ensure JSM Assets app and read:cmdb-object:jira scope are authorized.`;
          } else {
            // Fallback check: verify general Jira Cloud user API is reachable cleanly
            const meRes = await reqFn(route`/rest/api/3/myself`);
            if (meRes && meRes.ok) {
              apiReachable = true;
            } else {
              apiError = `Jira Assets workspace endpoint returned HTTP ${wsRes.status}.`;
            }
          }
        }
      } catch (err) {
        apiError = err?.message || 'Unable to communicate with Jira Cloud Assets API.';
      }
    } else if (!isTest) {
      apiError = 'Jira Cloud Forge API context is unavailable in standalone mode. Deploy or open inside Jira Cloud to connect live.';
    }

    if (!apiReachable && !isTest) {
      throw new Error(apiError || 'Failed to connect to Jira Assets REST API.');
    }

    // API verified — mark explicitly connected and fetch live CMDB assets
    await storageService.saveConfig(cloudId, {
      jiraAssetsConnected: true,
      jiraAssetsWorkspaceId: workspaceId || null,
      jiraAssetsConnectedAt: new Date().toISOString()
    });

    const assetsResult = await this.getAssets(cloudId, { markConnected: true });
    await storageService.logAuditEvent(cloudId, {
      type: 'auth',
      iconType: 'success',
      title: 'Jira Assets Connected',
      desc: `Connected Jira Assets CMDB gateway (${assetsResult.count || 0} asset records discovered).`,
      actor: 'Nexus AI'
    });

    return {
      ...assetsResult,
      connected: true,
      workspaceId: workspaceId || assetsResult.workspaceId
    };
  },

  /**
   * Disconnects Jira Assets integration for this tenant
   */
  async disconnect(cloudId) {
    await Promise.all([
      storageService.saveConfig(cloudId, {
        jiraAssetsConnected: false,
        jiraAssetsCount: 0,
        jiraAssetsLastSync: 'Never',
        jiraAssetsLastSyncAt: null,
        jiraAssetsWorkspaceId: null
      }),
      connectorSyncStateService.recordSync(cloudId, 'jiraAssets', {
        recordCount: 0,
        status: 'Not Connected',
        syncedAt: null
      })
    ]);
    return { success: true, status: 'Not Connected' };
  },

  /**
   * Fetches Live Assets from Jira Assets / Insight REST API
   */
  async getAssets(cloudId, options = {}) {
    let workspaceId = null;
    let liveObjects = null;
    let rawResponse = null;

    try {
      workspaceId = await this.getWorkspaceId();

      if (workspaceId) {
        const reqFn = (typeof asUser === 'function' ? asUser() : null)?.requestJira ||
                      (typeof asApp === 'function' ? asApp() : null)?.requestJira ||
                      api?.requestJira;

        if (typeof reqFn === 'function') {
          const aqlRes = await reqFn(route`/jsm/assets/workspace/${workspaceId}/v1/object/aql`, {
            method: 'POST',
            headers: {
              'Accept': 'application/json',
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              qlQuery: 'order by created DESC',
              includeAttributes: true
            })
          });

          if (aqlRes && aqlRes.ok) {
            const aqlData = await aqlRes.json();
            rawResponse = aqlData;
            const entries = aqlData.values || (Array.isArray(aqlData) ? aqlData : []);

            if (entries.length > 0) {
              liveObjects = entries.map((obj, idx) => {
                const attrs = obj.attributes || [];
                const getAttr = (name) => {
                  const found = attrs.find(a => (a.objectTypeAttribute?.name || '').toLowerCase() === name.toLowerCase());
                  return found?.objectAttributeValues?.[0]?.value || null;
                };

                return {
                  id: obj.id || `ast-live-${idx}`,
                  key: obj.objectKey || `AST-${obj.id || idx}`,
                  name: obj.label || obj.name || `Asset ${obj.objectKey || idx}`,
                  objectType: obj.objectType?.name || 'Hardware',
                  custodian: getAttr('User') || getAttr('Owner') || getAttr('Custodian') || 'Assigned User',
                  custodianEmail: getAttr('Email') || 'user@company.com',
                  status: getAttr('Status') || 'Compliant',
                  statusColor: '#006644',
                  serial: getAttr('Serial Number') || getAttr('Serial') || `SN-${obj.id || idx}`,
                  manufacturer: getAttr('Manufacturer') || 'Authoritative Vendor',
                  model: getAttr('Model') || obj.objectType?.name || 'Hardware Model',
                  cost: getAttr('Cost') || '—',
                  location: getAttr('Location') || 'Authoritative Org',
                  lastUpdated: obj.updated || 'Just now'
                };
              });
            }
          }
        }
      }
    } catch (err) {
      console.warn('Error fetching live Jira Assets from CMDB gateway:', err.message);
    }

    const isLive = Boolean(liveObjects && liveObjects.length > 0);
    const isTest = isTestTenant(cloudId);
    const finalAssets = isLive ? liveObjects : (isTest ? SAMPLE_ASSETS : []);
    const existingCfg = (await storageService.getConfig(cloudId)) || {};
    const isExplicitlyConnected = Boolean(options.markConnected || existingCfg.jiraAssetsConnected === true);

    // NEVER auto-connect Jira Assets on background reads — only persist Connected sync state when explicitly connected
    const syncedAtIso = new Date().toISOString();
    if (isExplicitlyConnected) {
      await Promise.all([
        storageService.saveConfig(cloudId, {
          jiraAssetsConnected: true,
          jiraAssetsCount: finalAssets.length,
          jiraAssetsLastSync: connectorSyncStateService.formatSyncTimestamp(syncedAtIso),
          jiraAssetsLastSyncAt: syncedAtIso,
          jiraAssetsWorkspaceId: workspaceId || null
        }),
        connectorSyncStateService.recordSync(cloudId, 'jiraAssets', {
          recordCount: finalAssets.length,
          status: 'Connected',
          syncedAt: syncedAtIso
        })
      ]);
    }

    // Ingest into Neon database: source_records and normalized_devices (bulk multi-row upserts)
    // ONLY ingest if there are real or test assets - NEVER insert dummy rows into a clean tenant
    if (finalAssets.length > 0) {
      const srcRowMap = new Map();
    const normDevRowMap = new Map();
    for (const asset of finalAssets) {
      const sourceRecordId = String(asset.key || asset.id);
      const title = asset.name || `Asset ${sourceRecordId}`;
      const subtitle = `${asset.objectType || 'Hardware'} • ${asset.custodian || 'Unassigned'}`;
      const status = asset.status || 'Active';

      srcRowMap.set(sourceRecordId, [
        `rec-asset-${cloudId}-${sourceRecordId}`,
        cloudId,
        sourceRecordId,
        title,
        subtitle,
        status,
        JSON.stringify(asset)
      ]);

      db.memoryTables.source_records.set(`${cloudId}:jira_assets:hardware_asset:${sourceRecordId}`, {
        id: `rec-asset-${cloudId}-${sourceRecordId}`,
        organization_id: cloudId,
        integration_id: 'jiraAssets',
        provider: 'jira_assets',
        source_record_id: sourceRecordId,
        source_record_type: 'hardware_asset',
        title,
        subtitle,
        status,
        raw_data: asset,
        fetched_at: new Date().toISOString(),
        last_updated_at: new Date().toISOString()
      });

      // Normalize hardware assets into normalized_devices
      if (asset.serial || asset.objectType === 'Laptops' || asset.objectType === 'Mobile Devices') {
        const cleanSerial = normalizeSerialNumber(asset.serial);
        const devId = `dev-${cloudId}-jira-${cleanSerial || sourceRecordId}`;
        let platform = 'OTHER';
        const nameLower = (asset.name || '').toLowerCase();
        if (nameLower.includes('macbook') || nameLower.includes('mac') || (asset.manufacturer || '').toLowerCase().includes('apple')) {
          platform = 'MACOS';
        } else if (nameLower.includes('dell') || nameLower.includes('thinkpad') || nameLower.includes('windows')) {
          platform = 'WINDOWS';
        } else if (nameLower.includes('iphone')) {
          platform = 'IOS';
        }

        const assignedEmail = normalizeEmail(asset.custodianEmail);
        const compState = normalizeComplianceState(asset.status);

        const normDev = {
          id: devId,
          organization_id: cloudId,
          source_integration: 'jira_assets',
          source_record_id: sourceRecordId,
          device_name: normalizeDeviceName(asset.name),
          serial_number: asset.serial,
          clean_serial_number: cleanSerial,
          model: asset.model || asset.objectType,
          manufacturer: asset.manufacturer || 'Authoritative Vendor',
          platform,
          os_name: platform === 'MACOS' ? 'macOS' : platform === 'WINDOWS' ? 'Windows' : 'iOS',
          os_version: null,
          assigned_user_email: assignedEmail,
          assigned_user_name: asset.custodian,
          compliance_state: compState,
          management_state: 'MANAGED',
          last_check_in_at: new Date().toISOString(),
          source_metadata: { assetKey: asset.key, objectType: asset.objectType, location: asset.location, cost: asset.cost },
          normalized_at: new Date().toISOString()
        };

        db.memoryTables.normalized_devices.set(`${cloudId}:${devId}`, normDev);

        normDevRowMap.set(sourceRecordId, [
          devId, cloudId, sourceRecordId, normDev.device_name, asset.serial, cleanSerial,
          normDev.model, normDev.manufacturer, platform, normDev.os_name, assignedEmail,
          asset.custodian, compState, 'MANAGED', JSON.stringify(normDev.source_metadata)
        ]);

        const refId = `ref-dev-${devId}-jira_assets`;
        db.memoryTables.normalized_source_references.set(`${cloudId}:device:${devId}:jira_assets`, {
          id: refId,
          organization_id: cloudId,
          normalized_entity_type: 'device',
          normalized_entity_id: devId,
          source_integration: 'jira_assets',
          source_table: 'source_records',
          source_record_id: sourceRecordId,
          source_fetched_at: new Date().toISOString(),
          linked_at: new Date().toISOString()
        });
      }
    }

    await db.bulkQuery(
      `INSERT INTO source_records (
        id, organization_id, integration_id, provider, source_record_id,
        source_record_type, title, subtitle, status, raw_data, fetched_at, last_updated_at
      ) VALUES`,
      Array.from(srcRowMap.values()),
      (p) => `($${p}, $${p+1}, 'jiraAssets', 'jira_assets', $${p+2}, 'hardware_asset', $${p+3}, $${p+4}, $${p+5}, $${p+6}, NOW(), NOW())`,
      `ON CONFLICT (organization_id, provider, source_record_type, source_record_id) DO UPDATE SET
        title = EXCLUDED.title,
        subtitle = EXCLUDED.subtitle,
        status = EXCLUDED.status,
        raw_data = EXCLUDED.raw_data,
        last_updated_at = NOW()`,
      50
    );

    await db.bulkQuery(
      `INSERT INTO normalized_devices (
        id, organization_id, source_integration, source_record_id,
        device_name, serial_number, clean_serial_number, model,
        manufacturer, platform, os_name, assigned_user_email,
        assigned_user_name, compliance_state, management_state,
        last_check_in_at, source_metadata, normalized_at
      ) VALUES`,
      Array.from(normDevRowMap.values()),
      (p) => `($${p}, $${p+1}, 'jira_assets', $${p+2}, $${p+3}, $${p+4}, $${p+5}, $${p+6}, $${p+7}, $${p+8}, $${p+9}, $${p+10}, $${p+11}, $${p+12}, $${p+13}, NOW(), $${p+14}, NOW())`,
      `ON CONFLICT (organization_id, source_integration, source_record_id) DO UPDATE SET
        device_name = EXCLUDED.device_name,
        serial_number = EXCLUDED.serial_number,
        clean_serial_number = EXCLUDED.clean_serial_number,
        model = EXCLUDED.model,
        manufacturer = EXCLUDED.manufacturer,
        platform = EXCLUDED.platform,
        assigned_user_email = EXCLUDED.assigned_user_email,
        assigned_user_name = EXCLUDED.assigned_user_name,
        compliance_state = EXCLUDED.compliance_state,
        source_metadata = EXCLUDED.source_metadata,
        normalized_at = NOW()`,
        50
      );
    }

    return {
      success: true,
      count: finalAssets.length,
      workspaceId,
      isLive,
      source: isLive ? 'Jira Assets Gateway' : (isTest ? 'Authoritative Hardware Schema (Test)' : 'Jira Cloud Assets REST API'),
      assets: finalAssets,
      raw: rawResponse || {
        workspaceId: workspaceId || null,
        count: finalAssets.length,
        objects: finalAssets,
        note: isLive ? 'Live CMDB integration active. Data synced via Forge product fetch.' : (isTest ? 'Test mode CMDB mock active.' : 'No Jira Assets CMDB objects found on this site.')
      },
      fetchedAt: new Date().toISOString()
    };
  }
};

