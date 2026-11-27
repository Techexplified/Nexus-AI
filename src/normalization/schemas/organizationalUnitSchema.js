import { createCanonicalOrganizationalUnit } from './canonicalSchemas.js';

export const organizationalUnitSchema = {
  entityType: 'ORGANIZATIONAL_UNIT',
  create: createCanonicalOrganizationalUnit,
  validate(ou) {
    const errors = [];
    if (!ou.tenantId) errors.push('Missing tenantId');
    if (!ou.canonicalId) errors.push('Missing canonicalId');
    if (!ou.name && !ou.path) {
      errors.push('Organizational Unit must have name or path');
    }
    return {
      isValid: errors.length === 0,
      errors
    };
  }
};

