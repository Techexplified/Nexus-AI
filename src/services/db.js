import forgeApi, { fetch as forgeFetch } from '@forge/api';
import { neon, neonConfig } from '@neondatabase/serverless';
import { BAMBOO_CONFIG, sanitizeLog } from './config.js';

// Determine fetch function (Forge fetch in cloud, global fetch in tests)
const fetchFn = (typeof forgeFetch === 'function' ? forgeFetch : null) ||
  (typeof forgeApi?.fetch === 'function' ? forgeApi.fetch : null) ||
  globalThis.fetch;

// Wrap fetch with a non-aborting race timeout so Neon queries return fast without crashing Forge tunnel sockets
async function fetchWithNeonTimeout(url, options = {}) {
  let timer;
  const fetchPromise = fetchFn(url, options);
  // Prevent unhandled rejection if timeout wins first
  fetchPromise.catch(() => { });
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Database request timeout (5000ms)')), 5000);
  });
  try {
    return await Promise.race([fetchPromise, timeoutPromise]);
  } finally {
    clearTimeout(timer);
  }
}

if (typeof fetchFn === 'function') {
  neonConfig.fetchFunction = fetchWithNeonTimeout;
}

// Neon / PostgreSQL Connection Configuration (must come from environment; never hardcode credentials)
const rawDatabaseUrl = process.env.DATABASE_URL || '';

const neonClient = rawDatabaseUrl ? neon(rawDatabaseUrl, { fullResults: true }) : null;

function parseDatabaseUrl(urlStr) {
  try {
    if (!urlStr) throw new Error('DATABASE_URL not configured');
    const parsed = new URL(urlStr);
    return {
      host: parsed.hostname,
      port: parsed.port || '5432',
      user: decodeURIComponent(parsed.username || ''),
      password: decodeURIComponent(parsed.password || ''),
      database: parsed.pathname.replace(/^\//, '') || 'neondb'
    };
  } catch (e) {
    return {
      host: '',
      port: '5432',
      user: '',
      password: '',
      database: 'neondb'
    };
  }
}

const dbConfig = parseDatabaseUrl(rawDatabaseUrl);

// In-memory fallback store to ensure high-availability and offline safety
const memoryTables = {
  sync_jobs: new Map(),
  source_bamboo_employees: new Map(),
  source_entra_users: new Map(),
  source_google_users: new Map(),
  source_google_groups: new Map(),
  source_google_org_units: new Map(),
  google_identity_connections: new Map(),
  source_intune_devices: new Map(),
  source_miradore_devices: new Map(),
  source_kandji_devices: new Map(),
  source_jamf_devices: new Map(),
  source_records: new Map(),
  normalized_employees: new Map(),
  normalized_identity_accounts: new Map(),
  normalized_devices: new Map(),
  normalized_departments: new Map(),
  normalized_source_references: new Map(),
  matched_employees: new Map(),
  matched_devices: new Map(),
  matched_device_assignments: new Map(),
  manual_match_reviews: new Map(),
  reconciliation_runs: new Map(),
  organization_settings: new Map(),
  // Canonical Data Foundation Tables
  raw_source_records: new Map(),
  canonical_employees: new Map(),
  canonical_digital_identities: new Map(),
  canonical_devices: new Map(),
  canonical_assets: new Map(),
  canonical_service_records: new Map(),
  canonical_groups: new Map(),
  canonical_organizational_units: new Map(),
  entity_relationships: new Map(),
  source_attribute_values: new Map(),
  data_validation_results: new Map(),
  ingestion_runs: new Map(),
  // Reconciliation & Conflict Detection Tables
  reconciliation_rules: new Map(),
  source_authority_rules: new Map(),
  rule_evaluation_results: new Map(),
  detected_conflicts: new Map(),
  conflict_evidence: new Map(),
  conflict_history: new Map(),
  conflict_fingerprints: new Map(),
  // Phase 3 AI Intelligence & Risk Scoring Tables
  exception_risk_scores: new Map(),
  exception_ai_analyses: new Map(),
  exception_analysis_jobs: new Map(),
  tenant_risk_configurations: new Map(),
  // Phase 4 Remediation Management & JSM Integration Tables
  remediation_plans: new Map(),
  remediation_tasks: new Map(),
  remediation_task_history: new Map(),
  jsm_issue_links: new Map(),
  remediation_approvals: new Map(),
  remediation_verification_results: new Map(),
  remediation_audit_history: new Map(),
  // Phase 5 Automated Verification Engine Tables
  verification_plans: new Map(),
  verification_conditions: new Map(),
  verification_runs: new Map(),
  verification_condition_results: new Map(),
  verification_evidence: new Map(),
  // Phase 6 Enterprise Governance, Audit & Monitoring Tables
  audit_events: new Map(),
  tenant_governance_settings: new Map(),
  system_health_snapshots: new Map()
};

let schemaInitialized = false;
let schemaInitPromise = null;
let neonCircuitBreakerUntil = 0;
let lastNeonWarningTime = 0;

/**
 * Execute raw SQL query against Neon Postgres using HTTPS SQL API
 * This operates 100% cleanly in Forge Lambda runtime without raw TCP socket barriers.
 * Includes intelligent circuit-breaker and single 429 retry to prevent HTTP 429 rate limit errors and suppress log spam.
 */
export async function query(sqlText, params = [], isRetry = false) {
  const now = Date.now();

  // If Neon is not configured or recently failed (egress 403, timeout, or rate-limit 429), use resilient local store
  if (!neonClient || now < neonCircuitBreakerUntil) {
    return executeInMemoryFallback(sqlText, params);
  }

  try {
    const result = await neonClient.query(sqlText, params);
    return {
      rows: result.rows || [],
      rowCount: result.rowCount || (result.rows ? result.rows.length : 0),
      fields: result.fields || []
    };
  } catch (err) {
    const msg = err.message || '';

    // Brief single backoff retry for isolated HTTP 429 bursts before tripping circuit breaker
    if (msg.includes('429') && !isRetry) {
      await new Promise((r) => setTimeout(r, 300 + Math.floor(Math.random() * 200)));
      return query(sqlText, params, true);
    }

    const isTransientOrBlocked =
      msg.includes('403') ||
      msg.includes('429') ||
      msg.includes('fetch failed') ||
      msg.includes('abort') ||
      msg.includes('AbortError') ||
      msg.includes('timeout') ||
      msg.includes('proxy authorization expired') ||
      msg.includes('ECONNREFUSED') ||
      msg.includes('ENOTFOUND');

    if (isTransientOrBlocked) {
      // Cooldown for 60 seconds to avoid tripping rate limits or cascading timeouts
      neonCircuitBreakerUntil = Date.now() + 60000;
    }

    // Rate-limit log warnings to at most once every 60 seconds to prevent 100+ lines of console spam
    if (Date.now() - lastNeonWarningTime > 60000) {
      lastNeonWarningTime = Date.now();
      console.warn(`[Neon DB Notice] Database dispatch paused (${msg}). Using resilient local store.`);
    }
  }

  // Graceful fallback to memory store if database is temporarily unreachable
  return executeInMemoryFallback(sqlText, params);
}

/**
 * Execute a multi-row parameterized INSERT/UPSERT in sequential chunks.
 * Reduces 100+ HTTP requests down to 2-3 sequential requests, preventing Neon HTTP 429 rate limits.
 */
export async function bulkQuery(tableHeadSql, rowTuples, buildRowPlaceholders, conflictTailSql = '', chunkSize = 50) {
  if (!Array.isArray(rowTuples) || rowTuples.length === 0) {
    return { rowCount: 0 };
  }
  if (Date.now() < neonCircuitBreakerUntil) {
    return { rowCount: rowTuples.length, skipped: true };
  }

  let totalRowCount = 0;
  for (let i = 0; i < rowTuples.length; i += chunkSize) {
    if (Date.now() < neonCircuitBreakerUntil) break;
    const chunk = rowTuples.slice(i, i + chunkSize);
    const flatParams = [];
    const valueClauses = [];
    let paramIdx = 1;

    for (let r = 0; r < chunk.length; r++) {
      const tuple = chunk[r];
      valueClauses.push(buildRowPlaceholders(paramIdx, tuple, r));
      for (const p of tuple) {
        flatParams.push(p);
      }
      paramIdx += tuple.length;
    }

    const sql = `${tableHeadSql}\n${valueClauses.join(',\n')}\n${conflictTailSql}`;
    try {
      const res = await query(sql, flatParams);
      totalRowCount += res?.rowCount || chunk.length;
    } catch (e) {
      // query() already handles circuit-breaking and fallback
    }
  }

  return { rowCount: totalRowCount };
}

/**
 * In-memory fallback query simulator for test suites and offline resilience
 */
function executeInMemoryFallback(sqlText, params = []) {
  const sql = sqlText.trim();
  const lower = sql.toLowerCase();

  if (lower.startsWith('create table') || lower.startsWith('create index')) {
    return { rows: [], rowCount: 0 };
  }

  // Determine target table
  let targetTable = null;
  for (const t of Object.keys(memoryTables)) {
    if (lower.includes(t)) {
      targetTable = t;
      break;
    }
  }

  if (!targetTable) {
    return { rows: [], rowCount: 0 };
  }

  const tableMap = memoryTables[targetTable];

  if (lower.startsWith('select count(*)')) {
    const orgId = params[0];
    let count = 0;
    for (const record of tableMap.values()) {
      if (!orgId || record.organization_id === orgId || record.tenant_id === orgId) {
        count++;
      }
    }
    return { rows: [{ count: count.toString() }], rowCount: 1 };
  }

  if (lower.startsWith('select')) {
    const orgId = params[0];
    const results = [];
    const seenIds = new Set();
    const isTenantFiltered = lower.includes('tenant_id =') || lower.includes('organization_id =');
    for (const record of tableMap.values()) {
      let matchTenant;
      if (isTenantFiltered) {
        // Enforce strict multi-tenant filtering when query explicitly filters by tenant/org
        matchTenant = Boolean(orgId && (record.organization_id === orgId || record.tenant_id === orgId || record.tenantId === orgId));
      } else {
        matchTenant = !orgId || record.organization_id === orgId || record.tenant_id === orgId || record.tenantId === orgId || record.id === orgId || record.canonical_id === orgId;
      }
      if (!matchTenant) continue;

      if (lower.includes('fingerprint') && params.length >= 2) {
        const fp = params[1];
        if (record.fingerprint !== fp) continue;
      }
      if (lower.includes('rule_id') && params.length >= 2) {
        const rParam = params[1];
        if (record.rule_id !== rParam && record.ruleId !== rParam) continue;
      }
      if (lower.includes('conflict_id') && params.length >= 2) {
        const cParam = params[1];
        if (record.conflict_id !== cParam && record.conflictId !== cParam) continue;
      }
      if (lower.includes('exception_id') && params.length >= 2) {
        const excParam = params[1];
        if (record.exception_id !== excParam && record.exceptionId !== excParam) continue;
      }
      if (lower.includes('remediation_plan_id') && params.length >= 2) {
        const planParam = params[1];
        if (record.remediation_plan_id !== planParam && record.remediationPlanId !== planParam) continue;
      }
      if ((lower.includes('where id =') || lower.includes('and id =')) && params.length >= 2) {
        const idParam = params[1];
        if (record.id !== idParam) continue;
      }
      if (lower.includes('status =') && params.length >= 2) {
        const sParam = params[1];
        if (record.status !== sParam && record.analysis_status !== sParam) continue;
      }
      if (lower.includes('status not in') && (lower.includes('resolved') || lower.includes('false_positive'))) {
        if (record.status === 'RESOLVED' || record.status === 'FALSE_POSITIVE') continue;
      }

      const uniqueKey = record.id || `${record.tenant_id}:${record.exception_id}`;
      if (seenIds.has(uniqueKey)) continue;
      seenIds.add(uniqueKey);

      results.push(record);
    }
    return { rows: results, rowCount: results.length };
  }

  if (lower.startsWith('insert into')) {
    // Generate simulated key
    const id = params[0] || `rec-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    let record = { id, organization_id: params[1] || params[0], tenant_id: params[1] || params[0] };

    if (targetTable === 'exception_risk_scores') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        exception_id: params[2],
        exceptionId: params[2],
        score: params[3],
        risk_level: params[4],
        riskLevel: params[4],
        factor_scores: typeof params[5] === 'string' ? JSON.parse(params[5] || '{}') : params[5],
        factorScores: typeof params[5] === 'string' ? JSON.parse(params[5] || '{}') : params[5],
        scoring_version: params[6] || '1.0',
        scoringVersion: params[6] || '1.0',
        explanation: typeof params[7] === 'string' ? JSON.parse(params[7] || '{}') : params[7],
        confidence: params[8] || 1.0,
        is_provisional: params[9] || false,
        isProvisional: params[9] || false,
        calculated_at: params[10] || new Date().toISOString(),
        calculatedAt: params[10] || new Date().toISOString()
      };
      tableMap.set(`${params[1]}:${params[2]}`, record);
    } else if (targetTable === 'exception_ai_analyses') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        exception_id: params[2],
        exceptionId: params[2],
        analysis_status: params[3] || 'COMPLETED',
        analysisStatus: params[3] || 'COMPLETED',
        summary: params[4],
        root_cause_hypotheses: typeof params[5] === 'string' ? JSON.parse(params[5] || '[]') : params[5],
        rootCauseHypotheses: typeof params[5] === 'string' ? JSON.parse(params[5] || '[]') : params[5],
        business_impact: typeof params[6] === 'string' ? JSON.parse(params[6] || '{}') : params[6],
        businessImpact: typeof params[6] === 'string' ? JSON.parse(params[6] || '{}') : params[6],
        recommended_actions: typeof params[7] === 'string' ? JSON.parse(params[7] || '[]') : params[7],
        recommendedActions: typeof params[7] === 'string' ? JSON.parse(params[7] || '[]') : params[7],
        limitations: typeof params[8] === 'string' ? JSON.parse(params[8] || '[]') : params[8],
        evidence_references: typeof params[9] === 'string' ? JSON.parse(params[9] || '[]') : params[9],
        evidenceReferences: typeof params[9] === 'string' ? JSON.parse(params[9] || '[]') : params[9],
        model_provider: params[10] || 'GROQ',
        modelProvider: params[10] || 'GROQ',
        model_name: params[11] || 'openai/gpt-oss-120b',
        modelName: params[11] || 'openai/gpt-oss-120b',
        prompt_version: params[12] || '1.0',
        promptVersion: params[12] || '1.0',
        analysis_version: params[13] || '1.0',
        analysisVersion: params[13] || '1.0',
        created_at: params[14] || new Date().toISOString(),
        createdAt: params[14] || new Date().toISOString(),
        updated_at: params[15] || new Date().toISOString(),
        updatedAt: params[15] || new Date().toISOString()
      };
      tableMap.set(`${params[1]}:${params[2]}`, record);
    } else if (targetTable === 'exception_analysis_jobs') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        exception_id: params[2],
        exceptionId: params[2],
        job_type: params[3] || 'ANALYSIS',
        jobType: params[3] || 'ANALYSIS',
        status: params[4] || 'PENDING',
        attempts: params[5] || 0,
        max_attempts: params[6] || 3,
        last_error: params[7] || null,
        lastError: params[7] || null,
        scheduled_at: params[8] || new Date().toISOString(),
        scheduledAt: params[8] || new Date().toISOString(),
        started_at: params[9] || null,
        startedAt: params[9] || null,
        completed_at: params[10] || null,
        completedAt: params[10] || null
      };
      tableMap.set(`${params[1]}:${params[0]}`, record);
    } else if (targetTable === 'tenant_risk_configurations') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        factor_weights: typeof params[2] === 'string' ? JSON.parse(params[2] || '{}') : params[2],
        factorWeights: typeof params[2] === 'string' ? JSON.parse(params[2] || '{}') : params[2],
        thresholds: typeof params[3] === 'string' ? JSON.parse(params[3] || '{}') : params[3],
        updated_at: new Date().toISOString(),
        updated_by: params[4] || 'SYSTEM'
      };
      tableMap.set(params[1], record);
    } else if (targetTable === 'detected_conflicts') {
      record = {
        conflict_id: params[0],
        conflictId: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        fingerprint: params[2],
        rule_id: params[3],
        ruleId: params[3],
        rule_version: params[4],
        ruleVersion: params[4],
        conflict_category: params[5],
        conflictCategory: params[5],
        entity_type: params[6],
        entityType: params[6],
        canonical_entity_id: params[7],
        canonicalEntityId: params[7],
        related_entities: params[8],
        relatedEntities: typeof params[8] === 'string' ? JSON.parse(params[8] || '[]') : params[8],
        title: params[9],
        description: params[10],
        severity: params[11],
        status: params[12],
        affected_sources: params[13],
        affectedSources: typeof params[13] === 'string' ? JSON.parse(params[13] || '[]') : params[13],
        evidence: params[14],
        detected_at: params[15],
        detectedAt: params[15],
        last_observed_at: params[16],
        lastObservedAt: params[16],
        observation_count: params[17] || 1,
        observationCount: params[17] || 1,
        assigned_owner: params[18],
        assignedOwner: params[18],
        reconciliation_run_id: params[19],
        reconciliationRunId: params[19],
        created_at: params[20],
        createdAt: params[20],
        updated_at: params[21],
        updatedAt: params[21]
      };
      tableMap.set(`${params[1]}:${params[0]}`, record);
    } else if (targetTable === 'organization_settings') {
      record = {
        organization_id: params[0],
        authoritative_sources: params[1],
        reconciliation_rules: params[2],
        updated_at: new Date().toISOString()
      };
      tableMap.set(params[0], record);
    } else if (targetTable === 'reconciliation_runs') {
      record = {
        id: params[0],
        organization_id: params[1],
        trigger_type: params[2],
        status: params[3],
        systems_compared: params[4],
        summary: params[5],
        results: params[6],
        started_at: params[7],
        completed_at: params[8]
      };
      tableMap.set(params[0], record);
    } else if (targetTable === 'remediation_plans') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        exception_id: params[2],
        exceptionId: params[2],
        title: params[3],
        description: params[4],
        objective: params[5],
        status: params[6] || 'DRAFT',
        priority: params[7] || 'MEDIUM',
        risk_score: params[8] || 0,
        riskScore: params[8] || 0,
        assigned_to: params[9] || null,
        assignedTo: params[9] || null,
        due_date: params[10] || null,
        dueDate: params[10] || null,
        execution_mode: params[11] || 'MANUAL',
        executionMode: params[11] || 'MANUAL',
        created_by: params[12] || 'SYSTEM',
        createdBy: params[12] || 'SYSTEM',
        created_at: params[13] || new Date().toISOString(),
        createdAt: params[13] || new Date().toISOString(),
        updated_at: params[14] || new Date().toISOString(),
        updatedAt: params[14] || new Date().toISOString(),
        verified_at: params[15] || null,
        verifiedAt: params[15] || null
      };
      tableMap.set(`${params[1]}:${params[0]}`, record);
      tableMap.set(`${params[1]}:${params[2]}`, record); // Also key by tenant:exceptionId for fast lookup
    } else if (targetTable === 'remediation_tasks') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        remediation_plan_id: params[2],
        remediationPlanId: params[2],
        title: params[3],
        description: params[4],
        status: params[5] || 'TODO',
        priority: params[6] || 'MEDIUM',
        assigned_to: params[7] || null,
        assignedTo: params[7] || null,
        due_date: params[8] || null,
        dueDate: params[8] || null,
        execution_mode: params[9] || 'MANUAL',
        executionMode: params[9] || 'MANUAL',
        completion_notes: params[10] || null,
        completionNotes: params[10] || null,
        verification_requirement: params[11] || null,
        verificationRequirement: params[11] || null,
        created_at: params[12] || new Date().toISOString(),
        createdAt: params[12] || new Date().toISOString(),
        updated_at: params[13] || new Date().toISOString(),
        updatedAt: params[13] || new Date().toISOString()
      };
      tableMap.set(`${params[1]}:${params[0]}`, record);
    } else if (targetTable === 'jsm_issue_links') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        exception_id: params[2],
        exceptionId: params[2],
        remediation_plan_id: params[3] || null,
        remediationPlanId: params[3] || null,
        jsm_connection_id: params[4] || null,
        jsmConnectionId: params[4] || null,
        external_issue_id: params[5],
        externalIssueId: params[5],
        external_issue_key: params[6],
        externalIssueKey: params[6],
        external_issue_url: params[7] || null,
        externalIssueUrl: params[7] || null,
        issue_status: params[8] || 'Open',
        issueStatus: params[8] || 'Open',
        created_at: params[9] || new Date().toISOString(),
        createdAt: params[9] || new Date().toISOString(),
        updated_at: params[10] || new Date().toISOString(),
        updatedAt: params[10] || new Date().toISOString()
      };
      tableMap.set(`${params[1]}:${params[2]}`, record); // Key by tenant:exceptionId for duplicate prevention
      tableMap.set(`${params[1]}:${params[0]}`, record);
    } else if (targetTable === 'remediation_task_history') {
      record = {
        id: params[0],
        task_id: params[1],
        taskId: params[1],
        previous_status: params[2] || null,
        previousStatus: params[2] || null,
        new_status: params[3],
        newStatus: params[3],
        actor_id: params[4] || 'SYSTEM',
        actorId: params[4] || 'SYSTEM',
        note: params[5] || null,
        created_at: params[6] || new Date().toISOString(),
        createdAt: params[6] || new Date().toISOString()
      };
      tableMap.set(params[0], record);
    } else if (targetTable === 'remediation_approvals') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        remediation_plan_id: params[2],
        remediationPlanId: params[2],
        approver_id: params[3],
        approverId: params[3],
        status: params[4],
        decision_reason: params[5] || null,
        decisionReason: params[5] || null,
        decided_at: params[6] || new Date().toISOString(),
        decidedAt: params[6] || new Date().toISOString(),
        created_at: params[7] || new Date().toISOString(),
        createdAt: params[7] || new Date().toISOString()
      };
      tableMap.set(`${params[1]}:${params[0]}`, record);
    } else if (targetTable === 'remediation_verification_results') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        remediation_plan_id: params[2],
        remediationPlanId: params[2],
        exception_id: params[3],
        exceptionId: params[3],
        status: params[4],
        checks: typeof params[5] === 'string' ? JSON.parse(params[5] || '[]') : params[5],
        evidence: typeof params[6] === 'string' ? JSON.parse(params[6] || '[]') : params[6],
        failure_reasons: typeof params[7] === 'string' ? JSON.parse(params[7] || '[]') : params[7],
        failureReasons: typeof params[7] === 'string' ? JSON.parse(params[7] || '[]') : params[7],
        verified_at: params[8] || new Date().toISOString(),
        verifiedAt: params[8] || new Date().toISOString(),
        created_at: params[9] || new Date().toISOString(),
        createdAt: params[9] || new Date().toISOString()
      };
      tableMap.set(`${params[1]}:${params[0]}`, record);
    } else if (targetTable === 'remediation_audit_history') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        remediation_plan_id: params[2] || null,
        remediationPlanId: params[2] || null,
        exception_id: params[3] || null,
        exceptionId: params[3] || null,
        actor_id: params[4] || 'SYSTEM',
        actorId: params[4] || 'SYSTEM',
        action: params[5],
        previous_state: typeof params[6] === 'string' ? JSON.parse(params[6] || '{}') : params[6],
        previousState: typeof params[6] === 'string' ? JSON.parse(params[6] || '{}') : params[6],
        new_state: typeof params[7] === 'string' ? JSON.parse(params[7] || '{}') : params[7],
        newState: typeof params[7] === 'string' ? JSON.parse(params[7] || '{}') : params[7],
        metadata: typeof params[8] === 'string' ? JSON.parse(params[8] || '{}') : params[8],
        created_at: params[9] || new Date().toISOString(),
        createdAt: params[9] || new Date().toISOString()
      };
      tableMap.set(`${params[1]}:${params[0]}`, record);
    } else if (targetTable === 'verification_plans') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        remediation_plan_id: params[2] || null,
        remediationPlanId: params[2] || null,
        exception_id: params[3],
        exceptionId: params[3],
        status: params[4] || 'NOT_STARTED',
        verification_version: params[5] || '1.0',
        verificationVersion: params[5] || '1.0',
        created_at: params[6] || new Date().toISOString(),
        createdAt: params[6] || new Date().toISOString(),
        updated_at: params[7] || new Date().toISOString(),
        updatedAt: params[7] || new Date().toISOString()
      };
      tableMap.set(`${params[1]}:${params[0]}`, record);
      tableMap.set(`${params[1]}:${params[3]}`, record); // Fast lookup by exceptionId
      if (params[2]) tableMap.set(`${params[1]}:remed:${params[2]}`, record);
    } else if (targetTable === 'verification_conditions') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        verification_plan_id: params[2],
        verificationPlanId: params[2],
        condition_type: params[3],
        conditionType: params[3],
        description: params[4],
        source_integration_id: params[5],
        sourceIntegrationId: params[5],
        canonical_entity_id: params[6] || null,
        canonicalEntityId: params[6] || null,
        attribute: params[7] || null,
        expected_value: params[8] || null,
        expectedValue: params[8] || null,
        mandatory: params[9] !== false,
        freshness_threshold: params[10] || 900000,
        freshnessThreshold: params[10] || 900000,
        evaluation_config: typeof params[11] === 'string' ? JSON.parse(params[11] || '{}') : (params[11] || {}),
        evaluationConfig: typeof params[11] === 'string' ? JSON.parse(params[11] || '{}') : (params[11] || {}),
        created_at: params[12] || new Date().toISOString(),
        createdAt: params[12] || new Date().toISOString(),
        updated_at: params[13] || new Date().toISOString(),
        updatedAt: params[13] || new Date().toISOString()
      };
      tableMap.set(`${params[1]}:${params[0]}`, record);
    } else if (targetTable === 'verification_runs') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        verification_plan_id: params[2],
        verificationPlanId: params[2],
        remediation_plan_id: params[3] || null,
        remediationPlanId: params[3] || null,
        exception_id: params[4],
        exceptionId: params[4],
        status: params[5] || 'PENDING',
        triggered_by: params[6] || 'SYSTEM',
        triggeredBy: params[6] || 'SYSTEM',
        started_at: params[7] || new Date().toISOString(),
        startedAt: params[7] || new Date().toISOString(),
        completed_at: params[8] || null,
        completedAt: params[8] || null,
        failure_reason: params[9] || null,
        failureReason: params[9] || null,
        summary: typeof params[10] === 'string' ? JSON.parse(params[10] || '{}') : (params[10] || {})
      };
      tableMap.set(`${params[1]}:${params[0]}`, record);
    } else if (targetTable === 'verification_condition_results') {
      record = {
        id: params[0],
        verification_run_id: params[1],
        verificationRunId: params[1],
        condition_id: params[2],
        conditionId: params[2],
        status: params[3] || 'PENDING',
        expected_value: params[4] || null,
        expectedValue: params[4] || null,
        actual_value: params[5] || null,
        actualValue: params[5] || null,
        evidence: typeof params[6] === 'string' ? JSON.parse(params[6] || '{}') : (params[6] || {}),
        source_updated_at: params[7] || null,
        sourceUpdatedAt: params[7] || null,
        retrieved_at: params[8] || new Date().toISOString(),
        retrievedAt: params[8] || new Date().toISOString(),
        explanation: params[9] || null
      };
      tableMap.set(params[0], record);
    } else if (targetTable === 'verification_evidence') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        verification_run_id: params[2],
        verificationRunId: params[2],
        source_integration_id: params[3],
        sourceIntegrationId: params[3],
        external_record_id: params[4] || null,
        externalRecordId: params[4] || null,
        canonical_entity_id: params[5] || null,
        canonicalEntityId: params[5] || null,
        evidence: typeof params[6] === 'string' ? JSON.parse(params[6] || '{}') : (params[6] || {}),
        source_updated_at: params[7] || null,
        sourceUpdatedAt: params[7] || null,
        retrieved_at: params[8] || new Date().toISOString(),
        retrievedAt: params[8] || new Date().toISOString()
      };
      tableMap.set(`${params[1]}:${params[0]}`, record);
    } else if (targetTable === 'audit_events') {
      record = {
        id: params[0],
        tenant_id: params[1],
        tenantId: params[1],
        event_category: params[2],
        eventCategory: params[2],
        action: params[3],
        actor_id: params[4] || 'SYSTEM',
        actorId: params[4] || 'SYSTEM',
        actor_name: params[5] || 'Nexus AI',
        actorName: params[5] || 'Nexus AI',
        actor_role: params[6] || 'ADMIN',
        actorRole: params[6] || 'ADMIN',
        target_type: params[7] || null,
        targetType: params[7] || null,
        target_id: params[8] || null,
        targetId: params[8] || null,
        previous_state: typeof params[9] === 'string' ? JSON.parse(params[9] || '{}') : (params[9] || {}),
        previousState: typeof params[9] === 'string' ? JSON.parse(params[9] || '{}') : (params[9] || {}),
        new_state: typeof params[10] === 'string' ? JSON.parse(params[10] || '{}') : (params[10] || {}),
        newState: typeof params[10] === 'string' ? JSON.parse(params[10] || '{}') : (params[10] || {}),
        metadata: typeof params[11] === 'string' ? JSON.parse(params[11] || '{}') : (params[11] || {}),
        checksum: params[12] || null,
        created_at: params[13] || new Date().toISOString(),
        createdAt: params[13] || new Date().toISOString()
      };
      tableMap.set(`${params[1]}:${params[0]}`, record);
    } else if (targetTable === 'tenant_governance_settings') {
      record = {
        tenant_id: params[0],
        tenantId: params[0],
        retention_days: params[1] || 2555,
        retentionDays: params[1] || 2555,
        pii_masking_enabled: params[2] !== false,
        piiMaskingEnabled: params[2] !== false,
        require_remediation_approval: params[3] === true,
        requireRemediationApproval: params[3] === true,
        auto_verify_on_task_completion: params[4] !== false,
        autoVerifyOnTaskCompletion: params[4] !== false,
        compliance_framework: params[5] || 'SOC2_TYPE_II',
        complianceFramework: params[5] || 'SOC2_TYPE_II',
        updated_at: params[6] || new Date().toISOString(),
        updatedAt: params[6] || new Date().toISOString()
      };
      tableMap.set(`gov:${params[0]}`, record);
    } else {
      tableMap.set(id, record);
    }
    return { rows: [record], rowCount: 1 };
  }

  if (lower.startsWith('update')) {
    let updatedCount = 0;
    const orgId = params[params.length - 1] || params[0];
    for (const record of tableMap.values()) {
      if (!orgId || record.tenant_id === orgId || record.tenantId === orgId || record.id === orgId || record.organization_id === orgId) {
        if (lower.includes('status =') && params.length >= 1) {
          record.status = params[0];
          record.updated_at = new Date().toISOString();
          record.updatedAt = record.updated_at;
          updatedCount++;
        }
      }
    }
    return { rows: [], rowCount: updatedCount };
  }

  return { rows: [], rowCount: 0 };
}

/**
 * Initializes Database Schema
 * Creates all provider-specific tables, indexes, and sync job structures.
 */
export async function initDbSchema() {
  if (schemaInitialized) return true;
  if (schemaInitPromise) return schemaInitPromise;

  schemaInitPromise = (async () => {
    try {
      // Fast 1-query check: if all core tables including Phase 3 & 4 exist in Neon Postgres, skip sequential DDL statements
      if (Date.now() >= neonCircuitBreakerUntil) {
        const check = await query(
          "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('sync_jobs', 'source_miradore_devices', 'reconciliation_runs', 'exception_ai_analyses', 'remediation_plans', 'jsm_issue_links')"
        );
        if (check?.rows && check.rows.length >= 6) {
          schemaInitialized = true;
          return true;
        }
      } else {
        schemaInitialized = true;
        return true;
      }

      const ddlStatements = [
        // 1. Sync Jobs Table
        `CREATE TABLE IF NOT EXISTS sync_jobs (
      id VARCHAR(100) PRIMARY KEY,
      organization_id VARCHAR(100) NOT NULL,
      integration_id VARCHAR(50) NOT NULL,
      provider VARCHAR(50) NOT NULL,
      status VARCHAR(30) NOT NULL,
      records_fetched INT DEFAULT 0,
      records_stored INT DEFAULT 0,
      error_message TEXT,
      metadata JSONB DEFAULT '{}',
      started_at TIMESTAMPTZ DEFAULT NOW(),
      completed_at TIMESTAMPTZ
    )`,
        `CREATE INDEX IF NOT EXISTS idx_sync_jobs_org_prov ON sync_jobs(organization_id, provider)`,
        `CREATE INDEX IF NOT EXISTS idx_sync_jobs_started ON sync_jobs(started_at DESC)`,

        // 2. BambooHR Employees
        `CREATE TABLE IF NOT EXISTS source_bamboo_employees (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      integration_id VARCHAR(50) NOT NULL DEFAULT 'bamboohr',
      provider VARCHAR(50) NOT NULL DEFAULT 'bamboohr',
      source_record_id VARCHAR(100) NOT NULL,
      source_record_type VARCHAR(50) NOT NULL DEFAULT 'employee',
      first_name VARCHAR(150),
      last_name VARCHAR(150),
      display_name VARCHAR(300),
      work_email VARCHAR(255),
      employee_number VARCHAR(100),
      department VARCHAR(200),
      job_title VARCHAR(200),
      employment_status VARCHAR(100),
      hire_date VARCHAR(50),
      termination_date VARCHAR(50),
      raw_data JSONB NOT NULL,
      fetched_at TIMESTAMPTZ DEFAULT NOW(),
      last_updated_at TIMESTAMPTZ DEFAULT NOW(),
      sync_job_id VARCHAR(100),
      PRIMARY KEY (organization_id, provider, source_record_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_bamboo_org_email ON source_bamboo_employees(organization_id, work_email)`,
        `CREATE INDEX IF NOT EXISTS idx_bamboo_org_status ON source_bamboo_employees(organization_id, employment_status)`,

        // 3. Google Cloud Identity Users
        `CREATE TABLE IF NOT EXISTS source_google_users (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      integration_id VARCHAR(50) NOT NULL DEFAULT 'google_identity',
      provider VARCHAR(50) NOT NULL DEFAULT 'google_cloud_identity',
      source_record_id VARCHAR(100) NOT NULL,
      source_record_type VARCHAR(50) NOT NULL DEFAULT 'user',
      primary_email VARCHAR(255),
      full_name VARCHAR(300),
      given_name VARCHAR(150),
      family_name VARCHAR(150),
      is_admin BOOLEAN DEFAULT false,
      is_suspended BOOLEAN DEFAULT false,
      is_archived BOOLEAN DEFAULT false,
      org_unit_path VARCHAR(500),
      department VARCHAR(200),
      job_title VARCHAR(200),
      employee_id VARCHAR(100),
      manager_email VARCHAR(255),
      last_login_time VARCHAR(100),
      raw_data JSONB NOT NULL,
      fetched_at TIMESTAMPTZ DEFAULT NOW(),
      last_updated_at TIMESTAMPTZ DEFAULT NOW(),
      sync_job_id VARCHAR(100),
      PRIMARY KEY (organization_id, provider, source_record_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_google_org_email ON source_google_users(organization_id, primary_email)`,
        `CREATE INDEX IF NOT EXISTS idx_google_org_empid ON source_google_users(organization_id, employee_id)`,

        // 3c. Google Cloud Identity Groups
        `CREATE TABLE IF NOT EXISTS source_google_groups (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      integration_id VARCHAR(50) NOT NULL DEFAULT 'google_identity',
      provider VARCHAR(50) NOT NULL DEFAULT 'google_cloud_identity',
      source_record_id VARCHAR(100) NOT NULL,
      name VARCHAR(300),
      email VARCHAR(255),
      description TEXT,
      member_count INT DEFAULT 0,
      members JSONB DEFAULT '[]'::jsonb,
      raw_data JSONB NOT NULL,
      fetched_at TIMESTAMPTZ DEFAULT NOW(),
      last_updated_at TIMESTAMPTZ DEFAULT NOW(),
      sync_job_id VARCHAR(100),
      PRIMARY KEY (organization_id, provider, source_record_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_google_group_email ON source_google_groups(organization_id, email)`,

        // 3d. Google Cloud Identity Organizational Units
        `CREATE TABLE IF NOT EXISTS source_google_org_units (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      integration_id VARCHAR(50) NOT NULL DEFAULT 'google_identity',
      provider VARCHAR(50) NOT NULL DEFAULT 'google_cloud_identity',
      source_record_id VARCHAR(100) NOT NULL,
      name VARCHAR(300),
      org_unit_path VARCHAR(500),
      parent_org_unit_id VARCHAR(100),
      raw_data JSONB NOT NULL,
      fetched_at TIMESTAMPTZ DEFAULT NOW(),
      last_updated_at TIMESTAMPTZ DEFAULT NOW(),
      sync_job_id VARCHAR(100),
      PRIMARY KEY (organization_id, provider, source_record_id)
    )`,

        // 3e. Google Cloud Identity Connections (Tenant Connection State)
        `CREATE TABLE IF NOT EXISTS google_identity_connections (
      id VARCHAR(100) PRIMARY KEY,
      tenant_id VARCHAR(100) NOT NULL,
      cloud_id VARCHAR(100) NOT NULL,
      provider VARCHAR(50) NOT NULL DEFAULT 'google_cloud_identity',
      provider_customer_id VARCHAR(100),
      provider_admin_email VARCHAR(255),
      access_token_encrypted TEXT,
      refresh_token_encrypted TEXT,
      token_expires_at BIGINT,
      granted_scopes TEXT,
      connection_status VARCHAR(50) NOT NULL DEFAULT 'Not Connected',
      last_sync_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,

        // 4. Miradore MDM Devices
        `CREATE TABLE IF NOT EXISTS source_miradore_devices (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      integration_id VARCHAR(50) NOT NULL DEFAULT 'miradore',
      provider VARCHAR(50) NOT NULL DEFAULT 'miradore',
      source_record_id VARCHAR(100) NOT NULL,
      source_record_type VARCHAR(50) NOT NULL DEFAULT 'device',
      device_name VARCHAR(300),
      serial_number VARCHAR(150),
      model VARCHAR(200),
      manufacturer VARCHAR(200),
      operating_system VARCHAR(100),
      os_version VARCHAR(100),
      assigned_user VARCHAR(255),
      assigned_user_email VARCHAR(255),
      status VARCHAR(100),
      online_status VARCHAR(100),
      imei VARCHAR(100),
      last_report_date VARCHAR(100),
      custom_attributes JSONB,
      raw_data JSONB NOT NULL,
      fetched_at TIMESTAMPTZ DEFAULT NOW(),
      last_updated_at TIMESTAMPTZ DEFAULT NOW(),
      sync_job_id VARCHAR(100),
      PRIMARY KEY (organization_id, provider, source_record_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_miradore_org_serial ON source_miradore_devices(organization_id, serial_number)`,
        `CREATE INDEX IF NOT EXISTS idx_miradore_org_user ON source_miradore_devices(organization_id, assigned_user_email)`,

        // 5. Unified Source Records Catalog
        `CREATE TABLE IF NOT EXISTS source_records (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      integration_id VARCHAR(50) NOT NULL,
      provider VARCHAR(50) NOT NULL,
      source_record_id VARCHAR(100) NOT NULL,
      source_record_type VARCHAR(50) NOT NULL,
      title VARCHAR(300),
      subtitle VARCHAR(300),
      status VARCHAR(100),
      raw_data JSONB NOT NULL,
      fetched_at TIMESTAMPTZ DEFAULT NOW(),
      last_updated_at TIMESTAMPTZ DEFAULT NOW(),
      sync_job_id VARCHAR(100),
      PRIMARY KEY (organization_id, provider, source_record_type, source_record_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_source_records_org_prov ON source_records(organization_id, provider)`,
        `CREATE INDEX IF NOT EXISTS idx_source_records_type ON source_records(organization_id, source_record_type)`,

        // 8. Normalized Employees
        `CREATE TABLE IF NOT EXISTS normalized_employees (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      source_integration VARCHAR(50) NOT NULL,
      source_record_id VARCHAR(100) NOT NULL,
      employee_number VARCHAR(100),
      first_name VARCHAR(150),
      last_name VARCHAR(150),
      full_name VARCHAR(300),
      work_email VARCHAR(255),
      personal_email VARCHAR(255),
      department_code VARCHAR(150),
      department_name VARCHAR(200),
      job_title VARCHAR(200),
      employment_status VARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
      employment_type VARCHAR(50) DEFAULT 'FULL_TIME',
      hire_date DATE,
      termination_date DATE,
      location VARCHAR(200),
      manager_email VARCHAR(255),
      source_metadata JSONB DEFAULT '{}',
      normalized_at TIMESTAMPTZ DEFAULT NOW(),
      last_synced_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (organization_id, source_integration, source_record_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_norm_emp_org_email ON normalized_employees(organization_id, work_email)`,
        `CREATE INDEX IF NOT EXISTS idx_norm_emp_status ON normalized_employees(organization_id, employment_status)`,
        `CREATE INDEX IF NOT EXISTS idx_norm_emp_num ON normalized_employees(organization_id, employee_number)`,

        // 9. Normalized Identity Accounts
        `CREATE TABLE IF NOT EXISTS normalized_identity_accounts (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      source_integration VARCHAR(50) NOT NULL,
      source_record_id VARCHAR(100) NOT NULL,
      account_id VARCHAR(150),
      user_principal_name VARCHAR(255) NOT NULL,
      email VARCHAR(255),
      display_name VARCHAR(300),
      first_name VARCHAR(150),
      last_name VARCHAR(150),
      employee_id VARCHAR(100),
      department VARCHAR(200),
      job_title VARCHAR(200),
      account_status VARCHAR(50) NOT NULL DEFAULT 'ENABLED',
      is_account_enabled BOOLEAN DEFAULT true,
      account_type VARCHAR(50) DEFAULT 'MEMBER',
      created_at_provider TIMESTAMPTZ,
      last_sign_in_at TIMESTAMPTZ,
      source_metadata JSONB DEFAULT '{}',
      normalized_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (organization_id, source_integration, source_record_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_norm_acc_upn ON normalized_identity_accounts(organization_id, user_principal_name)`,
        `CREATE INDEX IF NOT EXISTS idx_norm_acc_email ON normalized_identity_accounts(organization_id, email)`,
        `CREATE INDEX IF NOT EXISTS idx_norm_acc_empid ON normalized_identity_accounts(organization_id, employee_id)`,

        // 10. Normalized Managed Devices
        `CREATE TABLE IF NOT EXISTS normalized_devices (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      source_integration VARCHAR(50) NOT NULL,
      source_record_id VARCHAR(100) NOT NULL,
      device_name VARCHAR(300) NOT NULL,
      serial_number VARCHAR(150),
      clean_serial_number VARCHAR(150),
      model VARCHAR(200),
      manufacturer VARCHAR(100),
      platform VARCHAR(50) NOT NULL,
      os_name VARCHAR(100),
      os_version VARCHAR(100),
      assigned_user_email VARCHAR(255),
      assigned_user_name VARCHAR(255),
      compliance_state VARCHAR(50) NOT NULL DEFAULT 'UNKNOWN',
      management_state VARCHAR(50) NOT NULL DEFAULT 'MANAGED',
      last_check_in_at TIMESTAMPTZ,
      source_metadata JSONB DEFAULT '{}',
      normalized_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (organization_id, source_integration, source_record_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_norm_dev_serial ON normalized_devices(organization_id, clean_serial_number)`,
        `CREATE INDEX IF NOT EXISTS idx_norm_dev_user ON normalized_devices(organization_id, assigned_user_email)`,
        `CREATE INDEX IF NOT EXISTS idx_norm_dev_platform ON normalized_devices(organization_id, platform)`,

        // 11. Normalized Departments
        `CREATE TABLE IF NOT EXISTS normalized_departments (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      code VARCHAR(150) NOT NULL,
      name VARCHAR(200) NOT NULL,
      source_integration VARCHAR(50),
      active_employee_count INT DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (organization_id, code)
    )`,

        // 12. Normalized Source References (Traceability Linkage)
        `CREATE TABLE IF NOT EXISTS normalized_source_references (
      id VARCHAR(150) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      normalized_entity_type VARCHAR(50) NOT NULL,
      normalized_entity_id VARCHAR(100) NOT NULL,
      source_integration VARCHAR(50) NOT NULL,
      source_table VARCHAR(100) NOT NULL,
      source_record_id VARCHAR(100) NOT NULL,
      source_fetched_at TIMESTAMPTZ,
      sync_job_id VARCHAR(100),
      linked_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (organization_id, normalized_entity_type, normalized_entity_id, source_integration)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_norm_ref_src ON normalized_source_references(organization_id, source_integration, source_record_id)`,

        // 13. Matched Employees & Identity Accounts (BambooHR <-> Entra ID)
        `CREATE TABLE IF NOT EXISTS matched_employees (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      employee_id VARCHAR(100),
      identity_account_id VARCHAR(100),
      match_priority VARCHAR(50) NOT NULL,
      confidence_level VARCHAR(30) NOT NULL,
      confidence_score NUMERIC(5,2) DEFAULT 0,
      status VARCHAR(30) NOT NULL DEFAULT 'CONFIRMED',
      match_criteria JSONB DEFAULT '{}',
      conflict_detected BOOLEAN DEFAULT false,
      conflict_type VARCHAR(100),
      matched_at TIMESTAMPTZ DEFAULT NOW(),
      reviewed_by VARCHAR(100),
      reviewed_at TIMESTAMPTZ,
      PRIMARY KEY (organization_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_match_emp_org ON matched_employees(organization_id, employee_id)`,
        `CREATE INDEX IF NOT EXISTS idx_match_emp_acc ON matched_employees(organization_id, identity_account_id)`,
        `CREATE INDEX IF NOT EXISTS idx_match_emp_conf ON matched_employees(organization_id, confidence_level)`,

        // 14. Matched Managed Devices Across MDMs (Intune <-> Kandji <-> Jamf Pro)
        `CREATE TABLE IF NOT EXISTS matched_devices (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      primary_device_id VARCHAR(100) NOT NULL,
      correlated_device_id VARCHAR(100) NOT NULL,
      match_priority VARCHAR(50) NOT NULL,
      confidence_level VARCHAR(30) NOT NULL,
      confidence_score NUMERIC(5,2) DEFAULT 0,
      status VARCHAR(30) NOT NULL DEFAULT 'CONFIRMED',
      match_criteria JSONB DEFAULT '{}',
      conflict_detected BOOLEAN DEFAULT false,
      conflict_type VARCHAR(100),
      matched_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (organization_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_match_dev_prim ON matched_devices(organization_id, primary_device_id)`,
        `CREATE INDEX IF NOT EXISTS idx_match_dev_corr ON matched_devices(organization_id, correlated_device_id)`,

        // 15. Matched Device Assignments (Employee <-> Device)
        `CREATE TABLE IF NOT EXISTS matched_device_assignments (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      employee_id VARCHAR(100),
      device_id VARCHAR(100) NOT NULL,
      match_priority VARCHAR(50) NOT NULL,
      confidence_level VARCHAR(30) NOT NULL,
      confidence_score NUMERIC(5,2) DEFAULT 0,
      status VARCHAR(30) NOT NULL DEFAULT 'CONFIRMED',
      match_criteria JSONB DEFAULT '{}',
      conflict_detected BOOLEAN DEFAULT false,
      conflict_type VARCHAR(100),
      matched_at TIMESTAMPTZ DEFAULT NOW(),
      reviewed_by VARCHAR(100),
      reviewed_at TIMESTAMPTZ,
      PRIMARY KEY (organization_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_match_asgn_emp ON matched_device_assignments(organization_id, employee_id)`,
        `CREATE INDEX IF NOT EXISTS idx_match_asgn_dev ON matched_device_assignments(organization_id, device_id)`,

        // 16. Manual Match Reviews (Preserves admin approvals/rejections across re-syncs)
        `CREATE TABLE IF NOT EXISTS manual_match_reviews (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      target_type VARCHAR(50) NOT NULL,
      target_id VARCHAR(100) NOT NULL,
      decision VARCHAR(30) NOT NULL,
      notes TEXT,
      reviewed_by VARCHAR(100),
      reviewed_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (organization_id, target_type, target_id)
    )`,

        // 17. Organization Settings (Authoritative sources, custom override rules, preferences)
        `CREATE TABLE IF NOT EXISTS organization_settings (
      organization_id VARCHAR(100) PRIMARY KEY,
      authoritative_sources JSONB DEFAULT '{}',
      reconciliation_rules JSONB DEFAULT '{}',
      settings JSONB DEFAULT '{}',
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,

        // 18. Reconciliation Runs & History
        `CREATE TABLE IF NOT EXISTS reconciliation_runs (
      id VARCHAR(100) NOT NULL,
      organization_id VARCHAR(100) NOT NULL,
      trigger_type VARCHAR(50) NOT NULL DEFAULT 'MANUAL',
      status VARCHAR(30) NOT NULL DEFAULT 'COMPLETED',
      systems_compared JSONB NOT NULL DEFAULT '[]',
      summary JSONB NOT NULL DEFAULT '{}',
      results JSONB NOT NULL DEFAULT '[]',
      started_at TIMESTAMPTZ DEFAULT NOW(),
      completed_at TIMESTAMPTZ,
      PRIMARY KEY (organization_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_reconcil_org_time ON reconciliation_runs(organization_id, started_at DESC)`,

        // 19. Raw Source Records Layer
        `CREATE TABLE IF NOT EXISTS raw_source_records (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      connection_id VARCHAR(100),
      source_system VARCHAR(50) NOT NULL,
      entity_category VARCHAR(50) NOT NULL,
      external_id VARCHAR(150) NOT NULL,
      raw_payload JSONB NOT NULL,
      payload_hash VARCHAR(64) NOT NULL,
      source_updated_at TIMESTAMPTZ,
      retrieved_at TIMESTAMPTZ DEFAULT NOW(),
      ingestion_run_id VARCHAR(100),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, source_system, entity_category, external_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_raw_tenant_hash ON raw_source_records(tenant_id, payload_hash)`,
        `CREATE INDEX IF NOT EXISTS idx_raw_tenant_run ON raw_source_records(tenant_id, ingestion_run_id)`,

        // 20. Canonical Employees
        `CREATE TABLE IF NOT EXISTS canonical_employees (
      canonical_id VARCHAR(100) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      employee_id VARCHAR(100),
      first_name VARCHAR(150),
      last_name VARCHAR(150),
      full_name VARCHAR(300),
      primary_email VARCHAR(255),
      secondary_email VARCHAR(255),
      department VARCHAR(200),
      designation VARCHAR(200),
      employment_status VARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
      joining_date DATE,
      termination_date DATE,
      manager_canonical_id VARCHAR(100),
      employee_type VARCHAR(50),
      business_unit VARCHAR(200),
      location VARCHAR(200),
      country VARCHAR(100),
      source_references JSONB DEFAULT '[]'::jsonb,
      validation_status VARCHAR(30) DEFAULT 'VALID',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      last_normalized_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, canonical_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_can_emp_email ON canonical_employees(tenant_id, primary_email)`,
        `CREATE INDEX IF NOT EXISTS idx_can_emp_empid ON canonical_employees(tenant_id, employee_id)`,

        // 21. Canonical Digital Identities
        `CREATE TABLE IF NOT EXISTS canonical_digital_identities (
      canonical_id VARCHAR(100) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      provider VARCHAR(50) NOT NULL,
      external_user_id VARCHAR(150) NOT NULL,
      username VARCHAR(255),
      email VARCHAR(255),
      account_status VARCHAR(50) DEFAULT 'ACTIVE',
      is_admin BOOLEAN DEFAULT false,
      organizational_unit VARCHAR(500),
      groups JSONB DEFAULT '[]'::jsonb,
      linked_employee_id VARCHAR(100),
      source_references JSONB DEFAULT '[]'::jsonb,
      validation_status VARCHAR(30) DEFAULT 'VALID',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, canonical_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_can_ident_email ON canonical_digital_identities(tenant_id, email)`,
        `CREATE INDEX IF NOT EXISTS idx_can_ident_emp ON canonical_digital_identities(tenant_id, linked_employee_id)`,

        // 22. Canonical Devices
        `CREATE TABLE IF NOT EXISTS canonical_devices (
      canonical_id VARCHAR(100) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      hostname VARCHAR(300),
      serial_number VARCHAR(150),
      clean_serial_number VARCHAR(150),
      hardware_uuid VARCHAR(150),
      manufacturer VARCHAR(150),
      model VARCHAR(200),
      external_device_id VARCHAR(150),
      os_name VARCHAR(100),
      os_version VARCHAR(100),
      os_architecture VARCHAR(50),
      enrollment_status VARCHAR(50),
      compliance_status VARCHAR(50),
      last_check_in TIMESTAMPTZ,
      management_provider VARCHAR(50),
      assigned_employee_id VARCHAR(100),
      source_references JSONB DEFAULT '[]'::jsonb,
      validation_status VARCHAR(30) DEFAULT 'VALID',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, canonical_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_can_dev_serial ON canonical_devices(tenant_id, clean_serial_number)`,
        `CREATE INDEX IF NOT EXISTS idx_can_dev_emp ON canonical_devices(tenant_id, assigned_employee_id)`,

        // 23. Canonical Assets
        `CREATE TABLE IF NOT EXISTS canonical_assets (
      canonical_id VARCHAR(100) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      external_asset_id VARCHAR(150) NOT NULL,
      object_type VARCHAR(150),
      asset_name VARCHAR(300),
      asset_category VARCHAR(150),
      serial_number VARCHAR(150),
      clean_serial_number VARCHAR(150),
      asset_status VARCHAR(50),
      lifecycle_status VARCHAR(50),
      assigned_employee_id VARCHAR(100),
      linked_device_id VARCHAR(100),
      location VARCHAR(200),
      source_references JSONB DEFAULT '[]'::jsonb,
      validation_status VARCHAR(30) DEFAULT 'VALID',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, canonical_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_can_ast_serial ON canonical_assets(tenant_id, clean_serial_number)`,

        // 24. Canonical Service Records
        `CREATE TABLE IF NOT EXISTS canonical_service_records (
      canonical_id VARCHAR(100) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      issue_key VARCHAR(100) NOT NULL,
      issue_id VARCHAR(100),
      issue_type VARCHAR(100),
      summary VARCHAR(500),
      description TEXT,
      status VARCHAR(100),
      priority VARCHAR(50),
      reporter_identity_id VARCHAR(100),
      assignee_identity_id VARCHAR(100),
      related_employee_id VARCHAR(100),
      related_device_id VARCHAR(100),
      related_asset_id VARCHAR(100),
      created_at TIMESTAMPTZ,
      updated_at TIMESTAMPTZ,
      source_references JSONB DEFAULT '[]'::jsonb,
      validation_status VARCHAR(30) DEFAULT 'VALID',
      PRIMARY KEY (tenant_id, canonical_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_can_srv_key ON canonical_service_records(tenant_id, issue_key)`,

        // 25. Canonical Groups
        `CREATE TABLE IF NOT EXISTS canonical_groups (
      canonical_id VARCHAR(100) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      external_group_id VARCHAR(150) NOT NULL,
      name VARCHAR(300),
      email VARCHAR(255),
      description TEXT,
      source_references JSONB DEFAULT '[]'::jsonb,
      validation_status VARCHAR(30) DEFAULT 'VALID',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, canonical_id)
    )`,

        // 26. Canonical Organizational Units
        `CREATE TABLE IF NOT EXISTS canonical_organizational_units (
      canonical_id VARCHAR(100) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      name VARCHAR(300),
      path VARCHAR(500),
      parent_canonical_id VARCHAR(100),
      source_references JSONB DEFAULT '[]'::jsonb,
      validation_status VARCHAR(30) DEFAULT 'VALID',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, canonical_id)
    )`,

        // 27. Entity Relationships Graph
        `CREATE TABLE IF NOT EXISTS entity_relationships (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      source_canonical_id VARCHAR(100) NOT NULL,
      relationship_type VARCHAR(50) NOT NULL,
      target_canonical_id VARCHAR(100) NOT NULL,
      source_system VARCHAR(50) NOT NULL,
      external_relationship_id VARCHAR(150),
      confidence NUMERIC(5,2) DEFAULT 1.0,
      valid_from TIMESTAMPTZ DEFAULT NOW(),
      valid_to TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_rel_src ON entity_relationships(tenant_id, source_canonical_id)`,
        `CREATE INDEX IF NOT EXISTS idx_rel_tgt ON entity_relationships(tenant_id, target_canonical_id)`,

        // 28. Attribute-Level Source Provenance (Mandatory)
        `CREATE TABLE IF NOT EXISTS source_attribute_values (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      canonical_entity_id VARCHAR(100) NOT NULL,
      attribute_name VARCHAR(100) NOT NULL,
      attribute_value JSONB,
      source_system VARCHAR(50) NOT NULL,
      external_record_id VARCHAR(150) NOT NULL,
      source_updated_at TIMESTAMPTZ,
      retrieved_at TIMESTAMPTZ DEFAULT NOW(),
      ingestion_run_id VARCHAR(100),
      validation_status VARCHAR(30) DEFAULT 'VALID',
      PRIMARY KEY (tenant_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_attr_prov_ent ON source_attribute_values(tenant_id, canonical_entity_id, attribute_name)`,

        // 29. Data Validation Results
        `CREATE TABLE IF NOT EXISTS data_validation_results (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      canonical_entity_id VARCHAR(100) NOT NULL,
      entity_type VARCHAR(50) NOT NULL,
      validation_status VARCHAR(30) NOT NULL,
      issues JSONB DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id)
    )`,

        // 30. Ingestion Runs
        `CREATE TABLE IF NOT EXISTS ingestion_runs (
      id VARCHAR(100) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      source_system VARCHAR(50) NOT NULL,
      status VARCHAR(30) NOT NULL,
      total_retrieved INT DEFAULT 0,
      total_normalized INT DEFAULT 0,
      total_failed INT DEFAULT 0,
      started_at TIMESTAMPTZ DEFAULT NOW(),
      completed_at TIMESTAMPTZ,
      error_message TEXT,
      PRIMARY KEY (tenant_id, id)
    )`,

        // 31. Reconciliation Rules
        `CREATE TABLE IF NOT EXISTS reconciliation_rules (
      rule_id VARCHAR(50) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      rule_name VARCHAR(255) NOT NULL,
      description TEXT,
      entity_type VARCHAR(50) NOT NULL,
      category VARCHAR(50) NOT NULL,
      source_systems JSONB DEFAULT '[]'::jsonb,
      attributes_evaluated JSONB DEFAULT '[]'::jsonb,
      severity VARCHAR(30) DEFAULT 'MEDIUM',
      min_confidence NUMERIC(3,2) DEFAULT 0.75,
      is_enabled BOOLEAN DEFAULT true,
      rule_version INT DEFAULT 1,
      configuration JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, rule_id)
    )`,

        // 32. Source Authority Rules Matrix
        `CREATE TABLE IF NOT EXISTS source_authority_rules (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      entity_type VARCHAR(50) NOT NULL,
      attribute_name VARCHAR(100) NOT NULL,
      primary_source VARCHAR(50) NOT NULL,
      secondary_source VARCHAR(50),
      tie_breaker VARCHAR(50) DEFAULT 'LATEST_TIMESTAMP',
      is_custom BOOLEAN DEFAULT false,
      updated_by VARCHAR(100) DEFAULT 'SYSTEM',
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, entity_type, attribute_name)
    )`,

        // 33. Detected Conflicts Layer
        `CREATE TABLE IF NOT EXISTS detected_conflicts (
      conflict_id VARCHAR(100) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      fingerprint VARCHAR(64) NOT NULL,
      rule_id VARCHAR(50) NOT NULL,
      rule_version INT DEFAULT 1,
      conflict_category VARCHAR(50) NOT NULL,
      entity_type VARCHAR(50) NOT NULL,
      canonical_entity_id VARCHAR(100) NOT NULL,
      related_entities JSONB DEFAULT '[]'::jsonb,
      title VARCHAR(300) NOT NULL,
      description TEXT,
      severity VARCHAR(30) NOT NULL DEFAULT 'MEDIUM',
      status VARCHAR(30) NOT NULL DEFAULT 'OPEN',
      affected_sources JSONB DEFAULT '[]'::jsonb,
      evidence JSONB DEFAULT '[]'::jsonb,
      detected_at TIMESTAMPTZ DEFAULT NOW(),
      last_observed_at TIMESTAMPTZ DEFAULT NOW(),
      observation_count INT DEFAULT 1,
      resolved_at TIMESTAMPTZ,
      resolution_reason TEXT,
      assigned_owner VARCHAR(100) DEFAULT 'Unassigned',
      reconciliation_run_id VARCHAR(100),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, conflict_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_conflicts_status ON detected_conflicts(tenant_id, status)`,
        `CREATE INDEX IF NOT EXISTS idx_conflicts_sev ON detected_conflicts(tenant_id, severity)`,
        `CREATE INDEX IF NOT EXISTS idx_conflicts_fp ON detected_conflicts(tenant_id, fingerprint)`,
        `CREATE INDEX IF NOT EXISTS idx_conflicts_cat ON detected_conflicts(tenant_id, conflict_category)`,

        // 34. Conflict Evidence Details
        `CREATE TABLE IF NOT EXISTS conflict_evidence (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      conflict_id VARCHAR(100) NOT NULL,
      attribute VARCHAR(100) NOT NULL,
      authoritative_source VARCHAR(50),
      expected_value JSONB,
      observed_values JSONB NOT NULL DEFAULT '[]'::jsonb,
      comparison_result VARCHAR(50) NOT NULL,
      difference_details TEXT,
      provenance_references JSONB DEFAULT '[]'::jsonb,
      freshness_status VARCHAR(30) DEFAULT 'FRESH',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_evidence_conflict ON conflict_evidence(tenant_id, conflict_id)`,

        // 35. Conflict Audit & State History
        `CREATE TABLE IF NOT EXISTS conflict_history (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      conflict_id VARCHAR(100) NOT NULL,
      action VARCHAR(50) NOT NULL,
      previous_status VARCHAR(30),
      new_status VARCHAR(30),
      actor VARCHAR(100) DEFAULT 'SYSTEM',
      notes TEXT,
      run_id VARCHAR(100),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_hist_conflict ON conflict_history(tenant_id, conflict_id)`,

        // 36. Conflict Fingerprints (Deduplication)
        `CREATE TABLE IF NOT EXISTS conflict_fingerprints (
      fingerprint VARCHAR(64) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      conflict_id VARCHAR(100) NOT NULL,
      rule_id VARCHAR(50) NOT NULL,
      canonical_entity_id VARCHAR(100) NOT NULL,
      attribute_or_rel VARCHAR(150),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, fingerprint)
    )`,

        // 37. Rule Evaluation Audit Log
        `CREATE TABLE IF NOT EXISTS rule_evaluation_results (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      run_id VARCHAR(100) NOT NULL,
      rule_id VARCHAR(50) NOT NULL,
      canonical_entity_id VARCHAR(100) NOT NULL,
      evaluation_status VARCHAR(30) NOT NULL,
      has_conflict BOOLEAN DEFAULT false,
      conflict_id VARCHAR(100),
      skip_reason TEXT,
      evaluated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id)
    )`,

        // 38. Exception Risk Scores (Phase 3)
        `CREATE TABLE IF NOT EXISTS exception_risk_scores (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      exception_id VARCHAR(100) NOT NULL,
      score INT NOT NULL,
      risk_level VARCHAR(30) NOT NULL,
      factor_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
      scoring_version VARCHAR(20) DEFAULT '1.0',
      explanation JSONB DEFAULT '{}'::jsonb,
      confidence NUMERIC(4,2) DEFAULT 1.0,
      is_provisional BOOLEAN DEFAULT false,
      calculated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, exception_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_risk_score ON exception_risk_scores(tenant_id, score DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_risk_level ON exception_risk_scores(tenant_id, risk_level)`,

        // 39. Exception AI Analyses (Phase 3)
        `CREATE TABLE IF NOT EXISTS exception_ai_analyses (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      exception_id VARCHAR(100) NOT NULL,
      analysis_status VARCHAR(30) NOT NULL DEFAULT 'COMPLETED',
      summary TEXT NOT NULL,
      root_cause_hypotheses JSONB NOT NULL DEFAULT '[]'::jsonb,
      business_impact JSONB NOT NULL DEFAULT '{}'::jsonb,
      recommended_actions JSONB NOT NULL DEFAULT '[]'::jsonb,
      limitations JSONB DEFAULT '[]'::jsonb,
      evidence_references JSONB DEFAULT '[]'::jsonb,
      model_provider VARCHAR(50) DEFAULT 'GROQ',
      model_name VARCHAR(100) DEFAULT 'openai/gpt-oss-120b',
      prompt_version VARCHAR(20) DEFAULT '1.0',
      analysis_version VARCHAR(20) DEFAULT '1.0',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_ai_analysis_exc ON exception_ai_analyses(tenant_id, exception_id)`,
        `CREATE INDEX IF NOT EXISTS idx_ai_analysis_stat ON exception_ai_analyses(tenant_id, analysis_status)`,

        // 40. Exception Analysis Background Jobs (Phase 3)
        `CREATE TABLE IF NOT EXISTS exception_analysis_jobs (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      exception_id VARCHAR(100) NOT NULL,
      job_type VARCHAR(50) DEFAULT 'ANALYSIS',
      status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
      attempts INT DEFAULT 0,
      max_attempts INT DEFAULT 3,
      last_error TEXT,
      scheduled_at TIMESTAMPTZ DEFAULT NOW(),
      started_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ,
      PRIMARY KEY (tenant_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_analysis_jobs_status ON exception_analysis_jobs(tenant_id, status)`,

        // 41. Tenant Risk Configurations (Phase 3)
        `CREATE TABLE IF NOT EXISTS tenant_risk_configurations (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      factor_weights JSONB NOT NULL,
      thresholds JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      updated_by VARCHAR(100) DEFAULT 'SYSTEM',
      PRIMARY KEY (tenant_id)
    )`,

        // 42. Remediation Plans (Phase 4)
        `CREATE TABLE IF NOT EXISTS remediation_plans (
      id VARCHAR(100) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      exception_id VARCHAR(100) NOT NULL,
      title VARCHAR(300) NOT NULL,
      description TEXT,
      objective TEXT,
      status VARCHAR(50) NOT NULL DEFAULT 'DRAFT',
      priority VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
      risk_score INT DEFAULT 0,
      assigned_to VARCHAR(150),
      due_date VARCHAR(50),
      execution_mode VARCHAR(20) DEFAULT 'MANUAL',
      created_by VARCHAR(150) DEFAULT 'SYSTEM',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      verified_at TIMESTAMPTZ,
      PRIMARY KEY (tenant_id, id),
      UNIQUE (tenant_id, exception_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_remed_plans_exc ON remediation_plans(tenant_id, exception_id)`,
        `CREATE INDEX IF NOT EXISTS idx_remed_plans_stat ON remediation_plans(tenant_id, status)`,
        `CREATE INDEX IF NOT EXISTS idx_remed_plans_prio ON remediation_plans(tenant_id, priority)`,

        // 43. Remediation Tasks (Phase 4)
        `CREATE TABLE IF NOT EXISTS remediation_tasks (
      id VARCHAR(100) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      remediation_plan_id VARCHAR(100) NOT NULL,
      title VARCHAR(300) NOT NULL,
      description TEXT,
      status VARCHAR(50) NOT NULL DEFAULT 'TODO',
      priority VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
      assigned_to VARCHAR(150),
      due_date VARCHAR(50),
      execution_mode VARCHAR(20) DEFAULT 'MANUAL',
      completion_notes TEXT,
      verification_requirement TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_remed_tasks_plan ON remediation_tasks(tenant_id, remediation_plan_id)`,
        `CREATE INDEX IF NOT EXISTS idx_remed_tasks_stat ON remediation_tasks(tenant_id, status)`,

        // 44. Remediation Task History (Phase 4)
        `CREATE TABLE IF NOT EXISTS remediation_task_history (
      id VARCHAR(150) NOT NULL,
      task_id VARCHAR(100) NOT NULL,
      previous_status VARCHAR(50),
      new_status VARCHAR(50) NOT NULL,
      actor_id VARCHAR(150),
      note TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_remed_task_hist_task ON remediation_task_history(task_id)`,

        // 45. JSM Issue Links (Phase 4 - Strict 1 JSM Issue per Exception)
        `CREATE TABLE IF NOT EXISTS jsm_issue_links (
      id VARCHAR(100) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      exception_id VARCHAR(100) NOT NULL,
      remediation_plan_id VARCHAR(100),
      jsm_connection_id VARCHAR(100),
      external_issue_id VARCHAR(100) NOT NULL,
      external_issue_key VARCHAR(100) NOT NULL,
      external_issue_url TEXT,
      issue_status VARCHAR(50) DEFAULT 'Open',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id),
      UNIQUE (tenant_id, exception_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_jsm_links_exc ON jsm_issue_links(tenant_id, exception_id)`,
        `CREATE INDEX IF NOT EXISTS idx_jsm_links_key ON jsm_issue_links(tenant_id, external_issue_key)`,

        // 46. Remediation Approvals (Phase 4)
        `CREATE TABLE IF NOT EXISTS remediation_approvals (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      remediation_plan_id VARCHAR(100) NOT NULL,
      approver_id VARCHAR(150) NOT NULL,
      status VARCHAR(50) NOT NULL,
      decision_reason TEXT,
      decided_at TIMESTAMPTZ DEFAULT NOW(),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id)
    )`,

        // 47. Remediation Verification Results (Phase 4)
        `CREATE TABLE IF NOT EXISTS remediation_verification_results (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      remediation_plan_id VARCHAR(100) NOT NULL,
      exception_id VARCHAR(100) NOT NULL,
      status VARCHAR(50) NOT NULL,
      checks JSONB DEFAULT '[]'::jsonb,
      evidence JSONB DEFAULT '[]'::jsonb,
      failure_reasons JSONB DEFAULT '[]'::jsonb,
      verified_at TIMESTAMPTZ DEFAULT NOW(),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id)
    )`,

        // 48. Remediation Audit History (Phase 4)
        `CREATE TABLE IF NOT EXISTS remediation_audit_history (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      remediation_plan_id VARCHAR(100),
      exception_id VARCHAR(100),
      actor_id VARCHAR(150) NOT NULL,
      action VARCHAR(100) NOT NULL,
      previous_state JSONB DEFAULT '{}'::jsonb,
      new_state JSONB DEFAULT '{}'::jsonb,
      metadata JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_remed_audit_plan ON remediation_audit_history(tenant_id, remediation_plan_id)`,
        `CREATE INDEX IF NOT EXISTS idx_remed_audit_exc ON remediation_audit_history(tenant_id, exception_id)`,

        // 49. Verification Plans (Phase 5)
        `CREATE TABLE IF NOT EXISTS verification_plans (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      remediation_plan_id VARCHAR(100),
      exception_id VARCHAR(100) NOT NULL,
      status VARCHAR(50) NOT NULL DEFAULT 'NOT_STARTED',
      verification_version VARCHAR(20) DEFAULT '1.0',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id),
      UNIQUE (tenant_id, exception_id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_verif_plans_remed ON verification_plans(tenant_id, remediation_plan_id)`,
        `CREATE INDEX IF NOT EXISTS idx_verif_plans_exc ON verification_plans(tenant_id, exception_id)`,
        `CREATE INDEX IF NOT EXISTS idx_verif_plans_stat ON verification_plans(tenant_id, status)`,

        // 50. Verification Conditions (Phase 5)
        `CREATE TABLE IF NOT EXISTS verification_conditions (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      verification_plan_id VARCHAR(150) NOT NULL,
      condition_type VARCHAR(50) NOT NULL,
      description TEXT NOT NULL,
      source_integration_id VARCHAR(50) NOT NULL,
      canonical_entity_id VARCHAR(100),
      attribute VARCHAR(100),
      expected_value TEXT,
      mandatory BOOLEAN DEFAULT true,
      freshness_threshold INT DEFAULT 900000,
      evaluation_config JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_verif_conds_plan ON verification_conditions(tenant_id, verification_plan_id)`,
        `CREATE INDEX IF NOT EXISTS idx_verif_conds_type ON verification_conditions(tenant_id, condition_type)`,

        // 51. Verification Runs (Phase 5)
        `CREATE TABLE IF NOT EXISTS verification_runs (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      verification_plan_id VARCHAR(150) NOT NULL,
      remediation_plan_id VARCHAR(100),
      exception_id VARCHAR(100) NOT NULL,
      status VARCHAR(50) NOT NULL DEFAULT 'PENDING',
      triggered_by VARCHAR(150) DEFAULT 'SYSTEM',
      started_at TIMESTAMPTZ DEFAULT NOW(),
      completed_at TIMESTAMPTZ,
      failure_reason TEXT,
      summary JSONB DEFAULT '{}'::jsonb,
      PRIMARY KEY (tenant_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_verif_runs_plan ON verification_runs(tenant_id, verification_plan_id)`,
        `CREATE INDEX IF NOT EXISTS idx_verif_runs_stat ON verification_runs(tenant_id, status)`,
        `CREATE INDEX IF NOT EXISTS idx_verif_runs_exc ON verification_runs(tenant_id, exception_id)`,

        // 52. Verification Condition Results (Phase 5)
        `CREATE TABLE IF NOT EXISTS verification_condition_results (
      id VARCHAR(150) NOT NULL,
      verification_run_id VARCHAR(150) NOT NULL,
      condition_id VARCHAR(150) NOT NULL,
      status VARCHAR(50) NOT NULL DEFAULT 'PENDING',
      expected_value TEXT,
      actual_value TEXT,
      evidence JSONB DEFAULT '{}'::jsonb,
      source_updated_at TIMESTAMPTZ,
      retrieved_at TIMESTAMPTZ DEFAULT NOW(),
      explanation TEXT,
      PRIMARY KEY (id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_verif_cond_res_run ON verification_condition_results(verification_run_id)`,

        // 53. Verification Evidence (Phase 5)
        `CREATE TABLE IF NOT EXISTS verification_evidence (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      verification_run_id VARCHAR(150) NOT NULL,
      source_integration_id VARCHAR(50) NOT NULL,
      external_record_id VARCHAR(150),
      canonical_entity_id VARCHAR(100),
      evidence JSONB DEFAULT '{}'::jsonb,
      source_updated_at TIMESTAMPTZ,
      retrieved_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_verif_evid_run ON verification_evidence(tenant_id, verification_run_id)`,

        // 54. Centralized Enterprise Audit Trail (Phase 6)
        `CREATE TABLE IF NOT EXISTS audit_events (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      event_category VARCHAR(50) NOT NULL,
      action VARCHAR(100) NOT NULL,
      actor_id VARCHAR(100),
      actor_name VARCHAR(150),
      actor_role VARCHAR(50) DEFAULT 'ADMIN',
      target_type VARCHAR(50),
      target_id VARCHAR(150),
      previous_state JSONB DEFAULT '{}'::jsonb,
      new_state JSONB DEFAULT '{}'::jsonb,
      metadata JSONB DEFAULT '{}'::jsonb,
      checksum VARCHAR(100),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id)
    )`,
        `CREATE INDEX IF NOT EXISTS idx_audit_events_tenant_cat ON audit_events(tenant_id, event_category, created_at DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_audit_events_target ON audit_events(tenant_id, target_id)`,

        // 55. Tenant Governance & Compliance Settings (Phase 6)
        `CREATE TABLE IF NOT EXISTS tenant_governance_settings (
      tenant_id VARCHAR(100) PRIMARY KEY,
      retention_days INT DEFAULT 2555,
      pii_masking_enabled BOOLEAN DEFAULT true,
      require_remediation_approval BOOLEAN DEFAULT false,
      auto_verify_on_task_completion BOOLEAN DEFAULT true,
      compliance_framework VARCHAR(50) DEFAULT 'SOC2_TYPE_II',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,

        // 56. System Health Snapshots & Monitoring (Phase 6)
        `CREATE TABLE IF NOT EXISTS system_health_snapshots (
      id VARCHAR(150) NOT NULL,
      tenant_id VARCHAR(100) NOT NULL,
      status VARCHAR(50) NOT NULL,
      components JSONB DEFAULT '{}'::jsonb,
      active_jobs JSONB DEFAULT '[]'::jsonb,
      latency_ms INT DEFAULT 0,
      checked_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tenant_id, id)
    )`
      ];

      // Run DDL statements in consolidated multi-statement blocks to avoid Neon HTTP 429 burst limits & Forge 25s timeout
      const chunkSize = 25;
      for (let i = 0; i < ddlStatements.length; i += chunkSize) {
        if (Date.now() < neonCircuitBreakerUntil) break;
        const chunk = ddlStatements.slice(i, i + chunkSize);
        const combinedSql = chunk.join(';\n') + ';';
        try {
          await query(combinedSql);
        } catch (e) {
          await Promise.allSettled(chunk.map(ddl => query(ddl)));
        }
      }

      schemaInitialized = true;
      return true;
    } finally {
      schemaInitPromise = null;
    }
  })();

  return schemaInitPromise;
}

export const db = {
  query,
  bulkQuery,
  initDbSchema,
  memoryTables
};

