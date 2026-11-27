import { db } from '../../services/db.js';
import { analysisRepository } from '../repositories/analysisRepository.js';
import { aiAnalysisService } from '../ai/aiAnalysisService.js';
import { riskScoringEngine } from '../risk/riskScoringEngine.js';
import { riskRepository } from '../repositories/riskRepository.js';

export class AnalysisJobQueue {
  constructor(options = {}) {
    this.batchSize = options.batchSize || 5;
    this.isProcessing = false;
  }

  /**
   * Enqueue exception for risk scoring and AI analysis
   */
  async enqueueException(tenantId = 'default-tenant', conflict, evidenceList = []) {
    const exceptionId = conflict.conflictId || conflict.conflict_id || conflict.id;

    // Check if recent analysis already exists
    const existing = await analysisRepository.getAnalysis(tenantId, exceptionId);
    if (existing && existing.analysisStatus === 'COMPLETED') {
      return { status: 'ALREADY_COMPLETED', analysis: existing };
    }

    // Check if pending/processing job already exists
    const existingJob = await analysisRepository.getJobByException(tenantId, exceptionId);
    if (existingJob && (existingJob.status === 'PENDING' || existingJob.status === 'PROCESSING')) {
      return { status: 'ALREADY_ENQUEUED', job: existingJob };
    }

    const job = await analysisRepository.createJob(tenantId, {
      exceptionId,
      status: 'PENDING',
      attempts: 0
    });

    return { status: 'ENQUEUED', job };
  }

  /**
   * Process pending analysis jobs for a tenant
   */
  async processPendingJobs(tenantId = 'default-tenant', limit = this.batchSize) {
    if (this.isProcessing) return { processed: 0, status: 'BUSY' };
    this.isProcessing = true;

    try {
      const pendingJobs = [];
      for (const job of db.memoryTables.exception_analysis_jobs.values()) {
        if ((job.tenant_id === tenantId || job.tenantId === tenantId) && job.status === 'PENDING') {
          pendingJobs.push(job);
          if (pendingJobs.length >= limit) break;
        }
      }

      let processedCount = 0;
      for (const job of pendingJobs) {
        const exceptionId = job.exception_id || job.exceptionId;

        // Fetch conflict details
        let conflict = null;
        for (const c of db.memoryTables.detected_conflicts.values()) {
          if ((c.tenant_id === tenantId || c.tenantId === tenantId) && (c.conflict_id === exceptionId || c.conflictId === exceptionId)) {
            conflict = c;
            break;
          }
        }

        if (!conflict) {
          await analysisRepository.updateJob(tenantId, job.id, {
            status: 'FAILED',
            lastError: 'Target conflict record not found in storage'
          });
          continue;
        }

        // Fetch evidence
        const evidence = [];
        for (const ev of db.memoryTables.conflict_evidence.values()) {
          if ((ev.tenant_id === tenantId || ev.tenantId === tenantId) && (ev.conflict_id === exceptionId || ev.conflictId === exceptionId)) {
            evidence.push(ev);
          }
        }

        // 1. Calculate & persist deterministic risk score first
        const tenantConfig = await riskRepository.getTenantRiskConfig(tenantId);
        const riskScore = riskScoringEngine.calculateRiskScore(conflict, evidence, tenantConfig);
        await riskRepository.saveRiskScore(tenantId, riskScore);

        // 2. Perform AI Analysis
        const result = await aiAnalysisService.analyzeException(tenantId, conflict, evidence, { jobId: job.id });
        if (result.success) {
          processedCount++;
        }
      }

      return { processed: processedCount, totalPending: pendingJobs.length };
    } finally {
      this.isProcessing = false;
    }
  }
}

export const analysisJobQueue = new AnalysisJobQueue();

