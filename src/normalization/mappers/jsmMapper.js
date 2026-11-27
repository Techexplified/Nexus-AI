import { createCanonicalServiceRecord } from '../schemas/canonicalSchemas.js';
import { normalizeEmail } from '../../services/normalizationService.js';

function parseSafeIsoTimestamp(rawDate) {
  if (!rawDate) return new Date().toISOString();
  const parsed = new Date(rawDate);
  if (!isNaN(parsed.getTime()) && !/^[a-zA-Z\s,]+$/.test(String(rawDate).trim())) {
    return parsed.toISOString();
  }
  const str = String(rawDate).toLowerCase().trim();
  const now = Date.now();
  if (str.includes('2 days ago') || str.includes('2 days')) return new Date(now - 2 * 86400000).toISOString();
  if (str.includes('3 days ago') || str.includes('3 days')) return new Date(now - 3 * 86400000).toISOString();
  if (str.includes('yesterday')) return new Date(now - 86400000).toISOString();
  if (str.includes('today') || str.includes('recently')) return new Date(now - 3600000).toISOString();
  const daysMatch = str.match(/(\d+)\s*days?\s*ago/);
  if (daysMatch) return new Date(now - parseInt(daysMatch[1]) * 86400000).toISOString();
  const hoursMatch = str.match(/(\d+)\s*hours?\s*ago/);
  if (hoursMatch) return new Date(now - parseInt(hoursMatch[1]) * 3600000).toISOString();
  return new Date().toISOString();
}

export const jsmMapper = {
  sourceSystem: 'JSM',

  /**
   * Maps a Jira Service Management issue/request to a Canonical Service Record
   */
  mapToCanonical(rawPayload = {}, tenantId = 'default-tenant') {
    const raw = rawPayload.rawPayload || rawPayload.raw_data || rawPayload;
    const extId = String(raw.key || raw.id || 'unknown-jsm-ticket');

    const issueKey = raw.key || extId;
    const issueId = String(raw.id || extId);
    const issueType = raw.requestType || raw.issueType || raw.issuetype?.name || 'Service Request';
    const summary = raw.summary || 'JSM Request';
    const description = raw.description || null;

    const status = raw.status || raw.status?.name || 'Open';
    const priority = raw.priority || raw.priority?.name || 'Medium';

    const reporterEmail = normalizeEmail(raw.reporterEmail || raw.reporter?.emailAddress || '');
    const assigneeEmail = normalizeEmail(raw.assigneeEmail || raw.assignee?.emailAddress || '');

    const canonicalId = `srv-jsm-${tenantId}-${issueKey}`;

    // Extract any referenced hardware/asset keys from summary/description (e.g. "MBP-1438", "AST-09412")
    let relatedAssetId = null;
    let relatedDeviceId = null;
    const combinedText = `${summary} ${description || ''}`;
    const astMatch = combinedText.match(/AST-\d+/i);
    if (astMatch) relatedAssetId = astMatch[0].toUpperCase();

    const devMatch = combinedText.match(/(?:MBP|WIN|IPHN|MAC)-[A-Z0-9]+/i);
    if (devMatch) relatedDeviceId = devMatch[0].toUpperCase();

    const canonical = createCanonicalServiceRecord({
      canonicalId,
      tenantId,
      issueKey,
      issueId,
      issueType,
      summary,
      description,
      status,
      priority,
      reporterIdentityId: reporterEmail || raw.reporter || null,
      assigneeIdentityId: assigneeEmail || raw.assignee || null,
      relatedEmployeeId: null,
      relatedDeviceId,
      relatedAssetId,
      createdAt: parseSafeIsoTimestamp(raw.created || raw.created_at || raw.createdAt),
      updatedAt: parseSafeIsoTimestamp(raw.updated || raw.updated_at || raw.updatedAt),
      sourceReferences: [
        {
          sourceSystem: this.sourceSystem,
          externalId: extId,
          sourceTable: 'jsm_issues',
          retrievedAt: new Date().toISOString(),
          attributeSnapshot: {
            issueKey,
            issueType,
            status,
            priority,
            reporter: reporterEmail || raw.reporter
          }
        }
      ]
    });

    return canonical;
  }
};

