import { createCanonicalEmployee } from './canonicalSchemas.js';

export const employeeSchema = {
  entityType: 'EMPLOYEE',
  create: createCanonicalEmployee,
  validate(emp) {
    const errors = [];
    if (!emp.tenantId) errors.push('Missing tenantId');
    if (!emp.canonicalId) errors.push('Missing canonicalId');
    if (!emp.identity?.fullName && !emp.identity?.primaryEmail && !emp.identity?.employeeId) {
      errors.push('Employee must have at least fullName, primaryEmail, or employeeId');
    }
    return {
      isValid: errors.length === 0,
      errors
    };
  }
};

