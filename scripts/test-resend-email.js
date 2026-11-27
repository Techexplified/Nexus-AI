import dotenv from 'dotenv';
dotenv.config();

import { emailNotificationService } from '../src/services/emailNotificationService.js';

async function main() {
  console.log('----------------------------------------------------');
  console.log('Nexus AI - Sending Governance Incident Alert via Resend');
  console.log('----------------------------------------------------');
  console.log('Recipient: yashsaxena7668@gmail.com');
  console.log('From:', process.env.RESEND_FROM_EMAIL);

  const sampleConflicts = [
    {
      severity: 'CRITICAL',
      title: 'Active Google Workspace Account Retained for Terminated Employee (Jordan Lee)',
      riskScore: 95
    },
    {
      severity: 'HIGH',
      title: 'Orphan Device Custodian: Acer Nitro AN515-58 Assigned to Unverified Non-HR User',
      riskScore: 78
    },
    {
      severity: 'HIGH',
      title: 'CMDB Asset Discrepancy: MacBook Pro 16" (Serial C02G...) Missing from Miradore MDM',
      riskScore: 74
    }
  ];

  const alertResult = await emailNotificationService.sendReconciliationAlert({
    adminEmail: 'yashsaxena7668@gmail.com',
    conflicts: sampleConflicts,
    totalActive: sampleConflicts.length,
    runType: 'CROSS-SYSTEM RECONCILIATION'
  });

  console.log('Alert Result:', JSON.stringify(alertResult, null, 2));

  if (alertResult.success) {
    console.log('SUCCESS: Governance alert email delivered! ID:', alertResult.id);
  } else {
    console.error('FAILED to deliver governance alert:', alertResult.error);
  }
}

main().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
