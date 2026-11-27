/**
 * Graph Relationship Conflict Rules (REL-001 through REL-003)
 * Detects graph-level inconsistencies, conflicting multi-system edges, and broken references.
 */
import { CONFLICT_CATEGORIES, CONFLICT_SEVERITY } from '../engine/conflictClassificationService.js';
import { conflictEvidenceService } from '../engine/conflictEvidenceService.js';

export const relationshipRules = [
  /**
   * REL-001: Conflicting Multi-System Device Assignment
   * Discovered when multiple conflicting assignment edges exist between a device and different employees.
   */
  {
    ruleId: 'REL-001',
    ruleName: 'Conflicting Multi-System Device Assignment',
    description: 'Graph relationships from different source systems assign the same device to multiple distinct employees simultaneously.',
    entityType: 'DEVICE',
    category: CONFLICT_CATEGORIES.RELATIONSHIP_INCONSISTENCY,
    severity: CONFLICT_SEVERITY.HIGH,
    sourceSystems: ['MIRADORE', 'JIRA_ASSETS'],
    attributesEvaluated: ['ASSIGNED_DEVICE'],
    minConfidence: 0.80,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, device, relationships = [], allEmployees = [] }) {
      const devId = device.canonicalId || device.canonical_id;
      const assignRels = relationships.filter(r => 
        (r.target_canonical_id === devId || r.targetCanonicalId === devId) &&
        (r.relationship_type === 'ASSIGNED_DEVICE' || r.relationshipType === 'ASSIGNED_DEVICE') &&
        !r.valid_to && !r.validTo
      );

      const uniqueAssigneeIds = Array.from(new Set(assignRels.map(r => r.source_canonical_id || r.sourceCanonicalId)));

      if (uniqueAssigneeIds.length > 1) {
        const names = uniqueAssigneeIds.map(id => {
          const emp = allEmployees.find(e => (e.canonicalId || e.canonical_id) === id);
          return emp?.identity?.fullName || emp?.full_name || id;
        }).join(' vs ');

        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'deviceAssignmentGraph',
          authoritativeSource: 'GRAPH',
          expectedValue: 'SINGLE_OWNER',
          observedValues: assignRels.map(r => ({
            source: r.source_system || r.sourceSystem || 'SYSTEM',
            value: r.source_canonical_id || r.sourceCanonicalId,
            externalId: r.id
          })),
          comparisonResult: 'MISMATCH',
          differenceDetails: `Conflicting concurrent active graph assignments for device (${devId}): ${names}.`
        });

        return {
          hasConflict: true,
          title: `Conflicting Multi-System Assignments for Device ${device.deviceIdentity?.hostname || devId}`,
          description: `Graph edges show multiple concurrent active employee assignments across different management systems.`,
          relatedEntities: uniqueAssigneeIds.map(id => ({ entityType: 'EMPLOYEE', canonicalId: id })),
          affectedSources: Array.from(new Set(assignRels.map(r => r.source_system || r.sourceSystem || 'SYSTEM'))),
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * REL-002: Inconsistent Asset Ownership vs Device Assignment
   * Asset ownership points to Employee A while underlying linked device is assigned to Employee B.
   */
  {
    ruleId: 'REL-002',
    ruleName: 'Inconsistent Asset Ownership vs Device Assignment',
    description: 'Hardware asset ownership in Jira Assets points to one employee, while the linked MDM device is assigned to another.',
    entityType: 'ASSET',
    category: CONFLICT_CATEGORIES.RELATIONSHIP_INCONSISTENCY,
    severity: CONFLICT_SEVERITY.MEDIUM,
    sourceSystems: ['JIRA_ASSETS', 'MIRADORE'],
    attributesEvaluated: ['OWNS_ASSET', 'ASSIGNED_DEVICE'],
    minConfidence: 0.75,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, asset, linkedDevice, allEmployees = [] }) {
      if (!linkedDevice) return { hasConflict: false };

      const astOwner = asset.assignedEmployeeId || asset.assigned_employee_id;
      const devAssignee = linkedDevice.assignedEmployeeId || linkedDevice.assigned_employee_id;

      if (astOwner && devAssignee && astOwner !== devAssignee) {
        const empA = allEmployees.find(e => (e.canonicalId || e.canonical_id) === astOwner || (e.identity?.employeeId || e.employee_id) === astOwner);
        const empB = allEmployees.find(e => (e.canonicalId || e.canonical_id) === devAssignee || (e.identity?.employeeId || e.employee_id) === devAssignee);

        const nameA = empA?.identity?.fullName || empA?.full_name || astOwner;
        const nameB = empB?.identity?.fullName || empB?.full_name || devAssignee;

        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'ownershipConsistency',
          authoritativeSource: 'JIRA_ASSETS',
          expectedValue: nameA,
          observedValues: [
            { source: 'JIRA_ASSETS', value: nameA, externalId: asset.externalAssetId || asset.external_asset_id },
            { source: 'MIRADORE', value: nameB, externalId: linkedDevice.deviceIdentity?.serialNumber || linkedDevice.serial_number }
          ],
          comparisonResult: 'MISMATCH',
          differenceDetails: `Asset (${asset.externalAssetId}) owned by "${nameA}" in Jira Assets, but physical machine (SN: ${linkedDevice.deviceIdentity?.serialNumber || linkedDevice.serial_number}) is assigned to "${nameB}" in Miradore.`
        });

        return {
          hasConflict: true,
          title: `Custody Inconsistency: Asset ${asset.externalAssetId || asset.assetName}`,
          description: `Asset CMDB record is held under ${nameA}, but live MDM telemetry shows device in possession of ${nameB}.`,
          relatedEntities: [
            { entityType: 'DEVICE', canonicalId: linkedDevice.canonicalId || linkedDevice.canonical_id },
            { entityType: 'EMPLOYEE', canonicalId: astOwner },
            { entityType: 'EMPLOYEE', canonicalId: devAssignee }
          ],
          affectedSources: ['JIRA_ASSETS', 'MIRADORE'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  },

  /**
   * REL-003: Broken Relationship Reference
   * Graph edge references a non-existent canonical target entity.
   */
  {
    ruleId: 'REL-003',
    ruleName: 'Broken Relationship Reference',
    description: 'An entity relationship edge points to a target canonical ID that no longer exists.',
    entityType: 'RELATIONSHIP',
    category: CONFLICT_CATEGORIES.RELATIONSHIP_INCONSISTENCY,
    severity: CONFLICT_SEVERITY.LOW,
    sourceSystems: ['GRAPH'],
    attributesEvaluated: ['targetCanonicalId'],
    minConfidence: 0.90,
    ruleVersion: 1,
    isEnabled: true,

    async evaluate({ tenantId, relationship, allCanonicalIds = new Set() }) {
      const targetId = relationship.target_canonical_id || relationship.targetCanonicalId;
      if (!targetId) return { hasConflict: false };

      if (!allCanonicalIds.has(targetId)) {
        const evidence = conflictEvidenceService.buildEvidence({
          tenantId,
          attribute: 'targetEntityExistence',
          authoritativeSource: 'GRAPH',
          expectedValue: 'EXISTS',
          observedValues: [
            { source: relationship.source_system || relationship.sourceSystem || 'NEXUS_AI', value: targetId, externalId: relationship.id }
          ],
          comparisonResult: 'MISSING',
          differenceDetails: `Relationship edge "${relationship.relationship_type || relationship.relationshipType}" references non-existent target ID "${targetId}".`
        });

        return {
          hasConflict: true,
          title: `Broken Graph Edge: Invalid target ${targetId}`,
          description: `Relationship references a target canonical entity that does not exist in the tenant dataset.`,
          relatedEntities: [],
          affectedSources: ['GRAPH'],
          evidence: [evidence]
        };
      }

      return { hasConflict: false };
    }
  }
];

