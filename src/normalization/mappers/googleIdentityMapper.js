import { 
  createCanonicalDigitalIdentity, 
  createCanonicalGroup, 
  createCanonicalOrganizationalUnit 
} from '../schemas/canonicalSchemas.js';
import { normalizeEmail, normalizeName } from '../../services/normalizationService.js';

export const googleIdentityMapper = {
  sourceSystem: 'GOOGLE_CLOUD_IDENTITY',

  /**
   * Maps a Google Directory user to a Canonical Digital Identity
   */
  mapUserToIdentity(rawPayload = {}, tenantId = 'default-tenant') {
    const raw = rawPayload.rawPayload || rawPayload.raw_data || rawPayload;
    const extId = String(raw.id || raw.source_record_id || raw.primaryEmail || 'unknown-user');

    const email = normalizeEmail(raw.primaryEmail || raw.primary_email || raw.email || '');
    const username = email ? email.split('@')[0] : (raw.username || null);

    const isAdmin = Boolean(raw.isAdmin || raw.is_admin);
    const isSuspended = Boolean(raw.suspended || raw.is_suspended);
    const isArchived = Boolean(raw.archived || raw.is_archived);

    let accountStatus = 'ACTIVE';
    if (isSuspended) accountStatus = 'SUSPENDED';
    else if (isArchived) accountStatus = 'ARCHIVED';

    const orgUnit = raw.orgUnitPath || raw.org_unit_path || '/';

    // Extract employee id if available in Google externalIds (e.g. [{ value: 'E-1092', type: 'organization' }])
    let linkedEmployeeId = raw.employeeId || raw.employee_id || null;
    if (!linkedEmployeeId && Array.isArray(raw.externalIds)) {
      const orgIdObj = raw.externalIds.find(e => e.type === 'organization' || e.type === 'employee');
      if (orgIdObj?.value) linkedEmployeeId = orgIdObj.value;
    }

    const canonicalId = `ident-google-${tenantId}-${extId}`;

    const canonical = createCanonicalDigitalIdentity({
      canonicalId,
      tenantId,
      provider: this.sourceSystem,
      externalUserId: extId,
      username,
      email,
      accountStatus,
      isAdmin,
      organizationalUnit: orgUnit,
      groups: raw.groups || [],
      linkedEmployeeId,
      sourceReferences: [
        {
          sourceSystem: this.sourceSystem,
          externalId: extId,
          sourceTable: 'source_google_users',
          retrievedAt: new Date().toISOString(),
          attributeSnapshot: {
            email,
            isAdmin,
            accountStatus,
            orgUnit,
            linkedEmployeeId
          }
        }
      ]
    });

    return canonical;
  },

  /**
   * Maps a Google Group to a Canonical Group
   */
  mapGroupToCanonical(rawPayload = {}, tenantId = 'default-tenant') {
    const raw = rawPayload.rawPayload || rawPayload.raw_data || rawPayload;
    const extId = String(raw.id || raw.source_record_id || raw.email || raw.name || 'unknown-group');

    const canonicalId = `grp-google-${tenantId}-${extId}`;

    return createCanonicalGroup({
      canonicalId,
      tenantId,
      externalGroupId: extId,
      name: raw.name || extId,
      email: normalizeEmail(raw.email),
      description: raw.description || null,
      sourceReferences: [
        {
          sourceSystem: this.sourceSystem,
          externalId: extId,
          sourceTable: 'source_google_groups',
          retrievedAt: new Date().toISOString()
        }
      ]
    });
  },

  /**
   * Maps a Google Org Unit to a Canonical Organizational Unit
   */
  mapOrgUnitToCanonical(rawPayload = {}, tenantId = 'default-tenant') {
    const raw = rawPayload.rawPayload || rawPayload.raw_data || rawPayload;
    const extId = String(raw.orgUnitId || raw.org_unit_id || raw.id || raw.orgUnitPath || raw.name || 'unknown-ou');

    const canonicalId = `ou-google-${tenantId}-${extId}`;

    return createCanonicalOrganizationalUnit({
      canonicalId,
      tenantId,
      name: raw.name || extId,
      path: raw.orgUnitPath || raw.org_unit_path || raw.path || '/',
      parentCanonicalId: raw.parentOrgUnitId ? `ou-google-${tenantId}-${raw.parentOrgUnitId}` : null,
      sourceReferences: [
        {
          sourceSystem: this.sourceSystem,
          externalId: extId,
          sourceTable: 'source_google_org_units',
          retrievedAt: new Date().toISOString()
        }
      ]
    });
  }
};

