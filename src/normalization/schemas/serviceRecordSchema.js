import { createCanonicalServiceRecord } from './canonicalSchemas.js';

export const serviceRecordSchema = {
  entityType: 'SERVICE_RECORD',
  create: createCanonicalServiceRecord,
  validate(rec) {
    const errors = [];
    if (!rec.tenantId) errors.push('Missing tenantId');
    if (!rec.canonicalId) errors.push('Missing canonicalId');
    if (!rec.issueKey && !rec.issueId) {
      errors.push('Service Record must have issueKey or issueId');
    }
    return {
      isValid: errors.length === 0,
      errors
    };
  }
};

