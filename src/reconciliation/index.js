/**
 * Nexus AI Reconciliation and Conflict Detection Engine
 * Public Module Exports
 */
export { reconciliationOrchestrator } from './engine/reconciliationOrchestrator.js';
export { entityRetrievalService } from './engine/entityRetrievalService.js';
export { attributeComparisonEngine, COMPARISON_STATUS, SemanticNormalizers } from './engine/attributeComparisonEngine.js';
export { ruleEvaluationEngine } from './engine/ruleEvaluationEngine.js';
export { conflictClassificationService, CONFLICT_CATEGORIES, CONFLICT_SEVERITY, CONFLICT_STATUS } from './engine/conflictClassificationService.js';
export { conflictEvidenceService } from './engine/conflictEvidenceService.js';
export { conflictDeduplicationService } from './engine/conflictDeduplicationService.js';

export { authorityService, DEFAULT_AUTHORITY_MATRIX } from './services/authorityService.js';
export { freshnessService, FRESHNESS_STATUSES, EVALUATION_PRECONDITION_STATUS } from './services/freshnessService.js';
export { conflictLifecycleService } from './services/conflictLifecycleService.js';
export { reconciliationRunService, RUN_TYPES, RUN_STATUS } from './services/reconciliationRunService.js';

export { ruleRegistry, ALL_RECONCILIATION_RULES } from './rules/index.js';
export { employeeRules } from './rules/employeeRules.js';
export { deviceRules } from './rules/deviceRules.js';
export { identityRules } from './rules/identityRules.js';
export { assetRules } from './rules/assetRules.js';
export { serviceManagementRules } from './rules/serviceManagementRules.js';
export { relationshipRules } from './rules/relationshipRules.js';

