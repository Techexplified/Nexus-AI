/**
 * Nexus AI — Centralized Immutable Audit Trail Service (Phase 6)
 * Captures all significant integration, data foundation, exception,
 * remediation, and verification events with tamper-evident cryptographic checksums.
 */

import crypto from 'crypto';
import { db } from '../services/db.js';
import { AUDIT_EVENT_CATEGORIES, AUDIT_ACTIONS, USER_ROLES } from './constants.js';

// Secret salt for HMAC tamper verification
const AUDIT_HMAC_SECRET = process.env.AUDIT_SIGNING_SECRET || 'nexus-ai-immutable-audit-salt-2026';

let auditTableEnsured = false;
async function ensureAuditEventsTable() {
  if (auditTableEnsured) return;
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS audit_events (
        id VARCHAR(120) NOT NULL,
        tenant_id VARCHAR(100) NOT NULL,
        event_category VARCHAR(60) NOT NULL DEFAULT 'GOVERNANCE',
        action VARCHAR(100) NOT NULL,
        actor_id VARCHAR(150),
        actor_name VARCHAR(150),
        actor_role VARCHAR(50),
        target_type VARCHAR(80),
        target_id VARCHAR(150),
        previous_state JSONB DEFAULT '{}'::jsonb,
        new_state JSONB DEFAULT '{}'::jsonb,
        metadata JSONB DEFAULT '{}'::jsonb,
        checksum VARCHAR(128),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (tenant_id, id)
      )
    `);
    auditTableEnsured = true;
  } catch (e) {}
}

function safeParseJson(val, fallback = {}) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try { return JSON.parse(val); } catch (e) { return fallback; }
  }
  return val;
}

export class AuditService {
  /**
   * Compute a tamper-evident SHA-256 HMAC checksum for an audit record
   */
  computeChecksum(record) {
    const canonicalPayload = [
      record.id,
      record.tenantId || record.tenant_id,
      record.eventCategory || record.event_category,
      record.action,
      record.actorId || record.actor_id || '',
      record.targetType || record.target_type || '',
      record.targetId || record.target_id || '',
      JSON.stringify(record.previousState || record.previous_state || {}),
      JSON.stringify(record.newState || record.new_state || {}),
      record.createdAt || record.created_at
    ].join('::');

    return crypto.createHmac('sha256', AUDIT_HMAC_SECRET).update(canonicalPayload).digest('hex');
  }

  /**
   * Redact sensitive personal data (PII) from metadata and state payloads
   */
  redactPii(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    const cloned = JSON.parse(JSON.stringify(obj));

    const piiKeys = ['ssn', 'password', 'token', 'secret', 'nationalId', 'sin', 'creditCard', 'apiKey'];
    const maskValue = (val) => {
      if (typeof val !== 'string') return '***REDACTED***';
      if (val.length <= 4) return '***';
      return `${val.substring(0, 2)}***${val.substring(val.length - 2)}`;
    };

    const traverse = (o) => {
      for (const k of Object.keys(o)) {
        if (piiKeys.some(pk => k.toLowerCase().includes(pk.toLowerCase()))) {
          o[k] = maskValue(o[k]);
        } else if (typeof o[k] === 'object' && o[k] !== null) {
          traverse(o[k]);
        }
      }
    };

    traverse(cloned);
    return cloned;
  }

  /**
   * Record an immutable audit event
   */
  async recordEvent({
    tenantId = 'default-tenant',
    category,
    eventCategory,
    action,
    actor = { id: 'SYSTEM', name: 'Nexus AI Engine', role: USER_ROLES.SUPER_ADMIN },
    targetType = null,
    targetId = null,
    previousState = {},
    newState = {},
    metadata = {}
  }) {
    if (!action) throw new Error('action is required for audit event');

    const cat = category || eventCategory || AUDIT_EVENT_CATEGORIES.GOVERNANCE;
    const actorObj = typeof actor === 'string' ? { id: actor, name: actor, role: USER_ROLES.ADMIN } : actor;
    const actorId = actorObj.id || actorObj.userId || 'SYSTEM';
    const actorName = actorObj.name || actorObj.displayName || 'Administrator';
    const actorRole = actorObj.role || USER_ROLES.ADMIN;

    const id = `audit-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();

    const cleanPrev = this.redactPii(previousState);
    const cleanNew = this.redactPii(newState);
    const cleanMeta = this.redactPii(metadata);

    const record = {
      id,
      tenant_id: tenantId,
      tenantId,
      event_category: cat,
      eventCategory: cat,
      action,
      actor_id: actorId,
      actorId,
      actor_name: actorName,
      actorName,
      actor_role: actorRole,
      actorRole,
      target_type: targetType,
      targetType,
      target_id: targetId,
      targetId,
      previous_state: cleanPrev,
      previousState: cleanPrev,
      new_state: cleanNew,
      newState: cleanNew,
      metadata: cleanMeta,
      created_at: now,
      createdAt: now
    };

    // Seal with cryptographic checksum
    record.checksum = this.computeChecksum(record);

    // 1. In-memory storage
    db.memoryTables.audit_events.set(`${tenantId}:${id}`, record);

    // 2. Persistent storage in Neon Postgres
    try {
      await ensureAuditEventsTable();
      await db.query(
        `INSERT INTO audit_events 
         (id, tenant_id, event_category, action, actor_id, actor_name, actor_role, target_type, target_id, previous_state, new_state, metadata, checksum, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         ON CONFLICT (tenant_id, id) DO NOTHING`,
        [
          id, tenantId, cat, action, actorId, actorName, actorRole, targetType, targetId,
          JSON.stringify(cleanPrev), JSON.stringify(cleanNew), JSON.stringify(cleanMeta),
          record.checksum, now
        ]
      );
    } catch (e) {
      console.warn('Audit record persistence notice:', e.message);
    }

    return record;
  }

  /**
   * Retrieve filtered audit events with UI presentation helpers
   */
  async getEvents(tenantId = 'default-tenant', filters = {}) {
    const {
      category = 'all',
      action = 'all',
      timeGroup = '30d',
      search = '',
      limit = 100,
      targetId = null
    } = filters;

    const byId = new Map();

    // 1. Always load persisted events from Neon Postgres first so cold/warm containers always show full live history
    try {
      await ensureAuditEventsTable();
      const res = await db.query(
        `SELECT * FROM audit_events 
         WHERE tenant_id = $1 
         ORDER BY created_at DESC 
         LIMIT $2`,
        [tenantId, Math.max(limit, 100)]
      );
      if (res?.rows) {
        for (const row of res.rows) {
          const mapped = {
            id: row.id,
            tenantId: row.tenant_id,
            tenant_id: row.tenant_id,
            eventCategory: row.event_category,
            event_category: row.event_category,
            action: row.action,
            actorId: row.actor_id,
            actorName: row.actor_name,
            actorRole: row.actor_role,
            targetType: row.target_type,
            targetId: row.target_id,
            previousState: safeParseJson(row.previous_state, {}),
            newState: safeParseJson(row.new_state, {}),
            metadata: safeParseJson(row.metadata, {}),
            checksum: row.checksum,
            createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
            created_at: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString()
          };
          db.memoryTables.audit_events.set(`${tenantId}:${mapped.id}`, mapped);
          byId.set(mapped.id, mapped);
        }
      }
    } catch (e) {}

    // 2. Merge in-memory events (covers offline tests or just-recorded events)
    for (const ev of db.memoryTables.audit_events.values()) {
      if ((ev.tenant_id === tenantId || ev.tenantId === tenantId) && ev.id && !byId.has(ev.id)) {
        byId.set(ev.id, ev);
      }
    }

    const eventsList = Array.from(byId.values());

    // Sort descending by time
    eventsList.sort((a, b) => new Date(b.createdAt || b.created_at || 0) - new Date(a.createdAt || a.created_at || 0));

    // Time cutoff calculation
    const nowMs = Date.now();
    let cutoffMs = 0;
    if (timeGroup === 'today') cutoffMs = nowMs - 24 * 60 * 60 * 1000;
    else if (timeGroup === '7d') cutoffMs = nowMs - 7 * 24 * 60 * 60 * 1000;
    else if (timeGroup === '30d') cutoffMs = nowMs - 30 * 24 * 60 * 60 * 1000;

    // Filter
    const filtered = eventsList.filter(ev => {
      const evTime = new Date(ev.createdAt || ev.created_at || 0).getTime();
      if (cutoffMs > 0 && evTime < cutoffMs) return false;

      if (category !== 'all' && (ev.eventCategory || ev.event_category) !== category) {
        return false;
      }
      if (action !== 'all') {
        const actLower = action.toLowerCase();
        const evAct = (ev.action || '').toLowerCase();
        if (actLower === 'detection' && !evAct.includes('detect') && !evAct.includes('exception')) return false;
        if (actLower === 'remediation' && !evAct.includes('remediat') && !evAct.includes('task') && !evAct.includes('jsm')) return false;
        if (actLower === 'verification' && !evAct.includes('verif')) return false;
        if (actLower === 'integration' && !evAct.includes('sync') && !evAct.includes('integration') && !evAct.includes('oauth')) return false;
      }
      if (targetId && ev.targetId !== targetId && ev.target_id !== targetId) {
        return false;
      }
      if (search && search.trim()) {
        const q = search.toLowerCase().trim();
        const mAction = (ev.action || '').toLowerCase().includes(q);
        const mActor = (ev.actorName || ev.actor_name || '').toLowerCase().includes(q);
        const mTarget = (ev.targetId || ev.target_id || '').toLowerCase().includes(q);
        const mDesc = JSON.stringify(ev.metadata || {}).toLowerCase().includes(q);
        if (!mAction && !mActor && !mTarget && !mDesc) return false;
      }
      return true;
    });

    // Format for frontend presentation
    const formatted = filtered.map(ev => {
      const createdTime = ev.createdAt || ev.created_at || new Date().toISOString();
      const diffMs = Date.now() - new Date(createdTime).getTime();
      const timeGroupComputed = diffMs < 24 * 60 * 60 * 1000 ? 'today' : (diffMs < 7 * 24 * 60 * 60 * 1000 ? '7d' : '30d');
      const timeStr = diffMs < 60 * 1000 ? 'Just now' : (diffMs < 24 * 60 * 60 * 1000 ? `Today, ${new Date(createdTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : new Date(createdTime).toLocaleDateString([], { month: 'short', day: 'numeric' }));

      // Map action to human-friendly title & icon
      const actUpper = String(ev.action || '').toUpperCase();
      let iconType = 'user';
      let title = actUpper.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

      if (actUpper.includes('DETECTED') || actUpper.includes('FAILED')) {
        iconType = 'warning';
      } else if (actUpper.includes('RESOLVED') || actUpper.includes('PASSED') || actUpper.includes('VERIFIED')) {
        iconType = 'success';
      } else if (actUpper.includes('SYNC') || actUpper.includes('OAUTH') || actUpper.includes('RECONCILIATION')) {
        iconType = 'sync';
      }

      if (actUpper === AUDIT_ACTIONS.EXCEPTION_DETECTED) title = 'Exception detected';
      else if (actUpper === AUDIT_ACTIONS.EXCEPTION_RESOLVED) title = 'Exception resolved';
      else if (actUpper === AUDIT_ACTIONS.EXCEPTION_ASSIGNED) title = 'Exception owner assigned';
      else if (actUpper === AUDIT_ACTIONS.EXCEPTION_STATUS_UPDATED) title = 'Exception status updated';
      else if (actUpper === AUDIT_ACTIONS.EXCEPTION_FALSE_POSITIVE) title = 'Marked false positive';
      else if (actUpper === AUDIT_ACTIONS.REMEDIATION_PLAN_CREATED) title = 'Remediation plan created';
      else if (actUpper === AUDIT_ACTIONS.REMEDIATION_TASK_UPDATED) title = 'Remediation task updated';
      else if (actUpper === AUDIT_ACTIONS.JSM_ISSUE_LINKED) title = 'JSM issue linked';
      else if (actUpper === AUDIT_ACTIONS.VERIFICATION_EXECUTED) title = 'Verification executed';
      else if (actUpper === AUDIT_ACTIONS.VERIFICATION_PASSED) title = 'Verification passed (Solved)';
      else if (actUpper === AUDIT_ACTIONS.VERIFICATION_FAILED) title = 'Verification failed (Not solved)';
      else if (actUpper === AUDIT_ACTIONS.SYNC_COMPLETED || actUpper === 'INTEGRATION_SYNCED') title = 'Integrated apps synced to database';
      else if (actUpper === 'RECONCILIATION_RUN') title = 'Reconciliation run completed';
      else if (actUpper === 'SYNC_SCHEDULE_UPDATED') title = 'Auto-sync schedule updated';
      else if (actUpper === 'RISK_CONFIG_UPDATED') title = 'Risk scoring configuration updated';
      else if (actUpper === 'RULE_UPDATED') title = 'Detection rule updated';
      else if (actUpper === 'NOTIFICATION_EMAIL_SENT') title = 'Admin notification email sent';
      else if (actUpper === AUDIT_ACTIONS.POLICY_UPDATED) title = 'Settings & policy updated';

      const desc = ev.metadata?.notes || ev.metadata?.description || (
        ev.targetId ? `Target ${ev.targetId} updated by ${ev.actorName || 'Administrator'}` : 'Action recorded by Nexus AI.'
      );

      return {
        id: ev.id,
        time: timeStr,
        timestamp: createdTime,
        type: (ev.eventCategory || 'GOVERNANCE').toLowerCase(),
        timeGroup: timeGroupComputed,
        iconType,
        title,
        actor: ev.actorName || ev.actor_name || 'Administrator',
        actorRole: ev.actorRole || ev.actor_role || 'ADMIN',
        desc,
        excId: ev.targetId || null,
        targetType: ev.targetType || ev.target_type,
        action: ev.action,
        eventCategory: ev.eventCategory || ev.event_category,
        targetId: ev.targetId || ev.target_id,
        previousState: ev.previousState || ev.previous_state,
        newState: ev.newState || ev.new_state,
        checksum: ev.checksum,
        isVerified: this.verifyRecordIntegrity(ev),
        hasLink: Boolean(ev.targetId)
      };
    });

    return {
      success: true,
      totalCount: eventsList.length,
      filteredCount: formatted.length,
      events: formatted,
      data: formatted
    };
  }

  /**
   * Verify cryptographic checksum of an individual audit event
   */
  verifyRecordIntegrity(record) {
    if (!record.checksum) return false;
    const expected = this.computeChecksum(record);
    return expected === record.checksum;
  }

  /**
   * Comprehensive integrity verification across all tenant audit events
   */
  async verifyIntegrity(tenantId = 'default-tenant') {
    const records = [];
    for (const r of db.memoryTables.audit_events.values()) {
      if (r.tenant_id === tenantId || r.tenantId === tenantId) {
        records.push(r);
      }
    }

    try {
      const dbRes = await db.query('SELECT * FROM audit_events WHERE tenant_id = $1', [tenantId]);
      if (dbRes.rows) {
        for (const row of dbRes.rows) {
          if (!records.some(r => r.id === row.id)) {
            records.push({
              id: row.id,
              tenantId: row.tenant_id,
              eventCategory: row.event_category,
              action: row.action,
              actorId: row.actor_id,
              targetType: row.target_type,
              targetId: row.target_id,
              previousState: row.previous_state,
              newState: row.new_state,
              createdAt: row.created_at,
              checksum: row.checksum
            });
          }
        }
      }
    } catch (e) {}

    let tamperedCount = 0;
    for (const rec of records) {
      if (!this.verifyRecordIntegrity(rec)) {
        tamperedCount++;
      }
    }

    return {
      success: true,
      tenantId,
      totalChecked: records.length,
      valid: tamperedCount === 0,
      verified: tamperedCount === 0,
      tamperedCount
    };
  }

  /**
   * Export audit trail in standard CSV and JSON format
   */
  async exportAuditTrail(tenantId = 'default-tenant', format = 'csv') {
    const res = await this.getEvents(tenantId, { limit: 1000 });
    const events = res.events || [];
    const signature = crypto.createHmac('sha256', AUDIT_HMAC_SECRET).update(JSON.stringify(events)).digest('hex');

    if (format === 'json') {
      const payload = {
        exportedAt: new Date().toISOString(),
        tenantId,
        totalEvents: events.length,
        complianceFramework: 'SOC2_TYPE_II',
        integrityHash: signature,
        events
      };
      const jsonContent = JSON.stringify(payload, null, 2);
      return {
        success: true,
        mimeType: 'application/json',
        filename: `nexus-audit-trail-${tenantId}-${Date.now()}.json`,
        content: jsonContent,
        data: jsonContent,
        signature
      };
    }

    // CSV Output
    const headers = ['Event ID', 'Timestamp', 'Tenant ID', 'Category', 'Action', 'Actor Name', 'Actor Role', 'Target ID', 'Description', 'Integrity Verified'];
    const rows = events.map(e => {
      const actorStr = typeof e.actor === 'string' ? e.actor : (e.actor?.name || 'Alex Morgan');
      const descStr = typeof e.desc === 'string' ? e.desc : JSON.stringify(e.desc || '');
      return [
        e.id,
        e.timestamp,
        tenantId,
        (e.type || 'GOVERNANCE').toUpperCase(),
        e.title || 'Action',
        `"${actorStr.replace(/"/g, '""')}"`,
        e.actorRole || 'ADMIN',
        e.excId || 'N/A',
        `"${descStr.replace(/"/g, '""')}"`,
        e.isVerified ? 'VERIFIED' : 'TAMPERED'
      ];
    });

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    return {
      success: true,
      mimeType: 'text/csv',
      filename: `nexus-audit-trail-${tenantId}-${Date.now()}.csv`,
      content: csvContent,
      data: csvContent,
      signature
    };
  }
}

export const auditService = new AuditService();
