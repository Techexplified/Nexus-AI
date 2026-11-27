import { employeeValidator } from './employeeValidator.js';
import { identityValidator } from './identityValidator.js';
import { deviceValidator } from './deviceValidator.js';
import { assetValidator } from './assetValidator.js';
import { serviceRecordValidator } from './serviceRecordValidator.js';

export const canonicalValidator = {
  validate(entity) {
    if (!entity || typeof entity !== 'object') {
      return {
        status: 'INVALID',
        isValid: false,
        issues: [{ field: 'root', severity: 'CRITICAL', message: 'Entity is null or not an object' }]
      };
    }

    const entityType = String(entity.entityType || '').toUpperCase();

    switch (entityType) {
      case 'EMPLOYEE':
        return employeeValidator.validate(entity);
      case 'DIGITAL_IDENTITY':
        return identityValidator.validate(entity);
      case 'DEVICE':
        return deviceValidator.validate(entity);
      case 'ASSET':
        return assetValidator.validate(entity);
      case 'SERVICE_RECORD':
        return serviceRecordValidator.validate(entity);
      case 'GROUP':
      case 'ORGANIZATIONAL_UNIT':
        if (!entity.canonicalId || !entity.tenantId) {
          return {
            status: 'INVALID',
            isValid: false,
            issues: [{ field: 'canonicalId', severity: 'CRITICAL', message: 'Missing required identifier' }]
          };
        }
        return { status: 'VALID', isValid: true, issues: [] };
      default:
        return {
          status: 'NEEDS_REVIEW',
          isValid: true,
          issues: [{ field: 'entityType', severity: 'WARNING', message: `Unknown entityType: "${entityType}"` }]
        };
    }
  }
};

