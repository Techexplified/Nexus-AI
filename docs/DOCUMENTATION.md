# Nexus AI Documentation

**Nexus AI** is an Atlassian Forge application for Jira Cloud that continuously reconciles employee, digital identity, managed device, CMDB asset, and service ticket records across enterprise systems to surface governance gaps, explain risks with evidence, and verify remediation.

---

## 1. Overview & Supported Integrations

Nexus AI connects to five systems:

| Integration | Data Reconciled | Authentication / Connection Method |
| --- | --- | --- |
| **BambooHR** | Employees, status, department, job title | OAuth 2.0 or Direct API Key + Company Subdomain |
| **Google Cloud Identity** | Users, groups, organizational units | OAuth 2.0 (Administrator Consent) |
| **Miradore MDM** | Managed endpoints, serial numbers, OS, assigned user | Miradore Site Name + API Key |
| **Jira Assets** | CMDB asset objects, ownership, lifecycle status | Live Forge Jira Assets REST API |
| **Jira Service Management (JSM)** | Service desk projects, tickets, remediation issues | Live Forge Jira & JSM REST API |

### Prerequisites
- A Jira Cloud site with administrator permissions to install and configure Forge apps.
- Admin credentials or API keys for the external integrations you choose to connect (BambooHR, Google Workspace/Cloud Identity, Miradore MDM).

---

## 2. Guided Onboarding & Connecting Data Sources

When Nexus AI is installed on a Jira Cloud site for the first time, it opens the **Welcome** screen:

1. Click **Start guided setup**.
2. All 5 integrations begin in the **Not connected** state.
3. Click **Connect** next to any system you want to enable:
   - **BambooHR**: Enter your company subdomain (e.g. `yourcompany`) and authorize via OAuth 2.0 or enter a BambooHR API key.
   - **Google Cloud Identity**: Click **Connect** and complete Google Administrator OAuth 2.0 consent.
   - **Miradore MDM**: Enter your Miradore Site Name and API Key, then click **Save & Connect**.
   - **Jira Assets** & **Jira Service Management**: Click **Connect** to verify live Jira Cloud API access on your site.
4. Click **Review permissions** on any integration row to inspect required read/write scopes.
5. Click **Complete setup and open Nexus AI** to enter the workspace dashboard.

> You can add, test, or disconnect integrations at any time from **Configuration → Integrations**.

---

## 3. Syncing & Cross-System Reconciliation

Nexus AI only syncs and reconciles systems that are actively connected on your Jira site.

1. Open **Workspace → Reconciliation** or **Configuration → Integrations**.
2. Click **Sync & Reconcile** to pull live records from connected systems, normalize them, and run cross-system conflict rules.
3. Configure automatic sync frequency (such as **Hourly** or **Manual**) using the schedule settings on the **Integrations** page.
4. Review:
   - **Records reconciled** and **Conflicts detected**
   - **Recent sync history** (timestamps, record counts, and status)
   - **Conflicting records** summary

---

## 4. Exception Center & AI Analysis

Open **Workspace → Exception Center** to review prioritized inconsistencies across your connected systems:

- **Search & Filter**: Filter by severity (`Critical`, `High`, `Medium`, `Low`), risk score, status (`Open`, `Acknowledged`, `Investigating`, `Resolved`, `False Positive`), category, or source system.
- **Evidence & Root Cause**: Select any exception to inspect side-by-side source records, detected mismatch details, risk score breakdown, and **Re-analyze with AI** explanations.

---

## 5. Remediation, JSM Issues & Independent Verification

From any exception detail view:

1. Click **Start remediation** to create a structured remediation plan and automatically create/link a **Jira Service Management (JSM)** issue (or click **Create JSM issue** directly).
2. Track and complete remediation tasks under **Workspace → Remediation**.
3. Open **Workspace → Verification** (or click **Verify & Resolve**) to run **Independent Verification** checks against live synchronized data before an exception transitions to **Resolved**.

---

## 6. Audit Trail, Governance & Settings

- **Workspace → Audit Trail**: View an immutable log of integration connections, sync runs, remediation actions, and verification events.
- **Configuration → Settings**: Configure source-of-truth authority rules, risk scoring models, and notification preferences.
- **Reset Setup**: Use **Reset Setup** to disconnect all integrations, purge tenant-scoped sync/reconciliation data, and return to the initial onboarding flow.

---

## 7. Security, Privacy & Data Handling

- **Multi-Tenant Isolation**: All Forge KVS keys and database records are strictly scoped per Jira Cloud site (`cloudId`) and environment.
- **Personal Data & Lifecycle**: Nexus AI processes employee and user directory attributes (names, emails, job titles, device assignments) solely for reconciliation on the customer's site, and implements Atlassian's **Jira Personal Data Reporting API** (`POST /rest/api/3/app/report-accounts`) to erase or refresh closed/updated Atlassian account data automatically.
- **Disconnecting**: Disconnecting any integration revokes/purges its stored tokens and API keys immediately.

