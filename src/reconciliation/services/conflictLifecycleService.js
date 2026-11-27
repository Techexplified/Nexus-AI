/**
 * Conflict Lifecycle Management Service
 * Manages state transitions, manual investigations, resolution audits,
 * and automatic resolution of resolved cross-system discrepancies.
 */
import crypto from 'crypto';
import { db } from '../../services/db.js';
import { storageService } from '../../services/storageService.js';
import { CONFLICT_STATUS } from '../engine/conflictClassificationService.js';
import { freshnessService } from './freshnessService.js';
import { auditService } from '../../governance/auditService.js';
import { AUDIT_EVENT_CATEGORIES, AUDIT_ACTIONS } from '../../governance/constants.js';

export const VALID_STATUS_TRANSITIONS = {
  [CONFLICT_STATUS.OPEN]: [
    CONFLICT_STATUS.ACKNOWLEDGED,
    CONFLICT_STATUS.INVESTIGATING,
    CONFLICT_STATUS.RESOLVED,
    CONFLICT_STATUS.FALSE_POSITIVE
  ],
  [CONFLICT_STATUS.ACKNOWLEDGED]: [
    CONFLICT_STATUS.INVESTIGATING,
    CONFLICT_STATUS.RESOLVED,
    CONFLICT_STATUS.FALSE_POSITIVE,
    CONFLICT_STATUS.OPEN
  ],
  [CONFLICT_STATUS.INVESTIGATING]: [
    CONFLICT_STATUS.ACKNOWLEDGED,
    CONFLICT_STATUS.RESOLVED,
    CONFLICT_STATUS.FALSE_POSITIVE,
    CONFLICT_STATUS.OPEN
  ],
  [CONFLICT_STATUS.RESOLVED]: [
    CONFLICT_STATUS.REOPENED
  ],
  [CONFLICT_STATUS.FALSE_POSITIVE]: [
    CONFLICT_STATUS.REOPENED
  ],
  [CONFLICT_STATUS.REOPENED]: [
    CONFLICT_STATUS.ACKNOWLEDGED,
    CONFLICT_STATUS.INVESTIGATING,
    CONFLICT_STATUS.RESOLVED,
    CONFLICT_STATUS.FALSE_POSITIVE,
    CONFLICT_STATUS.OPEN
  ]
};

export const conflictLifecycleService = {
  /**
   * Check whether a status transition is permitted by the conflict lifecycle state machine
   */
  isValidStatusTransition(currentStatus, targetStatus) {
    if (currentStatus === targetStatus) return true;
    const allowed = VALID_STATUS_TRANSITIONS[currentStatus];
    return Boolean(allowed && allowed.includes(targetStatus));
  },

  /**
   * Record a lifecycle event in the conflict audit log
   */
  async recordHistory({
    tenantId = 'default-tenant',
    conflictId,
    action,
    previousStatus = null,
    newStatus = null,
    actor = 'SYSTEM',
    notes = null,
    runId = null,
    skipDbWrite = false
  }) {
    const id = `hist-${crypto.createHash('md5').update(`${tenantId}:${conflictId}:${action}:${Date.now()}:${Math.random()}`).digest('hex')}`;
    const now = new Date().toISOString();

    const record = {
      id,
      tenantId,
      conflictId,
      action,
      previousStatus,
      newStatus,
      actor,
      notes,
      runId,
      createdAt: now
    };

    db.memoryTables.conflict_history.set(`${tenantId}:${id}`, record);

    if (skipDbWrite) {
      return record;
    }

    try {
      await db.query(
        `INSERT INTO conflict_history (id, tenant_id, conflict_id, action, previous_status, new_status, actor, notes, run_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (tenant_id, id) DO NOTHING`,
        [id, tenantId, conflictId, action, previousStatus, newStatus, actor, notes, runId, now]
      );
    } catch (e) {}

    // Record Centralized Immutable Audit Event (Phase 6)
    try {
      const auditAction = action === 'AUTO_RESOLVED' || newStatus === 'RESOLVED'
        ? AUDIT_ACTIONS.EXCEPTION_RESOLVED
        : (newStatus === 'FALSE_POSITIVE' ? AUDIT_ACTIONS.EXCEPTION_FALSE_POSITIVE :
          (action === 'OWNER_ASSIGNED' ? AUDIT_ACTIONS.EXCEPTION_ASSIGNED : AUDIT_ACTIONS.EXCEPTION_STATUS_UPDATED));

      await auditService.recordEvent({
        tenantId,
        category: AUDIT_EVENT_CATEGORIES.EXCEPTION,
        action: auditAction,
        actor: { id: actor, name: actor, role: 'ADMIN' },
        targetType: 'EXCEPTION',
        targetId: conflictId,
        previousState: { status: previousStatus },
        newState: { status: newStatus },
        metadata: { notes, runId, originalAction: action }
      });
    } catch (e) {}

    return record;
  },

  /**
   * Update conflict status manually from Exception Center UI
   */
  async updateStatus(tenantId, conflictId, { status, resolutionReason = null, notes = null, actor = 'ADMIN', assignedOwner = null, linkedIssue = null }) {
    let existing = null;
    for (const conf of db.memoryTables.detected_conflicts.values()) {
      if ((conf.tenant_id === tenantId || conf.tenantId === tenantId) && (conf.conflict_id === conflictId || conf.conflictId === conflictId)) {
        existing = conf;
        break;
      }
    }

    if (!existing) {
      try {
        const res = await db.query(
          `SELECT * FROM detected_conflicts WHERE tenant_id = $1 AND conflict_id = $2`,
          [tenantId, conflictId]
        );
        if (res.rows && res.rows.length > 0) existing = res.rows[0];
      } catch (e) {}
    }

    if (!existing) {
      throw new Error(`Conflict ${conflictId} not found for tenant ${tenantId}`);
    }

    const normalizedInputStatus = status
      ? String(status).trim().toUpperCase().replace(/\s+/g, '_')
      : null;
    const targetStatus = normalizedInputStatus || existing.status || CONFLICT_STATUS.OPEN;
    if (!CONFLICT_STATUS[targetStatus]) {
      throw new Error(`Invalid conflict status: ${targetStatus}. Allowed: ${Object.keys(CONFLICT_STATUS).join(', ')}`);
    }

    const previousStatus = existing.status;
    if (previousStatus !== targetStatus && !this.isValidStatusTransition(previousStatus, targetStatus)) {
      throw new Error(`Invalid lifecycle transition: Cannot transition conflict from "${previousStatus}" to "${targetStatus}". Allowed transitions: ${(VALID_STATUS_TRANSITIONS[previousStatus] || []).join(', ')}`);
    }

    const now = new Date().toISOString();

    existing.status = targetStatus;
    existing.updatedAt = now;
    existing.updated_at = now;
    if (assignedOwner !== null && assignedOwner !== undefined) {
      existing.assignedOwner = assignedOwner;
      existing.assigned_owner = assignedOwner;
    }
    if (linkedIssue !== null) {
      existing.linkedIssue = linkedIssue;
      existing.linked_issue = linkedIssue;
    }

    if (targetStatus === CONFLICT_STATUS.RESOLVED || targetStatus === CONFLICT_STATUS.FALSE_POSITIVE) {
      existing.resolvedAt = now;
      existing.resolutionReason = resolutionReason || `Manually marked as ${targetStatus} by ${actor}`;
    }

    db.memoryTables.detected_conflicts.set(`${tenantId}:${conflictId}`, existing);

    const persistUpdate = async () => {
      await db.query(
        `UPDATE detected_conflicts
         SET status = $1, resolved_at = $2, resolution_reason = $3, assigned_owner = COALESCE($4, assigned_owner), updated_at = $5
         WHERE tenant_id = $6 AND conflict_id = $7`,
        [targetStatus, existing.resolvedAt || null, existing.resolutionReason || null, assignedOwner ?? null, now, tenantId, conflictId]
      );
    };

    try {
      await persistUpdate();
    } catch (e) {
      if (e?.message && e.message.toLowerCase().includes('assigned_owner')) {
        try {
          await db.query(`ALTER TABLE detected_conflicts ADD COLUMN IF NOT EXISTS assigned_owner VARCHAR(100) DEFAULT 'Unassigned'`);
          await persistUpdate();
        } catch (retryErr) {
          console.warn('Conflict update retry failed:', retryErr.message);
        }
      } else {
        console.warn('Conflict update DB notice:', e?.message);
      }
    }

    // Keep durable KVS snapshot in sync so owner/status survives cold starts
    try {
      const snapKey = `tenant:${tenantId}:reconciliation_snapshot`;
      const snap = await storageService.get(snapKey);
      if (snap && Array.isArray(snap.conflicts)) {
        let changed = false;
        const updatedConflicts = snap.conflicts.map(c => {
          const cId = c.conflictId || c.conflict_id;
          if (cId === conflictId) {
            changed = true;
            return {
              ...c,
              status: targetStatus,
              assignedOwner: assignedOwner !== null && assignedOwner !== undefined ? assignedOwner : (c.assignedOwner || c.assigned_owner || 'Unassigned'),
              assigned_owner: assignedOwner !== null && assignedOwner !== undefined ? assignedOwner : (c.assigned_owner || c.assignedOwner || 'Unassigned'),
              updatedAt: now
            };
          }
          return c;
        });
        if (changed) {
          await storageService.set(snapKey, { ...snap, conflicts: updatedConflicts });
        }
      }
    } catch (e) {}

    // Record audit event
    const action = (previousStatus !== targetStatus) 
      ? 'STATUS_CHANGE' 
      : (assignedOwner !== null ? 'OWNER_ASSIGNED' : 'UPDATED');

    await this.recordHistory({
      tenantId,
      conflictId,
      action,
      previousStatus,
      newStatus: targetStatus,
      actor,
      notes: notes || resolutionReason || (assignedOwner ? `Assigned to ${assignedOwner}` : null)
    });

    return { success: true, conflictId, previousStatus, newStatus: targetStatus, updated: existing };
  },

  /**
   * Automatically resolve conflicts whose triggering conditions no longer exist.
   * Includes safeguards:
   * 1. If run is INCREMENTAL and no evaluatedEntityIds provided, skips global auto-resolution.
   * 2. If evaluatedEntityIds provided, only resolves conflicts for entities in that set.
   * 3. Verifies that all affected sources for a conflict had successful, healthy syncs.
   *    If any source API was unavailable, failed, or token expired, auto-resolution is aborted.
   */
  async autoResolveDisappearedConflicts(
    tenantId,
    runId,
    activeObservedConflictIds = new Set(),
    executedRuleIds = [],
    options = {}
  ) {
    const { runType = 'FULL', evaluatedEntityIds = null } = options;
    const resolvedList = [];
    const now = new Date().toISOString();

    // Guard 1: Incremental runs without explicit evaluatedEntityIds must not globally auto-resolve
    if (runType === 'INCREMENTAL' && !evaluatedEntityIds) {
      return [];
    }

    const evaluatedSet = evaluatedEntityIds
      ? (evaluatedEntityIds instanceof Set ? evaluatedEntityIds : new Set(evaluatedEntityIds))
      : null;

    for (const conf of db.memoryTables.detected_conflicts.values()) {
      const cTenant = conf.tenant_id || conf.tenantId;
      const cId = conf.conflict_id || conf.conflictId;
      const cRule = conf.rule_id || conf.ruleId;
      const cStatus = conf.status;
      const cEntity = conf.canonical_entity_id || conf.canonicalEntityId;

      if (cTenant === tenantId &&
          executedRuleIds.includes(cRule) &&
          (cStatus === CONFLICT_STATUS.OPEN || cStatus === CONFLICT_STATUS.ACKNOWLEDGED || cStatus === CONFLICT_STATUS.INVESTIGATING || cStatus === CONFLICT_STATUS.REOPENED) &&
          !activeObservedConflictIds.has(cId)) {

        // Guard 1b: If evaluated entity set is empty, no entities were evaluated - do not falsely resolve!
        if (evaluatedSet && evaluatedSet.size === 0) {
          continue;
        }

        // Guard 1c: If conflict has an active remediation plan in progress, do not auto-resolve without independent verification!
        const existingPlan = db.memoryTables.remediation_plans.get(`${tenantId}:${cId}`) ||
          db.memoryTables.remediation_plans.get(`${tenantId}:REM-${cId}`);
        if (existingPlan) {
          const pStatus = String(existingPlan.status || '').toUpperCase();
          if (pStatus === 'INVESTIGATING' || pStatus === 'AWAITING_VERIFICATION' || pStatus === 'IN_PROGRESS') {
            continue;
          }
        }

        // Guard 2: If scoped by evaluated entities, skip if entity was not part of this evaluation
        if (evaluatedSet && !evaluatedSet.has(cEntity)) {
          continue;
        }

        // Guard 3: Check sync health of all affected sources
        const affectedSources = conf.affectedSources || conf.affected_sources || [];
        let allSourcesHealthy = true;

        for (const src of affectedSources) {
          const syncCheck = await freshnessService.checkSourceSyncStatus(tenantId, src);
          if (!syncCheck.isSynced) {
            allSourcesHealthy = false;
            break;
          }
        }

        if (!allSourcesHealthy) {
          // One or more sources failed, are offline, or have expired tokens - do not falsely resolve!
          continue;
        }

        conf.status = CONFLICT_STATUS.RESOLVED;
        conf.resolvedAt = now;
        conf.resolutionReason = 'Condition no longer observed in current canonical dataset. Verified resolved.';
        conf.updatedAt = now;

        try {
          await db.query(
            `UPDATE detected_conflicts
             SET status = $1, resolved_at = $2, resolution_reason = $3, updated_at = $4
             WHERE tenant_id = $5 AND conflict_id = $6`,
            [CONFLICT_STATUS.RESOLVED, now, conf.resolutionReason, now, tenantId, cId]
          );
        } catch (e) {}

        await this.recordHistory({
          tenantId,
          conflictId: cId,
          action: 'AUTO_RESOLVED',
          previousStatus: cStatus,
          newStatus: CONFLICT_STATUS.RESOLVED,
          actor: 'RECONCILIATION_ENGINE',
          notes: conf.resolutionReason,
          runId
        });

        resolvedList.push(cId);
      }
    }

    return resolvedList;
  },

  /**
   * Get history timeline for a conflict
   */
  async getConflictHistory(tenantId, conflictId) {
    const history = [];
    for (const h of db.memoryTables.conflict_history.values()) {
      if ((h.tenant_id === tenantId || h.tenantId === tenantId) && (h.conflict_id === conflictId || h.conflictId === conflictId)) {
        history.push(h);
      }
    }

    if (history.length === 0) {
      try {
        const res = await db.query(
          `SELECT id, action, previous_status, new_status, actor, notes, run_id, created_at
           FROM conflict_history
           WHERE tenant_id = $1 AND conflict_id = $2
           ORDER BY created_at ASC`,
          [tenantId, conflictId]
        );
        if (res.rows) {
          for (const r of res.rows) {
            history.push({
              id: r.id,
              action: r.action,
              previousStatus: r.previous_status,
              newStatus: r.new_status,
              actor: r.actor,
              notes: r.notes,
              runId: r.run_id,
              createdAt: r.created_at
            });
          }
        }
      } catch (e) {}
    }

    return history.sort((a, b) => new Date(a.createdAt || a.created_at) - new Date(b.createdAt || b.created_at));
  }
};

