export const identityValidator = {
  validate(ident) {
    const issues = [];
    let status = 'VALID';

    if (!ident.tenantId) {
      issues.push({ field: 'tenantId', severity: 'CRITICAL', message: 'Missing tenantId' });
      status = 'INVALID';
    }
    if (!ident.canonicalId) {
      issues.push({ field: 'canonicalId', severity: 'CRITICAL', message: 'Missing canonicalId' });
      status = 'INVALID';
    }
    if (!ident.externalUserId && !ident.email) {
      issues.push({ field: 'identity', severity: 'CRITICAL', message: 'Digital identity missing external user ID and email' });
      status = 'INVALID';
    }

    if (ident.email) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(ident.email)) {
        issues.push({ field: 'email', severity: 'ERROR', message: `Invalid email format: "${ident.email}"` });
        status = 'INVALID';
      }
    }

    if (!ident.accountStatus) {
      issues.push({ field: 'accountStatus', severity: 'WARNING', message: 'Account status not specified' });
      if (status === 'VALID') status = 'INCOMPLETE';
    }

    return {
      status,
      isValid: status === 'VALID' || status === 'INCOMPLETE',
      issues
    };
  }
};

