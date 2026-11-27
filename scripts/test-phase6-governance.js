/**
 * Nexus AI - Phase 6 Enterprise Governance, Audit Trail & Security Test Suite
 * Comprehensive automated verification of:
 * 1. Centralized Audit Trail (all event categories, HMAC SHA-256, tamper detection)
 * 2. PII Masking and Privacy Controls
 * 3. Role-Based Access Control (RBAC roles and permissions)
 * 4. Tenant Governance & Retention Pruning Policies
 * 5. System Health Diagnostics & Source Connectivity
 * 6. Cross-Phase Event Automation (Exception, Remediation, Verification)
 */

import { strict as assert } from 'assert';
import { db } from '../src/services/db.js';
import {
  auditService,
  rbacService,
  governanceService,
  systemHealthService,
  AUDIT_EVENT_CATEGORIES,
  AUDIT_ACTIONS,
  USER_ROLES,
  PERMISSIONS,
  COMPLIANCE_FRAMEWORKS
} from '../src/governance/index.js';
import { conflictLifecycleService } from '../src/reconciliation/services/conflictLifecycleService.js';
import { remediationPlanService } from '../src/remediation/remediationPlanService.js';
import { verificationEngine } from '../src/verification/verificationEngine.js';

let passed = 0;
let failed = 0;

function it(desc, fn) {
  try {
    fn();
    console.log(`  ✓ PASS: ${desc}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ FAIL: ${desc}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

async function itAsync(desc, fn) {
  try {
    await fn();
    console.log(`  ✓ PASS: ${desc}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ FAIL: ${desc}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

async function runTestSuite() {
  console.log('===============================================================');
  console.log(' Nexus AI Phase 6: Enterprise Governance & Production Test Suite');
  console.log('===============================================================\n');

  const testTenant = `tenant-p6-test-${Date.now()}`;
  const adminActor = {
    id: 'user-admin-01',
    name: 'Sarah Connor',
    role: USER_ROLES.ADMIN
  };
  const auditorActor = {
    id: 'user-audit-01',
    name: 'Elliot Alderson',
    role: USER_ROLES.AUDITOR
  };
  const viewerActor = {
    id: 'user-view-01',
    name: 'Jim Halpert',
    role: USER_ROLES.VIEWER
  };

  // -------------------------------------------------------------------------
  // 1. Centralized Audit Trail & Cryptographic Tamper-Evidence
  // -------------------------------------------------------------------------
  console.log('1. Centralized Audit Trail & Cryptographic Checksums:');

  await itAsync('Records audit event with valid HMAC SHA-256 checksum', async () => {
    const event = await auditService.recordEvent({
      tenantId: testTenant,
      eventCategory: AUDIT_EVENT_CATEGORIES.INTEGRATION,
      action: AUDIT_ACTIONS.INTEGRATION_CONNECTED,
      actor: adminActor,
      targetType: 'integration',
      targetId: 'google-workspace',
      newState: { status: 'CONNECTED', scope: 'admin.directory.user.readonly' },
      metadata: { ipAddress: '192.168.1.50', userAgent: 'NexusAgent/1.0' }
    });

    assert.ok(event.id, 'Event must have a generated ID');
    assert.equal(event.tenantId, testTenant);
    assert.equal(event.eventCategory, AUDIT_EVENT_CATEGORIES.INTEGRATION);
    assert.ok(event.checksum, 'Event must have an HMAC SHA-256 checksum');
    assert.equal(typeof event.checksum, 'string');
    assert.equal(event.checksum.length, 64, 'SHA-256 checksum must be 64 hex characters');
  });

  await itAsync('Verifies audit log cryptographic integrity successfully', async () => {
    const integrity = await auditService.verifyIntegrity(testTenant);
    assert.equal(integrity.totalChecked >= 1, true, 'Should check at least 1 recorded event');
    assert.equal(integrity.valid, true, 'Untampered log should verify as valid');
    assert.equal(integrity.tamperedCount, 0, 'No events should be tampered');
  });

  await itAsync('Detects unauthorized data modification (tamper-evidence)', async () => {
    const event = await auditService.recordEvent({
      tenantId: testTenant,
      eventCategory: AUDIT_EVENT_CATEGORIES.GOVERNANCE,
      action: AUDIT_ACTIONS.POLICY_UPDATED,
      actor: adminActor,
      targetType: 'policy',
      targetId: 'retention-policy',
      newState: { retentionDays: 365 }
    });

    // Tamper with state in database memory store directly
    const stored = db.memoryTables.audit_events.get(`${testTenant}:${event.id}`);
    if (stored) {
      stored.new_state = { retentionDays: 9999, TAMPERED: true };
      stored.newState = { retentionDays: 9999, TAMPERED: true };
    }

    const integrityCheck = await auditService.verifyIntegrity(testTenant);
    assert.equal(integrityCheck.valid, false, 'Tampered log should fail verification');
    assert.ok(integrityCheck.tamperedCount > 0, 'Should detect at least 1 tampered event');
  });

  // -------------------------------------------------------------------------
  // 2. PII Masking and Privacy Redaction
  // -------------------------------------------------------------------------
  console.log('\n2. PII Masking & Privacy Protection:');

  await itAsync('Redacts sensitive PII fields (SSN, passwords, secrets, tokens)', async () => {
    const rawSensitiveData = {
      employeeId: 'EMP-9901',
      fullName: 'Ashley Adams',
      ssn: '123-45-6789',
      nationalId: 'ABC987654321',
      credentials: {
        password: 'SuperSecretPassword!2026',
        apiToken: 'ya29.a0AfH6SMDh...secretToken',
        clientSecret: 'GOCSPX-TopSecretValue'
      },
      department: 'Engineering'
    };

    const event = await auditService.recordEvent({
      tenantId: testTenant,
      eventCategory: AUDIT_EVENT_CATEGORIES.DATA_FOUNDATION,
      action: AUDIT_ACTIONS.CANONICAL_ENTITY_CREATED,
      actor: adminActor,
      targetType: 'canonical_employee',
      targetId: 'EMP-9901',
      newState: rawSensitiveData
    });

    const storedState = typeof event.newState === 'string' ? JSON.parse(event.newState) : event.newState;
    assert.ok(storedState.ssn.includes('***'), 'SSN must be masked with asterisks');
    assert.ok(storedState.nationalId.includes('***'), 'nationalId must be masked with asterisks');
    assert.ok(storedState.credentials.password.includes('***'), 'Password must be masked');
    assert.ok(storedState.credentials.apiToken.includes('***'), 'API Token must be masked');
    assert.ok(storedState.credentials.clientSecret.includes('***'), 'Client secret must be masked');
    assert.equal(storedState.department, 'Engineering', 'Non-PII fields must remain unredacted');
  });

  // -------------------------------------------------------------------------
  // 3. Role-Based Access Control (RBAC)
  // -------------------------------------------------------------------------
  console.log('\n3. Role-Based Access Control (RBAC):');

  it('Validates role permissions for SUPER_ADMIN, ADMIN, AUDITOR, and VIEWER', () => {
    // SUPER_ADMIN & ADMIN have full governance permissions
    assert.equal(rbacService.hasPermission(USER_ROLES.ADMIN, PERMISSIONS.MANAGE_GOVERNANCE), true);
    assert.equal(rbacService.hasPermission(USER_ROLES.ADMIN, PERMISSIONS.START_REMEDIATION), true);
    assert.equal(rbacService.hasPermission(USER_ROLES.ADMIN, PERMISSIONS.RUN_VERIFICATION), true);

    // AUDITOR can read logs and export, but cannot initiate remediation or change policies
    assert.equal(rbacService.hasPermission(USER_ROLES.AUDITOR, PERMISSIONS.VIEW_AUDIT), true);
    assert.equal(rbacService.hasPermission(USER_ROLES.AUDITOR, PERMISSIONS.EXPORT_AUDIT), true);
    assert.equal(rbacService.hasPermission(USER_ROLES.AUDITOR, PERMISSIONS.START_REMEDIATION), false);
    assert.equal(rbacService.hasPermission(USER_ROLES.AUDITOR, PERMISSIONS.MANAGE_GOVERNANCE), false);

    // VIEWER can view, but cannot export audit logs or manage governance
    assert.equal(rbacService.hasPermission(USER_ROLES.VIEWER, PERMISSIONS.VIEW_AUDIT), true);
    assert.equal(rbacService.hasPermission(USER_ROLES.VIEWER, PERMISSIONS.EXPORT_AUDIT), false);
    assert.equal(rbacService.hasPermission(USER_ROLES.VIEWER, PERMISSIONS.MANAGE_GOVERNANCE), false);
  });

  it('Enforces RBAC and prevents unauthorized operations with explicit error', () => {
    assert.throws(
      () => rbacService.enforcePermission(viewerActor.role, PERMISSIONS.MANAGE_GOVERNANCE),
      /Unauthorized/
    );
  });

  // -------------------------------------------------------------------------
  // 4. Tenant Governance & Retention Pruning
  // -------------------------------------------------------------------------
  console.log('\n4. Tenant Governance & Compliance Policies:');

  await itAsync('Initializes default enterprise governance settings (SOC2 Type II compliant)', async () => {
    const settings = await governanceService.getSettings(testTenant);
    assert.ok(settings, 'Settings must be initialized');
    assert.equal(settings.retentionDays >= 365, true, 'Default retention must be at least 1 year');
    assert.equal(settings.piiMaskingEnabled, true, 'PII masking must be active by default');
    assert.equal(settings.complianceFramework, COMPLIANCE_FRAMEWORKS.SOC2_TYPE_II);
  });

  await itAsync('Updates compliance policy and records governance audit event', async () => {
    const updated = await governanceService.updateSettings(testTenant, {
      complianceFramework: COMPLIANCE_FRAMEWORKS.ISO_27001,
      requireRemediationApproval: true
    }, adminActor);

    assert.equal(updated.complianceFramework, COMPLIANCE_FRAMEWORKS.ISO_27001);
    assert.equal(updated.requireRemediationApproval, true);

    // Verify governance audit event was logged
    const logs = await auditService.getEvents(testTenant, { category: AUDIT_EVENT_CATEGORIES.GOVERNANCE });
    const policyLog = logs.events.find(e => e.action === AUDIT_ACTIONS.POLICY_UPDATED);
    assert.ok(policyLog, 'Policy change must be captured in audit trail');
    assert.equal(policyLog.actor, adminActor.name);
  });

  await itAsync('Executes data retention pruning correctly based on retention window', async () => {
    const pruneResult = await governanceService.executeRetentionPolicy(testTenant, adminActor);
    assert.ok(pruneResult.success, 'Retention pruning must succeed');
    assert.equal(typeof pruneResult.prunedCount, 'number');
    assert.equal(typeof pruneResult.cutoffDate, 'string');
  });

  // -------------------------------------------------------------------------
  // 5. System Health Diagnostics & Source Connectivity
  // -------------------------------------------------------------------------
  console.log('\n5. System Health Diagnostics & Source Connectivity:');

  await itAsync('Performs real-time system health evaluation', async () => {
    const health = await systemHealthService.getHealth(testTenant);
    assert.ok(health, 'Health report must be returned');
    assert.ok(['HEALTHY', 'DEGRADED', 'UNHEALTHY'].includes(health.status));
    assert.ok(health.components, 'Must include components health map');
    assert.ok(health.components.database, 'Must check database component');
    assert.ok(health.components.engines, 'Must check engines');
    assert.ok(health.components.backgroundJobs, 'Must report background jobs status');
    assert.equal(typeof health.latencyMs, 'number', 'Must measure latency');
  });

  // -------------------------------------------------------------------------
  // 6. Cross-Phase Audit Integration
  // -------------------------------------------------------------------------
  console.log('\n6. Cross-Phase Audit Automation:');

  await itAsync('Automatically records EXCEPTION_RESOLVED when exception status updates', async () => {
    const excId = `NX-TEST-${Date.now()}`;
    // Seed initial conflict in memory store
    db.memoryTables.detected_conflicts.set(`${testTenant}:${excId}`, {
      conflict_id: excId,
      conflictId: excId,
      tenant_id: testTenant,
      tenantId: testTenant,
      status: 'OPEN',
      rule_category: 'IDENTITY_ACCESS',
      severity: 'HIGH'
    });

    await conflictLifecycleService.updateStatus(testTenant, excId, {
      status: 'RESOLVED',
      resolutionReason: 'Verified with source system Google Identity',
      actor: adminActor
    });

    const logs = await auditService.getEvents(testTenant, {
      category: AUDIT_EVENT_CATEGORIES.EXCEPTION,
      targetId: excId
    });
    assert.ok(logs.events.length > 0, 'Exception resolution must trigger audit event');
    assert.equal(logs.events[0].title, 'Exception resolved');
  });

  await itAsync('Exports signed audit trail in CSV format', async () => {
    const exportResult = await auditService.exportAuditTrail(testTenant, 'csv', auditorActor);
    assert.ok(exportResult.data || exportResult.content, 'Export must return data or content');
    const content = exportResult.data || exportResult.content;
    assert.ok(content.includes('Event ID,Timestamp'), 'CSV must contain headers');
    assert.ok(content.includes(testTenant), 'CSV must contain tenant events');
    assert.ok(exportResult.signature, 'Export must have a cryptographic digital signature');
  });

  // -------------------------------------------------------------------------
  // Summary
  // -------------------------------------------------------------------------
  console.log('\n===============================================================');
  console.log(` Test Execution Summary: ${passed} Passed, ${failed} Failed`);
  console.log('===============================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runTestSuite().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
