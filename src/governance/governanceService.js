/**
 * Nexus AI — Tenant Governance & Data Retention Service (Phase 6)
 * Manages tenant-level compliance policies, retention windows, PII masking,
 * and automated data pruning.
 */

import { db } from '../services/db.js';
import { storageService } from '../services/storageService.js';
import { auditService } from './auditService.js';
import { AUDIT_EVENT_CATEGORIES, AUDIT_ACTIONS, COMPLIANCE_FRAMEWORKS } from './constants.js';

let governanceTablePromise = null;

export async function ensureGovernanceTable() {
  if (governanceTablePromise) return governanceTablePromise;

  governanceTablePromise = (async () => {
    try {
      await db.query(`
        CREATE TABLE IF NOT EXISTS tenant_governance_settings (
          tenant_id VARCHAR(100) PRIMARY KEY,
          retention_days INT DEFAULT 2555,
          pii_masking_enabled BOOLEAN DEFAULT true,
          require_remediation_approval BOOLEAN DEFAULT false,
          auto_verify_on_task_completion BOOLEAN DEFAULT true,
          compliance_framework VARCHAR(50) DEFAULT 'SOC2_TYPE_II',
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        )
      `);
    } catch (err) {
      governanceTablePromise = null;
    }
  })();

  return governanceTablePromise;
}

export class GovernanceService {
  /**
   * Get tenant governance configuration
   */
  async getSettings(tenantId = 'default-tenant') {
    const memoryKey = `gov:${tenantId}`;
    let extended = {};
    try {
      extended = (await storageService.get(`tenant:${tenantId}:extended_settings`)) || {};
    } catch (e) {}

    await ensureGovernanceTable();

    if (db.memoryTables.tenant_governance_settings.has(memoryKey)) {
      return { ...extended, ...db.memoryTables.tenant_governance_settings.get(memoryKey) };
    }

    try {
      const res = await db.query(
        `SELECT * FROM tenant_governance_settings WHERE tenant_id = $1`,
        [tenantId]
      );
      if (res.rows && res.rows.length > 0) {
        const row = res.rows[0];
        const record = {
          ...extended,
          tenantId: row.tenant_id,
          retentionDays: row.retention_days || 2555, // 7 years default
          piiMaskingEnabled: row.pii_masking_enabled ?? true,
          requireRemediationApproval: row.require_remediation_approval ?? false,
          autoVerifyOnTaskCompletion: row.auto_verify_on_task_completion ?? true,
          complianceFramework: row.compliance_framework || COMPLIANCE_FRAMEWORKS.SOC2_TYPE_II,
          updatedAt: row.updated_at
        };
        db.memoryTables.tenant_governance_settings.set(memoryKey, record);
        return record;
      }
    } catch (e) {}

    // Default enterprise governance configuration
    const defaults = {
      ...extended,
      tenantId,
      retentionDays: extended.retentionDays || 2555, // 7 Years (SOC2 Type II Standard)
      piiMaskingEnabled: extended.piiMaskingEnabled ?? true,
      requireRemediationApproval: extended.requireRemediationApproval ?? false,
      autoVerifyOnTaskCompletion: extended.autoVerifyOnTaskCompletion ?? true,
      complianceFramework: extended.complianceFramework || COMPLIANCE_FRAMEWORKS.SOC2_TYPE_II,
      updatedAt: extended.updatedAt || new Date().toISOString()
    };
    db.memoryTables.tenant_governance_settings.set(memoryKey, defaults);
    return defaults;
  }

  /**
   * Update tenant governance configuration
   */
  async updateSettings(tenantId = 'default-tenant', updates = {}, actor = 'Administrator') {
    const existing = await this.getSettings(tenantId);
    const now = new Date().toISOString();

    const merged = {
      ...existing,
      ...updates,
      retentionDays: updates.retentionDays !== undefined ? parseInt(updates.retentionDays) : existing.retentionDays,
      piiMaskingEnabled: updates.piiMaskingEnabled !== undefined ? Boolean(updates.piiMaskingEnabled) : existing.piiMaskingEnabled,
      requireRemediationApproval: updates.requireRemediationApproval !== undefined ? Boolean(updates.requireRemediationApproval) : existing.requireRemediationApproval,
      autoVerifyOnTaskCompletion: updates.autoVerifyOnTaskCompletion !== undefined ? Boolean(updates.autoVerifyOnTaskCompletion) : existing.autoVerifyOnTaskCompletion,
      complianceFramework: updates.complianceFramework || existing.complianceFramework,
      updatedAt: now
    };

    const memoryKey = `gov:${tenantId}`;
    db.memoryTables.tenant_governance_settings.set(memoryKey, merged);

    // Persist full extended settings (verification policies, notification prefs, detection policy flags) in Forge KVS
    try {
      await storageService.set(`tenant:${tenantId}:extended_settings`, merged);
    } catch (e) {}

    try {
      await db.query(
        `INSERT INTO tenant_governance_settings 
         (tenant_id, retention_days, pii_masking_enabled, require_remediation_approval, auto_verify_on_task_completion, compliance_framework, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (tenant_id) DO UPDATE SET
           retention_days = EXCLUDED.retention_days,
           pii_masking_enabled = EXCLUDED.pii_masking_enabled,
           require_remediation_approval = EXCLUDED.require_remediation_approval,
           auto_verify_on_task_completion = EXCLUDED.auto_verify_on_task_completion,
           compliance_framework = EXCLUDED.compliance_framework,
           updated_at = EXCLUDED.updated_at`,
        [
          tenantId, merged.retentionDays, merged.piiMaskingEnabled,
          merged.requireRemediationApproval, merged.autoVerifyOnTaskCompletion,
          merged.complianceFramework, now
        ]
      );
    } catch (e) {
      console.warn('Governance settings persistence notice:', e.message);
    }

    // Record immutable audit event
    await auditService.recordEvent({
      tenantId,
      category: AUDIT_EVENT_CATEGORIES.GOVERNANCE,
      action: AUDIT_ACTIONS.POLICY_UPDATED,
      actor,
      targetType: 'GOVERNANCE_SETTINGS',
      targetId: tenantId,
      previousState: existing,
      newState: merged,
      metadata: { description: 'Enterprise governance policy updated.' }
    });

    return {
      success: true,
      ...merged,
      settings: merged
    };
  }

  /**
   * Enforce retention policy by pruning expired logs and verification traces
   */
  async executeDataRetention(tenantId = 'default-tenant') {
    const settings = await this.getSettings(tenantId);
    const retentionMs = settings.retentionDays * 24 * 60 * 60 * 1000;
    const cutoffDate = new Date(Date.now() - retentionMs).toISOString();

    let prunedCount = 0;

    // Prune expired verification runs from memory
    for (const [key, run] of db.memoryTables.verification_runs.entries()) {
      if ((run.tenant_id === tenantId || run.tenantId === tenantId) && (run.started_at || run.startedAt) < cutoffDate) {
        db.memoryTables.verification_runs.delete(key);
        prunedCount++;
      }
    }

    // Prune from database
    try {
      const res = await db.query(
        `DELETE FROM verification_runs WHERE tenant_id = $1 AND started_at < $2`,
        [tenantId, cutoffDate]
      );
      if (res.rowCount) prunedCount += res.rowCount;
    } catch (e) {}

    // Record audit event
    await auditService.recordEvent({
      tenantId,
      category: AUDIT_EVENT_CATEGORIES.GOVERNANCE,
      action: AUDIT_ACTIONS.RETENTION_EXECUTED,
      actor: 'SYSTEM',
      targetType: 'DATA_RETENTION',
      targetId: tenantId,
      metadata: {
        retentionDays: settings.retentionDays,
        cutoffDate,
        prunedCount
      }
    });

    return {
      success: true,
      tenantId,
      retentionDays: settings.retentionDays,
      cutoffDate,
      prunedCount
    };
  }

  /**
   * Alias for executeDataRetention
   */
  async executeRetentionPolicy(tenantId = 'default-tenant', actor) {
    return this.executeDataRetention(tenantId);
  }
}

export const governanceService = new GovernanceService();

// Fire non-blocking table creation on module load
ensureGovernanceTable().catch(() => {});

