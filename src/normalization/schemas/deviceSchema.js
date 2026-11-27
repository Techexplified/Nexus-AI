import { createCanonicalDevice } from './canonicalSchemas.js';

export const deviceSchema = {
  entityType: 'DEVICE',
  create: createCanonicalDevice,
  validate(dev) {
    const errors = [];
    if (!dev.tenantId) errors.push('Missing tenantId');
    if (!dev.canonicalId) errors.push('Missing canonicalId');
    if (!dev.deviceIdentity?.serialNumber && !dev.deviceIdentity?.hardwareUuid && !dev.deviceIdentity?.externalDeviceId) {
      errors.push('Device must have serialNumber, hardwareUuid, or externalDeviceId');
    }
    return {
      isValid: errors.length === 0,
      errors
    };
  }
};

