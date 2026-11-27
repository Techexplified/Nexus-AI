import { AIProvider } from './aiProvider.js';

export class MockAIProvider extends AIProvider {
  constructor(options = {}) {
    super('MOCK_AI');
    this.shouldFail = options.shouldFail || false;
    this.failureType = options.failureType || null; // 'TIMEOUT', 'AUTH', 'MALFORMED'
    this.customResponse = options.customResponse || null;
    this.callCount = 0;
  }

  async generateAnalysis(promptData, options = {}) {
    this.callCount++;

    if (this.shouldFail) {
      if (this.failureType === 'TIMEOUT') {
        throw new Error('AI Provider request timed out after 20000ms');
      }
      if (this.failureType === 'AUTH') {
        throw new Error('AI Provider authentication failed (401): Invalid API Key');
      }
      if (this.failureType === 'MALFORMED') {
        return {
          rawText: 'This is not valid JSON and will fail schema validation.',
          model: 'mock-model-v1',
          provider: 'MOCK_AI'
        };
      }
      throw new Error('Simulated AI Provider upstream failure');
    }

    if (this.customResponse) {
      return {
        rawText: typeof this.customResponse === 'string' ? this.customResponse : JSON.stringify(this.customResponse),
        model: 'mock-model-v1',
        provider: 'MOCK_AI'
      };
    }

    // Default realistic mock response based on prompt metadata
    const conflictId = promptData.metadata?.conflictId || 'NX-1001';
    const ruleId = promptData.metadata?.ruleId || 'EMP-001';
    const evidenceIds = promptData.metadata?.evidenceIds || ['ev-1'];

    let summary = 'Cross-system inconsistency detected between authoritative and observed directory records.';
    let rootCauses = [
      {
        description: 'Downstream synchronization connector did not propagate state update from authoritative source.',
        confidence: 0.85,
        evidenceIds,
        type: 'HYPOTHESIS'
      }
    ];
    let businessImpact = {
      description: 'Potential data integrity divergence and inconsistent access state across enterprise systems.',
      level: 'HIGH'
    };
    let recommendedActions = [
      {
        title: 'Verify authoritative employment and account status',
        description: 'Review records in BambooHR and confirm employee active status.',
        priority: 'HIGH',
        requiresHumanApproval: true
      },
      {
        title: 'Trigger targeted connector resynchronization',
        description: 'Re-run Google Identity directory sync to reconcile stale accounts.',
        priority: 'MEDIUM',
        requiresHumanApproval: true
      }
    ];

    if (ruleId.includes('EMP-001')) {
      summary = 'Employee is marked as terminated in BambooHR, but their Google Cloud Identity account remains active.';
      rootCauses = [
        {
          description: 'Offboarding workflow was completed in HRIS but account suspension webhook to Google Identity failed.',
          confidence: 0.92,
          evidenceIds,
          type: 'HYPOTHESIS'
        },
        {
          description: 'Employee was re-hired or contractor extension was granted in Google directory without updating BambooHR.',
          confidence: 0.65,
          evidenceIds,
          type: 'HYPOTHESIS'
        }
      ];
      businessImpact = {
        description: 'Critical unauthorized access risk: Terminated personnel may still retain SSO authentication and email access.',
        level: 'CRITICAL'
      };
      recommendedActions = [
        {
          title: 'Suspend Google Cloud Identity account',
          description: 'Temporarily disable the digital identity in Google Admin console to block active sessions.',
          priority: 'CRITICAL',
          requiresHumanApproval: true
        },
        {
          title: 'Confirm formal termination date with HR administrator',
          description: 'Verify employee offboarding effective date in BambooHR before final deprovisioning.',
          priority: 'HIGH',
          requiresHumanApproval: true
        }
      ];
    } else if (ruleId.includes('DEV-001') || ruleId.includes('DEV-006')) {
      summary = 'Miradore MDM device custody does not match the assigned owner in HR/CMDB records.';
      rootCauses = [
        {
          description: 'Hardware asset was physically reassigned without updating the asset management record in Jira Assets.',
          confidence: 0.88,
          evidenceIds,
          type: 'HYPOTHESIS'
        }
      ];
      businessImpact = {
        description: 'Inaccurate asset custody tracking and potential unmonitored equipment retention during offboarding.',
        level: 'HIGH'
      };
      recommendedActions = [
        {
          title: 'Audit physical device possession',
          description: 'Contact Miradore enrolled user to confirm physical possession and serial number.',
          priority: 'HIGH',
          requiresHumanApproval: true
        }
      ];
    }

    const structuredPayload = {
      summary,
      rootCauseHypotheses: rootCauses,
      businessImpact,
      recommendedActions,
      limitations: [
        'Analysis is based exclusively on recorded canonical ingestion evidence and does not inspect external third-party audit logs.'
      ],
      analysisVersion: '1.0'
    };

    return {
      rawText: JSON.stringify(structuredPayload),
      model: 'mock-model-v1',
      provider: 'MOCK_AI',
      usage: { promptTokens: 350, completionTokens: 180, totalTokens: 530 }
    };
  }

  async checkHealth() {
    return !this.shouldFail;
  }
}

