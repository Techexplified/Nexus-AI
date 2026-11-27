import forgeApi, { fetch as forgeFetch } from '@forge/api';
import { AIProvider } from './aiProvider.js';

const activeFetch = (typeof forgeFetch === 'function' ? forgeFetch : null) ||
                    (typeof forgeApi?.fetch === 'function' ? forgeApi.fetch : null) ||
                    globalThis.fetch;

export class GroqProvider extends AIProvider {
  constructor(config = {}) {
    super('GROQ');
    this.apiKey = config.apiKey || process.env.GROQ_API || process.env.GROQ_API_KEY;
    this.model = config.model || process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
    this.endpoint = config.endpoint || 'https://api.groq.com/openai/v1/chat/completions';
    this.timeoutMs = config.timeoutMs || 15000;
  }

  isConfigured() {
    return !!this.apiKey && this.apiKey.startsWith('gsk_');
  }

  async generateAnalysis(promptData, options = {}) {
    if (!this.isConfigured()) {
      throw new Error('Groq API key is not configured or invalid in environment');
    }

    const modelToUse = options.model || this.model;
    const temperature = options.temperature ?? 0.1;
    const effectiveTimeout = options.timeoutMs || this.timeoutMs;

    const payload = {
      model: modelToUse,
      messages: [
        {
          role: 'system',
          content: promptData.systemPrompt
        },
        {
          role: 'user',
          content: promptData.userPrompt
        }
      ],
      response_format: { type: 'json_object' },
      temperature
    };

    let timer;
    const fetchPromise = activeFetch(this.endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    fetchPromise.catch(() => {});

    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Groq API request timed out after ${effectiveTimeout}ms`)), effectiveTimeout);
    });

    try {
      const response = await Promise.race([fetchPromise, timeoutPromise]);

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        if (response.status === 429) {
          throw new Error(`Groq API rate limit exceeded (429): ${errorText}`);
        }
        if (response.status === 401 || response.status === 403) {
          throw new Error(`Groq API authentication failed (${response.status}): ${errorText}`);
        }
        throw new Error(`Groq API request failed with status ${response.status}: ${errorText}`);
      }

      const json = await response.json();
      const content = json.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('Groq API returned empty message content');
      }

      return {
        rawText: content,
        model: modelToUse,
        provider: 'GROQ',
        usage: json.usage || {}
      };
    } catch (err) {
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async checkHealth() {
    if (!this.isConfigured()) return false;
    try {
      const res = await activeFetch('https://api.groq.com/openai/v1/models', {
        headers: { 'Authorization': `Bearer ${this.apiKey}` }
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}

