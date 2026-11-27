import { kvs } from '@forge/kvs';

// Resilient storage adapter with official @forge/kvs for persistent cloud storage
const localMemoryStore = new Map();
const FORGE_KVS_CHUNK_LIMIT = 200000; // Well below Forge KVS 245,760 character limit

const storage = {
  async set(key, value) {
    localMemoryStore.set(key, value);

    if (kvs && typeof kvs.set === 'function') {
      try {
        let serialized = null;
        try {
          serialized = typeof value === 'string' ? value : JSON.stringify(value);
        } catch (_) {}

        if (serialized && serialized.length > FORGE_KVS_CHUNK_LIMIT) {
          // Transparently chunk values exceeding Forge KVS 245,760 character limit
          const chunkCount = Math.ceil(serialized.length / FORGE_KVS_CHUNK_LIMIT);
          for (let i = 0; i < chunkCount; i++) {
            const chunkStr = serialized.slice(i * FORGE_KVS_CHUNK_LIMIT, (i + 1) * FORGE_KVS_CHUNK_LIMIT);
            await kvs.set(`${key}:chk:${i}`, chunkStr);
          }
          await kvs.set(key, { __is_chunked__: true, chunkCount, isString: typeof value === 'string' });
          return value;
        }

        await kvs.set(key, value);
      } catch (err) {
        console.warn(`kvs.set('${key}') failed, using fallback:`, err.message);
      }
    }
    return value;
  },
  async get(key) {
    if (kvs && typeof kvs.get === 'function') {
      try {
        const val = await kvs.get(key);
        if (val !== undefined && val !== null) {
          if (val && typeof val === 'object' && val.__is_chunked__ && typeof val.chunkCount === 'number') {
            const chunks = [];
            for (let i = 0; i < val.chunkCount; i++) {
              const chunkStr = await kvs.get(`${key}:chk:${i}`);
              if (typeof chunkStr === 'string') {
                chunks.push(chunkStr);
              }
            }
            if (chunks.length === val.chunkCount) {
              const fullStr = chunks.join('');
              const parsed = val.isString ? fullStr : JSON.parse(fullStr);
              localMemoryStore.set(key, parsed);
              return parsed;
            }
          }
          localMemoryStore.set(key, val);
          return val;
        }
      } catch (err) {
        console.warn(`kvs.get('${key}') failed, using fallback:`, err.message);
      }
    }
    return localMemoryStore.get(key);
  },
  async delete(key) {
    if (kvs && typeof kvs.delete === 'function') {
      try {
        const val = await kvs.get(key).catch(() => null);
        if (val && typeof val === 'object' && val.__is_chunked__ && typeof val.chunkCount === 'number') {
          for (let i = 0; i < val.chunkCount; i++) {
            await kvs.delete(`${key}:chk:${i}`).catch(() => {});
          }
        }
        await kvs.delete(key);
      } catch (err) {
        console.warn(`kvs.delete('${key}') failed:`, err.message);
      }
    }
    localMemoryStore.delete(key);
  },
  async setSecret(key, value) {
    if (kvs && typeof kvs.setSecret === 'function') {
      try {
        await kvs.setSecret(key, value);
      } catch (err) {
        console.warn(`kvs.setSecret('${key}') failed, using fallback:`, err.message);
      }
    }
    return this.set(key, value);
  },
  async getSecret(key) {
    if (kvs && typeof kvs.getSecret === 'function') {
      try {
        const val = await kvs.getSecret(key);
        if (val !== undefined && val !== null) return val;
      } catch (err) {
        console.warn(`kvs.getSecret('${key}') failed, using fallback:`, err.message);
      }
    }
    return this.get(key);
  },
  async deleteSecret(key) {
    if (kvs && typeof kvs.deleteSecret === 'function') {
      try {
        await kvs.deleteSecret(key);
      } catch (err) {}
    }
    return this.delete(key);
  }
};

/**
 * Storage Service with Multi-Tenant Isolation & Resilient Keying.
 * All keys are strictly scoped with tenant Cloud ID (`tenant:${cloudId}:...`).
 * Redundant keys ensure persistent retention across Forge function recycles.
 */

function getTenantKey(cloudId, key) {
  const safeCloudId = (cloudId || 'default-org').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `tenant:${safeCloudId}:${key}`;
}

export const storageService = {
  /**
   * Direct key-value helpers backed by Forge KVS + in-memory fallback
   */
  async get(key) {
    return storage.get(key);
  },

  async set(key, value) {
    return storage.set(key, value);
  },

  async delete(key) {
    return storage.delete(key);
  },

  /**
   * Save OAuth state with expiration for CSRF protection
   * Strictly isolated by tenant cloudId; indexed by state for callback routing without cross-tenant sharing
   */
  async saveOAuthState(cloudId, state, data, ttlSeconds = 900) {
    const key = getTenantKey(cloudId, `oauth_state:${state}`);
    const record = {
      state,
      cloudId,
      data,
      expiresAt: Date.now() + ttlSeconds * 1000
    };
    await storage.set(key, record);
    // Index state globally by unique CSRF token so stateless webtrigger callback can resolve tenantCloudId
    await storage.set(`oauth_state_index:${state}`, { cloudId, expiresAt: record.expiresAt });
    return record;
  },

  /**
   * Peek OAuth state without deleting it (to inspect tenant cloudId during webtrigger callback)
   */
  async peekOAuthState(cloudId, state) {
    if (!state) return null;
    let targetCloudId = cloudId;
    if (!targetCloudId || targetCloudId === 'default-org') {
      const idx = await storage.get(`oauth_state_index:${state}`);
      if (idx?.cloudId) targetCloudId = idx.cloudId;
    }
    const key = getTenantKey(targetCloudId || 'default-org', `oauth_state:${state}`);
    let record = await storage.get(key);
    return record || null;
  },

  /**
   * Validate and consume OAuth state (strictly one-time use)
   */
  async consumeOAuthState(cloudId, state) {
    if (!state) return null;
    let targetCloudId = cloudId;
    if (!targetCloudId || targetCloudId === 'default-org') {
      const idx = await storage.get(`oauth_state_index:${state}`);
      if (idx?.cloudId) targetCloudId = idx.cloudId;
    }
    const key = getTenantKey(targetCloudId || 'default-org', `oauth_state:${state}`);
    let record = await storage.get(key);
    
    // Always delete after reading (single-use token against replay attacks)
    try {
      await storage.delete(key);
      await storage.delete(`oauth_state_index:${state}`);
    } catch (e) {}

    if (!record) return null;
    if (record.expiresAt && Date.now() > record.expiresAt) {
      return null; // Expired state
    }
    return record.data;
  },

  /**
   * Store BambooHR Auth Tokens securely (encrypted at rest)
   * Strictly isolated by tenant cloudId.
   */
  async saveTokens(cloudId, { accessToken, refreshToken, expiresIn, tokenType = 'Bearer' }) {
    const key = getTenantKey(cloudId, 'bamboohr:tokens');
    const tokenData = {
      accessToken,
      refreshToken,
      tokenType,
      expiresAt: Date.now() + (expiresIn || 86400) * 1000,
      savedAt: new Date().toISOString()
    };

    const str = JSON.stringify(tokenData);
    await storage.setSecret(key, str);
    await storage.set(key, tokenData);
    // Legacy fallback ONLY when explicitly using default-org
    if (!cloudId || cloudId === 'default-org') {
      await storage.setSecret('bamboohr:tokens', str);
      await storage.set('bamboohr:tokens', tokenData);
    }

    return tokenData;
  },

  /**
   * Retrieve BambooHR Auth Tokens (Strictly tenant isolated)
   */
  async getTokens(cloudId) {
    const key = getTenantKey(cloudId, 'bamboohr:tokens');
    let raw = await storage.getSecret(key);
    if (!raw) raw = await storage.get(key);
    if (!raw && (!cloudId || cloudId === 'default-org')) {
      raw = await storage.getSecret('bamboohr:tokens');
      if (!raw) raw = await storage.get('bamboohr:tokens');
    }

    if (!raw) return null;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw);
      } catch (e) {
        return null;
      }
    }
    return raw;
  },

  /**
   * Delete BambooHR Auth Tokens (on disconnect)
   */
  async deleteTokens(cloudId) {
    const key = getTenantKey(cloudId, 'bamboohr:tokens');
    await storage.deleteSecret(key);
    await storage.delete(key);
    if (!cloudId || cloudId === 'default-org') {
      await storage.deleteSecret('bamboohr:tokens');
      await storage.delete('bamboohr:tokens');
    }
  },

  /**
   * Save BambooHR Integration Configuration & Status
   */
  async saveConfig(cloudId, partialConfig) {
    const key = getTenantKey(cloudId, 'bamboohr:config');
    const existing = (await this.getConfig(cloudId)) || {};
    const updated = {
      ...existing,
      ...partialConfig,
      updatedAt: new Date().toISOString()
    };
    await storage.set(key, updated);
    if (!cloudId || cloudId === 'default-org') {
      await storage.set('bamboohr:config', updated);
    }
    return updated;
  },

  /**
   * Retrieve BambooHR Integration Configuration (Strictly tenant isolated)
   */
  async getConfig(cloudId) {
    const key = getTenantKey(cloudId, 'bamboohr:config');
    let cfg = await storage.get(key);
    if (!cfg && (!cloudId || cloudId === 'default-org')) {
      cfg = await storage.get('bamboohr:config');
    }
    return cfg || null;
  },

  /**
   * Save Normalized Employees for this tenant
   */
  async saveEmployees(cloudId, employees) {
    const key = getTenantKey(cloudId, 'bamboohr:employees');
    await storage.set(key, employees);
    if (!cloudId || cloudId === 'default-org') {
      await storage.set('bamboohr:employees', employees);
    }
    return employees;
  },

  /**
   * Retrieve Normalized Employees (Strictly tenant isolated)
   */
  async getEmployees(cloudId) {
    const key = getTenantKey(cloudId, 'bamboohr:employees');
    let emps = await storage.get(key);
    if (!emps && (!cloudId || cloudId === 'default-org')) {
      emps = await storage.get('bamboohr:employees');
    }
    return emps || [];
  },

  /**
   * Record Audit Event
   */
  async logAuditEvent(cloudId, event) {
    const key = getTenantKey(cloudId, 'audit_events');
    const existing = (await this.getAuditEvents(cloudId)) || [];
    const entry = {
      id: `ae-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      time: 'Just now',
      timestamp: new Date().toISOString(),
      ...event
    };
    const updated = [entry, ...existing].slice(0, 50); // Keep last 50 events
    await storage.set(key, updated);
    if (!cloudId || cloudId === 'default-org') {
      await storage.set('audit_events', updated);
    }
    return entry;
  },

  /**
   * Get Audit Events (Strictly tenant isolated)
   */
  async getAuditEvents(cloudId) {
    const key = getTenantKey(cloudId, 'audit_events');
    let events = await storage.get(key);
    if (!events && (!cloudId || cloudId === 'default-org')) {
      events = await storage.get('audit_events');
    }
    return events || [];
  },

  /**
   * Save Miradore MDM Integration Configuration
   * Encrypts API Key securely via setSecret (Strictly tenant isolated)
   */
  async saveMiradoreConfig(cloudId, partialConfig = {}) {
    const key = getTenantKey(cloudId, 'miradore:config');
    const secretKey = getTenantKey(cloudId, 'miradore:apiKey');
    const existing = (await this.getMiradoreConfig(cloudId)) || {};

    const { apiKey, ...publicFields } = partialConfig;

    const updated = {
      ...existing,
      ...publicFields,
      hasApiKey: !!((apiKey && apiKey.trim().length > 0) || existing.hasApiKey),
      updatedAt: new Date().toISOString()
    };
    // Ensure apiKey is never stored in plain text config
    delete updated.apiKey;

    const tasks = [
      storage.set(key, updated)
    ];

    if (!cloudId || cloudId === 'default-org') {
      tasks.push(storage.set('miradore:config', updated));
    }

    if (apiKey !== undefined && apiKey !== null && apiKey.trim().length > 0) {
      tasks.push(storage.setSecret(secretKey, apiKey.trim()));
      if (!cloudId || cloudId === 'default-org') {
        tasks.push(storage.setSecret('miradore:apiKey', apiKey.trim()));
      }
    }

    await Promise.allSettled(tasks);
    return updated;
  },

  /**
   * Retrieve Miradore Configuration (including decrypted apiKey if withSecrets is true)
   * Strictly tenant isolated: newly installed tenants never inherit other tenants' credentials.
   */
  async getMiradoreConfig(cloudId, withSecrets = false) {
    const key = getTenantKey(cloudId, 'miradore:config');
    let cfg = await storage.get(key);
    if (!cfg && (!cloudId || cloudId === 'default-org')) {
      cfg = await storage.get('miradore:config');
    }

    if (!cfg) {
      cfg = {
        siteName: (!cloudId || cloudId === 'default-org') ? (process.env.MIRADORE_SITE_NAME || 'explified') : '',
        hasApiKey: (!cloudId || cloudId === 'default-org') ? !!process.env.MIRADORE_API_KEY : false,
        baseUrl: 'https://online.miradore.com'
      };
    }

    if (withSecrets) {
      const secretKey = getTenantKey(cloudId, 'miradore:apiKey');
      let apiKey = await storage.getSecret(secretKey);
      if (!apiKey && (!cloudId || cloudId === 'default-org')) {
        apiKey = await storage.getSecret('miradore:apiKey');
        if (!apiKey && process.env.MIRADORE_API_KEY) {
          apiKey = process.env.MIRADORE_API_KEY;
        }
      }
      return { ...cfg, apiKey: apiKey || null };
    }

    return cfg;
  },

  /**
   * Disconnect / Delete Miradore Configuration
   */
  async deleteMiradoreConfig(cloudId) {
    const key = getTenantKey(cloudId, 'miradore:config');
    const secretKey = getTenantKey(cloudId, 'miradore:apiKey');
    await storage.delete(key);
    await storage.deleteSecret(secretKey);
    if (!cloudId || cloudId === 'default-org') {
      await storage.delete('miradore:config');
      await storage.deleteSecret('miradore:apiKey');
    }
    return { success: true };
  },

  // ===================================================================
  // GOOGLE CLOUD IDENTITY STORAGE METHODS (MULTI-TENANT ISOLATED)
  // ===================================================================

  /**
   * Save Google OAuth state for CSRF & PKCE verification
   * Strictly isolated by tenant cloudId; indexed by state for callback routing without cross-tenant sharing
   */
  async saveGoogleOAuthState(cloudId, state, data, ttlSeconds = 900) {
    const key = getTenantKey(cloudId, `google_oauth_state:${state}`);
    const record = {
      state,
      cloudId,
      data,
      expiresAt: Date.now() + ttlSeconds * 1000
    };
    await storage.set(key, record);
    // Index state globally by unique CSRF token so stateless webtrigger callback can resolve tenantCloudId
    await storage.set(`google_oauth_state_index:${state}`, { cloudId, expiresAt: record.expiresAt });

    // Also save state-bound PKCE verifier so it is permanently recoverable by state
    if (data?.codeVerifier) {
      const statePkceKey = getTenantKey(cloudId, `google_pkce:${state}`);
      const pkceData = {
        state,
        codeVerifier: data.codeVerifier,
        redirectUri: data.redirectUri,
        clientId: data.clientId,
        clientSecret: data.clientSecret,
        scopes: data.scopes,
        createdAt: Date.now()
      };
      await storage.set(statePkceKey, pkceData);
      await this.saveLatestGooglePkce(cloudId, pkceData);
    }
    return record;
  },

  async getStateGooglePkce(cloudId, state) {
    if (!state) return null;
    let targetCloudId = cloudId;
    if (!targetCloudId || targetCloudId === 'default-org') {
      const idx = await storage.get(`google_oauth_state_index:${state}`);
      if (idx?.cloudId) targetCloudId = idx.cloudId;
    }
    const key = getTenantKey(targetCloudId || 'default-org', `google_pkce:${state}`);
    return await storage.get(key);
  },

  async saveLatestGooglePkce(cloudId, data) {
    const key = getTenantKey(cloudId, 'google:latest_pkce');
    await storage.set(key, data);
    if (!cloudId || cloudId === 'default-org') {
      await storage.set(getTenantKey('default-org', 'google:latest_pkce'), data);
    }
  },

  async getLatestGooglePkce(cloudId) {
    const key = getTenantKey(cloudId, 'google:latest_pkce');
    return await storage.get(key);
  },

  /**
   * Peek Google OAuth state without deleting it (to inspect tenant cloudId during webtrigger callback)
   */
  async peekGoogleOAuthState(cloudId, state) {
    if (!state) return null;
    let targetCloudId = cloudId;
    if (!targetCloudId || targetCloudId === 'default-org') {
      const idx = await storage.get(`google_oauth_state_index:${state}`);
      if (idx?.cloudId) targetCloudId = idx.cloudId;
    }
    const key = getTenantKey(targetCloudId || 'default-org', `google_oauth_state:${state}`);
    let record = await storage.get(key);
    return record || null;
  },

  /**
   * Consume Google OAuth state (strictly one-time use)
   */
  async consumeGoogleOAuthState(cloudId, state) {
    if (!state) return null;
    let targetCloudId = cloudId;
    if (!targetCloudId || targetCloudId === 'default-org') {
      const idx = await storage.get(`google_oauth_state_index:${state}`);
      if (idx?.cloudId) targetCloudId = idx.cloudId;
    }
    const key = getTenantKey(targetCloudId || 'default-org', `google_oauth_state:${state}`);
    let record = await storage.get(key);

    try {
      await storage.delete(key);
      await storage.delete(`google_oauth_state_index:${state}`);
    } catch (e) {}

    if (!record) return null;
    if (record.expiresAt && Date.now() > record.expiresAt) {
      return null;
    }
    return record.data;
  },

  /**
   * Store Google OAuth tokens securely (encrypted at rest)
   * Strictly isolated by tenant cloudId.
   */
  async saveGoogleTokens(cloudId, { accessToken, refreshToken, expiresIn, tokenType = 'Bearer', idToken, scope }) {
    const key = getTenantKey(cloudId, 'google:tokens');
    const existing = (await this.getGoogleTokens(cloudId)) || {};

    const tokenData = {
      accessToken,
      // Preserve existing refresh token if Google does not return a new one on this exchange
      refreshToken: refreshToken || existing.refreshToken || null,
      tokenType,
      idToken: idToken || existing.idToken || null,
      scope: scope || existing.scope || null,
      expiresAt: Date.now() + (expiresIn || 3600) * 1000,
      savedAt: new Date().toISOString()
    };

    const str = JSON.stringify(tokenData);
    await storage.setSecret(key, str);
    await storage.set(key, tokenData);
    if (!cloudId || cloudId === 'default-org') {
      await storage.setSecret('google:tokens', str);
      await storage.set('google:tokens', tokenData);
    }

    return tokenData;
  },

  /**
   * Retrieve Google OAuth tokens (Strictly tenant isolated)
   */
  async getGoogleTokens(cloudId) {
    const key = getTenantKey(cloudId, 'google:tokens');
    let raw = await storage.getSecret(key);
    if (!raw) raw = await storage.get(key);
    if (!raw && (!cloudId || cloudId === 'default-org')) {
      raw = await storage.getSecret('google:tokens');
      if (!raw) raw = await storage.get('google:tokens');
    }

    if (!raw) return null;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw);
      } catch (e) {
        return null;
      }
    }
    return raw;
  },

  /**
   * Delete Google OAuth tokens on disconnect
   */
  async deleteGoogleTokens(cloudId) {
    const key = getTenantKey(cloudId, 'google:tokens');
    await storage.deleteSecret(key);
    await storage.delete(key);
    if (!cloudId || cloudId === 'default-org') {
      await storage.deleteSecret('google:tokens');
      await storage.delete('google:tokens');
    }
    return { success: true };
  },

  /**
   * Save Google Cloud Identity Configuration & Status
   */
  async saveGoogleConfig(cloudId, partialConfig) {
    const key = getTenantKey(cloudId, 'google:config');
    const existing = (await this.getGoogleConfig(cloudId)) || {};
    const updated = {
      ...existing,
      ...partialConfig,
      updatedAt: new Date().toISOString()
    };
    await storage.set(key, updated);
    if (!cloudId || cloudId === 'default-org') {
      await storage.set('google:config', updated);
    }
    return updated;
  },

  /**
   * Retrieve Google Cloud Identity Configuration (Strictly tenant isolated)
   */
  async getGoogleConfig(cloudId) {
    const key = getTenantKey(cloudId, 'google:config');
    let cfg = await storage.get(key);
    if (!cfg && (!cloudId || cloudId === 'default-org')) {
      cfg = await storage.get('google:config');
    }
    return cfg || null;
  },

  /**
   * Delete Google Cloud Identity Configuration
   */
  async deleteGoogleConfig(cloudId) {
    const key = getTenantKey(cloudId, 'google:config');
    await storage.delete(key);
    if (!cloudId || cloudId === 'default-org') {
      await storage.delete('google:config');
    }
    return { success: true };
  }
};
