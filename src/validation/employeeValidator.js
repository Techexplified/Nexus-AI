export const employeeValidator = {
  validate(emp) {
    const issues = [];
    let status = 'VALID';

    // 1. Mandatory Identifier Checks
    if (!emp.tenantId) {
      issues.push({ field: 'tenantId', severity: 'CRITICAL', message: 'Missing tenantId' });
      status = 'INVALID';
    }
    if (!emp.canonicalId) {
      issues.push({ field: 'canonicalId', severity: 'CRITICAL', message: 'Missing canonicalId' });
      status = 'INVALID';
    }

    // 2. Identity Completeness
    const identity = emp.identity || {};
    if (!identity.fullName && !identity.primaryEmail && !identity.employeeId) {
      issues.push({ field: 'identity', severity: 'CRITICAL', message: 'Employee has no identifiable name, email, or employee number' });
      status = 'INVALID';
    } else if (!identity.fullName || !identity.primaryEmail) {
      issues.push({ field: 'identity', severity: 'WARNING', message: 'Incomplete identity profile (missing full name or work email)' });
      if (status !== 'INVALID') status = 'INCOMPLETE';
    }

    // 3. Email Format Validation
    if (identity.primaryEmail) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(identity.primaryEmail)) {
        issues.push({ field: 'identity.primaryEmail', severity: 'ERROR', message: `Invalid work email format: "${identity.primaryEmail}"` });
        status = 'INVALID';
      }
    }

    // 4. Employment Status Check
    const employment = emp.employment || {};
    const allowedStatuses = ['ACTIVE', 'TERMINATED', 'INACTIVE', 'LEAVE', 'SUSPENDED'];
    if (employment.employmentStatus && !allowedStatuses.includes(employment.employmentStatus)) {
      issues.push({ field: 'employment.employmentStatus', severity: 'WARNING', message: `Unrecognized employment status: "${employment.employmentStatus}"` });
      if (status !== 'INVALID') status = 'NEEDS_REVIEW';
    }

    // 5. Source References Check
    if (!Array.isArray(emp.sourceReferences) || emp.sourceReferences.length === 0) {
      issues.push({ field: 'sourceReferences', severity: 'WARNING', message: 'Missing source provenance reference' });
      if (status === 'VALID') status = 'NEEDS_REVIEW';
    }

    return {
      status,
      isValid: status === 'VALID' || status === 'INCOMPLETE',
      issues
    };
  }
};

