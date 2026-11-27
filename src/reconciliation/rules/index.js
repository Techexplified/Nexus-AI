/**
 * Master Rule Registry
 * Consolidates all reconciliation rules across Employees, Identities, Devices, Assets, JSM, and Relationships.
 */
import { employeeRules } from './employeeRules.js';
import { deviceRules } from './deviceRules.js';
import { identityRules } from './identityRules.js';
import { assetRules } from './assetRules.js';
import { serviceManagementRules } from './serviceManagementRules.js';
import { relationshipRules } from './relationshipRules.js';
import { db } from '../../services/db.js';

export const ALL_RECONCILIATION_RULES = [
  ...employeeRules,
  ...deviceRules,
  ...identityRules,
  ...assetRules,
  ...serviceManagementRules,
  ...relationshipRules
];

export const ruleRegistry = {
  /**
   * Get all registered rules, merged with tenant-specific enablement/configuration
   */
  async getRulesForTenant(tenantId = 'default-tenant') {
    const tenantOverrides = new Map();

    for (const r of db.memoryTables.reconciliation_rules.values()) {
      if (r.tenant_id === tenantId) {
        tenantOverrides.set(r.rule_id, r);
      }
    }

    try {
      const res = await db.query(
        `SELECT rule_id, is_enabled, severity, min_confidence, configuration
         FROM reconciliation_rules
         WHERE tenant_id = $1`,
        [tenantId]
      );
      if (res.rows) {
        for (const row of res.rows) {
          tenantOverrides.set(row.rule_id, row);
        }
      }
    } catch (e) {}

    return ALL_RECONCILIATION_RULES.map(rule => {
      const override = tenantOverrides.get(rule.ruleId);
      return {
        ...rule,
        isEnabled: override?.is_enabled !== undefined ? override.is_enabled : rule.isEnabled,
        severity: override?.severity || rule.severity,
        minConfidence: override?.min_confidence !== undefined ? parseFloat(override.min_confidence) : rule.minConfidence,
        configuration: override?.configuration || {}
      };
    });
  },

  /**
   * Find a rule by ID
   */
  async getRuleById(tenantId, ruleId) {
    const rules = await this.getRulesForTenant(tenantId);
    return rules.find(r => r.ruleId === ruleId) || null;
  },

  /**
   * Toggle a rule's enabled state for a tenant
   */
  async toggleRule(tenantId, ruleId, isEnabled) {
    const rule = ALL_RECONCILIATION_RULES.find(r => r.ruleId === ruleId);
    if (!rule) throw new Error(`Rule ${ruleId} not found in registry`);

    const now = new Date().toISOString();
    const record = {
      rule_id: ruleId,
      tenant_id: tenantId,
      rule_name: rule.ruleName,
      description: rule.description,
      entity_type: rule.entityType,
      category: rule.category,
      source_systems: rule.sourceSystems,
      attributes_evaluated: rule.attributesEvaluated,
      severity: rule.severity,
      min_confidence: rule.minConfidence,
      is_enabled: Boolean(isEnabled),
      rule_version: rule.ruleVersion,
      configuration: {},
      updated_at: now
    };

    db.memoryTables.reconciliation_rules.set(`${tenantId}:${ruleId}`, record);

    try {
      await db.query(
        `INSERT INTO reconciliation_rules (rule_id, tenant_id, rule_name, description, entity_type, category, source_systems, attributes_evaluated, severity, min_confidence, is_enabled, rule_version, configuration, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         ON CONFLICT (tenant_id, rule_id)
         DO UPDATE SET is_enabled = EXCLUDED.is_enabled, updated_at = EXCLUDED.updated_at`,
        [ruleId, tenantId, rule.ruleName, rule.description, rule.entityType, rule.category, JSON.stringify(rule.sourceSystems), JSON.stringify(rule.attributesEvaluated), rule.severity, rule.minConfidence, Boolean(isEnabled), rule.ruleVersion, '{}', now, now]
      );
    } catch (e) {}

    return { success: true, ruleId, isEnabled: Boolean(isEnabled) };
  },

  /**
   * Update a rule's severity level for a tenant
   */
  async updateRuleSeverity(tenantId, ruleId, severity) {
    const validSeverities = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
    const normSev = (severity || 'HIGH').toUpperCase();
    if (!validSeverities.includes(normSev)) throw new Error(`Invalid severity: ${severity}`);

    const rule = ALL_RECONCILIATION_RULES.find(r => r.ruleId === ruleId);
    if (!rule) throw new Error(`Rule ${ruleId} not found in registry`);

    const now = new Date().toISOString();
    const existing = db.memoryTables.reconciliation_rules.get(`${tenantId}:${ruleId}`) || {};
    const record = {
      ...existing,
      rule_id: ruleId,
      tenant_id: tenantId,
      rule_name: rule.ruleName,
      description: rule.description,
      entity_type: rule.entityType,
      category: rule.category,
      source_systems: rule.sourceSystems,
      attributes_evaluated: rule.attributesEvaluated,
      severity: normSev,
      min_confidence: rule.minConfidence,
      is_enabled: existing.is_enabled !== undefined ? existing.is_enabled : rule.isEnabled,
      rule_version: rule.ruleVersion,
      configuration: existing.configuration || {},
      updated_at: now
    };

    db.memoryTables.reconciliation_rules.set(`${tenantId}:${ruleId}`, record);

    try {
      await db.query(
        `INSERT INTO reconciliation_rules (rule_id, tenant_id, rule_name, description, entity_type, category, source_systems, attributes_evaluated, severity, min_confidence, is_enabled, rule_version, configuration, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         ON CONFLICT (tenant_id, rule_id)
         DO UPDATE SET severity = EXCLUDED.severity, updated_at = EXCLUDED.updated_at`,
        [ruleId, tenantId, rule.ruleName, rule.description, rule.entityType, rule.category, JSON.stringify(rule.sourceSystems), JSON.stringify(rule.attributesEvaluated), normSev, rule.minConfidence, record.is_enabled, rule.ruleVersion, '{}', now, now]
      );
    } catch (e) {}

    return { success: true, ruleId, severity: normSev };
  }
};

