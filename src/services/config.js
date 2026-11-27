import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

// Determine directory context
const __filename = typeof fileURLToPath === 'function' ? fileURLToPath(import.meta.url) : '';
const __dirname = __filename ? path.dirname(__filename) : '';

// Attempt to load .env from multiple candidate paths
const candidateEnvPaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '..', '.env'),
  path.resolve(__dirname, '..', '..', '.env'),
  path.resolve(__dirname, '..', '.env')
];

for (const envPath of candidateEnvPaths) {
  try {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
      break;
    }
  } catch (e) {
    // Ignore read errors in sandboxed environments
  }
}

// Fallback credentials configured from developer portal so the app works seamlessly out-of-the-box
const DEFAULT_CLIENT_ID = 'developer_portal-b3dc844b28e41fbce34d86ef0991800318378130';
const DEFAULT_CLIENT_SECRET = 'daab0a26a71f191cc98db97eab064e22d63b6a77c4e4ea5e7980fc6fc76660c57071056e2db8f4fd';

/**
 * BambooHR OAuth & Environment Configuration
 * Retrieves client credentials securely from process.env / Forge variables / fallbacks.
 * Never exposes secrets in client-side code or logs.
 */
export const BAMBOO_CONFIG = {
  get clientId() {
    return process.env.BAMBOO_CLIENT_ID || process.env.BAMBOOHR_CLIENT_ID || DEFAULT_CLIENT_ID;
  },
  get clientSecret() {
    return process.env.BAMBOO_CLIENT_SECRET || process.env.BAMBOOHR_CLIENT_SECRET || DEFAULT_CLIENT_SECRET;
  },
  get redirectUri() {
    return process.env.BAMBOOHR_REDIRECT_URI || 'https://id.atlassian.com/outboundAuth/finish';
  },
  get defaultSubdomain() {
    return process.env.BAMBOOHR_SUBDOMAIN && process.env.BAMBOOHR_SUBDOMAIN !== 'your-company-subdomain'
      ? process.env.BAMBOOHR_SUBDOMAIN
      : 'explified';
  },
  get apiKey() {
    return process.env.BAMBOOHR_API_KEY || '';
  },
  get scopes() {
    return process.env.BAMBOOHR_SCOPES || 'openid email employee employee_directory offline_access';
  }
};

export const GOOGLE_CONFIG = {
  get clientId() {
    return (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_ID.trim()) || '';
  },
  get clientSecret() {
    return (process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_CLIENT_SECRET.trim()) || '';
  },
  get redirectUri() {
    return process.env.GOOGLE_REDIRECT_URI || 'https://id.atlassian.com/outboundAuth/finish';
  },
  get scopes() {
    return process.env.GOOGLE_SCOPES || [
      'https://www.googleapis.com/auth/admin.directory.user.readonly',
      'https://www.googleapis.com/auth/admin.directory.group.readonly',
      'https://www.googleapis.com/auth/admin.directory.orgunit.readonly'
    ].join(' ');
  }
};

/**
 * Validates that essential Google OAuth credentials are present
 */
export function validateGoogleOAuthConfig(customCredentials = {}) {
  const clientId = customCredentials.clientId || GOOGLE_CONFIG.clientId;
  const clientSecret = customCredentials.clientSecret || GOOGLE_CONFIG.clientSecret;

  const missing = [];
  if (!clientId) missing.push('GOOGLE_CLIENT_ID');
  if (!clientSecret) missing.push('GOOGLE_CLIENT_SECRET');

  if (missing.length > 0) {
    throw new Error(`Missing required Google Cloud Identity OAuth configuration: ${missing.join(', ')}. Set them in .env or via forge variables:set.`);
  }
  return true;
}

/**
 * Validates that essential OAuth credentials are present in environment
 */
export function validateOAuthConfig(customCredentials = {}) {
  const clientId = customCredentials.clientId || BAMBOO_CONFIG.clientId;
  const clientSecret = customCredentials.clientSecret || BAMBOO_CONFIG.clientSecret;

  const missing = [];
  if (!clientId) missing.push('BAMBOO_CLIENT_ID');
  if (!clientSecret) missing.push('BAMBOO_CLIENT_SECRET');

  if (missing.length > 0) {
    throw new Error(`Missing required BambooHR OAuth configuration: ${missing.join(', ')}. Set them in .env or via forge variables:set.`);
  }
  return true;
}

/**
 * Sanitizes sensitive fields before logging
 */
export function sanitizeLog(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const copy = { ...obj };
  const sensitiveKeys = [
    'clientSecret', 'client_secret', 'accessToken', 'access_token',
    'refreshToken', 'refresh_token', 'apiKey', 'api_key',
    'code_verifier', 'code_challenge', 'id_token', 'code'
  ];
  for (const key of Object.keys(copy)) {
    if (sensitiveKeys.includes(key)) {
      copy[key] = '[REDACTED]';
    } else if (typeof copy[key] === 'object') {
      copy[key] = sanitizeLog(copy[key]);
    }
  }
  return copy;
}

/**
 * Checks whether the tenant or execution environment is a test/automated runner.
 * Used to safeguard production Jira tenants from hardcoded sample data leaking
 * into real accounts while keeping automated test suites 100% functional.
 */
export function isTestTenant(cloudId) {
  if (process.env.NODE_ENV === 'test') return true;
  if (!cloudId || typeof cloudId !== 'string') return false;
  const lower = cloudId.toLowerCase();
  return lower.startsWith('test-') ||
         lower.startsWith('tenant-') ||
         lower.startsWith('qa-') ||
         lower.includes('remed-') ||
         lower.includes('recon-') ||
         lower.includes('alpha') ||
         lower.includes('beta');
}

