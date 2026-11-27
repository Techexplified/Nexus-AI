export const serviceRecordValidator = {
  validate(rec) {
    const issues = [];
    let status = 'VALID';

    if (!rec.tenantId) {
      issues.push({ field: 'tenantId', severity: 'CRITICAL', message: 'Missing tenantId' });
      status = 'INVALID';
    }
    if (!rec.canonicalId) {
      issues.push({ field: 'canonicalId', severity: 'CRITICAL', message: 'Missing canonicalId' });
      status = 'INVALID';
    }
    if (!rec.issueKey && !rec.issueId) {
      issues.push({ field: 'issueIdentity', severity: 'CRITICAL', message: 'Service record missing issue key and ID' });
      status = 'INVALID';
    }
    if (!rec.summary) {
      issues.push({ field: 'summary', severity: 'WARNING', message: 'Service record missing summary' });
      if (status === 'VALID') status = 'INCOMPLETE';
    }

    return {
      status,
      isValid: status === 'VALID' || status === 'INCOMPLETE',
      issues
    };
  }
};

