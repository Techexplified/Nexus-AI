import { createCanonicalEmployee } from '../schemas/canonicalSchemas.js';
import { 
  normalizeEmail, 
  normalizeName, 
  normalizeDate, 
  normalizeEmploymentStatus 
} from '../../services/normalizationService.js';

export const bamboohrMapper = {
  sourceSystem: 'BAMBOOHR',

  /**
   * Maps a raw BambooHR employee record into a Canonical Employee entity
   */
  mapToCanonical(rawPayload = {}, tenantId = 'default-tenant') {
    const raw = rawPayload.rawPayload || rawPayload.raw_data || rawPayload;
    const extId = String(raw.id || raw.source_record_id || raw.employeeNumber || raw.employee_number || 'unknown');

    const firstName = normalizeName(raw.firstName || raw.first_name || '');
    const lastName = normalizeName(raw.lastName || raw.last_name || '');
    const fullName = normalizeName(raw.displayName || raw.display_name || `${firstName} ${lastName}`.trim());

    const primaryEmail = normalizeEmail(raw.workEmail || raw.work_email || raw.email || '');
    const secondaryEmail = normalizeEmail(raw.homeEmail || raw.personal_email || raw.personalEmail || '');

    const employeeId = raw.employeeNumber || raw.employee_number || raw.employeeId || extId;
    const department = raw.department || raw.department_name || raw.departmentName || null;
    const designation = raw.jobTitle || raw.job_title || raw.title || null;

    const termDate = normalizeDate(raw.terminationDate || raw.termination_date || null);
    const hireDate = normalizeDate(raw.hireDate || raw.hire_date || raw.joiningDate || null);

    const employmentStatus = normalizeEmploymentStatus(
      raw.employmentStatus || raw.employment_status || raw.status || 'Active',
      termDate
    );

    const employeeType = raw.employmentType || raw.employment_type || (raw.employmentHistoryStatus ? 'FULL_TIME' : 'FULL_TIME');
    const location = raw.location || raw.city || null;
    const country = raw.country || null;
    const businessUnit = raw.division || raw.businessUnit || null;

    const canonicalId = `emp-bamboo-${tenantId}-${extId}`;

    const canonical = createCanonicalEmployee({
      canonicalId,
      tenantId,
      identity: {
        employeeId,
        firstName: firstName || null,
        lastName: lastName || null,
        fullName: fullName || null,
        primaryEmail,
        secondaryEmail
      },
      employment: {
        department,
        designation,
        employmentStatus,
        joiningDate: hireDate,
        terminationDate: termDate,
        managerCanonicalId: raw.supervisorEId ? `emp-bamboo-${tenantId}-${raw.supervisorEId}` : null,
        employeeType
      },
      organization: {
        businessUnit,
        location,
        country
      },
      sourceReferences: [
        {
          sourceSystem: this.sourceSystem,
          externalId: extId,
          sourceTable: 'source_bamboo_employees',
          retrievedAt: new Date().toISOString(),
          attributeSnapshot: {
            employeeId,
            workEmail: primaryEmail,
            employmentStatus,
            department,
            designation
          }
        }
      ]
    });

    return canonical;
  }
};

