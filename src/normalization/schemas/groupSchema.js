import { createCanonicalGroup } from './canonicalSchemas.js';

export const groupSchema = {
  entityType: 'GROUP',
  create: createCanonicalGroup,
  validate(grp) {
    const errors = [];
    if (!grp.tenantId) errors.push('Missing tenantId');
    if (!grp.canonicalId) errors.push('Missing canonicalId');
    if (!grp.externalGroupId && !grp.name && !grp.email) {
      errors.push('Group must have externalGroupId, name, or email');
    }
    return {
      isValid: errors.length === 0,
      errors
    };
  }
};

