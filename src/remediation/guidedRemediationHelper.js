/**
 * Nexus AI - Guided Manual Remediation Helper
 * Provides prescriptive, step-by-step external instructions and console links
 * for read-only enterprise integrations.
 */

export const guidedRemediationHelper = {
  /**
   * Generate step-by-step manual remediation instructions for an exception
   */
  getInstructions(exception = {}) {
    const ruleId = exception.ruleId || exception.rule_id || '';
    const title = exception.title || '';
    const entity = exception.canonicalEntityId || exception.canonical_entity_id || 'Entity';
    const emailMatch = title.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    const targetEmail = emailMatch ? emailMatch[1] : (exception.primaryEmail || 'user@company.com');

    switch (ruleId) {
      case 'EMP-001':
        return {
          title: 'Manual Access Revocation & Account Suspension',
          summary: `Deactivate corporate Google Cloud Identity account for terminated worker ${entity}.`,
          affectedSystem: 'Google Cloud Identity / Workspace',
          consoleUrl: 'https://admin.google.com/ac/users',
          consoleName: 'Google Workspace Admin Console',
          steps: [
            {
              step: 1,
              title: 'Open Google Admin Console',
              desc: 'Sign in to Google Workspace Admin Console using administrative credentials.',
              actionUrl: 'https://admin.google.com/ac/users'
            },
            {
              step: 2,
              title: 'Locate Terminated User',
              desc: `Search for user account "${targetEmail}". Confirm employment termination date matches BambooHR record.`
            },
            {
              step: 3,
              title: 'Suspend Account & Reset Sign-in Cookies',
              desc: 'Select "More options" > "Suspend user". Click "Reset sign-in cookies" to immediately terminate active web and mobile sessions.'
            },
            {
              step: 4,
              title: 'Revoke Application & OAuth Tokens',
              desc: 'Navigate to "Security" tab on user profile. Click "Revoke third-party app tokens" and "Delete 2-Step Verification backup codes".'
            },
            {
              step: 5,
              title: 'Report Task Complete in Nexus AI',
              desc: 'Return to this Remediation Plan, mark task as "Manually Completed", and trigger verification.'
            }
          ]
        };

      case 'EMP-002':
        return {
          title: 'Manual Google Cloud Identity Provisioning',
          summary: `Provision corporate digital identity for active BambooHR employee ${entity}.`,
          affectedSystem: 'Google Cloud Identity / Workspace',
          consoleUrl: 'https://admin.google.com/ac/users/new',
          consoleName: 'Google Workspace Admin Console',
          steps: [
            {
              step: 1,
              title: 'Open User Provisioning in Google Admin',
              desc: 'Open Google Workspace Admin Console > Directory > Users > Add new user.',
              actionUrl: 'https://admin.google.com/ac/users/new'
            },
            {
              step: 2,
              title: 'Enter Authoritative Employee Details',
              desc: `Enter First and Last Name for "${entity}". Set Primary Email to authoritative corporate format (e.g. "${targetEmail}").`
            },
            {
              step: 3,
              title: 'Assign Organizational Unit & Licenses',
              desc: 'Select the department Organizational Unit matching BambooHR. Assign standard employee Google Workspace license.'
            },
            {
              step: 4,
              title: 'Generate Temporary Password',
              desc: 'Select "Require password change at next sign-in" and securely deliver credentials via HR onboarding channel.'
            },
            {
              step: 5,
              title: 'Sync Directory & Verify in Nexus AI',
              desc: 'In Nexus AI Connections, click "Sync" on Google Cloud Identity to ingest fresh user data, then run independent verification.'
            }
          ]
        };

      case 'DEV-001':
      case 'DEV-008':
        return {
          title: 'Device Custodian Alignment',
          summary: `Realign assigned hardware custodian between Miradore MDM and Jira Assets CMDB for ${entity}.`,
          affectedSystem: 'Miradore MDM & Jira Assets',
          consoleUrl: 'https://online.miradore.com',
          consoleName: 'Miradore MDM Management Console',
          steps: [
            {
              step: 1,
              title: 'Inspect Device in Miradore MDM',
              desc: `Open Miradore MDM Console. Search for device hardware record "${entity}". Check currently assigned user.`
            },
            {
              step: 2,
              title: 'Verify Authoritative Custodian',
              desc: 'Cross-reference BambooHR hardware asset record to confirm who currently holds physical custody of the laptop.'
            },
            {
              step: 3,
              title: 'Update Device Assignment',
              desc: 'In Miradore, select device > Actions > "Assign user". Set assigned user to the verified employee.'
            },
            {
              step: 4,
              title: 'Synchronize Jira Assets Record',
              desc: 'Open Jira Assets object for this hardware asset and set Owner/Custodian attribute to match.'
            },
            {
              step: 5,
              title: 'Confirm and Verify in Nexus AI',
              desc: 'Mark task as manually completed with notes on verified serial number and custodian.'
            }
          ]
        };

      case 'DEV-002':
        return {
          title: 'Register Missing Managed Endpoint in Jira Assets',
          summary: `Create registered CMDB Asset Object for unmanaged or unregistered endpoint ${entity}.`,
          affectedSystem: 'Jira Service Management Assets (Insight)',
          consoleUrl: 'https://your-domain.atlassian.net/jira/assets',
          consoleName: 'Jira Assets CMDB',
          steps: [
            {
              step: 1,
              title: 'Open Jira Assets Object Schema',
              desc: 'Navigate to Jira Assets > Hardware Schema > Laptops / Workstations object type.'
            },
            {
              step: 2,
              title: 'Create Asset Object',
              desc: `Create new object. Enter Serial Number, Model, and OS discovered by Miradore MDM for "${entity}".`
            },
            {
              step: 3,
              title: 'Set Lifecycle & Owner Attributes',
              desc: 'Set Status to "In Use" and assign Owner to the enrolled user email.'
            },
            {
              step: 4,
              title: 'Save Object & Link Issue',
              desc: 'Save the asset object. Paste the asset key into the remediation completion notes.'
            }
          ]
        };

      case 'DEV-006':
        return {
          title: 'Hardware Asset Recovery from Terminated Employee',
          summary: `Initiate device lock, remote wipe or physical recovery for asset held by departed personnel ${entity}.`,
          affectedSystem: 'Miradore MDM & Asset Logistics',
          consoleUrl: 'https://online.miradore.com',
          consoleName: 'Miradore MDM Console',
          steps: [
            {
              step: 1,
              title: 'Remote Lock Endpoint',
              desc: 'In Miradore MDM, locate the laptop and send a "Remote Lock" command with HR return instructions message.'
            },
            {
              step: 2,
              title: 'Dispatch Return Logistics Kit',
              desc: 'Generate prepaid return shipping label and kit for former employee home address.'
            },
            {
              step: 3,
              title: 'Track Delivery in Linked JSM Ticket',
              desc: 'Add tracking number to the linked Jira Service Management offboarding hardware recovery ticket.'
            },
            {
              step: 4,
              title: 'Confirm Hardware Receipt & Wipe',
              desc: 'Once hardware is received at IT depot, execute full cryptographic wipe and mark device Available in inventory.'
            }
          ]
        };

      case 'EMP-008':
        return {
          title: 'Hardware Provisioning & Assignment',
          summary: `Assign managed endpoint in Miradore MDM or link hardware asset in Jira Assets for ${entity}.`,
          affectedSystem: 'Miradore MDM & Jira Assets',
          consoleUrl: 'https://online.miradore.com',
          consoleName: 'Miradore MDM Console',
          steps: [
            {
              step: 1,
              title: 'Verify Employee Hardware Need',
              desc: `Confirm employee "${entity}" role and hardware provisioning requirements from BambooHR.`
            },
            {
              step: 2,
              title: 'Assign Hardware in Miradore MDM',
              desc: 'Enroll endpoint or assign existing hardware to employee corporate email in Miradore MDM console.'
            },
            {
              step: 3,
              title: 'Register & Verify in Nexus AI',
              desc: 'Update Jira Assets record, document completion notes, and trigger independent verification.'
            }
          ]
        };

      case 'EMP-003':
      case 'EMP-004':
        return {
          title: 'Directory Attribute Alignment',
          summary: `Align directory title or department for ${entity} with authoritative BambooHR profile.`,
          affectedSystem: 'Google Cloud Identity / Workspace',
          consoleUrl: 'https://admin.google.com/ac/users',
          consoleName: 'Google Workspace Admin Console',
          steps: [
            {
              step: 1,
              title: 'Check Authoritative HR Value',
              desc: `Review the authoritative department or title for "${entity}" recorded in BambooHR.`
            },
            {
              step: 2,
              title: 'Update Google Workspace Directory',
              desc: 'In Google Admin > Users, edit employee profile and update department/title or organizational unit.'
            },
            {
              step: 3,
              title: 'Run Verification in Nexus AI',
              desc: 'Mark task complete with update confirmation and run independent verification.'
            }
          ]
        };

      default:
        return {
          title: 'Corrective Remediation Action',
          summary: `Perform authoritative reconciliation adjustment for ${title || entity}.`,
          affectedSystem: 'Connected Enterprise Systems',
          consoleUrl: null,
          consoleName: null,
          steps: [
            {
              step: 1,
              title: 'Review Evidence Discrepancy',
              desc: 'Review the side-by-side evidence attributes in the Related Exception section.'
            },
            {
              step: 2,
              title: 'Apply Authoritative Value Outside Nexus AI',
              desc: 'Open the affected administrative console and update the dissenting record to align with authoritative source.'
            },
            {
              step: 3,
              title: 'Mark Completed & Verify',
              desc: 'Document completion notes and run verification to confirm reconciliation.'
            }
          ]
        };
    }
  }
};

