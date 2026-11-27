/**
 * Nexus AI - Remediation Plan & Task Service
 * Manages the complete lifecycle of corrective remediation plans, tasks,
 * guided execution, and status transitions.
 */

import { db } from '../services/db.js';
import { storageService } from '../services/storageService.js';
import { jsmIssueService } from './jsmIssueService.js';
import { guidedRemediationHelper } from './guidedRemediationHelper.js';
import { REMEDIATION_STATUS, TASK_STATUS, EXECUTION_MODE } from './constants.js';
import { conflictLifecycleService } from '../reconciliation/services/conflictLifecycleService.js';
import { reconciliationOrchestrator } from '../reconciliation/engine/reconciliationOrchestrator.js';
import { riskRepository } from '../intelligence/repositories/riskRepository.js';
import { analysisRepository } from '../intelligence/repositories/analysisRepository.js';
import { auditService } from '../governance/auditService.js';
import { AUDIT_EVENT_CATEGORIES, AUDIT_ACTIONS } from '../governance/constants.js';

export class RemediationPlanService {
  /**
   * Check if a plan already exists for an exception
   */
  async getPlanByExceptionId(tenantId = 'default-tenant', exceptionId) {
    if (!exceptionId) return null;
    const memoryKey = `${tenantId}:${exceptionId}`;
    if (db.memoryTables.remediation_plans.has(memoryKey)) {
      return db.memoryTables.remediation_plans.get(memoryKey);
    }

    try {
      const res = await db.query(
        `SELECT * FROM remediation_plans WHERE tenant_id = $1 AND exception_id = $2 LIMIT 1`,
        [tenantId, exceptionId]
      );
      if (res.rows && res.rows.length > 0) {
        const row = res.rows[0];
        const record = this._mapRowToPlan(row);
        db.memoryTables.remediation_plans.set(memoryKey, record);
        db.memoryTables.remediation_plans.set(`${tenantId}:${record.id}`, record);
        return record;
      }
    } catch (e) { }

    // Fallback to storageService
    try {
      const storedPlans = (await storageService.get(`tenant:${tenantId}:remediation_plans`)) || [];
      if (Array.isArray(storedPlans)) {
        const found = storedPlans.find(p => p.exceptionId === exceptionId || p.exception_id === exceptionId);
        if (found) {
          db.memoryTables.remediation_plans.set(memoryKey, found);
          db.memoryTables.remediation_plans.set(`${tenantId}:${found.id}`, found);
          return found;
        }
      }
    } catch (e) {}

    return null;
  }

  /**
   * Get plan by its ID
   */
  async getPlanById(tenantId = 'default-tenant', planId) {
    if (!planId) return null;
    const memoryKey = `${tenantId}:${planId}`;
    if (db.memoryTables.remediation_plans.has(memoryKey)) {
      return db.memoryTables.remediation_plans.get(memoryKey);
    }

    try {
      const res = await db.query(
        `SELECT * FROM remediation_plans WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
        [tenantId, planId]
      );
      if (res.rows && res.rows.length > 0) {
        const row = res.rows[0];
        const record = this._mapRowToPlan(row);
        db.memoryTables.remediation_plans.set(memoryKey, record);
        db.memoryTables.remediation_plans.set(`${tenantId}:${record.exceptionId}`, record);
        return record;
      }
    } catch (e) { }

    // Fallback to storageService
    try {
      const storedPlans = (await storageService.get(`tenant:${tenantId}:remediation_plans`)) || [];
      if (Array.isArray(storedPlans)) {
        const found = storedPlans.find(p => p.id === planId);
        if (found) {
          db.memoryTables.remediation_plans.set(memoryKey, found);
          if (found.exceptionId) db.memoryTables.remediation_plans.set(`${tenantId}:${found.exceptionId}`, found);
          return found;
        }
      }
    } catch (e) {}

    return null;
  }

  /**
   * Create an internal remediation plan with default tasks and optional JSM issue
   * Enforces 1-plan-per-exception duplicate prevention rule.
   */
  async createPlan(tenantId = 'default-tenant', exceptionId, planData = {}) {
    if (!exceptionId) throw new Error('exceptionId is required to create a remediation plan');

    // 1. Strict Duplicate Check: One plan per exception
    const existing = await this.getPlanByExceptionId(tenantId, exceptionId);
    if (existing) {
      const tasks = await this.getTasks(tenantId, existing.id);
      let linkedJsm = await jsmIssueService.getLinkedIssue(tenantId, exceptionId);
      if (!linkedJsm && existing.id) {
        linkedJsm = await jsmIssueService.getLinkedIssue(tenantId, existing.id);
      }
      let jsmKey = linkedJsm ? (linkedJsm.externalIssueKey || linkedJsm.external_issue_key) : (existing.jsmIssueKey || existing.jsm_issue_key || null);
      let jsmUrl = linkedJsm ? (linkedJsm.externalIssueUrl || linkedJsm.external_issue_url) : (existing.jsmIssueUrl || existing.jsm_issue_url || null);

      // GUARANTEE: If starting remediation on an exception with existing plan that had no Jira issue, create it now!
      if (!jsmKey || jsmKey === 'None') {
        try {
          const autoJsm = await jsmIssueService.createOrLinkIssue(tenantId, exceptionId, {
            remediationPlanId: existing.id,
            summary: `[Nexus AI] Corrective action for ${existing.title || exceptionId}`,
            priority: existing.priority || 'High',
            actor: existing.createdBy || 'Nexus AI'
          });
          if (autoJsm?.issueKey) {
            jsmKey = autoJsm.issueKey;
            jsmUrl = autoJsm.issueUrl;
            existing.jsmIssueKey = jsmKey;
            existing.jsm_issue_key = jsmKey;
            existing.jsmIssueUrl = jsmUrl;
            existing.jsm_issue_url = jsmUrl;
            db.memoryTables.remediation_plans.set(`${tenantId}:${existing.id}`, existing);
            db.memoryTables.remediation_plans.set(`${tenantId}:${exceptionId}`, existing);

            try {
              const storedPlans = (await storageService.get(`tenant:${tenantId}:remediation_plans`)) || [];
              const list = Array.isArray(storedPlans) ? storedPlans : [];
              const filtered = list.filter(p => p.id !== existing.id && p.exceptionId !== exceptionId);
              filtered.unshift(existing);
              await storageService.set(`tenant:${tenantId}:remediation_plans`, filtered);
            } catch (e) {}
          }
        } catch (e) {
          console.warn('Auto-create JSM on existing plan failed:', e.message);
        }
      }

      return {
        success: true,
        isExisting: true,
        message: 'Remediation plan already exists.',
        plan: {
          ...existing,
          jsmIssueKey: jsmKey,
          jsmIssueUrl: jsmUrl
        },
        tasks,
        linkedJsmIssue: jsmKey
      };
    }

    // 2. Fetch linked Exception details & Risk / AI intelligence
    let conflict = null;
    for (const conf of db.memoryTables.detected_conflicts.values()) {
      if ((conf.tenant_id === tenantId || conf.tenantId === tenantId) &&
        (conf.conflict_id === exceptionId || conf.conflictId === exceptionId)) {
        conflict = conf;
        break;
      }
    }

    const displayExcId = exceptionId.startsWith('conf-')
      ? `NX-${exceptionId.substring(5, 9).toUpperCase()}`
      : exceptionId;
    const planId = `REM-${displayExcId}`;
    const now = new Date().toISOString();

    const riskRecord = await riskRepository.getRiskScore(tenantId, exceptionId);
    const aiAnalysis = await analysisRepository.getAnalysis(tenantId, exceptionId);

    const title = planData.title || (conflict?.title ? `Remediate: ${conflict.title}` : `Remediate ${displayExcId}`);
    const objective = planData.objective || (
      aiAnalysis?.recommendedActions?.[0]?.action ||
      (conflict?.recommendedAction?.action || `Resolve cross-system inconsistency for ${displayExcId}.`)
    );
    const priority = planData.priority || (conflict?.severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH');
    const riskScore = planData.riskScore || (riskRecord?.score ?? 75);
    const assignedTo = planData.assignedTo ||
      (conflict?.assignedOwner && conflict.assignedOwner !== 'Unassigned' ? conflict.assignedOwner : 'Unassigned');
    const dueDate = planData.dueDate || (conflict?.severity === 'CRITICAL' ? 'Today, 18:00' : 'In 3 days');
    const executionMode = planData.executionMode || EXECUTION_MODE.MANUAL;
    const createdBy = planData.createdBy || 'Nexus AI Administrator';

    // 3. Persist the Remediation Plan
    const planRecord = {
      id: planId,
      tenant_id: tenantId,
      tenantId,
      exception_id: exceptionId,
      exceptionId,
      title,
      description: planData.description || conflict?.description || 'Prescriptive remediation plan.',
      objective,
      status: REMEDIATION_STATUS.INVESTIGATING,
      priority,
      risk_score: riskScore,
      riskScore,
      assigned_to: assignedTo,
      assignedTo,
      due_date: dueDate,
      dueDate,
      execution_mode: executionMode,
      executionMode,
      created_by: createdBy,
      createdBy,
      created_at: now,
      createdAt: now,
      updated_at: now,
      updatedAt: now,
      verified_at: null,
      verifiedAt: null
    };

    db.memoryTables.remediation_plans.set(`${tenantId}:${planId}`, planRecord);
    db.memoryTables.remediation_plans.set(`${tenantId}:${exceptionId}`, planRecord);

    try {
      await db.query(
        `INSERT INTO remediation_plans 
         (id, tenant_id, exception_id, title, description, objective, status, priority, risk_score, assigned_to, due_date, execution_mode, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         ON CONFLICT (tenant_id, exception_id) DO NOTHING`,
        [
          planId, tenantId, exceptionId, title, planRecord.description, objective,
          REMEDIATION_STATUS.INVESTIGATING, priority, riskScore, assignedTo, dueDate,
          executionMode, createdBy, now, now
        ]
      );
    } catch (e) {
      console.warn('Remediation plan persistence notice:', e.message);
    }

    // 4. Generate structured tasks (AI recommended or deterministic templates)
    const taskCandidates = (Array.isArray(planData.tasks) && planData.tasks.length > 0)
      ? planData.tasks
      : this.generateDefaultTasks(conflict, aiAnalysis, displayExcId);

    const savedTasks = [];
    for (let idx = 0; idx < taskCandidates.length; idx++) {
      const tc = taskCandidates[idx];
      const taskId = `TSK-${displayExcId}-${idx + 1}`;
      const taskRecord = {
        id: taskId,
        tenant_id: tenantId,
        tenantId,
        remediation_plan_id: planId,
        remediationPlanId: planId,
        title: tc.title || tc.name || `Task ${idx + 1}`,
        description: tc.description || tc.desc || tc.title || '',
        status: tc.status || TASK_STATUS.TODO,
        priority: tc.priority || priority,
        assigned_to: tc.assignedTo || assignedTo,
        assignedTo: tc.assignedTo || assignedTo,
        due_date: tc.dueDate || dueDate,
        dueDate: tc.dueDate || dueDate,
        execution_mode: tc.executionMode || EXECUTION_MODE.MANUAL,
        executionMode: tc.executionMode || EXECUTION_MODE.MANUAL,
        completion_notes: null,
        completionNotes: null,
        verification_requirement: tc.verificationRequirement || 'Mandatory reconciliation condition',
        verificationRequirement: tc.verificationRequirement || 'Mandatory reconciliation condition',
        created_at: now,
        createdAt: now,
        updated_at: now,
        updatedAt: now
      };

      db.memoryTables.remediation_tasks.set(`${tenantId}:${taskId}`, taskRecord);
      savedTasks.push(taskRecord);

      try {
        await db.query(
          `INSERT INTO remediation_tasks 
           (id, tenant_id, remediation_plan_id, title, description, status, priority, assigned_to, due_date, execution_mode, verification_requirement, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
          [
            taskId, tenantId, planId, taskRecord.title, taskRecord.description,
            taskRecord.status, taskRecord.priority, taskRecord.assignedTo, taskRecord.dueDate,
            taskRecord.executionMode, taskRecord.verificationRequirement, now, now
          ]
        );
      } catch (e) { }
    }

    // 5. Create or Link JSM Issue (Default true, duplicate safe)
    let linkedJsmKey = null;
    let jsmResult = null;
    if (planData.createJsm !== false) {
      try {
        jsmResult = await jsmIssueService.createOrLinkIssue(tenantId, exceptionId, {
          remediationPlanId: planId,
          summary: `[Nexus AI] Corrective action for ${displayExcId} (${conflict?.canonicalEntityId || 'Record'})`,
          exception: conflict,
          riskScore,
          priority,
          actor: createdBy
        });
        linkedJsmKey = jsmResult?.issueKey || null;
      } catch (jsmErr) {
        console.warn('JSM automatic link warning:', jsmErr.message);
      }
    }

    if (linkedJsmKey) {
      planRecord.jsmIssueKey = linkedJsmKey;
      planRecord.jsm_issue_key = linkedJsmKey;
      planRecord.jsmIssueUrl = jsmResult?.issueUrl || `https://your-domain.atlassian.net/browse/${linkedJsmKey}`;
      planRecord.jsm_issue_url = planRecord.jsmIssueUrl;

      // Update plan in memory
      db.memoryTables.remediation_plans.set(`${tenantId}:${planId}`, planRecord);
      db.memoryTables.remediation_plans.set(`${tenantId}:${exceptionId}`, planRecord);
      if (displayExcId) db.memoryTables.remediation_plans.set(`${tenantId}:${displayExcId}`, planRecord);

      // Immediately propagate linked JSM issue to the conflict record
      if (conflict) {
        conflict.linkedIssue = linkedJsmKey;
        conflict.linked_issue = linkedJsmKey;
        conflict.jsmIssueKey = linkedJsmKey;
        conflict.jsm_issue_key = linkedJsmKey;
        conflict.externalIssueKey = linkedJsmKey;
        conflict.external_issue_key = linkedJsmKey;
        conflict.jsmIssueUrl = planRecord.jsmIssueUrl;
        conflict.linkedIssueUrl = planRecord.jsmIssueUrl;
        conflict.status = 'INVESTIGATING';
        db.memoryTables.detected_conflicts.set(`${tenantId}:${exceptionId}`, conflict);
        if (displayExcId) db.memoryTables.detected_conflicts.set(`${tenantId}:${displayExcId}`, conflict);
      }

      try {
        await db.query(
          `UPDATE detected_conflicts 
           SET status = 'INVESTIGATING', linked_issue = $1, updated_at = $2 
           WHERE tenant_id = $3 AND (conflict_id = $4 OR conflict_id = $5)`,
          [linkedJsmKey, now, tenantId, exceptionId, displayExcId]
        );
      } catch (e) { }
    }

    // Persist plan in durable Forge KVS store
    try {
      const storedPlans = (await storageService.get(`tenant:${tenantId}:remediation_plans`)) || [];
      const list = Array.isArray(storedPlans) ? storedPlans : [];
      const filtered = list.filter(p => p.id !== planId && p.exceptionId !== exceptionId);
      filtered.unshift(planRecord);
      await storageService.set(`tenant:${tenantId}:remediation_plans`, filtered);
    } catch (e) {}

    // 6. Transition linked Exception status to INVESTIGATING / In Remediation
    try {
      await conflictLifecycleService.updateStatus(tenantId, exceptionId, {
        status: 'INVESTIGATING',
        assignedOwner: assignedTo,
        actor: createdBy,
        notes: `Remediation plan ${planId} created with JSM issue ${linkedJsmKey || 'linked'}. Corrective work underway.`
      });
    } catch (e) { }

    // 7. Record Audit History
    const auditId = `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const auditRecord = {
      id: auditId,
      tenant_id: tenantId,
      tenantId,
      remediation_plan_id: planId,
      remediationPlanId: planId,
      exception_id: exceptionId,
      exceptionId,
      actor_id: createdBy,
      actorId: createdBy,
      action: 'REMEDIATION_PLAN_CREATED',
      previous_state: {},
      new_state: { planId, status: planRecord.status, tasksCount: savedTasks.length, jsmKey: linkedJsmKey },
      metadata: { priority, riskScore, assignedTo },
      created_at: now,
      createdAt: now
    };
    db.memoryTables.remediation_audit_history.set(`${tenantId}:${auditId}`, auditRecord);

    // Record Centralized Immutable Audit Event (Phase 6)
    try {
      await auditService.recordEvent({
        tenantId,
        category: AUDIT_EVENT_CATEGORIES.REMEDIATION,
        action: AUDIT_ACTIONS.REMEDIATION_PLAN_CREATED,
        actor: { id: createdBy, name: createdBy, role: 'ADMIN' },
        targetType: 'REMEDIATION_PLAN',
        targetId: planId,
        previousState: {},
        newState: { planId, status: planRecord.status, tasksCount: savedTasks.length, jsmKey: linkedJsmKey },
        metadata: { exceptionId, priority, riskScore, assignedTo }
      });
      if (linkedJsmKey) {
        await auditService.recordEvent({
          tenantId,
          category: AUDIT_EVENT_CATEGORIES.REMEDIATION,
          action: AUDIT_ACTIONS.JSM_ISSUE_LINKED,
          actor: { id: createdBy, name: createdBy, role: 'ADMIN' },
          targetType: 'JSM_ISSUE',
          targetId: linkedJsmKey,
          metadata: { planId, exceptionId }
        });
      }
    } catch (e) { }

    return {
      success: true,
      isExisting: false,
      plan: planRecord,
      tasks: savedTasks,
      linkedJsmIssue: linkedJsmKey,
      jsmResult
    };
  }

  /**
   * Generate default remediation tasks based on AI recommendations or rule templates
   */
  generateDefaultTasks(conflict, aiAnalysis, displayExcId) {
    const ruleId = conflict?.ruleId || conflict?.rule_id || '';
    const entity = conflict?.canonicalEntityId || conflict?.canonical_entity_id || 'employee';

    // If AI analysis has specific recommended actions, transform them into tasks
    if (aiAnalysis?.recommendedActions && Array.isArray(aiAnalysis.recommendedActions) && aiAnalysis.recommendedActions.length > 0) {
      return aiAnalysis.recommendedActions.map((ra, idx) => ({
        title: ra.action || `Remediation Step ${idx + 1}`,
        description: ra.rationale || ra.description || ra.action,
        executionMode: EXECUTION_MODE.MANUAL,
        priority: ra.actionType === 'PREVENTATIVE' ? 'MEDIUM' : 'HIGH'
      }));
    }

    // High-fidelity rule-specific task templates
    if (ruleId === 'EMP-002') {
      // Ashley Adams Active Employee missing Google Identity
      return [
        { title: `Confirm ${entity} identity and employment status in BambooHR`, description: 'Verify employment status is Active and hire date is validated.', executionMode: EXECUTION_MODE.MANUAL },
        { title: 'Verify authoritative corporate email and employee identifier', description: 'Ensure no existing alias or secondary account exists.', executionMode: EXECUTION_MODE.MANUAL },
        { title: 'Provision corporate Google Cloud Identity account in Admin Console', description: 'Create user in Google Admin Console and assign proper department OU.', executionMode: EXECUTION_MODE.MANUAL },
        { title: 'Confirm account creation and credentials delivery', description: 'Send initial secure login instructions to manager/employee.', executionMode: EXECUTION_MODE.MANUAL },
        { title: 'Synchronize Google Cloud Identity data in Nexus AI', description: 'Trigger directory synchronization in Connections tab.', executionMode: EXECUTION_MODE.MANUAL },
        { title: `Verify new account links to canonical record for ${entity}`, description: 'Run independent verification to ensure rule EMP-002 passes.', executionMode: EXECUTION_MODE.MANUAL }
      ];
    }

    if (ruleId === 'EMP-001') {
      // Jordan Lee Terminated employee with active account
      return [
        { title: `Confirm termination date for ${entity} in BambooHR`, description: 'Confirm HR offboarding sign-off has taken place.', executionMode: EXECUTION_MODE.MANUAL },
        { title: 'Suspend Google Workspace user account', description: 'In Google Admin, suspend user and sign out all web/mobile sessions.', executionMode: EXECUTION_MODE.MANUAL },
        { title: 'Revoke active OAuth application tokens and API credentials', description: 'Revoke third-party app tokens and delete 2SV backup codes.', executionMode: EXECUTION_MODE.MANUAL },
        { title: 'Initiate hardware asset recovery ticket', description: 'Verify laptop/mobile device return status with IT logistics.', executionMode: EXECUTION_MODE.MANUAL },
        { title: 'Synchronize directory and verify offboarding closure', description: 'Run independent verification to confirm account suspension.', executionMode: EXECUTION_MODE.MANUAL }
      ];
    }

    if (ruleId === 'DEV-001' || ruleId === 'DEV-008') {
      // Device owner mismatch
      return [
        { title: `Verify physical custody of hardware device ${entity}`, description: 'Confirm serial number and check employee signature receipt.', executionMode: EXECUTION_MODE.MANUAL },
        { title: 'Align device assignment in Miradore MDM Console', description: 'Reassign MDM device object to the verified custodian.', executionMode: EXECUTION_MODE.MANUAL },
        { title: 'Update Jira Assets CMDB hardware object', description: 'Set Owner/Custodian field in CMDB to match verified employee.', executionMode: EXECUTION_MODE.MANUAL },
        { title: 'Synchronize MDM inventory and verify alignment', description: 'Run verification check in Nexus AI.', executionMode: EXECUTION_MODE.MANUAL }
      ];
    }

    // Standard fallback tasks
    return [
      { title: `Investigate cross-system discrepancy for ${displayExcId}`, description: 'Review attribute comparison evidence between authoritative and dissenting sources.', executionMode: EXECUTION_MODE.MANUAL },
      { title: 'Apply corrective adjustment in administrative console', description: 'Update dissenting record outside Nexus AI to match authoritative value.', executionMode: EXECUTION_MODE.MANUAL },
      { title: 'Synchronize fresh source data and verify outcome', description: 'Ensure the reconciliation rule condition evaluates clean.', executionMode: EXECUTION_MODE.MANUAL }
    ];
  }

  /**
   * Get all remediation plans with filtering, search, and metrics
   */
  async getPlans(tenantId = 'default-tenant', filters = {}) {
    const {
      status,
      priority,
      owner,
      search,
      limit = 50,
      offset = 0
    } = filters;

    // Load from memory or database with strict deduplication
    const seenPlanIds = new Set();
    const plansList = [];
    for (const plan of db.memoryTables.remediation_plans.values()) {
      if ((plan.tenant_id === tenantId || plan.tenantId === tenantId) && plan.id && plan.id.startsWith('REM-')) {
        const uniqueKey = plan.id;
        const excKey = plan.exceptionId || plan.exception_id;
        if (!seenPlanIds.has(uniqueKey) && (!excKey || !seenPlanIds.has(excKey))) {
          seenPlanIds.add(uniqueKey);
          if (excKey) seenPlanIds.add(excKey);
          if (plan.status === 'IN_PROGRESS') plan.status = 'INVESTIGATING';
          plansList.push(plan);
        }
      }
    }

    if (plansList.length === 0) {
      try {
        const res = await db.query(
          `SELECT * FROM remediation_plans WHERE tenant_id = $1 ORDER BY created_at DESC`,
          [tenantId]
        );
        if (res.rows) {
          for (const row of res.rows) {
            const mapped = this._mapRowToPlan(row);
            db.memoryTables.remediation_plans.set(`${tenantId}:${mapped.id}`, mapped);
            db.memoryTables.remediation_plans.set(`${tenantId}:${mapped.exceptionId}`, mapped);
            const uniqueKey = mapped.id;
            const excKey = mapped.exceptionId;
            if (!seenPlanIds.has(uniqueKey) && (!excKey || !seenPlanIds.has(excKey))) {
              seenPlanIds.add(uniqueKey);
              if (excKey) seenPlanIds.add(excKey);
              plansList.push(mapped);
            }
          }
        }
      } catch (e) { }
    }

    // Fallback to durable Forge KVS store
    if (plansList.length === 0) {
      try {
        const persistedPlans = (await storageService.get(`tenant:${tenantId}:remediation_plans`)) || [];
        if (Array.isArray(persistedPlans)) {
          for (const plan of persistedPlans) {
            const uniqueKey = plan.id;
            const excKey = plan.exceptionId || plan.exception_id;
            if (!seenPlanIds.has(uniqueKey) && (!excKey || !seenPlanIds.has(excKey))) {
              seenPlanIds.add(uniqueKey);
              if (excKey) seenPlanIds.add(excKey);
              db.memoryTables.remediation_plans.set(`${tenantId}:${plan.id}`, plan);
              db.memoryTables.remediation_plans.set(`${tenantId}:${plan.exceptionId}`, plan);
              plansList.push(plan);
            }
          }
        }
      } catch (e) {}
    }

    // Load tasks to enrich metrics
    const tasksByPlan = new Map();
    for (const task of db.memoryTables.remediation_tasks.values()) {
      if (task.tenant_id === tenantId || task.tenantId === tenantId) {
        const pId = task.remediationPlanId || task.remediation_plan_id;
        if (!tasksByPlan.has(pId)) tasksByPlan.set(pId, []);
        tasksByPlan.get(pId).push(task);
      }
    }

    // Enrich each plan with task count, completed count, and linked JSM issue
    const enriched = await Promise.all(plansList.map(async (p) => {
      let tasks = tasksByPlan.get(p.id);
      if (!tasks) {
        tasks = await this.getTasks(tenantId, p.id);
        tasksByPlan.set(p.id, tasks);
      }
      const totalTasks = tasks.length;
      const completedTasks = tasks.filter(t =>
        t.status === TASK_STATUS.MANUALLY_COMPLETED ||
        t.status === TASK_STATUS.VERIFIED ||
        t.status === 'Resolved' ||
        t.status === 'Done'
      ).length;

      let jsmLink = await jsmIssueService.getLinkedIssue(tenantId, p.exceptionId);
      if (!jsmLink && p.id) {
        jsmLink = await jsmIssueService.getLinkedIssue(tenantId, p.id);
      }

      let jsmKey = jsmLink ? (jsmLink.externalIssueKey || jsmLink.external_issue_key) : (p.jsmIssueKey || p.jsm_issue_key || null);
      let jsmUrl = jsmLink ? (jsmLink.externalIssueUrl || jsmLink.external_issue_url) : (p.jsmIssueUrl || p.jsm_issue_url || null);

      // GUARANTEE: In the remediation list, every plan MUST have an assigned Jira issue!
      if (!jsmKey || jsmKey === 'None') {
        try {
          const autoRes = await jsmIssueService.createOrLinkIssue(tenantId, p.exceptionId, {
            remediationPlanId: p.id,
            summary: `[Nexus AI] Corrective action for ${p.title || p.exceptionId}`,
            priority: p.priority || 'High',
            actor: p.createdBy || 'Nexus AI'
          });
          if (autoRes?.issueKey) {
            jsmKey = autoRes.issueKey;
            jsmUrl = autoRes.issueUrl;
            p.jsmIssueKey = jsmKey;
            p.jsm_issue_key = jsmKey;
            p.jsmIssueUrl = jsmUrl;
            p.jsm_issue_url = jsmUrl;
            db.memoryTables.remediation_plans.set(`${tenantId}:${p.id}`, p);
            db.memoryTables.remediation_plans.set(`${tenantId}:${p.exceptionId}`, p);
          }
        } catch (e) {
          console.warn('Auto-create JSM issue in getPlans warning:', e.message);
        }
      }

      return {
        ...p,
        totalTasks,
        completedTasks,
        tasksSummary: totalTasks > 0 ? `${completedTasks}/${totalTasks}` : '0/0',
        jsmIssueKey: jsmKey || null,
        jsmIssueUrl: jsmUrl || (jsmKey ? (jsmKey.startsWith('http') ? jsmKey : `https://your-domain.atlassian.net/browse/${jsmKey}`) : null),
        isOverdue: p.priority === 'CRITICAL' || (p.dueDate && p.dueDate.toLowerCase().includes('today'))
      };
    }));

    // Apply Filters
    let filtered = enriched.filter(p => {
      if (status && status !== 'all') {
        const targetSt = status.toUpperCase();
        const pSt = (p.status || '').toUpperCase();
        if (targetSt === 'INVESTIGATING' || targetSt === 'IN_PROGRESS') {
          if (pSt !== 'INVESTIGATING' && pSt !== 'IN_PROGRESS') return false;
        } else if (pSt !== targetSt) {
          return false;
        }
      }
      if (priority && priority !== 'all') {
        if (p.priority !== priority) return false;
      }
      if (owner && owner !== 'all') {
        if (owner === 'unassigned') {
          if (p.assignedTo && p.assignedTo !== 'Unassigned') return false;
        } else if (owner === 'mine') {
          if (p.assignedTo !== 'Alex Morgan') return false;
        } else if (p.assignedTo !== owner) {
          return false;
        }
      }
      if (search && search.trim()) {
        const q = search.toLowerCase().trim();
        const mId = (p.id || '').toLowerCase().includes(q);
        const mExc = (p.exceptionId || '').toLowerCase().includes(q);
        const mTitle = (p.title || '').toLowerCase().includes(q);
        const mOwner = (p.assignedTo || '').toLowerCase().includes(q);
        if (!mId && !mExc && !mTitle && !mOwner) return false;
      }
      return true;
    });

    // Summary Metrics
    const openPlans = enriched.filter(p => p.status !== REMEDIATION_STATUS.RESOLVED && p.status !== REMEDIATION_STATUS.VERIFIED);
    const dueTodayCount = openPlans.filter(p => p.isOverdue).length;
    const criticalDueCount = openPlans.filter(p => p.priority === 'CRITICAL').length;
    const linkedJsmCount = enriched.filter(p => !!p.jsmIssueKey).length;

    const total = filtered.length;
    const paginated = filtered.slice(offset, offset + limit);

    return {
      success: true,
      plans: paginated,
      total,
      limit,
      offset,
      metrics: {
        openCount: openPlans.length,
        dueTodayCount,
        criticalDueCount,
        linkedJsmCount
      }
    };
  }

  /**
   * Get single plan detail with tasks, linked JSM issue, guided instructions, verification, and audit history
   */
  async getPlanDetail(tenantId = 'default-tenant', planId) {
    let plan = await this.getPlanById(tenantId, planId);
    if (!plan && planId.startsWith('NX-')) {
      plan = await this.getPlanByExceptionId(tenantId, planId);
    }
    if (!plan) return null;

    let [tasks, jsmIssue, auditHistory] = await Promise.all([
      this.getTasks(tenantId, plan.id),
      jsmIssueService.getLinkedIssue(tenantId, plan.exceptionId),
      this.getAuditHistory(tenantId, plan.id)
    ]);

    if (!jsmIssue && plan.id) {
      jsmIssue = await jsmIssueService.getLinkedIssue(tenantId, plan.id);
    }

    let jsmKey = jsmIssue ? (jsmIssue.externalIssueKey || jsmIssue.external_issue_key) : (plan.jsmIssueKey || plan.jsm_issue_key || null);
    let jsmUrl = jsmIssue ? (jsmIssue.externalIssueUrl || jsmIssue.external_issue_url) : (plan.jsmIssueUrl || plan.jsm_issue_url || null);

    if (!jsmKey || jsmKey === 'None') {
      try {
        const autoRes = await jsmIssueService.createOrLinkIssue(tenantId, plan.exceptionId, {
          remediationPlanId: plan.id,
          summary: `[Nexus AI] Corrective action for ${plan.title || plan.exceptionId}`,
          priority: plan.priority || 'High',
          actor: plan.createdBy || 'Nexus AI'
        });
        if (autoRes?.issueKey) {
          jsmKey = autoRes.issueKey;
          jsmUrl = autoRes.issueUrl;
          jsmIssue = autoRes.issue || {
            externalIssueKey: jsmKey,
            externalIssueUrl: jsmUrl,
            issueStatus: 'Open'
          };
          plan.jsmIssueKey = jsmKey;
          plan.jsm_issue_key = jsmKey;
          plan.jsmIssueUrl = jsmUrl;
          plan.jsm_issue_url = jsmUrl;
          db.memoryTables.remediation_plans.set(`${tenantId}:${plan.id}`, plan);
          db.memoryTables.remediation_plans.set(`${tenantId}:${plan.exceptionId}`, plan);
        }
      } catch (e) {
        console.warn('Auto-create JSM issue in getPlanDetail warning:', e.message);
      }
    }

    // Fetch related Exception
    let exceptionDetail = null;
    try {
      exceptionDetail = await reconciliationOrchestrator.getConflictDetail(tenantId, plan.exceptionId);
    } catch (e) { }

    const guidedInstructions = guidedRemediationHelper.getInstructions(exceptionDetail || {
      ruleId: plan.ruleId,
      title: plan.title,
      canonicalEntityId: plan.entity
    });

    const totalTasks = tasks.length;
    const completedTasks = tasks.filter(t =>
      t.status === TASK_STATUS.MANUALLY_COMPLETED ||
      t.status === TASK_STATUS.VERIFIED ||
      t.status === 'Resolved' ||
      t.status === 'Done'
    ).length;

    return {
      success: true,
      plan: {
        ...plan,
        totalTasks,
        completedTasks,
        tasksSummary: totalTasks > 0 ? `${completedTasks}/${totalTasks}` : '0/0',
        jsmIssueKey: jsmKey,
        jsmIssueUrl: jsmUrl || (jsmKey ? `https://your-domain.atlassian.net/browse/${jsmKey}` : null)
      },
      tasks,
      jsmIssue: jsmIssue || (jsmKey ? { externalIssueKey: jsmKey, externalIssueUrl: jsmUrl, issueStatus: 'Open' } : null),
      linkedJsmIssue: jsmKey,
      exception: exceptionDetail,
      guidedInstructions,
      auditHistory
    };
  }

  /**
   * Get tasks for a plan
   */
  async getTasks(tenantId = 'default-tenant', planId) {
    const tasks = [];
    for (const t of db.memoryTables.remediation_tasks.values()) {
      if ((t.tenant_id === tenantId || t.tenantId === tenantId) &&
        (t.remediation_plan_id === planId || t.remediationPlanId === planId)) {
        tasks.push(t);
      }
    }

    if (tasks.length === 0) {
      try {
        const res = await db.query(
          `SELECT * FROM remediation_tasks WHERE tenant_id = $1 AND remediation_plan_id = $2 ORDER BY created_at ASC`,
          [tenantId, planId]
        );
        if (res.rows) {
          for (const row of res.rows) {
            const mapped = this._mapRowToTask(row);
            db.memoryTables.remediation_tasks.set(`${tenantId}:${mapped.id}`, mapped);
            tasks.push(mapped);
          }
        }
      } catch (e) { }
    }

    return tasks;
  }

  /**
   * Update a task's status, notes, or assignment
   */
  async updateTask(tenantId = 'default-tenant', taskId, updates = {}, actor = 'Alex Morgan') {
    const memoryKey = `${tenantId}:${taskId}`;
    let task = db.memoryTables.remediation_tasks.get(memoryKey);

    if (!task) {
      const res = await db.query(
        `SELECT * FROM remediation_tasks WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
        [tenantId, taskId]
      );
      if (res.rows && res.rows.length > 0) {
        task = this._mapRowToTask(res.rows[0]);
      }
    }

    if (!task) throw new Error(`Task ${taskId} not found`);

    const prevStatus = task.status;
    const now = new Date().toISOString();

    if (updates.status) task.status = updates.status;
    if (updates.completionNotes !== undefined) task.completionNotes = updates.completionNotes;
    if (updates.assignedTo) task.assignedTo = updates.assignedTo;
    if (updates.dueDate) task.dueDate = updates.dueDate;
    if (updates.priority) task.priority = updates.priority;
    task.updatedAt = now;

    db.memoryTables.remediation_tasks.set(memoryKey, task);

    try {
      await db.query(
        `UPDATE remediation_tasks 
         SET status = $1, completion_notes = $2, assigned_to = $3, due_date = $4, priority = $5, updated_at = $6
         WHERE tenant_id = $7 AND id = $8`,
        [task.status, task.completionNotes, task.assignedTo, task.dueDate, task.priority, now, tenantId, taskId]
      );
    } catch (e) { }

    // Record task history transition
    const histId = `thist-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const histRecord = {
      id: histId,
      task_id: taskId,
      taskId,
      previous_status: prevStatus,
      new_status: task.status,
      actor_id: actor,
      note: updates.completionNotes || `Status updated from ${prevStatus} to ${task.status}`,
      created_at: now
    };
    db.memoryTables.remediation_task_history.set(histId, histRecord);

    // If all tasks are completed, move plan to AWAITING_VERIFICATION (not VERIFIED)
    const targetPlanId = task.remediationPlanId || task.remediation_plan_id;
    const allTasks = await this.getTasks(tenantId, targetPlanId);
    const isTaskDone = (st) => {
      const s = String(st || '').toUpperCase().trim();
      return s === 'MANUALLY_COMPLETED' || s === 'VERIFIED' || s === 'DONE' || s === 'COMPLETED' || s === 'RESOLVED';
    };
    const allCompleted = allTasks.length > 0 && allTasks.every(t => isTaskDone(t.status));

    let planStatus = null;
    if (allCompleted) {
      await this.updatePlanStatus(tenantId, targetPlanId, REMEDIATION_STATUS.AWAITING_VERIFICATION, actor, 'All remediation tasks completed. Ready for independent verification.');
      planStatus = REMEDIATION_STATUS.AWAITING_VERIFICATION;
    } else {
      const currentPlan = await this.getPlanById(tenantId, targetPlanId);
      if (currentPlan && currentPlan.status === REMEDIATION_STATUS.AWAITING_VERIFICATION) {
        await this.updatePlanStatus(tenantId, targetPlanId, REMEDIATION_STATUS.INVESTIGATING, actor, 'Remediation task resumed or incomplete. Status returned to Investigating.');
        planStatus = REMEDIATION_STATUS.INVESTIGATING;
      }
    }

    // Record Audit
    const auditId = `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const auditRecord = {
      id: auditId,
      tenant_id: tenantId,
      tenantId,
      remediation_plan_id: task.remediationPlanId,
      remediationPlanId: task.remediationPlanId,
      actor_id: actor,
      action: 'TASK_UPDATED',
      previous_state: { status: prevStatus },
      new_state: { taskId, status: task.status, completionNotes: task.completionNotes },
      metadata: { planStatus },
      created_at: now,
      createdAt: now
    };
    db.memoryTables.remediation_audit_history.set(`${tenantId}:${auditId}`, auditRecord);

    // Record Centralized Immutable Audit Event (Phase 6)
    try {
      await auditService.recordEvent({
        tenantId,
        category: AUDIT_EVENT_CATEGORIES.REMEDIATION,
        action: AUDIT_ACTIONS.REMEDIATION_TASK_UPDATED,
        actor: { id: actor, name: actor, role: 'ADMIN' },
        targetType: 'REMEDIATION_TASK',
        targetId: taskId,
        previousState: { status: prevStatus },
        newState: { status: task.status, completionNotes: task.completionNotes, assignedTo: task.assignedTo },
        metadata: { planId: task.remediationPlanId, planStatus }
      });
    } catch (e) { }

    return {
      success: true,
      task,
      planStatus
    };
  }

  /**
   * Update plan level status
   */
  async updatePlanStatus(tenantId = 'default-tenant', planId, newStatus, actor = 'Alex Morgan', reason = null) {
    const plan = await this.getPlanById(tenantId, planId);
    if (!plan) throw new Error(`Plan ${planId} not found`);

    const prevStatus = plan.status;
    const now = new Date().toISOString();
    plan.status = newStatus;
    plan.updatedAt = now;
    if (newStatus === REMEDIATION_STATUS.VERIFIED || newStatus === REMEDIATION_STATUS.RESOLVED) {
      plan.verifiedAt = now;
    }

    db.memoryTables.remediation_plans.set(`${tenantId}:${planId}`, plan);
    db.memoryTables.remediation_plans.set(`${tenantId}:${plan.exceptionId}`, plan);

    try {
      await db.query(
        `UPDATE remediation_plans SET status = $1, updated_at = $2, verified_at = $3 WHERE tenant_id = $4 AND id = $5`,
        [newStatus, now, plan.verifiedAt, tenantId, planId]
      );
    } catch (e) { }

    // When returning to INVESTIGATING (e.g. from FAILED or AWAITING_VERIFICATION), keep linked exception in sync
    if (newStatus === REMEDIATION_STATUS.INVESTIGATING && plan.exceptionId) {
      try {
        await conflictLifecycleService.updateStatus(tenantId, plan.exceptionId, {
          status: 'INVESTIGATING',
          actor,
          notes: `Remediation plan reopened for investigation: ${reason || 'Investigation resumed by user'}`
        });
      } catch (e) { }
    }

    // Record Audit
    const auditId = `audit-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const auditRecord = {
      id: auditId,
      tenant_id: tenantId,
      tenantId,
      remediation_plan_id: planId,
      remediationPlanId: planId,
      exception_id: plan.exceptionId,
      exceptionId: plan.exceptionId,
      actor_id: actor,
      action: 'PLAN_STATUS_CHANGED',
      previous_state: { status: prevStatus },
      new_state: { status: newStatus, reason },
      metadata: {},
      created_at: now,
      createdAt: now
    };
    db.memoryTables.remediation_audit_history.set(`${tenantId}:${auditId}`, auditRecord);

    // Record Centralized Immutable Audit Event (Phase 6)
    try {
      await auditService.recordEvent({
        tenantId,
        category: AUDIT_EVENT_CATEGORIES.REMEDIATION,
        action: newStatus === REMEDIATION_STATUS.VERIFIED
          ? AUDIT_ACTIONS.VERIFICATION_PASSED
          : AUDIT_ACTIONS.REMEDIATION_TASK_UPDATED,
        actor: { id: actor, name: actor, role: 'ADMIN' },
        targetType: 'REMEDIATION_PLAN',
        targetId: planId,
        previousState: { status: prevStatus },
        newState: { status: newStatus, reason },
        metadata: { exceptionId: plan.exceptionId, reason }
      });
    } catch (e) { }

    return { success: true, plan };
  }

  /**
   * Get plan audit history
   */
  async getAuditHistory(tenantId = 'default-tenant', planId) {
    const events = [];
    for (const a of db.memoryTables.remediation_audit_history.values()) {
      if ((a.tenant_id === tenantId || a.tenantId === tenantId) &&
        (a.remediation_plan_id === planId || a.remediationPlanId === planId)) {
        events.push(a);
      }
    }

    if (events.length === 0) {
      try {
        const res = await db.query(
          `SELECT * FROM remediation_audit_history WHERE tenant_id = $1 AND remediation_plan_id = $2 ORDER BY created_at DESC`,
          [tenantId, planId]
        );
        if (res.rows) {
          for (const row of res.rows) {
            events.push({
              id: row.id,
              tenantId: row.tenant_id,
              remediationPlanId: row.remediation_plan_id,
              exceptionId: row.exception_id,
              actorId: row.actor_id,
              action: row.action,
              previousState: typeof row.previous_state === 'string' ? JSON.parse(row.previous_state) : row.previous_state,
              newState: typeof row.new_state === 'string' ? JSON.parse(row.new_state) : row.new_state,
              metadata: typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata,
              createdAt: row.created_at
            });
          }
        }
      } catch (e) { }
    }

    return events.sort((a, b) => new Date(b.createdAt || b.created_at) - new Date(a.createdAt || a.created_at));
  }

  _mapRowToPlan(row) {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      exceptionId: row.exception_id,
      title: row.title,
      description: row.description,
      objective: row.objective,
      status: (row.status === 'IN_PROGRESS' || row.status === 'INVESTIGATING') ? 'INVESTIGATING' : row.status,
      priority: row.priority,
      riskScore: row.risk_score,
      assignedTo: row.assigned_to,
      dueDate: row.due_date,
      executionMode: row.execution_mode,
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      verifiedAt: row.verified_at
    };
  }

  _mapRowToTask(row) {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      remediationPlanId: row.remediation_plan_id,
      title: row.title,
      description: row.description,
      status: row.status,
      priority: row.priority,
      assignedTo: row.assigned_to,
      dueDate: row.due_date,
      executionMode: row.execution_mode,
      completionNotes: row.completion_notes,
      verificationRequirement: row.verification_requirement,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }
}

export const remediationPlanService = new RemediationPlanService();

