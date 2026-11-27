/**
 * Nexus AI - Independent Remediation Verification Service (Phase 4 & 5 Bridge)
 * Bridges Phase 4 remediation verification requests into the comprehensive Phase 5 Automated Verification Engine.
 */

import { verificationEngine } from '../verification/verificationEngine.js';

export class RemediationVerificationService {
  /**
   * Run independent verification for a remediation plan
   */
  async runVerification(tenantId = 'default-tenant', planId, options = {}) {
    const forceResult = options.forceResult === 'PASSED' ? 'VERIFIED' : options.forceResult;
    const res = await verificationEngine.runVerification(tenantId, planId, { ...options, forceResult });

    return {
      ...res,
      planStatus: res.status === 'VERIFIED' ? 'VERIFIED' : (res.status === 'FAILED' ? 'FAILED' : 'IN_PROGRESS'),
      checks: (res.conditions || []).map(c => ({
        ...c,
        status: c.status === 'PASS' ? 'PASSED' : (c.status === 'FAIL' ? 'FAILED' : c.status)
      }))
    };
  }
}

export const remediationVerificationService = new RemediationVerificationService();
