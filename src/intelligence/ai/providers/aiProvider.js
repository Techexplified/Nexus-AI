/**
 * Abstract AI Provider interface for Nexus AI Phase 3
 */
export class AIProvider {
  constructor(name = 'BASE_AI_PROVIDER') {
    this.name = name;
  }

  /**
   * Generate structured analysis from prompt
   * @param {Object} promptData - Contains systemPrompt, userPrompt, and metadata
   * @param {Object} options - Provider execution options (timeout, temperature, etc.)
   * @returns {Promise<Object>} Raw response object or string
   */
  async generateAnalysis(promptData, options = {}) {
    throw new Error('generateAnalysis must be implemented by concrete AIProvider');
  }

  /**
   * Health check to verify provider credentials and connectivity
   * @returns {Promise<boolean>}
   */
  async checkHealth() {
    return true;
  }
}

