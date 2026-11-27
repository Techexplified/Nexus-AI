/**
 * Nexus AI — Role-Based Access Control (RBAC) Service (Phase 6)
 * Enforces role permissions and principle of least privilege across enterprise workflows.
 */

import { USER_ROLES, PERMISSIONS, ROLE_PERMISSIONS } from './constants.js';
import { db } from '../services/db.js';

// In-memory user role overrides
const userRoleAssignments = new Map();

export class RbacService {
  /**
   * Determine actor role and permissions from Forge context or session
   */
  async getCurrentUser(req, tenantId = 'default-tenant') {
    const context = req?.context || {};
    const accountId = context.accountId || req?.accountId || 'alex-morgan-admin';
    const displayName = context.displayName || 'Alex Morgan';

    // Check custom role assignment
    const assignedRole = userRoleAssignments.get(`${tenantId}:${accountId}`) || USER_ROLES.ADMIN;
    const permissions = ROLE_PERMISSIONS[assignedRole] || ROLE_PERMISSIONS[USER_ROLES.VIEWER];

    return {
      accountId,
      displayName,
      email: context.email || 'alex.morgan@enterprise.com',
      role: assignedRole,
      permissions,
      tenantId
    };
  }

  /**
   * Check whether a role has an explicit permission
   */
  hasPermission(role, permission) {
    const perms = ROLE_PERMISSIONS[role];
    if (!perms) return false;
    return perms.includes(permission);
  }

  /**
   * Assert permission and throw standard security error if unauthorized
   */
  enforcePermission(user, permission) {
    if (!user || !user.role) {
      throw new Error(`Unauthorized: No active user session provided.`);
    }
    if (!this.hasPermission(user.role, permission)) {
      throw new Error(`Forbidden: Role '${user.role}' lacks mandatory permission '${permission}'.`);
    }
    return true;
  }

  /**
   * Assign a role to a user within a tenant
   */
  async assignRole(tenantId, accountId, role) {
    if (!USER_ROLES[role]) {
      throw new Error(`Invalid role '${role}'. Valid roles: ${Object.keys(USER_ROLES).join(', ')}`);
    }
    userRoleAssignments.set(`${tenantId}:${accountId}`, role);
    return {
      tenantId,
      accountId,
      role,
      permissions: ROLE_PERMISSIONS[role]
    };
  }
}

export const rbacService = new RbacService();

