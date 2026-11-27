import { createCanonicalDigitalIdentity } from './canonicalSchemas.js';

export const digitalIdentitySchema = {
  entityType: 'DIGITAL_IDENTITY',
  create: createCanonicalDigitalIdentity,
  validate(ident) {
    const errors = [];
    if (!ident.tenantId) errors.push('Missing tenantId');
    if (!ident.canonicalId) errors.push('Missing canonicalId');
    if (!ident.externalUserId && !ident.email && !ident.username) {
      errors.push('Digital Identity must have an externalUserId, email, or username');
    }
    return {
      isValid: errors.length === 0,
      errors
    };
  }
};

