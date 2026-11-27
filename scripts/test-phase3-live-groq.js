/**
 * Nexus AI Phase 3 - Live Groq Provider Verification Test
 * Runs an actual live test against Groq LLM (openai/gpt-oss-120b) with structured schema validation
 */
import fs from 'fs';
import {
  aiAnalysisService,
  riskScoringEngine,
  GroqProvider
} from '../src/intelligence/index.js';

async function testLiveGroq() {
  console.log('\n======================================================');
  console.log('  NEXUS AI - LIVE GROQ PROVIDER INTEGRATION TEST');
  console.log('  Testing live model completion & structured validation');
  console.log('======================================================\n');

  if (fs.existsSync('.env')) {
    const env = fs.readFileSync('.env', 'utf8');
    env.split('\n').forEach(line => {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#')) {
        const idx = trimmed.indexOf('=');
        if (idx !== -1) {
          process.env[trimmed.substring(0, idx).trim()] = trimmed.substring(idx + 1).trim();
        }
      }
    });
  }

  const groq = new GroqProvider();
  console.log('Provider configured:', groq.isConfigured());
  console.log('Model configured:', groq.model);

  const testConflict = {
    conflictId: 'NX-LIVE-1042',
    ruleId: 'EMP-001',
    conflictCategory: 'EMPLOYMENT_LIFECYCLE',
    entityType: 'EMPLOYEE',
    canonicalEntityId: 'emp-canonical-1042',
    title: 'Terminated employee has active account',
    description: 'BambooHR marks Jordan Lee as Terminated effective March 4, but Google Cloud Identity account remains active with active login sessions.',
    severity: 'CRITICAL',
    affectedSources: ['BAMBOOHR', 'GOOGLE_CLOUD_IDENTITY'],
    observationCount: 4,
    evidence: [
      {
        id: 'ev-live-1',
        attribute: 'employmentStatus',
        authoritativeSource: 'BAMBOOHR',
        expectedValue: 'TERMINATED',
        observedValues: [{ source: 'GOOGLE_CLOUD_IDENTITY', value: 'ACTIVE', externalId: 'jordan.lee@nexus.io' }],
        comparisonResult: 'MISMATCH',
        freshnessStatus: 'FRESH'
      }
    ]
  };

  // 1. Calculate deterministic risk score
  const risk = riskScoringEngine.calculateRiskScore(testConflict, testConflict.evidence);
  console.log('\n1. Deterministic Risk Score calculated:');
  console.log(`   - Score: ${risk.score}/100 (${risk.riskLevel})`);
  console.log(`   - Confidence: ${risk.confidence * 100}%`);
  console.log(`   - Severity contribution: ${risk.factorScores.severity.contribution}`);
  console.log(`   - Business impact contribution: ${risk.factorScores.businessImpact.contribution}`);

  // 2. Run real live AI analysis with Groq
  aiAnalysisService.setProvider(groq);
  console.log('\n2. Invoking live Groq LLM (' + groq.model + ')...');

  const startTime = Date.now();
  const result = await aiAnalysisService.analyzeException('tenant-live-verify', testConflict, testConflict.evidence, { forceReanalyze: true });
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);

  if (!result.success) {
    console.error('✗ Live Groq analysis failed:', result.error);
    process.exit(1);
  }

  console.log(`✓ Live Groq analysis completed in ${elapsed}s!`);
  const analysis = result.analysis;
  console.log('\n3. Validated Structured AI Analysis Result:');
  console.log('   - Model:', analysis.modelName);
  console.log('   - Provider:', analysis.modelProvider);
  console.log('   - Summary:', analysis.summary);
  console.log('   - Root Cause Hypotheses (' + analysis.rootCauseHypotheses.length + '):');
  analysis.rootCauseHypotheses.forEach((h, i) => {
    console.log(`     [${i + 1}] (${h.type}, conf: ${h.confidence}) ${h.description} [Evidence: ${h.evidenceIds.join(', ')}]`);
  });
  console.log('   - Business Impact (' + analysis.businessImpact.level + '):', analysis.businessImpact.description);
  console.log('   - Recommended Actions (' + analysis.recommendedActions.length + '):');
  analysis.recommendedActions.forEach((a, i) => {
    console.log(`     [${i + 1}] [${a.priority}] ${a.title}: ${a.description} (Requires Human Approval: ${a.requiresHumanApproval})`);
  });

  console.log('\n======================================================');
  console.log('  LIVE GROQ VERIFICATION TEST: PASSED (100%)');
  console.log('======================================================\n');
}

testLiveGroq().catch(err => {
  console.error('Fatal live Groq test error:', err);
  process.exit(1);
});

