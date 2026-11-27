/**
 * Google Cloud Identity Data Mapper
 * Standardizes raw Google Workspace Admin SDK payloads into canonical Nexus AI schemas
 */

export const googleMapper = {
  /**
   * Map a Google User to the canonical Nexus AI Identity / Employee representation
   */
  mapUser(rawUser, organizationId) {
    if (!rawUser) return null;

    const externalUserId = String(rawUser.id || rawUser.primaryEmail || '');
    const email = (rawUser.primaryEmail || '').trim().toLowerCase();
    const givenName = rawUser.name?.givenName ? rawUser.name.givenName.trim() : '';
    const familyName = rawUser.name?.familyName ? rawUser.name.familyName.trim() : '';
    const fullName = rawUser.name?.fullName
      ? rawUser.name.fullName.trim()
      : (`${givenName} ${familyName}`.trim() || email || 'Unnamed User');

    // Extract employee ID from organizations or externalIds
    let employeeId = null;
    if (Array.isArray(rawUser.externalIds)) {
      const match = rawUser.externalIds.find(id => id.type === 'organization' || id.type === 'custom' || id.type === 'work');
      if (match?.value) employeeId = String(match.value).trim();
    }
    if (!employeeId && rawUser.employeeId) {
      employeeId = String(rawUser.employeeId).trim();
    }

    // Extract department & job title from primary organization record
    let department = 'General';
    let jobTitle = '';
    if (Array.isArray(rawUser.organizations) && rawUser.organizations.length > 0) {
      const primaryOrg = rawUser.organizations.find(o => o.primary) || rawUser.organizations[0];
      if (primaryOrg.department) department = primaryOrg.department.trim();
      if (primaryOrg.title) jobTitle = primaryOrg.title.trim();
    } else if (rawUser.department) {
      department = rawUser.department.trim();
      if (rawUser.jobTitle) jobTitle = rawUser.jobTitle.trim();
    }

    // Extract manager email from relations
    let manager = null;
    if (Array.isArray(rawUser.relations)) {
      const mgrRel = rawUser.relations.find(r => r.type === 'manager');
      if (mgrRel?.value) manager = mgrRel.value.trim().toLowerCase();
    } else if (rawUser.manager) {
      manager = String(rawUser.manager).trim().toLowerCase();
    }

    // Account status & state
    const isSuspended = Boolean(rawUser.suspended);
    const isArchived = Boolean(rawUser.archived);
    const isAccountEnabled = !isSuspended && !isArchived;

    let accountStatus = 'ACTIVE';
    if (isSuspended) accountStatus = 'SUSPENDED';
    else if (isArchived) accountStatus = 'ARCHIVED';

    const organizationalUnit = rawUser.orgUnitPath || '/';
    const lastLoginAt = rawUser.lastLoginTime || null;
    const isAdmin = Boolean(rawUser.isAdmin);
    const sourceUpdatedAt = rawUser.lastModifiedTime || new Date().toISOString();

    return {
      sourceSystem: 'GOOGLE_CLOUD_IDENTITY',
      organizationId,
      externalUserId,
      email,
      firstName: givenName,
      lastName: familyName,
      fullName,
      employeeId,
      department,
      jobTitle,
      manager,
      accountStatus,
      isAccountEnabled,
      organizationalUnit,
      lastLoginAt,
      isAdmin,
      sourceUpdatedAt,
      raw: rawUser
    };
  },

  /**
   * Map a Google Group to canonical Nexus AI Group representation
   */
  mapGroup(rawGroup, organizationId) {
    if (!rawGroup) return null;
    const id = String(rawGroup.id || rawGroup.email || '');
    const name = rawGroup.name || rawGroup.email || 'Unnamed Group';
    const email = (rawGroup.email || '').trim().toLowerCase();
    const description = rawGroup.description || '';
    const memberCount = rawGroup.directMembersCount ? Number(rawGroup.directMembersCount) : (Array.isArray(rawGroup.members) ? rawGroup.members.length : 0);
    const members = Array.isArray(rawGroup.members) ? rawGroup.members.map(m => ({
      id: m.id,
      email: (m.email || '').toLowerCase(),
      role: m.role || 'MEMBER',
      type: m.type || 'USER',
      status: m.status || 'ACTIVE'
    })) : [];

    return {
      sourceSystem: 'GOOGLE_CLOUD_IDENTITY',
      organizationId,
      id,
      name,
      email,
      description,
      memberCount,
      members,
      raw: rawGroup
    };
  },

  /**
   * Map a Google Organizational Unit to canonical representation
   */
  mapOrgUnit(rawOu, organizationId) {
    if (!rawOu) return null;
    const id = String(rawOu.orgUnitId || rawOu.orgUnitPath || '');
    const name = rawOu.name || rawOu.orgUnitPath || 'Unnamed OU';
    const orgUnitPath = rawOu.orgUnitPath || '/';
    const parentOrgUnitId = rawOu.parentOrgUnitId || null;
    const description = rawOu.description || '';

    return {
      sourceSystem: 'GOOGLE_CLOUD_IDENTITY',
      organizationId,
      id,
      name,
      orgUnitPath,
      parentOrgUnitId,
      description,
      raw: rawOu
    };
  }
};

