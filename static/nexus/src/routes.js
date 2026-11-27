/**
 * Nexus AI — Centralized Route Configuration & Utilities
 * Connects Jira native sidebar navigation with Forge Custom UI.
 *
 * Supported Routes:
 * - Exception Center  → /exception-center
 * - Reconciliation    → /reconciliation
 * - Remediation       → /remediation
 * - Verification      → /verification
 * - Audit Trail       → /audit-trail
 * - Integrations      → /integrations
 * - Settings          → /settings
 */

export const ROUTE_CONFIG = {
  EXCEPTION_CENTER: {
    id: 'exception-center',
    path: '/exception-center',
    navKey: 'exceptions',
    title: 'Exception Center',
    section: 'WORKSPACE'
  },
  RECONCILIATION: {
    id: 'reconciliation',
    path: '/reconciliation',
    navKey: 'reconciliation',
    title: 'Reconciliation',
    section: 'WORKSPACE'
  },
  REMEDIATION: {
    id: 'remediation',
    path: '/remediation',
    navKey: 'remediation',
    title: 'Remediation',
    section: 'WORKSPACE'
  },
  VERIFICATION: {
    id: 'verification',
    path: '/verification',
    navKey: 'verification',
    title: 'Verification',
    section: 'WORKSPACE'
  },
  AUDIT_TRAIL: {
    id: 'audit-trail',
    path: '/audit-trail',
    navKey: 'audit',
    title: 'Audit Trail',
    section: 'WORKSPACE'
  },
  INTEGRATIONS: {
    id: 'integrations',
    path: '/integrations',
    navKey: 'connections',
    title: 'Integrations',
    section: 'CONFIGURATION'
  },
  SETTINGS: {
    id: 'settings',
    path: '/settings',
    navKey: 'rules',
    title: 'Settings',
    section: 'CONFIGURATION'
  }
};

export const ROUTES_LIST = Object.values(ROUTE_CONFIG);

export const DEFAULT_ROUTE = ROUTE_CONFIG.EXCEPTION_CENTER;

/**
 * Normalizes a raw pathname / route string:
 * - Removes hashes and query parameters
 * - Strips leading and trailing slashes
 * - Converts to lowercase
 */
export function normalizeRoute(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return '';
  const clean = rawPath.split('?')[0].split('#')[0].trim();
  return clean.replace(/^\/+|\/+$/g, '').toLowerCase();
}

/**
 * Matches a route string (or full pathname, or navKey) to a canonical ROUTE_CONFIG entry.
 * Supports canonical paths, IDs, navKeys, and backward-compatible aliases.
 */
export function matchRoute(pathOrRoute) {
  const normalized = normalizeRoute(pathOrRoute);
  if (!normalized) return null;

  // Direct match on id, path, or navKey
  for (const route of ROUTES_LIST) {
    if (
      route.id === normalized ||
      route.path.replace(/^\//, '') === normalized ||
      route.navKey === normalized
    ) {
      return route;
    }
  }

  // Backward-compatible aliases
  const aliases = {
    'connections': ROUTE_CONFIG.INTEGRATIONS,
    'rules': ROUTE_CONFIG.SETTINGS,
    'audit': ROUTE_CONFIG.AUDIT_TRAIL,
    'exceptions': ROUTE_CONFIG.EXCEPTION_CENTER,
    'exceptioncenter': ROUTE_CONFIG.EXCEPTION_CENTER,
    'audittrail': ROUTE_CONFIG.AUDIT_TRAIL
  };

  if (aliases[normalized]) {
    return aliases[normalized];
  }

  return null;
}

/**
 * Gets the route entry corresponding to an internal navKey
 */
export function getRouteByNavKey(navKey) {
  return ROUTES_LIST.find(r => r.navKey === navKey) || DEFAULT_ROUTE;
}

/**
 * Gets the canonical path string for a given navKey or routeId
 */
export function getPathForNav(navKeyOrId) {
  const matched = matchRoute(navKeyOrId) || getRouteByNavKey(navKeyOrId);
  return matched ? matched.path : DEFAULT_ROUTE.path;
}

/**
 * Fallback in-memory history implementation for local dev/testing
 * when @forge/bridge view.createHistory is not available.
 */
export function createFallbackHistory(initialPath = DEFAULT_ROUTE.path) {
  let currentLocation = {
    pathname: initialPath,
    search: '',
    hash: '',
    state: null
  };
  const listeners = new Set();

  function notify(action = 'PUSH') {
    listeners.forEach(fn => {
      try {
        fn(currentLocation, action);
      } catch (e) {
        console.error('[Router Fallback] Listener error:', e);
      }
    });
  }

  return {
    get location() {
      return currentLocation;
    },
    listen(callback) {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
    push(path, state = null) {
      const pathname = typeof path === 'string' ? path.split('?')[0].split('#')[0] : path.pathname;
      currentLocation = {
        pathname: pathname || DEFAULT_ROUTE.path,
        search: typeof path === 'string' ? (path.includes('?') ? '?' + path.split('?')[1].split('#')[0] : '') : (path.search || ''),
        hash: typeof path === 'string' ? (path.includes('#') ? '#' + path.split('#')[1] : '') : (path.hash || ''),
        state
      };
      notify('PUSH');
    },
    replace(path, state = null) {
      const pathname = typeof path === 'string' ? path.split('?')[0].split('#')[0] : path.pathname;
      currentLocation = {
        pathname: pathname || DEFAULT_ROUTE.path,
        search: typeof path === 'string' ? (path.includes('?') ? '?' + path.split('?')[1].split('#')[0] : '') : (path.search || ''),
        hash: typeof path === 'string' ? (path.includes('#') ? '#' + path.split('#')[1] : '') : (path.hash || ''),
        state
      };
      notify('REPLACE');
    }
  };
}

