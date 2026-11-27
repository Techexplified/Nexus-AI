import { createCanonicalDevice } from '../schemas/canonicalSchemas.js';
import { 
  normalizeSerialNumber, 
  normalizeDeviceName, 
  normalizeEmail, 
  normalizePlatformAndOs, 
  normalizeComplianceState 
} from '../../services/normalizationService.js';

export const miradoreMapper = {
  sourceSystem: 'MIRADORE',

  /**
   * Maps a raw Miradore device record into a Canonical Device entity
   */
  mapToCanonical(rawPayload = {}, tenantId = 'default-tenant') {
    const raw = rawPayload.rawPayload || rawPayload.raw_data || rawPayload;
    const invDevice = raw.InvDevice || {};
    const extId = String(raw.id || raw.source_record_id || raw.ID || invDevice.SerialNumber || raw.serial_number || raw.SerialNumber || 'unknown');

    const rawSerial = invDevice.SerialNumber || raw.serial_number || raw.SerialNumber || raw.serialNumber || raw.serial || null;
    const cleanSerial = normalizeSerialNumber(rawSerial);
    const hostname = normalizeDeviceName(raw.device_name || raw.DeviceName || raw.name || (cleanSerial ? `Miradore-${cleanSerial}` : `Miradore-${extId}`));

    const rawOs = raw.OperatingSystem || raw.operating_system || raw.platform || '';
    const rawModel = invDevice.Model || raw.model || raw.Model || '';
    const { platform, osName, osVersion: parsedOsVersion } = normalizePlatformAndOs(rawOs, '', rawModel);
    const osVersion = (typeof rawOs === 'object' && rawOs !== null ? (rawOs.Version || rawOs.version) : null) || raw.os_version || raw.OSVersion || parsedOsVersion || null;

    const manufacturer = invDevice.Manufacturer || raw.manufacturer || raw.Manufacturer || (platform === 'MACOS' || platform === 'IOS' ? 'Apple' : 'Generic');
    const model = rawModel || null;
    const hardwareUuid = invDevice.IMEI || raw.hardware_uuid || raw.HardwareUUID || raw.imei || null;

    const assignedUserEmail = normalizeEmail(
      raw.User?.Email ||
      raw.UserEmail ||
      raw.assigned_user_email ||
      (typeof raw.User === 'string' ? raw.User : '') ||
      raw.assigned_user ||
      ''
    );

    const statusStr = raw.status || raw.Status || 'Active';
    const complianceStatus = normalizeComplianceState(statusStr);
    const enrollmentStatus = raw.online_status || raw.OnlineStatus || 'ENROLLED';
    const lastCheckIn = raw.last_report_date || invDevice.ReportDate || raw.fetched_at || new Date().toISOString();

    const canonicalId = `dev-miradore-${tenantId}-${cleanSerial || extId}`;

    const canonical = createCanonicalDevice({
      canonicalId,
      tenantId,
      deviceIdentity: {
        hostname,
        serialNumber: rawSerial,
        cleanSerialNumber: cleanSerial,
        hardwareUuid,
        manufacturer,
        model,
        externalDeviceId: extId
      },
      operatingSystem: {
        name: platform,
        version: osVersion,
        architecture: raw.architecture || null
      },
      management: {
        enrollmentStatus,
        complianceStatus,
        lastCheckIn,
        managementProvider: 'MIRADORE'
      },
      assignedEmployeeId: assignedUserEmail,
      sourceReferences: [
        {
          sourceSystem: this.sourceSystem,
          externalId: extId,
          sourceTable: 'source_miradore_devices',
          retrievedAt: new Date().toISOString(),
          attributeSnapshot: {
            serialNumber: cleanSerial,
            hostname,
            platform,
            complianceStatus,
            assignedUserEmail
          }
        }
      ]
    });

    return canonical;
  }
};
