import { GroqProvider } from './providers/groqProvider.js';
import { MockAIProvider } from './providers/mockProvider.js';
import { promptBuilder } from './promptBuilder.js';
import { responseValidator } from './responseValidator.js';
import { analysisRepository } from '../repositories/analysisRepository.js';
import { riskRepository } from '../repositories/riskRepository.js';

export class AIAnalysisService {
  constructor(options = {}) {
    this.groqProvider = new GroqProvider(options.groqConfig);
    this.mockProvider = new MockAIProvider(options.mockConfig);
    this.useMock = options.useMock || false;
  }

  /**
   * Get active provider (Groq if configured and not explicitly forced mock, otherwise Mock)
   */
  getProvider() {
    if (this.useMock) {
      return this.mockProvider;
    }
    if (this.groqProvider.isConfigured()) {
      return this.groqProvider;
    }
    return this.mockProvider;
  }

  /**
   * Set explicit provider for testing
   */
  setProvider(provider) {
    if (provider === 'MOCK' || provider instanceof MockAIProvider) {
      this.useMock = true;
      if (provider instanceof MockAIProvider) this.mockProvider = provider;
    } else {
      this.useMock = false;
      this.groqProvider = provider;
    }
  }

  /**
   * Analyze an exception and persist structured result
   * @param {string} tenantId - Tenant identifier
   * @param {Object} conflict - The conflict record
   * @param {Array} evidenceList - The evidence items
   * @param {Object} options - { forceReanalyze, jobId }
   */
  async analyzeException(tenantId = 'default-tenant', conflict, evidenceList = [], options = {}) {
    if (!conflict) throw new Error('conflict is required for AI analysis');
    const exceptionId = conflict.conflictId || conflict.conflict_id || conflict.id;

    // 1. Check if recent valid analysis already exists (idempotency check)
    if (!options.forceReanalyze) {
      const existing = await analysisRepository.getAnalysis(tenantId, exceptionId);
      if (existing && existing.analysisStatus === 'COMPLETED' && existing.summary) {
        return {
          success: true,
          cached: true,
          analysis: existing
        };
      }
    }

    // 2. Retrieve Risk Score data if available to include in prompt
    const riskData = await riskRepository.getRiskScore(tenantId, exceptionId);

    // 3. Track or update background job
    let jobId = options.jobId;
    if (!jobId) {
      const job = await analysisRepository.createJob(tenantId, {
        exceptionId,
        status: 'PROCESSING',
        startedAt: new Date().toISOString()
      });
      jobId = job.id;
    } else {
      await analysisRepository.updateJob(tenantId, jobId, {
        status: 'PROCESSING',
        startedAt: new Date().toISOString()
      });
    }

    try {
      // 4. Build sanitized prompt
      const promptData = promptBuilder.buildAnalysisPrompt(conflict, evidenceList, riskData);

      // 5. Invoke provider
      const provider = this.getProvider();
      const rawResult = await provider.generateAnalysis(promptData, options);

      // 6. Validate structured output
      const validated = responseValidator.validate(rawResult.rawText, promptData.metadata.evidenceIds);

      // 7. Persist analysis
      const analysisRecord = await analysisRepository.saveAnalysis(tenantId, {
        exceptionId,
        analysisStatus: 'COMPLETED',
        summary: validated.summary,
        rootCauseHypotheses: validated.rootCauseHypotheses,
        businessImpact: validated.businessImpact,
        recommendedActions: validated.recommendedActions,
        limitations: validated.limitations,
        evidenceReferences: promptData.metadata.evidenceIds,
        modelProvider: rawResult.provider || provider.name,
        modelName: rawResult.model || 'openai/gpt-oss-120b',
        promptVersion: promptData.metadata.promptVersion,
        analysisVersion: validated.analysisVersion
      });

      // 8. Complete background job
      await analysisRepository.updateJob(tenantId, jobId, {
        status: 'COMPLETED',
        completedAt: new Date().toISOString()
      });

      return {
        success: true,
        cached: false,
        analysis: analysisRecord
      };
    } catch (err) {
      console.error(`AI Analysis failed for exception ${exceptionId}:`, err.message);

      // Record job failure
      await analysisRepository.updateJob(tenantId, jobId, {
        status: 'FAILED',
        lastError: err.message,
        completedAt: new Date().toISOString()
      });

      return {
        success: false,
        error: err.message
      };
    }
  }

  /**
   * Get existing analysis for an exception
   */
  async getAnalysis(tenantId = 'default-tenant', exceptionId) {
    return analysisRepository.getAnalysis(tenantId, exceptionId);
  }

  /**
   * AI-Powered Reconciliation Intelligence
   * Synthesizes cross-system systemic patterns, risk posture, and top priority actions
   * for a reconciliation run grounded strictly in the real database findings, and pre-analyzes
   * the top highest-risk unanalyzed conflicts within a tight Forge-safe time budget.
   */
  async analyzeReconciliationRun(tenantId = 'default-tenant', runContext = {}, options = {}) {
    const {
      totalEntities = 0,
      activeConflicts = [],
      bySeverity = {},
      byCategory = {},
      bySource = {}
    } = runContext;
    const timeoutMs = options.timeoutMs || 5500;
    const nowIso = new Date().toISOString();

    // Sort highest-risk active conflicts first
    const sortedConflicts = [...activeConflicts].sort((a, b) => (b.riskScore || 0) - (a.riskScore || 0));
    const topSample = sortedConflicts.slice(0, 8).map(c => ({
      id: c.conflictId || c.id,
      ruleId: c.ruleId || c.rule_id,
      severity: c.severity,
      riskScore: c.riskScore || 0,
      title: c.title,
      sources: c.affectedSources || c.affected_sources || []
    }));

    const critCount = bySeverity.CRITICAL || 0;
    const highCount = bySeverity.HIGH || 0;
    const medCount = bySeverity.MEDIUM || 0;
    const riskPosture = critCount > 0 ? 'CRITICAL' : (highCount > 0 ? 'HIGH' : (activeConflicts.length > 0 ? 'MODERATE' : 'HEALTHY'));

    // Build deterministic evidence-grounded baseline (guaranteed available even if LLM times out)
    const ruleCounts = {};
    for (const c of activeConflicts) {
      const rId = c.ruleId || c.rule_id || 'RECON';
      ruleCounts[rId] = (ruleCounts[rId] || 0) + 1;
    }
    const topRules = Object.entries(ruleCounts).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const fallbackSummary = {
      executiveSummary: activeConflicts.length === 0
        ? `Reconciled ${totalEntities} canonical database records across connected systems with zero active discrepancies detected.`
        : `Evaluated ${totalEntities} database records and detected ${activeConflicts.length} active cross-system discrepancies (${critCount} Critical, ${highCount} High, ${medCount} Medium). Primary concentration is driven by ${topRules.map(([r, n]) => `${r} (${n})`).join(', ') || 'identity and asset drift'}.`,
      riskPosture,
      systemicPatterns: topRules.length > 0
        ? topRules.map(([r, n]) => `Rule ${r} accounts for ${n} of ${activeConflicts.length} active discrepancies (${Math.round((n / Math.max(1, activeConflicts.length)) * 100)}%).`)
        : ['All connected enterprise systems are aligned with source-of-truth policies.'],
      topPriorityActions: sortedConflicts.slice(0, 3).map(c => `${c.ruleId || 'RECON'}: ${c.title}`),
      modelName: this.groqProvider.isConfigured() ? this.groqProvider.model : 'nexus-deterministic-v1',
      provider: 'GROUNDED_ENGINE',
      analyzedConflictsCount: 0,
      generatedAt: nowIso
    };

    if (activeConflicts.length === 0 || !this.groqProvider.isConfigured() || this.useMock || timeoutMs < 2000) {
      return fallbackSummary;
    }

    // Build concise prompt for Groq LLM (single fast call to stay safely inside Forge's 25s limit)
    const promptData = {
      systemPrompt:
        'You are Nexus AI, an enterprise IT reconciliation and identity governance architect. ' +
        'Analyze ONLY the provided reconciliation metrics and conflict sample from the tenant database. ' +
        'Do NOT invent entities or counts. Return strict JSON with keys: ' +
        '"executiveSummary" (2 crisp sentences), ' +
        '"riskPosture" ("CRITICAL"|"HIGH"|"MODERATE"|"HEALTHY"), ' +
        '"systemicPatterns" (array of 2-3 short pattern strings), ' +
        '"topPriorityActions" (array of 2-3 actionable remediation steps).',
      userPrompt: JSON.stringify({
        totalEntitiesEvaluated: totalEntities,
        totalActiveConflicts: activeConflicts.length,
        bySeverity,
        byCategory,
        bySource,
        topRuleCounts: topRules,
        topConflictsSample: topSample
      })
    };

    try {
      const llmRes = await this.groqProvider.generateAnalysis(promptData, { timeoutMs, temperature: 0.1 });
      if (llmRes?.rawText) {
        const parsed = JSON.parse(llmRes.rawText);
        return {
          executiveSummary: typeof parsed.executiveSummary === 'string' && parsed.executiveSummary.trim()
            ? parsed.executiveSummary.trim()
            : fallbackSummary.executiveSummary,
          riskPosture: ['CRITICAL', 'HIGH', 'MODERATE', 'HEALTHY'].includes(parsed.riskPosture)
            ? parsed.riskPosture
            : riskPosture,
          systemicPatterns: Array.isArray(parsed.systemicPatterns) && parsed.systemicPatterns.length > 0
            ? parsed.systemicPatterns.slice(0, 3)
            : fallbackSummary.systemicPatterns,
          topPriorityActions: Array.isArray(parsed.topPriorityActions) && parsed.topPriorityActions.length > 0
            ? parsed.topPriorityActions.slice(0, 3)
            : fallbackSummary.topPriorityActions,
          modelName: llmRes.model || this.groqProvider.model,
          provider: 'GROQ',
          analyzedConflictsCount: activeConflicts.length,
          generatedAt: nowIso
        };
      }
    } catch (aiErr) {
      console.warn('[AI Reconciliation] Groq call notice, using grounded summary:', aiErr.message);
    }

    return fallbackSummary;
  }
}

export const aiAnalysisService = new AIAnalysisService();

