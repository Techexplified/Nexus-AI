import { riskScoringEngine } from './risk/riskScoringEngine.js';
import { prioritizationEngine } from './risk/prioritizationEngine.js';
import { aiAnalysisService } from './ai/aiAnalysisService.js';
import { analysisJobQueue } from './jobs/analysisJobQueue.js';
import { riskRepository } from './repositories/riskRepository.js';
import { analysisRepository } from './repositories/analysisRepository.js';
import { promptBuilder } from './ai/promptBuilder.js';
import { responseValidator } from './ai/responseValidator.js';
import { MockAIProvider } from './ai/providers/mockProvider.js';
import { GroqProvider } from './ai/providers/groqProvider.js';

export class IntelligenceFacade {
  constructor() {
    this.riskScoringEngine = riskScoringEngine;
    this.prioritizationEngine = prioritizationEngine;
    this.aiAnalysisService = aiAnalysisService;
    this.analysisJobQueue = analysisJobQueue;
    this.riskRepository = riskRepository;
    this.analysisRepository = analysisRepository;
    this.promptBuilder = promptBuilder;
    this.responseValidator = responseValidator;
  }

  /**
   * Process and score a newly detected or updated conflict
   * Calculates deterministic risk, attaches priority, and enqueues async AI analysis
   */
  async processDetectedConflict(tenantId = 'default-tenant', conflict, evidenceList = [], options = {}) {
    const tenantConfig = await this.riskRepository.getTenantRiskConfig(tenantId);

    // 1. Calculate deterministic risk score (0-100)
    const riskScore = this.riskScoringEngine.calculateRiskScore(conflict, evidenceList, tenantConfig);
    await this.riskRepository.saveRiskScore(tenantId, riskScore);

    // 2. Calculate priority recommendation (P0-P3)
    const priorityData = this.prioritizationEngine.calculatePriority(conflict, riskScore);

    // 3. Enqueue asynchronous AI analysis job
    let aiJob = null;
    if (options.asyncAI !== false) {
      const enqueueRes = await this.analysisJobQueue.enqueueException(tenantId, conflict, evidenceList);
      aiJob = enqueueRes.job || null;
    }

    return {
      conflictId: conflict.conflictId || conflict.conflict_id || conflict.id,
      riskScore,
      priority: priorityData,
      aiJob
    };
  }

  /**
   * Enrich a list of conflicts with persisted risk scores, priority recommendations, and AI analysis status
   */
  async enrichConflictsList(tenantId = 'default-tenant', conflicts = []) {
    const tenantConfig = await this.riskRepository.getTenantRiskConfig(tenantId);

    const enriched = await Promise.all(conflicts.map(async (c) => {
      const exceptionId = c.conflictId || c.conflict_id || c.id;

      // 1. Get or compute risk score
      let riskRecord = await this.riskRepository.getRiskScore(tenantId, exceptionId);
      if (!riskRecord) {
        riskRecord = this.riskScoringEngine.calculateRiskScore(c, c.evidence || [], tenantConfig);
        await this.riskRepository.saveRiskScore(tenantId, riskRecord);
      }

      // 2. Compute priority
      const priority = this.prioritizationEngine.calculatePriority(c, riskRecord);

      // 3. Get AI analysis if available
      const aiAnalysis = await this.analysisRepository.getAnalysis(tenantId, exceptionId);

      return {
        ...c,
        riskScore: riskRecord.score,
        riskLevel: riskRecord.riskLevel,
        riskConfidence: riskRecord.confidence,
        isProvisionalRisk: riskRecord.isProvisional,
        factorScores: riskRecord.factorScores,
        priority: priority.priority,
        priorityRank: priority.rank,
        priorityRationale: priority.rationale,
        hasAIAnalysis: !!aiAnalysis && aiAnalysis.analysisStatus === 'COMPLETED',
        aiAnalysisStatus: aiAnalysis ? aiAnalysis.analysisStatus : 'NONE',
        aiSummary: aiAnalysis?.summary || null,
        aiRecommendedActions: aiAnalysis?.recommendedActions || null
      };
    }));

    // Deterministically sort enriched list by Priority then Risk Score
    return this.prioritizationEngine.sortExceptions(enriched);
  }

  /**
   * Get complete exception detail including risk score factor breakdown and structured AI analysis
   */
  async getEnrichedExceptionDetail(tenantId = 'default-tenant', conflict, evidenceList = []) {
    const exceptionId = conflict.conflictId || conflict.conflict_id || conflict.id;
    const tenantConfig = await this.riskRepository.getTenantRiskConfig(tenantId);

    // 1. Get or calculate risk score
    let riskRecord = await this.riskRepository.getRiskScore(tenantId, exceptionId);
    if (!riskRecord) {
      riskRecord = this.riskScoringEngine.calculateRiskScore(conflict, evidenceList, tenantConfig);
      await this.riskRepository.saveRiskScore(tenantId, riskRecord);
    }

    // 2. Priority
    const priority = this.prioritizationEngine.calculatePriority(conflict, riskRecord);

    // 3. AI Analysis
    const aiAnalysis = await this.analysisRepository.getAnalysis(tenantId, exceptionId);
    const job = await this.analysisRepository.getJobByException(tenantId, exceptionId);

    return {
      conflict,
      evidence: evidenceList,
      riskScore: riskRecord,
      priority,
      aiAnalysis,
      analysisJob: job
    };
  }

  /**
   * Trigger manual re-analysis of an exception
   */
  async triggerReanalysis(tenantId = 'default-tenant', conflict, evidenceList = []) {
    return this.aiAnalysisService.analyzeException(tenantId, conflict, evidenceList, { forceReanalyze: true });
  }

  /**
   * Get Risk & AI Intelligence Metrics for Dashboard and Analytics
   */
  async getIntelligenceMetrics(tenantId = 'default-tenant', conflicts = []) {
    const enriched = await this.enrichConflictsList(tenantId, conflicts);

    const active = enriched.filter(e => e.status !== 'RESOLVED' && e.status !== 'FALSE_POSITIVE');
    const criticalRisk = active.filter(e => e.riskLevel === 'CRITICAL');
    const highRisk = active.filter(e => e.riskLevel === 'HIGH');
    const awaitingInvestigation = active.filter(e => e.status === 'OPEN' || e.status === 'ACKNOWLEDGED');

    const byPriority = {
      P0: active.filter(e => e.priority === 'P0').length,
      P1: active.filter(e => e.priority === 'P1').length,
      P2: active.filter(e => e.priority === 'P2').length,
      P3: active.filter(e => e.priority === 'P3').length
    };

    const byRiskLevel = {
      CRITICAL: criticalRisk.length,
      HIGH: highRisk.length,
      MEDIUM: active.filter(e => e.riskLevel === 'MEDIUM').length,
      LOW: active.filter(e => e.riskLevel === 'LOW').length
    };

    const analyzedCount = active.filter(e => e.hasAIAnalysis).length;
    const aiCoverageRate = active.length > 0 ? Number(((analyzedCount / active.length) * 100).toFixed(1)) : 100;

    return {
      totalActive: active.length,
      criticalRiskCount: criticalRisk.length,
      highRiskCount: highRisk.length,
      awaitingInvestigationCount: awaitingInvestigation.length,
      byPriority,
      byRiskLevel,
      aiCoverageRate,
      analyzedCount
    };
  }
}

export const intelligenceService = new IntelligenceFacade();
export {
  riskScoringEngine,
  prioritizationEngine,
  aiAnalysisService,
  analysisJobQueue,
  riskRepository,
  analysisRepository,
  promptBuilder,
  responseValidator,
  MockAIProvider,
  GroqProvider
};

