export const deviceValidator = {
  validate(dev) {
    const issues = [];
    let status = 'VALID';

    if (!dev.tenantId) {
      issues.push({ field: 'tenantId', severity: 'CRITICAL', message: 'Missing tenantId' });
      status = 'INVALID';
    }
    if (!dev.canonicalId) {
      issues.push({ field: 'canonicalId', severity: 'CRITICAL', message: 'Missing canonicalId' });
      status = 'INVALID';
    }

    const dId = dev.deviceIdentity || {};
    if (!dId.serialNumber && !dId.hardwareUuid && !dId.externalDeviceId) {
      issues.push({ field: 'deviceIdentity', severity: 'CRITICAL', message: 'Device has no serial number, hardware UUID, or external device ID' });
      status = 'INVALID';
    } else if (!dId.serialNumber) {
      issues.push({ field: 'deviceIdentity.serialNumber', severity: 'WARNING', message: 'Device missing hardware serial number' });
      if (status === 'VALID') status = 'INCOMPLETE';
    }

    const os = dev.operatingSystem || {};
    if (!os.name) {
      issues.push({ field: 'operatingSystem.name', severity: 'WARNING', message: 'Missing operating system name' });
      if (status === 'VALID') status = 'INCOMPLETE';
    }

    return {
      status,
      isValid: status === 'VALID' || status === 'INCOMPLETE',
      issues
    };
  }
};

