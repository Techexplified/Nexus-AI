/**
 * Nexus AI — Multi-Tenant Email Notification Service (Resend API)
 * Sends administrative alerts and scheduled Weekly/Daily/Hourly digests to
 * each Jira workspace's authenticated administrator email via Resend HTTP API.
 *
 * Production setup (one-time for app publisher — customers need ZERO setup):
 *   1. Verify your sender domain (e.g. explified.com or atlassian.explified.com) at https://resend.com/domains
 *   2. Set Forge variables:
 *        forge variables set --encrypt RESEND_API_KEY re_...
 *        forge variables set RESEND_FROM_EMAIL "Nexus AI <alerts@atlassian.explified.com>"
 */
import api from '@forge/api';

const RESEND_API_URL = 'https://api.resend.com/emails';

async function httpFetch(url, options) {
  if (api && typeof api.fetch === 'function') {
    return api.fetch(url, options);
  }
  return globalThis.fetch(url, options);
}

function normalizeFromAddress(raw) {
  const cleaned = String(raw || '').trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return 'Nexus AI <alerts@atlassian.explified.com>';
  // Lowercase the email domain part (e.g., alerts@Atlassian.explified.com -> alerts@atlassian.explified.com)
  const angleMatch = cleaned.match(/^(.*?)<([^>]+)>$/);
  if (angleMatch) {
    const display = angleMatch[1].trim();
    const email = angleMatch[2].trim();
    const atIdx = email.lastIndexOf('@');
    const normEmail = atIdx > 0 ? `${email.slice(0, atIdx)}@${email.slice(atIdx + 1).toLowerCase()}` : email.toLowerCase();
    return display ? `${display} <${normEmail}>` : normEmail;
  }
  const atIdx = cleaned.lastIndexOf('@');
  return atIdx > 0 ? `${cleaned.slice(0, atIdx)}@${cleaned.slice(atIdx + 1).toLowerCase()}` : cleaned;
}

function getResendConfig() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const hasCustomFrom = Boolean((process.env.RESEND_FROM_EMAIL || '').trim());
  const from = normalizeFromAddress(process.env.RESEND_FROM_EMAIL);
  return { apiKey, from, hasCustomFrom };
}

function normalizeRecipients(to) {
  const list = Array.isArray(to) ? to : [to];
  const unique = new Set();
  for (const item of list) {
    if (typeof item === 'string') {
      const parts = item.split(',').map(s => s.trim()).filter(s => s.includes('@'));
      for (const p of parts) unique.add(p);
    }
  }
  return Array.from(unique);
}

async function dispatchResendRequest(apiKey, payload) {
  const response = await httpFetch(RESEND_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (e) {
    json = { raw: text };
  }

  return { ok: response.ok, status: response.status, data: json };
}

export const emailNotificationService = {
  /**
   * Send an email via Resend API to the specified tenant administrator recipient(s).
   */
  async sendEmail({ to, subject, html, text, replyTo = null }) {
    const { apiKey, from } = getResendConfig();
    if (!apiKey) {
      return {
        success: false,
        error: 'RESEND_API_KEY is not configured. Run: forge variables set --encrypt RESEND_API_KEY <your-key>'
      };
    }

    const recipients = normalizeRecipients(to);
    if (recipients.length === 0) {
      return {
        success: false,
        error: 'No valid administrator email address found. Enter an admin email in Settings → Notifications.'
      };
    }

    const payload = {
      from,
      to: recipients,
      subject,
      html,
      text: text || subject
    };
    if (replyTo) payload.reply_to = replyTo;

    try {
      const result = await dispatchResendRequest(apiKey, payload);

      if (!result.ok) {
        const msg = result.data?.message || result.data?.error || `Resend API returned HTTP ${result.status}`;
        return {
          success: false,
          status: result.status,
          from,
          to: recipients,
          error: msg
        };
      }

      return {
        success: true,
        id: result.data?.id || null,
        from,
        to: recipients
      };
    } catch (err) {
      return {
        success: false,
        error: err.message || 'Failed to reach Resend API'
      };
    }
  },

  /**
   * Send a test notification email from Settings -> Notifications to the workspace admin
   */
  async sendTestNotification({ adminEmail, adminName = 'Administrator', digestFrequency = 'weekly' } = {}) {
    const recipients = normalizeRecipients(adminEmail);
    const nowStr = new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
    const subject = 'Nexus AI — Administrator Email Notifications Confirmed';
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; background: #ffffff; border: 1px solid #dcdfe4; border-radius: 8px; color: #172b4d;">
        <div style="margin-bottom: 16px;">
          <span style="background: #0c66e4; color: #fff; font-weight: 700; padding: 5px 10px; border-radius: 6px; font-size: 12px; letter-spacing: 0.03em;">NEXUS AI</span>
          <span style="font-size: 12px; color: #626f86; margin-left: 8px;">Enterprise IT Reconciliation &amp; Governance</span>
        </div>
        <h2 style="margin: 0 0 10px 0; font-size: 18px; color: #172b4d;">Admin Email Alerts Are Active</h2>
        <p style="margin: 0 0 14px 0; font-size: 13.5px; line-height: 1.55; color: #44546f;">
          Hello ${adminName}, this confirms that Nexus AI is delivering governance alerts and scheduled summaries directly to your Jira administrator inbox.
        </p>
        <div style="background: #f7f8f9; border: 1px solid #dcdfe4; border-radius: 6px; padding: 12px 14px; font-size: 12.5px; margin-bottom: 16px;">
          <div><strong>Recipient:</strong> ${recipients.join(', ')}</div>
          <div style="margin-top: 4px;"><strong>Digest Schedule:</strong> ${digestFrequency}</div>
          <div style="margin-top: 4px;"><strong>Sent At:</strong> ${nowStr}</div>
        </div>
        <p style="margin: 0; font-size: 11.5px; color: #626f86;">
          You can adjust alert triggers or switch between Weekly, Daily, Hourly, or Real-time email delivery anytime in Nexus AI → Settings → Notifications.
        </p>
      </div>
    `;
    const text = `Nexus AI Admin Email Alerts Are Active.\nRecipient: ${recipients.join(', ')}\nDigest Schedule: ${digestFrequency}\nSent At: ${nowStr}`;

    return this.sendEmail({ to: recipients, subject, html, text });
  },

  /**
   * Send a Weekly (or Daily/Hourly) Executive Summary Digest to the workspace administrator
   */
  async sendWeeklyAdminDigest({
    adminEmail,
    adminName = 'Administrator',
    digestLabel = 'Weekly',
    metrics = {},
    topConflicts = [],
    remediationSummary = {},
    connectorStates = {}
  } = {}) {
    const recipients = normalizeRecipients(adminEmail);
    const totalActive = metrics.totalActiveConflicts ?? topConflicts.length ?? 0;
    const criticalCount = metrics.bySeverity?.CRITICAL ?? topConflicts.filter(c => String(c.severity || '').toUpperCase() === 'CRITICAL').length;
    const highCount = metrics.bySeverity?.HIGH ?? topConflicts.filter(c => String(c.severity || '').toUpperCase() === 'HIGH').length;
    const mediumCount = metrics.bySeverity?.MEDIUM ?? topConflicts.filter(c => String(c.severity || '').toUpperCase() === 'MEDIUM').length;
    const openRemediation = remediationSummary.openCount ?? 0;
    const resolvedCount = remediationSummary.verifiedCount ?? metrics.resolvedCount ?? 0;
    const dateRange = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

    const subject = `Nexus AI ${digestLabel} Admin Report — ${totalActive} Open Exceptions (${criticalCount} Critical, ${highCount} High)`;

    const topRowsHtml = topConflicts.length > 0
      ? topConflicts.slice(0, 8).map(c => `
          <tr>
            <td style="padding: 8px 10px; border-bottom: 1px solid #ebecf0; font-weight: 600; color: ${
              String(c.severity || '').toUpperCase() === 'CRITICAL' ? '#ae2a19' :
              String(c.severity || '').toUpperCase() === 'HIGH' ? '#974f0c' : '#0055cc'
            };">${c.severity || 'MEDIUM'}</td>
            <td style="padding: 8px 10px; border-bottom: 1px solid #ebecf0; color: #172b4d;">${c.title || 'Cross-system discrepancy'}</td>
            <td style="padding: 8px 10px; border-bottom: 1px solid #ebecf0; color: #44546f; text-align: right; font-weight: 600;">${c.riskScore ?? '—'}</td>
          </tr>`).join('')
      : `<tr><td colspan="3" style="padding: 14px; text-align: center; color: #216e4e;">All connected systems are clean — zero open exceptions!</td></tr>`;

    const connEntries = Object.entries(connectorStates || {});
    const connectorHtml = connEntries.length > 0
      ? connEntries.map(([id, st]) => `<li style="margin-bottom: 4px;"><strong>${id}</strong>: ${st.recordCount || 0} records · Last synced ${st.lastSync || 'Never'}</li>`).join('')
      : '<li>Connected sources synced per your Connections schedule.</li>';

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; padding: 24px; background: #ffffff; border: 1px solid #dcdfe4; border-radius: 8px; color: #172b4d;">
        <div style="margin-bottom: 16px;">
          <span style="background: #0c66e4; color: #fff; font-weight: 700; padding: 5px 10px; border-radius: 6px; font-size: 12px;">NEXUS AI</span>
          <span style="font-size: 12px; color: #626f86; margin-left: 8px;">${digestLabel} Administrator Summary · ${dateRange}</span>
        </div>

        <h2 style="margin: 0 0 8px 0; font-size: 19px; color: #172b4d;">Hello ${adminName}, here is your ${digestLabel.toLowerCase()} IT governance digest</h2>
        <p style="margin: 0 0 18px 0; font-size: 13px; color: #44546f; line-height: 1.5;">
          Summary of active cross-system inconsistencies across BambooHR, Google Cloud Identity, Miradore MDM, Jira Assets, and JSM.
        </p>

        <table style="width: 100%; border-collapse: separate; border-spacing: 8px 0; margin: 0 -8px 18px -8px;">
          <tr>
            <td style="background: #f7f8f9; border: 1px solid #dcdfe4; border-radius: 6px; padding: 12px; text-align: center;">
              <div style="font-size: 11px; color: #626f86; text-transform: uppercase; font-weight: 600;">Open Exceptions</div>
              <div style="font-size: 22px; font-weight: 700; color: #172b4d; margin-top: 4px;">${totalActive}</div>
            </td>
            <td style="background: #ffeceb; border: 1px solid #ffd5d2; border-radius: 6px; padding: 12px; text-align: center;">
              <div style="font-size: 11px; color: #ae2a19; text-transform: uppercase; font-weight: 600;">Critical &amp; High</div>
              <div style="font-size: 22px; font-weight: 700; color: #ae2a19; margin-top: 4px;">${criticalCount + highCount}</div>
            </td>
            <td style="background: #e9f2ff; border: 1px solid #cce0ff; border-radius: 6px; padding: 12px; text-align: center;">
              <div style="font-size: 11px; color: #0055cc; text-transform: uppercase; font-weight: 600;">In Remediation</div>
              <div style="font-size: 22px; font-weight: 700; color: #0055cc; margin-top: 4px;">${openRemediation}</div>
            </td>
            <td style="background: #dcfff1; border: 1px solid #baf3db; border-radius: 6px; padding: 12px; text-align: center;">
              <div style="font-size: 11px; color: #216e4e; text-transform: uppercase; font-weight: 600;">Resolved</div>
              <div style="font-size: 22px; font-weight: 700; color: #216e4e; margin-top: 4px;">${resolvedCount}</div>
            </td>
          </tr>
        </table>

        <h3 style="margin: 0 0 8px 0; font-size: 13.5px; color: #172b4d;">Top Priority Open Exceptions (Sorted by Severity &amp; Risk Score)</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 12.5px; margin-bottom: 18px; border: 1px solid #ebecf0;">
          <thead>
            <tr style="background: #f4f5f7; text-align: left;">
              <th style="padding: 8px 10px; border-bottom: 1px solid #dcdfe4;">Severity</th>
              <th style="padding: 8px 10px; border-bottom: 1px solid #dcdfe4;">Exception</th>
              <th style="padding: 8px 10px; border-bottom: 1px solid #dcdfe4; text-align: right;">Risk Score</th>
            </tr>
          </thead>
          <tbody>${topRowsHtml}</tbody>
        </table>

        <div style="background: #f7f8f9; border: 1px solid #dcdfe4; border-radius: 6px; padding: 12px 14px; font-size: 12px; color: #44546f; margin-bottom: 16px;">
          <div style="font-weight: 600; color: #172b4d; margin-bottom: 6px;">Connected Systems Sync Status</div>
          <ul style="margin: 0; padding-left: 18px;">${connectorHtml}</ul>
        </div>

        <p style="margin: 0; font-size: 11.5px; color: #626f86;">
          Severity breakdown: ${criticalCount} Critical · ${highCount} High · ${mediumCount} Medium. Open Nexus AI in Jira to review evidence, assign owners, or initiate remediation.
        </p>
      </div>
    `;

    const text = `Nexus AI ${digestLabel} Admin Report (${dateRange})\nOpen Exceptions: ${totalActive} (Critical: ${criticalCount}, High: ${highCount}, Medium: ${mediumCount})\nIn Remediation: ${openRemediation} | Resolved: ${resolvedCount}`;

    return this.sendEmail({ to: recipients, subject, html, text });
  },

  /**
   * Send an immediate alert email when Critical/High discrepancies are detected
   */
  async sendReconciliationAlert({ adminEmail, conflicts = [], totalActive = 0, runType = 'MANUAL' } = {}) {
    const highPriority = conflicts.filter(c =>
      ['CRITICAL', 'HIGH'].includes(String(c.severity || '').toUpperCase())
    );
    if (highPriority.length === 0) return { success: true, skipped: true };

    const recipients = normalizeRecipients(adminEmail);
    if (recipients.length === 0) return { success: false, skipped: true, error: 'No admin email configured.' };

    const topItems = highPriority.slice(0, 8);
    const subject = `Nexus AI Alert: ${highPriority.length} Critical/High Discrepancies Detected`;
    const rowsHtml = topItems
      .map(
        (c) => `
        <tr>
          <td style="padding: 8px; border-bottom: 1px solid #ebecf0; font-weight: 600; color: #172b4d;">${c.severity || 'HIGH'}</td>
          <td style="padding: 8px; border-bottom: 1px solid #ebecf0; color: #172b4d;">${c.title || 'Cross-system discrepancy'}</td>
          <td style="padding: 8px; border-bottom: 1px solid #ebecf0; color: #44546f;">${c.riskScore ?? '—'}</td>
        </tr>`
      )
      .join('');

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; padding: 24px; background: #ffffff; border: 1px solid #dcdfe4; border-radius: 8px; color: #172b4d;">
        <div style="background: #0c66e4; color: #fff; display: inline-block; font-weight: 700; padding: 5px 10px; border-radius: 6px; font-size: 12px; margin-bottom: 14px;">NEXUS AI ALERT</div>
        <h2 style="margin: 0 0 8px 0; font-size: 18px;">${highPriority.length} Critical/High Severity Discrepancies Found</h2>
        <p style="margin: 0 0 16px 0; font-size: 13px; color: #44546f;">
          Reconciliation run (${runType}) completed with <strong>${totalActive}</strong> total active conflicts across your connected enterprise systems.
        </p>
        <table style="width: 100%; border-collapse: collapse; font-size: 12.5px; margin-bottom: 16px;">
          <thead>
            <tr style="background: #f4f5f7; text-align: left;">
              <th style="padding: 8px; border-bottom: 1px solid #dcdfe4;">Severity</th>
              <th style="padding: 8px; border-bottom: 1px solid #dcdfe4;">Discrepancy</th>
              <th style="padding: 8px; border-bottom: 1px solid #dcdfe4;">Risk Score</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <p style="margin: 0; font-size: 11.5px; color: #626f86;">Open Nexus AI in Jira to review evidence and start remediation.</p>
      </div>
    `;

    return this.sendEmail({ to: recipients, subject, html });
  },

  /**
   * Send an immediate alert email when an automated verification gate fails against live systems
   */
  async sendVerificationFailureAlert({ adminEmail, adminName = 'Administrator', exceptionId, planId, failureReason, checks = [] } = {}) {
    const recipients = normalizeRecipients(adminEmail);
    if (recipients.length === 0) return { success: false, skipped: true, error: 'No admin email configured.' };

    const subject = `Nexus AI Alert: Verification Gate Failed for Exception ${exceptionId || planId || ''}`.trim();
    const checkRowsHtml = Array.isArray(checks) && checks.length > 0
      ? checks.map(chk => `
        <tr>
          <td style="padding: 8px; border-bottom: 1px solid #ebecf0; font-weight: 600; color: ${chk.passed ? '#216e4e' : '#ae2a19'};">
            ${chk.passed ? '✓ PASSED' : '✕ FAILED'}
          </td>
          <td style="padding: 8px; border-bottom: 1px solid #ebecf0; color: #172b4d;">${chk.description || chk.name || 'Verification Check'}</td>
          <td style="padding: 8px; border-bottom: 1px solid #ebecf0; color: #44546f;">${chk.details || chk.source || 'Live system query'}</td>
        </tr>
      `).join('')
      : `<tr><td colspan="3" style="padding: 10px; color: #ae2a19;">${failureReason || 'Automated verification check failed against live source records.'}</td></tr>`;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; padding: 24px; background: #ffffff; border: 1px solid #dcdfe4; border-radius: 8px; color: #172b4d;">
        <div style="background: #e34935; color: #fff; display: inline-block; font-weight: 700; padding: 5px 10px; border-radius: 6px; font-size: 12px; margin-bottom: 14px;">VERIFICATION GATE FAILED</div>
        <h2 style="margin: 0 0 8px 0; font-size: 18px; color: #172b4d;">Automated Verification Failed: ${exceptionId || 'Exception Check'}</h2>
        <p style="margin: 0 0 16px 0; font-size: 13px; color: #44546f; line-height: 1.5;">
          Hello ${adminName}, an automated verification attempt failed against live enterprise source systems. Discrepancies are still active and have not been resolved.
        </p>
        <div style="background: #fff0b3; border: 1px solid #ffe380; border-radius: 6px; padding: 12px; font-size: 12.5px; color: #172b4d; margin-bottom: 16px;">
          <strong>Reason:</strong> ${failureReason || 'Discrepant state detected across connected sources.'}
        </div>
        <table style="width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 16px;">
          <thead>
            <tr style="background: #f4f5f7; text-align: left;">
              <th style="padding: 8px; border-bottom: 1px solid #dcdfe4;">Status</th>
              <th style="padding: 8px; border-bottom: 1px solid #dcdfe4;">Requirement</th>
              <th style="padding: 8px; border-bottom: 1px solid #dcdfe4;">Observation</th>
            </tr>
          </thead>
          <tbody>${checkRowsHtml}</tbody>
        </table>
        <p style="margin: 0; font-size: 11.5px; color: #626f86;">Review the remediation plan in Nexus AI → Verification to resolve discrepancies.</p>
      </div>
    `;

    return this.sendEmail({ to: recipients, subject, html });
  },

  /**
   * Send an immediate alert email when an integration health degrades or token refresh fails
   */
  async sendIntegrationDegradationAlert({ adminEmail, adminName = 'Administrator', connectorId, connectorName, errorDetails, actionRequired } = {}) {
    const recipients = normalizeRecipients(adminEmail);
    if (recipients.length === 0) return { success: false, skipped: true, error: 'No admin email configured.' };

    const friendlyName = connectorName || connectorId || 'Enterprise Connector';
    const subject = `Nexus AI Alert: Integration Degraded (${friendlyName})`;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; padding: 24px; background: #ffffff; border: 1px solid #dcdfe4; border-radius: 8px; color: #172b4d;">
        <div style="background: #de350b; color: #fff; display: inline-block; font-weight: 700; padding: 5px 10px; border-radius: 6px; font-size: 12px; margin-bottom: 14px;">CONNECTOR HEALTH DEGRADED</div>
        <h2 style="margin: 0 0 8px 0; font-size: 18px; color: #172b4d;">Integration Failure Detected: ${friendlyName}</h2>
        <p style="margin: 0 0 16px 0; font-size: 13px; color: #44546f; line-height: 1.5;">
          Hello ${adminName}, Nexus AI encountered an error syncing with <strong>${friendlyName}</strong>. Automatic background reconciliation may be impaired until this connection is restored.
        </p>
        <div style="background: #ffebe6; border: 1px solid #ffbdad; border-radius: 6px; padding: 12px; font-size: 12.5px; color: #bf2600; margin-bottom: 16px;">
          <strong>Error Details:</strong> ${errorDetails || 'Token refresh failed or rate limit encountered.'}
        </div>
        <p style="margin: 0 0 12px 0; font-size: 12.5px; color: #172b4d;">
          <strong>Recommended Action:</strong> ${actionRequired || 'Navigate to Nexus AI → Integrations in Jira and re-authenticate or verify API credentials.'}
        </p>
        <p style="margin: 0; font-size: 11.5px; color: #626f86;">Nexus AI will automatically resume scheduled reconciliation once connectivity is restored.</p>
      </div>
    `;

    return this.sendEmail({ to: recipients, subject, html });
  },

  /**
   * Send an alert when a remediation task is approaching its SLA deadline
   */
  async sendSlaWarningAlert({ adminEmail, adminName = 'Administrator', taskTitle, planId, remainingTime = '2 hours', assignee = 'Unassigned' } = {}) {
    const recipients = normalizeRecipients(adminEmail);
    if (recipients.length === 0) return { success: false, skipped: true, error: 'No admin email configured.' };

    const subject = `Nexus AI SLA Warning: Remediation Task Approaching Deadline (${remainingTime} remaining)`;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; padding: 24px; background: #ffffff; border: 1px solid #dcdfe4; border-radius: 8px; color: #172b4d;">
        <div style="background: #ffab00; color: #172b4d; display: inline-block; font-weight: 700; padding: 5px 10px; border-radius: 6px; font-size: 12px; margin-bottom: 14px;">SLA WARNING</div>
        <h2 style="margin: 0 0 8px 0; font-size: 18px; color: #172b4d;">Remediation SLA Approaching Deadline</h2>
        <p style="margin: 0 0 16px 0; font-size: 13px; color: #44546f; line-height: 1.5;">
          Hello ${adminName}, a remediation task is within <strong>${remainingTime}</strong> of its compliance SLA deadline.
        </p>
        <div style="background: #f7f8f9; border: 1px solid #dcdfe4; border-radius: 6px; padding: 12px; font-size: 12.5px; color: #172b4d; margin-bottom: 16px;">
          <div><strong>Task:</strong> ${taskTitle || 'Remediation task'}</div>
          <div style="margin-top: 4px;"><strong>Plan ID:</strong> ${planId || 'N/A'}</div>
          <div style="margin-top: 4px;"><strong>Assignee:</strong> ${assignee}</div>
          <div style="margin-top: 4px;"><strong>Time Remaining:</strong> <span style="color: #de350b; font-weight: 600;">${remainingTime}</span></div>
        </div>
        <p style="margin: 0; font-size: 11.5px; color: #626f86;">Open Nexus AI → Remediation in Jira to review or update task status.</p>
      </div>
    `;

    return this.sendEmail({ to: recipients, subject, html });
  }
};
