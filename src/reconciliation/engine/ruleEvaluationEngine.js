/**
 * Rule Evaluation Engine
 * Orchestrates rule execution across canonical entities, enforces confidence & freshness
 * preconditions, and generates deduplicated conflicts with full audit trails.
 */
import crypto from 'crypto';
import { db } from '../../services/db.js';
import { ruleRegistry } from '../rules/index.js';
import { freshnessService, EVALUATION_PRECONDITION_STATUS } from '../services/freshnessService.js';
import { conflictClassificationService } from './conflictClassificationService.js';
import { conflictDeduplicationService } from './conflictDeduplicationService.js';
import { conflictEvidenceService } from './conflictEvidenceService.js';
import { entityRetrievalService } from './entityRetrievalService.js';

export const ruleEvaluationEngine = {
  /**
   * Evaluate all enabled rules against a tenant canonical dataset
   */
  async evaluateDataset(tenantId = 'default-tenant', dataset, options = {}) {
    const { runId, targetRuleId = null, targetEntityId = null } = options;

    // Preload existing tenant conflicts from Neon Postgres in a single query
    await conflictDeduplicationService.preloadTenantConflicts(tenantId);

    const rules = await ruleRegistry.getRulesForTenant(tenantId);
    const enabledRules = rules.filter(r => r.isEnabled && (!targetRuleId || r.ruleId === targetRuleId));

    const results = {
      rulesExecuted: 0,
      rulesSkipped: 0,
      conflictsCreated: 0,
      conflictsUpdated: 0,
      conflictsReopened: 0,
      conflictsResolved: 0,
      detectedConflictIds: new Set(),
      executedRuleIds: [],
      conflicts: [],
      auditLogs: []
    };

    const allCanonicalIds = new Set([
      ...dataset.employees.map(e => e.canonicalId || e.canonical_id),
      ...dataset.identities.map(i => i.canonicalId || i.canonical_id),
      ...dataset.devices.map(d => d.canonicalId || d.canonical_id),
      ...dataset.assets.map(a => a.canonicalId || a.canonical_id),
      ...dataset.serviceRecords.map(s => s.canonicalId || s.canonical_id),
      ...dataset.groups.map(g => g.canonicalId || g.canonical_id)
    ]);

    for (const rule of enabledRules) {
      results.executedRuleIds.push(rule.ruleId);
      let executedForEntity = false;

      // ==========================================
      // 1. EMPLOYEE-CENTRIC RULES (EMP-001 to EMP-006, IDN-001, IDN-003, IDN-004)
      // ==========================================
      if (rule.entityType === 'EMPLOYEE') {
        const targetEmployees = targetEntityId
          ? dataset.employees.filter(e => (e.canonicalId || e.canonical_id) === targetEntityId)
          : dataset.employees;

        for (const emp of targetEmployees) {
          const empId = emp.canonicalId || emp.canonical_id;
          const linkedIdentities = entityRetrievalService.resolveEmployeeIdentities(emp, dataset.identities, dataset.relationships);

          // Check preconditions
          const pre = freshnessService.evaluateRulePreconditions(rule, {
            primaryEntity: emp,
            matchConfidence: 1.0,
            minConfidence: rule.minConfidence
          });

          if (!pre.canEvaluate) {
            results.rulesSkipped++;
            await this.recordAudit(tenantId, runId, rule.ruleId, empId, pre.status, false, null, pre.reason);
            continue;
          }

          try {
            const evalResult = await rule.evaluate({
              tenantId,
              employee: emp,
              linkedIdentities,
              allEmployees: dataset.employees,
              allIdentities: dataset.identities,
              allDevices: dataset.devices,
              allAssets: dataset.assets,
              relationships: dataset.relationships,
              provenanceValues: dataset.provenance.filter(p => (p.canonical_entity_id || p.canonicalEntityId) === empId)
            });

            executedForEntity = true;

            if (evalResult.hasConflict) {
              const conflict = conflictClassificationService.createConflict({
                tenantId,
                ruleId: rule.ruleId,
                ruleVersion: rule.ruleVersion,
                conflictCategory: rule.category,
                entityType: rule.entityType,
                canonicalEntityId: empId,
                relatedEntities: evalResult.relatedEntities || [],
                title: evalResult.title,
                description: evalResult.description,
                severity: rule.severity,
                affectedSources: evalResult.affectedSources || rule.sourceSystems,
                evidence: evalResult.evidence,
                reconciliationRunId: runId
              });

              // Deduplicate & Persist
              const dedupRes = await conflictDeduplicationService.deduplicateAndPersist(tenantId, conflict, runId, { batchMode: true });
              const activeConflict = dedupRes.conflict;

              results.detectedConflictIds.add(activeConflict.conflictId);
              results.conflicts.push(activeConflict);

              if (dedupRes.action === 'CREATED') results.conflictsCreated++;
              else if (dedupRes.action === 'REOPENED') results.conflictsReopened++;
              else results.conflictsUpdated++;

              // Save evidence details
              await conflictEvidenceService.persistEvidence(tenantId, activeConflict.conflictId, evalResult.evidence, { skipDbWrite: true });

              await this.recordAudit(tenantId, runId, rule.ruleId, empId, 'EVALUATED', true, activeConflict.conflictId);
            } else {
              await this.recordAudit(tenantId, runId, rule.ruleId, empId, 'EVALUATED', false, null);
            }
          } catch (err) {
            await this.recordAudit(tenantId, runId, rule.ruleId, empId, 'ERROR', false, null, err.message);
          }
        }
      }

      // ==========================================
      // 2. DIGITAL IDENTITY-CENTRIC RULES (EMP-007, IDN-002)
      // ==========================================
      else if (rule.entityType === 'DIGITAL_IDENTITY') {
        const targetIdentities = targetEntityId
          ? dataset.identities.filter(i => (i.canonicalId || i.canonical_id) === targetEntityId)
          : dataset.identities;

        for (const ident of targetIdentities) {
          const identId = ident.canonicalId || ident.canonical_id;
          const linkedEmp = dataset.employees.find(e =>
            (e.canonicalId || e.canonical_id) === (ident.linkedEmployeeId || ident.linked_employee_id) ||
            (e.identity?.primaryEmail || e.primary_email || '').toLowerCase().trim() === (ident.email || '').toLowerCase().trim()
          );

          try {
            const evalResult = await rule.evaluate({
              tenantId,
              identity: ident,
              linkedEmployee: linkedEmp,
              allEmployees: dataset.employees
            });

            executedForEntity = true;

            if (evalResult.hasConflict) {
              const conflict = conflictClassificationService.createConflict({
                tenantId,
                ruleId: rule.ruleId,
                ruleVersion: rule.ruleVersion,
                conflictCategory: rule.category,
                entityType: rule.entityType,
                canonicalEntityId: identId,
                relatedEntities: evalResult.relatedEntities || [],
                title: evalResult.title,
                description: evalResult.description,
                severity: rule.severity,
                affectedSources: evalResult.affectedSources || rule.sourceSystems,
                evidence: evalResult.evidence,
                reconciliationRunId: runId
              });

              const dedupRes = await conflictDeduplicationService.deduplicateAndPersist(tenantId, conflict, runId, { batchMode: true });
              const activeConflict = dedupRes.conflict;

              results.detectedConflictIds.add(activeConflict.conflictId);
              results.conflicts.push(activeConflict);

              if (dedupRes.action === 'CREATED') results.conflictsCreated++;
              else if (dedupRes.action === 'REOPENED') results.conflictsReopened++;
              else results.conflictsUpdated++;

              await conflictEvidenceService.persistEvidence(tenantId, activeConflict.conflictId, evalResult.evidence, { skipDbWrite: true });
              await this.recordAudit(tenantId, runId, rule.ruleId, identId, 'EVALUATED', true, activeConflict.conflictId);
            } else {
              await this.recordAudit(tenantId, runId, rule.ruleId, identId, 'EVALUATED', false, null);
            }
          } catch (err) {
            await this.recordAudit(tenantId, runId, rule.ruleId, identId, 'ERROR', false, null, err.message);
          }
        }
      }

      // ==========================================
      // 3. DEVICE-CENTRIC RULES (DEV-001, DEV-002, DEV-004 to DEV-007, REL-001)
      // ==========================================
      else if (rule.entityType === 'DEVICE') {
        const targetDevices = targetEntityId
          ? dataset.devices.filter(d => (d.canonicalId || d.canonical_id) === targetEntityId)
          : dataset.devices;

        for (const dev of targetDevices) {
          const devId = dev.canonicalId || dev.canonical_id;
          const linkedAsset = entityRetrievalService.resolveDeviceToAsset(dev, dataset.assets, dataset.relationships);

          try {
            const evalResult = await rule.evaluate({
              tenantId,
              device: dev,
              linkedAsset,
              relationships: dataset.relationships,
              allEmployees: dataset.employees,
              allAssets: dataset.assets
            });

            executedForEntity = true;

            if (evalResult.hasConflict) {
              const conflict = conflictClassificationService.createConflict({
                tenantId,
                ruleId: rule.ruleId,
                ruleVersion: rule.ruleVersion,
                conflictCategory: rule.category,
                entityType: rule.entityType,
                canonicalEntityId: devId,
                relatedEntities: evalResult.relatedEntities || [],
                title: evalResult.title,
                description: evalResult.description,
                severity: rule.severity,
                affectedSources: evalResult.affectedSources || rule.sourceSystems,
                evidence: evalResult.evidence,
                reconciliationRunId: runId
              });

              const dedupRes = await conflictDeduplicationService.deduplicateAndPersist(tenantId, conflict, runId, { batchMode: true });
              const activeConflict = dedupRes.conflict;

              results.detectedConflictIds.add(activeConflict.conflictId);
              results.conflicts.push(activeConflict);

              if (dedupRes.action === 'CREATED') results.conflictsCreated++;
              else if (dedupRes.action === 'REOPENED') results.conflictsReopened++;
              else results.conflictsUpdated++;

              await conflictEvidenceService.persistEvidence(tenantId, activeConflict.conflictId, evalResult.evidence, { skipDbWrite: true });
              await this.recordAudit(tenantId, runId, rule.ruleId, devId, 'EVALUATED', true, activeConflict.conflictId);
            } else {
              await this.recordAudit(tenantId, runId, rule.ruleId, devId, 'EVALUATED', false, null);
            }
          } catch (err) {
            await this.recordAudit(tenantId, runId, rule.ruleId, devId, 'ERROR', false, null, err.message);
          }
        }
      }

      // ==========================================
      // 4. ASSET-CENTRIC RULES (DEV-003, AST-001, AST-002, REL-002)
      // ==========================================
      else if (rule.entityType === 'ASSET') {
        const targetAssets = targetEntityId
          ? dataset.assets.filter(a => (a.canonicalId || a.canonical_id) === targetEntityId)
          : dataset.assets;

        for (const ast of targetAssets) {
          const astId = ast.canonicalId || ast.canonical_id;
          const linkedDevice = dataset.devices.find(d =>
            (d.canonicalId || d.canonical_id) === (ast.linkedDeviceId || ast.linked_device_id) ||
            (d.deviceIdentity?.cleanSerialNumber && ast.cleanSerialNumber && d.deviceIdentity.cleanSerialNumber === ast.cleanSerialNumber)
          );

          try {
            const evalResult = await rule.evaluate({
              tenantId,
              asset: ast,
              linkedDevice,
              allEmployees: dataset.employees,
              allDevices: dataset.devices
            });

            executedForEntity = true;

            if (evalResult.hasConflict) {
              const conflict = conflictClassificationService.createConflict({
                tenantId,
                ruleId: rule.ruleId,
                ruleVersion: rule.ruleVersion,
                conflictCategory: rule.category,
                entityType: rule.entityType,
                canonicalEntityId: astId,
                relatedEntities: evalResult.relatedEntities || [],
                title: evalResult.title,
                description: evalResult.description,
                severity: rule.severity,
                affectedSources: evalResult.affectedSources || rule.sourceSystems,
                evidence: evalResult.evidence,
                reconciliationRunId: runId
              });

              const dedupRes = await conflictDeduplicationService.deduplicateAndPersist(tenantId, conflict, runId, { batchMode: true });
              const activeConflict = dedupRes.conflict;

              results.detectedConflictIds.add(activeConflict.conflictId);
              results.conflicts.push(activeConflict);

              if (dedupRes.action === 'CREATED') results.conflictsCreated++;
              else if (dedupRes.action === 'REOPENED') results.conflictsReopened++;
              else results.conflictsUpdated++;

              await conflictEvidenceService.persistEvidence(tenantId, activeConflict.conflictId, evalResult.evidence, { skipDbWrite: true });
              await this.recordAudit(tenantId, runId, rule.ruleId, astId, 'EVALUATED', true, activeConflict.conflictId);
            } else {
              await this.recordAudit(tenantId, runId, rule.ruleId, astId, 'EVALUATED', false, null);
            }
          } catch (err) {
            await this.recordAudit(tenantId, runId, rule.ruleId, astId, 'ERROR', false, null, err.message);
          }
        }
      }

      // ==========================================
      // 5. SERVICE RECORD-CENTRIC RULES (JSM-001 to JSM-003)
      // ==========================================
      else if (rule.entityType === 'SERVICE_RECORD') {
        const targetRecords = targetEntityId
          ? dataset.serviceRecords.filter(s => (s.canonicalId || s.canonical_id) === targetEntityId)
          : dataset.serviceRecords;

        for (const srv of targetRecords) {
          const srvId = srv.canonicalId || srv.canonical_id;

          try {
            const evalResult = await rule.evaluate({
              tenantId,
              serviceRecord: srv,
              allAssets: dataset.assets,
              allEmployees: dataset.employees,
              allDevices: dataset.devices
            });

            executedForEntity = true;

            if (evalResult.hasConflict) {
              const conflict = conflictClassificationService.createConflict({
                tenantId,
                ruleId: rule.ruleId,
                ruleVersion: rule.ruleVersion,
                conflictCategory: rule.category,
                entityType: rule.entityType,
                canonicalEntityId: srvId,
                relatedEntities: evalResult.relatedEntities || [],
                title: evalResult.title,
                description: evalResult.description,
                severity: rule.severity,
                affectedSources: evalResult.affectedSources || rule.sourceSystems,
                evidence: evalResult.evidence,
                reconciliationRunId: runId
              });

              const dedupRes = await conflictDeduplicationService.deduplicateAndPersist(tenantId, conflict, runId, { batchMode: true });
              const activeConflict = dedupRes.conflict;

              results.detectedConflictIds.add(activeConflict.conflictId);
              results.conflicts.push(activeConflict);

              if (dedupRes.action === 'CREATED') results.conflictsCreated++;
              else if (dedupRes.action === 'REOPENED') results.conflictsReopened++;
              else results.conflictsUpdated++;

              await conflictEvidenceService.persistEvidence(tenantId, activeConflict.conflictId, evalResult.evidence, { skipDbWrite: true });
              await this.recordAudit(tenantId, runId, rule.ruleId, srvId, 'EVALUATED', true, activeConflict.conflictId);
            } else {
              await this.recordAudit(tenantId, runId, rule.ruleId, srvId, 'EVALUATED', false, null);
            }
          } catch (err) {
            await this.recordAudit(tenantId, runId, rule.ruleId, srvId, 'ERROR', false, null, err.message);
          }
        }
      }

      // ==========================================
      // 6. RELATIONSHIP-CENTRIC RULES (REL-003)
      // ==========================================
      else if (rule.entityType === 'RELATIONSHIP') {
        for (const rel of dataset.relationships) {
          try {
            const evalResult = await rule.evaluate({
              tenantId,
              relationship: rel,
              allCanonicalIds
            });

            executedForEntity = true;

            if (evalResult.hasConflict) {
              const conflict = conflictClassificationService.createConflict({
                tenantId,
                ruleId: rule.ruleId,
                ruleVersion: rule.ruleVersion,
                conflictCategory: rule.category,
                entityType: rule.entityType,
                canonicalEntityId: rel.id,
                relatedEntities: evalResult.relatedEntities || [],
                title: evalResult.title,
                description: evalResult.description,
                severity: rule.severity,
                affectedSources: evalResult.affectedSources || rule.sourceSystems,
                evidence: evalResult.evidence,
                reconciliationRunId: runId
              });

              const dedupRes = await conflictDeduplicationService.deduplicateAndPersist(tenantId, conflict, runId, { batchMode: true });
              const activeConflict = dedupRes.conflict;

              results.detectedConflictIds.add(activeConflict.conflictId);
              results.conflicts.push(activeConflict);

              if (dedupRes.action === 'CREATED') results.conflictsCreated++;
              else if (dedupRes.action === 'REOPENED') results.conflictsReopened++;
              else results.conflictsUpdated++;

              await conflictEvidenceService.persistEvidence(tenantId, activeConflict.conflictId, evalResult.evidence, { skipDbWrite: true });
              await this.recordAudit(tenantId, runId, rule.ruleId, rel.id, 'EVALUATED', true, activeConflict.conflictId);
            } else {
              await this.recordAudit(tenantId, runId, rule.ruleId, rel.id, 'EVALUATED', false, null);
            }
          } catch (err) {
            await this.recordAudit(tenantId, runId, rule.ruleId, rel.id, 'ERROR', false, null, err.message);
          }
        }
      }

      if (executedForEntity) {
        results.rulesExecuted++;
      }
    }

    // Batch-flush all detected/updated/reopened conflicts and evidence to Neon Postgres
    if (results.conflicts.length > 0) {
      await conflictDeduplicationService.flushConflictsBatch(tenantId, results.conflicts);
      const allEvidence = results.conflicts.flatMap(c => Array.isArray(c.evidence) ? c.evidence : []);
      if (allEvidence.length > 0) {
        await conflictEvidenceService.flushBatch(tenantId, allEvidence);
      }
    }

    return results;
  },

  /**
   * Record a rule evaluation audit log entry (in-memory during evaluation to prevent 600+ per-row SQL calls)
   */
  async recordAudit(tenantId, runId, ruleId, canonicalEntityId, evaluationStatus, hasConflict, conflictId, skipReason = null) {
    const id = `eval-${crypto.createHash('md5').update(`${tenantId}:${runId}:${ruleId}:${canonicalEntityId}:${Date.now()}:${Math.random()}`).digest('hex')}`;
    const now = new Date().toISOString();

    const record = {
      id,
      tenantId,
      runId,
      ruleId,
      canonicalEntityId,
      evaluationStatus,
      hasConflict,
      conflictId,
      skipReason,
      evaluatedAt: now
    };

    db.memoryTables.rule_evaluation_results.set(`${tenantId}:${id}`, record);
    return record;
  }
};

