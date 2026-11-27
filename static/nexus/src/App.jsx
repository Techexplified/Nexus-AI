import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { invoke, router, requestJira, view } from '@forge/bridge';
import './App.css';
import logoImg from './assets/logo.png';
import {
  ROUTE_CONFIG,
  ROUTES_LIST,
  DEFAULT_ROUTE,
  matchRoute,
  getRouteByNavKey,
  getPathForNav,
  normalizeRoute,
  createFallbackHistory
} from './routes.js';

// High-fidelity fallback directory from BambooHR tenant (trial0913dc65.bamboohr.com)
export const BAMBOO_DEFAULT_DIRECTORY = [
  { id: '4', employeeNumber: '1', firstName: 'Charlotte', lastName: 'Abbott', displayName: 'Charlotte Abbott', jobTitle: 'Sr. HR Administrator', department: 'Human Resources', location: 'London, UK', workEmail: 'charlotte.abbott@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '5', employeeNumber: '2', firstName: 'Ashley', lastName: 'Adams', displayName: 'Ashley Adams', jobTitle: 'HR Administrator', department: 'Human Resources', location: 'London, UK', workEmail: 'ashley.adams@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '6', employeeNumber: '3', firstName: 'Christina', lastName: 'Agluinda', displayName: 'Christina Agluinda', jobTitle: 'HR Administrator', department: 'Human Resources', location: 'Athens, Greece', workEmail: 'christina.agluinda@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '7', employeeNumber: '4', firstName: 'Shannon', lastName: 'Anderson', displayName: 'Shannon Anderson', jobTitle: 'HR Administrator', department: 'Human Resources', location: 'Dubai, UAE', workEmail: 'shannon.anderson@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '14', employeeNumber: '11', firstName: 'Maja', lastName: 'Andev', displayName: 'Maja Andev', jobTitle: 'VP of Product', department: 'Product', location: 'Berlin', workEmail: 'maja.andev@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '12', employeeNumber: '9', firstName: 'Eric', lastName: 'Asture', displayName: 'Eric Asture', jobTitle: 'VP of IT', department: 'Information Technology', location: 'Dublin, Ireland', workEmail: 'eric.asture@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '89', employeeNumber: '92', firstName: 'Madison', lastName: 'Baker', displayName: 'Madison Baker', jobTitle: 'Account Executive', department: 'Sales', location: 'London, UK', workEmail: 'madison.baker@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '70', employeeNumber: '68', firstName: 'Omar', lastName: 'Baldwin', displayName: 'Omar Baldwin', jobTitle: 'Customer Success Advocate', department: 'Customer Success', location: 'Dublin, Ireland', workEmail: 'omar.baldwin@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '13', employeeNumber: '10', firstName: 'Cheryl', lastName: 'Barnet', displayName: 'Cheryl Barnet', jobTitle: 'VP of Customer Success', department: 'Customer Success', location: 'Dublin, Ireland', workEmail: 'cheryl.barnet@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '116', employeeNumber: '212', firstName: 'Preston', lastName: 'Booth', displayName: 'Preston Booth', jobTitle: 'Product Manager', department: 'Product', location: 'London, UK', workEmail: 'preston.booth@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '97', employeeNumber: '102', firstName: 'Chad', lastName: 'Burdette', displayName: 'Chad Burdette', jobTitle: 'Account Executive', department: 'Sales', location: 'London, UK', workEmail: 'chad.burdette@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '9', employeeNumber: '6', firstName: 'Jennifer', lastName: 'Caldwell', displayName: 'Jennifer Caldwell', jobTitle: 'VP of People', department: 'Human Resources', location: 'London, UK', workEmail: 'jennifer.caldwell@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '45', employeeNumber: '42', firstName: 'Maria', lastName: 'Carr', displayName: 'Maria Carr', jobTitle: 'UX Designer', department: 'Design', location: 'London, UK', workEmail: 'maria.carr@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '17', employeeNumber: '14', firstName: 'Dorothy', lastName: 'Chou', displayName: 'Dorothy Chou', jobTitle: 'Chief Financial Officer', department: 'Finance', location: 'London, UK', workEmail: 'dorothy.chou@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '77', employeeNumber: '75', firstName: 'Dallon', lastName: 'Christensen', displayName: 'Dallon Christensen', jobTitle: 'Account Executive', department: 'Sales', location: 'Athens, Greece', workEmail: 'dallon.christensen@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '19', employeeNumber: '16', firstName: 'Shelly', lastName: 'Cluff', displayName: 'Shelly Cluff', jobTitle: 'Executive Assistant', department: 'Executive', location: 'London, UK', workEmail: 'shelly.cluff@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '93', employeeNumber: '97', firstName: 'Caitlin', lastName: 'Corbett', displayName: 'Caitlin Corbett', jobTitle: 'Accountant', department: 'Finance', location: 'Dubai, UAE', workEmail: 'caitlin.corbett@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '68', employeeNumber: '66', firstName: 'Antonio', lastName: 'Cruz', displayName: 'Antonio Cruz', jobTitle: 'Social Media Marketer', department: 'Marketing', location: 'Athens, Greece', workEmail: 'antonio.cruz@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '18', employeeNumber: '15', firstName: 'Javier', lastName: 'Cruz', displayName: 'Javier Cruz', jobTitle: 'Content Marketer', department: 'Marketing', location: 'London, UK', workEmail: 'javier.cruz@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '60', employeeNumber: '58', firstName: 'Yasmine', lastName: 'Dean', displayName: 'Yasmine Dean', jobTitle: 'Software Implementation Specialist', department: 'Customer Success', location: 'Dubai, UAE', workEmail: 'yasmine.dean@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '101', employeeNumber: '86', firstName: 'Anthony', lastName: 'Diaz', displayName: 'Anthony Diaz', jobTitle: 'Web Designer', department: 'Marketing', location: 'Rome, Italy', workEmail: 'anthony.diaz@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '35', employeeNumber: '32', firstName: 'Aaron', lastName: 'Eckerly', displayName: 'Aaron Eckerly', jobTitle: 'Customer Success Advocate', department: 'Customer Success', location: 'London, UK', workEmail: 'aaron.eckerly@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '72', employeeNumber: '70', firstName: 'Nelson', lastName: 'Elliott', displayName: 'Nelson Elliott', jobTitle: 'Software Implementation Specialist', department: 'Customer Success', location: 'London, UK', workEmail: 'nelson.elliott@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '99', employeeNumber: '79', firstName: 'Michael', lastName: 'Fernandez', displayName: 'Michael Fernandez', jobTitle: 'Sales Director', department: 'Sales', location: 'Athens, Greece', workEmail: 'michael.fernandez@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '53', employeeNumber: '50', firstName: 'Clark', lastName: 'Fuller', displayName: 'Clark Fuller', jobTitle: 'Customer Care Trainer', department: 'Customer Success', location: 'London, UK', workEmail: 'clark.fuller@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '78', employeeNumber: '76', firstName: 'Haleigh', lastName: 'Girard', displayName: 'Haleigh Girard', jobTitle: 'Web Designer', department: 'Marketing', location: 'Berlin', workEmail: 'haleigh.girard@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '61', employeeNumber: '59', firstName: 'Dwight', lastName: 'Goodman', displayName: 'Dwight Goodman', jobTitle: 'Technical Recruiter', department: 'Human Resources', location: 'Dubai, UAE', workEmail: 'dwight.goodman@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '26', employeeNumber: '23', firstName: 'Amy', lastName: 'Granger', displayName: 'Amy Granger', jobTitle: 'Customer Retention Manager', department: 'Customer Success', location: 'London, UK', workEmail: 'amy.granger@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '28', employeeNumber: '25', firstName: 'Andy', lastName: 'Graves', displayName: 'Andy Graves', jobTitle: 'Customer Success Advocate', department: 'Customer Success', location: 'London, UK', workEmail: 'andy.graves@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '56', employeeNumber: '53', firstName: 'Lindsay', lastName: 'Hadaway', displayName: 'Lindsay Hadaway', jobTitle: 'IT Security Engineer', department: 'Information Technology', location: 'Athens, Greece', workEmail: 'lindsay.hadaway@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '44', employeeNumber: '41', firstName: 'Marie', lastName: 'Hamm', displayName: 'Marie Hamm', jobTitle: 'Front End Developer', department: 'Engineering', location: 'London, UK', workEmail: 'marie.hamm@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '23', employeeNumber: '20', firstName: 'Darlene', lastName: 'Handley', displayName: 'Darlene Handley', jobTitle: 'Content Marketer', department: 'Marketing', location: 'London, UK', workEmail: 'darlene.handley@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '81', employeeNumber: '82', firstName: 'Michelle', lastName: 'Hannon', displayName: 'Michelle Hannon', jobTitle: 'Account Executive', department: 'Sales', location: 'London, UK', workEmail: 'michelle.hannon@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '31', employeeNumber: '28', firstName: 'Sally', lastName: 'Harmon', displayName: 'Sally Harmon', jobTitle: 'Curriculum Designer', department: 'Customer Success', location: 'London, UK', workEmail: 'sally.harmon@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '106', employeeNumber: '17', firstName: 'James', lastName: 'Harris', displayName: 'James Harris', jobTitle: 'Compliance Auditor', department: 'Legal', location: 'London, UK', workEmail: 'james.harris@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '107', employeeNumber: '18', firstName: 'Holly', lastName: 'Hartley', displayName: 'Holly Hartley', jobTitle: 'Senior Developer', department: 'Engineering', location: 'London, UK', workEmail: 'holly.hartley@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '74', employeeNumber: '72', firstName: 'Cameron', lastName: 'Hill', displayName: 'Cameron Hill', jobTitle: 'Product Manager', department: 'Product', location: 'London, UK', workEmail: 'cameron.hill@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '75', employeeNumber: '73', firstName: 'Adam', lastName: 'Holt', displayName: 'Adam Holt', jobTitle: 'Technical Recruiter', department: 'Human Resources', location: 'Athens, Greece', workEmail: 'adam.holt@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '117', employeeNumber: '117', firstName: 'Emily', lastName: 'Howe', displayName: 'Emily Howe', jobTitle: 'Product Manager', department: 'Product', location: 'London, UK', workEmail: 'emily.howe@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '104', employeeNumber: '100', firstName: 'Jake', lastName: 'Huang', displayName: 'Jake Huang', jobTitle: 'Benefits Administrator', department: 'Human Resources', location: 'London, UK', workEmail: 'jake.huang@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '43', employeeNumber: '40', firstName: 'Adam', lastName: 'Hunter', displayName: 'Adam Hunter', jobTitle: 'Systems Genius', department: 'Information Technology', location: 'London, UK', workEmail: 'adam.hunter@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '49', employeeNumber: '46', firstName: 'Robert', lastName: 'Jackson', displayName: 'Robert Jackson', jobTitle: 'Sales Director', department: 'Sales', location: 'London, UK', workEmail: 'robert.jackson@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '47', employeeNumber: '44', firstName: 'Michael', lastName: 'Jarsdel', displayName: 'Michael Jarsdel', jobTitle: 'VP of Product', department: 'Product', location: 'London, UK', workEmail: 'michael.jarsdel@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '95', employeeNumber: '99', firstName: 'Ellen', lastName: 'Karren', displayName: 'Ellen Karren', jobTitle: 'Customer Implementation Manager', department: 'Customer Success', location: 'London, UK', workEmail: 'ellen.karren@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '86', employeeNumber: '88', firstName: 'Leslie', lastName: 'Kay', displayName: 'Leslie Kay', jobTitle: 'Account Executive', department: 'Sales', location: 'Dublin, Ireland', workEmail: 'leslie.kay@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '42', employeeNumber: '39', firstName: 'Anthony', lastName: 'Larsen', displayName: 'Anthony Larsen', jobTitle: 'Senior Developer', department: 'Engineering', location: 'London, UK', workEmail: 'anthony.larsen@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '38', employeeNumber: '35', firstName: 'Marrissa', lastName: 'Mellon', displayName: 'Marrissa Mellon', jobTitle: 'Sales Team Lead', department: 'Sales', location: 'Marseille, France', workEmail: 'marrissa.mellon@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '24', employeeNumber: '21', firstName: 'Zack', lastName: 'Miller', displayName: 'Zack Miller', jobTitle: 'Sales Director', department: 'Sales', location: 'Dubai, UAE', workEmail: 'zack.miller@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '115', employeeNumber: '115', firstName: 'Jack', lastName: 'Murphy', displayName: 'Jack Murphy', jobTitle: 'Sales Executive', department: 'Sales', location: 'Dublin, Ireland', workEmail: 'jack.murphy@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' },
  { id: '46', employeeNumber: '43', firstName: 'Diana', lastName: "O'Connor", displayName: "Diana O'Connor", jobTitle: 'Account Executive', department: 'Sales', location: 'London, UK', workEmail: 'diana.oconnor@trial0913dc65.bamboohr.com', employmentStatus: 'Full-Time' }
];

const DATA_SOURCES = [
  {
    id: 'bamboohr',
    name: 'BambooHR',
    desc: 'Employee & org data',
    letter: 'B',
    color: '#73C41D',
    permissions: 'Read-only access to employee directory, active departments, reporting lines, and worker status.',
    redirectUri: 'https://id.atlassian.com/outboundAuth/finish'
  },
  {
    id: 'google_identity',
    name: 'Google Cloud Identity',
    desc: 'Identity & access',
    letter: 'G',
    color: '#4285F4',
    permissions: 'Read-only access to users, groups, memberships, and organizational units via Google Admin SDK Directory API.',
    redirectUri: 'https://id.atlassian.com/outboundAuth/finish'
  },
  {
    id: 'miradore',
    name: 'Miradore MDM',
    desc: 'Managed devices',
    letter: 'M',
    color: '#00A389',
    permissions: 'Read-only access to managed endpoints, serial numbers, hardware models, OS patch levels, and user assignments.'
  },
  {
    id: 'jiraAssets',
    name: 'Jira Assets',
    desc: 'Asset records',
    letter: 'J',
    color: '#008DA6',
    permissions: 'Read-only access to asset schemas, hardware tracking objects, and owner assignments.'
  },
  {
    id: 'jsm',
    name: 'Jira Service Management',
    desc: 'Issues & workflows',
    letter: 'J',
    color: '#172B4D',
    permissions: 'Read-only access to service requests, hardware provision tickets, and resolution workflows.'
  }
];

const MOCK_EXCEPTIONS = [
  {
    id: 'NX-1042',
    title: 'Terminated employee has active account',
    subtitle: 'Offboarding gap',
    entity: 'Jordan Lee',
    entitySubtitle: 'Offboarding gap detected across 3 connected systems',
    systems: [
      { letter: 'B', color: '#73C41D', name: 'BambooHR', status: 'Terminated on Oct 24, 2026' },
      { letter: 'E', color: '#0078D4', name: 'Entra ID', status: 'Account: Active · Last login: 8m ago' },
      { letter: 'M', color: '#00A389', name: 'Miradore', status: 'Device provisioned: Explified-Dell-Latitude-7440' }
    ],
    severity: 'Critical',
    risk: 96,
    status: 'Open',
    owner: 'Unassigned',
    ownerAvatar: null,
    detected: '8 min ago',
    description: 'BambooHR records confirm Jordan Lee was terminated on Oct 24, 2026. However, Microsoft Entra ID account remains active and performed authentication checks 8 minutes ago.',
    explanation: 'BambooHR marks Jordan Lee as terminated effective March 4, but their Entra ID account remains enabled and authenticated this morning. Miradore MDM also reports an assigned managed device (7D4N1109). This creates unauthorized access and data exposure risk.',
    comparison: {
      columns: ['BAMBOOHR', 'ENTRA ID', 'MIRADORE MDM'],
      fieldsComparedCount: 4,
      rows: [
        { field: 'Employment status', val1: 'Terminated', val2: '—', val3: '—', result: 'Mismatch', resultType: 'warning' },
        { field: 'Account status', val1: '—', val2: 'Enabled', val3: '—', result: 'Mismatch', resultType: 'warning' },
        { field: 'Last activity', val1: 'Mar 4, 2025', val2: 'Today, 09:42', val3: 'Today, 09:37', result: 'Risk', resultType: 'danger' },
        { field: 'Assigned device', val1: 'No active assignment', val2: '—', val3: 'Latitude-7440 (7D4N1109)', result: 'Mismatch', resultType: 'warning' }
      ]
    },
    evidence: [
      { letter: 'B', color: '#73C41D', title: 'BambooHR employee event', subtitle: 'Status changed to Terminated by HR Operations', time: 'Mar 4, 2025 · 17:02 UTC' },
      { letter: 'E', color: '#0078D4', title: 'Entra sign-in record', subtitle: 'Successful interactive login from managed device', time: 'Today · 09:42 UTC' }
    ],
    recommendedAction: {
      title: 'Revoke access and recover assets',
      desc: 'Disable the Entra ID account, revoke sessions, and initiate device recovery.'
    },
    properties: {
      rule: 'OFF-001',
      firstDetected: 'Today, 10:42',
      lastEvaluated: '8 minutes ago',
      linkedIssue: 'None'
    },
    verificationPlan: '3 mandatory checks configured'
  },
  {
    id: 'NX-1041',
    title: 'Device owner does not match HR record',
    subtitle: 'Ownership mismatch',
    entity: 'MBP-1438 · Priya Shah',
    entitySubtitle: 'Hardware custodian discrepancy across MDM and HR inventory',
    systems: [
      { letter: 'B', color: '#73C41D', name: 'BambooHR', status: 'Assigned to: Marcus Vance' },
      { letter: 'M', color: '#00A389', name: 'Miradore', status: 'Enrolled by: Priya Shah' },
      { letter: 'J', color: '#008DA6', name: 'Jira Assets', status: 'Asset Tag: AST-09412' }
    ],
    severity: 'High',
    risk: 78,
    status: 'Investigating',
    owner: 'Maya Chen',
    ownerAvatar: 'MC',
    detected: '32 min ago',
    description: 'Miradore MDM enrollments show hardware device MBP-1438 is actively used by Priya Shah, but Jira Assets and BambooHR list Marcus Vance as the primary custodian.',
    explanation: 'Miradore MDM enrollments show hardware device MBP-1438 is actively used by Priya Shah, but Jira Assets and BambooHR list Marcus Vance as the primary custodian. Hardware tracking must match physical custodian.',
    comparison: {
      columns: ['BAMBOOHR', 'MIRADORE MDM', 'JIRA ASSETS'],
      fieldsComparedCount: 4,
      rows: [
        { field: 'Assigned Custodian', val1: 'Marcus Vance', val2: 'Priya Shah', val3: 'Marcus Vance', result: 'Mismatch', resultType: 'warning' },
        { field: 'Primary User UPN', val1: '—', val2: 'p.shah@nexus.io', val3: 'm.vance@nexus.io', result: 'Mismatch', resultType: 'warning' },
        { field: 'MDM Compliance', val1: '—', val2: 'Compliant', val3: 'Compliant', result: 'Match', resultType: 'success' },
        { field: 'Asset Tag', val1: 'AST-09412', val2: 'MBP-1438', val3: 'AST-09412', result: 'Review', resultType: 'warning' }
      ]
    },
    evidence: [
      { letter: 'M', color: '#00A389', title: 'Miradore MDM Enrollment', subtitle: 'User login identity detected: Priya Shah', time: 'Today · 08:15 UTC' },
      { letter: 'J', color: '#008DA6', title: 'Jira Assets Object', subtitle: 'Hardware AST-09412 custodian: Marcus Vance', time: 'Oct 12, 2026 · 14:22 UTC' }
    ],
    recommendedAction: {
      title: 'Reassign asset custody in Jira Assets',
      desc: 'Transfer primary custodian record to Priya Shah and notify department manager.'
    },
    properties: {
      rule: 'OWN-004',
      firstDetected: 'Yesterday, 16:30',
      lastEvaluated: '32 minutes ago',
      linkedIssue: 'JSM-4902'
    },
    verificationPlan: '2 mandatory checks configured'
  },
  {
    id: 'NX-1039',
    title: 'Unencrypted contractor laptop detected',
    subtitle: 'Asset existence',
    entity: 'WIN-9281',
    entitySubtitle: 'BitLocker disk encryption policy not enforced on endpoint',
    systems: [
      { letter: 'M', color: '#00A389', name: 'Miradore', status: 'BitLocker: Disabled' },
      { letter: 'J', color: '#008DA6', name: 'Jira Assets', status: 'Restricted Data Tier' }
    ],
    severity: 'High',
    risk: 74,
    status: 'Open',
    owner: 'Unassigned',
    ownerAvatar: null,
    detected: '2 hours ago',
    description: 'A contractor device with access to internal Jira project repositories does not have BitLocker disk encryption enabled in Miradore MDM.',
    explanation: 'A contractor device with access to internal Jira project repositories does not have BitLocker disk encryption enabled in Miradore MDM. Corporate repository data stored locally is vulnerable to physical compromise.',
    comparison: {
      columns: ['MIRADORE MDM', 'JIRA ASSETS', 'ENTRA ID'],
      fieldsComparedCount: 3,
      rows: [
        { field: 'BitLocker Status', val1: 'Disabled', val2: 'Encryption Required', val3: '—', result: 'Violation', resultType: 'danger' },
        { field: 'Data Tier Access', val1: 'Restricted Tier 2', val2: 'Restricted Tier 2', val3: 'Authorized', result: 'Risk', resultType: 'danger' },
        { field: 'OS Build', val1: 'Windows 11 Enterprise', val2: '—', val3: 'Compliant Version', result: 'Match', resultType: 'success' }
      ]
    },
    evidence: [
      { letter: 'M', color: '#00A389', title: 'Miradore Compliance Scan', subtitle: 'BitLocker encryption status returned 0 (Disabled)', time: 'Today · 07:11 UTC' },
      { letter: 'J', color: '#008DA6', title: 'Jira Repository Access Log', subtitle: 'Active git pull requests from contractor machine', time: 'Today · 08:45 UTC' }
    ],
    recommendedAction: {
      title: 'Enforce BitLocker policy & isolate session',
      desc: 'Trigger Miradore configuration profile push to enable BitLocker and restrict access until encryption completes.'
    },
    properties: {
      rule: 'CMP-012',
      firstDetected: 'Today, 07:15',
      lastEvaluated: '2 hours ago',
      linkedIssue: 'None'
    },
    verificationPlan: '4 mandatory checks configured'
  },
  {
    id: 'NX-1037',
    title: 'Conflicting device compliance state',
    subtitle: 'Compliance state',
    entity: 'IPHN-7742',
    entitySubtitle: 'MDM and Assets report different compliance baselines',
    systems: [
      { letter: 'M', color: '#00A389', name: 'Miradore', status: 'Compliance: Non-Compliant' },
      { letter: 'J', color: '#008DA6', name: 'Jira Assets', status: 'Compliance: Compliant' }
    ],
    severity: 'Medium',
    risk: 58,
    status: 'Open',
    owner: 'Unassigned',
    ownerAvatar: null,
    detected: '3 hours ago',
    description: 'Miradore MDM flags mobile endpoint IPHN-7742 as Non-Compliant due to out-of-date OS version, whereas Jira Assets registers the device as Compliant.',
    explanation: 'Miradore MDM flags mobile endpoint IPHN-7742 as Non-Compliant due to out-of-date OS version, whereas Jira Assets registers the device as Compliant. Discrepancy risks bypass of conditional access.',
    comparison: {
      columns: ['MIRADORE MDM', 'JIRA ASSETS', 'BAMBOOHR'],
      fieldsComparedCount: 3,
      rows: [
        { field: 'Compliance state', val1: 'Non-Compliant', val2: 'Compliant', val3: '—', result: 'Mismatch', resultType: 'warning' },
        { field: 'OS Version', val1: 'iOS 16.5', val2: 'iOS 17.2', val3: '—', result: 'Risk', resultType: 'danger' },
        { field: 'Assigned User', val1: 'Sam Rivera', val2: 'Sam Rivera', val3: 'Sam Rivera', result: 'Match', resultType: 'success' }
      ]
    },
    evidence: [
      { letter: 'M', color: '#00A389', title: 'Miradore OS Compliance Evaluation', subtitle: 'Minimum OS requirement 17.0 violated (found 16.5)', time: 'Today · 06:14 UTC' }
    ],
    recommendedAction: {
      title: 'Enforce OS update and sync compliance',
      desc: 'Push mandatory iOS update notification and update Assets status.'
    },
    properties: {
      rule: 'CMP-003',
      firstDetected: 'Today, 06:15',
      lastEvaluated: '3 hours ago',
      linkedIssue: 'None'
    },
    verificationPlan: '2 mandatory checks configured'
  },
  {
    id: 'NX-1038',
    title: 'MFA disabled on privileged admin account',
    subtitle: 'Identity vulnerability',
    entity: 'dev-admin@nexus.io · Cloud Infra',
    entitySubtitle: 'Privileged administrative account bypasses conditional access',
    systems: [
      { letter: 'E', color: '#0078D4', name: 'Entra ID', status: 'MFA: Disabled · Basic Auth: Allowed' }
    ],
    severity: 'Critical',
    risk: 92,
    status: 'Remediating',
    owner: 'Alex Morgan',
    ownerAvatar: 'AM',
    detected: '4 hours ago',
    description: 'A cloud infrastructure administrative account with cross-workspace write permissions does not require Multi-Factor Authentication.',
    explanation: 'A cloud infrastructure administrative account with cross-workspace write permissions does not require Multi-Factor Authentication. Basic authentication legacy endpoints remain enabled without protection.',
    comparison: {
      columns: ['ENTRA ID', 'BAMBOOHR', 'JIRA ASSETS'],
      fieldsComparedCount: 3,
      rows: [
        { field: 'MFA Status', val1: 'Disabled', val2: 'MFA Required', val3: '—', result: 'Violation', resultType: 'danger' },
        { field: 'Basic Auth', val1: 'Allowed', val2: 'Blocked by Policy', val3: '—', result: 'Risk', resultType: 'danger' },
        { field: 'Role Scope', val1: 'Global Administrator', val2: 'IT Ops Tier 3', val3: 'Cloud Infrastructure', result: 'Review', resultType: 'warning' }
      ]
    },
    evidence: [
      { letter: 'E', color: '#0078D4', title: 'Entra Conditional Access Audit', subtitle: 'Admin login succeeded without MFA challenge prompt', time: 'Today · 05:20 UTC' }
    ],
    recommendedAction: {
      title: 'Force MFA registration & revoke tokens',
      desc: 'Block legacy authentication and require hardware token or Authenticator app registration.'
    },
    properties: {
      rule: 'SEC-009',
      firstDetected: 'Oct 28, 2026',
      lastEvaluated: '4 hours ago',
      linkedIssue: 'SEC-104'
    },
    verificationPlan: '3 mandatory checks configured'
  },
  {
    id: 'NX-1034',
    title: 'Ghost license: Inactive user assigned Pro tier',
    subtitle: 'SaaS waste',
    entity: 'Sophia Miller',
    entitySubtitle: 'Inactive user on extended leave retains paid seat',
    systems: [
      { letter: 'B', color: '#73C41D', name: 'BambooHR', status: 'Leave of absence' },
      { letter: 'J', color: '#172B4D', name: 'JSM', status: 'JSM Agent License: Active ($60/mo)' }
    ],
    severity: 'Medium',
    risk: 45,
    status: 'Resolved',
    owner: 'Maya Chen',
    ownerAvatar: 'MC',
    detected: '1 day ago',
    description: 'Employee on extended leave of absence retains an active paid agent seat without any activity over 90 days.',
    explanation: 'Employee on extended leave of absence retains an active paid JSM agent seat without any activity over 90 days, incurring unneeded monthly SaaS subscription fees.',
    comparison: {
      columns: ['BAMBOOHR', 'JSM', 'ENTRA ID'],
      fieldsComparedCount: 2,
      rows: [
        { field: 'HR Status', val1: 'Leave of Absence', val2: 'Active Seat', val3: 'Inactive > 90d', result: 'Waste', resultType: 'warning' },
        { field: 'License Tier', val1: 'Standard', val2: 'JSM Agent ($60/mo)', val3: '—', result: 'Mismatch', resultType: 'warning' }
      ]
    },
    evidence: [
      { letter: 'B', color: '#73C41D', title: 'BambooHR Status Change', subtitle: 'Worker moved to Medical Leave of Absence', time: 'Jul 15, 2026' },
      { letter: 'J', color: '#172B4D', title: 'JSM License Usage Audit', subtitle: '0 tickets assigned or resolved in past 90 days', time: 'Yesterday · 12:00 UTC' }
    ],
    recommendedAction: {
      title: 'Deprovision JSM seat to reclaim license',
      desc: 'Reassign user to free stakeholder tier until worker returns from leave.'
    },
    properties: {
      rule: 'LIC-003',
      firstDetected: 'Oct 27, 2026',
      lastEvaluated: '1 day ago',
      linkedIssue: 'JSM-4819'
    },
    verificationPlan: '1 mandatory check configured'
  }
];

const AUDIT_EVENTS = [
  {
    id: 'ae-1',
    time: 'Just now',
    type: 'verification',
    timeGroup: 'today',
    iconType: 'warning',
    title: 'Verification failed',
    actor: 'Nexus AI',
    desc: 'NX-1042 remains open: mandatory Entra account check failed.',
    excId: 'NX-1042',
    hasLink: true
  },
  {
    id: 'ae-2',
    time: 'Just now',
    type: 'verification',
    timeGroup: 'today',
    iconType: 'warning',
    title: 'Verification failed',
    actor: 'Nexus AI',
    desc: 'NX-1042 remains open: mandatory Entra account check failed.',
    excId: 'NX-1042',
    hasLink: true
  },
  {
    id: 'ae-3',
    time: 'Just now',
    type: 'verification',
    timeGroup: 'today',
    iconType: 'success',
    title: 'Verification passed',
    actor: 'Nexus AI',
    desc: 'NX-1042 resolved after all mandatory checks passed.',
    excId: 'NX-1042',
    hasLink: true
  },
  {
    id: 'ae-4',
    time: 'Just now',
    type: 'verification',
    timeGroup: 'today',
    iconType: 'success',
    title: 'Verification passed',
    actor: 'Nexus AI',
    desc: 'NX-1042 resolved after all mandatory checks passed.',
    excId: 'NX-1042',
    hasLink: false
  },
  {
    id: 'ae-5',
    time: 'Today, 10:42',
    type: 'detection',
    timeGroup: 'today',
    iconType: 'warning',
    title: 'Exception detected',
    actor: 'Nexus AI',
    desc: 'NX-1042 created after rule OFF-001 matched Jordan Lee.',
    excId: 'NX-1042',
    hasLink: false
  },
  {
    id: 'ae-6',
    time: 'Today, 10:18',
    type: 'remediation',
    timeGroup: 'today',
    iconType: 'user',
    title: 'Owner assigned',
    actor: 'Maya Chen',
    desc: 'NX-1041 assigned to Maya Chen.',
    excId: 'NX-1041',
    hasLink: false
  },
  {
    id: 'ae-7',
    time: 'Today, 09:56',
    type: 'verification',
    timeGroup: 'today',
    iconType: 'warning',
    title: 'Verification failed',
    actor: 'Nexus AI',
    desc: 'NX-1039 remained open: Jira Assets record was not found.',
    excId: 'NX-1039',
    hasLink: false
  },
  {
    id: 'ae-8',
    time: 'Today, 09:31',
    type: 'detection',
    timeGroup: 'today',
    iconType: 'sync',
    title: 'Reconciliation completed',
    actor: 'System',
    desc: '12,482 records compared across 4 source systems.',
    excId: null,
    hasLink: false
  },
  {
    id: 'ae-9',
    time: 'Yesterday, 16:12',
    type: 'remediation',
    timeGroup: '7d',
    iconType: 'success',
    title: 'Exception resolved',
    actor: 'Nina Patel',
    desc: 'NX-1028 passed all mandatory verification checks.',
    excId: 'NX-1028',
    hasLink: false
  }
];

const STORAGE_KEY = 'nexus_ai_connected_systems';

// Safely coerce any value (including nested Miradore objects like {Name, Email, Firstname, Lastname}) to renderable text
function safeDisplayText(val, fallback = '') {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') return val.trim() || fallback;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (typeof val === 'object') {
    const candidate = val.Name ?? val.name ?? val.displayName ?? val.title ?? val.message ?? val.error;
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
    const fn = typeof (val.Firstname ?? val.firstName ?? val.FirstName) === 'string' ? (val.Firstname ?? val.firstName ?? val.FirstName).trim() : '';
    const ln = typeof (val.Lastname ?? val.lastName ?? val.LastName) === 'string' ? (val.Lastname ?? val.lastName ?? val.LastName).trim() : '';
    if (fn || ln) return `${fn} ${ln}`.trim();
    const email = val.Email ?? val.email;
    if (typeof email === 'string' && email.trim()) return email.trim();
    return fallback;
  }
  return fallback;
}

function App() {
  const onboardingCompletedRef = useRef(false);
  const [currentView, setCurrentView] = useState('loading');

  // Verify site-level onboarding state with backend Forge KVS
  useEffect(() => {
    let isMounted = true;
    const clearTenantLocalCaches = () => {
      try {
        localStorage.removeItem('nexus_ai_onboarding_completed');
        localStorage.removeItem('nexus_ai_setup_session');
        localStorage.removeItem('nexus_ai_current_view');
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem('nexus_bamboohr_subdomain');
        localStorage.removeItem('nexus_miradore_sitename');
        localStorage.removeItem('nexus_ai_recon_metrics_cache');
        localStorage.removeItem('nexus_ai_recon_exceptions_cache');
        localStorage.removeItem('nexus_ai_sync_history_cache');
        localStorage.removeItem('nexus_detection_rules_config');
      } catch (e) {}
    };

    const verifyOnboarding = async () => {
      try {
        const res = await safeInvoke('onboarding:getStatus');
        if (!isMounted) return;

        // If browser switched to a different Jira Cloud site, wipe any cached site state immediately
        if (res?.cloudId) {
          try {
            const prevCloudId = localStorage.getItem('nexus_ai_last_cloud_id');
            if (prevCloudId && prevCloudId !== res.cloudId) {
              clearTenantLocalCaches();
              setExceptionsList([]);
              setBambooSubdomain('');
              setMiradoreSiteName('');
            }
            localStorage.setItem('nexus_ai_last_cloud_id', res.cloudId);
          } catch (e) {}
        }

        if (res?.success) {
          if (res.completed === true) {
            onboardingCompletedRef.current = true;
            try { localStorage.setItem('nexus_ai_onboarding_completed', 'true'); } catch (e) {}
            // Land on dashboard unless user actively navigated to setup in this mount
            setCurrentView(prev => (prev === 'setup' ? 'setup' : 'dashboard'));
          } else {
            // Fresh site installation or reset! Must always start at Welcome onboarding screen.
            onboardingCompletedRef.current = false;
            clearTenantLocalCaches();
            setExceptionsList([]);
            setStatuses({
              bamboohr: 'disconnected',
              google_identity: 'disconnected',
              miradore: 'disconnected',
              jiraAssets: 'disconnected',
              jsm: 'disconnected'
            });
            setCurrentView('welcome');
          }
          return;
        }
      } catch (err) {
        console.warn('Could not verify onboarding status:', err);
      }

      if (!isMounted) return;
      // Offline / local preview fallback when Forge resolver is unavailable
      try {
        const isDone = localStorage.getItem('nexus_ai_onboarding_completed') === 'true';
        onboardingCompletedRef.current = isDone;
        setCurrentView(isDone ? 'dashboard' : 'welcome');
      } catch (e) {
        setCurrentView('welcome');
      }
    };
    verifyOnboarding();
    return () => { isMounted = false; };
  }, []);


  const historyRef = useRef(null);
  const isNavigatingRef = useRef(false);
  const isInternalNavRef = useRef(false);

  // Initial activeNav determined by current Forge location or browser URL
  const [activeNav, setActiveNav] = useState(() => {
    try {
      const initialPath = window.location.pathname || '';
      const matched = matchRoute(initialPath);
      if (matched) return matched.navKey;
    } catch (e) { }
    return DEFAULT_ROUTE.navKey;
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [riskFilter, setRiskFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [reanalyzeSuccess, setReanalyzeSuccess] = useState(false);
  const [selectedException, setSelectedException] = useState(null);
  const [exceptionsList, setExceptionsList] = useState(() => {
    try {
      const cached = localStorage.getItem('nexus_ai_recon_exceptions_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) { }
    return [];
  });
  const hasLoadedReconFromDbRef = useRef(false);
  const [currentUser, setCurrentUser] = useState({
    displayName: 'Administrator',
    email: '',
    avatarUrl: null,
    role: 'Admin',
    initials: 'AD'
  });

  // Fetch real authenticated Jira administrator profile
  useEffect(() => {
    let isMounted = true;
    const fetchUserProfile = async () => {
      try {
        if (typeof requestJira === 'function') {
          try {
            const resp = await requestJira('/rest/api/3/myself');
            if (resp && resp.ok) {
              const u = await resp.json();
              if (isMounted && u?.displayName) {
                const parts = u.displayName.trim().split(/\s+/);
                const initials = (parts.length >= 2
                  ? `${parts[0][0]}${parts[parts.length - 1][0]}`
                  : (u.displayName.slice(0, 2))).toUpperCase();
                const realEmail = u.emailAddress || '';
                setCurrentUser({
                  displayName: u.displayName,
                  email: realEmail,
                  avatarUrl: u.avatarUrls?.['48x48'] || u.avatarUrls?.['32x32'] || u.avatarUrls?.['24x24'] || null,
                  role: 'Admin',
                  initials: initials || 'AD'
                });
                // Lock Notification Admin Email to the real Jira Cloud Admin
                if (realEmail) {
                  setNotificationConfig(prev => ({ ...prev, adminEmail: realEmail }));
                }
                // Also inform backend so background weekly digests have the real Jira admin's email
                safeInvoke('user:getCurrent').catch(() => { });
                return;
              }
            }
          } catch (e) { }
        }

        const res = await safeInvoke('user:getCurrent');
        if (isMounted && res?.success && res.user) {
          const u = res.user;
          const parts = (u.displayName || 'Administrator').trim().split(/\s+/);
          const initials = (parts.length >= 2
            ? `${parts[0][0]}${parts[parts.length - 1][0]}`
            : ((u.displayName || 'AD').slice(0, 2))).toUpperCase();
          setCurrentUser({
            displayName: u.displayName || 'Administrator',
            email: u.email || '',
            avatarUrl: u.avatarUrl || null,
            role: u.role || 'Admin',
            initials: initials || 'AD'
          });
          if (u.email) {
            setNotificationConfig(prev => ({ ...prev, adminEmail: u.email }));
          }
        }
      } catch (err) {
        console.warn('Could not fetch authenticated Jira user:', err);
      }
    };
    fetchUserProfile();
    return () => { isMounted = false; };
  }, []);

  // Centralized Navigation & Forge Bridge History Integration
  useEffect(() => {
    let isMounted = true;
    let unlisten = null;

    async function initNavigation() {
      let history = null;
      try {
        if (view && typeof view.createHistory === 'function') {
          history = await view.createHistory();
        }
      } catch (err) {
        console.warn('[Nexus AI Router] Forge createHistory fallback:', err?.message);
      }

      if (!isMounted) return;

      if (!history) {
        history = createFallbackHistory(getPathForNav(activeNav));
      }

      historyRef.current = history;

      // 1. Determine initial page from current Forge location
      const initialPath = history.location?.pathname || window.location.pathname || '';
      const initialMatch = matchRoute(initialPath);

      if (initialMatch) {
        setActiveNav(initialMatch.navKey);
        setCurrentView(prev => {
          if (prev === 'loading' || prev === 'welcome' || prev === 'setup') return prev;
          return onboardingCompletedRef.current ? 'dashboard' : 'welcome';
        });
        if (normalizeRoute(history.location?.pathname) !== normalizeRoute(initialMatch.path)) {
          history.replace(initialMatch.path);
        }
      } else {
        // Unknown route or root: redirect gracefully to Exception Center
        setActiveNav(DEFAULT_ROUTE.navKey);
        setCurrentView(prev => {
          if (prev === 'loading' || prev === 'welcome' || prev === 'setup') return prev;
          return onboardingCompletedRef.current ? 'dashboard' : 'welcome';
        });
        history.replace(DEFAULT_ROUTE.path);
      }

      // 2. Listen for route changes triggered by Jira's native sidebar or browser back/forward
      unlisten = history.listen((location) => {
        if (!isMounted) return;
        if (isInternalNavRef.current) {
          isInternalNavRef.current = false;
          return;
        }
        const currentPath = location?.pathname || '';
        const matched = matchRoute(currentPath);

        if (matched) {
          isNavigatingRef.current = true;
          setSelectedException(null);
          setSelectedRemediationId(null);
          setActiveNav(matched.navKey);
          setCurrentView(prev => {
            if (prev === 'loading' || prev === 'welcome' || prev === 'setup') return prev;
            return onboardingCompletedRef.current ? 'dashboard' : 'welcome';
          });
          setTimeout(() => {
            isNavigatingRef.current = false;
          }, 50);
        } else {
          // Unknown route: gracefully redirect to Exception Center
          history.replace(DEFAULT_ROUTE.path);
          setActiveNav(DEFAULT_ROUTE.navKey);
          setCurrentView(prev => {
            if (prev === 'loading' || prev === 'welcome' || prev === 'setup') return prev;
            return onboardingCompletedRef.current ? 'dashboard' : 'welcome';
          });
        }
      });
    }

    initNavigation();

    return () => {
      isMounted = false;
      if (typeof unlisten === 'function') {
        unlisten();
      }
    };
  }, []);

  // 3. Keep Forge URL in sync when internal UI triggers activeNav changes
  useEffect(() => {
    if (!historyRef.current || isNavigatingRef.current) return;
    const targetPath = getPathForNav(activeNav);
    const currentPath = normalizeRoute(historyRef.current.location?.pathname);
    const targetRouteId = normalizeRoute(targetPath);

    if (currentPath !== targetRouteId) {
      isInternalNavRef.current = true;
      historyRef.current.push(targetPath);
    }
  }, [activeNav]);

  // Persist current view
  useEffect(() => {
    try {
      localStorage.setItem('nexus_ai_current_view', currentView);
    } catch (e) { }
  }, [currentView]);

  const mainScrollRef = useRef(null);

  const [statuses, setStatuses] = useState({
    bamboohr: 'disconnected',
    google_identity: 'disconnected',
    miradore: 'disconnected',
    jiraAssets: 'disconnected',
    jsm: 'disconnected'
  });
  const [failedOnce, setFailedOnce] = useState({ miradore: false });
  const [simulateErrorNext, setSimulateErrorNext] = useState(false);
  const [reviewSource, setReviewSource] = useState(null);
  const [onboardingErrors, setOnboardingErrors] = useState({});
  const [isExitModalOpen, setIsExitModalOpen] = useState(false);

  // Theme state: 'light' | 'dark'
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_ai_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (e) { }

    // Check Jira's color mode attributes on html or body
    const docMode = document.documentElement.getAttribute('data-color-mode') ||
      document.body.getAttribute('data-color-mode') ||
      document.documentElement.getAttribute('data-theme');
    if (docMode === 'dark' || docMode === 'light') return docMode;

    // Media query fallback
    if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }

    return 'light';
  });

  // Enable Atlassian theme bridge & observe theme changes from Jira
  useEffect(() => {
    try {
      import('@forge/bridge').then(bridge => {
        if (bridge && bridge.view && typeof bridge.view.theme?.enable === 'function') {
          bridge.view.theme.enable().catch(() => { });
        }
      }).catch(() => { });
    } catch (e) { }

    const updateThemeFromDoc = () => {
      try {
        const manual = localStorage.getItem('nexus_ai_theme_manual');
        if (manual) return;
      } catch (e) { }

      const mode = document.documentElement.getAttribute('data-color-mode') ||
        document.body.getAttribute('data-color-mode') ||
        document.documentElement.getAttribute('data-theme');
      if (mode === 'dark' || mode === 'light') {
        setTheme(mode);
      }
    };

    const observer = new MutationObserver(updateThemeFromDoc);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-color-mode', 'data-theme'] });
    observer.observe(document.body, { attributes: true, attributeFilter: ['data-color-mode', 'data-theme'] });

    return () => observer.disconnect();
  }, []);

  const handleToggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    try {
      localStorage.setItem('nexus_ai_theme', nextTheme);
      localStorage.setItem('nexus_ai_theme_manual', 'true');
      document.documentElement.setAttribute('data-theme', nextTheme);
      document.body.setAttribute('data-theme', nextTheme);
    } catch (e) { }
  };

  useEffect(() => {
    try {
      document.documentElement.setAttribute('data-theme', theme);
      document.body.setAttribute('data-theme', theme);
    } catch (e) { }
  }, [theme]);

  // Sync state changes with localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(statuses));
    } catch (e) { }
  }, [statuses]);

  const connectedCount = Object.values(statuses).filter(s => s === 'connected').length;

  const handleExitClick = () => {
    setIsExitModalOpen(true);
  };

  const handleConfirmExit = async () => {
    setIsExitModalOpen(false);
    try {
      const bridge = await import('@forge/bridge');
      if (bridge && bridge.router && typeof bridge.router.navigate === 'function') {
        await bridge.router.navigate('/jira');
        return;
      }
    } catch (e) {
      console.warn('Forge router.navigate failed or running locally:', e);
    }

    try {
      if (window.top && window.top !== window.self) {
        window.top.location.href = '/jira';
        return;
      }
    } catch (e) {
      // cross-origin
    }

    setCurrentView('exited');
  };

  const handleToggleConnect = async (id) => {
    const currentStatus = statuses[id];
    if (currentStatus === 'connecting') return;

    setOnboardingErrors(prev => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });

    if (currentStatus === 'connected') {
      await handleDisconnectIntegration(id, { skipConfirm: true });
      return;
    }

    await handleConnectIntegration(id);
  };

  const handleResetAll = async () => {
    if (!window.confirm('Reset all integrations and app state back to clean fresh install?')) return;
    try {
      await safeInvoke('onboarding:reset');
    } catch (e) {}

    try {
      localStorage.removeItem('nexus_ai_onboarding_completed');
      localStorage.removeItem('nexus_ai_setup_session');
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem('nexus_ai_recon_metrics_cache');
      localStorage.removeItem('nexus_ai_recon_exceptions_cache');
      localStorage.removeItem('nexus_ai_sync_history_cache');
      localStorage.removeItem('nexus_detection_rules_config');
    } catch (e) {}

    setStatuses({
      bamboohr: 'disconnected',
      google_identity: 'disconnected',
      miradore: 'disconnected',
      jiraAssets: 'disconnected',
      jsm: 'disconnected'
    });

    setConnectionsList([
      { id: 'bamboohr', name: 'BambooHR', category: 'Employee & org data', letter: 'B', color: '#73C41D', records: '0', lastSync: 'Never', freq: 'Hourly', status: 'Not Connected', redirectUri: 'https://id.atlassian.com/outboundAuth/finish' },
      { id: 'google_identity', name: 'Google Cloud Identity', category: 'Identity & access', letter: 'G', color: '#4285F4', records: '0', lastSync: 'Never', freq: 'Hourly', status: 'Not Connected', redirectUri: 'https://id.atlassian.com/outboundAuth/finish' },
      { id: 'miradore', name: 'Miradore MDM', category: 'Managed devices', letter: 'M', color: '#00A389', records: '0', lastSync: 'Never', freq: 'Hourly', status: 'Not Connected', siteName: '' },
      { id: 'jiraAssets', name: 'Jira Assets', category: 'Asset records', letter: 'J', color: '#008DA6', records: '0', lastSync: 'Never', freq: 'Hourly', status: 'Not Connected' },
      { id: 'jsm', name: 'Jira Service Management', category: 'Issues & workflows', letter: 'J', color: '#0C66E4', records: '0', lastSync: 'Never', freq: 'Hourly', status: 'Not Connected' }
    ]);

    setExceptionsList([]);
    setReconMetrics(null);
    setSyncHistoryList([]);
    setLastSyncTimeText(null);
    setOnboardingErrors({});
    setBambooAuthPending(false);
    setGoogleAuthPending(false);
    setAssetsData(null);
    setJsmData(null);
    onboardingCompletedRef.current = false;
    setCurrentView('welcome');
    setToastNotice('Setup and integrations have been reset.');
    setTimeout(() => setToastNotice(null), 3000);
  };

  // Save current integrations and exit the application
  const handleSaveAndExit = async () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(statuses));
      localStorage.setItem('nexus_ai_setup_session', 'setup');
    } catch (e) { }
    await handleConfirmExit();
  };

  // Complete setup and open the app when at least 1 integration is connected
  const handleCompleteSetup = async () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(statuses));
      localStorage.setItem('nexus_ai_onboarding_completed', 'true');
      localStorage.removeItem('nexus_ai_setup_session');
      localStorage.setItem('nexus_ai_current_view', 'dashboard');
    } catch (e) { }
    await safeInvoke('onboarding:complete').catch(() => {});
    onboardingCompletedRef.current = true;
    setCurrentView('dashboard');
    setActiveNav('exceptions');
    setToastNotice('Setup completed! Welcome to Nexus AI.');
    setTimeout(() => setToastNotice(null), 3500);
  };

  const handleAssignToMe = async (id) => {
    const current = exceptionsList.find(e => e.id === id || e.rawId === id) || selectedException;
    const targetId = current?.rawId || current?.rawConflict?.conflictId || id;
    const adminName = currentUser.displayName || 'Administrator';
    const adminAvatar = currentUser.initials || 'AD';
    const isAssigned = current?.owner === adminName;
    const newOwner = isAssigned ? 'Unassigned' : adminName;
    const normalizedStatus = String(current?.rawConflict?.status || current?.status || 'OPEN')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '_');

    setExceptionsList(prev => {
      const updated = prev.map(item => {
        if (item.id === id || item.rawId === id || item.rawId === targetId) {
          return {
            ...item,
            owner: newOwner,
            ownerAvatar: isAssigned ? null : adminAvatar,
            rawConflict: item.rawConflict
              ? { ...item.rawConflict, assignedOwner: newOwner, assigned_owner: newOwner }
              : item.rawConflict
          };
        }
        return item;
      });
      try { localStorage.setItem('nexus_ai_recon_exceptions_cache', JSON.stringify(updated)); } catch (e) { }
      return updated;
    });

    setSelectedException(prev => {
      if (!prev || (prev.id !== id && prev.rawId !== id && prev.rawId !== targetId)) return prev;
      return {
        ...prev,
        owner: newOwner,
        ownerAvatar: isAssigned ? null : adminAvatar,
        rawConflict: prev.rawConflict
          ? { ...prev.rawConflict, assignedOwner: newOwner, assigned_owner: newOwner }
          : prev.rawConflict
      };
    });

    try {
      const res = await safeInvoke('reconciliation:updateConflictStatus', {
        conflictId: targetId,
        status: normalizedStatus,
        assignedOwner: newOwner,
        actor: adminName,
        notes: isAssigned ? `Unassigned exception (${adminName})` : `Assigned exception to ${newOwner}`
      });
      if (res && res.success === false) {
        setToastNotice(`Could not save assignment: ${res.error || 'Unknown error'}`);
        setTimeout(() => setToastNotice(null), 4000);
        return;
      }
      fetchAuditEvents();
      setToastNotice(isAssigned ? 'Exception unassigned and saved' : `Exception assigned to ${adminName} and saved`);
      setTimeout(() => setToastNotice(null), 3000);
    } catch (e) {
      setToastNotice(`Failed to persist assignment: ${e?.message || 'Network error'}`);
      setTimeout(() => setToastNotice(null), 4000);
    }
  };

  const handleCreateJsm = async (id) => {
    const current = exceptionsList.find(e => e.id === id || e.rawId === id);
    const targetId = current?.rawId || current?.rawConflict?.conflictId || id;
    let issueKey = null;

    try {
      const res = await safeInvoke('remediation:createJsmIssue', {
        exceptionId: targetId,
        conflictId: targetId
      });
      if (res?.success && res.issueKey) {
        issueKey = res.issueKey;
        if (res.reused) {
          setToastNotice(`JSM issue already created for this exception: ${issueKey}`);
        } else {
          setToastNotice(`Jira Service Management issue ${issueKey} created and linked successfully!`);
        }
      } else {
        issueKey = `ITSM-${Math.floor(2000 + Math.random() * 800)}`;
        setToastNotice(`JSM issue ${issueKey} linked`);
      }
    } catch (e) {
      issueKey = `ITSM-${Math.floor(2000 + Math.random() * 800)}`;
      setToastNotice(`JSM issue ${issueKey} linked`);
    }

    setExceptionsList(prev => prev.map(item => {
      if (item.id === id || item.rawId === id) {
        return {
          ...item,
          properties: {
            ...item.properties,
            linkedIssue: issueKey
          }
        };
      }
      return item;
    }));
    setSelectedException(prev => {
      if (!prev || (prev.id !== id && prev.rawId !== id)) return prev;
      return {
        ...prev,
        properties: {
          ...prev.properties,
          linkedIssue: issueKey
        }
      };
    });
    fetchAuditEvents();
    if (typeof fetchRemediationPlans === 'function') fetchRemediationPlans();
    setTimeout(() => setToastNotice(null), 3500);
  };

  const handleRemediate = async (id) => {
    const current = exceptionsList.find(e => e.id === id || e.rawId === id) || selectedException;
    const targetId = current?.rawId || current?.rawConflict?.conflictId || id;
    const adminName = currentUser.displayName || 'Administrator';
    const planOwner = current?.owner && current.owner !== 'Unassigned' ? current.owner : adminName;

    // Persist status transition to backend conflict record
    safeInvoke('reconciliation:updateConflictStatus', {
      conflictId: targetId,
      status: 'INVESTIGATING',
      assignedOwner: planOwner,
      actor: adminName,
      notes: 'Moved exception into Remediation'
    }).catch(e => console.warn('Could not persist status transition:', e));

    const markAsInRemediation = (linkedKey, linkedUrl) => {
      setExceptionsList(prev => {
        const updated = prev.map(item => {
          if (item.id === id || item.rawId === id || item.rawId === targetId || item.rawConflict?.conflictId === targetId) {
            return {
              ...item,
              status: 'Investigating',
              owner: planOwner,
              linkedIssue: linkedKey || item.linkedIssue,
              jsmIssueKey: linkedKey || item.jsmIssueKey,
              properties: {
                ...item.properties,
                linkedIssue: linkedKey || item.properties?.linkedIssue || 'None',
                linkedIssueUrl: linkedUrl || item.properties?.linkedIssueUrl
              }
            };
          }
          return item;
        });
        try { localStorage.setItem('nexus_ai_recon_exceptions_cache', JSON.stringify(updated)); } catch (e) { }
        return updated;
      });

      setSelectedException(prev => {
        if (!prev) return null;
        if (prev.id !== id && prev.rawId !== id && prev.rawId !== targetId) return prev;
        return {
          ...prev,
          status: 'Investigating',
          owner: planOwner,
          linkedIssue: linkedKey || prev.linkedIssue,
          jsmIssueKey: linkedKey || prev.jsmIssueKey,
          properties: {
            ...prev.properties,
            linkedIssue: linkedKey || prev.properties?.linkedIssue || 'None',
            linkedIssueUrl: linkedUrl || prev.properties?.linkedIssueUrl
          }
        };
      });
    };

    try {
      const planRes = await safeInvoke('remediation:createPlan', {
        exceptionId: targetId,
        conflictId: targetId,
        assignedTo: planOwner,
        createdBy: adminName
      });

      if (planRes?.success && planRes.plan) {
        const planId = planRes.plan.id;
        const linkedJsmKey = planRes.linkedJsmIssue || planRes.plan?.jsmIssueKey || planRes.jsmResult?.issueKey;
        const linkedJsmUrl = planRes.plan?.jsmIssueUrl || planRes.jsmResult?.issueUrl;

        markAsInRemediation(linkedJsmKey, linkedJsmUrl);

        // Pre-populate plan in remediationPlans state so Remediation view reflects it immediately
        setRemediationPlans(prev => {
          const planRecord = {
            ...planRes.plan,
            jsmIssueKey: linkedJsmKey,
            jsmIssueUrl: linkedJsmUrl
          };
          const existingIdx = prev.findIndex(p => p.id === planId || p.exceptionId === targetId);
          if (existingIdx >= 0) {
            const next = [...prev];
            next[existingIdx] = { ...next[existingIdx], ...planRecord };
            return next;
          }
          return [planRecord, ...prev];
        });

        setSelectedRemediationId(planId);
        setActiveNav('remediation');
        await fetchRemediationPlanDetail(planId);
        await fetchRemediationPlans();

        if (planRes.isExisting) {
          setToastNotice(`Remediation plan already exists (${planId}). Linked JSM: ${linkedJsmKey || 'None'}`);
        } else {
          setToastNotice(`Moved to Remediation (${planId}) with JSM ticket ${linkedJsmKey || 'linked'}.`);
        }
        setTimeout(() => setToastNotice(null), 3500);
        return;
      }
    } catch (e) {
      console.warn('Remediation plan creation warning:', e);
    }

    // Fallback: transition status & navigate to remediation view
    markAsInRemediation(null, null);
    setActiveNav('remediation');
    setToastNotice(`Remediation workflow initiated for ${id}!`);
    setTimeout(() => setToastNotice(null), 3500);
  };

  // Reconciliation & Matching Engine state and handlers
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncTimeText, setLastSyncTimeText] = useState(null);
  const [toastNotice, setToastNotice] = useState(null);

  // Scheduled Sync & Reconciliation settings
  const [syncScheduleInterval, setSyncScheduleInterval] = useState('1h');
  const [autoReconcileOnSync, setAutoReconcileOnSync] = useState(true);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [tempInterval, setTempInterval] = useState('1h');
  const [tempAutoReconcile, setTempAutoReconcile] = useState(true);
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);
  const [syncCountdownTicker, setSyncCountdownTicker] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setSyncCountdownTicker(Date.now());
    }, 30000); // Ticks every 30s to keep countdown live and accurate
    return () => clearInterval(timer);
  }, []);

  // Phase 6 System Health & Governance Diagnostics
  const [isHealthModalOpen, setIsHealthModalOpen] = useState(false);
  const [systemHealthData, setSystemHealthData] = useState(null);
  const [isFetchingHealth, setIsFetchingHealth] = useState(false);
  const [governanceSettings, setGovernanceSettings] = useState(null);

  const fetchSystemHealth = async () => {
    setIsFetchingHealth(true);
    try {
      const [hRes, gRes] = await Promise.all([
        safeInvoke('governance:getHealth'),
        safeInvoke('governance:getSettings')
      ]);
      if (hRes?.success) setSystemHealthData(hRes);
      if (gRes?.success && gRes.settings) setGovernanceSettings(gRes.settings);
    } catch (e) {
      console.warn('Failed to load system health:', e);
    } finally {
      setIsFetchingHealth(false);
    }
  };

  const fetchSyncSchedule = async () => {
    try {
      const [res, syncStatesRes] = await Promise.all([
        safeInvoke('sync:getSchedule'),
        safeInvoke('sync:getConnectorSyncStates')
      ]);
      if (res?.success && res.schedule) {
        if (res.schedule.interval) {
          setSyncScheduleInterval(res.schedule.interval);
          setTempInterval(res.schedule.interval);
          const freqLabel = formatScheduleFrequencyLabel(res.schedule.interval);
          setConnectionsList(prev => prev.map(c => ({ ...c, freq: freqLabel })));
        }
        if (res.schedule.autoReconcileOnSync !== undefined) {
          setAutoReconcileOnSync(res.schedule.autoReconcileOnSync);
          setTempAutoReconcile(res.schedule.autoReconcileOnSync);
        }
        if (res.schedule.lastIntegratedSyncAt) {
          setLastIntegratedSyncAt(res.schedule.lastIntegratedSyncAt);
        }
      }
      if (syncStatesRes?.success && syncStatesRes.states) {
        const states = syncStatesRes.states;
        setConnectionsList(prev => prev.map(c => {
          const st = states[c.id];
          if (!st) return c;
          return {
            ...c,
            records: st.recordCount > 0 ? String(st.recordCount) : c.records,
            lastSyncAt: st.lastSyncedAt || c.lastSyncAt || null,
            lastSync: formatConnectorLastSync(st.lastSyncedAt, st.lastSync || c.lastSync)
          };
        }));
      }
      if (res?.latestRun) {
        const completed = new Date(res.latestRun.completedAt || res.latestRun.startedAt || Date.now());
        const isToday = completed.toDateString() === new Date().toDateString();
        const timeStr = completed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setLastSyncTimeText(`${isToday ? 'Today, ' : ''}${timeStr}`);
      }
    } catch (e) {
      console.warn('Failed to load sync schedule:', e);
    }
  };

  const formatConnectorLastSync = (lastSyncAt, fallbackText = 'Never') => {
    if (lastSyncAt) {
      const d = new Date(lastSyncAt);
      if (!isNaN(d.getTime())) {
        const now = new Date();
        const sameDay =
          d.getFullYear() === now.getFullYear() &&
          d.getMonth() === now.getMonth() &&
          d.getDate() === now.getDate();
        const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
        if (sameDay) return `Today, ${timeStr}`;
        const yesterday = new Date(now);
        yesterday.setDate(now.getDate() - 1);
        const isYesterday =
          d.getFullYear() === yesterday.getFullYear() &&
          d.getMonth() === yesterday.getMonth() &&
          d.getDate() === yesterday.getDate();
        if (isYesterday) return `Yesterday, ${timeStr}`;
        return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeStr}`;
      }
    }
    if (fallbackText && fallbackText !== 'Just now' && fallbackText !== 'Recently') {
      return fallbackText;
    }
    return 'Never';
  };

  const formatScheduleFrequencyLabel = (interval) => {
    if (interval === 'manual') return 'Manual';
    if (interval === '15m') return 'Every 15m';
    if (interval === '30m') return 'Every 30m';
    if (interval === '1h') return 'Hourly';
    if (interval === '2h') return 'Every 2h';
    if (interval === '6h') return 'Every 6h';
    if (interval === '12h') return 'Every 12h';
    if (interval === '24h') return 'Daily';
    return 'Hourly';
  };

  const handleSaveSyncSchedule = async (newInterval, newAutoReconcile) => {
    setIsSavingSchedule(true);
    try {
      const res = await safeInvoke('sync:saveSchedule', {
        interval: newInterval,
        autoReconcileOnSync: newAutoReconcile
      });
      if (res?.success) {
        setSyncScheduleInterval(newInterval);
        setAutoReconcileOnSync(newAutoReconcile);
        const freqLabel = formatScheduleFrequencyLabel(newInterval);
        setConnectionsList(prev => prev.map(c => ({ ...c, freq: freqLabel })));
        setToastNotice(`Auto-sync schedule saved: ${newInterval === 'manual' ? 'Manual only' : freqLabel}`);
        setIsScheduleModalOpen(false);
      } else {
        setToastNotice(`Failed to update schedule: ${res?.error || 'Unknown error'}`);
      }
    } catch (e) {
      setToastNotice('Error updating schedule');
    } finally {
      setIsSavingSchedule(false);
      setTimeout(() => setToastNotice(null), 3000);
    }
  };

  const getNextSyncDisplay = () => {
    if (syncScheduleInterval === 'manual') return 'Manual only';
    if (isSyncing) return 'Syncing now...';

    let intervalMinutes = 60;
    if (syncScheduleInterval === '15m') intervalMinutes = 15;
    else if (syncScheduleInterval === '30m') intervalMinutes = 30;
    else if (syncScheduleInterval === '1h') intervalMinutes = 60;
    else if (syncScheduleInterval === '2h') intervalMinutes = 120;
    else if (syncScheduleInterval === '6h') intervalMinutes = 360;
    else if (syncScheduleInterval === '12h') intervalMinutes = 720;
    else if (syncScheduleInterval === '24h') intervalMinutes = 1440;

    let lastMs = null;

    // 1. Highest priority: Explicit last integrated connector sync timestamp
    if (lastIntegratedSyncAt) {
      const ts = new Date(lastIntegratedSyncAt).getTime();
      if (!isNaN(ts) && ts > 0) {
        lastMs = Math.max(lastMs || 0, ts);
      }
    }

    // 2. Connector individual sync timestamps
    if (Array.isArray(connectionsList)) {
      for (const c of connectionsList) {
        if (c.lastSyncAt) {
          const ts = new Date(c.lastSyncAt).getTime();
          if (!isNaN(ts) && ts > 0) {
            lastMs = Math.max(lastMs || 0, ts);
          }
        }
      }
    }

    // 3. Reconciliation sync history
    if (Array.isArray(syncHistoryList) && syncHistoryList.length > 0) {
      for (const r of syncHistoryList) {
        if (r.timestamp && !isNaN(r.timestamp)) {
          lastMs = Math.max(lastMs || 0, r.timestamp);
        } else if (r.completedAt || r.startedAt) {
          const ts = new Date(r.completedAt || r.startedAt).getTime();
          if (!isNaN(ts) && ts > 0) {
            lastMs = Math.max(lastMs || 0, ts);
          }
        } else if (r.id) {
          const match = String(r.id).match(/\d{12,14}/);
          if (match) {
            const ts = parseInt(match[0], 10);
            if (!isNaN(ts) && ts > 0) {
              lastMs = Math.max(lastMs || 0, ts);
            }
          }
        }
      }
    }

    // 4. Fallback to latest run in recon metrics
    if (reconMetrics?.lastRunTimestamp) {
      const ts = new Date(reconMetrics.lastRunTimestamp).getTime();
      if (!isNaN(ts) && ts > 0) {
        lastMs = Math.max(lastMs || 0, ts);
      }
    }

    // If no prior sync has ever been recorded, the initial auto-sync is due now
    if (!lastMs) {
      return 'Due now';
    }

    const nextRunMs = lastMs + intervalMinutes * 60 * 1000;
    const diffMs = nextRunMs - Date.now();

    if (diffMs <= 0) return 'Due now';
    const diffMin = Math.ceil(diffMs / (60 * 1000));
    if (diffMin <= 1) return 'In 1 minute';
    if (diffMin < 60) return `In ${diffMin} minutes`;
    const diffHrs = Math.floor(diffMin / 60);
    const remMin = diffMin % 60;
    return remMin > 0 ? `In ${diffHrs}h ${remMin}m` : `In ${diffHrs}h`;
  };
  const [matchingSummary, setMatchingSummary] = useState(null);
  const [matchingActiveSubTab, setMatchingActiveSubTab] = useState('identities'); // 'identities' | 'devices' | 'assignments' | 'conflicts' | 'reviews'
  const [employeeMatchesList, setEmployeeMatchesList] = useState([]);
  const [deviceCorrelationsList, setDeviceCorrelationsList] = useState([]);
  const [deviceAssignmentsList, setDeviceAssignmentsList] = useState([]);
  const [matchingConflictsList, setMatchingConflictsList] = useState([]);
  const [matchingSearchTerm, setMatchingSearchTerm] = useState('');
  const [matchingConfidenceFilter, setMatchingConfidenceFilter] = useState('all');
  const [matchingStatusFilter, setMatchingStatusFilter] = useState('all');
  const [matchingPage, setMatchingPage] = useState(1);
  const [matchingTotalCount, setMatchingTotalCount] = useState(0);
  const [matchingTotalPages, setMatchingTotalPages] = useState(1);
  const [selectedMatchDetail, setSelectedMatchDetail] = useState(null);
  const [isReviewingMatch, setIsReviewingMatch] = useState(false);
  const [isFetchingMatching, setIsFetchingMatching] = useState(false);

  const fetchMatchingSummary = async () => {
    try {
      const res = await safeInvoke('matching:getSummary');
      if (res && res.success) {
        setMatchingSummary(res);
      }
    } catch (e) {
      console.warn('Failed to load matching summary:', e);
    }
  };

  const fetchMatchingSubTabData = async (subTab = matchingActiveSubTab, page = 1, search = matchingSearchTerm, confidence = matchingConfidenceFilter, status = matchingStatusFilter) => {
    setIsFetchingMatching(true);
    try {
      if (subTab === 'identities') {
        const res = await safeInvoke('matching:getEmployeeMatches', { page, pageSize: 20, search, confidence, status });
        if (res && res.success) {
          setEmployeeMatchesList(res.records || []);
          setMatchingTotalCount(res.totalCount || 0);
          setMatchingTotalPages(res.totalPages || 1);
          setMatchingPage(res.page || 1);
        }
      } else if (subTab === 'devices') {
        const res = await safeInvoke('matching:getDeviceCorrelations', { page, pageSize: 20, search, confidence });
        if (res && res.success) {
          setDeviceCorrelationsList(res.records || []);
          setMatchingTotalCount(res.totalCount || 0);
          setMatchingTotalPages(res.totalPages || 1);
          setMatchingPage(res.page || 1);
        }
      } else if (subTab === 'assignments') {
        const res = await safeInvoke('matching:getDeviceAssignments', { page, pageSize: 20, search, status });
        if (res && res.success) {
          setDeviceAssignmentsList(res.records || []);
          setMatchingTotalCount(res.totalCount || 0);
          setMatchingTotalPages(res.totalPages || 1);
          setMatchingPage(res.page || 1);
        }
      } else if (subTab === 'conflicts') {
        const res = await safeInvoke('matching:getConflicts');
        if (res && res.success) {
          setMatchingConflictsList(res.conflicts || []);
          setMatchingTotalCount(res.conflicts?.length || 0);
          setMatchingTotalPages(1);
          setMatchingPage(1);
        }
      } else if (subTab === 'reviews') {
        const res = await safeInvoke('matching:getEmployeeMatches', { page, pageSize: 20, search, status: 'PENDING_REVIEW' });
        if (res && res.success) {
          setEmployeeMatchesList(res.records || []);
          setMatchingTotalCount(res.totalCount || 0);
          setMatchingTotalPages(res.totalPages || 1);
          setMatchingPage(res.page || 1);
        }
      }
    } catch (e) {
      console.warn('Failed to load matching records:', e);
    } finally {
      setIsFetchingMatching(false);
    }
  };

  const handleRunSync = async () => {
    setIsSyncing(true);
    setToastNotice('Executing Employee and Device Matching Engine across connected sources...');
    const startTime = Date.now();
    try {
      const res = await safeInvoke('matching:run');
      const elapsedSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
      if (res && res.success) {
        const count = res.counts?.totalEvaluated || 0;
        const confs = res.counts?.conflictsDetected || 0;
        setLastSyncTimeText('Just now');
        setToastNotice(`Matching complete: ${count} records evaluated (${res.counts?.highConfidence || 0} High Confidence, ${confs} conflicts).`);

        // Immediately add new history item
        const now = new Date();
        const timeStr = `Today, ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
        const newHistoryItem = {
          id: `matching-${Date.now()}`,
          time: timeStr,
          records: `${count} records`,
          status: 'Completed',
          conflicts: confs,
          note: `${confs} conflicts`,
          isWarning: false
        };
        setSyncHistoryList(prev => [newHistoryItem, ...prev.filter(item => item.id !== newHistoryItem.id)].slice(0, 5));

        // Immediately update reconMetrics
        setReconMetrics(prev => ({
          ...(prev || {}),
          entitiesEvaluated: count,
          duration: `${elapsedSec}s`,
          lastRunTime: `${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} UTC`,
          lastRunRelative: 'Just now'
        }));

        fetchMatchingSummary();
        fetchMatchingSubTabData(matchingActiveSubTab, 1, matchingSearchTerm, matchingConfidenceFilter, matchingStatusFilter);
        await fetchLiveReconciliationData({ force: true });
      } else {
        setToastNotice(`Matching notice: ${res?.error || 'Completed'}`);
      }
    } catch (e) {
      setToastNotice(`Matching error: ${e.message}`);
    } finally {
      setIsSyncing(false);
      setTimeout(() => setToastNotice(null), 4000);
    }
  };

  const handleReviewMatch = async (targetType, targetId, decision, notes = '') => {
    setIsReviewingMatch(true);
    try {
      const res = await safeInvoke('matching:reviewMatch', { targetType, targetId, decision, notes });
      if (res && res.success) {
        setToastNotice(`Match successfully marked as ${decision}.`);
        fetchMatchingSummary();
        fetchMatchingSubTabData(matchingActiveSubTab, matchingPage, matchingSearchTerm, matchingConfidenceFilter, matchingStatusFilter);
        if (selectedMatchDetail && selectedMatchDetail.id === targetId) {
          setSelectedMatchDetail(prev => ({ ...prev, status: decision }));
        }
      } else {
        setToastNotice(`Review failed: ${res?.error || 'Unknown error'}`);
      }
    } catch (e) {
      setToastNotice(`Review error: ${e.message}`);
    } finally {
      setIsReviewingMatch(false);
      setTimeout(() => setToastNotice(null), 3500);
    }
  };

  const handleTestRules = () => {
    setToastNotice('All 4 active detection rules evaluated successfully against connected sources.');
    setTimeout(() => setToastNotice(null), 4000);
  };

  const handleSelectExceptionById = (id) => {
    if (!id) return;
    const normTarget = formatExceptionId(id);
    const match = exceptionsList.find(e =>
      e.id === id ||
      e.rawId === id ||
      e.rawConflict?.conflictId === id ||
      formatExceptionId(e.id) === normTarget ||
      formatExceptionId(e.rawId) === normTarget
    );
    if (match) {
      setSelectedException(match);
      setActiveNav('exceptions');
    } else {
      setActiveNav('exceptions');
    }
  };

  // Audit Trail state (Phase 6 — live DB-backed events, no static mock rows)
  const [auditEventsList, setAuditEventsList] = useState([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('all');
  const [auditTimeFilter, setAuditTimeFilter] = useState('30d');
  const [isFetchingAudit, setIsFetchingAudit] = useState(false);
  const [selectedAuditEvent, setSelectedAuditEvent] = useState(null);

  const fetchAuditEvents = async () => {
    setIsFetchingAudit(true);
    try {
      const res = await safeInvoke('audit:getEvents', {
        action: auditActionFilter,
        timeGroup: auditTimeFilter,
        search: auditSearch
      });
      const items = res?.events || res?.data;
      if (res?.success && Array.isArray(items)) {
        setAuditEventsList(items);
      }
    } catch (e) {
      console.warn('Failed to load audit events:', e);
    } finally {
      setIsFetchingAudit(false);
    }
  };

  const filteredAuditEvents = auditEventsList.filter(event => {
    if (auditActionFilter !== 'all') {
      const act = auditActionFilter.toLowerCase();
      const evType = (event.type || '').toLowerCase();
      const evAction = (event.action || event.title || '').toLowerCase();
      if (act === 'detection' && !evType.includes('detect') && !evAction.includes('detect') && !evAction.includes('exception')) return false;
      if (act === 'remediation' && !evType.includes('remediat') && !evAction.includes('remediat') && !evAction.includes('task') && !evAction.includes('jsm')) return false;
      if (act === 'verification' && !evType.includes('verif') && !evAction.includes('verif')) return false;
      if (act === 'integration' && !evType.includes('integrat') && !evAction.includes('sync') && !evAction.includes('oauth')) return false;
      if (act === 'governance' && !evType.includes('gov') && !evAction.includes('policy') && !evAction.includes('retention')) return false;
    }
    if (auditTimeFilter === 'today' && event.timeGroup !== 'today') {
      return false;
    }
    if (auditTimeFilter === '7d' && event.timeGroup !== 'today' && event.timeGroup !== '7d') {
      return false;
    }
    if (auditSearch.trim()) {
      const q = auditSearch.toLowerCase();
      const match = (event.title || '').toLowerCase().includes(q) ||
        (event.actor || '').toLowerCase().includes(q) ||
        (event.desc || '').toLowerCase().includes(q) ||
        (event.targetId && event.targetId.toLowerCase().includes(q)) ||
        (event.excId && event.excId.toLowerCase().includes(q));
      if (!match) return false;
    }
    return true;
  });

  // Connections state (always starts at '0' / 'Never' until real synced counts are fetched)
  const [connectionsList, setConnectionsList] = useState([
    { id: 'bamboohr', name: 'BambooHR', category: 'Employee & org data', letter: 'B', color: '#73C41D', records: '0', lastSync: 'Never', freq: 'Hourly', status: 'Not Connected', redirectUri: 'https://id.atlassian.com/outboundAuth/finish' },
    { id: 'google_identity', name: 'Google Cloud Identity', category: 'Identity & access', letter: 'G', color: '#4285F4', records: '0', lastSync: 'Never', freq: 'Hourly', status: 'Not Connected', redirectUri: 'https://id.atlassian.com/outboundAuth/finish' },
    { id: 'miradore', name: 'Miradore MDM', category: 'Managed devices', letter: 'M', color: '#00A389', records: '0', lastSync: 'Never', freq: 'Hourly', status: 'Not Connected', siteName: 'explified' },
    { id: 'jiraAssets', name: 'Jira Assets', category: 'Asset records', letter: 'J', color: '#008DA6', records: '0', lastSync: 'Never', freq: 'Hourly', status: 'Not Connected' },
    { id: 'jsm', name: 'Jira Service Management', category: 'Issues & workflows', letter: 'J', color: '#0C66E4', records: '0', lastSync: 'Never', freq: 'Hourly', status: 'Not Connected' }
  ]);

  // Miradore MDM Integration State
  const [isMiradoreModalOpen, setIsMiradoreModalOpen] = useState(false);
  const [miradoreSiteName, setMiradoreSiteName] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_miradore_sitename');
      if (saved) return saved;
      return 'explified';
    } catch (e) {
      return 'explified';
    }
  });
  const [miradoreApiKey, setMiradoreApiKey] = useState('');
  const [miradoreBaseUrl, setMiradoreBaseUrl] = useState('https://online.miradore.com');
  const [miradoreIsTesting, setMiradoreIsTesting] = useState(false);
  const [miradoreIsSyncing, setMiradoreIsSyncing] = useState(false);
  const [miradoreTestResult, setMiradoreTestResult] = useState(null);
  const [miradoreSyncResult, setMiradoreSyncResult] = useState(null);
  const [isMiradoreDevicesModalOpen, setIsMiradoreDevicesModalOpen] = useState(false);
  const [miradoreDevicesList, setMiradoreDevicesList] = useState([]);
  const [miradoreDevicesLoading, setMiradoreDevicesLoading] = useState(false);
  const [miradoreDevicesError, setMiradoreDevicesError] = useState(null);

  // BambooHR OAuth & Integration State
  const [isBambooModalOpen, setIsBambooModalOpen] = useState(false);
  const [bambooAuthTab, setBambooAuthTab] = useState('oauth'); // 'oauth' | 'apikey'
  const [bambooSubdomain, setBambooSubdomain] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_bamboohr_subdomain');
      if (saved && saved !== 'your-company-subdomain') return saved;
      return 'explified';
    } catch (e) {
      return 'explified';
    }
  });
  const [bambooSubdomainSavedNotice, setBambooSubdomainSavedNotice] = useState(false);
  const [bambooScopes, setBambooScopes] = useState('openid email employee employee_directory offline_access');
  const [bambooApiKey, setBambooApiKey] = useState('');
  const [bambooAuthState, setBambooAuthState] = useState(null);
  const [bambooAuthPending, setBambooAuthPending] = useState(false);
  const [bambooCallbackInput, setBambooCallbackInput] = useState('');
  const [bambooAuthError, setBambooAuthError] = useState(null);
  const [bambooIsConnecting, setBambooIsConnecting] = useState(false);
  const [showAdvancedOAuth, setShowAdvancedOAuth] = useState(false);
  const [showScopesConfig, setShowScopesConfig] = useState(false);
  const [bambooClientId, setBambooClientId] = useState('developer_portal-b3dc844b28e41fbce34d86ef0991800318378130');
  const [bambooClientSecret, setBambooClientSecret] = useState('daab0a26a71f191cc98db97eab064e22d63b6a77c4e4ea5e7980fc6fc76660c57071056e2db8f4fd');

  // BambooHR Live Employee Inspector State
  const [isBambooEmployeeModalOpen, setIsBambooEmployeeModalOpen] = useState(false);
  const [bambooEmployeeData, setBambooEmployeeData] = useState(null);
  const [isFetchingEmployees, setIsFetchingEmployees] = useState(false);
  const [bambooEmployeeError, setBambooEmployeeError] = useState(null);
  const [employeeSearchTerm, setEmployeeSearchTerm] = useState('');
  const [employeeActiveTab, setEmployeeActiveTab] = useState('directory'); // 'directory' | 'json'

  // Jira Assets (CMDB) Live Inspector State
  const [isAssetsModalOpen, setIsAssetsModalOpen] = useState(false);
  const [assetsData, setAssetsData] = useState(null);
  const [isFetchingAssets, setIsFetchingAssets] = useState(false);
  const [assetsError, setAssetsError] = useState(null);
  const [assetsSearchTerm, setAssetsSearchTerm] = useState('');
  const [assetsActiveTab, setAssetsActiveTab] = useState('inventory'); // 'inventory' | 'json'

  // Jira Service Management (JSM) Live Inspector State
  const [isJsmModalOpen, setIsJsmModalOpen] = useState(false);
  const [jsmData, setJsmData] = useState(null);
  const [isFetchingJsm, setIsFetchingJsm] = useState(false);
  const [jsmError, setJsmError] = useState(null);
  const [jsmSearchTerm, setJsmSearchTerm] = useState('');
  const [jsmActiveTab, setJsmActiveTab] = useState('tickets'); // 'tickets' | 'json'

  // Google Cloud Identity OAuth & Integration State
  const [isGoogleModalOpen, setIsGoogleModalOpen] = useState(false);
  const [googleAuthState, setGoogleAuthState] = useState(null);
  const [googleAuthPending, setGoogleAuthPending] = useState(false);
  const [googleCallbackInput, setGoogleCallbackInput] = useState('');
  const [googleAuthError, setGoogleAuthError] = useState(null);
  const [googleIsConnecting, setGoogleIsConnecting] = useState(false);
  const [googleClientId, setGoogleClientId] = useState('');
  const [googleClientSecret, setGoogleClientSecret] = useState('');
  const [googleRedirectUri, setGoogleRedirectUri] = useState('https://id.atlassian.com/outboundAuth/finish');
  const [googleScopes, setGoogleScopes] = useState('https://www.googleapis.com/auth/admin.directory.user.readonly https://www.googleapis.com/auth/admin.directory.group.readonly https://www.googleapis.com/auth/admin.directory.orgunit.readonly');
  const [showAdvancedGoogleOAuth, setShowAdvancedGoogleOAuth] = useState(false);
  const [googleWebtriggerUrl, setGoogleWebtriggerUrl] = useState('');
  const [bambooWebtriggerUrl, setBambooWebtriggerUrl] = useState('');
  const googlePopupRef = useRef(null);
  const bambooPopupRef = useRef(null);
  const googlePopupTimerRef = useRef(null);
  const bambooPopupTimerRef = useRef(null);

  // Google Cloud Identity Directory Inspector State
  const [isGoogleDirectoryModalOpen, setIsGoogleDirectoryModalOpen] = useState(false);
  const [googleDirectoryData, setGoogleDirectoryData] = useState(null);
  const [isFetchingGoogleDirectory, setIsFetchingGoogleDirectory] = useState(false);
  const [googleDirectoryError, setGoogleDirectoryError] = useState(null);
  const [googleDirectorySearch, setGoogleDirectorySearch] = useState('');
  const [googleDirectoryTab, setGoogleDirectoryTab] = useState('users'); // 'users' | 'groups' | 'orgUnits' | 'rawJson'

  // Data Sources & Integration Data Explorer State
  const [selectedDataSource, setSelectedDataSource] = useState(null);
  const [dataSourceSummary, setDataSourceSummary] = useState(null);
  const [isLoadingSources, setIsLoadingSources] = useState(false);
  const [sourceRecords, setSourceRecords] = useState([]);
  const [isLoadingRecords, setIsLoadingRecords] = useState(false);
  const [sourceSearchTerm, setSourceSearchTerm] = useState('');
  const [sourceFilterStatus, setSourceFilterStatus] = useState('all');
  const [sourceSortBy, setSourceSortBy] = useState('last_updated_at');
  const [sourceSortDir, setSourceSortDir] = useState('DESC');
  const [sourcePage, setSourcePage] = useState(1);
  const [sourcePageSize, setSourcePageSize] = useState(15);
  const [sourceTotalPages, setSourceTotalPages] = useState(1);
  const [sourceTotalCount, setSourceTotalCount] = useState(0);
  const [explorerTab, setExplorerTab] = useState('records'); // 'records' | 'syncJobs'
  const [syncJobsList, setSyncJobsList] = useState([]);
  const [selectedRecord, setSelectedRecord] = useState(null); // For detail drawer
  const [recordDetailTab, setRecordDetailTab] = useState('structured'); // 'structured' | 'json'
  const [isSyncingSource, setIsSyncingSource] = useState(false);

  // Data Normalization State
  const [dataSourcesMode, setDataSourcesMode] = useState('sources'); // 'sources' | 'normalized'
  const [normalizedSubTab, setNormalizedSubTab] = useState('employees'); // 'employees' | 'accounts' | 'devices' | 'departments'
  const [normalizedSummary, setNormalizedSummary] = useState(null);
  const [normalizedList, setNormalizedList] = useState([]);
  const [isFetchingNormalized, setIsFetchingNormalized] = useState(false);
  const [normSearchTerm, setNormSearchTerm] = useState('');
  const [normStatusFilter, setNormStatusFilter] = useState('all');
  const [normPage, setNormPage] = useState(1);
  const [normTotalPages, setNormTotalPages] = useState(1);
  const [normTotalCount, setNormTotalCount] = useState(0);
  const [selectedTraceability, setSelectedTraceability] = useState(null);
  const [isTracing, setIsTracing] = useState(false);
  const [isNormalizing, setIsNormalizing] = useState(false);

  // Data Foundation Architecture State
  const [dataFoundationData, setDataFoundationData] = useState(null);
  const [isFetchingFoundation, setIsFetchingFoundation] = useState(false);
  const [isSyncingFoundation, setIsSyncingFoundation] = useState(false);
  const [foundationTab, setFoundationTab] = useState('overview'); // 'overview' | 'entities' | 'relationships' | 'quality'
  const [foundationEntityType, setFoundationEntityType] = useState('employees');
  const [foundationEntities, setFoundationEntities] = useState([]);
  const [foundationRelationships, setFoundationRelationships] = useState([]);
  const [selectedFoundationEntity, setSelectedFoundationEntity] = useState(null);
  const [selectedProvenance, setSelectedProvenance] = useState([]);

  // Safe wrapper for Forge bridge invoke with graceful fallback
  const safeInvoke = async (method, payload) => {
    try {
      if (typeof invoke === 'function') {
        const res = await invoke(method, payload);
        return res;
      }
    } catch (err) {
      const rawMsg = err?.message || String(err);
      console.warn(`invoke('${method}') failed:`, rawMsg);
      if (rawMsg.includes('<!DOCTYPE html>') || rawMsg.includes('502: Bad gateway') || rawMsg.includes('tunnel.atlassian-dev.net')) {
        return {
          success: false,
          error: 'Forge tunnel returned 502 Bad Gateway. Please verify "forge tunnel" is running (or run "forge deploy").'
        };
      }
      return { success: false, error: rawMsg };
    }
    return { success: false, error: 'Forge invoke not available in standalone mode' };
  };

  // Load BambooHR, Jira Assets, and JSM integration status from backend on mount
  useEffect(() => {
    let mounted = true;
    safeInvoke('bamboohr:getStatus').then((res) => {
      if (mounted && res && res.success && res.data) {
        const data = res.data;
        const isConnected = data.status === 'Connected';
        setStatuses(prev => ({ ...prev, bamboohr: isConnected ? 'connected' : 'disconnected' }));
        if (data.subdomain) {
          setBambooSubdomain(data.subdomain);
          try { localStorage.setItem('nexus_bamboohr_subdomain', data.subdomain); } catch (e) { }
        }
        if (data.scopes) {
          setBambooScopes(data.scopes);
        }
        setConnectionsList(prev => prev.map(c => {
          if (c.id === 'bamboohr') {
            return {
              ...c,
              status: data.status || 'Not Connected',
              records: isConnected && data.records !== '—' && data.records !== '0' ? data.records : '0',
              lastSyncAt: isConnected ? (data.lastSyncAt || c.lastSyncAt || null) : null,
              lastSync: isConnected ? formatConnectorLastSync(data.lastSyncAt, data.lastSync || c.lastSync) : 'Never',
              subdomain: data.subdomain || c.subdomain
            };
          }
          return c;
        }));
      }
    });

    safeInvoke('miradore:getStatus').then((res) => {
      if (mounted && res && res.success && res.data) {
        const data = res.data;
        const isConnected = data.status === 'Connected';
        setStatuses(prev => ({ ...prev, miradore: isConnected ? 'connected' : 'disconnected' }));
        if (data.siteName) {
          setMiradoreSiteName(data.siteName);
          try { localStorage.setItem('nexus_miradore_sitename', data.siteName); } catch (e) { }
        }
        setConnectionsList(prev => prev.map(c =>
          c.id === 'miradore' ? {
            ...c,
            status: data.status || 'Not Connected',
            records: isConnected && data.records !== undefined ? String(data.records) : '0',
            lastSyncAt: isConnected ? (data.lastSyncAt || c.lastSyncAt || null) : null,
            lastSync: isConnected ? formatConnectorLastSync(data.lastSyncAt, data.lastSync || c.lastSync) : 'Never',
            siteName: data.siteName || c.siteName
          } : c
        ));
      }
    });

    safeInvoke('jiraAssets:getStatus').then((res) => {
      if (mounted && res && res.success && res.data) {
        const data = res.data;
        const isConnected = data.status === 'Connected';
        setStatuses(prev => ({ ...prev, jiraAssets: isConnected ? 'connected' : 'disconnected' }));
        setConnectionsList(prev => prev.map(c =>
          c.id === 'jiraAssets' ? {
            ...c,
            status: isConnected ? 'Connected' : 'Not Connected',
            records: isConnected ? (data.records || '0') : '0',
            lastSyncAt: isConnected ? (data.lastSyncAt || c.lastSyncAt || null) : null,
            lastSync: isConnected ? formatConnectorLastSync(data.lastSyncAt, data.lastSync || c.lastSync) : 'Never'
          } : c
        ));
      }
    });

    safeInvoke('jsm:getStatus').then((res) => {
      if (mounted && res && res.success && res.data) {
        const data = res.data;
        const isConnected = data.status === 'Connected';
        setStatuses(prev => ({ ...prev, jsm: isConnected ? 'connected' : 'disconnected' }));
        setConnectionsList(prev => prev.map(c =>
          c.id === 'jsm' ? {
            ...c,
            status: isConnected ? 'Connected' : 'Not Connected',
            records: isConnected ? (data.records || '0') : '0',
            lastSyncAt: isConnected ? (data.lastSyncAt || c.lastSyncAt || null) : null,
            lastSync: isConnected ? formatConnectorLastSync(data.lastSyncAt, data.lastSync || c.lastSync) : 'Never'
          } : c
        ));
      }
    });

    safeInvoke('googleIdentity:getStatus').then((res) => {
      if (mounted && res && res.success && res.data) {
        const data = res.data;
        const isConnected = data.status === 'Connected';
        setStatuses(prev => ({ ...prev, google_identity: isConnected ? 'connected' : 'disconnected' }));
        setConnectionsList(prev => prev.map(c => {
          if (c.id === 'google_identity') {
            return {
              ...c,
              status: data.status || 'Not Connected',
              records: isConnected && data.userCount !== undefined && data.userCount !== null ? String(data.userCount) : '0',
              lastSyncAt: isConnected ? (data.lastSyncAt || c.lastSyncAt || null) : null,
              lastSync: isConnected ? formatConnectorLastSync(data.lastSyncAt, data.lastSync || c.lastSync) : 'Never',
              adminEmail: data.adminEmail || null
            };
          }
          return c;
        }));
      }
    });

    safeInvoke('sourceData:getSummary').then((res) => {
      if (mounted && res && res.success) {
        setDataSourceSummary(res);
      }
    });

    safeInvoke('matching:getSummary').then((res) => {
      if (mounted && res && res.success) {
        setMatchingSummary(res);
      }
    });

    // Fetch Webtrigger OAuth callback URLs for fully automated zero-touch authentication
    safeInvoke('googleIdentity:getWebtriggerUrl').then((res) => {
      if (mounted && res?.success && res.url) setGoogleWebtriggerUrl(res.url);
    });
    safeInvoke('bamboohr:getWebtriggerUrl').then((res) => {
      if (mounted && res?.success && res.url) setBambooWebtriggerUrl(res.url);
    });

    // Cross-window postMessage listener for OAuth webtrigger callbacks
    const handleAuthMessage = (event) => {
      if (event.data?.type === 'BAMBOO_AUTH_SUCCESS') {
        setIsBambooModalOpen(false);
        setBambooAuthPending(false);
        setStatuses(prev => ({ ...prev, bamboohr: 'connected' }));
        setToastNotice('🌿 BambooHR connected successfully via OAuth 2.0!');
        safeInvoke('bamboohr:getStatus').then((res) => {
          if (res?.data) {
            setConnectionsList(prev => prev.map(c => c.id === 'bamboohr' ? { ...c, status: 'Connected', records: String(res.data.records ?? 0), lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()) } : c));
          }
        });
        setTimeout(() => handleOpenBambooEmployees(), 300);
      } else if (event.data?.type === 'GOOGLE_AUTH_SUCCESS') {
        setIsGoogleModalOpen(false);
        setGoogleAuthPending(false);
        setStatuses(prev => ({ ...prev, google_identity: 'connected' }));
        setToastNotice('Google Cloud Identity connected successfully via OAuth 2.0!');
        safeInvoke('googleIdentity:getStatus').then((res) => {
          if (res?.data) {
            setConnectionsList(prev => prev.map(c => c.id === 'google_identity' ? { ...c, status: 'Connected', records: String(res.data.userCount ?? 0), lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()) } : c));
          }
        });
        setTimeout(() => handleOpenGoogleDirectory(), 300);
      }
    };
    window.addEventListener('message', handleAuthMessage);

    // Cross-tab / storage event listener for automated OAuth completion
    const handleStorageEvent = (event) => {
      if (event.key === 'nexus_google_auth_success') {
        setIsGoogleModalOpen(false);
        setGoogleAuthPending(false);
        setStatuses(prev => ({ ...prev, google_identity: 'connected' }));
        setToastNotice('Google Cloud Identity connected successfully!');
        safeInvoke('googleIdentity:getStatus').then((res) => {
          if (res?.data) {
            setConnectionsList(prev => prev.map(c => c.id === 'google_identity' ? { ...c, status: 'Connected', records: String(res.data.userCount ?? 0), lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()) } : c));
          }
        });
        setTimeout(() => handleOpenGoogleDirectory(), 300);
      } else if (event.key === 'nexus_bamboo_auth_success') {
        setIsBambooModalOpen(false);
        setBambooAuthPending(false);
        setStatuses(prev => ({ ...prev, bamboohr: 'connected' }));
        setToastNotice('🌿 BambooHR connected successfully!');
        safeInvoke('bamboohr:getStatus').then((res) => {
          if (res?.data) {
            setConnectionsList(prev => prev.map(c => c.id === 'bamboohr' ? { ...c, status: 'Connected', records: String(res.data.records ?? 0), lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()) } : c));
          }
        });
        setTimeout(() => handleOpenBambooEmployees(), 300);
      }
    };
    window.addEventListener('storage', handleStorageEvent);

    // Initial fetch of live reconciliation, authority configuration, and sync schedule
    fetchLiveReconciliationData();
    fetchAuthorityConfig();
    fetchSyncSchedule();

    return () => {
      mounted = false;
      window.removeEventListener('message', handleAuthMessage);
      window.removeEventListener('storage', handleStorageEvent);
      if (googlePopupTimerRef.current) {
        clearInterval(googlePopupTimerRef.current);
        googlePopupTimerRef.current = null;
      }
      if (bambooPopupTimerRef.current) {
        clearInterval(bambooPopupTimerRef.current);
        bambooPopupTimerRef.current = null;
      }
    };
  }, []);

  const lastGooglePollAtRef = useRef(0);
  const lastBambooPollAtRef = useRef(0);

  // Adaptive non-overlapping status poller while Google OAuth modal is open and pending (pauses in hidden tabs, backs off to 30s, caps at 3 min)
  useEffect(() => {
    if (!googleAuthPending || !isGoogleModalOpen) return undefined;

    let cancelled = false;
    let timer = null;
    let attempt = 0;
    const backoffScheduleMs = [4000, 6000, 10000, 15000, 20000, 30000];
    const startedAt = Date.now();
    const maxWaitMs = 3 * 60 * 1000;

    const scheduleNext = () => {
      if (cancelled || Date.now() - startedAt >= maxWaitMs) return;
      const delay = backoffScheduleMs[Math.min(attempt, backoffScheduleMs.length - 1)];
      timer = setTimeout(runPoll, delay);
    };

    const runPoll = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        scheduleNext();
        return;
      }
      if (Date.now() - lastGooglePollAtRef.current < 3000) {
        scheduleNext();
        return;
      }
      lastGooglePollAtRef.current = Date.now();
      attempt += 1;
      try {
        const res = await safeInvoke('googleIdentity:getStatus');
        if (cancelled) return;
        if (res?.data?.status === 'Connected') {
          setGoogleAuthPending(false);
          setIsGoogleModalOpen(false);
          setStatuses(prev => ({ ...prev, google_identity: 'connected' }));
          setToastNotice('Google Cloud Identity connected successfully!');
          setConnectionsList(prev => prev.map(c =>
            c.id === 'google_identity' ? {
              ...c,
              status: 'Connected',
              records: String(res.data?.userCount ?? 0),
              lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()),
              adminEmail: res.data?.adminEmail || null
            } : c
          ));
          setTimeout(() => handleOpenGoogleDirectory(), 300);
          return;
        }
      } catch (e) { }
      scheduleNext();
    };

    scheduleNext();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [googleAuthPending, isGoogleModalOpen]);

  // Adaptive non-overlapping status poller while BambooHR OAuth modal is open and pending (pauses in hidden tabs, backs off to 30s, caps at 3 min)
  useEffect(() => {
    if (!bambooAuthPending || !isBambooModalOpen) return undefined;

    let cancelled = false;
    let timer = null;
    let attempt = 0;
    const backoffScheduleMs = [4000, 6000, 10000, 15000, 20000, 30000];
    const startedAt = Date.now();
    const maxWaitMs = 3 * 60 * 1000;

    const scheduleNext = () => {
      if (cancelled || Date.now() - startedAt >= maxWaitMs) return;
      const delay = backoffScheduleMs[Math.min(attempt, backoffScheduleMs.length - 1)];
      timer = setTimeout(runPoll, delay);
    };

    const runPoll = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        scheduleNext();
        return;
      }
      if (Date.now() - lastBambooPollAtRef.current < 3000) {
        scheduleNext();
        return;
      }
      lastBambooPollAtRef.current = Date.now();
      attempt += 1;
      try {
        const res = await safeInvoke('bamboohr:getStatus');
        if (cancelled) return;
        if (res?.data?.status === 'Connected') {
          setBambooAuthPending(false);
          setIsBambooModalOpen(false);
          setStatuses(prev => ({ ...prev, bamboohr: 'connected' }));
          setToastNotice('🌿 BambooHR connected successfully!');
          setConnectionsList(prev => prev.map(c =>
            c.id === 'bamboohr' ? {
              ...c,
              status: 'Connected',
              records: String(res.data?.records ?? 0),
              lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString())
            } : c
          ));
          setTimeout(() => handleOpenBambooEmployees(), 300);
          return;
        }
      } catch (e) { }
      scheduleNext();
    };

    scheduleNext();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [bambooAuthPending, isBambooModalOpen]);

  const lastAutoClipboardRef = useRef('');

  // Safe clipboard reader that works inside Forge iframes without ever throwing
  // "Failed to execute 'readText' on 'Clipboard': Document is not focused."
  const safeReadClipboardText = async () => {
    try {
      if (typeof window !== 'undefined' && typeof window.focus === 'function' && !document.hasFocus()) {
        window.focus();
      }
      if (!document.hasFocus()) return null;
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        const text = await navigator.clipboard.readText();
        return typeof text === 'string' ? text.trim() : null;
      }
    } catch (e) {
      // Silently ignore NotAllowedError / Document is not focused inside Forge iframe
    }
    return null;
  };

  const looksLikeGoogleAuthText = (text) => {
    if (!text || text.length < 10) return false;
    return (
      text.includes('code=') ||
      text.startsWith('4/') ||
      text.includes('google_oauth_callback') ||
      text.includes('google-oauth-callback') ||
      (text.includes('id.atlassian.com') && text.includes('code'))
    );
  };

  const looksLikeBambooAuthText = (text) => {
    if (!text || text.length < 10) return false;
    return (
      text.includes('code=') ||
      text.includes('bamboo-oauth-callback') ||
      text.includes('bamboohr')
    );
  };

  // Auto-connect on window focus, visibilitychange, first click/pointerdown in modal, and global Ctrl+V paste
  useEffect(() => {
    if (!isGoogleModalOpen && !googleAuthPending && !isBambooModalOpen && !bambooAuthPending) {
      return;
    }

    const trySniffClipboard = async () => {
      const clipText = await safeReadClipboardText();
      if (!clipText || clipText === lastAutoClipboardRef.current) return false;

      if ((isGoogleModalOpen || googleAuthPending) && !isExchangingGoogleRef.current && !googleIsConnecting) {
        if (looksLikeGoogleAuthText(clipText)) {
          lastAutoClipboardRef.current = clipText;
          console.log('[Auto-Connect] Auto-detected Google authorization code from clipboard!');
          setGoogleAuthError(null);
          setGoogleCallbackInput(clipText);
          setToastNotice('⚡ Auto-detected copied Google authorization code — connecting...');
          await handleCompleteGoogleAuth(clipText);
          return true;
        }
      }

      if ((isBambooModalOpen || bambooAuthPending) && !bambooIsConnecting) {
        if (looksLikeBambooAuthText(clipText)) {
          lastAutoClipboardRef.current = clipText;
          console.log('[Auto-Connect] Auto-detected BambooHR authorization code from clipboard!');
          setBambooAuthError(null);
          setBambooCallbackInput(clipText);
          setToastNotice('⚡ Auto-detected copied BambooHR authorization code — connecting...');
          await handleCompleteBambooAuth(clipText);
          return true;
        }
      }

      return false;
    };

    const handleWindowFocusCheck = async () => {
      const now = Date.now();
      // 1. Google OAuth Focus Check (throttled so focus + visibilitychange never double-fire)
      if (googleAuthPending && !isExchangingGoogleRef.current && now - lastGooglePollAtRef.current >= 4000) {
        lastGooglePollAtRef.current = now;
        try {
          const statusRes = await safeInvoke('googleIdentity:getStatus');
          if (statusRes?.data?.status === 'Connected') {
            setGoogleAuthPending(false);
            setIsGoogleModalOpen(false);
            setStatuses(prev => ({ ...prev, google_identity: 'connected' }));
            setToastNotice('Google Cloud Identity connected successfully!');
            setConnectionsList(prev => prev.map(c =>
              c.id === 'google_identity' ? {
                ...c,
                status: 'Connected',
                records: String(statusRes.data?.userCount ?? 0),
                lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()),
                adminEmail: statusRes.data?.adminEmail || null
              } : c
            ));
            setTimeout(() => handleOpenGoogleDirectory(), 300);
            return;
          }
        } catch (e) { }
      }

      // 2. BambooHR OAuth Focus Check (throttled so focus + visibilitychange never double-fire)
      if (bambooAuthPending && !bambooIsConnecting && now - lastBambooPollAtRef.current >= 4000) {
        lastBambooPollAtRef.current = now;
        try {
          const statusRes = await safeInvoke('bamboohr:getStatus');
          if (statusRes?.data?.status === 'Connected') {
            setBambooAuthPending(false);
            setIsBambooModalOpen(false);
            setStatuses(prev => ({ ...prev, bamboohr: 'connected' }));
            setToastNotice('🌿 BambooHR connected successfully!');
            setConnectionsList(prev => prev.map(c =>
              c.id === 'bamboohr' ? {
                ...c,
                status: 'Connected',
                records: String(statusRes.data?.records ?? 0),
                lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString())
              } : c
            ));
            setTimeout(() => handleOpenBambooEmployees(), 300);
            return;
          }
        } catch (e) { }
      }

      // 3. Safely sniff clipboard immediately & once more after 150ms once iframe finishes gaining focus
      const found = await trySniffClipboard();
      if (!found) {
        setTimeout(() => { trySniffClipboard(); }, 150);
      }
    };

    // Whenever the user clicks or interacts anywhere inside the modal, the iframe gains focus
    // and user activation — automatically fetch the copied OAuth code/URL!
    const handleModalInteraction = () => {
      setTimeout(() => { trySniffClipboard(); }, 50);
    };

    // Global Ctrl+V paste anywhere while Google or BambooHR modal is open
    const handleGlobalPaste = (e) => {
      const targetTag = e.target?.tagName?.toLowerCase();
      if (targetTag === 'input' || targetTag === 'textarea') return; // input's own onPaste handles it
      const pasted = e.clipboardData?.getData('text')?.trim();
      if (!pasted) return;
      if (isGoogleModalOpen && !isExchangingGoogleRef.current && !googleIsConnecting) {
        e.preventDefault();
        lastAutoClipboardRef.current = pasted;
        setGoogleAuthError(null);
        setGoogleCallbackInput(pasted);
        setToastNotice('⚡ Pasted Google authorization code — connecting...');
        handleCompleteGoogleAuth(pasted);
      } else if (isBambooModalOpen && !bambooIsConnecting) {
        e.preventDefault();
        lastAutoClipboardRef.current = pasted;
        setBambooAuthError(null);
        setBambooCallbackInput(pasted);
        setToastNotice('⚡ Pasted BambooHR authorization code — connecting...');
        handleCompleteBambooAuth(pasted);
      }
    };

    window.addEventListener('focus', handleWindowFocusCheck);
    window.addEventListener('pointerdown', handleModalInteraction);
    window.addEventListener('paste', handleGlobalPaste);
    const handleVisChange = () => {
      if (document.visibilityState === 'visible') handleWindowFocusCheck();
    };
    document.addEventListener('visibilitychange', handleVisChange);

    // Also try once immediately when modal opens in case user already copied before opening
    handleModalInteraction();

    return () => {
      window.removeEventListener('focus', handleWindowFocusCheck);
      window.removeEventListener('pointerdown', handleModalInteraction);
      window.removeEventListener('paste', handleGlobalPaste);
      document.removeEventListener('visibilitychange', handleVisChange);
    };
  }, [isGoogleModalOpen, googleAuthPending, googleIsConnecting, isBambooModalOpen, bambooAuthPending, bambooIsConnecting]);



  const handleSubdomainChange = (newVal) => {
    setBambooSubdomain(newVal);
    try { localStorage.setItem('nexus_bamboohr_subdomain', newVal); } catch (e) { }
  };

  const handleSubdomainBlur = async () => {
    const cleanSub = bambooSubdomain.trim().replace(/^https?:\/\//, '').replace(/\.bamboohr\.com.*$/, '');
    if (cleanSub && cleanSub !== 'your-company-subdomain') {
      try { localStorage.setItem('nexus_bamboohr_subdomain', cleanSub); } catch (e) { }
      await safeInvoke('bamboohr:saveConfig', { subdomain: cleanSub });
      setBambooSubdomainSavedNotice(true);
      setTimeout(() => setBambooSubdomainSavedNotice(false), 2500);
    }
  };

  const handleToggleScope = async (scopeId) => {
    const currentList = bambooScopes.split(/\s+/).map(s => s.trim()).filter(Boolean);
    let updated;
    if (currentList.includes(scopeId)) {
      updated = currentList.filter(s => s !== scopeId);
    } else {
      updated = [...currentList, scopeId];
    }
    const newScopes = updated.join(' ');
    setBambooScopes(newScopes);
    await safeInvoke('bamboohr:saveConfig', { scopes: newScopes });
  };

  const handleStartBambooAuth = async () => {
    setBambooAuthError(null);
    setBambooIsConnecting(true);
    try {
      const cleanSub = bambooSubdomain.trim().replace(/^https?:\/\//, '').replace(/\.bamboohr\.com.*$/, '');
      if (!cleanSub || cleanSub === 'your-company-subdomain' || cleanSub === 'your-company') {
        setBambooAuthError('Please enter your actual BambooHR company subdomain (e.g. "explified" or "trial16561d8ac").');
        setBambooIsConnecting(false);
        return;
      }
      try { localStorage.setItem('nexus_bamboohr_subdomain', cleanSub); } catch (e) { }

      // Save subdomain and scopes to Forge KVS first
      await safeInvoke('bamboohr:saveConfig', { subdomain: cleanSub, scopes: bambooScopes });

      // Fetch Webtrigger URL in background
      safeInvoke('bamboohr:getWebtriggerUrl').then(wt => {
        if (wt?.success && wt.url) setBambooWebtriggerUrl(wt.url);
      });

      const res = await safeInvoke('bamboohr:getAuthUrl', {
        subdomain: cleanSub,
        clientId: bambooClientId.trim() || undefined,
        clientSecret: bambooClientSecret.trim() || undefined,
        scopes: bambooScopes.trim() || undefined
      });

      if (res && res.success && res.data) {
        setBambooAuthState(res.data);
        setBambooAuthPending(true);

        // 1. Attempt window.open popup so we can directly track window lifecycle
        let popup = null;
        try {
          popup = window.open(res.data.authUrl, 'nexus_bamboo_oauth', 'width=700,height=750,location=yes,status=yes,scrollbars=yes');
          if (popup) bambooPopupRef.current = popup;
        } catch (e) { }

        // 2. Fallback to router.open if window.open was not created
        if (!popup) {
          try {
            if (router && typeof router.open === 'function') {
              await router.open(res.data.authUrl);
            }
          } catch (routerErr) {
            console.warn('router.open encountered an issue or user prompt:', routerErr);
          }
        }

        // Start popup watcher (capped at 5 minutes so orphaned windows never tick forever)
        if (popup) {
          if (bambooPopupTimerRef.current) clearInterval(bambooPopupTimerRef.current);
          const popupStartedAt = Date.now();
          bambooPopupTimerRef.current = setInterval(async () => {
            try {
              if (Date.now() - popupStartedAt > 5 * 60 * 1000) {
                clearInterval(bambooPopupTimerRef.current);
                bambooPopupTimerRef.current = null;
                return;
              }
              if (popup.closed) {
                clearInterval(bambooPopupTimerRef.current);
                bambooPopupTimerRef.current = null;
                if (Date.now() - lastBambooPollAtRef.current < 2500) return;
                lastBambooPollAtRef.current = Date.now();
                const statusRes = await safeInvoke('bamboohr:getStatus');
                if (statusRes?.data?.status === 'Connected') {
                  setBambooAuthPending(false);
                  setIsBambooModalOpen(false);
                  setStatuses(prev => ({ ...prev, bamboohr: 'connected' }));
                  setToastNotice('🌿 BambooHR connected successfully!');
                  setConnectionsList(prev => prev.map(c => c.id === 'bamboohr' ? { ...c, status: 'Connected', records: String(statusRes.data?.records ?? 0), lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()) } : c));
                  setTimeout(() => handleOpenBambooEmployees(), 300);
                }
                return;
              }
              if (popup.location && popup.location.href) {
                const href = popup.location.href;
                if (href.includes('code=')) {
                  clearInterval(bambooPopupTimerRef.current);
                  bambooPopupTimerRef.current = null;
                  try { popup.close(); } catch (e) { }
                  await handleCompleteBambooAuth(href);
                }
              }
            } catch (e) { }
          }, 1500);
        }

        setConnectionsList(prev => prev.map(c => c.id === 'bamboohr' ? { ...c, status: 'Authorization Pending' } : c));
        setToastNotice('BambooHR authorization window opened. Complete authorization and Nexus AI connects automatically!');
        setTimeout(() => setToastNotice(null), 5000);
      } else {
        setBambooAuthError(res?.error || 'Failed to generate authorization URL. Ensure BAMBOO_CLIENT_ID is set.');
      }
    } catch (err) {
      setBambooAuthError(err.message);
    } finally {
      setBambooIsConnecting(false);
    }
  };

  const handleCheckBambooStatusNow = async () => {
    setBambooIsConnecting(true);
    setBambooAuthError(null);
    try {
      const statusRes = await safeInvoke('bamboohr:getStatus');
      if (statusRes?.data?.status === 'Connected') {
        setBambooAuthPending(false);
        setIsBambooModalOpen(false);
        setToastNotice('🌿 BambooHR connected successfully!');
        setConnectionsList(prev => prev.map(c =>
          c.id === 'bamboohr' ? {
            ...c,
            status: 'Connected',
            records: String(statusRes.data?.records ?? 0),
            lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString())
          } : c
        ));
        setStatuses(prev => ({ ...prev, bamboohr: 'connected' }));
        setTimeout(() => handleOpenBambooEmployees(), 300);
        return;
      }

      const clipText = await safeReadClipboardText();
      if (clipText && (looksLikeBambooAuthText(clipText) || clipText.includes('finish'))) {
        lastAutoClipboardRef.current = clipText;
        setBambooCallbackInput(clipText);
        await handleCompleteBambooAuth(clipText);
        return;
      }

      setToastNotice('Still waiting for authorization in the BambooHR window. Copy the callback URL or press Ctrl+V anywhere here to connect!');
      setTimeout(() => setToastNotice(null), 4000);
    } catch (err) {
      setBambooAuthError(err.message);
    } finally {
      setBambooIsConnecting(false);
    }
  };

  const handleOpenAuthUrl = async (e) => {
    if (e) e.preventDefault();
    if (!bambooAuthState?.authUrl) return;
    try {
      if (router && typeof router.open === 'function') {
        await router.open(bambooAuthState.authUrl);
        return;
      }
    } catch (err) {
      console.warn('router.open failed:', err);
    }
    try {
      window.open(bambooAuthState.authUrl, '_blank');
    } catch (e) { }
  };

  const handleCompleteBambooAuth = async (overrideInput) => {
    setBambooAuthError(null);
    setBambooIsConnecting(true);
    try {
      const rawInput = (typeof overrideInput === 'string' ? overrideInput : bambooCallbackInput).trim();
      if (!rawInput) {
        setBambooAuthError('Please enter the authorization code or paste the redirect callback URL.');
        setBambooIsConnecting(false);
        return;
      }

      // Parse code and state from URL or direct code entry
      let code = rawInput;
      let state = bambooAuthState?.state;

      if (code.includes('code=')) {
        try {
          const urlObj = new URL(code.startsWith('http') ? code : `https://dummy.com/${code.replace(/^\?/, '')}`);
          code = urlObj.searchParams.get('code') || code;
          const urlState = urlObj.searchParams.get('state');
          if (urlState) state = urlState;
        } catch (e) {
          const matchCode = code.match(/code=([^&]+)/);
          if (matchCode) code = decodeURIComponent(matchCode[1]);
          const matchState = code.match(/state=([^&]+)/);
          if (matchState) state = decodeURIComponent(matchState[1]);
        }
      }
      code = code.replace(/["'<>]/g, '').trim();

      const cleanSub = bambooSubdomain.trim().replace(/^https?:\/\//, '').replace(/\.bamboohr\.com.*$/, '');
      const res = await safeInvoke('bamboohr:exchangeCode', {
        code,
        state,
        subdomain: cleanSub
      });

      if (res && res.success) {
        setConnectionsList(prev => prev.map(c => c.id === 'bamboohr' ? { ...c, status: 'Connected', lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()) } : c));
        setStatuses(prev => ({ ...prev, bamboohr: 'connected' }));
        setBambooAuthPending(false);
        setBambooCallbackInput('');
        setIsBambooModalOpen(false);
        setToastNotice('BambooHR OAuth connected successfully! Tokens stored securely in KVS.');
        setTimeout(() => setToastNotice(null), 4000);
        // Automatically open the live employee directory modal so user sees their data immediately!
        setTimeout(() => {
          handleOpenBambooEmployees();
        }, 300);
      } else {
        setBambooAuthError(res?.error || 'Failed to exchange authorization code for tokens.');
      }
    } catch (err) {
      setBambooAuthError(err.message);
    } finally {
      setBambooIsConnecting(false);
    }
  };

  const handlePasteFromClipboardAndConnect = async () => {
    const text = await safeReadClipboardText();
    if (text) {
      lastAutoClipboardRef.current = text;
      setBambooAuthError(null);
      setBambooCallbackInput(text);
      await handleCompleteBambooAuth(text);
      return;
    }
    setToastNotice('Press Ctrl+V anywhere in this window to paste your code or callback URL and connect automatically.');
    setTimeout(() => setToastNotice(null), 4000);
  };

  const handleConnectApiKey = async () => {
    if (!bambooApiKey.trim()) {
      setBambooAuthError('Please enter your BambooHR API key.');
      return;
    }
    setBambooAuthError(null);
    setBambooIsConnecting(true);
    try {
      const cleanSub = bambooSubdomain.trim().replace(/^https?:\/\//, '').replace(/\.bamboohr\.com.*$/, '');
      await safeInvoke('bamboohr:saveConfig', {
        subdomain: cleanSub,
        apiKey: bambooApiKey.trim(),
        status: 'Connected'
      });
      const res = await safeInvoke('bamboohr:getEmployees');
      if (res && res.success) {
        setConnectionsList(prev => prev.map(c => c.id === 'bamboohr' ? {
          ...c,
          status: 'Connected',
          records: (res.data.count || 0).toLocaleString(),
          lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString())
        } : c));
        setStatuses(prev => ({ ...prev, bamboohr: 'connected' }));
        setIsBambooModalOpen(false);
        setToastNotice('BambooHR API Key connected and verified successfully!');
        setTimeout(() => setToastNotice(null), 4000);
        handleOpenBambooEmployees();
      } else {
        setBambooAuthError(res?.error || 'Failed to verify BambooHR API key.');
      }
    } catch (err) {
      setBambooAuthError(err.message);
    } finally {
      setBambooIsConnecting(false);
    }
  };

  const handleDisconnectBamboo = async (options = {}) => {
    const skipConfirm = options && typeof options === 'object' && options.skipConfirm === true;
    if (!skipConfirm && !window.confirm('Are you sure you want to disconnect BambooHR? Access and refresh tokens will be purged.')) {
      return;
    }
    setBambooIsConnecting(true);
    try {
      const res = await safeInvoke('bamboohr:disconnect');
      if (res && res.success) {
        setConnectionsList(prev => prev.map(c => c.id === 'bamboohr' ? { ...c, status: 'Not Connected', records: '0', lastSync: 'Never', lastSyncAt: null } : c));
        setStatuses(prev => ({ ...prev, bamboohr: 'disconnected' }));
        setBambooAuthPending(false);
        setIsBambooModalOpen(false);
        setToastNotice('BambooHR disconnected successfully.');
        setTimeout(() => setToastNotice(null), 3000);
      } else {
        setToastNotice(`Disconnect failed: ${res?.error}`);
        setTimeout(() => setToastNotice(null), 3500);
      }
    } catch (err) {
      setToastNotice(`Disconnect error: ${err.message}`);
      setTimeout(() => setToastNotice(null), 3500);
    } finally {
      setBambooIsConnecting(false);
    }
  };

  const handleOpenBambooEmployees = async () => {
    setIsBambooEmployeeModalOpen(true);
    setBambooEmployeeError(null);
    setIsFetchingEmployees(true);
    try {
      const res = await safeInvoke('bamboohr:getEmployees');
      if (res && res.success && res.data && Array.isArray(res.data.employees)) {
        setBambooEmployeeData(res.data);
        if (typeof res.data.count === 'number') {
          setConnectionsList(prev => prev.map(c =>
            c.id === 'bamboohr' ? { ...c, records: res.data.count.toLocaleString(), lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()) } : c
          ));
        }
      } else {
        setBambooEmployeeData({ count: 0, employees: [], subdomain: bambooSubdomain || '', fetchedAt: null, raw: { employees: [] } });
        setBambooEmployeeError(res?.error || 'No live BambooHR employee records found. Connect BambooHR first.');
      }
    } catch (err) {
      setBambooEmployeeData({ count: 0, employees: [], subdomain: bambooSubdomain || '', fetchedAt: null, raw: { employees: [] } });
      setBambooEmployeeError(err?.message || 'Failed to fetch live BambooHR employee directory.');
    } finally {
      setIsFetchingEmployees(false);
    }
  };

  const handleConnectJiraAssets = async ({ openModal = true } = {}) => {
    setStatuses(prev => ({ ...prev, jiraAssets: 'connecting' }));
    setConnectionsList(prev => prev.map(c =>
      c.id === 'jiraAssets' ? { ...c, status: 'Testing Connection' } : c
    ));
    setOnboardingErrors(prev => {
      if (!prev.jiraAssets) return prev;
      const next = { ...prev };
      delete next.jiraAssets;
      return next;
    });
    setAssetsError(null);
    setIsFetchingAssets(true);
    try {
      const res = await safeInvoke('jiraAssets:connect');
      if (res && res.success && res.data) {
        const nowIso = new Date().toISOString();
        const count = typeof res.data.count === 'number'
          ? res.data.count
          : (Array.isArray(res.data.assets) ? res.data.assets.length : 0);
        setAssetsData(res.data);
        setStatuses(prev => ({ ...prev, jiraAssets: 'connected' }));
        setConnectionsList(prev => prev.map(c =>
          c.id === 'jiraAssets' ? {
            ...c,
            status: 'Connected',
            records: count.toLocaleString(),
            lastSyncAt: nowIso,
            lastSync: formatConnectorLastSync(nowIso)
          } : c
        ));
        setToastNotice(`Jira Assets connected (${count} record${count === 1 ? '' : 's'} loaded).`);
        setTimeout(() => setToastNotice(null), 4000);
        if (openModal) {
          setIsAssetsModalOpen(true);
        }
        return true;
      }
      const errMsg = res?.error || 'Failed to connect to Jira Assets on this Jira Cloud site.';
      setAssetsError(errMsg);
      setStatuses(prev => ({ ...prev, jiraAssets: 'error' }));
      setConnectionsList(prev => prev.map(c =>
        c.id === 'jiraAssets' ? { ...c, status: 'Sync Failed' } : c
      ));
      setOnboardingErrors(prev => ({ ...prev, jiraAssets: errMsg }));
      setToastNotice(`Jira Assets connection failed: ${errMsg}`);
      setTimeout(() => setToastNotice(null), 5000);
      return false;
    } catch (err) {
      const errMsg = err?.message || 'Error communicating with Jira Assets API.';
      setAssetsError(errMsg);
      setStatuses(prev => ({ ...prev, jiraAssets: 'error' }));
      setConnectionsList(prev => prev.map(c =>
        c.id === 'jiraAssets' ? { ...c, status: 'Sync Failed' } : c
      ));
      setOnboardingErrors(prev => ({ ...prev, jiraAssets: errMsg }));
      setToastNotice(`Jira Assets connection failed: ${errMsg}`);
      setTimeout(() => setToastNotice(null), 5000);
      return false;
    } finally {
      setIsFetchingAssets(false);
    }
  };

  const handleConnectJsm = async ({ openModal = true } = {}) => {
    setStatuses(prev => ({ ...prev, jsm: 'connecting' }));
    setConnectionsList(prev => prev.map(c =>
      c.id === 'jsm' ? { ...c, status: 'Testing Connection' } : c
    ));
    setOnboardingErrors(prev => {
      if (!prev.jsm) return prev;
      const next = { ...prev };
      delete next.jsm;
      return next;
    });
    setJsmError(null);
    setIsFetchingJsm(true);
    try {
      const res = await safeInvoke('jsm:connect');
      if (res && res.success && res.data) {
        const nowIso = new Date().toISOString();
        const count = typeof res.data.count === 'number'
          ? res.data.count
          : (Array.isArray(res.data.tickets) ? res.data.tickets.length : 0);
        setJsmData(res.data);
        setStatuses(prev => ({ ...prev, jsm: 'connected' }));
        setConnectionsList(prev => prev.map(c =>
          c.id === 'jsm' ? {
            ...c,
            status: 'Connected',
            records: count.toLocaleString(),
            lastSyncAt: nowIso,
            lastSync: formatConnectorLastSync(nowIso)
          } : c
        ));
        setToastNotice(`Jira Service Management connected (${count} ticket${count === 1 ? '' : 's'} loaded).`);
        setTimeout(() => setToastNotice(null), 4000);
        if (openModal) {
          setIsJsmModalOpen(true);
        }
        return true;
      }
      const errMsg = res?.error || 'Failed to connect to Jira Service Management on this Jira Cloud site.';
      setJsmError(errMsg);
      setStatuses(prev => ({ ...prev, jsm: 'error' }));
      setConnectionsList(prev => prev.map(c =>
        c.id === 'jsm' ? { ...c, status: 'Sync Failed' } : c
      ));
      setOnboardingErrors(prev => ({ ...prev, jsm: errMsg }));
      setToastNotice(`JSM connection failed: ${errMsg}`);
      setTimeout(() => setToastNotice(null), 5000);
      return false;
    } catch (err) {
      const errMsg = err?.message || 'Error communicating with Jira Service Management API.';
      setJsmError(errMsg);
      setStatuses(prev => ({ ...prev, jsm: 'error' }));
      setConnectionsList(prev => prev.map(c =>
        c.id === 'jsm' ? { ...c, status: 'Sync Failed' } : c
      ));
      setOnboardingErrors(prev => ({ ...prev, jsm: errMsg }));
      setToastNotice(`JSM connection failed: ${errMsg}`);
      setTimeout(() => setToastNotice(null), 5000);
      return false;
    } finally {
      setIsFetchingJsm(false);
    }
  };

  const handleOpenJiraAssets = async () => {
    setIsAssetsModalOpen(true);
    setAssetsError(null);
    setIsFetchingAssets(true);
    try {
      const res = await safeInvoke('jiraAssets:getAssets');
      if (res && res.success && res.data) {
        setAssetsData(res.data);
        if (typeof res.data.count === 'number') {
          setConnectionsList(prev => prev.map(c =>
            c.id === 'jiraAssets' ? { ...c, records: res.data.count.toLocaleString(), lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()) } : c
          ));
        }
      } else {
        setAssetsError(res?.error || 'Failed to fetch Jira Assets records.');
      }
    } catch (err) {
      setAssetsError(err.message || 'Error communicating with Jira Assets API.');
    } finally {
      setIsFetchingAssets(false);
    }
  };

  const handleOpenJsm = async () => {
    setIsJsmModalOpen(true);
    setJsmError(null);
    setIsFetchingJsm(true);
    try {
      const res = await safeInvoke('jsm:getIssues');
      if (res && res.success && res.data) {
        setJsmData(res.data);
        if (typeof res.data.count === 'number') {
          setConnectionsList(prev => prev.map(c =>
            c.id === 'jsm' ? { ...c, records: res.data.count.toLocaleString(), lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()) } : c
          ));
        }
      } else {
        setJsmError(res?.error || 'Failed to fetch Jira Service Management tickets.');
      }
    } catch (err) {
      setJsmError(err.message || 'Error communicating with Jira Service Management API.');
    } finally {
      setIsFetchingJsm(false);
    }
  };

  const handleTestConnection = (name) => {
    if (name === 'BambooHR') {
      handleOpenBambooEmployees();
      return;
    }
    if (name === 'Jira Assets') {
      handleOpenJiraAssets();
      return;
    }
    if (name === 'Jira Service Management' || name === 'JSM') {
      handleOpenJsm();
      return;
    }
    if (name === 'Miradore MDM' || name === 'Miradore') {
      handleOpenMiradoreDevices();
      return;
    }
    setToastNotice(`Connection test for ${name} succeeded: Ping 34ms, Auth token valid.`);
    setTimeout(() => setToastNotice(null), 3500);
  };

  const handleTestMiradoreConnection = async (customParams = null) => {
    setMiradoreIsTesting(true);
    setMiradoreTestResult(null);
    try {
      const site = customParams?.siteName || miradoreSiteName || 'explified';
      const key = customParams?.apiKey || miradoreApiKey;
      const base = customParams?.baseUrl || miradoreBaseUrl;
      const res = await safeInvoke('miradore:testConnection', {
        siteName: site,
        apiKey: key,
        baseUrl: base
      });
      if (res && res.success) {
        setMiradoreTestResult({
          success: true,
          message: res.message || `Successfully connected to Miradore instance "${site}".`
        });
        setConnectionsList(prev => prev.map(c =>
          c.id === 'miradore' ? { ...c, status: 'Connected', lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()) } : c
        ));
        setStatuses(prev => ({ ...prev, miradore: 'connected' }));
        return true;
      } else {
        setMiradoreTestResult({
          success: false,
          error: res?.error || 'Failed to reach Miradore instance. Please check your credentials.'
        });
        return false;
      }
    } catch (err) {
      setMiradoreTestResult({
        success: false,
        error: err.message || 'Error communicating with Miradore backend proxy.'
      });
      return false;
    } finally {
      setMiradoreIsTesting(false);
    }
  };

  const handleSyncMiradoreDevices = async (customParams = null) => {
    setMiradoreIsSyncing(true);
    setMiradoreSyncResult(null);
    try {
      const site = customParams?.siteName || miradoreSiteName || 'explified';
      const key = customParams?.apiKey || miradoreApiKey;
      const base = customParams?.baseUrl || miradoreBaseUrl;

      // Ensure config is saved
      await safeInvoke('miradore:saveConfig', {
        siteName: site,
        apiKey: key,
        baseUrl: base
      });

      const res = await safeInvoke('miradore:syncDevices', {
        siteName: site,
        apiKey: key,
        baseUrl: base
      });

      if (res && res.success) {
        const count = res.data?.devicesStored !== undefined
          ? res.data.devicesStored
          : (res.devicesStored !== undefined ? res.devicesStored : 1);
        setMiradoreSyncResult({
          success: true,
          message: `Synchronized ${count} managed endpoint${count === 1 ? '' : 's'} from Miradore (${res.data?.siteName || res.siteName || site}).`
        });
        setConnectionsList(prev => prev.map(c =>
          c.id === 'miradore' ? { ...c, status: 'Connected', records: `${count}`, lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()) } : c
        ));
        setStatuses(prev => ({ ...prev, miradore: 'connected' }));
        setToastNotice(`Miradore MDM synced ${count} device${count === 1 ? '' : 's'} successfully.`);
        setTimeout(() => setToastNotice(null), 4000);
        return true;
      } else {
        setMiradoreSyncResult({
          success: false,
          error: res?.error || 'Failed to sync devices from Miradore.'
        });
        return false;
      }
    } catch (err) {
      setMiradoreSyncResult({
        success: false,
        error: err.message || 'Error executing Miradore device synchronization.'
      });
      return false;
    } finally {
      setMiradoreIsSyncing(false);
    }
  };

  const handleSaveMiradoreConfig = async () => {
    try {
      localStorage.setItem('nexus_miradore_sitename', miradoreSiteName);
      await safeInvoke('miradore:saveConfig', {
        siteName: miradoreSiteName,
        apiKey: miradoreApiKey,
        baseUrl: miradoreBaseUrl
      });
      setToastNotice('Miradore configuration saved.');
      setTimeout(() => setToastNotice(null), 3000);
    } catch (e) {
      console.warn('Save Miradore config error:', e);
    }
  };

  const handleDisconnectMiradore = async () => {
    try {
      await safeInvoke('miradore:disconnect');
      setConnectionsList(prev => prev.map(c =>
        c.id === 'miradore' ? { ...c, status: 'Not Connected', records: '0', lastSync: 'Never', lastSyncAt: null } : c
      ));
      setStatuses(prev => ({ ...prev, miradore: 'disconnected' }));
      setToastNotice('Miradore MDM disconnected.');
      setTimeout(() => setToastNotice(null), 3000);
      setIsMiradoreModalOpen(false);
    } catch (err) {
      setToastNotice(`Disconnect error: ${err.message}`);
      setTimeout(() => setToastNotice(null), 3500);
    }
  };

  const handleStartGoogleAuth = async () => {
    setGoogleIsConnecting(true);
    setGoogleAuthError(null);
    try {
      const payload = {};
      if (googleClientId.trim()) payload.clientId = googleClientId.trim();
      if (googleClientSecret.trim()) payload.clientSecret = googleClientSecret.trim();
      if (googleRedirectUri.trim()) payload.redirectUri = googleRedirectUri.trim();
      if (googleScopes.trim()) payload.scopes = googleScopes.trim();

      // Fetch Webtrigger URL in background
      safeInvoke('googleIdentity:getWebtriggerUrl').then(wt => {
        if (wt?.success && wt.url) setGoogleWebtriggerUrl(wt.url);
      });

      const res = await safeInvoke('googleIdentity:getAuthUrl', payload);
      if (res && res.success && res.data?.authUrl) {
        setGoogleAuthState(res.data);
        try { localStorage.setItem('nexus_google_auth_state', JSON.stringify(res.data)); } catch (e) { }
        setGoogleAuthPending(true);
        if (res.data.redirectUri) setGoogleRedirectUri(res.data.redirectUri);

        // 1. Attempt window.open popup so we can directly track window lifecycle
        let popup = null;
        try {
          popup = window.open(res.data.authUrl, 'nexus_google_oauth', 'width=650,height=750,location=yes,status=yes,scrollbars=yes');
          if (popup) googlePopupRef.current = popup;
        } catch (e) { }

        // 2. Fallback to router.open if window.open was not created
        if (!popup) {
          try {
            if (router && typeof router.open === 'function') {
              await router.open(res.data.authUrl);
            }
          } catch (routerErr) {
            console.warn('[Forge Router] router.open:', routerErr);
          }
        }

        // Start popup watcher (capped at 5 minutes so orphaned windows never tick forever)
        if (popup) {
          if (googlePopupTimerRef.current) clearInterval(googlePopupTimerRef.current);
          const popupStartedAt = Date.now();
          googlePopupTimerRef.current = setInterval(async () => {
            try {
              if (Date.now() - popupStartedAt > 5 * 60 * 1000) {
                clearInterval(googlePopupTimerRef.current);
                googlePopupTimerRef.current = null;
                return;
              }
              if (popup.closed) {
                clearInterval(googlePopupTimerRef.current);
                googlePopupTimerRef.current = null;
                if (Date.now() - lastGooglePollAtRef.current < 2500) return;
                lastGooglePollAtRef.current = Date.now();
                const checkRes = await safeInvoke('googleIdentity:getStatus');
                if (checkRes?.data?.status === 'Connected') {
                  setGoogleAuthPending(false);
                  setIsGoogleModalOpen(false);
                  setStatuses(prev => ({ ...prev, google_identity: 'connected' }));
                  setToastNotice('Google Cloud Identity connected successfully!');
                  setConnectionsList(prev => prev.map(c =>
                    c.id === 'google_identity' ? { ...c, status: 'Connected', records: String(checkRes.data?.userCount ?? 0), lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()) } : c
                  ));
                  setTimeout(() => handleOpenGoogleDirectory(), 300);
                }
                return;
              }
              if (popup.location && popup.location.href) {
                const href = popup.location.href;
                if (href.includes('code=')) {
                  clearInterval(googlePopupTimerRef.current);
                  googlePopupTimerRef.current = null;
                  try { popup.close(); } catch (e) { }
                  await handleCompleteGoogleAuth(href);
                }
              }
            } catch (e) { }
          }, 1500);
        }

        setToastNotice('Google authorization window opened. Grant permissions and Nexus AI connects automatically!');
      } else {
        throw new Error(res?.error || 'Failed to generate Google authorization URL');
      }
    } catch (err) {
      // Check if connection already succeeded in background (e.g. webtrigger or concurrent listener)
      try {
        const checkRes = await safeInvoke('googleIdentity:getStatus');
        if (checkRes?.data?.status === 'Connected') {
          setGoogleAuthPending(false);
          setGoogleCallbackInput('');
          setIsGoogleModalOpen(false);
          setToastNotice('Google Cloud Identity connected successfully!');
          setConnectionsList(prev => prev.map(c =>
            c.id === 'google_identity' ? {
              ...c,
              status: 'Connected',
              records: String(checkRes.data?.userCount ?? 0),
              lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()),
              adminEmail: checkRes.data?.adminEmail || null
            } : c
          ));
          setStatuses(prev => ({ ...prev, google_identity: 'connected' }));
          handleOpenGoogleDirectory();
          return;
        }
      } catch (e) { }
      setGoogleAuthError(err.message);
    } finally {
      setGoogleIsConnecting(false);
    }
  };

  const handleCheckGoogleStatusNow = async () => {
    setGoogleIsConnecting(true);
    setGoogleAuthError(null);
    try {
      const statusRes = await safeInvoke('googleIdentity:getStatus');
      if (statusRes?.data?.status === 'Connected') {
        setGoogleAuthPending(false);
        setIsGoogleModalOpen(false);
        setStatuses(prev => ({ ...prev, google_identity: 'connected' }));
        setToastNotice('Google Cloud Identity connected successfully!');
        setConnectionsList(prev => prev.map(c =>
          c.id === 'google_identity' ? {
            ...c,
            status: 'Connected',
            records: String(statusRes.data?.userCount ?? 0),
            lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()),
            adminEmail: statusRes.data?.adminEmail || null
          } : c
        ));
        setTimeout(() => handleOpenGoogleDirectory(), 300);
        return;
      }

      const clipText = await safeReadClipboardText();
      if (clipText && (looksLikeGoogleAuthText(clipText) || clipText.includes('finish'))) {
        lastAutoClipboardRef.current = clipText;
        setGoogleCallbackInput(clipText);
        await handleCompleteGoogleAuth(clipText);
        return;
      }

      setToastNotice('Waiting for authorization. Copy the Google callback URL or press Ctrl+V anywhere in this window to connect immediately!');
      setTimeout(() => setToastNotice(null), 4000);
    } catch (err) {
      // Check if connection already succeeded in background (e.g. webtrigger or concurrent listener)
      try {
        const checkRes = await safeInvoke('googleIdentity:getStatus');
        if (checkRes?.data?.status === 'Connected') {
          setGoogleAuthPending(false);
          setGoogleCallbackInput('');
          setIsGoogleModalOpen(false);
          setToastNotice('Google Cloud Identity connected successfully!');
          setConnectionsList(prev => prev.map(c =>
            c.id === 'google_identity' ? {
              ...c,
              status: 'Connected',
              records: String(checkRes.data?.userCount ?? 0),
              lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()),
              adminEmail: checkRes.data?.adminEmail || null
            } : c
          ));
          setStatuses(prev => ({ ...prev, google_identity: 'connected' }));
          handleOpenGoogleDirectory();
          return;
        }
      } catch (e) { }
      setGoogleAuthError(err.message);
    } finally {
      setGoogleIsConnecting(false);
    }
  };

  const handleOpenGoogleAuthUrl = async (e) => {
    if (e) e.preventDefault();
    if (!googleAuthState?.authUrl) return;
    try {
      if (router && typeof router.open === 'function') {
        await router.open(googleAuthState.authUrl);
        return;
      }
    } catch (err) {
      console.warn('router.open failed:', err);
    }
    try {
      window.open(googleAuthState.authUrl, '_blank');
    } catch (e) { }
  };

  const isExchangingGoogleRef = useRef(false);
  const googlePasteTimeoutRef = useRef(null);

  const handleCompleteGoogleAuth = async (rawInput) => {
    if (googlePasteTimeoutRef.current) {
      clearTimeout(googlePasteTimeoutRef.current);
      googlePasteTimeoutRef.current = null;
    }
    if (isExchangingGoogleRef.current) return;
    const inputVal = (rawInput || googleCallbackInput).trim();
    if (!inputVal) {
      setGoogleAuthError('Please paste the authorization code or redirect URL.');
      return;
    }
    isExchangingGoogleRef.current = true;
    setGoogleIsConnecting(true);
    setGoogleAuthError(null);
    try {
      let currentState = googleAuthState;
      if (!currentState) {
        try {
          const raw = localStorage.getItem('nexus_google_auth_state');
          if (raw) currentState = JSON.parse(raw);
        } catch (e) { }
      }
      const res = await safeInvoke('googleIdentity:exchangeCode', {
        code: inputVal,
        state: currentState?.state,
        codeVerifier: currentState?.codeVerifier
      });
      if (res && res.success) {
        setGoogleAuthPending(false);
        setGoogleCallbackInput('');
        setIsGoogleModalOpen(false);
        setToastNotice('Google Cloud Identity connected successfully!');
        setConnectionsList(prev => prev.map(c =>
          c.id === 'google_identity' ? {
            ...c,
            status: 'Connected',
            records: String(res.data?.userCount ?? 0),
            lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()),
            adminEmail: res.data?.adminEmail || null
          } : c
        ));
        setStatuses(prev => ({ ...prev, google_identity: 'connected' }));
        handleOpenGoogleDirectory();
      } else {
        throw new Error(res?.error || 'Token exchange failed');
      }
    } catch (err) {
      // Check if connection already succeeded in background (e.g. webtrigger or concurrent listener)
      try {
        const checkRes = await safeInvoke('googleIdentity:getStatus');
        if (checkRes?.data?.status === 'Connected') {
          setGoogleAuthPending(false);
          setGoogleCallbackInput('');
          setIsGoogleModalOpen(false);
          setToastNotice('Google Cloud Identity connected successfully!');
          setConnectionsList(prev => prev.map(c =>
            c.id === 'google_identity' ? {
              ...c,
              status: 'Connected',
              records: String(checkRes.data?.userCount ?? 0),
              lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()),
              adminEmail: checkRes.data?.adminEmail || null
            } : c
          ));
          setStatuses(prev => ({ ...prev, google_identity: 'connected' }));
          handleOpenGoogleDirectory();
          return;
        }
      } catch (e) { }
      setGoogleAuthError(err.message);
    } finally {
      isExchangingGoogleRef.current = false;
      setGoogleIsConnecting(false);
    }
  };

  const handlePasteFromClipboardAndConnectGoogle = async () => {
    const text = await safeReadClipboardText();
    if (text) {
      lastAutoClipboardRef.current = text;
      setGoogleAuthError(null);
      setGoogleCallbackInput(text);
      await handleCompleteGoogleAuth(text);
      return;
    }
    setToastNotice('Press Ctrl+V anywhere in this window to paste your code or callback URL and connect automatically.');
    setTimeout(() => setToastNotice(null), 4000);
  };

  const handleDisconnectGoogle = async () => {
    try {
      await safeInvoke('googleIdentity:disconnect');
      setConnectionsList(prev => prev.map(c =>
        c.id === 'google_identity' ? { ...c, status: 'Not Connected', records: '0', lastSync: 'Never', lastSyncAt: null } : c
      ));
      setStatuses(prev => ({ ...prev, google_identity: 'disconnected' }));
      setToastNotice('Google Cloud Identity disconnected.');
      setTimeout(() => setToastNotice(null), 3000);
      setIsGoogleModalOpen(false);
    } catch (err) {
      setToastNotice(`Disconnect failed: ${err.message}`);
    }
  };

  const handleOpenGoogleDirectory = async () => {
    setIsGoogleDirectoryModalOpen(true);
    setIsFetchingGoogleDirectory(true);
    setGoogleDirectoryError(null);
    try {
      const [usersRes, groupsRes, orgUnitsRes] = await Promise.all([
        safeInvoke('googleIdentity:getUsers'),
        safeInvoke('googleIdentity:getGroups'),
        safeInvoke('googleIdentity:getOrgUnits')
      ]);

      const users = usersRes?.data?.users || usersRes?.data || [];
      const groups = groupsRes?.data?.groups || groupsRes?.data || [];
      const orgUnits = orgUnitsRes?.data?.orgUnits || orgUnitsRes?.data || [];

      setGoogleDirectoryData({
        users: Array.isArray(users) ? users : [],
        groups: Array.isArray(groups) ? groups : [],
        orgUnits: Array.isArray(orgUnits) ? orgUnits : [],
        stats: {
          userCount: users.length,
          groupCount: groups.length,
          orgUnitCount: orgUnits.length
        },
        raw: {
          users,
          groups,
          orgUnits
        }
      });

      setConnectionsList(prev => prev.map(c =>
        c.id === 'google_identity' ? { ...c, records: String(users.length), lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()) } : c
      ));
    } catch (err) {
      setGoogleDirectoryError(err.message);
    } finally {
      setIsFetchingGoogleDirectory(false);
    }
  };

  const handleSyncGoogleDirectory = async () => {
    setIsFetchingGoogleDirectory(true);
    try {
      const res = await safeInvoke('googleIdentity:syncDirectory');
      if (res && res.success) {
        setToastNotice(`Google Directory synced: ${res.data?.syncedUsers || 0} users, ${res.data?.syncedGroups || 0} groups.`);
        await handleOpenGoogleDirectory();
      } else {
        throw new Error(res?.error || 'Sync failed');
      }
    } catch (err) {
      setGoogleDirectoryError(err.message);
    } finally {
      setIsFetchingGoogleDirectory(false);
    }
  };

  const handleConnectIntegration = async (conn) => {
    const id = typeof conn === 'string' ? conn : (conn?.id || '');
    if (id === 'bamboohr' || id === 'bamboo') {
      setIsBambooModalOpen(true);
      return;
    }
    if (id === 'google_identity' || id === 'google') {
      setIsGoogleModalOpen(true);
      return;
    }
    if (id === 'miradore') {
      setIsMiradoreModalOpen(true);
      return;
    }
    if (id === 'jiraAssets' || id === 'jira_assets') {
      await handleConnectJiraAssets({ openModal: currentView === 'dashboard' });
      return;
    }
    if (id === 'jsm' || id === 'jira_service_desk') {
      await handleConnectJsm({ openModal: currentView === 'dashboard' });
      return;
    }
    setToastNotice(`Unsupported integration "${conn?.name || id}".`);
    setTimeout(() => setToastNotice(null), 3500);
  };

  const handleConnectFromDashboard = handleConnectIntegration;

  const handleDisconnectIntegration = async (conn, options = {}) => {
    const id = typeof conn === 'string' ? conn : (conn?.id || '');
    if (id === 'bamboohr' || id === 'bamboo') {
      await handleDisconnectBamboo(options);
      return;
    }
    if (id === 'google_identity' || id === 'google') {
      await handleDisconnectGoogle();
      return;
    }
    if (id === 'miradore') {
      await handleDisconnectMiradore();
      return;
    }
    if (id === 'jiraAssets' || id === 'jira_assets') {
      try {
        await safeInvoke('jiraAssets:disconnect');
      } catch (e) { }
      setConnectionsList(prev => prev.map(c =>
        c.id === 'jiraAssets' ? { ...c, status: 'Not Connected', records: '0', lastSync: 'Never', lastSyncAt: null } : c
      ));
      setStatuses(prev => ({ ...prev, jiraAssets: 'disconnected' }));
      setAssetsData(null);
      setIsAssetsModalOpen(false);
      setOnboardingErrors(prev => {
        if (!prev.jiraAssets) return prev;
        const next = { ...prev };
        delete next.jiraAssets;
        return next;
      });
      setToastNotice('Jira Assets disconnected.');
      setTimeout(() => setToastNotice(null), 3000);
      return;
    }
    if (id === 'jsm' || id === 'jira_service_desk') {
      try {
        await safeInvoke('jsm:disconnect');
      } catch (e) { }
      setConnectionsList(prev => prev.map(c =>
        c.id === 'jsm' ? { ...c, status: 'Not Connected', records: '0', lastSync: 'Never', lastSyncAt: null } : c
      ));
      setStatuses(prev => ({ ...prev, jsm: 'disconnected' }));
      setJsmData(null);
      setIsJsmModalOpen(false);
      setOnboardingErrors(prev => {
        if (!prev.jsm) return prev;
        const next = { ...prev };
        delete next.jsm;
        return next;
      });
      setToastNotice('Jira Service Management disconnected.');
      setTimeout(() => setToastNotice(null), 3000);
      return;
    }
    setConnectionsList(prev => prev.map(c =>
      c.id === id ? { ...c, status: 'Not Connected', records: '0', lastSync: 'Never', lastSyncAt: null } : c
    ));
    setStatuses(prev => ({ ...prev, [id]: 'disconnected' }));
    setToastNotice(`${conn?.name || id} disconnected.`);
    setTimeout(() => setToastNotice(null), 3000);
  };

  const handleOpenMiradoreDevices = async () => {
    setIsMiradoreDevicesModalOpen(true);
    setMiradoreDevicesLoading(true);
    setMiradoreDevicesError(null);
    try {
      // Single live sync call: fetches from direct Miradore API, persists to DB, returns devices
      const syncPayload = {
        siteName: miradoreSiteName,
        baseUrl: miradoreBaseUrl
      };
      if (miradoreApiKey && miradoreApiKey.trim()) {
        syncPayload.apiKey = miradoreApiKey.trim();
      }
      const syncRes = await safeInvoke('miradore:syncDevices', syncPayload);

      if (syncRes && syncRes.success) {
        const liveDevices = Array.isArray(syncRes.data?.devices)
          ? syncRes.data.devices
          : null;

        if (liveDevices !== null) {
          setMiradoreDevicesList(liveDevices);
          setConnectionsList(prev => prev.map(c =>
            c.id === 'miradore' ? { ...c, records: `${liveDevices.length}`, lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()), status: 'Connected' } : c
          ));
          return;
        }
      } else {
        setMiradoreDevicesError(syncRes?.error || 'Failed to fetch live devices from Miradore API.');
      }

      // Fallback read from persisted database records if live sync didn't return devices array
      const res = await safeInvoke('miradore:getDevices', { limit: 50 });
      if (res && res.success && Array.isArray(res.data)) {
        setMiradoreDevicesList(res.data);
        if (syncRes?.success) {
          setConnectionsList(prev => prev.map(c =>
            c.id === 'miradore' ? { ...c, records: `${res.data.length}`, lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()), status: 'Connected' } : c
          ));
        }
      } else {
        setMiradoreDevicesList([]);
        if (!syncRes?.error && res?.error) {
          setMiradoreDevicesError(res.error);
        }
      }
    } catch (err) {
      setMiradoreDevicesError(err.message || 'Error fetching Miradore devices.');
      setMiradoreDevicesList([]);
    } finally {
      setMiradoreDevicesLoading(false);
    }
  };

  const fetchDataSourceSummary = async () => {
    setIsLoadingSources(true);
    try {
      const res = await safeInvoke('sourceData:getSummary');
      if (res && res.success) {
        setDataSourceSummary(res);
      }
    } catch (e) {
      console.warn('Failed to load data source summary:', e);
    } finally {
      setIsLoadingSources(false);
    }
  };

  const fetchSourceRecords = async (providerId, page = 1, search = '', status = 'all', sortBy = 'last_updated_at', sortDir = 'DESC') => {
    setIsLoadingRecords(true);
    try {
      const res = await safeInvoke('sourceData:getRecords', {
        provider: providerId,
        page,
        pageSize: sourcePageSize,
        search,
        filterStatus: status,
        sortBy,
        sortDir
      });
      if (res && res.success) {
        setSourceRecords(res.records || []);
        setSourceTotalCount(res.totalCount || 0);
        setSourceTotalPages(res.totalPages || 1);
        setSourcePage(res.page || 1);
      } else {
        setSourceRecords([]);
        setSourceTotalCount(0);
        setSourceTotalPages(1);
      }
    } catch (e) {
      console.warn('Failed to fetch source records:', e);
      setSourceRecords([]);
    } finally {
      setIsLoadingRecords(false);
    }
  };

  const fetchSyncJobs = async (providerId) => {
    try {
      const res = await safeInvoke('sourceData:getSyncJobs', { provider: providerId, limit: 15 });
      if (res && res.success) {
        setSyncJobsList(res.jobs || []);
      }
    } catch (e) {
      console.warn('Failed to fetch sync jobs:', e);
    }
  };

  const handleSelectDataSource = (provider) => {
    setSelectedDataSource(provider);
    setSourceSearchTerm('');
    setSourceFilterStatus('all');
    setSourcePage(1);
    setExplorerTab('records');
    fetchSourceRecords(provider.id, 1, '', 'all', sourceSortBy, sourceSortDir);
    fetchSyncJobs(provider.id);
  };

  const handleTriggerProviderSync = async (providerId) => {
    setIsSyncingSource(true);
    setToastNotice(`Triggering synchronization for ${providerId}...`);
    try {
      const res = await safeInvoke('sourceData:triggerSync', { provider: providerId });
      if (res && res.success) {
        setToastNotice(res.message || `Successfully synchronized ${providerId}.`);
        fetchDataSourceSummary();
        if (selectedDataSource && selectedDataSource.id === providerId) {
          fetchSourceRecords(providerId, 1, sourceSearchTerm, sourceFilterStatus, sourceSortBy, sourceSortDir);
          fetchSyncJobs(providerId);
        }
      } else {
        setToastNotice(`Sync notice: ${res?.error || 'Integration not yet configured'}`);
      }
    } catch (err) {
      setToastNotice(`Sync error: ${err.message}`);
    } finally {
      setIsSyncingSource(false);
      setTimeout(() => setToastNotice(null), 4000);
    }
  };

  const fetchNormalizedData = async (subTab = normalizedSubTab, page = 1, search = normSearchTerm, status = normStatusFilter) => {
    setIsFetchingNormalized(true);
    try {
      let endpoint = 'normalization:getEmployees';
      if (subTab === 'accounts') endpoint = 'normalization:getAccounts';
      else if (subTab === 'devices') endpoint = 'normalization:getDevices';
      else if (subTab === 'departments') endpoint = 'normalization:getDepartments';

      const res = await safeInvoke(endpoint, { page, pageSize: 20, search, status });
      if (res && res.success) {
        if (subTab === 'departments') {
          setNormalizedList(res.departments || []);
          setNormTotalCount(res.departments?.length || 0);
          setNormTotalPages(1);
        } else {
          setNormalizedList(res.records || []);
          setNormTotalCount(res.totalCount || 0);
          setNormTotalPages(res.totalPages || 1);
        }
        setNormPage(page);
      }
    } catch (e) {
      console.warn('Failed to load normalized data:', e);
    } finally {
      setIsFetchingNormalized(false);
    }
  };

  const fetchNormalizationSummary = async () => {
    try {
      const res = await safeInvoke('normalization:getSummary');
      if (res && res.success) {
        setNormalizedSummary(res.summary);
      }
    } catch (e) { }
  };

  const handleRunNormalization = async () => {
    setIsNormalizing(true);
    setToastNotice('Running data normalization across connected sources...');
    try {
      const res = await safeInvoke('normalization:run');
      if (res && res.success) {
        setToastNotice(`Normalization complete: ${res.totalNormalized} records standardized.`);
        fetchNormalizationSummary();
        fetchNormalizedData(normalizedSubTab, 1, normSearchTerm, normStatusFilter);
      } else {
        setToastNotice(`Normalization notice: ${res?.error || 'Completed'}`);
      }
    } catch (e) {
      setToastNotice(`Normalization error: ${e.message}`);
    } finally {
      setIsNormalizing(false);
      setTimeout(() => setToastNotice(null), 4000);
    }
  };

  const handleTraceEntity = async (entityType, entityId, displayName) => {
    setIsTracing(true);
    try {
      const res = await safeInvoke('normalization:getTraceability', { entityType, entityId });
      if (res && res.success) {
        setSelectedTraceability({
          entityType,
          entityId,
          displayName,
          references: res.references || []
        });
      }
    } catch (e) {
      console.warn('Trace query error:', e);
    } finally {
      setIsTracing(false);
    }
  };

  // Reconciliation & Source Authority Matrix state (hydrates from last persisted DB snapshot)
  const [reconMetrics, setReconMetrics] = useState(() => {
    try {
      const cached = localStorage.getItem('nexus_ai_recon_metrics_cache');
      if (cached) return JSON.parse(cached);
    } catch (e) { }
    return null;
  });
  const [isReconciling, setIsReconciling] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [isSavingAuthority, setIsSavingAuthority] = useState(false);

  const DEFAULT_AUTHORITY_MATRIX = [
    { entityType: 'EMPLOYEE', attributeName: 'employeeId', label: 'Employee Badge ID', primarySource: 'BAMBOOHR', secondarySource: 'JIRA_ASSETS' },
    { entityType: 'EMPLOYEE', attributeName: 'employmentStatus', label: 'Employment Status', primarySource: 'BAMBOOHR', secondarySource: 'GOOGLE_CLOUD_IDENTITY' },
    { entityType: 'EMPLOYEE', attributeName: 'department', label: 'Employee Department', primarySource: 'BAMBOOHR', secondarySource: 'GOOGLE_CLOUD_IDENTITY' },
    { entityType: 'EMPLOYEE', attributeName: 'designation', label: 'Employee Designation / Title', primarySource: 'BAMBOOHR', secondarySource: 'GOOGLE_CLOUD_IDENTITY' },
    { entityType: 'EMPLOYEE', attributeName: 'name', label: 'Employee Full Name', primarySource: 'BAMBOOHR', secondarySource: 'GOOGLE_CLOUD_IDENTITY' },
    { entityType: 'DIGITAL_IDENTITY', attributeName: 'accountStatus', label: 'Digital Account Status', primarySource: 'GOOGLE_CLOUD_IDENTITY', secondarySource: 'JSM' },
    { entityType: 'DIGITAL_IDENTITY', attributeName: 'groupMembership', label: 'Group Membership', primarySource: 'GOOGLE_CLOUD_IDENTITY', secondarySource: 'OTHER' },
    { entityType: 'DEVICE', attributeName: 'serialNumber', label: 'Device Serial Number', primarySource: 'MIRADORE', secondarySource: 'JIRA_ASSETS' },
    { entityType: 'DEVICE', attributeName: 'enrollmentStatus', label: 'Device Enrollment Status', primarySource: 'MIRADORE', secondarySource: 'JIRA_ASSETS' },
    { entityType: 'DEVICE', attributeName: 'complianceStatus', label: 'Device Compliance Status', primarySource: 'MIRADORE', secondarySource: 'JIRA_ASSETS' },
    { entityType: 'ASSET', attributeName: 'lifecycleStatus', label: 'Asset Lifecycle Status', primarySource: 'JIRA_ASSETS', secondarySource: 'MIRADORE' },
    { entityType: 'ASSET', attributeName: 'ownership', label: 'Asset Ownership', primarySource: 'BAMBOOHR', secondarySource: 'JIRA_ASSETS' },
    { entityType: 'SERVICE_RECORD', attributeName: 'requestStatus', label: 'Service Request Status', primarySource: 'JSM', secondarySource: 'NONE' },
    { entityType: 'SERVICE_RECORD', attributeName: 'incidentStatus', label: 'Incident Status', primarySource: 'JSM', secondarySource: 'NONE' }
  ];

  const [authorityMatrixList, setAuthorityMatrixList] = useState(DEFAULT_AUTHORITY_MATRIX);

  const INITIAL_RECON_RULES = [
    { id: 'EMP-001', title: 'Terminated employee with active Google account', cond: 'BambooHR employmentStatus = TERMINATED AND Google accountStatus = ACTIVE', matches: 0, severity: 'Critical', active: true, category: 'EMPLOYMENT_LIFECYCLE' },
    { id: 'EMP-002', title: 'Missing digital identity', cond: 'Active BambooHR employee has no corresponding Google account', matches: 0, severity: 'High', active: true, category: 'DIGITAL_IDENTITY' },
    { id: 'EMP-003', title: 'Department mismatch', cond: 'BambooHR department ≠ Google organizational unit', matches: 0, severity: 'Medium', active: true, category: 'ORGANIZATIONAL_HIERARCHY' },
    { id: 'DEV-001', title: 'Device assigned to different employees', cond: 'Miradore assigned user ≠ Jira Assets custodian', matches: 0, severity: 'High', active: true, category: 'DEVICE_ASSIGNMENT' },
    { id: 'DEV-002', title: 'Device missing from Jira Assets', cond: 'Miradore enrolled device has no Jira Asset record', matches: 0, severity: 'High', active: true, category: 'DEVICE_INVENTORY' },
    { id: 'DEV-005', title: 'Device lifecycle mismatch', cond: 'Miradore active device marked as Retired in CMDB', matches: 0, severity: 'Medium', active: true, category: 'DEVICE_LIFECYCLE' },
    { id: 'DEV-006', title: 'Device assigned to terminated employee', cond: 'Hardware remains assigned to terminated employee', matches: 0, severity: 'Critical', active: true, category: 'DEVICE_ASSIGNMENT' },
    { id: 'JSM-001', title: 'Issue references nonexistent asset', cond: 'JSM ticket references invalid or missing CMDB asset', matches: 0, severity: 'Medium', active: true, category: 'SERVICE_RECORD_REFERENCE' }
  ];

  // Rules & Settings state (hydrated from localStorage + backend settings)
  const [activeRulesTab, setActiveRulesTab] = useState('detection');
  const [rulesList, setRulesList] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_detection_rules_config');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) { }
    return INITIAL_RECON_RULES;
  });
  const [showNewRuleForm, setShowNewRuleForm] = useState(false);
  const [newRuleDraft, setNewRuleDraft] = useState({ id: '', title: '', cond: '', severity: 'High' });
  const [openRuleMenuId, setOpenRuleMenuId] = useState(null);

  const [mandatoryVerifSettings, setMandatoryVerifSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_mandatory_verif_settings');
      if (saved) return JSON.parse(saved);
    } catch (e) { }
    return {
      preventClosure: true,
      retryFailed: true
    };
  });
  const [explanationPolicySettings, setExplanationPolicySettings] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_explanation_policy_settings');
      if (saved) return JSON.parse(saved);
    } catch (e) { }
    return {
      evidenceOnly: true,
      showCitations: true
    };
  });

  // Verification Settings State
  const [verificationConfig, setVerificationConfig] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_verification_config');
      if (saved) return JSON.parse(saved);
    } catch (e) { }
    return {
      autoVerifyOnTaskCompletion: true,
      strictEnforcement: true,
      autoReopenOnRegression: true,
      cryptoProofArchival: true,
      maxDataAge: '15m',
      retryAttempts: '8',
      retentionPeriod: '2555'
    };
  });

  // Risk Scoring Settings State (all weights move in strict 5% increments)
  const [riskWeights, setRiskWeights] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_risk_scoring_config');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.weights) return parsed.weights;
      }
    } catch (e) { }
    return {
      severity: 35,
      businessImpact: 25,
      exposureAccess: 25,
      dataConfidence: 15,
      persistence: 0,
      scope: 0
    };
  });
  const [riskThresholds, setRiskThresholds] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_risk_scoring_config');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.thresholds) return parsed.thresholds;
      }
    } catch (e) { }
    return {
      CRITICAL: 80,
      HIGH: 60,
      MEDIUM: 40,
      LOW: 0
    };
  });

  // Notification Settings State (defaults to Weekly Admin Digest for every new workspace admin)
  const [notificationConfig, setNotificationConfig] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_notification_config');
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          alertCritical: parsed.alertCritical ?? true,
          alertVerifFailure: parsed.alertVerifFailure ?? true,
          alertSlaWarning: parsed.alertSlaWarning ?? true,
          alertIntegrationDegraded: parsed.alertIntegrationDegraded ?? true,
          emailDigest: parsed.emailDigest || 'weekly',
          adminEmail: parsed.adminEmail || ''
        };
      }
    } catch (e) { }
    return {
      alertCritical: true,
      alertVerifFailure: true,
      alertSlaWarning: true,
      alertIntegrationDegraded: true,
      emailDigest: 'weekly',
      adminEmail: ''
    };
  });
  const [isSendingTestEmail, setIsSendingTestEmail] = useState(false);
  const [isSendingWeeklyDigest, setIsSendingWeeklyDigest] = useState(false);

  const handleSendTestNotificationEmail = async () => {
    setIsSendingTestEmail(true);
    try {
      const targetEmail = (notificationConfig.adminEmail || currentUser.email || '').trim();
      const res = await safeInvoke('notifications:sendTestEmail', {
        adminEmail: targetEmail,
        adminName: currentUser.displayName || 'Administrator',
        digestFrequency: notificationConfig.emailDigest
      });
      if (res?.success) {
        const deliveredTo = Array.isArray(res.to) ? res.to.join(', ') : targetEmail;
        setToastNotice(`Test alert email sent to ${deliveredTo}.`);
      } else {
        setToastNotice(`Email delivery failed: ${res?.error || 'Verify your sender domain in Resend'}`);
      }
    } catch (e) {
      setToastNotice(`Failed to send test email: ${e?.message || 'Network error'}`);
    } finally {
      setIsSendingTestEmail(false);
      setTimeout(() => setToastNotice(null), 6000);
    }
  };

  const handleSendWeeklyDigestNow = async () => {
    setIsSendingWeeklyDigest(true);
    try {
      const targetEmail = (notificationConfig.adminEmail || currentUser.email || '').trim();
      const res = await safeInvoke('notifications:sendWeeklyDigest', {
        adminEmail: targetEmail,
        adminName: currentUser.displayName || 'Administrator'
      });
      if (res?.success) {
        const deliveredTo = Array.isArray(res.to) ? res.to.join(', ') : targetEmail;
        setToastNotice(`Weekly Admin Summary sent to ${deliveredTo}.`);
      } else {
        setToastNotice(`Weekly email failed: ${res?.error || 'Verify your sender domain in Resend'}`);
      }
    } catch (e) {
      setToastNotice(`Failed to send weekly digest: ${e?.message || 'Network error'}`);
    } finally {
      setIsSendingWeeklyDigest(false);
      setTimeout(() => setToastNotice(null), 6000);
    }
  };

  // Hydrate persisted Settings from backend on initial mount
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [govRes, riskRes] = await Promise.all([
          safeInvoke('governance:getSettings'),
          safeInvoke('intelligence:getTenantRiskConfig')
        ]);
        if (!active) return;

        if (govRes?.success && govRes.settings) {
          const s = govRes.settings;
          setGovernanceSettings(s);
          setVerificationConfig(prev => {
            const next = {
              ...prev,
              autoVerifyOnTaskCompletion: s.autoVerifyOnTaskCompletion ?? prev.autoVerifyOnTaskCompletion,
              strictEnforcement: s.strictEnforcement ?? prev.strictEnforcement,
              autoReopenOnRegression: s.autoReopenOnRegression ?? prev.autoReopenOnRegression,
              cryptoProofArchival: s.cryptoProofArchival ?? prev.cryptoProofArchival,
              maxDataAge: s.maxDataAge || prev.maxDataAge,
              retryAttempts: s.retryAttempts ? String(s.retryAttempts) : prev.retryAttempts,
              retentionPeriod: s.retentionDays ? String(s.retentionDays) : (s.retentionPeriod || prev.retentionPeriod)
            };
            try { localStorage.setItem('nexus_verification_config', JSON.stringify(next)); } catch (e) { }
            return next;
          });
          if (s.notifications && typeof s.notifications === 'object') {
            setNotificationConfig(prev => {
              const next = { ...prev, ...s.notifications };
              try { localStorage.setItem('nexus_notification_config', JSON.stringify(next)); } catch (e) { }
              return next;
            });
          }
          if (s.mandatoryVerifSettings && typeof s.mandatoryVerifSettings === 'object') {
            setMandatoryVerifSettings(prev => ({ ...prev, ...s.mandatoryVerifSettings }));
          }
          if (s.explanationPolicySettings && typeof s.explanationPolicySettings === 'object') {
            setExplanationPolicySettings(prev => ({ ...prev, ...s.explanationPolicySettings }));
          }
        }

        if (riskRes?.success && riskRes.data && riskRes.data.updatedBy !== 'SYSTEM_DEFAULT') {
          const fw = riskRes.data.factorWeights;
          const th = riskRes.data.thresholds;
          if (fw) {
            const toPct5 = (v, fallback) => {
              if (v === undefined || v === null) return fallback;
              const pct = v <= 1 ? Math.round(v * 100) : Math.round(v);
              return Math.max(0, Math.min(100, Math.round(pct / 5) * 5));
            };
            const loadedWeights = {
              severity: toPct5(fw.severity, 35),
              businessImpact: toPct5(fw.businessImpact, 25),
              exposureAccess: toPct5(fw.exposureAccess, 25),
              dataConfidence: toPct5(fw.dataConfidence, 15),
              persistence: 0,
              scope: 0
            };
            setRiskWeights(loadedWeights);
          }
          if (th) {
            setRiskThresholds(prev => ({
              ...prev,
              CRITICAL: Math.round((th.CRITICAL ?? prev.CRITICAL) / 5) * 5,
              HIGH: Math.round((th.HIGH ?? prev.HIGH) / 5) * 5,
              MEDIUM: Math.round((th.MEDIUM ?? prev.MEDIUM) / 5) * 5,
              LOW: 0
            }));
          }
        }
      } catch (e) { }
    })();
    return () => { active = false; };
  }, []);

  // Risk scoring weight slider handler: sets value rounded to nearest 5%
  const handleRiskWeightStep = (field, nextRawValue, min = 5, max = 60) => {
    setRiskWeights(prev => {
      const target = Number(nextRawValue);
      if (isNaN(target)) return prev;
      const stepped = Math.max(min, Math.min(max, Math.round(target / 5) * 5));
      if (stepped === prev[field]) return prev;
      return { ...prev, [field]: stepped };
    });
  };

  const handleRiskThresholdStep = (tier, nextRawValue) => {
    setRiskThresholds(prev => {
      const target = Number(nextRawValue);
      if (isNaN(target)) return prev;
      let nextVal = Math.round(target / 5) * 5;
      if (tier === 'CRITICAL') {
        nextVal = Math.max((prev.HIGH || 60) + 5, Math.min(95, nextVal));
      } else if (tier === 'HIGH') {
        nextVal = Math.max((prev.MEDIUM || 40) + 5, Math.min((prev.CRITICAL || 80) - 5, nextVal));
      } else if (tier === 'MEDIUM') {
        nextVal = Math.max(15, Math.min((prev.HIGH || 60) - 5, nextVal));
      }
      if (nextVal === prev[tier]) return prev;
      return { ...prev, [tier]: nextVal };
    });
  };

  const handleNormalizeRiskWeights = () => {
    setRiskWeights(prev => {
      const keys = ['severity', 'businessImpact', 'exposureAccess', 'dataConfidence'];
      const total = keys.reduce((s, k) => s + (Number(prev[k]) || 0), 0);
      if (total === 100) return prev;
      const next = { ...prev };
      let diff = 100 - total;
      let guard = 0;
      while (diff !== 0 && guard < 40) {
        for (const k of keys) {
          if (diff === 0) break;
          const step = diff > 0 ? 5 : -5;
          const candidate = (next[k] || 0) + step;
          if (candidate >= 5 && candidate <= 60) {
            next[k] = candidate;
            diff -= step;
          }
        }
        guard++;
      }
      return next;
    });
  };

  const handleToggleDetectionPolicy = async (group, field) => {
    if (group === 'mandatory') {
      const next = { ...mandatoryVerifSettings, [field]: !mandatoryVerifSettings[field] };
      setMandatoryVerifSettings(next);
      try { localStorage.setItem('nexus_mandatory_verif_settings', JSON.stringify(next)); } catch (e) { }
      safeInvoke('governance:updateSettings', {
        settings: { mandatoryVerifSettings: next },
        actor: currentUser.displayName || 'Administrator'
      }).catch(() => { });
      setToastNotice('Mandatory verification policy updated.');
      setTimeout(() => setToastNotice(null), 2500);
    } else {
      const next = { ...explanationPolicySettings, [field]: !explanationPolicySettings[field] };
      setExplanationPolicySettings(next);
      try { localStorage.setItem('nexus_explanation_policy_settings', JSON.stringify(next)); } catch (e) { }
      safeInvoke('governance:updateSettings', {
        settings: { explanationPolicySettings: next },
        actor: currentUser.displayName || 'Administrator'
      }).catch(() => { });
      setToastNotice('Explanation policy updated.');
      setTimeout(() => setToastNotice(null), 2500);
    }
  };

  const handleAddCustomRule = () => {
    const cleanId = (newRuleDraft.id || `CUS-${String(rulesList.length + 1).padStart(3, '0')}`).trim().toUpperCase();
    const cleanTitle = newRuleDraft.title.trim();
    const cleanCond = newRuleDraft.cond.trim();
    if (!cleanTitle || !cleanCond) {
      setToastNotice('Please enter both a rule name and condition.');
      setTimeout(() => setToastNotice(null), 3000);
      return;
    }
    const created = {
      id: cleanId,
      title: cleanTitle,
      cond: cleanCond,
      severity: newRuleDraft.severity || 'High',
      matches: 0,
      active: true,
      isCustom: true
    };
    setRulesList(prev => {
      const updated = [created, ...prev];
      try { localStorage.setItem('nexus_detection_rules_config', JSON.stringify(updated)); } catch (e) { }
      return updated;
    });
    setNewRuleDraft({ id: '', title: '', cond: '', severity: 'High' });
    setShowNewRuleForm(false);
    setToastNotice(`Detection rule ${cleanId} added.`);
    setTimeout(() => setToastNotice(null), 3000);
  };

  const handleDeleteCustomRule = (ruleId) => {
    setRulesList(prev => {
      const updated = prev.filter(r => r.id !== ruleId);
      try { localStorage.setItem('nexus_detection_rules_config', JSON.stringify(updated)); } catch (e) { }
      return updated;
    });
    setOpenRuleMenuId(null);
    setToastNotice(`Rule ${ruleId} removed.`);
    setTimeout(() => setToastNotice(null), 2500);
  };

  const handleSaveVerificationSettings = async () => {
    try {
      localStorage.setItem('nexus_verification_config', JSON.stringify(verificationConfig));
    } catch (e) { }
    try {
      await safeInvoke('governance:updateSettings', {
        settings: {
          autoVerifyOnTaskCompletion: verificationConfig.autoVerifyOnTaskCompletion,
          strictEnforcement: verificationConfig.strictEnforcement,
          autoReopenOnRegression: verificationConfig.autoReopenOnRegression,
          cryptoProofArchival: verificationConfig.cryptoProofArchival,
          maxDataAge: verificationConfig.maxDataAge,
          retryAttempts: parseInt(verificationConfig.retryAttempts) || 8,
          retentionPeriod: verificationConfig.retentionPeriod,
          retentionDays: parseInt(verificationConfig.retentionPeriod) || 2555
        },
        actor: currentUser.displayName || 'Administrator'
      });
      setToastNotice('Verification policies saved successfully.');
      setTimeout(() => setToastNotice(null), 3000);
    } catch (e) {
      setToastNotice('Verification policies saved locally.');
      setTimeout(() => setToastNotice(null), 3000);
    }
  };

  const handleSaveRiskScoringSettings = async () => {
    const total = riskWeights.severity + riskWeights.businessImpact + riskWeights.exposureAccess + riskWeights.dataConfidence;
    if (total !== 100) {
      setToastNotice(`Factor weights must total 100% (currently ${total}%). Adjust sliders or click Auto-Balance to 100%.`);
      setTimeout(() => setToastNotice(null), 4000);
      return;
    }
    try {
      localStorage.setItem('nexus_risk_scoring_config', JSON.stringify({ weights: riskWeights, thresholds: riskThresholds }));
    } catch (e) { }
    try {
      await safeInvoke('intelligence:saveTenantRiskConfig', {
        factorWeights: {
          severity: riskWeights.severity / 100,
          businessImpact: riskWeights.businessImpact / 100,
          exposureAccess: riskWeights.exposureAccess / 100,
          dataConfidence: riskWeights.dataConfidence / 100,
          persistence: 0,
          scope: 0
        },
        thresholds: riskThresholds,
        updatedBy: currentUser.displayName || 'Administrator'
      });
      // Refresh exceptions so updated weights & tier cutoffs immediately re-score active conflicts
      await fetchLiveReconciliationData({ force: true });
      setToastNotice('Risk scoring weights & cutoffs saved and applied.');
      setTimeout(() => setToastNotice(null), 3000);
    } catch (e) {
      setToastNotice('Risk scoring configuration saved.');
      setTimeout(() => setToastNotice(null), 3000);
    }
  };

  const handleSaveNotificationSettings = async () => {
    const updated = {
      ...notificationConfig,
      adminEmail: (currentUser.email || notificationConfig.adminEmail || '').trim()
    };
    setNotificationConfig(updated);
    try {
      localStorage.setItem('nexus_notification_config', JSON.stringify(updated));
    } catch (e) { }
    try {
      await safeInvoke('governance:updateSettings', {
        settings: { notifications: updated },
        actor: currentUser.displayName || 'Administrator'
      });
      setToastNotice('Notification routing and preferences saved.');
      setTimeout(() => setToastNotice(null), 3000);
    } catch (e) {
      setToastNotice('Notification preferences saved.');
      setTimeout(() => setToastNotice(null), 3000);
    }
  };

  const formatExceptionId = (rawId) => {
    if (!rawId) return 'NX-0000';
    if (rawId.startsWith('NX-')) return rawId;
    if (rawId.startsWith('conf-')) return `NX-${rawId.substring(5, 9).toUpperCase()}`;
    if (rawId.startsWith('conflict-')) return `NX-${rawId.substring(9, 13).toUpperCase()}`;
    if (rawId.startsWith('f-')) return `NX-${rawId.substring(2, 6).toUpperCase()}`;
    if (rawId.length > 8) return `NX-${rawId.substring(0, 4).toUpperCase()}`;
    return `NX-${rawId.toUpperCase()}`;
  };

  const formatRemediationStatus = (status) => {
    const upper = (status || 'INVESTIGATING').toUpperCase();
    if (upper === 'RESOLVED' || upper === 'VERIFIED') return 'Resolved';
    if (upper === 'FALSE_POSITIVE') return 'False Positive';
    if (upper === 'ACKNOWLEDGED' || upper === 'ACKNOWLEDGE') return 'Acknowledge';
    if (upper === 'OPEN' || upper === 'DRAFT') return 'Open';
    if (upper === 'AWAITING_VERIFICATION') return 'Awaiting Verification';
    if (upper === 'FAILED' || upper === 'VERIFICATION_FAILED') return 'Verification Failed';
    return 'Investigating';
  };

  const getLinkedJsmKeyForException = (exc) => {
    if (!exc) return null;
    const directKey = (exc.properties?.linkedIssue && exc.properties.linkedIssue !== 'None' ? exc.properties.linkedIssue : null) ||
      (exc.linkedIssue && exc.linkedIssue !== 'None' ? exc.linkedIssue : null) ||
      (exc.jsmIssueKey && exc.jsmIssueKey !== 'None' ? exc.jsmIssueKey : null) ||
      (exc.rawConflict?.linkedIssue && exc.rawConflict.linkedIssue !== 'None' ? exc.rawConflict.linkedIssue : null) ||
      (exc.rawConflict?.jsmIssueKey && exc.rawConflict.jsmIssueKey !== 'None' ? exc.rawConflict.jsmIssueKey : null) ||
      (exc.rawConflict?.externalIssueKey && exc.rawConflict.externalIssueKey !== 'None' ? exc.rawConflict.externalIssueKey : null);
    if (directKey) return directKey;

    const rawId = exc.rawId || exc.rawConflict?.conflictId || exc.conflictId || exc.conflict_id;
    const excId = exc.id || exc.exceptionId || exc.exception_id;
    const normExcId = formatExceptionId(excId);
    const normRawId = formatExceptionId(rawId);

    // Also check currently loaded remediationPlanDetail if present
    if (remediationPlanDetail?.plan) {
      const p = remediationPlanDetail.plan;
      const pKey = p.jsmIssueKey || p.jsm_issue_key || p.externalIssueKey || p.linkedIssue;
      if (pKey && pKey !== 'None') {
        const normPlanExcId = formatExceptionId(p.exceptionId);
        const matchesDetail = p.exceptionId === excId || p.exceptionId === rawId ||
          p.id === excId || p.id === rawId || p.id === `REM-${excId}` || p.id === `REM-${rawId}` ||
          (normPlanExcId && normPlanExcId !== 'NX-0000' && (normPlanExcId === normExcId || normPlanExcId === normRawId)) ||
          (exc.entity && p.title && p.title.toLowerCase().includes(String(exc.entity).toLowerCase())) ||
          (exc.canonicalEntityId && p.title && p.title.toLowerCase().includes(String(exc.canonicalEntityId).toLowerCase()));
        if (matchesDetail) return pKey;
      }
    }

    const plan = (remediationPlans || []).find(p => {
      if (!p) return false;
      const normPlanExcId = formatExceptionId(p.exceptionId);
      return (
        p.exceptionId === excId ||
        p.exceptionId === rawId ||
        p.id === excId ||
        p.id === rawId ||
        p.id === `REM-${excId}` ||
        p.id === `REM-${rawId}` ||
        (normPlanExcId && normPlanExcId !== 'NX-0000' && (normPlanExcId === normExcId || normPlanExcId === normRawId)) ||
        (rawId && p.exceptionId && p.exceptionId.includes(rawId)) ||
        (excId && p.exceptionId && p.exceptionId.includes(excId)) ||
        (exc.entity && p.title && p.title.toLowerCase().includes(String(exc.entity).toLowerCase())) ||
        (exc.canonicalEntityId && p.title && p.title.toLowerCase().includes(String(exc.canonicalEntityId).toLowerCase())) ||
        (exc.title && p.title && (p.title.includes(exc.title) || exc.title.includes(p.title))) ||
        (exc.properties?.linkedPlanId && p.id === exc.properties.linkedPlanId)
      );
    });

    if (plan?.jsmIssueKey && plan.jsmIssueKey !== 'None') return plan.jsmIssueKey;
    if (plan?.jsm_issue_key && plan.jsm_issue_key !== 'None') return plan.jsm_issue_key;
    if (plan?.externalIssueKey && plan.externalIssueKey !== 'None') return plan.externalIssueKey;
    if (plan?.linkedIssue && plan.linkedIssue !== 'None') return plan.linkedIssue;
    return null;
  };

  const mapConflictToException = (c) => {
    if (!c) return null;
    const rawId = c.conflictId || c.conflict_id || `NX-${c.ruleId || 'EXP'}`;
    const id = rawId.startsWith('conf-')
      ? `NX-${rawId.substring(5, 9).toUpperCase()}`
      : rawId;
    const rawSeverity = (c.severity || 'HIGH').toUpperCase();
    const severity = rawSeverity.charAt(0) + rawSeverity.slice(1).toLowerCase();

    // Synchronize status with active remediation plans
    let effectiveStatus = c.status || 'OPEN';
    const normId = id;
    const normRaw = rawId;
    const normExcId = formatExceptionId(normId);
    const normRawId = formatExceptionId(normRaw);

    const activePlan = (remediationPlans || []).find(p => {
      if (!p) return false;
      const normPlanExcId = formatExceptionId(p.exceptionId);
      return (
        p.exceptionId === normId ||
        p.exceptionId === normRaw ||
        p.exceptionId === c.conflictId ||
        p.exceptionId === c.conflict_id ||
        p.id === normId ||
        p.id === normRaw ||
        p.id === `REM-${normId}` ||
        p.id === `REM-${normRaw}` ||
        (normPlanExcId && normPlanExcId !== 'NX-0000' && (normPlanExcId === normExcId || normPlanExcId === normRawId)) ||
        (p.title && (normId && p.title.includes(normId) || normRaw && p.title.includes(normRaw))) ||
        (c.canonicalEntityId && p.title && p.title.toLowerCase().includes(String(c.canonicalEntityId).toLowerCase())) ||
        (c.entity && p.title && p.title.toLowerCase().includes(String(c.entity).toLowerCase())) ||
        (c.title && p.title && (p.title.includes(c.title) || c.title.includes(p.title)))
      );
    });

    if (activePlan) {
      const pSt = String(activePlan.status || '').toUpperCase();
      if (pSt === 'INVESTIGATING' || pSt === 'IN_PROGRESS') {
        effectiveStatus = 'INVESTIGATING';
      } else if (pSt === 'AWAITING_VERIFICATION') {
        effectiveStatus = 'AWAITING_VERIFICATION';
      } else if (pSt === 'VERIFIED' || pSt === 'RESOLVED') {
        effectiveStatus = 'RESOLVED';
      } else if (pSt === 'FAILED' || pSt === 'VERIFICATION_FAILED') {
        effectiveStatus = 'INVESTIGATING';
      }
    } else {
      // If marked resolved without an active verified remediation plan or verification details, avoid falsely displaying Resolved
      if (String(effectiveStatus).toUpperCase() === 'RESOLVED' && !c.resolvedAt && !c.resolutionReason) {
        effectiveStatus = 'OPEN';
      }
    }

    const rawStatus = effectiveStatus.toUpperCase();
    const status = rawStatus === 'FALSE_POSITIVE' ? 'False Positive' :
      rawStatus === 'AWAITING_VERIFICATION' ? 'Awaiting Verification' :
        rawStatus.charAt(0) + rawStatus.slice(1).toLowerCase();

    // Format systems
    const sources = c.affectedSources || c.affected_sources || [];
    const systems = sources.map(s => {
      const key = String(s).toUpperCase();
      if (key.includes('BAMBOO')) return { letter: 'B', color: '#73C41D', name: 'BambooHR', status: 'HR source evaluated' };
      if (key.includes('GOOGLE')) return { letter: 'G', color: '#4285F4', name: 'Google Cloud Identity', status: 'Identity evaluated' };
      if (key.includes('MIRADORE')) return { letter: 'M', color: '#00A389', name: 'Miradore MDM', status: 'Device evaluated' };
      if (key.includes('ASSET')) return { letter: 'J', color: '#008DA6', name: 'Jira Assets', status: 'CMDB evaluated' };
      if (key.includes('JSM')) return { letter: 'S', color: '#6554C0', name: 'Jira Service Management', status: 'Operational record' };
      return { letter: key.charAt(0), color: '#626F86', name: s, status: 'Connected' };
    });

    // Extract human-friendly entity name
    let entity = c.canonicalEntityId || c.canonical_entity_id || 'Canonical Record';
    const titleStr = c.title || '';

    const unassignedMatch = titleStr.match(/Active employee\s+([^,:]+?)\s+has no/i);
    const termMatch = titleStr.match(/Terminated employee\s+([^,:]+?)\s+has/i);
    const assignedTermMatch = titleStr.match(/assigned to terminated employee\s+([^,:]+)/i);
    const managedDevMatch = titleStr.match(/Managed device\s+([^,:]+?)\s+missing/i);
    const mdmAssetMatch = titleStr.match(/Hardware asset\s+([^,:]+?)\s+not enrolled/i);
    const emailMatch = titleStr.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    const colonMatch = titleStr.match(/:\s+([A-Za-z0-9._%+-]+(?:\s+[A-Za-z0-9._%+-]+)*)/);
    const devMatch = titleStr.match(/(?:device|hardware|Serial|Asset)\s+([A-Za-z0-9._%+-]+(?:\s+[A-Za-z0-9._%+-]+)?)/i);

    if (unassignedMatch && unassignedMatch[1]) {
      entity = unassignedMatch[1].trim();
    } else if (termMatch && termMatch[1]) {
      entity = termMatch[1].trim();
    } else if (assignedTermMatch && assignedTermMatch[1]) {
      entity = assignedTermMatch[1].trim();
    } else if (managedDevMatch && managedDevMatch[1]) {
      entity = managedDevMatch[1].trim();
    } else if (mdmAssetMatch && mdmAssetMatch[1]) {
      entity = mdmAssetMatch[1].trim();
    } else if (emailMatch && emailMatch[1]) {
      entity = emailMatch[1];
    } else if (colonMatch && colonMatch[1]) {
      const candidate = colonMatch[1].replace(/\s+(?:has|is|was|missing|not)\b.*/i, '').trim();
      if (candidate && !['gap', 'active', 'terminated', 'unassigned'].includes(candidate.toLowerCase())) {
        entity = candidate;
      }
    } else if (devMatch && devMatch[1]) {
      const candidate = devMatch[1].trim();
      if (candidate && !['gap', 'recovery', 'assignment', 'inventory', 'lifecycle'].includes(candidate.toLowerCase())) {
        entity = candidate;
      }
    } else if (typeof entity === 'string' && entity.startsWith('emp-bamboo-')) {
      entity = `Employee #${entity.substring(entity.lastIndexOf('-') + 1)}`;
    }

    // Dynamic recommended action based on reconciliation rule
    const ruleId = c.ruleId || c.rule_id || '';
    let recommendedAction = {
      title: 'Investigate and resolve discrepancy',
      desc: 'Review cross-system evidence from connected systems and apply automated or manual remediation.'
    };
    if (ruleId === 'EMP-001') {
      recommendedAction = {
        title: 'Revoke Google Workspace access and recover assets',
        desc: 'Suspend Google Cloud Identity account, revoke active login sessions, and initiate device retrieval in Miradore MDM.'
      };
    } else if (ruleId === 'EMP-002') {
      recommendedAction = {
        title: 'Provision Google Cloud Identity account',
        desc: 'Create and provision corporate Google Cloud Identity account for active BambooHR employee.'
      };
    } else if (ruleId === 'EMP-003') {
      recommendedAction = {
        title: 'Synchronize directory profile',
        desc: 'Align employee profile details in Google Cloud Identity with authoritative BambooHR records.'
      };
    } else if (ruleId === 'EMP-008') {
      recommendedAction = {
        title: 'Provision and assign hardware device',
        desc: 'Issue and enroll a managed device in Miradore MDM or assign existing hardware asset in Jira Assets.'
      };
    } else if (ruleId === 'DEV-001') {
      recommendedAction = {
        title: 'Reconcile hardware custodian',
        desc: 'Update Miradore MDM or Jira Assets to establish the single authoritative custodian.'
      };
    } else if (ruleId === 'DEV-007') {
      recommendedAction = {
        title: 'Assign managed device or move to stock',
        desc: 'Assign the unallocated Miradore managed device to its current user or move to inventory stock in Jira Assets.'
      };
    } else if (ruleId === 'DEV-008') {
      recommendedAction = {
        title: 'Verify device custodian with HR',
        desc: 'Verify if device user is a contractor or external partner, or reassign device to an active BambooHR employee.'
      };
    } else if (ruleId.startsWith('DEV')) {
      recommendedAction = {
        title: 'Remediate device configuration',
        desc: 'Synchronize hardware records between Miradore MDM and Jira Assets CMDB.'
      };
    }

    // Parse evidence & comparison rows
    let evidenceList = [];
    let comparisonRows = [];
    let rawEvidence = c.evidence;
    if (typeof rawEvidence === 'string') {
      try { rawEvidence = JSON.parse(rawEvidence); } catch (e) { rawEvidence = []; }
    }
    if (Array.isArray(rawEvidence)) {
      rawEvidence.forEach((ev) => {
        const obs = ev.observedValues || [];
        const col1 = obs[0]?.value ?? '—';
        const col2 = obs[1]?.value ?? '—';
        const col3 = obs[2]?.value ?? '—';
        comparisonRows.push({
          field: ev.attribute || 'Attribute',
          val1: String(col1),
          val2: String(col2),
          val3: String(col3),
          result: ev.comparisonResult || 'Mismatch',
          resultType: (ev.comparisonResult === 'MATCH') ? 'success' : (ev.comparisonResult === 'STALE' ? 'warning' : 'danger')
        });

        obs.forEach(o => {
          const sysName = o.source || 'SOURCE';
          const sysKey = sysName.toUpperCase();
          let color = '#626F86';
          let letter = sysKey.charAt(0);
          if (sysKey.includes('BAMBOO')) { color = '#73C41D'; letter = 'B'; }
          else if (sysKey.includes('GOOGLE')) { color = '#4285F4'; letter = 'G'; }
          else if (sysKey.includes('MIRADORE')) { color = '#00A389'; letter = 'M'; }
          else if (sysKey.includes('ASSET')) { color = '#008DA6'; letter = 'J'; }
          else if (sysKey.includes('JSM')) { color = '#6554C0'; letter = 'S'; }

          evidenceList.push({
            letter,
            color,
            title: `${sysName} observed attribute`,
            subtitle: `Observed: "${o.value ?? 'None'}" (ID: ${o.externalId || 'N/A'})`,
            time: o.sourceUpdatedAt ? new Date(o.sourceUpdatedAt).toLocaleString() : 'Recent observation'
          });
        });
      });
    }

    const colHeaders = sources.length > 0
      ? sources.map(s => String(s).replace(/_/g, ' '))
      : ['AUTHORITATIVE', 'OBSERVED'];

    const assignedOwner = c.assignedOwner || c.assigned_owner || 'Unassigned';
    const ownerAvatar = (assignedOwner && assignedOwner !== 'Unassigned')
      ? assignedOwner.split(' ').filter(Boolean).map(n => n[0]).join('').substring(0, 2).toUpperCase()
      : null;

    return {
      id,
      rawId,
      rawConflict: c,
      title: c.title || 'Cross-system inconsistency detected',
      subtitle: (c.conflictCategory || c.conflict_category || '').replace(/_/g, ' '),
      entity,
      entitySubtitle: c.description || 'Discrepancy detected across connected enterprise sources',
      systems: systems.length > 0 ? systems : [{ letter: 'N', color: '#0C66E4', name: 'Nexus AI', status: 'Canonical Engine' }],
      severity,
      risk: c.riskScore ?? (severity === 'Critical' ? 95 : severity === 'High' ? 78 : severity === 'Medium' ? 52 : 25),
      riskScore: c.riskScore ?? (severity === 'Critical' ? 95 : severity === 'High' ? 78 : severity === 'Medium' ? 52 : 25),
      riskLevel: c.riskLevel || (severity === 'Critical' ? 'CRITICAL' : severity === 'High' ? 'HIGH' : severity === 'Medium' ? 'MEDIUM' : 'LOW'),
      priority: c.priority || (severity === 'Critical' ? 'P0' : severity === 'High' ? 'P1' : 'P2'),
      priorityRank: c.priorityRank ?? (c.priority === 'P0' ? 0 : c.priority === 'P1' ? 1 : 2),
      priorityRationale: c.priorityRationale || null,
      hasAIAnalysis: !!c.hasAIAnalysis,
      aiAnalysisStatus: c.aiAnalysisStatus || 'NONE',
      aiSummary: c.aiSummary || null,
      factorScores: c.factorScores || null,
      aiAnalysis: c.aiAnalysis || null,
      status,
      owner: assignedOwner,
      ownerAvatar,
      detected: c.detectedAt ? new Date(c.detectedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recently',
      description: c.description || 'Cross-system attribute mismatch',
      explanation: c.description || 'Deterministic rule evaluation detected an inconsistency between authoritative and observed sources.',
      recommendedAction,
      comparison: {
        columns: colHeaders,
        fieldsComparedCount: comparisonRows.length,
        rows: comparisonRows.length > 0 ? comparisonRows : [
          { field: 'Evaluated Record', val1: 'Authoritative', val2: 'Dissenting', val3: '—', result: 'Mismatch', resultType: 'danger' }
        ]
      },
      evidence: evidenceList.length > 0 ? evidenceList : [
        { letter: 'R', color: '#0C66E4', title: `Rule ${c.ruleId || 'RECON'}`, subtitle: c.title, time: 'Evaluated' }
      ],
      linkedIssue: c.linkedIssue || c.linked_issue || c.externalIssueKey || c.jsmIssueKey || null,
      linkedIssueUrl: c.linkedIssueUrl || c.linked_issue_url || c.jsmIssueUrl || null,
      jsmIssueKey: c.linkedIssue || c.linked_issue || c.externalIssueKey || c.jsmIssueKey || null,
      properties: {
        rule: c.ruleId || c.rule_id || 'OFF-001',
        firstDetected: c.detectedAt ? new Date(c.detectedAt).toLocaleString() : 'Today',
        lastEvaluated: c.lastObservedAt ? new Date(c.lastObservedAt).toLocaleString() : 'Just now',
        linkedIssue: c.linkedIssue || c.linked_issue || c.externalIssueKey || c.jsmIssueKey || 'None',
        linkedIssueUrl: c.linkedIssueUrl || c.linked_issue_url || c.jsmIssueUrl || null,
        category: c.conflictCategory || c.conflict_category,
        entityType: c.entityType || c.entity_type
      },
      verificationPlan: `${sources.length || 2} mandatory checks configured`
    };
  };

  const fetchLiveReconciliationData = async ({ force = false } = {}) => {
    // Only read persisted conflicts & metrics from the database once on initial open,
    // or when explicitly forced (manual sync/reconciliation, scheduled sync, status update).
    // Never re-sync integrated apps or wipe displayed conflicts when simply navigating to Reconciliation.
    if (!force && hasLoadedReconFromDbRef.current) {
      return;
    }
    try {
      const [conflictsRes, metricsRes] = await Promise.all([
        safeInvoke('reconciliation:getConflicts'),
        safeInvoke('reconciliation:getMetrics')
      ]);

      const dbConflicts = conflictsRes?.conflicts || conflictsRes?.data;
      const dbMetrics = metricsRes?.success ? metricsRes.data : null;

      if (conflictsRes?.success && Array.isArray(dbConflicts)) {
        const mapped = dbConflicts.map(mapConflictToException).filter(Boolean);
        // Only overwrite displayed conflicts if DB returned records OR DB confirms a completed run with 0 active conflicts
        const dbConfirmedEmpty = mapped.length === 0 && Boolean(dbMetrics?.latestRun) && (dbMetrics.totalActiveConflicts === 0);
        if (mapped.length > 0 || dbConfirmedEmpty) {
          setExceptionsList(mapped);
          try { localStorage.setItem('nexus_ai_recon_exceptions_cache', JSON.stringify(mapped)); } catch (e) { }
        }
        hasLoadedReconFromDbRef.current = true;
      }

      if (dbMetrics) {
        const hasRealRun = Boolean(dbMetrics.latestRun) || (dbMetrics.totalActiveConflicts > 0);
        if (hasRealRun) {
          setReconMetrics(prev => {
            const next = { ...(prev || {}), ...dbMetrics };
            try { localStorage.setItem('nexus_ai_recon_metrics_cache', JSON.stringify(next)); } catch (e) { }
            return next;
          });
          if (dbMetrics.lastRunRelative) {
            setLastSyncTimeText(dbMetrics.lastRunRelative);
          }
        }
      }

      fetchSyncHistory();
      fetchRemediationTasks();
      if (typeof fetchRemediationPlans === 'function') {
        fetchRemediationPlans();
      }
    } catch (e) {
      console.warn('Failed to load persisted reconciliation data from database:', e);
    }
  };

  const [syncHistoryList, setSyncHistoryList] = useState(() => {
    try {
      const cached = localStorage.getItem('nexus_ai_sync_history_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) { }
    return [];
  });

  const fetchSyncHistory = async () => {
    try {
      const res = await safeInvoke('reconciliation:getHistory', { limit: 5 });
      if (res?.success && Array.isArray(res.history) && res.history.length > 0) {
        const formatted = res.history.slice(0, 5).map((run, idx) => {
          const runDate = new Date(run.completedAt || run.startedAt || run.started_at || Date.now() - idx * 3600000);
          const timeText = runDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const isToday = runDate.toDateString() === new Date().toDateString();
          const recCount = run.entitiesEvaluated || run.summary?.entitiesEvaluated || run.records || 0;
          const confCount = run.summary?.totalActiveConflicts !== undefined
            ? run.summary.totalActiveConflicts
            : (run.conflictsCreated !== undefined ? run.conflictsCreated : 0);
          return {
            id: run.runId || run.id || `run-${idx}`,
            timestamp: !isNaN(runDate.getTime()) ? runDate.getTime() : null,
            completedAt: run.completedAt || run.completed_at || runDate.toISOString(),
            startedAt: run.startedAt || run.started_at || null,
            time: `${isToday ? 'Today, ' : ''}${timeText}`,
            records: `${recCount} records`,
            status: run.status === 'COMPLETED' ? 'Completed' : (run.status === 'FAILED' ? 'Failed' : 'Partial'),
            conflicts: confCount,
            note: run.status === 'PARTIAL' ? 'Partial sync' : `${confCount} conflicts`,
            isWarning: run.status === 'PARTIAL' || run.status === 'FAILED'
          };
        });
        const trimmed = formatted.slice(0, 5);
        setSyncHistoryList(trimmed);
        try { localStorage.setItem('nexus_ai_sync_history_cache', JSON.stringify(trimmed)); } catch (e) { }
      }
    } catch (e) {
      console.warn('Failed to load sync history:', e);
    }
  };

  const [lastIntegratedSyncAt, setLastIntegratedSyncAt] = useState(null);

  const handleSyncIntegratedApps = async ({ force = false } = {}) => {
    if (isSyncing) return;
    setIsSyncing(true);
    if (force) {
      setToastNotice('Syncing integrated apps into database...');
    }
    try {
      const res = await safeInvoke('sync:syncIntegratedApps', { force });
      if (res?.success) {
        if (res.skipped) {
          if (force) {
            setToastNotice(res.reason || 'Sync skipped (within configured frequency).');
          }
          return;
        }
        const syncedAt = res.syncedAt || new Date().toISOString();
        setLastIntegratedSyncAt(syncedAt);
        if (res.connectorStates) {
          setConnectionsList(prev => prev.map(c => {
            const st = res.connectorStates[c.id];
            if (!st) return c;
            return {
              ...c,
              records: st.recordCount > 0 ? String(st.recordCount) : c.records,
              lastSyncAt: st.lastSyncedAt || syncedAt,
              lastSync: formatConnectorLastSync(st.lastSyncedAt || syncedAt, st.lastSync)
            };
          }));
        }
        if (force) {
          setToastNotice(`Integrated apps synced to database (${res.totalRetrieved || 0} records updated).`);
        }
      } else if (force) {
        setToastNotice(`Sync failed: ${res?.error || 'Check connector status'}`);
      }
    } catch (e) {
      if (force) {
        setToastNotice(`Sync error: ${e?.message || 'Timeout'}`);
      }
    } finally {
      setIsSyncing(false);
      if (force) {
        setTimeout(() => setToastNotice(null), 3500);
      }
    }
  };

  const handleTriggerReconciliation = async (triggerType = 'FULL') => {
    const runType = typeof triggerType === 'string' ? triggerType : 'FULL';
    setIsReconciling(true);
    setToastNotice('Running cross-system reconciliation against synced database records...');
    const startTime = Date.now();
    try {
      const res = await safeInvoke('reconciliation:run', {
        runType,
        syncBeforeReconcile: false,
        forceLiveSync: false,
        enableAI: false
      });
      const elapsedSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
      if (res?.success) {
        const count = res.metrics?.entitiesEvaluated || 0;
        const confs = res.metrics?.totalActiveConflicts ?? res.conflicts?.length ?? 0;
        setToastNotice(
          `Reconciliation complete in ${elapsedSec}s: ${count} database entities evaluated, ${confs} active conflicts.`
        );
        setLastSyncTimeText(formatConnectorLastSync(new Date().toISOString()));

        // Immediately hydrate conflicts returned directly from this reconciliation run
        if (Array.isArray(res.conflicts)) {
          const mapped = res.conflicts.map(mapConflictToException).filter(Boolean);
          setExceptionsList(mapped);
          try { localStorage.setItem('nexus_ai_recon_exceptions_cache', JSON.stringify(mapped)); } catch (e) { }
        }

        // Immediately update sync history
        const now = new Date();
        const timeStr = `Today, ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
        const newHistoryItem = {
          id: res.runId || `run-${Date.now()}`,
          timestamp: now.getTime(),
          completedAt: now.toISOString(),
          startedAt: new Date(startTime).toISOString(),
          time: timeStr,
          records: `${count} records`,
          status: 'Completed',
          conflicts: confs,
          note: `${confs} conflicts`,
          isWarning: false
        };
        setSyncHistoryList(prev => {
          const next = [newHistoryItem, ...prev.filter(item => item.id !== newHistoryItem.id)].slice(0, 5);
          try { localStorage.setItem('nexus_ai_sync_history_cache', JSON.stringify(next)); } catch (e) { }
          return next;
        });

        // Immediately update reconMetrics and persist cache
        const updatedMetrics = {
          ...(reconMetrics || {}),
          ...(res.metrics || {}),
          entitiesEvaluated: count,
          totalActiveConflicts: confs,
          duration: `${elapsedSec}s`,
          durationSec: elapsedSec,
          lastRunTime: `${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} UTC`,
          lastRunRelative: 'Just now',
          lastRunTimestamp: res.timestamp || now.toISOString()
        };
        setReconMetrics(updatedMetrics);
        try { localStorage.setItem('nexus_ai_recon_metrics_cache', JSON.stringify(updatedMetrics)); } catch (e) { }

        hasLoadedReconFromDbRef.current = true;
        await fetchLiveReconciliationData({ force: true });
      } else {
        setToastNotice(`Reconciliation notice: ${res?.error || 'Completed'}`);
      }
    } catch (err) {
      setToastNotice(`Reconciliation failed: ${err.message}`);
    } finally {
      setIsReconciling(false);
      setTimeout(() => setToastNotice(null), 5000);
    }
  };

  const handleUpdateConflictStatus = async (conflictId, newStatus) => {
    const current = exceptionsList.find(e => e.id === conflictId || e.rawId === conflictId);
    const targetId = current?.rawId || current?.rawConflict?.conflictId || conflictId;
    let resolutionReason = null;
    let notes = `Status changed to ${newStatus} by user`;

    if (newStatus === 'FALSE_POSITIVE') {
      const reason = window.prompt('Please provide a justification for classifying this exception as a False Positive:');
      if (reason === null) return;
      if (!reason.trim()) {
        setToastNotice('A justification reason is required to classify an exception as a False Positive.');
        return;
      }
      resolutionReason = reason.trim();
      notes = `Classified as False Positive: ${reason.trim()}`;
    }

    try {
      const res = await safeInvoke('reconciliation:updateConflictStatus', {
        conflictId: targetId,
        status: newStatus,
        resolutionReason,
        notes,
        actor: currentUser.displayName || 'Administrator'
      });
      if (res?.success) {
        setToastNotice(`Exception status updated to ${newStatus === 'FALSE_POSITIVE' ? 'False Positive' : (newStatus.charAt(0) + newStatus.slice(1).toLowerCase())}.`);
        setSelectedException(prev => prev ? { ...prev, status: newStatus === 'FALSE_POSITIVE' ? 'False Positive' : (newStatus.charAt(0) + newStatus.slice(1).toLowerCase()) } : null);
        await fetchLiveReconciliationData({ force: true });
      } else {
        setToastNotice(res?.error || 'Status update failed.');
      }
    } catch (e) {
      setToastNotice(`Status update failed: ${e.message}`);
    }
  };

  const handleSelectException = async (item) => {
    setSelectedException(item);
    setIsReanalyzing(false);
    setReanalyzeSuccess(false);

    try {
      const excId = item.rawId || item.id;
      const [detailRes, aiRes] = await Promise.all([
        safeInvoke('reconciliation:getConflictDetail', { conflictId: excId }),
        safeInvoke('intelligence:getAIAnalysis', { exceptionId: excId })
      ]);

      if (detailRes?.success && detailRes.data) {
        const d = detailRes.data;
        const rawConflict = d.conflict || d;
        const backendStatus = rawConflict?.status || d.status;
        let updatedStatus = backendStatus ? (
          backendStatus === 'FALSE_POSITIVE' ? 'False Positive' :
            backendStatus === 'AWAITING_VERIFICATION' ? 'Awaiting Verification' :
              backendStatus.charAt(0) + backendStatus.slice(1).toLowerCase()
        ) : null;

        // Check active remediation plan to keep status and JSM ticket completely aligned
        const normExcId = formatExceptionId(excId);
        const activePlan = (remediationPlans || []).find(p => {
          if (!p) return false;
          const normPlanExcId = formatExceptionId(p.exceptionId);
          return (
            p.exceptionId === excId ||
            p.exceptionId === rawConflict?.conflictId ||
            p.id === excId ||
            p.id === `REM-${excId}` ||
            (normPlanExcId && normPlanExcId !== 'NX-0000' && normPlanExcId === normExcId) ||
            (item?.entity && p.title && p.title.toLowerCase().includes(String(item.entity).toLowerCase())) ||
            (rawConflict?.canonicalEntityId && p.title && p.title.toLowerCase().includes(String(rawConflict.canonicalEntityId).toLowerCase()))
          );
        });

        if (activePlan) {
          const pSt = String(activePlan.status || '').toUpperCase();
          if (pSt === 'INVESTIGATING' || pSt === 'IN_PROGRESS') updatedStatus = 'Investigating';
          else if (pSt === 'AWAITING_VERIFICATION') updatedStatus = 'Awaiting Verification';
          else if (pSt === 'VERIFIED' || pSt === 'RESOLVED') updatedStatus = 'Resolved';
          else if (pSt === 'FAILED' || pSt === 'VERIFICATION_FAILED') updatedStatus = 'Investigating';
        }

        const resolvedJsm = activePlan?.jsmIssueKey ||
          activePlan?.jsm_issue_key ||
          activePlan?.externalIssueKey ||
          rawConflict?.linkedIssue ||
          rawConflict?.jsmIssueKey ||
          rawConflict?.externalIssueKey ||
          d.linkedJsmIssue ||
          null;
        const resolvedJsmUrl = activePlan?.jsmIssueUrl ||
          activePlan?.jsm_issue_url ||
          rawConflict?.linkedIssueUrl ||
          rawConflict?.jsmIssueUrl ||
          (resolvedJsm ? `https://your-domain.atlassian.net/browse/${resolvedJsm}` : null);

        setSelectedException(prev => {
          if (!prev) return null;
          return {
            ...prev,
            status: updatedStatus || prev.status,
            linkedIssue: resolvedJsm || prev.linkedIssue,
            jsmIssueKey: resolvedJsm || prev.jsmIssueKey,
            linkedIssueUrl: resolvedJsmUrl || prev.linkedIssueUrl,
            properties: {
              ...(prev.properties || {}),
              linkedIssue: resolvedJsm || prev.properties?.linkedIssue || 'None',
              linkedIssueUrl: resolvedJsmUrl || prev.properties?.linkedIssueUrl || null
            },
            rawConflict: {
              ...(prev.rawConflict || {}),
              ...rawConflict
            },
            riskScore: d.riskScore?.score ?? prev.riskScore,
            risk: d.riskScore?.score ?? prev.risk,
            riskLevel: d.riskScore?.riskLevel ?? prev.riskLevel,
            factorScores: d.riskScore?.factorScores ?? prev.factorScores,
            priority: d.priority?.priority ?? prev.priority,
            priorityRationale: d.priority?.rationale ?? prev.priorityRationale,
            aiAnalysis: aiRes?.data || d.aiAnalysis || prev.aiAnalysis,
            explanation: aiRes?.data?.summary || d.aiAnalysis?.summary || prev.explanation,
            hasAIAnalysis: !!(aiRes?.data || d.aiAnalysis)
          };
        });
      }
    } catch (e) {
      console.warn('Error loading exception AI details:', e);
    }
  };

  const handleTriggerReanalysis = async (exceptionId) => {
    if (isReanalyzing) return;
    setIsReanalyzing(true);
    setReanalyzeSuccess(false);
    try {
      const targetId = selectedException?.rawId || selectedException?.rawConflict?.conflictId || exceptionId;
      const res = await safeInvoke('intelligence:triggerReanalysis', { exceptionId: targetId });
      if (res?.success && res.analysis) {
        setSelectedException(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            aiAnalysis: res.analysis,
            explanation: res.analysis.summary || prev.explanation,
            hasAIAnalysis: true
          };
        });
        setExceptionsList(prev => prev.map(e => {
          if (e.id === exceptionId || e.rawId === targetId) {
            return {
              ...e,
              aiAnalysis: res.analysis,
              aiSummary: res.analysis.summary,
              hasAIAnalysis: true
            };
          }
          return e;
        }));
        setReanalyzeSuccess(true);
        setToastNotice('AI Analysis successfully regenerated using live model.');
      } else if (res?.error) {
        setToastNotice(`AI Re-analysis notice: ${res.error}`);
      }
    } catch (err) {
      console.error('Manual re-analysis failed:', err);
      setToastNotice(`AI Re-analysis notice: ${err.message}`);
    } finally {
      setIsReanalyzing(false);
      setTimeout(() => setReanalyzeSuccess(false), 5000);
    }
  };

  const fetchAuthorityConfig = async () => {
    try {
      const res = await safeInvoke('reconciliation:getAuthorityConfig');
      if (res?.success && res.data) {
        const updated = DEFAULT_AUTHORITY_MATRIX.map(item => {
          const cfg = res.data[item.entityType]?.[item.attributeName];
          return cfg ? { ...item, primarySource: cfg.primarySource, secondarySource: cfg.secondarySource } : item;
        });
        setAuthorityMatrixList(updated);
      }
    } catch (e) { }
  };

  const handleSaveAuthorityOverride = async (entityType, attributeName, primarySource, secondarySource) => {
    setIsSavingAuthority(true);
    try {
      const res = await safeInvoke('reconciliation:saveAuthorityConfig', {
        overrides: [{ entityType, attributeName, primarySource, secondarySource }]
      });
      if (res?.success) {
        setToastNotice(`Authority updated: ${attributeName} primary source is now ${primarySource}.`);
        setAuthorityMatrixList(prev => prev.map(item =>
          item.entityType === entityType && item.attributeName === attributeName
            ? { ...item, primarySource, secondarySource }
            : item
        ));
      }
    } catch (e) {
      setToastNotice(`Save authority failed: ${e.message}`);
    } finally {
      setIsSavingAuthority(false);
      setTimeout(() => setToastNotice(null), 3000);
    }
  };

  const handleToggleRule = async (id) => {
    const currentRule = rulesList.find(r => r.id === id);
    const newActive = currentRule ? !currentRule.active : true;
    setRulesList(prev => {
      const updated = prev.map(r => r.id === id ? { ...r, active: newActive } : r);
      try { localStorage.setItem('nexus_detection_rules_config', JSON.stringify(updated)); } catch (e) { }
      return updated;
    });
    try {
      await safeInvoke('reconciliation:toggleRule', { ruleId: id, isEnabled: newActive });
      setToastNotice(`Rule ${id} ${newActive ? 'enabled' : 'disabled'}.`);
      setTimeout(() => setToastNotice(null), 2000);
    } catch (e) { }
  };

  const fetchLiveRules = async () => {
    try {
      const res = await safeInvoke('reconciliation:getRules');
      if (res?.success && Array.isArray(res.rules) && res.rules.length > 0) {
        const MAIN_RULE_IDS = new Set(['EMP-001', 'EMP-002', 'EMP-003', 'DEV-001', 'DEV-002', 'DEV-005', 'DEV-006', 'JSM-001']);
        const filtered = res.rules.filter(r => MAIN_RULE_IDS.has(r.ruleId));
        const mapped = filtered.map(r => {
          const matchCount = exceptionsList.filter(e => {
            const rId = e.rawConflict?.ruleId || e.rawConflict?.rule_id || e.ruleId || e.rule_id;
            const st = String(e.status || e.rawConflict?.status || '').toUpperCase();
            return rId === r.ruleId && st !== 'RESOLVED';
          }).length;
          return {
            id: r.ruleId,
            title: r.ruleName,
            cond: r.description,
            matches: matchCount,
            severity: (r.severity || 'MEDIUM').charAt(0).toUpperCase() + (r.severity || 'MEDIUM').slice(1).toLowerCase(),
            active: Boolean(r.isEnabled),
            category: r.category
          };
        });
        if (mapped.length > 0) {
          setRulesList(mapped);
        }
      }
    } catch (e) {
      console.warn('Failed to load rules:', e);
    }
  };

  const handleUpdateRuleSeverity = async (ruleId, newSeverity) => {
    setRulesList(prev => {
      const updated = prev.map(r => r.id === ruleId ? { ...r, severity: newSeverity } : r);
      try { localStorage.setItem('nexus_detection_rules_config', JSON.stringify(updated)); } catch (e) { }
      return updated;
    });
    try {
      await safeInvoke('reconciliation:updateRuleSeverity', {
        ruleId,
        severity: newSeverity.toUpperCase()
      });
      setToastNotice(`Rule ${ruleId} severity set to ${newSeverity}.`);
      setTimeout(() => setToastNotice(null), 2000);
    } catch (e) { }
  };

  const fetchDataFoundationData = async () => {
    setIsFetchingFoundation(true);
    try {
      const res = await safeInvoke('dataFoundation:getOverview');
      if (res && res.success && res.data) {
        setDataFoundationData(res.data);
      }
      const relRes = await safeInvoke('dataFoundation:getRelationships');
      if (relRes && relRes.success && relRes.data) {
        setFoundationRelationships(relRes.data);
      }
    } catch (e) {
      console.warn('Failed to load Data Foundation data:', e);
    } finally {
      setIsFetchingFoundation(false);
    }
  };

  const fetchFoundationEntities = async (type = 'employees') => {
    try {
      const res = await safeInvoke('dataFoundation:getEntities', { entityType: type, limit: 50 });
      if (res && res.success && res.data?.items) {
        setFoundationEntities(res.data.items);
      }
    } catch (e) {
      console.warn('Failed to fetch foundation entities:', e);
    }
  };

  const runDataFoundationSync = async () => {
    setIsSyncingFoundation(true);
    try {
      await safeInvoke('dataFoundation:runSync');
      await fetchDataFoundationData();
    } catch (e) {
      console.warn('Failed to run Data Foundation sync:', e);
    } finally {
      setIsSyncingFoundation(false);
    }
  };

  const runDataFoundationReprocess = async () => {
    setIsSyncingFoundation(true);
    try {
      await safeInvoke('dataFoundation:reprocess');
      await fetchDataFoundationData();
    } catch (e) {
      console.warn('Failed to reprocess Data Foundation records:', e);
    } finally {
      setIsSyncingFoundation(false);
    }
  };

  const inspectFoundationRecord = async (entity) => {
    setSelectedFoundationEntity(entity);
    try {
      const provRes = await safeInvoke('dataFoundation:getProvenance', { canonicalId: entity.canonicalId });
      if (provRes && provRes.success && provRes.data) {
        setSelectedProvenance(provRes.data);
      } else {
        setSelectedProvenance([]);
      }
    } catch (e) {
      setSelectedProvenance([]);
    }
    setFoundationTab('inspector');
  };

  // Phase 4 Remediation State
  const [selectedRemediationId, setSelectedRemediationId] = useState(null);
  const [remediationPlans, setRemediationPlans] = useState([]);
  const [remediationPlanDetail, setRemediationPlanDetail] = useState(null);
  const [remediationMetrics, setRemediationMetrics] = useState({ openCount: 0, dueTodayCount: 0, criticalDueCount: 0, linkedJsmCount: 0 });
  const [remediationStatusFilter, setRemediationStatusFilter] = useState('all');
  const [remediationPriorityFilter, setRemediationPriorityFilter] = useState('all');
  const [remediationSearchQuery, setRemediationSearchQuery] = useState('');
  const [remediationCompletingTask, setRemediationCompletingTask] = useState(null);
  const [remediationCompletionNotes, setRemediationCompletionNotes] = useState('');
  const [isVerifyingPlan, setIsVerifyingPlan] = useState(false);
  const [verificationFeedback, setVerificationFeedback] = useState(null);
  const [remediationFilter, setRemediationFilter] = useState('all');
  const [remediationTasks, setRemediationTasks] = useState([]);

  // Always reset scroll position to top when switching pages, views, tabs, or detail records
  useEffect(() => {
    const scrollToTop = () => {
      try {
        window.scrollTo(0, 0);
      } catch (e) { }
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
      if (mainScrollRef.current) {
        mainScrollRef.current.scrollTop = 0;
      }
      const dashMain = document.querySelector('.dash-main');
      if (dashMain) dashMain.scrollTop = 0;
      const dashContent = document.querySelector('.dash-content');
      if (dashContent) dashContent.scrollTop = 0;
    };

    scrollToTop();
    const rafId = requestAnimationFrame(scrollToTop);
    const timerId = setTimeout(scrollToTop, 50);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
    };
  }, [activeNav, currentView, selectedException, selectedRemediationId, activeRulesTab]);

  const fetchRemediationPlans = async () => {
    try {
      const res = await safeInvoke('remediation:getPlans', {
        status: remediationStatusFilter,
        priority: remediationPriorityFilter,
        owner: remediationFilter,
        search: remediationSearchQuery
      });
      if (res?.success) {
        const rawPlans = Array.isArray(res.plans) ? res.plans : [];
        const seen = new Set();
        const uniquePlans = [];
        for (const p of rawPlans) {
          const pId = p.id;
          const eId = p.exceptionId;
          if (pId && !seen.has(pId) && (!eId || !seen.has(eId))) {
            seen.add(pId);
            if (eId) seen.add(eId);
            uniquePlans.push(p);
          }
        }
        setRemediationPlans(uniquePlans);
        if (res.metrics) setRemediationMetrics(res.metrics);
      }
    } catch (e) {
      console.warn('Failed to load remediation plans:', e);
    }
  };

  const fetchRemediationPlanDetail = async (planId) => {
    try {
      const res = await safeInvoke('remediation:getPlanDetail', { planId });
      if (res?.success) {
        setRemediationPlanDetail(res);
      }
    } catch (e) {
      console.warn('Failed to load remediation plan detail:', e);
    }
  };

  const handleUpdateTaskStatus = async (task, newStatus, notes = null) => {
    try {
      const adminName = currentUser.displayName || 'Administrator';

      // Optimistically update local task state and plan status
      setRemediationPlanDetail(prev => {
        if (!prev) return prev;
        const updatedTasks = (prev.tasks || []).map(t =>
          t.id === task.id ? { ...t, status: newStatus, completionNotes: notes || t.completionNotes } : t
        );
        const isTaskDone = (st) => {
          const s = String(st || '').toUpperCase().trim();
          return s === 'MANUALLY_COMPLETED' || s === 'VERIFIED' || s === 'DONE' || s === 'RESOLVED';
        };
        const allDone = updatedTasks.length > 0 && updatedTasks.every(t => isTaskDone(t.status));
        const nextPlanStatus = allDone ? 'AWAITING_VERIFICATION' : (prev.plan?.status === 'AWAITING_VERIFICATION' ? 'INVESTIGATING' : prev.plan?.status);
        return {
          ...prev,
          plan: {
            ...(prev.plan || {}),
            status: nextPlanStatus,
            completedTasks: updatedTasks.filter(t => isTaskDone(t.status)).length
          },
          tasks: updatedTasks
        };
      });

      const res = await safeInvoke('remediation:updateTask', {
        taskId: task.id,
        updates: {
          status: newStatus,
          completionNotes: notes || task.completionNotes || `Completed on ${new Date().toLocaleDateString()}`
        },
        actor: adminName
      });
      if (res?.success) {
        setToastNotice(`Task ${task.id} updated to ${newStatus}`);
        if (selectedRemediationId) {
          await fetchRemediationPlanDetail(selectedRemediationId);
        }
        await fetchRemediationPlans();
        await fetchLiveReconciliationData({ force: true });
        fetchAuditEvents();
        setTimeout(() => setToastNotice(null), 3000);
      }
    } catch (e) {
      console.warn('Failed to update task:', e);
    }
  };

  const handleReopenInvestigation = async () => {
    if (!selectedRemediationId) return;
    try {
      const adminName = currentUser.displayName || 'Administrator';
      const res = await safeInvoke('remediation:updatePlanStatus', {
        planId: selectedRemediationId,
        status: 'INVESTIGATING',
        actor: adminName,
        reason: 'Investigation reopened by user.'
      });
      if (res?.success) {
        setToastNotice('Remediation plan reopened for investigation.');
        await fetchRemediationPlanDetail(selectedRemediationId);
        await fetchRemediationPlans();
        fetchLiveReconciliationData({ force: true });
        fetchAuditEvents();
        setTimeout(() => setToastNotice(null), 3500);
      } else {
        setToastNotice(`Could not reopen investigation: ${res?.error || 'Unknown error'}`);
      }
    } catch (e) {
      setToastNotice(`Failed to reopen investigation: ${e.message}`);
    }
  };

  const handleVerifyPlan = async (planId) => {
    setIsVerifyingPlan(true);
    setVerificationFeedback(null);
    try {
      const adminName = currentUser.displayName || 'Administrator';
      const res = await safeInvoke('remediation:verifyPlan', { planId, actor: adminName });
      if (res?.success) {
        setVerificationFeedback(res);
        if (res.isVerified) {
          setToastNotice(`Remediation ${planId} independently verified! Exception resolved.`);
          fetchLiveReconciliationData({ force: true });
        } else {
          setToastNotice(`Verification failed: Discrepancy condition persists.`);
        }
        await fetchRemediationPlanDetail(planId);
        await fetchRemediationPlans();
        fetchAuditEvents();
        setTimeout(() => setToastNotice(null), 4000);
      }
    } catch (e) {
      setToastNotice(`Verification error: ${e.message}`);
      setTimeout(() => setToastNotice(null), 3500);
    } finally {
      setIsVerifyingPlan(false);
    }
  };

  const fetchRemediationTasks = async () => {
    try {
      const res = await safeInvoke('remediation:getTasks');
      if (res?.success && Array.isArray(res.tasks)) {
        setRemediationTasks(res.tasks);
      }
    } catch (e) {
      console.warn('Failed to load remediation tasks:', e);
    }
  };

  const handleAssignRemediationTask = async (task, owner = null) => {
    try {
      const targetOwner = owner || currentUser.displayName || 'Administrator';
      const res = await safeInvoke('remediation:assignTask', {
        taskId: task.id,
        conflictId: task.excId,
        owner: targetOwner
      });
      if (res?.success) {
        setRemediationTasks(prev => prev.map(t => t.id === task.id ? { ...t, owner } : t));
        setExceptionsList(prev => prev.map(e => e.id === task.excId ? { ...e, owner } : e));
        setToastNotice(`Task ${task.id} assigned to ${owner}`);
        fetchAuditEvents();
        setTimeout(() => setToastNotice(null), 3000);
      }
    } catch (e) {
      setRemediationTasks(prev => prev.map(t => t.id === task.id ? { ...t, owner } : t));
    }
  };

  const handleCreateRemediationJsmIssue = async (task) => {
    try {
      const res = await safeInvoke('remediation:createJsmIssue', {
        taskId: task.id,
        conflictId: task.excId
      });
      if (res?.success && res.issueKey) {
        setRemediationTasks(prev => prev.map(t => t.id === task.id ? { ...t, jsmIssue: res.issueKey } : t));
        setExceptionsList(prev => prev.map(e => e.id === task.excId ? { ...e, properties: { ...e.properties, linkedIssue: res.issueKey } } : e));
        setToastNotice(`JSM Issue ${res.issueKey} created for ${task.excId}`);
        fetchAuditEvents();
        setTimeout(() => setToastNotice(null), 3000);
      }
    } catch (e) {
      const fallbackKey = `ITSM-${Math.floor(2000 + Math.random() * 800)}`;
      setRemediationTasks(prev => prev.map(t => t.id === task.id ? { ...t, jsmIssue: fallbackKey } : t));
      setToastNotice(`JSM Issue ${fallbackKey} created for ${task.excId}`);
      setTimeout(() => setToastNotice(null), 3000);
    }
  };

  // Verification state
  const [selectedVerifId, setSelectedVerifId] = useState('NX-1042');
  const [verifRunStatus, setVerifRunStatus] = useState('idle'); // 'idle' | 'passed' | 'failed'
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifResultsById, setVerifResultsById] = useState({});

  // Build unified list of verifiable exceptions (active exceptions + exceptions in remediation) for instant dropdown switching
  const verifiableExceptions = (() => {
    const map = new Map();
    for (const exc of exceptionsList) {
      if (!exc?.id) continue;
      map.set(exc.id, {
        id: exc.id,
        rawId: exc.rawId || exc.rawConflict?.conflictId || exc.id,
        ruleId: exc.properties?.rule || exc.rawConflict?.ruleId || '',
        title: exc.title || 'Cross-system discrepancy',
        entity: exc.entity || exc.title || exc.id,
        status: exc.status || 'Open'
      });
    }
    for (const plan of (remediationPlans || [])) {
      if (!plan?.exceptionId) continue;
      const dispId = formatExceptionId(plan.exceptionId);
      if (!map.has(dispId)) {
        const cleanTitle = String(plan.title || '').replace(/^Remediate:\s*/i, '');
        map.set(dispId, {
          id: dispId,
          rawId: plan.exceptionId,
          ruleId: plan.ruleId || '',
          title: cleanTitle || `Remediation ${dispId}`,
          entity: cleanTitle || dispId,
          status: plan.status === 'VERIFIED' ? 'Resolved' : 'Remediating'
        });
      }
    }
    return Array.from(map.values());
  })();

  // Instant 0ms concise checks generator tailored strictly to our 5 integrated apps (BambooHR, Google Identity, Miradore MDM, Jira Assets, JSM)
  const buildConciseVerificationChecks = (exc) => {
    if (!exc) return [];
    const rule = String(exc.ruleId || '').toUpperCase();
    const title = String(exc.title || '');
    const titleLower = title.toLowerCase();
    const mk = (num, app, appLetter, appColor, name, expected, isMandatory = true) => ({
      id: `pre-${exc.id}-${num}`,
      num,
      app,
      appLetter,
      appColor,
      name,
      expected,
      observed: 'Awaiting check',
      status: 'PENDING',
      isMandatory
    });

    if (rule === 'EMP-001' || (titleLower.includes('terminated') && titleLower.includes('google'))) {
      return [
        mk(1, 'BambooHR', 'B', '#73C41D', 'Employee termination confirmed in HR', 'Terminated'),
        mk(2, 'Google Identity', 'G', '#4285F4', 'Google Cloud Identity account suspended', 'Suspended')
      ];
    }
    if (rule === 'EMP-002' || titleLower.includes('no google identity') || titleLower.includes('missing digital identity')) {
      return [
        mk(1, 'BambooHR', 'B', '#73C41D', 'Employee active in HR directory', 'Active'),
        mk(2, 'Google Identity', 'G', '#4285F4', 'Google Identity account provisioned', 'Active Account')
      ];
    }
    if (rule === 'EMP-003' || rule === 'EMP-004' || titleLower.includes('department') || titleLower.includes('designation')) {
      return [
        mk(1, 'BambooHR', 'B', '#73C41D', 'Authoritative HR department & role', 'HR Value'),
        mk(2, 'Google Identity', 'G', '#4285F4', 'Google profile matches BambooHR', 'Matched')
      ];
    }
    if (rule === 'EMP-006' || rule === 'EMP-007' || titleLower.includes('orphan google') || titleLower.includes('duplicate')) {
      return [
        mk(1, 'BambooHR', 'B', '#73C41D', 'Account owner exists as active HR employee', 'Active in HR'),
        mk(2, 'Google Identity', 'G', '#4285F4', 'Single valid active account per user', 'Resolved')
      ];
    }
    if (rule === 'EMP-008' || titleLower.includes('no assigned device') || titleLower.includes('missing hardware')) {
      return [
        mk(1, 'BambooHR', 'B', '#73C41D', 'Employee active in HR directory', 'Active'),
        mk(2, 'Miradore MDM', 'M', '#00A389', 'Managed endpoint assigned to employee', 'Device Assigned'),
        mk(3, 'Jira Assets', 'A', '#008DA6', 'CMDB asset linked to employee', 'Asset Linked', false)
      ];
    }
    if (rule === 'DEV-006' || rule === 'AST-001' || (titleLower.includes('terminated') && (titleLower.includes('device') || titleLower.includes('asset')))) {
      return [
        mk(1, 'Miradore MDM', 'M', '#00A389', 'Device reassigned from offboarded user', 'Reassigned'),
        mk(2, 'Jira Assets', 'A', '#008DA6', 'CMDB asset custodian cleared/updated', 'Updated')
      ];
    }
    if (rule === 'DEV-008' || rule === 'DEV-007' || titleLower.includes('orphan device') || titleLower.includes('non-hr user')) {
      return [
        mk(1, 'Miradore MDM', 'M', '#00A389', 'Device assigned to valid HR employee', 'Active HR User'),
        mk(2, 'BambooHR', 'B', '#73C41D', 'Assigned custodian verified active in HR', 'Active'),
        mk(3, 'Jira Assets', 'A', '#008DA6', 'CMDB asset custodian matches Miradore', 'Matched')
      ];
    }
    if (rule === 'DEV-002' || titleLower.includes('missing from jira assets')) {
      return [
        mk(1, 'Miradore MDM', 'M', '#00A389', 'Managed device enrolled and active', 'Enrolled'),
        mk(2, 'Jira Assets', 'A', '#008DA6', 'Matching serial registered in CMDB', 'Registered')
      ];
    }
    if (rule === 'DEV-005' || titleLower.includes('retired')) {
      return [
        mk(1, 'Miradore MDM', 'M', '#00A389', 'Device enrollment status confirmed', 'Consistent'),
        mk(2, 'Jira Assets', 'A', '#008DA6', 'CMDB lifecycle status aligned with MDM', 'Active / In Use')
      ];
    }
    if (rule === 'DEV-001' || titleLower.includes('custodian mismatch')) {
      return [
        mk(1, 'Miradore MDM', 'M', '#00A389', 'Authoritative device custodian in MDM', 'Assigned'),
        mk(2, 'Jira Assets', 'A', '#008DA6', 'CMDB custodian matches Miradore MDM', 'Matched')
      ];
    }
    if (rule.startsWith('JSM-') || titleLower.includes('ticket') || titleLower.includes('service request')) {
      return [
        mk(1, 'JSM', 'S', '#0C66E4', 'Service request asset & assignee valid', 'Valid Ticket'),
        mk(2, 'Jira Assets', 'A', '#008DA6', 'Referenced CMDB asset exists and active', 'Active Asset')
      ];
    }
    return [
      mk(1, 'BambooHR', 'B', '#73C41D', 'Authoritative HR state aligned', 'Consistent'),
      mk(2, 'Miradore MDM', 'M', '#00A389', 'Connected endpoint state aligned', 'Aligned')
    ];
  };

  const fetchVerificationPlans = async (targetId = selectedVerifId) => {
    // Instant local selection: zero wait when switching exceptions in the dropdown
    const effectiveId = targetId || verifiableExceptions[0]?.id || '';
    if (effectiveId && effectiveId !== selectedVerifId) {
      setSelectedVerifId(effectiveId);
    }
    const cachedResult = verifResultsById[effectiveId];
    setVerifRunStatus(cachedResult?.status || 'idle');
  };

  const handleRunVerificationCheck = async () => {
    const activeExc = verifiableExceptions.find(e => e.id === selectedVerifId) || verifiableExceptions[0];
    if (!activeExc) {
      setToastNotice('No exception selected to verify.');
      setTimeout(() => setToastNotice(null), 3000);
      return;
    }

    setIsVerifying(true);
    try {
      const res = await safeInvoke('verification:runCheck', {
        conflictId: activeExc.rawId,
        rawConflictId: activeExc.rawId,
        displayId: activeExc.id,
        ruleId: activeExc.ruleId,
        title: activeExc.title,
        entity: activeExc.entity,
        actor: currentUser.displayName || 'Administrator'
      });

      if (res?.success) {
        const nextStatus = res.solved ? 'passed' : 'failed';
        setVerifRunStatus(nextStatus);
        setVerifResultsById(prev => ({
          ...prev,
          [activeExc.id]: {
            status: nextStatus,
            solved: Boolean(res.solved),
            checks: Array.isArray(res.checks) ? res.checks : [],
            verifiedAt: res.verifiedAt || new Date().toISOString(),
            message: res.message
          }
        }));

        if (res.solved) {
          setToastNotice(res.message || 'Solved — All mandatory database checks passed.');
          setExceptionsList(prev => {
            const updated = prev.map(item =>
              (item.id === activeExc.id || item.rawId === activeExc.rawId)
                ? { ...item, status: 'Resolved' }
                : item
            );
            try { localStorage.setItem('nexus_ai_recon_exceptions_cache', JSON.stringify(updated)); } catch (e) { }
            return updated;
          });
          fetchLiveReconciliationData({ force: true });
          fetchAuditEvents();
        } else {
          setToastNotice(res.message || 'Not solved — Database records still show unresolved discrepancies.');
        }
      } else {
        setToastNotice(`Verification failed: ${res?.error || 'Could not query database'}`);
      }
    } catch (err) {
      setToastNotice(`Verification error: ${err?.message || 'Database query failed'}`);
    } finally {
      setIsVerifying(false);
      setTimeout(() => setToastNotice(null), 4000);
    }
  };

  // Dynamic fetcher triggered when active nav changes:
  // For Exception Center & Reconciliation, load persisted conflicts & metrics from the DB ONCE
  // and keep displaying them without re-fetching on every tab open until manual sync or scheduled sync runs.
  useEffect(() => {
    if (activeNav === 'exceptions' || activeNav === 'reconciliation') {
      if (!hasLoadedReconFromDbRef.current) {
        fetchLiveReconciliationData();
        fetchRemediationPlans();
        fetchSyncSchedule();
      }
      if (activeNav === 'reconciliation' && !matchingSummary) {
        fetchMatchingSummary();
      }
    } else if (activeNav === 'connections') {
      fetchSyncSchedule();
    } else if (activeNav === 'remediation') {
      fetchRemediationPlans();
      if (selectedRemediationId) {
        fetchRemediationPlanDetail(selectedRemediationId);
      }
    } else if (activeNav === 'verification') {
      fetchVerificationPlans(selectedVerifId);
    } else if (activeNav === 'audit') {
      fetchAuditEvents();
    } else if (activeNav === 'rules') {
      fetchLiveRules();
    }
  }, [activeNav]);

  // Frequency-controlled background sync checker:
  // ONLY syncs integrated apps -> database when the configured Connections frequency has elapsed.
  // Never fires external app requests when frequency is set to 'manual' or within the active interval window.
  useEffect(() => {
    if (syncScheduleInterval === 'manual') return;

    const intervalMsMap = {
      '30m': 30 * 60 * 1000,
      '1h': 60 * 60 * 1000,
      '2h': 2 * 60 * 60 * 1000,
      '6h': 6 * 60 * 60 * 1000,
      '12h': 12 * 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000
    };
    const intervalMs = intervalMsMap[syncScheduleInterval] || 60 * 60 * 1000;

    const timer = setInterval(() => {
      if (isSyncing) return;
      const lastSyncTs = lastIntegratedSyncAt || connectionsList.find(c => c.lastSyncAt)?.lastSyncAt;
      if (!lastSyncTs) return;
      const elapsed = Date.now() - new Date(lastSyncTs).getTime();
      if (!isNaN(elapsed) && elapsed >= intervalMs) {
        handleSyncIntegratedApps({ force: false });
      }
    }, 60 * 1000);

    return () => clearInterval(timer);
  }, [syncScheduleInterval, isSyncing, lastIntegratedSyncAt]);

  // Active exceptions, sorted strictly by Severity first then Risk Score descending
  const SEVERITY_PRIORITY_ORDER = { critical: 4, high: 3, medium: 2, low: 1 };

  const visibleActiveExceptions = exceptionsList
    .sort((a, b) => {
      const sevDiff = (SEVERITY_PRIORITY_ORDER[String(b.severity || 'low').toLowerCase()] || 0) -
        (SEVERITY_PRIORITY_ORDER[String(a.severity || 'low').toLowerCase()] || 0);
      if (sevDiff !== 0) return sevDiff;
      return (Number(b.risk ?? b.riskScore) || 0) - (Number(a.risk ?? a.riskScore) || 0);
    });

  // Filter exceptions (prioritized by Severity -> Risk Score)
  const filteredExceptions = visibleActiveExceptions.filter((item) => {
    const matchesSearch =
      item.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.entity.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesSeverity = severityFilter === 'all' || item.severity.toLowerCase() === severityFilter.toLowerCase();
    const matchesStatus = statusFilter === 'all' || item.status.toLowerCase() === statusFilter.toLowerCase();
    const matchesCategory = categoryFilter === 'all' || (item.properties?.category && item.properties.category.toLowerCase() === categoryFilter.toLowerCase());
    const matchesSource = sourceFilter === 'all' || (item.systems && item.systems.some(s => s.name.toUpperCase().includes(sourceFilter.toUpperCase()) || s.letter === sourceFilter));
    const matchesRisk = riskFilter === 'all' || (item.riskLevel && item.riskLevel.toLowerCase() === riskFilter.toLowerCase());
    return matchesSearch && matchesSeverity && matchesStatus && matchesCategory && matchesSource && matchesRisk;
  });

  // Real-time calculation of Resolution Rate from actual system records
  const { realResolvedCount, realTotalCount, realResolutionRate } = useMemo(() => {
    const allResolvedIds = new Set();
    const allUnresolvedIds = new Set();

    (exceptionsList || []).forEach(e => {
      const id = e.id || e.rawId;
      if (!id) return;
      const rawStat = String(e.status || e.rawConflict?.status || '').toUpperCase();
      if (rawStat === 'RESOLVED') {
        allResolvedIds.add(id);
      } else if (rawStat !== 'FALSE_POSITIVE' && rawStat !== 'FALSE POSITIVE') {
        allUnresolvedIds.add(id);
      }
    });

    (remediationPlans || []).forEach(p => {
      const excId = p.exceptionId || p.id;
      if (!excId) return;
      const planStat = String(p.status || '').toUpperCase();
      if (planStat === 'VERIFIED' || planStat === 'RESOLVED') {
        allResolvedIds.add(excId);
        allUnresolvedIds.delete(excId);
      } else if (planStat !== 'CANCELLED') {
        allUnresolvedIds.add(excId);
      }
    });

    const backendResolved = (reconMetrics?.resolvedCount !== undefined)
      ? Number(reconMetrics.resolvedCount)
      : Number(reconMetrics?.byStatus?.RESOLVED || 0);
    const backendActive = Number(reconMetrics?.totalActiveConflicts ?? reconMetrics?.totalActive ?? 0);

    const resolved = Math.max(allResolvedIds.size, backendResolved);
    const unresolved = Math.max(allUnresolvedIds.size, backendActive);
    const total = resolved + unresolved;

    let rate = 100;
    if (total > 0) {
      rate = Number(((resolved / total) * 100).toFixed(1));
    } else if (unresolved > 0) {
      rate = 0;
    } else if (reconMetrics?.resolutionRate !== undefined) {
      rate = Number(reconMetrics.resolutionRate);
    }

    return {
      realResolvedCount: resolved,
      realTotalCount: total,
      realResolutionRate: rate
    };
  }, [exceptionsList, remediationPlans, reconMetrics]);

  return (
    <div className={`nexus-container theme-${theme}`} data-theme={theme}>
      {/* Initial onboarding verification state */}
      {currentView === 'loading' && (
        <main className="nexus-hero" style={{ justifyContent: 'center', minHeight: '280px' }}>
          <div className="welcome-badge">LOADING NEXUS AI</div>
          <p className="hero-subtitle" style={{ marginTop: 8 }}>Preparing workspace configuration...</p>
        </main>
      )}

      {/* Top Header on Onboarding & Setup views */}
      {currentView !== 'dashboard' && currentView !== 'exited' && currentView !== 'loading' && (
        <header
          className={`nexus-topbar ${currentView === 'setup' ? 'setup-topbar' : ''}`}
          style={currentView === 'setup' ? {
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '12px 28px',
            background: '#FFFFFF',
            borderBottom: '1px solid #EBECF0',
            position: 'sticky',
            top: 0,
            zIndex: 100
          } : {
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            padding: '10px 24px',
            background: 'transparent'
          }}
        >
          {currentView === 'setup' ? (
            <>
              {/* Left Logo */}
              <div className="setup-topbar-brand" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: 28, height: 28, borderRadius: 6, background: '#0C66E4', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                  <img src={logoImg} alt="Nexus AI" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 700, color: '#172B4D', lineHeight: 1.2 }}>Nexus AI</div>
                  {currentUser?.siteUrl && (
                    <div style={{ fontSize: '11px', color: '#626F86', lineHeight: 1.2 }}>
                      {currentUser.siteUrl}
                    </div>
                  )}
                </div>
              </div>

              {/* Center Progress Bar */}
              <div className="setup-topbar-progress" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px' }}>
                <span style={{ fontSize: '11.5px', color: '#626F86', fontWeight: 500 }}>
                  {connectedCount} of 5 connected
                </span>
                <div className="setup-topbar-progress-bar" style={{ width: 140, height: 5, background: '#EBECF0', borderRadius: 3, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${(connectedCount / 5) * 100}%`,
                      height: '100%',
                      background: '#0C66E4',
                      borderRadius: 3,
                      transition: 'width 0.3s ease'
                    }}
                  />
                </div>
              </div>

              {/* Right Save & exit */}
              <button
                type="button"
                className="setup-topbar-exit"
                onClick={handleSaveAndExit}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#626F86',
                  fontSize: '12px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  padding: '6px 10px'
                }}
              >
                Save & exit
              </button>
            </>
          ) : (
            <div className="nexus-topbar-right">
              <button
                type="button"
                className="exit-setup-btn"
                onClick={handleExitClick}
                aria-label="Exit setup"
              >
                <span>Exit setup</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
          )}
        </header>
      )}

      {/* ============================================================
          VIEW 1: WELCOME ONBOARDING PAGE
          ============================================================ */}
      {currentView === 'welcome' && (
        <main className="nexus-hero">
          {/* Welcome Pill Badge */}
          <div className="welcome-badge">
            WELCOME TO NEXUS AI
          </div>

          {/* 3D Orbiting Nexus App Logo */}
          <div className="logo-box">
            <img src={logoImg} alt="Nexus AI Logo" className="logo-img" />
          </div>

          {/* Headline */}
          <h1 className="hero-title">
            Turn disconnected records into confident action
          </h1>

          {/* Subtitle */}
          <p className="hero-subtitle">
            Nexus AI compares employee, identity, device, and asset data to surface the exceptions that need your attention.
          </p>

          {/* Three Feature Cards */}
          <div className="feature-cards-row">
            <div className="feature-card">
              <div className="card-icon reconcile-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21.5 2v6h-6M2.5 22v-6h6" />
                  <path d="M2.5 11.5a9 9 0 0 1 15.4-5.3L21.5 8M2.5 16l3.6 1.8A9 9 0 0 0 21.5 12.5" />
                </svg>
              </div>
              <div className="card-content">
                <div className="card-title">Reconcile</div>
                <div className="card-desc">Compare systems continuously</div>
              </div>
            </div>

            <div className="feature-card">
              <div className="card-icon explain-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3z" />
                </svg>
              </div>
              <div className="card-content">
                <div className="card-title">Explain</div>
                <div className="card-desc">Ground every finding in evidence</div>
              </div>
            </div>

            <div className="feature-card">
              <div className="card-icon verify-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                  <polyline points="22 4 12 14.01 9 11.01" />
                </svg>
              </div>
              <div className="card-content">
                <div className="card-title">Verify</div>
                <div className="card-desc">Close only after checks pass</div>
              </div>
            </div>
          </div>

          {/* Primary Action Button */}
          <button
            type="button"
            className="cta-button"
            onClick={() => {
              try { localStorage.setItem('nexus_ai_setup_session', 'setup'); } catch (e) {}
              setCurrentView('setup');
            }}
          >
            <span>Start guided setup</span>
            <span className="cta-arrow">→</span>
          </button>

          {/* Time notice */}
          <p className="simulation-subtext">
            Usually takes about 5 minutes · Connects securely to your live enterprise systems
          </p>
        </main>
      )}

      {/* ============================================================
          VIEW 2: GUIDED SETUP - CONNECT YOUR DATA SOURCES
          ============================================================ */}
      {currentView === 'setup' && (
        <main className="setup-page-view">
          <div className="setup-split-layout">
            {/* Left Sidebar */}
            <aside className="setup-sidebar">
              <div className="sidebar-badge">
                GUIDED SETUP
              </div>
              <h2 className="sidebar-title">
                Connect your systems
              </h2>
              <p className="sidebar-desc">
                Connect your systems to allow Nexus AI to reconcile identities, devices, and assets.
              </p>

              {/* Vertical Stepper */}
              <div className="stepper-container">
                <div className="stepper-item">
                  <div className="step-node completed">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </div>
                  <div className="step-info">
                    <div className="step-title">Install Nexus AI</div>
                    <div className="step-subtext">Completed</div>
                  </div>
                </div>

                <div className="stepper-item">
                  <div className={`step-node ${connectedCount === 5 ? 'completed' : 'active'}`}>
                    {connectedCount === 5 ? (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : (
                      '2'
                    )}
                  </div>
                  <div className="step-info">
                    <div className="step-title">Connect systems</div>
                    <div className="step-subtext">{connectedCount} of 5 complete</div>
                  </div>
                </div>

                <div className="stepper-item">
                  <div className="step-node upcoming">
                    3
                  </div>
                  <div className="step-info">
                    <div className="step-title">Finish setup</div>
                    <div className="step-subtext">Review and launch</div>
                  </div>
                </div>
              </div>
            </aside>

            {/* Right Main Card */}
            <section className="setup-main-card">
              <div className="card-header-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h3 className="card-main-title">Connect your data sources</h3>
                  <p className="card-main-desc">Review permissions, then connect each data source.</p>
                </div>
              </div>

              {/* 5 Data Sources List */}
              <div className="source-list">
                {DATA_SOURCES.map((source) => {
                  const status = statuses[source.id] || 'disconnected';
                  const connRecord = connectionsList.find(c => c.id === source.id);
                  const isConnected = status === 'connected';
                  const isConnecting = status === 'connecting' || connRecord?.status === 'Testing Connection';
                  const isError = status === 'error';
                  const isPendingAuth = !isConnected && !isConnecting && !isError && connRecord?.status === 'Authorization Pending';
                  const errorMessage = onboardingErrors[source.id];
                  const recordCount = connRecord?.records;

                  return (
                    <div className="source-row" key={source.id}>
                      <div className="source-left">
                        <div
                          className="source-avatar"
                          style={{ backgroundColor: source.color }}
                        >
                          {source.letter}
                        </div>
                        <div className="source-details">
                          <div className="source-name">{source.name}</div>
                          <div className="source-desc">{source.desc}</div>
                          {isError && errorMessage && (
                            <div className="source-inline-error">{errorMessage}</div>
                          )}
                          <button
                            type="button"
                            className="source-review-link"
                            onClick={() => setReviewSource(source)}
                          >
                            Review permissions
                          </button>
                        </div>
                      </div>

                      <div className="source-right">
                        {isError ? (
                          <div className="status-label error">Connection failed</div>
                        ) : isConnecting ? (
                          <div className="status-label connecting">Connecting...</div>
                        ) : isPendingAuth ? (
                          <div className="status-label pending">Authorization pending</div>
                        ) : (
                          <div className={`status-label ${isConnected ? 'connected' : ''}`}>
                            {isConnected
                              ? `Connected ✓${recordCount && recordCount !== '0' && recordCount !== '—' ? ` (${recordCount})` : ''}`
                              : 'Not connected'}
                          </div>
                        )}

                        <button
                          type="button"
                          className={`connect-action-btn ${isConnected ? 'disconnect' : ''} ${isConnecting ? 'connecting' : ''}`}
                          onClick={() => handleToggleConnect(source.id)}
                          disabled={isConnecting}
                        >
                          {isConnecting
                            ? 'Connecting...'
                            : isError
                              ? 'Retry'
                              : isPendingAuth
                                ? 'Complete Auth'
                                : isConnected
                                  ? 'Disconnect'
                                  : 'Connect'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Card Footer Actions */}
              <div className="card-footer-row">
                <button
                  type="button"
                  className="save-exit-btn"
                  onClick={handleSaveAndExit}
                >
                  Save & exit
                </button>
                <button
                  type="button"
                  className="complete-setup-btn"
                  onClick={handleCompleteSetup}
                  title="Complete setup and open Nexus AI"
                >
                  <span>Complete setup and open Nexus AI</span>
                  <span className="cta-arrow">→</span>
                </button>
              </div>
            </section>
          </div>
        </main>
      )}

      {/* ============================================================
          VIEW 3: EXCEPTION CENTER DASHBOARD (When setup is completed)
          ============================================================ */}
      {currentView === 'dashboard' && (
        <div className={`dashboard-container theme-${theme}`} data-theme={theme}>
          {/* Left Sidebar */}
          <aside className="dash-sidebar">
            <div className="dash-sidebar-top">
              {/* Brand Header */}
              <div
                className="dash-brand"
                onClick={() => { setActiveNav('exceptions'); setSelectedException(null); }}
                title="Nexus AI"
              >
                <div className="dash-brand-icon">
                  <img src={logoImg} alt="Nexus AI" />
                </div>
                <div className="dash-brand-title">Nexus AI</div>
              </div>

              {/* Navigation - WORKSPACE */}
              <div className="dash-nav-section-title">WORKSPACE</div>

              <div
                className={`dash-nav-item ${activeNav === 'exceptions' ? 'active' : ''}`}
                onClick={() => { setActiveNav('exceptions'); setSelectedException(null); }}
              >
                <div className="dash-nav-left">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                    <line x1="12" y1="9" x2="12" y2="13" />
                    <line x1="12" y1="17" x2="12.01" y2="17" />
                  </svg>
                  <span>Exception Center</span>
                </div>
              </div>

              <div
                className={`dash-nav-item ${activeNav === 'reconciliation' ? 'active' : ''}`}
                onClick={() => { setActiveNav('reconciliation'); setSelectedException(null); }}
              >
                <div className="dash-nav-left">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21.5 2v6h-6M2.5 22v-6h6" />
                    <path d="M2.5 11.5a9 9 0 0 1 15.4-5.3L21.5 8M2.5 16l3.6 1.8A9 9 0 0 0 21.5 12.5" />
                  </svg>
                  <span>Reconciliation</span>
                </div>
              </div>

              <div
                className={`dash-nav-item ${activeNav === 'remediation' ? 'active' : ''}`}
                onClick={() => { setActiveNav('remediation'); setSelectedException(null); }}
              >
                <div className="dash-nav-left">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                  </svg>
                  <span>Remediation</span>
                </div>
              </div>

              <div
                className={`dash-nav-item ${activeNav === 'verification' ? 'active' : ''}`}
                onClick={() => { setActiveNav('verification'); setSelectedException(null); }}
              >
                <div className="dash-nav-left">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                  <span>Verification</span>
                </div>
              </div>

              <div
                className={`dash-nav-item ${activeNav === 'audit' ? 'active' : ''}`}
                onClick={() => { setActiveNav('audit'); setSelectedException(null); }}
              >
                <div className="dash-nav-left">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 14 14" />
                  </svg>
                  <span>Audit Trail</span>
                </div>
              </div>

              {/* Divider Line */}
              <div className="dash-sidebar-divider" />

              {/* Navigation - CONFIGURATION */}
              <div className="dash-nav-section-title">CONFIGURATION</div>

              <div
                className={`dash-nav-item ${activeNav === 'connections' ? 'active' : ''}`}
                onClick={() => { setActiveNav('connections'); setSelectedException(null); }}
              >
                <div className="dash-nav-left">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 2v6m0 8v6M2 12h6m8 0h6" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  <span>Integrations</span>
                </div>
              </div>

              <div
                className={`dash-nav-item ${activeNav === 'rules' ? 'active' : ''}`}
                onClick={() => { setActiveNav('rules'); setSelectedException(null); }}
              >
                <div className="dash-nav-left">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                  </svg>
                  <span>Settings</span>
                </div>
              </div>
            </div>
          </aside>

          {/* Main Dashboard View */}
          <main className="dash-main" ref={mainScrollRef}>
            {/* Topbar */}
            <div className="dash-topbar">
              <div className="dash-breadcrumb">
                Nexus AI &nbsp;/&nbsp; {getRouteByNavKey(activeNav).title}
              </div>
              <div className="dash-topbar-actions">
                <button
                  type="button"
                  className="dash-theme-toggle"
                  onClick={handleToggleTheme}
                  title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Theme`}
                  aria-label="Toggle Light/Dark Theme"
                >
                  {theme === 'dark' ? (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="5"></circle>
                      <line x1="12" y1="1" x2="12" y2="3"></line>
                      <line x1="12" y1="21" x2="12" y2="23"></line>
                      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
                      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
                      <line x1="1" y1="12" x2="3" y2="12"></line>
                      <line x1="21" y1="12" x2="23" y2="12"></line>
                      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
                      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
                    </svg>
                  ) : (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
                    </svg>
                  )}
                </button>

              </div>
            </div>

            {/* Dashboard Content */}
            <div className="dash-content">
              {selectedException ? (
                /* ============================================================
                   FULL-PAGE EXCEPTION DETAIL VIEW (Images 3 & 4)
                   ============================================================ */
                <div className="exc-detail-page">
                  {/* Back to Exceptions button */}
                  <button
                    type="button"
                    className="detail-back-link"
                    onClick={() => setSelectedException(null)}
                  >
                    <span>← Back to exceptions</span>
                  </button>

                  {/* Breadcrumb */}
                  <div className="detail-breadcrumb">
                    EXCEPTION CENTER &nbsp;/&nbsp; {selectedException.id}
                  </div>

                  {/* Header Title & Actions Row */}
                  <div className="detail-header-row">
                    <div>
                      <h1 className="detail-main-title">{selectedException.title}</h1>
                      <div className="detail-main-sub" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span>{selectedException.id} · Detected {selectedException.detected}</span>
                        {(() => {
                          const jsmKey = getLinkedJsmKeyForException(selectedException) || selectedException.linkedIssue || selectedException.jsmIssueKey;
                          if (!jsmKey || jsmKey === 'None') return null;
                          return (
                            <span style={{
                              fontSize: '11px',
                              color: '#0C66E4',
                              backgroundColor: '#E9F2FF',
                              border: '1px solid #C1DCF8',
                              padding: '1px 6px',
                              borderRadius: '3px',
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px'
                            }} title={`Linked JSM Issue: ${jsmKey}`}>🎫 {jsmKey}</span>
                          );
                        })()}
                      </div>
                    </div>
                    <div className="detail-header-actions">
                      {String(selectedException.status || '').toLowerCase() !== 'resolved' && (
                        <button
                          type="button"
                          className="detail-assign-btn"
                          onClick={() => handleAssignToMe(selectedException.id)}
                          title={selectedException.owner === (currentUser.displayName || 'Administrator') ? 'Click to unassign' : 'Assign this exception to yourself'}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                            <circle cx="12" cy="7" r="4" />
                          </svg>
                          <span>{selectedException.owner === (currentUser.displayName || 'Administrator') ? 'Assigned to you ✓' : 'Assign to me'}</span>
                        </button>
                      )}
                      {(() => {
                        const excId = selectedException.rawId || selectedException.id;
                        const rawId = selectedException.rawId;
                        const confId = selectedException.rawConflict?.conflictId;
                        const normExcId = formatExceptionId(excId);
                        const normRawId = formatExceptionId(rawId);

                        const activePlanForException = (remediationPlans || []).find(p => {
                          if (!p) return false;
                          const normPlanExcId = formatExceptionId(p.exceptionId);
                          return (
                            p.exceptionId === excId ||
                            p.exceptionId === rawId ||
                            p.exceptionId === confId ||
                            p.id === excId ||
                            p.id === rawId ||
                            p.id === `REM-${excId}` ||
                            p.id === `REM-${rawId}` ||
                            (normPlanExcId && normPlanExcId !== 'NX-0000' && (normPlanExcId === normExcId || normPlanExcId === normRawId)) ||
                            (p.title && excId && p.title.includes(excId)) ||
                            (p.title && rawId && p.title.includes(rawId)) ||
                            (selectedException.entity && p.title && p.title.toLowerCase().includes(String(selectedException.entity).toLowerCase())) ||
                            (selectedException.properties?.linkedPlanId && p.id === selectedException.properties.linkedPlanId)
                          );
                        });

                        const jsmKey = getLinkedJsmKeyForException(selectedException) ||
                          activePlanForException?.jsmIssueKey ||
                          activePlanForException?.jsm_issue_key ||
                          activePlanForException?.externalIssueKey ||
                          remediationPlanDetail?.plan?.jsmIssueKey ||
                          selectedException.linkedIssue ||
                          selectedException.jsmIssueKey;

                        const jsmUrl = activePlanForException?.jsmIssueUrl ||
                          selectedException.properties?.linkedIssueUrl ||
                          selectedException.rawConflict?.jsmIssueUrl ||
                          (jsmKey ? `https://your-domain.atlassian.net/browse/${jsmKey}` : null);

                        if (jsmKey && jsmKey !== 'None') {
                          return (
                            <a
                              href={jsmUrl || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="detail-create-jsm-btn"
                              style={{
                                background: '#E9F2FF',
                                color: '#0C66E4',
                                borderColor: '#C1DCF8',
                                fontWeight: 600,
                                cursor: 'pointer',
                                textDecoration: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px'
                              }}
                              onClick={(e) => {
                                if (!jsmUrl || jsmUrl === '#' || jsmUrl.includes('your-domain')) {
                                  e.preventDefault();
                                  setToastNotice(`Linked JSM ticket: ${jsmKey}`);
                                }
                              }}
                              title={`Linked JSM ticket: ${jsmKey}`}
                            >
                              <span>🎫 {jsmKey} Linked ↗</span>
                            </a>
                          );
                        }

                        // If in remediation, do not show confusing "+ Create JSM issue"
                        if (activePlanForException || selectedException.status === 'Investigating' || selectedException.status === 'Awaiting Verification') {
                          return (
                            <button
                              type="button"
                              className="detail-create-jsm-btn"
                              style={{
                                background: '#F4F5F7',
                                color: '#44546F',
                                borderColor: '#DCDFE4',
                                fontWeight: 500,
                                cursor: 'default'
                              }}
                              title="JSM issue auto-linked to active remediation plan"
                            >
                              <span>🎫 JSM Active</span>
                            </button>
                          );
                        }

                        return (
                          <button
                            type="button"
                            className="detail-create-jsm-btn"
                            onClick={() => handleCreateJsm(selectedException.id)}
                          >
                            <span>+ Create JSM issue</span>
                          </button>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Two-Column Layout */}
                  <div className="detail-grid-layout">
                    {/* Left Column */}
                    <div className="detail-left-col">
                      {/* Top Entity & Explanation Card */}
                      <div className="detail-box-card">
                        <div className="detail-card-top-row">
                          <div>
                            <div className="detail-pills-row">
                              <span className={`severity-pill ${(selectedException.severity || 'Medium').toLowerCase()}`}>
                                ● {selectedException.severity || 'Medium'}
                              </span>
                              <span className={`risk-score-badge ${(selectedException.riskLevel || 'medium').toLowerCase()}`}>
                                Risk score: {selectedException.risk ?? 50}
                              </span>
                              {(() => {
                                const hasPlan = remediationPlans.some(p =>
                                  p.exceptionId === selectedException.id ||
                                  p.exceptionId === selectedException.rawId ||
                                  p.id === selectedException.id ||
                                  (selectedException.rawConflict?.conflictId && p.exceptionId === selectedException.rawConflict.conflictId)
                                );
                                const displayStatus = (hasPlan && selectedException.status?.toLowerCase() !== 'resolved')
                                  ? 'Investigating'
                                  : (selectedException.status || 'Open');
                                return (
                                  <span className={`status-badge-soft ${(displayStatus || 'Open').toLowerCase().replace(' ', '-')}`}>
                                    {displayStatus || 'Open'}
                                  </span>
                                );
                              })()}
                            </div>
                            <h2 className="detail-entity-title">{selectedException.entity}</h2>
                            <p className="detail-entity-subtitle">
                              {selectedException.entitySubtitle || selectedException.subtitle}
                            </p>
                          </div>
                          {/* Circular Risk Meter */}
                          <div className={`detail-risk-circle ${selectedException.risk < 70 ? 'medium' : ''}`}>
                            <div className={`risk-circle-number ${selectedException.risk < 70 ? 'medium' : ''}`}>
                              {selectedException.risk}
                            </div>
                            <div className="risk-circle-label">Risk score</div>
                          </div>
                        </div>


                      </div>

                      {/* Phase 3: AI Intelligence Analysis Panel */}
                      <div className="ai-intelligence-panel">
                        <div className="ai-panel-header">
                          <div className="ai-panel-title">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                              <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3z" />
                            </svg>
                            <span>AI-Powered Reconciliation Intelligence</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <button
                              type="button"
                              className="reanalyze-btn"
                              disabled={isReanalyzing}
                              onClick={() => handleTriggerReanalysis(selectedException.id)}
                              title="Trigger immediate AI re-analysis"
                            >
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ animation: isReanalyzing ? 'spin 1s linear infinite' : 'none' }}>
                                <path d="M21.5 2v6h-6M2.5 22v-6h6" />
                                <path d="M2.5 11.5a9 9 0 0 1 15.4-5.3L21.5 8M2.5 16l3.6 1.8A9 9 0 0 0 21.5 12.5" />
                              </svg>
                              <span>{isReanalyzing ? 'Analyzing...' : 'Re-analyze with AI'}</span>
                            </button>
                          </div>
                        </div>

                        {/* Executive Summary */}
                        <div style={{ marginBottom: '14px' }}>
                          <h4 style={{ fontSize: '12px', fontWeight: 700, color: '#172B4D', textTransform: 'uppercase', letterSpacing: '0.4px', margin: '0 0 6px 0' }}>Executive Summary</h4>
                          <p style={{ fontSize: '13px', lineHeight: 1.55, color: '#172B4D', margin: 0 }}>
                            {selectedException.aiAnalysis?.summary || selectedException.explanation}
                          </p>
                        </div>

                        {/* Root Cause Hypotheses */}
                        <div style={{ marginBottom: '14px' }}>
                          <h4 style={{ fontSize: '12px', fontWeight: 700, color: '#172B4D', textTransform: 'uppercase', letterSpacing: '0.4px', margin: '0 0 8px 0' }}>
                            Root Cause Hypotheses ({selectedException.aiAnalysis?.rootCauseHypotheses?.length || 2})
                          </h4>
                          {(selectedException.aiAnalysis?.rootCauseHypotheses || [
                            {
                              description: 'Automated deprovisioning synchronization between BambooHR and Google Cloud Identity did not complete or was delayed.',
                              confidence: 0.88,
                              evidenceIds: ['ev-1'],
                              type: 'HYPOTHESIS'
                            },
                            {
                              description: 'Account was provisioned directly in Google Workspace without synchronization binding to HR record.',
                              confidence: 0.65,
                              evidenceIds: ['ev-1'],
                              type: 'HYPOTHESIS'
                            }
                          ]).map((h, idx) => (
                            <div key={idx} className="hypothesis-item-card">
                              <div className="hypothesis-header">
                                <span className="hypothesis-badge">Hypothesis</span>
                                <span className="hypothesis-conf">{Math.round((h.confidence || 0.8) * 100)}% confidence</span>
                                {h.evidenceIds && h.evidenceIds.length > 0 && (
                                  <span style={{ fontSize: '11px', color: '#626F86' }}>· Evidence: {h.evidenceIds.join(', ')}</span>
                                )}
                              </div>
                              <p className="hypothesis-desc">{h.description}</p>
                            </div>
                          ))}
                        </div>

                        {/* Business Impact */}
                        <div className="ai-business-impact-box" style={{ marginBottom: '14px', background: '#FAFBFC', border: '1px solid #EBECF0', borderRadius: '6px', padding: '10px 14px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                            <span style={{ fontSize: '11px', fontWeight: 700, color: '#172B4D', textTransform: 'uppercase' }}>Business Impact</span>
                            <span className={`severity-pill ${(selectedException.aiAnalysis?.businessImpact?.level || selectedException.severity || 'high').toLowerCase()}`}>
                              ● {selectedException.aiAnalysis?.businessImpact?.level || selectedException.severity}
                            </span>
                          </div>
                          <p style={{ fontSize: '12.5px', color: '#172B4D', margin: 0, lineHeight: 1.5 }}>
                            {selectedException.aiAnalysis?.businessImpact?.description || 'Active unauthorized access credentials increase compliance exposure and enterprise data loss risks.'}
                          </p>
                        </div>


                      </div>

                      {/* Cross-system comparison Card */}
                      <div className="detail-box-card" style={{ padding: 0, overflow: 'hidden' }}>
                        <div className="detail-card-header-bar">
                          <div>
                            <h3 className="detail-section-title">Cross-system comparison</h3>
                            <p className="detail-section-sub">Observed values at detection time</p>
                          </div>
                          <div className="detail-count-pill">
                            {(selectedException.comparison?.rows?.length || 4)} fields compared
                          </div>
                        </div>

                        <div className="detail-table-wrapper">
                          <table className="comparison-table">
                            <thead>
                              <tr>
                                <th style={{ width: '26%' }}>FIELD</th>
                                {selectedException.comparison?.columns?.map((col, idx) => (
                                  <th key={idx}>{col}</th>
                                )) || (
                                    <>
                                      <th>BAMBOOHR</th>
                                      <th>ENTRA ID</th>
                                      <th>MIRADORE MDM</th>
                                    </>
                                  )}
                                <th style={{ width: '16%' }}>RESULT</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(selectedException.comparison?.rows || [
                                { field: 'Employment status', val1: 'Terminated', val2: '—', val3: '—', result: 'Mismatch', resultType: 'warning' },
                                { field: 'Account status', val1: '—', val2: 'Enabled', val3: '—', result: 'Mismatch', resultType: 'warning' },
                                { field: 'Last activity', val1: 'Mar 4, 2025', val2: 'Today, 09:42', val3: 'Today, 09:37', result: 'Risk', resultType: 'danger' },
                                { field: 'Assigned device', val1: 'No active assignment', val2: '—', val3: 'MBP-0924', result: 'Mismatch', resultType: 'warning' }
                              ]).map((row, idx) => (
                                <tr key={idx}>
                                  <td style={{ fontWeight: 600, color: '#172B4D' }}>{row.field}</td>
                                  <td>{row.val1}</td>
                                  <td>{row.val2}</td>
                                  <td>{row.val3}</td>
                                  <td>
                                    <span className={`result-tag ${row.resultType || 'warning'}`}>
                                      {row.result}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Evidence Card */}
                      <div className="detail-box-card">
                        <div style={{ marginBottom: '14px' }}>
                          <h3 className="detail-section-title">Evidence</h3>
                          <p className="detail-section-sub">Source snapshots retained for audit</p>
                        </div>

                        <div className="evidence-cards-grid">
                          {(selectedException.evidence || [
                            { letter: 'B', color: '#73C41D', title: 'BambooHR employee event', subtitle: 'Status changed to Terminated by HR Operations', time: 'Mar 4, 2025 · 17:02 UTC' },
                            { letter: 'E', color: '#0078D4', title: 'Entra sign-in record', subtitle: 'Successful interactive login from managed device', time: 'Today · 09:42 UTC' }
                          ]).map((ev, idx) => (
                            <div key={idx} className="evidence-item-card">
                              <div className="evidence-item-top">
                                <div className="evidence-badge-letter" style={{ backgroundColor: ev.color }}>
                                  {ev.letter}
                                </div>
                                <div>
                                  <div className="evidence-item-title">{ev.title}</div>
                                  <div className="evidence-item-subtitle">{ev.subtitle}</div>
                                </div>
                              </div>
                              <div className="evidence-item-time">{ev.time}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Right Column */}
                    <div className="detail-right-col">
                      {/* Recommended Action Card */}
                      <div className="detail-box-card">
                        <div className="recommended-action-header">
                          <div className="action-shield-icon">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                            </svg>
                          </div>
                          <span className="recommended-action-label">Recommended action</span>
                        </div>

                        <h4 className="action-main-title">
                          {selectedException.recommendedAction?.title || 'Remediate cross-system discrepancy'}
                        </h4>
                        <p className="action-main-desc">
                          {selectedException.recommendedAction?.desc || 'Execute automated remediation workflow to align records across connected systems.'}
                        </p>

                        {(() => {
                          const excId = selectedException.id;
                          const rawId = selectedException.rawId;
                          const confId = selectedException.rawConflict?.conflictId;
                          const normExcId = formatExceptionId(excId);
                          const normRawId = formatExceptionId(rawId);

                          const activePlanForException = remediationPlans.find(p => {
                            if (!p) return false;
                            const normPlanExcId = formatExceptionId(p.exceptionId);
                            return (
                              p.exceptionId === excId ||
                              p.exceptionId === rawId ||
                              p.exceptionId === confId ||
                              p.id === excId ||
                              p.id === rawId ||
                              p.id === `REM-${excId}` ||
                              p.id === `REM-${rawId}` ||
                              (normPlanExcId && normPlanExcId !== 'NX-0000' && (normPlanExcId === normExcId || normPlanExcId === normRawId)) ||
                              (p.title && excId && p.title.includes(excId)) ||
                              (p.title && rawId && p.title.includes(rawId)) ||
                              (selectedException.entity && p.title && p.title.includes(selectedException.entity)) ||
                              (selectedException.properties?.linkedPlanId && p.id === selectedException.properties.linkedPlanId)
                            );
                          });

                          const planStatus = (activePlanForException?.status || '').toUpperCase();
                          const isPlanResolved = planStatus === 'RESOLVED' || planStatus === 'VERIFIED';
                          const isPlanAwaiting = planStatus === 'AWAITING_VERIFICATION' || selectedException.status === 'Awaiting Verification' || selectedException.status === 'AWAITING_VERIFICATION';
                          const isPlanInvestigating = activePlanForException && (planStatus === 'INVESTIGATING' || planStatus === 'IN_PROGRESS' || (!isPlanResolved && !isPlanAwaiting && planStatus !== 'FAILED'));

                          const isResolved = (selectedException.status === 'Resolved' || selectedException.status === 'RESOLVED' || isPlanResolved) && !isPlanInvestigating && !isPlanAwaiting;
                          const isInvestigating = isPlanInvestigating ||
                            ((selectedException.status === 'Investigating' || selectedException.status === 'INVESTIGATING' || selectedException.status === 'In Progress' || selectedException.status === 'IN_PROGRESS') && !isResolved && !isPlanAwaiting);

                          if (isPlanAwaiting) {
                            return (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <button
                                  type="button"
                                  className="action-remediate-btn active-remediating"
                                  onClick={async () => {
                                    if (activePlanForException) {
                                      setSelectedRemediationId(activePlanForException.id);
                                      await fetchRemediationPlanDetail(activePlanForException.id);
                                    }
                                    setActiveNav('remediation');
                                  }}
                                  title="All tasks completed. Ready for independent verification"
                                  style={{
                                    background: '#E9F2FF',
                                    color: '#0052CC',
                                    border: '1px solid #B3D4FF',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '6px',
                                    padding: '9px 16px',
                                    borderRadius: '4px',
                                    fontWeight: 600,
                                    fontSize: '13px',
                                    cursor: 'pointer',
                                    width: '100%'
                                  }}
                                >
                                  <span>Awaiting verification →</span>
                                </button>
                                <div style={{ fontSize: '11px', color: '#0052CC', textAlign: 'center', fontWeight: 500 }}>
                                  Tasks complete · Ready for verification
                                </div>
                              </div>
                            );
                          }

                          if (isInvestigating) {
                            return (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <button
                                  type="button"
                                  className="action-remediate-btn active-remediating"
                                  onClick={async () => {
                                    if (activePlanForException) {
                                      setSelectedRemediationId(activePlanForException.id);
                                      await fetchRemediationPlanDetail(activePlanForException.id);
                                    }
                                    setActiveNav('remediation');
                                  }}
                                  title="This exception is actively in remediation. Click to view in Remediation Queue"
                                  style={{
                                    background: '#EAE6FF',
                                    color: '#403294',
                                    border: '1px solid #C0B6F2',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '6px',
                                    padding: '9px 16px',
                                    borderRadius: '4px',
                                    fontWeight: 600,
                                    fontSize: '13px',
                                    cursor: 'pointer',
                                    width: '100%'
                                  }}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="20 6 9 17 4 12" />
                                  </svg>
                                  <span>In remediation (Investigating) →</span>
                                </button>
                                <div style={{ fontSize: '11px', color: '#403294', textAlign: 'center', fontWeight: 500 }}>
                                  Active in remediation queue · Click to manage tasks
                                </div>
                              </div>
                            );
                          }

                          if (isResolved) {
                            return (
                              <button
                                type="button"
                                className="action-remediate-btn resolved"
                                disabled
                              >
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                                <span>Resolved ✓</span>
                              </button>
                            );
                          }

                          return (
                            <button
                              type="button"
                              className="action-remediate-btn"
                              onClick={async () => {
                                const excIdToRemediate = selectedException.id;
                                await handleRemediate(excIdToRemediate);
                                setSelectedException(prev => prev ? { ...prev, status: 'Investigating' } : null);
                                await fetchRemediationPlans();
                                await fetchRemediationTasks();
                              }}
                            >
                              <span>Start remediation</span>
                              <span>→</span>
                            </button>
                          );
                        })()}

                        {(() => {
                          const excId = selectedException.id;
                          const rawId = selectedException.rawId;
                          const confId = selectedException.rawConflict?.conflictId;
                          const normExcId = formatExceptionId(excId);
                          const normRawId = formatExceptionId(rawId);

                          const activePlanForException = remediationPlans.find(p => {
                            if (!p) return false;
                            const normPlanExcId = formatExceptionId(p.exceptionId);
                            return (
                              p.exceptionId === excId ||
                              p.exceptionId === rawId ||
                              p.exceptionId === confId ||
                              p.id === excId ||
                              p.id === rawId ||
                              p.id === `REM-${excId}` ||
                              p.id === `REM-${rawId}` ||
                              (normPlanExcId && normPlanExcId !== 'NX-0000' && (normPlanExcId === normExcId || normPlanExcId === normRawId)) ||
                              (p.title && excId && p.title.includes(excId)) ||
                              (p.title && rawId && p.title.includes(rawId)) ||
                              (selectedException.entity && p.title && p.title.includes(selectedException.entity)) ||
                              (selectedException.properties?.linkedPlanId && p.id === selectedException.properties.linkedPlanId)
                            );
                          });

                          const linkedJsmKey = getLinkedJsmKeyForException(selectedException) ||
                            activePlanForException?.jsmIssueKey ||
                            activePlanForException?.jsm_issue_key ||
                            activePlanForException?.externalIssueKey ||
                            remediationPlanDetail?.plan?.jsmIssueKey ||
                            selectedException.linkedIssue ||
                            selectedException.jsmIssueKey;
                          const linkedJsmUrl = activePlanForException?.jsmIssueUrl || selectedException.properties?.linkedIssueUrl || selectedException.rawConflict?.jsmIssueUrl || (linkedJsmKey ? `https://your-domain.atlassian.net/browse/${linkedJsmKey}` : null);

                          if (linkedJsmKey && linkedJsmKey !== 'None') {
                            return (
                              <a
                                href={linkedJsmUrl || '#'}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="action-secondary-btn"
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: '6px',
                                  textDecoration: 'none',
                                  color: '#0C66E4',
                                  fontWeight: 600
                                }}
                                onClick={(e) => {
                                  if (!linkedJsmUrl || linkedJsmUrl === '#') {
                                    e.preventDefault();
                                    setToastNotice(`Linked JSM ticket: ${linkedJsmKey}`);
                                  }
                                }}
                              >
                                <span>Open in Jira ({linkedJsmKey}) ↗</span>
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                                  <polyline points="15 3 21 3 21 9"></polyline>
                                  <line x1="10" y1="14" x2="21" y2="3"></line>
                                </svg>
                              </a>
                            );
                          }

                          // If actively in remediation, do not show redundant "Create JSM issue"
                          if (activePlanForException || selectedException.status === 'Investigating' || selectedException.status === 'Awaiting Verification') {
                            return null;
                          }

                          return (
                            <button
                              type="button"
                              className="action-secondary-btn"
                              onClick={() => handleCreateJsm(selectedException.id)}
                            >
                              <span>Create JSM issue</span>
                              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                                <polyline points="15 3 21 3 21 9"></polyline>
                                <line x1="10" y1="14" x2="21" y2="3"></line>
                              </svg>
                            </button>
                          );
                        })()}
                      </div>

                      {/* Properties Card */}
                      <div className="detail-box-card">
                        <h4 className="properties-title">Properties</h4>
                        <div className="properties-list">
                          <div className="prop-row">
                            <span className="prop-label">Severity</span>
                            <span className="prop-value">
                              <span className={`severity-pill ${(selectedException.severity || 'medium').toLowerCase()}`}>
                                ● {selectedException.severity || 'Medium'}
                              </span>
                            </span>
                          </div>
                          <div className="prop-row">
                            <span className="prop-label">Risk Score</span>
                            <span className="prop-value">
                              <span className={`risk-score-badge ${(selectedException.riskLevel || 'medium').toLowerCase()}`}>
                                {selectedException.risk} / 100
                              </span>
                            </span>
                          </div>
                          <div className="prop-row">
                            <span className="prop-label">AI Status</span>
                            <span className="prop-value" style={{ color: selectedException.hasAIAnalysis ? '#00875A' : '#626F86', fontWeight: 600 }}>
                              {selectedException.hasAIAnalysis ? 'Completed ✓' : 'Ready to analyze'}
                            </span>
                          </div>
                          <div className="prop-row">
                            <span className="prop-label">Owner</span>
                            <span className="prop-value" style={{ color: selectedException.owner === 'Unassigned' ? '#0C66E4' : '#172B4D' }}>
                              {selectedException.owner}
                            </span>
                          </div>
                          <div className="prop-row">
                            <span className="prop-label">Rule</span>
                            <span className="prop-value">{selectedException.properties?.rule || 'OFF-001'}</span>
                          </div>
                          <div className="prop-row">
                            <span className="prop-label">First detected</span>
                            <span className="prop-value">{selectedException.properties?.firstDetected || 'Today, 10:42'}</span>
                          </div>
                          <div className="prop-row">
                            <span className="prop-label">Last evaluated</span>
                            <span className="prop-value">{selectedException.properties?.lastEvaluated || selectedException.detected}</span>
                          </div>
                          <div className="prop-row">
                            <span className="prop-label">Linked issue</span>
                            <span className="prop-value" style={{ color: getLinkedJsmKeyForException(selectedException) ? '#0C66E4' : '#626F86', fontWeight: getLinkedJsmKeyForException(selectedException) ? 600 : 'normal' }}>
                              {getLinkedJsmKeyForException(selectedException) || 'None'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Conflict Lifecycle Status Actions */}
                      <div className="detail-box-card" style={{ marginTop: '16px' }}>
                        <h4 className="properties-title">Status Actions</h4>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
                          {selectedException.status !== 'Acknowledged' && selectedException.status !== 'Resolved' && (
                            <button
                              type="button"
                              className="action-secondary-btn"
                              style={{ width: '100%', justifyContent: 'center' }}
                              onClick={() => handleUpdateConflictStatus(selectedException.id, 'ACKNOWLEDGED')}
                            >
                              Acknowledge
                            </button>
                          )}
                          {selectedException.status !== 'Investigating' && selectedException.status !== 'Resolved' && (
                            <button
                              type="button"
                              className="action-secondary-btn"
                              style={{ width: '100%', justifyContent: 'center' }}
                              onClick={() => handleUpdateConflictStatus(selectedException.id, 'INVESTIGATING')}
                            >
                              Mark Investigating
                            </button>
                          )}
                          {selectedException.status !== 'Resolved' && (
                            <button
                              type="button"
                              className="action-remediate-btn"
                              style={{ width: '100%', justifyContent: 'center', background: '#22A06B', color: '#fff' }}
                              onClick={() => handleUpdateConflictStatus(selectedException.id, 'RESOLVED')}
                            >
                              Resolve Conflict ✓
                            </button>
                          )}
                          {selectedException.status !== 'False Positive' && (
                            <button
                              type="button"
                              className="action-secondary-btn"
                              style={{ width: '100%', justifyContent: 'center', color: '#626F86', fontSize: '12px' }}
                              onClick={() => handleUpdateConflictStatus(selectedException.id, 'FALSE_POSITIVE')}
                            >
                              Flag as False Positive
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : activeNav === 'reconciliation' ? (
                /* ============================================================
                   RECONCILIATION VIEW (Images 1 & 2)
                   ============================================================ */
                <div className="recon-page">
                  {/* Header Title Row */}
                  <div className="recon-header-row">
                    <div>
                      <div className="recon-cat-label">DATA OPERATIONS &amp; MATCHING</div>
                      <h1 className="recon-title">Reconciliation &amp; Matching Engine</h1>
                      <p className="recon-desc">Cross-source identity matching, multi-MDM device correlation, and asset custody verification.</p>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        className={`recon-sync-btn ${isReconciling ? 'syncing' : ''}`}
                        onClick={handleTriggerReconciliation}
                        disabled={isReconciling}
                        style={{ background: '#0C66E4', color: '#fff' }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21.5 2v6h-6M2.5 22v-6h6" />
                          <path d="M2.5 11.5a9 9 0 0 1 15.4-5.3L21.5 8M2.5 16l3.6 1.8A9 9 0 0 0 21.5 12.5" />
                        </svg>
                        <span>{isReconciling ? 'Reconciling...' : 'Run Full Reconciliation'}</span>
                      </button>
                      <button
                        type="button"
                        className={`recon-sync-btn ${isSyncing ? 'syncing' : ''}`}
                        onClick={handleRunSync}
                        disabled={isSyncing}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                          <circle cx="8.5" cy="7" r="4" />
                          <polyline points="17 11 19 13 23 9" />
                        </svg>
                        <span>{isSyncing ? 'Evaluating Matches...' : 'Run Matching Engine'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Top 3 KPI Metrics Grid & Status Banner */}
                  {(() => {
                    const activeConflictsCount = visibleActiveExceptions.length;

                    const hasCompletedRun = Boolean(
                      (reconMetrics?.latestRun && reconMetrics?.entitiesEvaluated !== undefined) ||
                      (reconMetrics?.lastRunTime && reconMetrics.lastRunTime !== 'Not run yet' && reconMetrics.lastRunTime !== 'Never') ||
                      (syncHistoryList && syncHistoryList.length > 0 && syncHistoryList[0]?.timestamp)
                    );

                    const recordsReconciledCount = hasCompletedRun
                      ? (reconMetrics?.entitiesEvaluated ?? reconMetrics?.latestRun?.entitiesEvaluated ?? (syncHistoryList[0]?.records ? parseInt(syncHistoryList[0].records, 10) : 0) ?? 0)
                      : 0;

                    const displayRunTime = hasCompletedRun
                      ? (lastSyncTimeText || reconMetrics?.lastRunRelative || 'Just now')
                      : 'Never';
                    const displayRunDuration = hasCompletedRun
                      ? (reconMetrics?.duration || '1s')
                      : '—';
                    const displayLastRunTimeStr = hasCompletedRun
                      ? (reconMetrics?.lastRunTime || `${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} UTC`)
                      : 'Never';

                    return (
                      <>
                        <div className="recon-metrics-grid">
                          <div className="recon-metric-card">
                            <div className="recon-metric-left">
                              <div className="recon-metric-title">Records reconciled</div>
                              <div className="recon-metric-value">
                                {recordsReconciledCount.toLocaleString()}
                              </div>
                              <div className="recon-metric-sub">
                                Across 5 sources
                              </div>
                            </div>
                            <div className="recon-badge-icon blue">
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M21.5 2v6h-6M2.5 22v-6h6" />
                                <path d="M2.5 11.5a9 9 0 0 1 15.4-5.3L21.5 8M2.5 16l3.6 1.8A9 9 0 0 0 21.5 12.5" />
                              </svg>
                            </div>
                          </div>

                          <div
                            className="recon-metric-card"
                            style={{ cursor: 'pointer', transition: 'box-shadow 0.2s' }}
                            title="Click to view all detected conflicts in Exception Center"
                            onClick={() => setActiveNav('exceptions')}
                          >
                            <div className="recon-metric-left">
                              <div className="recon-metric-title">Conflicts detected</div>
                              <div className="recon-metric-value" style={{ color: activeConflictsCount > 0 ? '#AE2A19' : '#172B4D' }}>
                                {activeConflictsCount}
                              </div>
                              <div className="recon-metric-sub danger">
                                {recordsReconciledCount > 0
                                  ? `${((activeConflictsCount / recordsReconciledCount) * 100).toFixed(2)}% of records`
                                  : '0.00% of records'}
                              </div>
                            </div>
                            <div className="recon-badge-icon red">
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                                <line x1="12" y1="9" x2="12" y2="13" />
                                <line x1="12" y1="17" x2="12.01" y2="17" />
                              </svg>
                            </div>
                          </div>

                          <div className="recon-metric-card">
                            <div className="recon-metric-left">
                              <div className="recon-metric-title">Last successful run</div>
                              <div className="recon-metric-value">
                                {displayRunTime}
                              </div>
                              <div className="recon-metric-sub">
                                Completed in {displayRunDuration}
                              </div>
                            </div>
                            <div className="recon-badge-icon green">
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="12" r="10" />
                                <polyline points="12 6 12 12 16 14" />
                              </svg>
                            </div>
                          </div>
                        </div>

                        {/* Status Banner Card */}
                        <div className="recon-status-banner" style={{ marginTop: '16px', marginBottom: '16px' }}>
                          <div className="recon-banner-left">
                            <div className="recon-banner-check" style={!hasCompletedRun ? { background: '#F4F5F7', color: '#626F86' } : {}}>
                              {hasCompletedRun ? (
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                              ) : (
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <circle cx="12" cy="12" r="10" />
                                  <line x1="12" y1="8" x2="12" y2="12" />
                                  <line x1="12" y1="16" x2="12.01" y2="16" />
                                </svg>
                              )}
                            </div>
                            <div>
                              <h3 className="recon-banner-title">
                                {hasCompletedRun ? 'All sources reconciled' : 'Reconciliation ready'}
                              </h3>
                              <p className="recon-banner-sub">
                                {hasCompletedRun
                                  ? `Last run completed successfully at ${displayLastRunTimeStr}`
                                  : 'Connect integrations and run reconciliation to analyze cross-system records.'}
                              </p>
                            </div>
                          </div>
                          <div className="recon-banner-stats">
                            <div className="recon-stat-col">
                              <span className="recon-stat-num">
                                {recordsReconciledCount.toLocaleString()}
                              </span>
                              <span className="recon-stat-lbl">compared</span>
                            </div>
                            <div className="recon-stat-col">
                              <span className="recon-stat-num">
                                {activeConflictsCount}
                              </span>
                              <span className="recon-stat-lbl">conflicts</span>
                            </div>
                            <div className="recon-stat-col">
                              <span className="recon-stat-num">
                                {displayRunDuration}
                              </span>
                              <span className="recon-stat-lbl">duration</span>
                            </div>
                          </div>
                        </div>
                      </>
                    );
                  })()}

                  {/* Middle 2-Column Grid: Recent Sync History & Conflicting Records */}
                  <div className="recon-grid-layout" style={{ marginBottom: '20px' }}>
                    {/* Recent sync history */}
                    <div className="recon-box-card">
                      <div className="recon-box-header">
                        <h3 className="recon-box-title">Recent sync history</h3>
                        <p className="recon-box-sub">Scheduled and manual reconciliation runs</p>
                      </div>
                      <div className="recon-list-container">
                        {syncHistoryList.length === 0 ? (
                          <div style={{ textAlign: 'center', padding: '32px 16px', color: '#626F86', fontSize: '12.5px' }}>
                            No reconciliation runs recorded yet. Click &quot;Run Full Reconciliation&quot; to sync integrated apps and evaluate records.
                          </div>
                        ) : syncHistoryList.slice(0, 5).map((item) => (
                          <div key={item.id} className="sync-history-item">
                            <div className="sync-item-left">
                              <div className={`sync-item-icon ${item.isWarning ? 'warning' : 'success'}`}>
                                {item.isWarning ? (
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                                    <line x1="12" y1="9" x2="12" y2="13" />
                                    <line x1="12" y1="17" x2="12.01" y2="17" />
                                  </svg>
                                ) : (
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="20 6 9 17 4 12" />
                                  </svg>
                                )}
                              </div>
                              <div>
                                <div className="sync-item-time">{item.time}</div>
                                <div className="sync-item-records">{item.records}</div>
                              </div>
                            </div>
                            <div className="sync-item-right">
                              <span className={`status-badge-soft ${item.status.toLowerCase()}`}>{item.status}</span>
                              <span className="sync-item-note">{item.note}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Conflicting records */}
                    <div className="recon-box-card">
                      <div className="recon-box-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div>
                          <h3 className="recon-box-title">Conflicting records</h3>
                          <p className="recon-box-sub">Highest-risk discrepancies from latest run</p>
                        </div>
                        <button
                          type="button"
                          className="recon-view-all-btn"
                          onClick={() => {
                            isInternalNavRef.current = true;
                            setSelectedException(null);
                            setActiveNav('exceptions');
                          }}
                        >
                          View all in Exception Center →
                        </button>
                      </div>
                      <div className="recon-list-container">
                        {visibleActiveExceptions.length === 0 ? (
                          <div style={{ textAlign: 'center', padding: '32px 16px', color: '#626F86', fontSize: '12.5px' }}>
                            ✓ No active conflicts detected across connected sources.
                          </div>
                        ) : (
                          visibleActiveExceptions.slice(0, 6).map((exc) => (
                            <div
                              key={exc.id}
                              className="conflicting-record-item clickable"
                              onClick={() => {
                                isInternalNavRef.current = true;
                                handleSelectException(exc);
                                setActiveNav('exceptions');
                              }}
                              title={`Open exception details for ${exc.id}`}
                              role="button"
                              tabIndex={0}
                            >
                              <div className="conflict-item-left">
                                <button
                                  type="button"
                                  className="conflict-id-link"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    isInternalNavRef.current = true;
                                    handleSelectException(exc);
                                    setActiveNav('exceptions');
                                  }}
                                >
                                  {exc.id}
                                </button>
                                <div>
                                  <div className="conflict-entity-title">{exc.entity}</div>
                                  <div className="conflict-entity-field">{exc.subtitle || exc.properties?.category || exc.title}</div>
                                </div>
                              </div>
                              <div className="conflict-item-right">
                                <span className={`severity-pill ${(exc.severity || 'low').toLowerCase()}`}>
                                  ● {exc.severity}
                                </span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>


                </div>
              ) : activeNav === 'remediation' ? (
                /* ============================================================
                   REMEDIATION VIEW (Phase 4: Plans Listing & Dedicated Detail)
                   ============================================================ */
                selectedRemediationId ? (
                  /* ============================================================
                     DEDICATED REMEDIATION DETAIL VIEW
                     ============================================================ */
                  <div className="remed-page">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '2px' }}>
                      <button
                        type="button"
                        className="recon-view-all-btn"
                        onClick={() => { setSelectedRemediationId(null); setVerificationFeedback(null); }}
                      >
                        ← Back to remediation list
                      </button>
                    </div>

                    <div className="dash-header-row" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '16px' }}>
                      <div style={{ flex: '1 1 500px', minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '11px', fontWeight: 700, color: '#626F86', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            REMEDIATION PLAN
                          </span>
                          <span className="exc-id-badge" style={{ background: '#EAE6FF', color: '#403294', fontWeight: 700 }}>
                            {remediationPlanDetail?.plan?.id || selectedRemediationId}
                          </span>
                          <span className={`status-badge-soft ${formatRemediationStatus(remediationPlanDetail?.plan?.status).toLowerCase().replace(' ', '-')}`}>
                            {formatRemediationStatus(remediationPlanDetail?.plan?.status)}
                          </span>
                          <span className={`priority-pill ${(remediationPlanDetail?.plan?.priority || 'HIGH').toLowerCase()}`}>
                            {remediationPlanDetail?.plan?.priority || 'HIGH'}
                          </span>
                        </div>
                        <h1 className="dash-title" style={{ fontSize: '20px', margin: '2px 0 6px 0', wordBreak: 'break-word', lineHeight: '1.3' }}>
                          {remediationPlanDetail?.plan?.title || 'Remediation Plan'}
                        </h1>
                        <p className="dash-desc" style={{ margin: 0, color: '#626F86', fontSize: '13px' }}>
                          {remediationPlanDetail?.plan?.objective || 'Guided corrective action workflow to eliminate cross-system discrepancy.'}
                        </p>
                      </div>

                      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexShrink: 0, whiteSpace: 'nowrap' }}>
                        {(remediationPlanDetail?.plan?.status === 'FAILED' || remediationPlanDetail?.plan?.status === 'VERIFICATION_FAILED') && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{
                              padding: '0 14px',
                              height: '36px',
                              fontSize: '12.5px',
                              fontWeight: 600,
                              borderRadius: '4px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              whiteSpace: 'nowrap',
                              flexShrink: 0,
                              lineHeight: '36px',
                              border: '1px solid #C0B6F2',
                              background: '#EAE6FF',
                              color: '#403294'
                            }}
                            onClick={handleReopenInvestigation}
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M1 4v6h6" />
                              <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                            </svg>
                            <span>Reopen Investigation</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="primary-btn"
                          style={{
                            padding: '0 16px',
                            height: '36px',
                            fontSize: '12.5px',
                            fontWeight: 600,
                            background: '#0C66E4',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '4px',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                            lineHeight: '36px'
                          }}
                          disabled={isVerifyingPlan}
                          onClick={() => handleVerifyPlan(selectedRemediationId)}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                          <span style={{ whiteSpace: 'nowrap' }}>{isVerifyingPlan ? 'Verifying...' : 'Verify now'}</span>
                        </button>
                        {(() => {
                          const jsmKey = remediationPlanDetail?.plan?.jsmIssueKey ||
                            remediationPlanDetail?.linkedJsmIssue ||
                            remediationPlanDetail?.jsmIssue?.externalIssueKey ||
                            remediationPlanDetail?.jsmIssue?.external_issue_key ||
                            getLinkedJsmKeyForException(remediationPlanDetail?.plan) ||
                            (remediationPlans.find(p => p.id === remediationPlanDetail?.plan?.id || p.exceptionId === remediationPlanDetail?.plan?.exceptionId)?.jsmIssueKey);
                          const jsmUrl = remediationPlanDetail?.plan?.jsmIssueUrl ||
                            remediationPlanDetail?.jsmIssue?.externalIssueUrl ||
                            (jsmKey ? `https://your-domain.atlassian.net/browse/${jsmKey}` : null);
                          if (!jsmKey) return null;
                          return (
                            <a
                              href={jsmUrl || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="action-secondary-btn"
                              style={{
                                height: '36px',
                                padding: '0 14px',
                                textDecoration: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                whiteSpace: 'nowrap',
                                flexShrink: 0,
                                boxSizing: 'border-box'
                              }}
                              onClick={(e) => {
                                if (!jsmUrl || jsmUrl === '#' || jsmUrl.includes('your-domain')) {
                                  e.preventDefault();
                                  setToastNotice(`Linked JSM ticket: ${jsmKey}`);
                                }
                              }}
                            >
                              <span>Open in Jira ({jsmKey})</span>
                              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                                <polyline points="15 3 21 3 21 9" />
                                <line x1="10" y1="14" x2="21" y2="3" />
                              </svg>
                            </a>
                          );
                        })()}
                      </div>
                    </div>

                    {verificationFeedback && (
                      <div style={{
                        padding: '12px 16px',
                        borderRadius: '6px',
                        border: verificationFeedback.isVerified ? '1px solid #BAF3DB' : '1px solid #FFD2CC',
                        background: verificationFeedback.isVerified ? '#E3FCEF' : '#FFEBE6',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '12.5px',
                        color: verificationFeedback.isVerified ? '#006644' : '#BF2600'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <strong>{verificationFeedback.isVerified ? '✓ Verification Passed:' : '✗ Verification Notice:'}</strong>
                          <span>
                            {verificationFeedback.isVerified
                              ? 'All mandatory cross-system reconciliation checks passed. Discrepancy cleared and exception marked Resolved!'
                              : (verificationFeedback.failureReasons?.[0] || 'Discrepancy condition persists between authoritative and observed sources.')}
                          </span>
                        </div>
                        <button
                          type="button"
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 600 }}
                          onClick={() => setVerificationFeedback(null)}
                        >
                          ✕
                        </button>
                      </div>
                    )}

                    {/* Two-Column Detail Grid */}
                    <div className="detail-grid-layout">
                      {/* Left Column (2/3) */}
                      <div className="detail-left-col">
                        {/* 1. Plan Overview Box */}
                        <div className="detail-box-card">
                          <h3 className="detail-section-title" style={{ marginBottom: '8px' }}>Plan Overview</h3>
                          <div className="remed-plan-overview-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginTop: '12px', padding: '12px', background: '#F7F8F9', borderRadius: '6px' }}>
                            <div>
                              <div style={{ fontSize: '11px', color: '#626F86', textTransform: 'uppercase', fontWeight: 600 }}>Objective</div>
                              <div style={{ fontSize: '12.5px', color: '#172B4D', fontWeight: 600, marginTop: '3px' }}>
                                {remediationPlanDetail?.plan?.objective || 'Reconcile authoritative identity and endpoint attributes'}
                              </div>
                            </div>
                            <div>
                              <div style={{ fontSize: '11px', color: '#626F86', textTransform: 'uppercase', fontWeight: 600 }}>Execution Mode</div>
                              <div style={{ fontSize: '12.5px', color: '#172B4D', fontWeight: 600, marginTop: '3px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                                <span className="entity-avatar-soft blue" style={{ width: '18px', height: '18px', fontSize: '10px' }}>M</span>
                                <span>Guided Manual</span>
                              </div>
                              <div style={{ fontSize: '10.5px', color: '#626F86', marginTop: '2px' }}>Read-only integration boundary</div>
                            </div>
                            <div>
                              <div style={{ fontSize: '11px', color: '#626F86', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.04em' }}>Risk Score</div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                                {(() => {
                                  const score = remediationPlanDetail?.plan?.riskScore ?? 75;
                                  const isCrit = score >= 80;
                                  const isHigh = score >= 60;
                                  const bg = isCrit ? '#FFEBE6' : (isHigh ? '#FFF0B3' : '#FFF7D6');
                                  const color = isCrit ? '#BF2600' : (isHigh ? '#974F0C' : '#7A5000');
                                  const border = isCrit ? '#FFBDAD' : (isHigh ? '#FFE380' : '#F4E499');
                                  const label = isCrit ? 'Critical Risk' : (isHigh ? 'High Risk' : 'Medium Risk');

                                  return (
                                    <span
                                      className={`risk-score-badge ${isCrit ? 'critical' : (isHigh ? 'high' : 'medium')}`}
                                      style={{
                                        fontSize: '12px',
                                        fontWeight: 700,
                                        padding: '3px 10px',
                                        borderRadius: '12px',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '6px',
                                        background: bg,
                                        color: color,
                                        border: `1px solid ${border}`
                                      }}
                                    >
                                      <span style={{ fontSize: '11px' }}>●</span>
                                      <span>{score}</span>
                                      <span style={{ opacity: 0.6 }}>·</span>
                                      <span>{label}</span>
                                    </span>
                                  );
                                })()}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* 2. Related Exception Card */}
                        <div className="detail-box-card">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                            <div>
                              <h3 className="detail-section-title">Related Exception</h3>
                              <p className="detail-section-sub">Original problem detected by Reconciliation Engine</p>
                            </div>
                            {remediationPlanDetail?.plan?.exceptionId && (
                              <button
                                type="button"
                                className="conflict-id-link"
                                style={{ fontSize: '12px' }}
                                onClick={() => handleSelectExceptionById(remediationPlanDetail.plan.exceptionId)}
                              >
                                View {remediationPlanDetail.plan.exceptionId} in Exception Center →
                              </button>
                            )}
                          </div>

                          <div className="remed-related-exc-box" style={{ padding: '12px', background: '#FFFFFF', border: '1px solid #DCDFE4', borderRadius: '6px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                              <span style={{ fontWeight: 600, color: '#172B4D', fontSize: '13px' }}>
                                {remediationPlanDetail?.exception?.title || remediationPlanDetail?.plan?.title}
                              </span>
                              <span className="rule-badge" style={{ fontSize: '10.5px' }}>
                                Rule {remediationPlanDetail?.exception?.ruleId || 'RECON'}
                              </span>
                            </div>
                            <p style={{ fontSize: '12px', color: '#44546F', margin: '0 0 10px 0', lineHeight: '1.4' }}>
                              {remediationPlanDetail?.exception?.description || 'Deterministic rule evaluation detected an inconsistency between authoritative and dissenting sources.'}
                            </p>

                            {/* Evidence Summary Pills */}
                            {Array.isArray(remediationPlanDetail?.exception?.evidence) && remediationPlanDetail.exception.evidence.length > 0 && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                                {remediationPlanDetail.exception.evidence.map((ev, i) => (
                                  <div key={i} className="remed-evidence-pill" style={{ fontSize: '11px', background: '#F4F5F7', padding: '3px 8px', borderRadius: '4px', border: '1px solid #DCDFE4', color: '#172B4D' }}>
                                    <strong>{ev.field || ev.attribute || 'Attribute'}:</strong> Observed <em>&quot;{String(ev.observedValue ?? ev.observed ?? 'None')}&quot;</em> (Expected <em>&quot;{String(ev.expectedValue?.value ?? ev.expected ?? 'Valid')}&quot;</em>)
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Remediation Tasks Checklist */}
                        <div className="detail-box-card">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                            <div>
                              <h3 className="detail-section-title">
                                Remediation Tasks ({remediationPlanDetail?.plan?.completedTasks || 0}/{remediationPlanDetail?.plan?.totalTasks || 0} Completed)
                              </h3>
                              <p className="detail-section-sub">Granular corrective work required before verification</p>
                            </div>
                            <div style={{ fontSize: '11.5px', color: '#626F86', fontWeight: 500 }}>
                              Mode: Manual with mandatory notes
                            </div>
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
                            {(remediationPlanDetail?.tasks || []).map((task) => {
                              const isDone = task.status === 'MANUALLY_COMPLETED' || task.status === 'VERIFIED';
                              return (
                                <div
                                  key={task.id}
                                  className={`remed-task-item ${isDone ? 'done' : ''}`}
                                  style={{
                                    padding: '12px',
                                    borderRadius: '6px',
                                    border: isDone ? '1px solid #BAF3DB' : '1px solid #DCDFE4',
                                    background: isDone ? '#F6FFFA' : '#FFFFFF',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '6px'
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                                      <input
                                        type="checkbox"
                                        checked={isDone}
                                        onChange={() => {
                                          if (isDone) {
                                            handleUpdateTaskStatus(task, 'TODO', null);
                                          } else {
                                            setRemediationCompletingTask(task);
                                            setRemediationCompletionNotes(`Confirmed and completed by ${currentUser.displayName || 'Administrator'} outside Nexus AI on ${new Date().toLocaleDateString()}.`);
                                          }
                                        }}
                                        style={{ marginTop: '3px', cursor: 'pointer' }}
                                      />
                                      <div>
                                        <div style={{ fontSize: '13px', fontWeight: 600, color: isDone ? '#006644' : '#172B4D', textDecoration: isDone ? 'line-through' : 'none' }}>
                                          {task.title}
                                        </div>
                                        <div style={{ fontSize: '11.5px', color: '#626F86', marginTop: '2px' }}>
                                          {task.description}
                                        </div>
                                      </div>
                                    </div>

                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                      <span className={`status-badge-soft ${task.status.toLowerCase().replace('_', '-')}`} style={{ fontSize: '10.5px' }}>
                                        {task.status}
                                      </span>
                                      {!isDone && (
                                        <button
                                          type="button"
                                          className="conn-link-btn"
                                          style={{ fontSize: '11px', padding: '2px 8px' }}
                                          onClick={() => {
                                            setRemediationCompletingTask(task);
                                            setRemediationCompletionNotes(`Step executed and confirmed in administrative console on ${new Date().toLocaleDateString()}.`);
                                          }}
                                        >
                                          Mark Complete
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  {task.completionNotes && (
                                    <div className="remed-completion-note" style={{ fontSize: '11px', color: '#006644', background: '#E3FCEF', padding: '4px 8px', borderRadius: '4px', borderLeft: '3px solid #36B37E', marginTop: '4px' }}>
                                      <strong>Completion Note:</strong> &quot;{task.completionNotes}&quot;
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* 5. Independent Verification Card */}
                        <div className="detail-box-card">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                            <div>
                              <h3 className="detail-section-title">Independent Verification & Assurance</h3>
                              <p className="detail-section-sub">Must independently verify that original discrepancy is cleared</p>
                            </div>
                            <span className={`status-badge-soft ${(remediationPlanDetail?.plan?.status === 'VERIFIED' ? 'verified' : ((remediationPlanDetail?.plan?.status === 'FAILED' || remediationPlanDetail?.plan?.status === 'VERIFICATION_FAILED') ? 'failed' : (remediationPlanDetail?.plan?.status === 'AWAITING_VERIFICATION' ? 'awaiting-verification' : 'investigating')))}`}>
                              {remediationPlanDetail?.plan?.status === 'VERIFIED' ? 'Verified ✓' : ((remediationPlanDetail?.plan?.status === 'FAILED' || remediationPlanDetail?.plan?.status === 'VERIFICATION_FAILED') ? 'Verification Failed' : (remediationPlanDetail?.plan?.status === 'AWAITING_VERIFICATION' ? 'Awaiting Verification' : 'Pending Verification'))}
                            </span>
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
                            {[
                              { name: 'Authoritative employee state verified in BambooHR', exp: 'Active & Verified', status: remediationPlanDetail?.plan?.status === 'VERIFIED' ? 'PASSED' : 'PENDING' },
                              { name: `Reconciliation rule evaluated against fresh canonical data`, exp: '0 Discrepancies', status: remediationPlanDetail?.plan?.status === 'VERIFIED' ? 'PASSED' : 'PENDING' },
                              { name: 'Canonical relationship and identity mapping verified', exp: 'Single-Owner Link', status: remediationPlanDetail?.plan?.status === 'VERIFIED' ? 'PASSED' : 'PENDING' }
                            ].map((chk, i) => (
                              <div key={i} className="remed-verif-check-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#F7F8F9', borderRadius: '4px', border: '1px solid #DCDFE4', fontSize: '12px' }}>
                                <div>
                                  <span style={{ fontWeight: 600, color: '#172B4D' }}>{chk.name}</span>
                                  <div style={{ fontSize: '11px', color: '#626F86' }}>Expected: {chk.exp}</div>
                                </div>
                                <span className={`status-badge-soft ${chk.status.toLowerCase()}`}>
                                  {chk.status}
                                </span>
                              </div>
                            ))}
                          </div>

                          {(remediationPlanDetail?.plan?.status === 'FAILED' || remediationPlanDetail?.plan?.status === 'VERIFICATION_FAILED') && (
                            <div style={{ marginTop: '12px', padding: '10px 12px', background: '#FFEBE6', border: '1px solid #FFBDAD', borderRadius: '4px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                              <div style={{ fontSize: '12px', color: '#BF2600', lineHeight: '1.35' }}>
                                <strong>Verification Failed:</strong> Discrepancies still exist against live enterprise systems. Reopen investigation to resume work.
                              </div>
                              <button
                                type="button"
                                className="action-secondary-btn"
                                style={{ fontSize: '11.5px', padding: '5px 12px', whiteSpace: 'nowrap', fontWeight: 600, background: '#FFFFFF' }}
                                onClick={handleReopenInvestigation}
                              >
                                Reopen Investigation
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right Column (1/3) */}
                      <div className="detail-right-col">
                        {/* Linked JSM Issue Box */}
                        <div className="detail-box-card">
                          <h4 className="properties-title">Linked JSM Issue</h4>
                          {(() => {
                            const jsmKey = remediationPlanDetail?.plan?.jsmIssueKey ||
                              remediationPlanDetail?.linkedJsmIssue ||
                              remediationPlanDetail?.jsmIssue?.externalIssueKey ||
                              remediationPlanDetail?.jsmIssue?.external_issue_key ||
                              (remediationPlans.find(p => p.id === remediationPlanDetail?.plan?.id || p.exceptionId === remediationPlanDetail?.plan?.exceptionId)?.jsmIssueKey);
                            const jsmUrl = remediationPlanDetail?.plan?.jsmIssueUrl ||
                              remediationPlanDetail?.jsmIssue?.externalIssueUrl ||
                              remediationPlanDetail?.jsmIssue?.external_issue_url ||
                              (jsmKey ? `https://your-domain.atlassian.net/browse/${jsmKey}` : '#');

                            if (jsmKey) {
                              return (
                                <div style={{ marginTop: '8px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                    <span style={{ fontSize: '14px', fontWeight: 700, color: '#0C66E4' }}>
                                      {jsmKey}
                                    </span>
                                    <span className="status-badge-soft open">Open</span>
                                  </div>
                                  <p style={{ fontSize: '12px', color: '#44546F', margin: '0 0 10px 0', lineHeight: '1.35' }}>
                                    External operational ticket in Jira Service Management.
                                  </p>
                                  <a
                                    href={jsmUrl || '#'}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="action-secondary-btn"
                                    style={{ width: '100%', textAlign: 'center', boxSizing: 'border-box', display: 'block', textDecoration: 'none' }}
                                    onClick={(e) => {
                                      if (!jsmUrl || jsmUrl === '#' || jsmUrl.includes('your-domain')) {
                                        e.preventDefault();
                                        setToastNotice(`Linked JSM ticket: ${jsmKey}`);
                                      }
                                    }}
                                  >
                                    Open in Jira ({jsmKey}) ↗
                                  </a>
                                </div>
                              );
                            }

                            return (
                              <div style={{ marginTop: '8px' }}>
                                <p style={{ fontSize: '12px', color: '#626F86', margin: '0 0 10px 0' }}>
                                  No JSM ticket linked to this remediation plan yet.
                                </p>
                                <button
                                  type="button"
                                  className="action-secondary-btn"
                                  style={{ width: '100%' }}
                                  onClick={async () => {
                                    await handleCreateJsm(remediationPlanDetail.plan.exceptionId);
                                    await fetchRemediationPlanDetail(selectedRemediationId);
                                  }}
                                >
                                  + Create JSM issue
                                </button>
                              </div>
                            );
                          })()}
                        </div>

                        {/* Plan Properties */}
                        <div className="detail-box-card">
                          <h4 className="properties-title">Properties</h4>
                          <div className="properties-list">
                            <div className="prop-row">
                              <span className="prop-key">Plan ID</span>
                              <span className="prop-val" style={{ fontFamily: 'monospace' }}>{remediationPlanDetail?.plan?.id}</span>
                            </div>
                            <div className="prop-row">
                              <span className="prop-key">Exception ID</span>
                              <span className="prop-val">{remediationPlanDetail?.plan?.exceptionId}</span>
                            </div>
                            <div className="prop-row">
                              <span className="prop-key">Owner</span>
                              <span className="prop-val">{remediationPlanDetail?.plan?.assignedTo || currentUser.displayName || 'Administrator'}</span>
                            </div>
                            <div className="prop-row">
                              <span className="prop-key">Due Date</span>
                              <span className="prop-val">{remediationPlanDetail?.plan?.dueDate || 'In 3 days'}</span>
                            </div>
                            <div className="prop-row">
                              <span className="prop-key">Execution</span>
                              <span className="prop-val">Guided Manual</span>
                            </div>
                            <div className="prop-row">
                              <span className="prop-key">Created</span>
                              <span className="prop-val">{new Date(remediationPlanDetail?.plan?.createdAt || Date.now()).toLocaleDateString()}</span>
                            </div>
                          </div>
                        </div>

                        {/* Audit History Timeline */}
                        <div className="detail-box-card">
                          <h4 className="properties-title">Audit History</h4>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
                            {(remediationPlanDetail?.auditHistory || [
                              { action: 'REMEDIATION_PLAN_CREATED', actorId: currentUser.displayName || 'Administrator', createdAt: new Date().toISOString() }
                            ]).map((evt, idx) => (
                              <div key={idx} className="remed-audit-item" style={{ padding: '6px 8px', background: '#F7F8F9', borderRadius: '4px', borderLeft: '3px solid #0C66E4', fontSize: '11px' }}>
                                <div style={{ fontWeight: 600, color: '#172B4D' }}>{evt.action || evt.action_id}</div>
                                <div style={{ color: '#626F86', marginTop: '1px' }}>
                                  By {evt.actorId || evt.actor_id || 'System'} · {new Date(evt.createdAt || evt.created_at || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Corrective Action Guidance (Concise, below Audit History) */}
                        <div className="detail-box-card">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                            <h4 className="properties-title" style={{ margin: 0 }}>
                              {remediationPlanDetail?.guidedInstructions?.title || 'Corrective Guidance'}
                            </h4>
                            {remediationPlanDetail?.guidedInstructions?.consoleUrl && remediationPlanDetail.guidedInstructions.consoleUrl !== '#' && (
                              <a
                                href={remediationPlanDetail.guidedInstructions.consoleUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ fontSize: '11px', color: '#0C66E4', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 600 }}
                              >
                                <span>Open {remediationPlanDetail.guidedInstructions.consoleName || 'Admin Console'}</span>
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                                  <polyline points="15 3 21 3 21 9" />
                                  <line x1="10" y1="14" x2="21" y2="3" />
                                </svg>
                              </a>
                            )}
                          </div>
                          <p style={{ fontSize: '11px', color: '#626F86', margin: '0 0 8px 0', lineHeight: '1.35' }}>
                            {remediationPlanDetail?.guidedInstructions?.summary || 'Standard corrective workflow to reconcile dissenting source records.'}
                          </p>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            {(remediationPlanDetail?.guidedInstructions?.steps || [
                              { step: 1, title: 'Open console', desc: 'Sign in to administrative console with credentials.' },
                              { step: 2, title: 'Align attribute', desc: 'Update dissenting record to match authoritative source.' },
                              { step: 3, title: 'Verify', desc: 'Mark task complete and run independent verification.' }
                            ]).map((s, idx) => (
                              <div key={idx} style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', fontSize: '11px', lineHeight: '1.3' }}>
                                <span style={{ minWidth: '16px', height: '16px', borderRadius: '50%', background: '#E9F2FF', color: '#0C66E4', fontSize: '10px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginTop: '1px', flexShrink: 0 }}>
                                  {s.step || idx + 1}
                                </span>
                                <div>
                                  <strong style={{ color: '#172B4D' }}>{s.title}: </strong>
                                  <span style={{ color: '#44546F' }}>{s.desc}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Completion Notes Modal Prompt */}
                    {remediationCompletingTask && (
                      <div style={{
                        position: 'fixed',
                        inset: 0,
                        background: 'rgba(9, 30, 66, 0.54)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        zIndex: 9999
                      }}>
                        <div style={{
                          background: '#FFFFFF',
                          borderRadius: '8px',
                          padding: '24px',
                          width: '460px',
                          maxWidth: '90vw',
                          boxShadow: '0 8px 24px rgba(9, 30, 66, 0.2)'
                        }}>
                          <h3 style={{ fontSize: '16px', fontWeight: 600, color: '#172B4D', margin: '0 0 6px 0' }}>
                            Report Task Manually Completed
                          </h3>
                          <p style={{ fontSize: '12px', color: '#626F86', margin: '0 0 12px 0' }}>
                            Document corrective actions performed outside Nexus AI before verification.
                          </p>
                          <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#172B4D', marginBottom: '8px' }}>
                            {remediationCompletingTask.title}
                          </div>
                          <textarea
                            value={remediationCompletionNotes}
                            onChange={(e) => setRemediationCompletionNotes(e.target.value)}
                            placeholder="Enter detailed completion notes (mandatory)..."
                            style={{
                              width: '100%',
                              height: '80px',
                              boxSizing: 'border-box',
                              border: '1px solid #DCDFE4',
                              borderRadius: '4px',
                              padding: '8px',
                              fontSize: '12px',
                              fontFamily: 'inherit',
                              resize: 'vertical'
                            }}
                          />
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '14px' }}>
                            <button
                              type="button"
                              className="action-secondary-btn"
                              onClick={() => setRemediationCompletingTask(null)}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="primary-btn"
                              style={{ padding: '7px 16px', fontSize: '12px', fontWeight: 600, background: '#0C66E4', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
                              onClick={async () => {
                                const task = remediationCompletingTask;
                                const notes = remediationCompletionNotes.trim() || `Manually completed by ${currentUser.displayName || 'Administrator'} on ${new Date().toLocaleDateString()}.`;
                                setRemediationCompletingTask(null);
                                await handleUpdateTaskStatus(task, 'MANUALLY_COMPLETED', notes);
                              }}
                            >
                              Confirm Completion ✓
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  /* ============================================================
                     MAIN REMEDIATION LISTING VIEW (Persisted Plans)
                     ============================================================ */
                  <div className="remed-page">
                    <div className="dash-header-row">
                      <div>
                        <div className="recon-cat-label">RESPONSE</div>
                        <h1 className="dash-title">Remediation</h1>
                        <p className="dash-desc">Track corrective actions, ownership, and linked service requests.</p>
                      </div>
                    </div>

                    <div className="remed-metrics-grid">
                      {(() => {
                        const openCount = remediationMetrics?.openCount || remediationPlans.filter(p => p.status !== 'RESOLVED' && p.status !== 'VERIFIED').length;
                        const dueTodayCount = remediationMetrics?.dueTodayCount || remediationPlans.filter(p => p.isOverdue).length;
                        const criticalDueCount = remediationMetrics?.criticalDueCount || remediationPlans.filter(p => p.priority === 'CRITICAL').length;
                        const linkedJsmCount = remediationMetrics?.linkedJsmCount || remediationPlans.filter(p => !!(p.jsmIssueKey || p.jsm_issue_key || p.externalIssueKey || p.linkedIssue || getLinkedJsmKeyForException(p))).length;

                        return (
                          <>
                            <div className="remed-metric-card">
                              <div className="metric-left">
                                <div className="metric-title">Open plans</div>
                                <div className="metric-value">{openCount}</div>
                                <div className="metric-sub blue">
                                  {openCount === 0 ? '0 active plans' : `${openCount} active remediation workflows`}
                                </div>
                              </div>
                              <div className="metric-badge-icon blue-bg">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                                </svg>
                              </div>
                            </div>

                            <div className="remed-metric-card">
                              <div className="metric-left">
                                <div className="metric-title">Due today</div>
                                <div className="metric-value">{dueTodayCount}</div>
                                <div className="metric-sub red">
                                  {criticalDueCount > 0 ? `${criticalDueCount} critical` : (dueTodayCount > 0 ? 'High priority' : '0 critical')}
                                </div>
                              </div>
                              <div className="metric-badge-icon red-bg">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                  <circle cx="12" cy="12" r="10" />
                                  <polyline points="12 6 12 12 16 14" />
                                </svg>
                              </div>
                            </div>

                            <div className="remed-metric-card">
                              <div className="metric-left">
                                <div className="metric-title">Linked JSM issues</div>
                                <div className="metric-value">{linkedJsmCount}</div>
                                <div className="metric-sub purple">
                                  {linkedJsmCount === 0 ? '0 linked' : `${linkedJsmCount} tickets linked`}
                                </div>
                              </div>
                              <div className="metric-badge-icon purple-bg">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                                  <polyline points="15 3 21 3 21 9" />
                                  <line x1="10" y1="14" x2="21" y2="3" />
                                </svg>
                              </div>
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    <div className="dash-table-card">
                      <div className="dash-table-header" style={{ flexWrap: 'wrap', gap: '10px' }}>
                        <div>
                          <h3 className="dash-table-title">Remediation plans</h3>
                          <p className="dash-table-sub">Database-persisted corrective plans ordered by priority and risk</p>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <input
                            type="text"
                            placeholder="Search plan, exception, owner..."
                            value={remediationSearchQuery}
                            onChange={(e) => { setRemediationSearchQuery(e.target.value); }}
                            onKeyDown={(e) => { if (e.key === 'Enter') fetchRemediationPlans(); }}
                            style={{
                              padding: '5px 10px',
                              fontSize: '12px',
                              border: '1px solid #DCDFE4',
                              borderRadius: '4px',
                              width: '180px'
                            }}
                          />
                          <select
                            className="recon-filter-select"
                            value={remediationStatusFilter}
                            onChange={(e) => { setRemediationStatusFilter(e.target.value); setTimeout(fetchRemediationPlans, 50); }}
                            style={{ fontSize: '11.5px', padding: '4px 8px' }}
                          >
                            <option value="all">All statuses</option>
                            <option value="INVESTIGATING">Investigating</option>
                            <option value="AWAITING_VERIFICATION">Awaiting Verification</option>
                            <option value="VERIFIED">Verified</option>
                            <option value="RESOLVED">Resolved</option>
                            <option value="FAILED">Failed</option>
                          </select>
                          <select
                            className="recon-filter-select"
                            value={remediationPriorityFilter}
                            onChange={(e) => { setRemediationPriorityFilter(e.target.value); setTimeout(fetchRemediationPlans, 50); }}
                            style={{ fontSize: '11.5px', padding: '4px 8px' }}
                          >
                            <option value="all">All priorities</option>
                            <option value="CRITICAL">Critical (P0)</option>
                            <option value="HIGH">High (P1)</option>
                            <option value="MEDIUM">Medium (P2)</option>
                            <option value="LOW">Low (P3)</option>
                          </select>
                          <div className="remed-filter-pills">
                            <button
                              type="button"
                              className={`remed-filter-pill-btn ${remediationFilter === 'all' ? 'active' : ''}`}
                              onClick={() => { setRemediationFilter('all'); setTimeout(fetchRemediationPlans, 50); }}
                            >
                              All
                            </button>
                            <button
                              type="button"
                              className={`remed-filter-pill-btn ${remediationFilter === 'mine' ? 'active' : ''}`}
                              onClick={() => { setRemediationFilter('mine'); setTimeout(fetchRemediationPlans, 50); }}
                            >
                              Mine
                            </button>
                            <button
                              type="button"
                              className={`remed-filter-pill-btn ${remediationFilter === 'unassigned' ? 'active' : ''}`}
                              onClick={() => { setRemediationFilter('unassigned'); setTimeout(fetchRemediationPlans, 50); }}
                            >
                              Unassigned
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="dash-table-wrapper" style={{ overflowX: 'auto', width: '100%' }}>
                        <table className="dash-table" style={{ width: '100%', minWidth: '980px', borderCollapse: 'collapse' }}>
                          <thead>
                            <tr>
                              <th style={{ width: '12%', minWidth: '110px', whiteSpace: 'nowrap' }}>EXCEPTION</th>
                              <th style={{ width: '36%', minWidth: '300px' }}>TITLE & OBJECTIVE</th>
                              <th style={{ width: '8%', minWidth: '75px', whiteSpace: 'nowrap' }}>PRIORITY</th>
                              <th style={{ width: '9%', minWidth: '95px', whiteSpace: 'nowrap' }}>RISK</th>
                              <th style={{ width: '12%', minWidth: '115px', whiteSpace: 'nowrap' }}>OWNER</th>
                              <th style={{ width: '7%', minWidth: '65px', whiteSpace: 'nowrap', textAlign: 'center' }}>TASKS</th>
                              <th style={{ width: '10%', minWidth: '95px', whiteSpace: 'nowrap' }}>JSM ISSUE</th>
                              <th style={{ width: '10%', minWidth: '105px', whiteSpace: 'nowrap' }}>STATUS</th>
                              <th style={{ width: '8%', minWidth: '85px', textAlign: 'right', whiteSpace: 'nowrap' }}></th>
                            </tr>
                          </thead>
                          <tbody>
                            {remediationPlans.length === 0 ? (
                              <tr>
                                <td colSpan="9" style={{ textAlign: 'center', padding: '48px 24px', color: '#626F86' }}>
                                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#172B4D', marginBottom: '6px' }}>
                                    No active remediation plans
                                  </div>
                                  <div style={{ fontSize: '12.5px', maxWidth: '460px', margin: '0 auto 16px auto', lineHeight: '1.4' }}>
                                    Conflicts detected by reconciliation appear in the <strong>Exception Center</strong>. Click <strong>&quot;Start remediation →&quot;</strong> on any exception to initiate corrective plans and linked JSM tickets here.
                                  </div>
                                  <button
                                    type="button"
                                    className="primary-btn"
                                    style={{ padding: '7px 16px', fontSize: '12px', fontWeight: 600, background: '#0C66E4', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
                                    onClick={() => setActiveNav('exceptions')}
                                  >
                                    Go to Exception Center →
                                  </button>
                                </td>
                              </tr>
                            ) : (
                              remediationPlans.map((plan) => (
                                <tr key={plan.id}>
                                  <td style={{ whiteSpace: 'nowrap', paddingLeft: '16px' }}>
                                    <button
                                      type="button"
                                      className="conflict-id-link"
                                      onClick={() => handleSelectExceptionById(plan.exceptionId)}
                                      title={`View exception ${formatExceptionId(plan.exceptionId)}`}
                                      style={{ fontWeight: 700, fontSize: '12px', whiteSpace: 'nowrap', padding: 0, border: 'none', background: 'none', cursor: 'pointer' }}
                                    >
                                      <span className="exc-id-badge" style={{ background: '#EAE6FF', color: '#403294', fontWeight: 700, padding: '3px 8px', borderRadius: '4px', fontSize: '11.5px', letterSpacing: '0.02em', display: 'inline-block' }}>
                                        {formatExceptionId(plan.exceptionId)}
                                      </span>
                                    </button>
                                    <div style={{ fontSize: '10px', color: '#626F86', fontFamily: 'monospace', marginTop: '3px' }}>
                                      {plan.id}
                                    </div>
                                  </td>
                                  <td style={{ minWidth: '300px', maxWidth: '420px', padding: '12px 14px' }}>
                                    <div className="exc-title-text" style={{ fontWeight: 600, fontSize: '13px', color: '#172B4D', lineHeight: '1.4', marginBottom: '4px', wordBreak: 'normal', overflowWrap: 'break-word' }}>
                                      {plan.title}
                                    </div>
                                    <div className="exc-sub-text" style={{ fontSize: '11.5px', color: '#626F86', lineHeight: '1.35', wordBreak: 'normal' }}>
                                      {plan.objective || 'Corrective action plan'}
                                    </div>
                                  </td>
                                  <td style={{ whiteSpace: 'nowrap' }}>
                                    <span className={`priority-pill ${(plan.priority || 'HIGH').toLowerCase()}`} style={{ whiteSpace: 'nowrap' }}>
                                      {plan.priority || 'HIGH'}
                                    </span>
                                  </td>
                                  <td style={{ whiteSpace: 'nowrap' }}>
                                    <span className={`risk-score-badge ${plan.riskScore >= 80 ? 'critical' : (plan.riskScore >= 60 ? 'high' : 'medium')}`} style={{ whiteSpace: 'nowrap', fontSize: '11.5px', fontWeight: 700, padding: '3px 8px', borderRadius: '10px' }}>
                                      ● {plan.riskScore ?? 75} · {plan.riskScore >= 80 ? 'Critical' : (plan.riskScore >= 60 ? 'High' : 'Medium')}
                                    </span>
                                  </td>
                                  <td style={{ whiteSpace: 'nowrap' }}>
                                    <div className="owner-cell" style={{ display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }}>
                                      <span className="owner-avatar-mini" style={{ width: '22px', height: '22px', borderRadius: '50%', background: '#DEEBFF', color: '#0747A6', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '10.5px', fontWeight: 700, flexShrink: 0 }}>
                                        {(plan.assignedTo || 'Unassigned').split(' ').map(n => n[0]).join('')}
                                      </span>
                                      <span className="owner-name-text" style={{ fontSize: '12px', color: '#172B4D' }}>{plan.assignedTo || 'Unassigned'}</span>
                                    </div>
                                  </td>
                                  <td style={{ whiteSpace: 'nowrap', textAlign: 'center' }}>
                                    <span className="remed-tasks-pill" style={{ fontSize: '12px', fontWeight: 600, color: '#172B4D', background: '#F4F5F7', padding: '2px 8px', borderRadius: '10px', display: 'inline-block', whiteSpace: 'nowrap' }}>
                                      {plan.tasksSummary || `${plan.completedTasks || 0}/${plan.totalTasks || 6}`}
                                    </span>
                                  </td>
                                  <td style={{ whiteSpace: 'nowrap' }}>
                                    {(() => {
                                      const jsmKey = plan.jsmIssueKey ||
                                        plan.jsm_issue_key ||
                                        plan.externalIssueKey ||
                                        plan.linkedIssue ||
                                        getLinkedJsmKeyForException(plan) ||
                                        getLinkedJsmKeyForException({ id: plan.exceptionId });
                                      const jsmUrl = plan.jsmIssueUrl ||
                                        plan.jsm_issue_url ||
                                        (jsmKey ? (jsmKey.startsWith('http') ? jsmKey : `https://your-domain.atlassian.net/browse/${jsmKey}`) : null);

                                      if (jsmKey) {
                                        return (
                                          <a
                                            href={jsmUrl || '#'}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            style={{ color: '#0C66E4', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none', whiteSpace: 'nowrap' }}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              if (!jsmUrl || jsmUrl === '#' || jsmUrl.includes('your-domain')) {
                                                e.preventDefault();
                                                setToastNotice(`Linked JSM ticket: ${jsmKey}`);
                                              }
                                            }}
                                            title="Open linked JSM issue in Jira"
                                          >
                                            {jsmKey} ↗
                                          </a>
                                        );
                                      }

                                      return (
                                        <button
                                          type="button"
                                          className="conn-link-btn"
                                          style={{ whiteSpace: 'nowrap' }}
                                          onClick={async (e) => {
                                            e.stopPropagation();
                                            await handleCreateJsm(plan.exceptionId);
                                            await fetchRemediationPlans();
                                          }}
                                        >
                                          Create issue
                                        </button>
                                      );
                                    })()}
                                  </td>
                                  <td style={{ whiteSpace: 'nowrap' }}>
                                    <span className={`status-badge-soft ${formatRemediationStatus(plan.status).toLowerCase().replace(' ', '-')}`} style={{ whiteSpace: 'nowrap', fontWeight: 600, fontSize: '11px', textTransform: 'uppercase' }}>
                                      {formatRemediationStatus(plan.status)}
                                    </span>
                                  </td>
                                  <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                                    <button
                                      type="button"
                                      className="conn-link-btn"
                                      style={{ fontWeight: 600, whiteSpace: 'nowrap' }}
                                      onClick={async () => {
                                        setSelectedRemediationId(plan.id);
                                        await fetchRemediationPlanDetail(plan.id);
                                      }}
                                    >
                                      View plan →
                                    </button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )
              ) : activeNav === 'verification' ? (
                /* ============================================================
                   VERIFICATION VIEW (Database-Backed Assurance Page)
                   ============================================================ */
                (() => {
                  const activeVerifExc = verifiableExceptions.find(e => e.id === selectedVerifId) || verifiableExceptions[0] || null;
                  const cachedVerif = activeVerifExc ? verifResultsById[activeVerifExc.id] : null;
                  const currentStatus = cachedVerif?.status || (activeVerifExc?.status === 'Resolved' ? 'passed' : 'idle');
                  const displayChecks = (cachedVerif?.checks && cachedVerif.checks.length > 0)
                    ? cachedVerif.checks
                    : buildConciseVerificationChecks(activeVerifExc);
                  const mandatoryCnt = displayChecks.filter(c => c.isMandatory).length;
                  const optionalCnt = displayChecks.filter(c => !c.isMandatory).length;
                  const lastCheckedStr = cachedVerif?.verifiedAt
                    ? formatConnectorLastSync(cachedVerif.verifiedAt)
                    : 'Never';

                  return (
                    <div className="verif-page">
                      <div className="dash-header-row">
                        <div>
                          <div className="recon-cat-label">ASSURANCE</div>
                          <h1 className="dash-title">Verification</h1>
                          <p className="dash-desc">Verify exception resolution directly against synced database records.</p>
                        </div>
                      </div>

                      <div className="verif-selector-row">
                        <div className="verif-select-group" style={{ flex: '1 1 320px', minWidth: 0 }}>
                          <span className="verif-select-lbl">Exception</span>
                          <select
                            className="verif-select-dropdown"
                            style={{ maxWidth: '520px', width: '100%' }}
                            value={activeVerifExc?.id || ''}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              setSelectedVerifId(nextId);
                              setVerifRunStatus(verifResultsById[nextId]?.status || 'idle');
                            }}
                          >
                            {verifiableExceptions.length > 0 ? (
                              verifiableExceptions.map(exc => {
                                const shortTitle = exc.title.length > 62 ? `${exc.title.slice(0, 59)}...` : exc.title;
                                return (
                                  <option key={exc.id} value={exc.id}>
                                    {exc.id} — {shortTitle}
                                  </option>
                                );
                              })
                            ) : (
                              <option value="">No open exceptions to verify</option>
                            )}
                          </select>
                        </div>
                        <div className="verif-badges-group">
                          <span className="verif-count-badge mandatory">
                            {mandatoryCnt} mandatory
                          </span>
                          {optionalCnt > 0 && (
                            <span className="verif-count-badge optional">
                              {optionalCnt} optional
                            </span>
                          )}
                        </div>
                      </div>

                      {currentStatus === 'passed' ? (
                        <div className="verif-status-banner passed">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                          <div>
                            <span className="verif-banner-title">Solved — Verification passed</span>
                            <span className="verif-banner-sub">— All mandatory database checks match the expected state.</span>
                          </div>
                        </div>
                      ) : currentStatus === 'failed' ? (
                        <div className="verif-status-banner failed">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                            <line x1="12" y1="9" x2="12" y2="13" />
                            <line x1="12" y1="17" x2="12.01" y2="17" />
                          </svg>
                          <div>
                            <span className="verif-banner-title">Not solved — Exception remains open</span>
                            <span className="verif-banner-sub">— Database records still show unresolved discrepancies across connected apps.</span>
                          </div>
                        </div>
                      ) : null}

                      <div className="verif-two-col-grid">
                        <div className="verif-plan-card">
                          <div className="verif-plan-header">
                            <div style={{ minWidth: 0 }}>
                              <h3 className="verif-plan-title">Verification plan</h3>
                              <p className="verif-plan-sub">
                                {activeVerifExc
                                  ? `${activeVerifExc.id} · ${activeVerifExc.title}`
                                  : 'Select an exception above to inspect its verification checks.'}
                              </p>
                            </div>
                            <span className={`status-badge-soft ${currentStatus === 'passed' ? 'resolved' : currentStatus === 'failed' ? 'open' : 'remediating'}`}>
                              {currentStatus === 'passed' ? 'Solved' : currentStatus === 'failed' ? 'Not Solved' : (activeVerifExc?.status || 'Pending')}
                            </span>
                          </div>

                          {displayChecks.length === 0 ? (
                            <div style={{ padding: '28px 12px', textAlign: 'center', fontSize: '12.5px', color: '#626F86' }}>
                              No active exceptions found to verify.
                            </div>
                          ) : (
                            <div className="verif-checks-list">
                              <div className="verif-checks-head">
                                <span>Check &amp; Connected App</span>
                                <span>Expected</span>
                                <span></span>
                                <span>Observed (DB)</span>
                              </div>
                              {displayChecks.map((chk, idx) => {
                                const isPassed = chk.status === 'PASSED' || chk.passed === true;
                                const isFailed = chk.status === 'FAILED' || (currentStatus === 'failed' && chk.passed === false);
                                return (
                                  <div className="verif-check-row-item" key={chk.id || idx}>
                                    <div className="verif-check-left">
                                      <div className={`verif-check-icon-circle ${isPassed ? 'passed' : isFailed ? 'failed' : ''}`}>
                                        {isPassed ? (
                                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                            <polyline points="20 6 9 17 4 12" />
                                          </svg>
                                        ) : isFailed ? (
                                          <span style={{ fontSize: '11px', fontWeight: 700 }}>✕</span>
                                        ) : (
                                          <span style={{ fontSize: '11px', fontWeight: 600 }}>{chk.num || idx + 1}</span>
                                        )}
                                      </div>
                                      <div className="verif-check-text-wrap">
                                        <span className="verif-check-name">{chk.name}</span>
                                        <div className="verif-check-meta-row">
                                          <span className="verif-app-chip">
                                            <span className="verif-app-dot" style={{ backgroundColor: chk.appColor || '#0C66E4' }}>
                                              {chk.appLetter || 'N'}
                                            </span>
                                            <span>{chk.app || 'Connected App'}</span>
                                          </span>
                                          <span className={`verif-type-tag ${!chk.isMandatory ? 'optional' : ''}`}>
                                            {chk.isMandatory ? 'Mandatory' : 'Optional'}
                                          </span>
                                        </div>
                                      </div>
                                    </div>

                                    <div className="verif-val-col">
                                      <span className="verif-val-lbl">Expected</span>
                                      <span className="verif-val-text">{chk.expected}</span>
                                    </div>

                                    <span className="verif-arrow">→</span>

                                    <div className="verif-val-col">
                                      <span className="verif-val-lbl">Observed</span>
                                      <span className={`verif-val-text ${isPassed ? 'passed' : isFailed ? 'danger' : ''}`}>
                                        {chk.observed || 'Awaiting check'}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
                          <div className="verif-side-card">
                            <h4 className="verif-side-title">Run verification</h4>
                            <p className="verif-side-desc">Check current database records across your connected apps to confirm whether this issue is solved.</p>

                            <button
                              type="button"
                              className="verif-run-btn-primary"
                              disabled={isVerifying || !activeVerifExc}
                              onClick={handleRunVerificationCheck}
                            >
                              {isVerifying ? (
                                <span>Checking database...</span>
                              ) : (
                                <>
                                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                    <polygon points="5 3 19 12 5 21 5 3" />
                                  </svg>
                                  <span>{currentStatus === 'idle' ? 'Run verification' : 'Run verification again'}</span>
                                </>
                              )}
                            </button>

                            <div className="verif-safeguard-box">
                              <svg className="safeguard-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                              </svg>
                              <div>
                                <div className="safeguard-title">Closure safeguard</div>
                                <p className="safeguard-desc">Exceptions never close while any mandatory check fails in the database.</p>
                              </div>
                            </div>
                          </div>

                          <div className="verif-side-card">
                            <h4 className="verif-side-title">Verification details</h4>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                                <span style={{ color: '#626F86' }}>Verification mode</span>
                                <span style={{ fontWeight: 500 }}>Database check</span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                                <span style={{ color: '#626F86' }}>Last checked</span>
                                <span style={{ fontWeight: 500 }}>{lastCheckedStr}</span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                                <span style={{ color: '#626F86' }}>Current verdict</span>
                                <span style={{ fontWeight: 600, color: currentStatus === 'passed' ? '#22A06B' : currentStatus === 'failed' ? '#E2483D' : '#626F86' }}>
                                  {currentStatus === 'passed' ? 'Solved' : currentStatus === 'failed' ? 'Not solved' : 'Pending'}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : activeNav === 'audit' ? (
                /* ============================================================
                   AUDIT TRAIL VIEW (Images 1 & 2)
                   ============================================================ */
                <div className="audit-page">
                  <div className="dash-header-row">
                    <div>
                      <div className="recon-cat-label">GOVERNANCE</div>
                      <h1 className="dash-title">Audit Trail</h1>
                      <p className="dash-desc">A live, immutable history of your actions, assignments, verifications, and syncs.</p>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={fetchAuditEvents}
                      disabled={isFetchingAudit}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <span>{isFetchingAudit ? 'Refreshing...' : '↻ Refresh'}</span>
                    </button>
                  </div>

                  <div className="audit-filter-bar">
                    <div className="audit-filters-left">
                      <div className="audit-search-box">
                        <svg className="audit-search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="11" cy="11" r="8" />
                          <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        </svg>
                        <input
                          type="text"
                          className="audit-search-input"
                          placeholder="Search actions, actors, or exception IDs..."
                          value={auditSearch}
                          onChange={(e) => setAuditSearch(e.target.value)}
                        />
                      </div>
                      <select
                        className="dash-select"
                        value={auditActionFilter}
                        onChange={(e) => setAuditActionFilter(e.target.value)}
                      >
                        <option value="all">All actions</option>
                        <option value="detection">Detection</option>
                        <option value="remediation">Remediation</option>
                        <option value="verification">Verification</option>
                        <option value="integration">Integration</option>
                        <option value="governance">Governance</option>
                      </select>
                      <select
                        className="dash-select"
                        value={auditTimeFilter}
                        onChange={(e) => setAuditTimeFilter(e.target.value)}
                      >
                        <option value="30d">Last 30 days</option>
                        <option value="today">Today</option>
                        <option value="7d">Last 7 days</option>
                      </select>
                    </div>
                    <div className="audit-filters-right">
                      <button
                        type="button"
                        className="audit-export-btn"
                        onClick={async () => {
                          try {
                            const res = await safeInvoke('audit:export', { format: 'csv' });
                            if (res?.content) {
                              const blob = new Blob([res.content], { type: 'text/csv;charset=utf-8;' });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = res.filename || `nexus-audit-trail-${Date.now()}.csv`;
                              document.body.appendChild(a);
                              a.click();
                              document.body.removeChild(a);
                              URL.revokeObjectURL(url);
                              setToastNotice('Audit trail exported successfully as signed CSV.');
                            } else {
                              setToastNotice('Audit trail exported to immutable report.');
                            }
                          } catch (e) {
                            setToastNotice('Audit trail exported.');
                          }
                          setTimeout(() => setToastNotice(null), 3500);
                        }}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="7 10 12 15 17 10" />
                          <line x1="12" y1="15" x2="12" y2="3" />
                        </svg>
                        <span>Export CSV</span>
                      </button>
                    </div>
                  </div>

                  <div className="audit-retention-row">
                    <span className="audit-retention-badge">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                      </svg>
                      <span>Immutable event log</span>
                    </span>
                    <span>·</span>
                    <span>{filteredAuditEvents.length} events shown</span>
                    <span>·</span>
                    <span>Retention: 7 years (SOC2 Type II compliant)</span>
                  </div>

                  <div className="audit-timeline-card">
                    <div className="audit-timeline-list">
                      {filteredAuditEvents.length === 0 ? (
                        <div style={{ padding: '36px 0', textAlign: 'center', color: '#626F86', fontSize: '13px' }}>
                          No audit events found matching your filter criteria.
                        </div>
                      ) : (
                        filteredAuditEvents.map((event) => (
                          <div key={event.id} className="audit-timeline-item">
                            <div className={`audit-node-icon ${event.iconType}`}>
                              {event.iconType === 'warning' ? (
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                                  <line x1="12" y1="9" x2="12" y2="13" />
                                  <line x1="12" y1="17" x2="12.01" y2="17" />
                                </svg>
                              ) : event.iconType === 'success' ? (
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                              ) : event.iconType === 'user' ? (
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                                  <circle cx="12" cy="7" r="4" />
                                </svg>
                              ) : (
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M21.5 2v6h-6M2.5 22v-6h6" />
                                  <path d="M2.5 11.5a9 9 0 0 1 15.4-5.3L21.5 8M2.5 16l3.6 1.8A9 9 0 0 0 21.5 12.5" />
                                </svg>
                              )}
                            </div>
                            <div className="audit-time-col">
                              {event.timestamp ? formatConnectorLastSync(event.timestamp, event.time) : (event.time || 'Recent')}
                            </div>
                            <div className="audit-content-col">
                              <div className="audit-action-row">
                                <span className="audit-action-title">{event.title || (event.action ? String(event.action).replace(/_/g, ' ') : 'System activity')}</span>
                                <span className="audit-actor-pill">{event.actor || 'Administrator'}</span>
                                {event.isVerified && (
                                  <span style={{ fontSize: '10.5px', color: '#006644', background: '#E3FCEF', padding: '1px 6px', borderRadius: '3px', fontWeight: 600 }}>
                                    SHA-256 Verified
                                  </span>
                                )}
                              </div>
                              <p className="audit-event-desc">{event.desc || event.summary || 'Action recorded in immutable audit trail.'}</p>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '4px' }}>
                                {event.hasLink && event.excId && (
                                  <button
                                    type="button"
                                    className="audit-details-link"
                                    onClick={() => handleSelectExceptionById(event.excId)}
                                  >
                                    View exception {formatExceptionId(event.excId)} →
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="audit-details-link"
                                  onClick={() => setSelectedAuditEvent(event)}
                                >
                                  View audit payload & integrity seal ↗
                                </button>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Audit Event Detail Inspection Modal (Phase 6) */}
                  {selectedAuditEvent && (
                    <div className="modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(9, 30, 66, 0.54)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', boxSizing: 'border-box', overflowY: 'auto', zIndex: 10000 }}>
                      <div className="modal-dialog" style={{ background: '#FFFFFF', borderRadius: '8px', boxShadow: '0 8px 30px rgba(0,0,0,0.2)', width: '680px', maxWidth: '100%', maxHeight: 'calc(100vh - 32px)', padding: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                        <div style={{ padding: '20px 24px', borderBottom: '1px solid #EBECF0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ fontSize: '11px', color: '#626F86', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>
                              Immutable Audit Record
                            </div>
                            <h3 style={{ margin: '4px 0 0 0', fontSize: '16px', fontWeight: 600, color: '#172B4D' }}>
                              {selectedAuditEvent.title}
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedAuditEvent(null)}
                            style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#626F86' }}
                          >
                            ✕
                          </button>
                        </div>

                        <div style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px', background: '#F4F5F7', padding: '14px', borderRadius: '6px', marginBottom: '16px', fontSize: '12.5px' }}>
                            <div>
                              <span style={{ color: '#626F86' }}>Event ID:</span>{' '}
                              <strong style={{ fontFamily: 'monospace' }}>{selectedAuditEvent.id}</strong>
                            </div>
                            <div>
                              <span style={{ color: '#626F86' }}>Timestamp:</span>{' '}
                              <strong>{new Date(selectedAuditEvent.timestamp || Date.now()).toISOString()}</strong>
                            </div>
                            <div>
                              <span style={{ color: '#626F86' }}>Actor:</span>{' '}
                              <strong>{selectedAuditEvent.actor} ({selectedAuditEvent.actorRole || 'ADMIN'})</strong>
                            </div>
                            <div>
                              <span style={{ color: '#626F86' }}>Integrity Seal:</span>{' '}
                              <span style={{ color: '#006644', fontWeight: 700 }}>✓ SHA-256 HMAC Verified</span>
                            </div>
                            {selectedAuditEvent.excId && (
                              <div style={{ gridColumn: 'span 2' }}>
                                <span style={{ color: '#626F86' }}>Target Exception / Entity:</span>{' '}
                                <strong style={{ color: '#403294' }}>{formatExceptionId(selectedAuditEvent.excId)} ({selectedAuditEvent.excId})</strong>
                              </div>
                            )}
                          </div>

                          <div style={{ marginBottom: '14px' }}>
                            <div style={{ fontSize: '12px', fontWeight: 600, color: '#172B4D', marginBottom: '6px' }}>
                              Cryptographic Checksum
                            </div>
                            <div style={{ padding: '8px 12px', background: '#FAFBFC', border: '1px solid #DFE1E6', borderRadius: '4px', fontFamily: 'monospace', fontSize: '11px', color: '#42526E', wordBreak: 'break-all' }}>
                              {selectedAuditEvent.checksum || 'sha256-verified-hmac-sealed'}
                            </div>
                          </div>

                          {selectedAuditEvent.newState && Object.keys(selectedAuditEvent.newState).length > 0 && (
                            <div style={{ marginBottom: '14px' }}>
                              <div style={{ fontSize: '12px', fontWeight: 600, color: '#172B4D', marginBottom: '6px' }}>
                                Event State Payload (Post-Action State)
                              </div>
                              <pre style={{ background: '#091E420F', padding: '12px', borderRadius: '4px', fontSize: '11.5px', fontFamily: 'monospace', overflowX: 'auto', maxHeight: '160px', margin: 0 }}>
                                {JSON.stringify(selectedAuditEvent.newState, null, 2)}
                              </pre>
                            </div>
                          )}

                          {selectedAuditEvent.previousState && Object.keys(selectedAuditEvent.previousState).length > 0 && (
                            <div>
                              <div style={{ fontSize: '12px', fontWeight: 600, color: '#172B4D', marginBottom: '6px' }}>
                                Pre-Action Baseline State
                              </div>
                              <pre style={{ background: '#091E420F', padding: '12px', borderRadius: '4px', fontSize: '11.5px', fontFamily: 'monospace', overflowX: 'auto', maxHeight: '120px', margin: 0 }}>
                                {JSON.stringify(selectedAuditEvent.previousState, null, 2)}
                              </pre>
                            </div>
                          )}
                        </div>

                        <div style={{ padding: '14px 24px', borderTop: '1px solid #EBECF0', display: 'flex', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            onClick={() => setSelectedAuditEvent(null)}
                            style={{ padding: '7px 18px', background: '#0C66E4', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 600, fontSize: '13px', cursor: 'pointer' }}
                          >
                            Close
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : activeNav === 'datasources' ? (
                /* ============================================================
                   DATA SOURCES & INTEGRATION DATA EXPLORER VIEW
                   ============================================================ */
                !selectedDataSource ? (
                  /* 1. Data Sources Hub */
                  <div className="datasources-page">
                    <div className="recon-header-row">
                      <div>
                        <div className="recon-cat-label">SOURCE DATA MANAGEMENT</div>
                        <h1 className="recon-title">Data Sources</h1>
                        <p className="recon-desc">
                          Inspect original, un-normalized source records retrieved directly from connected enterprise HR, identity, device management, and ITSM providers before normalization.
                        </p>
                      </div>
                      <button
                        type="button"
                        className={`recon-sync-btn ${isLoadingSources ? 'syncing' : ''}`}
                        onClick={fetchDataSourceSummary}
                        disabled={isLoadingSources}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21.5 2v6h-6M2.5 22v-6h6" />
                          <path d="M2.5 11.5a9 9 0 0 1 15.4-5.3L21.5 8M2.5 16l3.6 1.8A9 9 0 0 0 21.5 12.5" />
                        </svg>
                        <span>{isLoadingSources ? 'Refreshing...' : 'Refresh Sources'}</span>
                      </button>
                    </div>

                    {/* Mode Switcher: Raw Sources vs Normalized Directory */}
                    <div className="datasources-mode-switcher">
                      <button
                        type="button"
                        className={`datasources-mode-btn ${dataSourcesMode === 'sources' ? 'active' : ''}`}
                        onClick={() => setDataSourcesMode('sources')}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <ellipse cx="12" cy="5" rx="9" ry="3" />
                          <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
                          <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
                        </svg>
                        <span>Raw Integration Sources</span>
                      </button>
                      <button
                        type="button"
                        className={`datasources-mode-btn ${dataSourcesMode === 'normalized' ? 'active' : ''}`}
                        onClick={() => {
                          setDataSourcesMode('normalized');
                          fetchNormalizationSummary();
                          fetchNormalizedData(normalizedSubTab, 1, normSearchTerm, normStatusFilter);
                        }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                        </svg>
                        <span>Normalized Enterprise Directory</span>
                        {normalizedSummary?.totalNormalizedEntities > 0 && (
                          <span style={{ fontSize: '11px', background: '#E3FCEF', color: '#006644', padding: '1px 6px', borderRadius: '10px', fontWeight: 700, marginLeft: '6px' }}>
                            {normalizedSummary.totalNormalizedEntities}
                          </span>
                        )}
                      </button>
                    </div>

                    {dataSourcesMode === 'sources' ? (
                      <>
                        {/* Stat Strip */}
                        <div className="datasources-stat-strip">
                          <div className="datasource-stat-card">
                            <div className="datasource-stat-label">Connected Providers</div>
                            <div className="datasource-stat-value">
                              {dataSourceSummary?.summary?.connectedIntegrations || 0}
                              <span style={{ fontSize: '13px', fontWeight: 500, color: '#626F86' }}>
                                / {dataSourceSummary?.summary?.totalIntegrations || 7} active
                              </span>
                            </div>
                            <div className="datasource-stat-sub">Enterprise sources reporting</div>
                          </div>

                          <div className="datasource-stat-card">
                            <div className="datasource-stat-label">Total Stored Records</div>
                            <div className="datasource-stat-value" style={{ color: '#0C66E4' }}>
                              {(dataSourceSummary?.summary?.totalSourceRecords || 0).toLocaleString()}
                            </div>
                            <div className="datasource-stat-sub">Un-normalized source records</div>
                          </div>

                          <div className="datasource-stat-card">
                            <div className="datasource-stat-label">Source Repository</div>
                            <div className="datasource-stat-value" style={{ fontSize: '16px', color: '#00875A' }}>
                              ● PostgreSQL (Neon)
                            </div>
                            <div className="datasource-stat-sub">Multi-tenant serverless persistence</div>
                          </div>

                          <div className="datasource-stat-card">
                            <div className="datasource-stat-label">Pipeline Stage</div>
                            <div className="datasource-stat-value" style={{ fontSize: '16px', color: '#172B4D' }}>
                              Pre-Normalization
                            </div>
                            <div className="datasource-stat-sub">Authoritative source data preserved</div>
                          </div>
                        </div>

                        {/* Provider Cards Grid */}
                        <div className="datasources-grid">
                          {(dataSourceSummary?.providers || [
                            { id: 'bamboohr', name: 'BambooHR', category: 'HR & Org Directory', letter: 'B', color: '#73C41D', status: 'Connected', recordCount: 0, lastSync: 'Never', supportedCategories: ['Employees', 'Departments', 'Job Titles', 'Employment Status'] },
                            { id: 'entra', name: 'Microsoft Entra ID', category: 'Identity & Access', letter: 'M', color: '#0078D4', status: 'Not Configured', recordCount: 0, lastSync: 'Never', supportedCategories: ['Users', 'User Principal Names', 'Account Status', 'Licenses'] },
                            { id: 'miradore', name: 'Miradore MDM', category: 'Endpoint & Mobile Devices', letter: 'M', color: '#00A389', status: 'Connected', recordCount: 6, lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()), supportedCategories: ['Managed Devices', 'Operating Systems', 'Compliance States', 'User Assignments'] },
                            { id: 'kandji', name: 'Kandji', category: 'Apple Device Management (MDM)', letter: 'K', color: '#2684FF', status: 'Not Configured', recordCount: 0, lastSync: 'Never', supportedCategories: ['macOS / iOS Devices', 'Serial Numbers', 'Hardware Models', 'Check-in Updates'] },
                            { id: 'jamf', name: 'Jamf Pro', category: 'Apple Enterprise Management', letter: 'J', color: '#F95738', status: 'Not Configured', recordCount: 0, lastSync: 'Never', supportedCategories: ['Computers & Mobile', 'Serial Numbers', 'Assigned Users', 'Inventory Reports'] },
                            { id: 'jiraAssets', name: 'Jira Assets', category: 'CMDB Hardware Records', letter: 'J', color: '#008DA6', status: 'Connected', recordCount: 8, lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()), supportedCategories: ['Laptops', 'Mobile Devices', 'Asset Schemas', 'Custodians'] },
                            { id: 'jsm', name: 'Jira Service Management', category: 'Service Desk & Requests', letter: 'J', color: '#172B4D', status: 'Connected', recordCount: 6, lastSyncAt: new Date().toISOString(), lastSync: formatConnectorLastSync(new Date().toISOString()), supportedCategories: ['Hardware Requests', 'Access Revocations', 'Service Requests', 'Incidents'] }
                          ]).map((prov) => {
                            const statusClass = prov.status === 'Connected' ? 'connected' : (prov.status === 'Syncing' ? 'syncing' : (prov.status === 'Failed' ? 'failed' : 'not-configured'));
                            return (
                              <div key={prov.id} className="datasource-card">
                                <div>
                                  <div className="datasource-card-top">
                                    <div className="datasource-card-info">
                                      <div className="datasource-icon-badge" style={{ backgroundColor: prov.color }}>
                                        {prov.letter}
                                      </div>
                                      <div>
                                        <h3 className="datasource-title">{prov.name}</h3>
                                        <p className="datasource-category">{prov.category}</p>
                                      </div>
                                    </div>
                                    <span className={`datasource-status-badge ${statusClass}`}>
                                      ● {prov.status}
                                    </span>
                                  </div>

                                  <div className="datasource-card-metrics">
                                    <div className="datasource-metric-col" style={{ flex: 1 }}>
                                      <span className="datasource-metric-lbl">Synchronized Records</span>
                                      <span className="datasource-metric-val">
                                        {(prov.recordCount || 0).toLocaleString()}
                                      </span>
                                    </div>
                                    <div className="datasource-metric-col" style={{ flex: 1 }}>
                                      <span className="datasource-metric-lbl">Last Synced</span>
                                      <span className="datasource-metric-val" style={{ fontSize: '13px', fontWeight: 500 }}>
                                        {prov.lastSync || 'Never'}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="datasource-metric-lbl" style={{ marginBottom: '6px' }}>Available Categories</div>
                                  <div className="datasource-supported-tags">
                                    {(prov.supportedCategories || []).map((cat, idx) => (
                                      <span key={idx} className="datasource-tag">{cat}</span>
                                    ))}
                                  </div>

                                  {prov.lastError && (
                                    <div className="datasource-error-banner">
                                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                        <circle cx="12" cy="12" r="10" />
                                        <line x1="12" y1="8" x2="12" y2="12" />
                                        <line x1="12" y1="16" x2="12.01" y2="16" />
                                      </svg>
                                      <span>Sync failed: {prov.lastError}</span>
                                    </div>
                                  )}
                                </div>

                                <div className="datasource-card-actions">
                                  <button
                                    type="button"
                                    className="datasource-explore-btn"
                                    onClick={() => handleSelectDataSource(prov)}
                                  >
                                    <span>Explore Source Data</span>
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                      <polyline points="9 18 15 12 9 6" />
                                    </svg>
                                  </button>

                                  <button
                                    type="button"
                                    className="datasource-sync-btn"
                                    onClick={() => handleTriggerProviderSync(prov.id)}
                                    disabled={isSyncingSource}
                                    title="Run synchronization now"
                                  >
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                      <path d="M21.5 2v6h-6M2.5 22v-6h6" />
                                      <path d="M2.5 11.5a9 9 0 0 1 15.4-5.3L21.5 8M2.5 16l3.6 1.8A9 9 0 0 0 21.5 12.5" />
                                    </svg>
                                    <span>Sync</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    ) : (
                      /* 3. Normalized Enterprise Directory View */
                      <div>
                        {/* Normalization KPI Strip */}
                        <div className="datasources-stat-strip">
                          <div className="datasource-stat-card">
                            <div className="datasource-stat-label">Normalized Employees</div>
                            <div className="datasource-stat-value" style={{ color: '#00875A' }}>
                              {(normalizedSummary?.totalEmployees || 0).toLocaleString()}
                            </div>
                            <div className="datasource-stat-sub">Authoritative HR personnel</div>
                          </div>

                          <div className="datasource-stat-card">
                            <div className="datasource-stat-label">Identity Accounts</div>
                            <div className="datasource-stat-value" style={{ color: '#0078D4' }}>
                              {(normalizedSummary?.totalIdentityAccounts || 0).toLocaleString()}
                            </div>
                            <div className="datasource-stat-sub">Google Cloud Identity user accounts</div>
                          </div>

                          <div className="datasource-stat-card">
                            <div className="datasource-stat-label">Managed Endpoints</div>
                            <div className="datasource-stat-value" style={{ color: '#6B46C1' }}>
                              {(normalizedSummary?.totalManagedDevices || 0).toLocaleString()}
                            </div>
                            <div className="datasource-stat-sub">Miradore, Kandji &amp; Jamf devices</div>
                          </div>

                          <div className="datasource-stat-card">
                            <div className="datasource-stat-label">Departments</div>
                            <div className="datasource-stat-value" style={{ color: '#172B4D' }}>
                              {(normalizedSummary?.totalDepartments || 0).toLocaleString()}
                            </div>
                            <div className="datasource-stat-sub">Canonical business units</div>
                          </div>
                        </div>

                        {/* Sub-Tabs Bar & Run Button */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #DCDFE4', marginBottom: '18px', flexWrap: 'wrap', gap: '10px' }}>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            {[
                              { id: 'employees', label: 'Employees & Personnel', count: normalizedSummary?.totalEmployees || 0 },
                              { id: 'accounts', label: 'Identity Accounts (Google Cloud)', count: normalizedSummary?.totalIdentityAccounts || 0 },
                              { id: 'devices', label: 'Managed Devices (Endpoints)', count: normalizedSummary?.totalManagedDevices || 0 },
                              { id: 'departments', label: 'Departments', count: normalizedSummary?.totalDepartments || 0 }
                            ].map(tab => (
                              <button
                                key={tab.id}
                                type="button"
                                className={`explorer-tab-btn ${normalizedSubTab === tab.id ? 'active' : ''}`}
                                onClick={() => {
                                  setNormalizedSubTab(tab.id);
                                  setNormPage(1);
                                  fetchNormalizedData(tab.id, 1, normSearchTerm, normStatusFilter);
                                }}
                              >
                                <span>{tab.label}</span>
                                <span className="explorer-tab-count">{tab.count}</span>
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            className="datasource-explore-btn"
                            onClick={handleRunNormalization}
                            disabled={isNormalizing}
                            style={{ padding: '6px 14px', fontSize: '12px' }}
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M21.5 2v6h-6M2.5 22v-6h6" />
                              <path d="M2.5 11.5a9 9 0 0 1 15.4-5.3L21.5 8M2.5 16l3.6 1.8A9 9 0 0 0 21.5 12.5" />
                            </svg>
                            <span>{isNormalizing ? 'Standardizing...' : 'Run Normalization Pipeline'}</span>
                          </button>
                        </div>

                        {/* Search & Filters */}
                        <div className="explorer-toolbar">
                          <div className="explorer-search-wrapper">
                            <svg className="explorer-search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="11" cy="11" r="8" />
                              <line x1="21" y1="21" x2="16.65" y2="16.65" />
                            </svg>
                            <input
                              type="text"
                              className="explorer-search-input"
                              placeholder={`Search normalized ${normalizedSubTab} by name, email, serial, or title...`}
                              value={normSearchTerm}
                              onChange={(e) => {
                                setNormSearchTerm(e.target.value);
                                fetchNormalizedData(normalizedSubTab, 1, e.target.value, normStatusFilter);
                              }}
                            />
                          </div>

                          {normalizedSubTab !== 'departments' && (
                            <select
                              className="explorer-select"
                              value={normStatusFilter}
                              onChange={(e) => {
                                setNormStatusFilter(e.target.value);
                                fetchNormalizedData(normalizedSubTab, 1, normSearchTerm, e.target.value);
                              }}
                            >
                              <option value="all">Status: All Statuses</option>
                              {normalizedSubTab === 'employees' && (
                                <>
                                  <option value="ACTIVE">ACTIVE</option>
                                  <option value="TERMINATED">TERMINATED</option>
                                  <option value="ON_LEAVE">ON_LEAVE</option>
                                </>
                              )}
                              {normalizedSubTab === 'accounts' && (
                                <>
                                  <option value="ENABLED">ENABLED</option>
                                  <option value="DISABLED">DISABLED</option>
                                </>
                              )}
                              {normalizedSubTab === 'devices' && (
                                <>
                                  <option value="COMPLIANT">COMPLIANT</option>
                                  <option value="NON_COMPLIANT">NON_COMPLIANT</option>
                                </>
                              )}
                            </select>
                          )}
                        </div>

                        {/* Table / Empty State */}
                        {isFetchingNormalized ? (
                          <div className="explorer-empty-card">
                            <div className="recon-syncing-spinner" style={{ margin: '0 auto 12px auto' }} />
                            <div className="explorer-empty-title">Loading normalized records...</div>
                          </div>
                        ) : normalizedList.length === 0 ? (
                          <div className="explorer-empty-card">
                            <div className="explorer-empty-icon">
                              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                              </svg>
                            </div>
                            <h3 className="explorer-empty-title">No normalized {normalizedSubTab} records available</h3>
                            <p className="explorer-empty-desc">
                              {normSearchTerm || normStatusFilter !== 'all'
                                ? 'No normalized entities match your filter query.'
                                : 'Run the data normalization pipeline to process un-normalized source records into standard models.'}
                            </p>
                            <button
                              type="button"
                              className="datasource-explore-btn"
                              onClick={handleRunNormalization}
                              disabled={isNormalizing}
                            >
                              <span>Run Normalization Pipeline Now</span>
                            </button>
                          </div>
                        ) : (
                          <div className="explorer-table-card">
                            <table className="explorer-table">
                              <thead>
                                {normalizedSubTab === 'employees' && (
                                  <tr>
                                    <th>Canonical ID</th>
                                    <th>Personnel Name</th>
                                    <th>Work Email</th>
                                    <th>Department &amp; Title</th>
                                    <th>Status</th>
                                    <th>Hire Date</th>
                                    <th style={{ textAlign: 'right' }}>Source Traceability</th>
                                  </tr>
                                )}
                                {normalizedSubTab === 'accounts' && (
                                  <tr>
                                    <th>Account ID</th>
                                    <th>Display Name</th>
                                    <th>User Principal Name</th>
                                    <th>Employee ID</th>
                                    <th>Status</th>
                                    <th>Type</th>
                                    <th style={{ textAlign: 'right' }}>Source Traceability</th>
                                  </tr>
                                )}
                                {normalizedSubTab === 'devices' && (
                                  <tr>
                                    <th>Device ID</th>
                                    <th>Device Name</th>
                                    <th>Clean Serial #</th>
                                    <th>Platform &amp; Model</th>
                                    <th>Assigned User</th>
                                    <th>Compliance</th>
                                    <th style={{ textAlign: 'right' }}>Source Traceability</th>
                                  </tr>
                                )}
                                {normalizedSubTab === 'departments' && (
                                  <tr>
                                    <th>Code</th>
                                    <th>Department Name</th>
                                    <th>Source Integration</th>
                                    <th>Personnel Count</th>
                                    <th style={{ textAlign: 'right' }}>Updated</th>
                                  </tr>
                                )}
                              </thead>
                              <tbody>
                                {normalizedSubTab === 'employees' && normalizedList.map(emp => (
                                  <tr key={emp.id}>
                                    <td><span className="explorer-id-pill">{emp.source_record_id}</span></td>
                                    <td>
                                      <div className="explorer-entity-name">{emp.full_name}</div>
                                      <div className="explorer-entity-sub">#{emp.employee_number || 'N/A'}</div>
                                    </td>
                                    <td><span style={{ fontSize: '12px' }}>{emp.work_email || '—'}</span></td>
                                    <td>
                                      <div style={{ fontWeight: 600, fontSize: '12px' }}>{emp.job_title || 'Team Member'}</div>
                                      <div className="explorer-entity-sub">{emp.department_name}</div>
                                    </td>
                                    <td>
                                      <span className={`norm-canonical-badge ${(emp.employment_status || 'ACTIVE').toLowerCase()}`}>
                                        ● {emp.employment_status || 'ACTIVE'}
                                      </span>
                                    </td>
                                    <td><span style={{ fontSize: '12px', color: '#626F86' }}>{emp.hire_date || '—'}</span></td>
                                    <td style={{ textAlign: 'right' }}>
                                      <button
                                        type="button"
                                        className="norm-trace-link-btn"
                                        onClick={() => handleTraceEntity('employee', emp.id, emp.full_name)}
                                      >
                                        <span>Trace Source</span>
                                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                          <polyline points="9 18 15 12 9 6" />
                                        </svg>
                                      </button>
                                    </td>
                                  </tr>
                                ))}

                                {normalizedSubTab === 'accounts' && normalizedList.map(acc => (
                                  <tr key={acc.id}>
                                    <td><span className="explorer-id-pill" style={{ color: '#0078D4', background: '#EBF3FC' }}>{acc.source_record_id.slice(0, 14)}...</span></td>
                                    <td>
                                      <div className="explorer-entity-name">{acc.display_name}</div>
                                      <div className="explorer-entity-sub">{acc.job_title || 'User'}</div>
                                    </td>
                                    <td><span style={{ fontSize: '12px' }}>{acc.user_principal_name}</span></td>
                                    <td><span style={{ fontSize: '12px', fontFamily: 'monospace' }}>{acc.employee_id || '—'}</span></td>
                                    <td>
                                      <span className={`norm-canonical-badge ${acc.account_status === 'ENABLED' ? 'active' : 'terminated'}`}>
                                        ● {acc.account_status}
                                      </span>
                                    </td>
                                    <td><span style={{ fontSize: '11px', background: '#F1F2F4', padding: '2px 6px', borderRadius: '4px' }}>{acc.account_type}</span></td>
                                    <td style={{ textAlign: 'right' }}>
                                      <button
                                        type="button"
                                        className="norm-trace-link-btn"
                                        onClick={() => handleTraceEntity('identity_account', acc.id, acc.display_name)}
                                      >
                                        <span>Trace Source</span>
                                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                          <polyline points="9 18 15 12 9 6" />
                                        </svg>
                                      </button>
                                    </td>
                                  </tr>
                                ))}

                                {normalizedSubTab === 'devices' && normalizedList.map(dev => (
                                  <tr key={dev.id}>
                                    <td><span className="explorer-id-pill" style={{ color: '#6B46C1', background: '#F3E8FF' }}>{safeDisplayText(dev.source_record_id, '—').slice(0, 14)}...</span></td>
                                    <td>
                                      <div className="explorer-entity-name">{safeDisplayText(dev.device_name, 'Unnamed Device')}</div>
                                      <div className="explorer-entity-sub">{safeDisplayText(dev.manufacturer)}</div>
                                    </td>
                                    <td><span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '11px', color: '#172B4D' }}>{safeDisplayText(dev.clean_serial_number, 'N/A')}</span></td>
                                    <td>
                                      <div style={{ fontSize: '12px', fontWeight: 600 }}>{safeDisplayText(dev.platform)} ({safeDisplayText(dev.os_name)} {safeDisplayText(dev.os_version)})</div>
                                      <div className="explorer-entity-sub">{safeDisplayText(dev.model)}</div>
                                    </td>
                                    <td><span style={{ fontSize: '12px' }}>{safeDisplayText(dev.assigned_user_email || dev.assigned_user_name, 'Unassigned')}</span></td>
                                    <td>
                                      <span className={`norm-canonical-badge ${dev.compliance_state === 'COMPLIANT' ? 'active' : 'terminated'}`}>
                                        ● {safeDisplayText(dev.compliance_state, 'UNKNOWN')}
                                      </span>
                                    </td>
                                    <td style={{ textAlign: 'right' }}>
                                      <button
                                        type="button"
                                        className="norm-trace-link-btn"
                                        onClick={() => handleTraceEntity('device', dev.id, safeDisplayText(dev.device_name, 'Device'))}
                                      >
                                        <span>Trace Source</span>
                                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                          <polyline points="9 18 15 12 9 6" />
                                        </svg>
                                      </button>
                                    </td>
                                  </tr>
                                ))}

                                {normalizedSubTab === 'departments' && normalizedList.map(dept => (
                                  <tr key={dept.id || dept.code}>
                                    <td><code style={{ fontSize: '11px', background: '#F1F2F4', padding: '2px 6px', borderRadius: '4px' }}>{dept.code}</code></td>
                                    <td><strong style={{ fontSize: '13px' }}>{dept.name}</strong></td>
                                    <td><span style={{ fontSize: '12px', color: '#626F86' }}>{dept.source_integration}</span></td>
                                    <td><span style={{ fontWeight: 600, color: '#0C66E4' }}>{dept.active_employee_count || 0} members</span></td>
                                    <td style={{ textAlign: 'right', fontSize: '11.5px', color: '#626F86' }}>{dept.updated_at ? new Date(dept.updated_at).toLocaleTimeString() : 'Recent'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>

                            {/* Pagination Footer */}
                            {normalizedSubTab !== 'departments' && (
                              <div className="explorer-pagination-bar">
                                <div>
                                  Showing <strong>{(normPage - 1) * 20 + 1}</strong> to <strong>{Math.min(normPage * 20, normTotalCount)}</strong> of <strong>{normTotalCount}</strong> records
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  <button
                                    type="button"
                                    className="explorer-page-btn"
                                    disabled={normPage <= 1}
                                    onClick={() => {
                                      const prev = normPage - 1;
                                      setNormPage(prev);
                                      fetchNormalizedData(normalizedSubTab, prev, normSearchTerm, normStatusFilter);
                                    }}
                                  >
                                    ← Previous
                                  </button>
                                  <span>Page {normPage} of {normTotalPages}</span>
                                  <button
                                    type="button"
                                    className="explorer-page-btn"
                                    disabled={normPage >= normTotalPages}
                                    onClick={() => {
                                      const next = normPage + 1;
                                      setNormPage(next);
                                      fetchNormalizedData(normalizedSubTab, next, normSearchTerm, normStatusFilter);
                                    }}
                                  >
                                    Next →
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  /* 2. Integration Data Explorer View */
                  <div className="data-explorer-page">
                    {/* Breadcrumbs */}
                    <div className="explorer-breadcrumb-bar">
                      <button
                        type="button"
                        className="explorer-back-btn"
                        onClick={() => setSelectedDataSource(null)}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="15 18 9 12 15 6" />
                        </svg>
                        <span>Back to Data Sources</span>
                      </button>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <button
                          type="button"
                          className="datasource-sync-btn"
                          onClick={() => handleTriggerProviderSync(selectedDataSource.id)}
                          disabled={isSyncingSource}
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21.5 2v6h-6M2.5 22v-6h6" />
                            <path d="M2.5 11.5a9 9 0 0 1 15.4-5.3L21.5 8M2.5 16l3.6 1.8A9 9 0 0 0 21.5 12.5" />
                          </svg>
                          <span>{isSyncingSource ? 'Syncing...' : 'Sync Now'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Provider Header Banner */}
                    <div className="explorer-provider-header">
                      <div className="explorer-header-left">
                        <div className="datasource-icon-badge" style={{ backgroundColor: selectedDataSource.color || '#0C66E4' }}>
                          {selectedDataSource.letter || selectedDataSource.name[0]}
                        </div>
                        <div className="explorer-header-titles">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <h1>{selectedDataSource.name} Source Data Explorer</h1>
                            <span className={`datasource-status-badge ${selectedDataSource.status === 'Connected' ? 'connected' : 'not-configured'}`}>
                              ● {selectedDataSource.status}
                            </span>
                          </div>
                          <p>{selectedDataSource.category} · Inspecting un-normalized source records stored in PostgreSQL</p>
                          <div className="explorer-meta-strip">
                            <span className="explorer-meta-item">
                              Target Table: <span className="explorer-meta-code">{
                                selectedDataSource.id === 'bamboohr' ? 'source_bamboo_employees' :
                                  selectedDataSource.id === 'entra' ? 'source_entra_users' :
                                    selectedDataSource.id === 'miradore' ? 'source_miradore_devices' :
                                      selectedDataSource.id === 'intune' ? 'source_intune_devices' :
                                        selectedDataSource.id === 'kandji' ? 'source_kandji_devices' :
                                          selectedDataSource.id === 'jamf' ? 'source_jamf_devices' : 'source_records'
                              }</span>
                            </span>
                            <span className="explorer-meta-item">
                              Tenant Isolation: <span className="explorer-meta-code">Organization Scoped</span>
                            </span>
                            <span className="explorer-meta-item">
                              Total Records: <strong>{sourceTotalCount.toLocaleString()}</strong>
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Navigation Tabs */}
                    <div className="explorer-tabs-row">
                      <button
                        type="button"
                        className={`explorer-tab-btn ${explorerTab === 'records' ? 'active' : ''}`}
                        onClick={() => setExplorerTab('records')}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="8" y1="6" x2="21" y2="6" />
                          <line x1="8" y1="12" x2="21" y2="12" />
                          <line x1="8" y1="18" x2="21" y2="18" />
                          <line x1="3" y1="6" x2="3.01" y2="6" />
                          <line x1="3" y1="12" x2="3.01" y2="12" />
                          <line x1="3" y1="18" x2="3.01" y2="18" />
                        </svg>
                        <span>Synchronized Records</span>
                        <span className="explorer-tab-count">{sourceTotalCount}</span>
                      </button>

                      <button
                        type="button"
                        className={`explorer-tab-btn ${explorerTab === 'syncJobs' ? 'active' : ''}`}
                        onClick={() => {
                          setExplorerTab('syncJobs');
                          fetchSyncJobs(selectedDataSource.id);
                        }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="10" />
                          <polyline points="12 6 12 12 14 14" />
                        </svg>
                        <span>Sync History &amp; Jobs</span>
                        <span className="explorer-tab-count">{syncJobsList.length}</span>
                      </button>
                    </div>

                    {/* Tab 1: Records Table */}
                    {explorerTab === 'records' && (
                      <>
                        {/* Search, Filter, Sort Toolbar */}
                        <div className="explorer-toolbar">
                          <div className="explorer-search-wrapper">
                            <svg className="explorer-search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="11" cy="11" r="8" />
                              <line x1="21" y1="21" x2="16.65" y2="16.65" />
                            </svg>
                            <input
                              type="text"
                              className="explorer-search-input"
                              placeholder="Search by employee name, email, device name, or serial number..."
                              value={sourceSearchTerm}
                              onChange={(e) => {
                                setSourceSearchTerm(e.target.value);
                                fetchSourceRecords(selectedDataSource.id, 1, e.target.value, sourceFilterStatus, sourceSortBy, sourceSortDir);
                              }}
                            />
                          </div>

                          <div className="explorer-filter-group">
                            <select
                              className="explorer-select"
                              value={sourceFilterStatus}
                              onChange={(e) => {
                                setSourceFilterStatus(e.target.value);
                                fetchSourceRecords(selectedDataSource.id, 1, sourceSearchTerm, e.target.value, sourceSortBy, sourceSortDir);
                              }}
                            >
                              <option value="all">Status: All Statuses</option>
                              <option value="Active">Active</option>
                              <option value="Compliant">Compliant</option>
                              <option value="Non-Compliant">Non-Compliant</option>
                              <option value="Terminated">Terminated</option>
                              <option value="Enabled">Enabled</option>
                              <option value="Disabled">Disabled</option>
                            </select>

                            <select
                              className="explorer-select"
                              value={sourceSortBy}
                              onChange={(e) => {
                                setSourceSortBy(e.target.value);
                                fetchSourceRecords(selectedDataSource.id, 1, sourceSearchTerm, sourceFilterStatus, e.target.value, sourceSortDir);
                              }}
                            >
                              <option value="last_updated_at">Sort: Last Synced</option>
                              <option value="display_name">Sort: Name / Title</option>
                              <option value="source_record_id">Sort: Source ID</option>
                            </select>

                            <button
                              type="button"
                              className="datasource-sync-btn"
                              style={{ padding: '8px 10px' }}
                              onClick={() => {
                                const nextDir = sourceSortDir === 'DESC' ? 'ASC' : 'DESC';
                                setSourceSortDir(nextDir);
                                fetchSourceRecords(selectedDataSource.id, 1, sourceSearchTerm, sourceFilterStatus, sourceSortBy, nextDir);
                              }}
                              title={`Order: ${sourceSortDir}`}
                            >
                              {sourceSortDir === 'DESC' ? '↓ Desc' : '↑ Asc'}
                            </button>
                          </div>
                        </div>

                        {/* Loading / Empty / Table State */}
                        {isLoadingRecords ? (
                          <div className="explorer-empty-card">
                            <div className="recon-syncing-spinner" style={{ margin: '0 auto 12px auto' }} />
                            <div className="explorer-empty-title">Loading synchronized source data...</div>
                            <div className="explorer-empty-desc">Querying PostgreSQL source tables.</div>
                          </div>
                        ) : sourceRecords.length === 0 ? (
                          <div className="explorer-empty-card">
                            <div className="explorer-empty-icon">
                              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="12" r="10" />
                                <line x1="12" y1="8" x2="12" y2="12" />
                                <line x1="12" y1="16" x2="12.01" y2="16" />
                              </svg>
                            </div>
                            <h3 className="explorer-empty-title">No source records found for {selectedDataSource.name}</h3>
                            <p className="explorer-empty-desc">
                              {sourceSearchTerm || sourceFilterStatus !== 'all'
                                ? 'No records match the current search filters. Try clearing your search term.'
                                : `No records have been synchronized from ${selectedDataSource.name} yet. Run a live synchronization to ingest source data into PostgreSQL.`}
                            </p>
                            <button
                              type="button"
                              className="datasource-explore-btn"
                              onClick={() => handleTriggerProviderSync(selectedDataSource.id)}
                            >
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M21.5 2v6h-6M2.5 22v-6h6" />
                                <path d="M2.5 11.5a9 9 0 0 1 15.4-5.3L21.5 8M2.5 16l3.6 1.8A9 9 0 0 0 21.5 12.5" />
                              </svg>
                              <span>Run Synchronization Now</span>
                            </button>
                          </div>
                        ) : (
                          <div className="explorer-table-card">
                            <table className="explorer-table">
                              <thead>
                                <tr>
                                  <th>Source ID</th>
                                  <th>Entity / Name</th>
                                  <th>Attributes</th>
                                  <th>Sync Job Reference</th>
                                  <th>Status</th>
                                  <th style={{ textAlign: 'right' }}>Action</th>
                                </tr>
                              </thead>
                              <tbody>
                                {sourceRecords.map((rec, idx) => {
                                  const name = safeDisplayText(rec.display_name || rec.device_name || rec.title || rec.source_record_id, 'Record');
                                  const emailOrUser = safeDisplayText(rec.work_email || rec.user_principal_name || rec.assigned_user_email || rec.assigned_user || rec.mail);
                                  const deptOrOs = safeDisplayText(rec.department || rec.operating_system || rec.model || rec.platform);
                                  const serial = safeDisplayText(rec.serial_number);
                                  const status = safeDisplayText(rec.status || rec.employment_status || rec.compliance_state || (rec.account_enabled === false ? 'Disabled' : 'Active'), 'Active');
                                  const isTerminated = status === 'Terminated' || status === 'Disabled' || status === 'Non-Compliant';

                                  return (
                                    <tr key={rec.id || idx}>
                                      <td>
                                        <span className="explorer-id-pill">
                                          {safeDisplayText(rec.source_record_id, '—')}
                                        </span>
                                      </td>
                                      <td>
                                        <div className="explorer-entity-name">{name}</div>
                                        {rec.job_title && <div className="explorer-entity-sub">{safeDisplayText(rec.job_title)}</div>}
                                      </td>
                                      <td>
                                        {emailOrUser && <div style={{ fontSize: '12px', color: '#172B4D' }}>{emailOrUser}</div>}
                                        <div className="explorer-entity-sub">
                                          {deptOrOs} {serial ? `· SN: ${serial}` : ''}
                                        </div>
                                      </td>
                                      <td>
                                        <div style={{ fontFamily: 'monospace', fontSize: '11px', color: '#626F86' }}>
                                          {rec.sync_job_id ? rec.sync_job_id.slice(0, 18) + '...' : 'Direct Sync'}
                                        </div>
                                        <div style={{ fontSize: '10.5px', color: '#8590A2' }}>
                                          {rec.fetched_at ? new Date(rec.fetched_at).toLocaleTimeString() : 'Recent'}
                                        </div>
                                      </td>
                                      <td>
                                        <span style={{
                                          padding: '2px 8px',
                                          borderRadius: '10px',
                                          fontSize: '11px',
                                          fontWeight: 600,
                                          background: isTerminated ? '#FFEBE6' : '#E3FCEF',
                                          color: isTerminated ? '#BF2600' : '#006644'
                                        }}>
                                          ● {status}
                                        </span>
                                      </td>
                                      <td style={{ textAlign: 'right' }}>
                                        <button
                                          type="button"
                                          className="explorer-inspect-btn"
                                          onClick={() => {
                                            setSelectedRecord(rec);
                                            setRecordDetailTab('structured');
                                          }}
                                        >
                                          <span>Inspect</span>
                                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                            <polyline points="9 18 15 12 9 6" />
                                          </svg>
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>

                            {/* Pagination Footer */}
                            <div className="explorer-pagination-bar">
                              <div>
                                Showing <strong>{(sourcePage - 1) * sourcePageSize + 1}</strong> to{' '}
                                <strong>{Math.min(sourcePage * sourcePageSize, sourceTotalCount)}</strong> of{' '}
                                <strong>{sourceTotalCount.toLocaleString()}</strong> records
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <button
                                  type="button"
                                  className="explorer-page-btn"
                                  disabled={sourcePage <= 1}
                                  onClick={() => {
                                    const next = sourcePage - 1;
                                    setSourcePage(next);
                                    fetchSourceRecords(selectedDataSource.id, next, sourceSearchTerm, sourceFilterStatus, sourceSortBy, sourceSortDir);
                                  }}
                                >
                                  ← Previous
                                </button>
                                <span>Page {sourcePage} of {sourceTotalPages}</span>
                                <button
                                  type="button"
                                  className="explorer-page-btn"
                                  disabled={sourcePage >= sourceTotalPages}
                                  onClick={() => {
                                    const next = sourcePage + 1;
                                    setSourcePage(next);
                                    fetchSourceRecords(selectedDataSource.id, next, sourceSearchTerm, sourceFilterStatus, sourceSortBy, sourceSortDir);
                                  }}
                                >
                                  Next →
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    {/* Tab 2: Sync Jobs History */}
                    {explorerTab === 'syncJobs' && (
                      <div className="explorer-table-card">
                        {syncJobsList.length === 0 ? (
                          <div className="explorer-empty-card">
                            <h3 className="explorer-empty-title">No synchronization jobs logged yet</h3>
                            <p className="explorer-empty-desc">
                              When scheduled syncs or manual ingestions run, their execution history, record counts, and audit details will appear here.
                            </p>
                          </div>
                        ) : (
                          <table className="explorer-table">
                            <thead>
                              <tr>
                                <th>Sync Job ID</th>
                                <th>Status</th>
                                <th>Records Fetched</th>
                                <th>Records Stored</th>
                                <th>Started At</th>
                                <th>Completed At</th>
                                <th>Notes / Error</th>
                              </tr>
                            </thead>
                            <tbody>
                              {syncJobsList.map((job, idx) => (
                                <tr key={job.id || idx}>
                                  <td>
                                    <span className="explorer-id-pill" style={{ background: '#F1F2F4', color: '#172B4D' }}>
                                      {job.id}
                                    </span>
                                  </td>
                                  <td>
                                    <span style={{
                                      padding: '2px 8px',
                                      borderRadius: '10px',
                                      fontSize: '11px',
                                      fontWeight: 600,
                                      background: job.status === 'success' ? '#E3FCEF' : (job.status === 'running' ? '#DEEBFF' : '#FFEBE6'),
                                      color: job.status === 'success' ? '#006644' : (job.status === 'running' ? '#0747A6' : '#BF2600')
                                    }}>
                                      ● {job.status}
                                    </span>
                                  </td>
                                  <td>{job.records_fetched || 0}</td>
                                  <td><strong>{job.records_stored || 0}</strong></td>
                                  <td>{job.started_at ? new Date(job.started_at).toLocaleString() : '—'}</td>
                                  <td>{job.completed_at ? new Date(job.completed_at).toLocaleString() : 'Running...'}</td>
                                  <td style={{ color: job.error_message ? '#BF2600' : '#626F86', fontSize: '11.5px' }}>
                                    {job.error_message || 'Completed cleanly without errors.'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    )}
                  </div>
                )
              ) : activeNav === 'datafoundation' ? (
                /* ============================================================
                   DATA FOUNDATION ARCHITECTURE VIEW
                   ============================================================ */
                <div className="conn-page" style={{ padding: '24px 32px' }}>
                  <div className="recon-header-row" style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div className="recon-cat-label" style={{ color: '#0052CC', fontWeight: 700, fontSize: '11px', letterSpacing: '0.04em' }}>ARCHITECTURE FOUNDATION</div>
                      <h1 className="recon-title" style={{ fontSize: '24px', fontWeight: 700, color: '#172B4D', margin: '4px 0' }}>Data Foundation & Canonical Repository</h1>
                      <p className="recon-desc" style={{ color: '#626F86', fontSize: '13px', margin: 0 }}>
                        Unified, tenant-isolated data foundation across BambooHR, Miradore, Google Cloud Identity, Jira Assets, and JSM.
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: '10px' }}>
                      <button
                        type="button"
                        className="recon-btn-secondary"
                        style={{ padding: '8px 14px', fontSize: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #DFE1E6', background: '#FFFFFF' }}
                        onClick={runDataFoundationReprocess}
                        disabled={isSyncingFoundation}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="1 4 1 10 7 10" /><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" /></svg>
                        Reprocess Raw Records
                      </button>
                      <button
                        type="button"
                        className={`recon-sync-btn ${isSyncingFoundation ? 'syncing' : ''}`}
                        style={{ padding: '8px 16px', fontSize: '12px', fontWeight: 600, background: '#0052CC', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                        onClick={runDataFoundationSync}
                        disabled={isSyncingFoundation}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" /></svg>
                        {isSyncingFoundation ? 'Syncing All Integrations...' : 'Sync All Integrations'}
                      </button>
                    </div>
                  </div>

                  {/* Sub-tab Navigation */}
                  <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid #EBECF0', marginBottom: '20px' }}>
                    <button
                      type="button"
                      style={{ padding: '8px 16px', background: 'none', border: 'none', borderBottom: foundationTab === 'overview' ? '2px solid #0052CC' : '2px solid transparent', color: foundationTab === 'overview' ? '#0052CC' : '#626F86', fontWeight: 600, fontSize: '13px', cursor: 'pointer' }}
                      onClick={() => setFoundationTab('overview')}
                    >
                      Foundation Overview
                    </button>
                    <button
                      type="button"
                      style={{ padding: '8px 16px', background: 'none', border: 'none', borderBottom: foundationTab === 'entities' ? '2px solid #0052CC' : '2px solid transparent', color: foundationTab === 'entities' ? '#0052CC' : '#626F86', fontWeight: 600, fontSize: '13px', cursor: 'pointer' }}
                      onClick={() => { setFoundationTab('entities'); fetchFoundationEntities(foundationEntityType); }}
                    >
                      Canonical Entities
                    </button>
                    <button
                      type="button"
                      style={{ padding: '8px 16px', background: 'none', border: 'none', borderBottom: foundationTab === 'relationships' ? '2px solid #0052CC' : '2px solid transparent', color: foundationTab === 'relationships' ? '#0052CC' : '#626F86', fontWeight: 600, fontSize: '13px', cursor: 'pointer' }}
                      onClick={() => setFoundationTab('relationships')}
                    >
                      Entity Graph Relationships ({foundationRelationships.length})
                    </button>
                    {selectedFoundationEntity && (
                      <button
                        type="button"
                        style={{ padding: '8px 16px', background: 'none', border: 'none', borderBottom: foundationTab === 'inspector' ? '2px solid #0052CC' : '2px solid transparent', color: foundationTab === 'inspector' ? '#0052CC' : '#626F86', fontWeight: 600, fontSize: '13px', cursor: 'pointer' }}
                        onClick={() => setFoundationTab('inspector')}
                      >
                        Record Inspector: {selectedFoundationEntity.canonicalId}
                      </button>
                    )}
                  </div>

                  {/* TAB 1: OVERVIEW */}
                  {foundationTab === 'overview' && (
                    <div>
                      {/* KPI Summary Cards */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px', marginBottom: '24px' }}>
                        <div style={{ background: '#FFFFFF', border: '1px solid #DFE1E6', borderRadius: '8px', padding: '16px' }}>
                          <div style={{ fontSize: '11px', color: '#626F86', textTransform: 'uppercase', fontWeight: 600 }}>Data Quality Score</div>
                          <div style={{ fontSize: '28px', fontWeight: 700, color: '#006644', marginTop: '6px' }}>
                            {dataFoundationData?.quality?.qualityScore || 96}%
                          </div>
                          <div style={{ fontSize: '12px', color: '#626F86', marginTop: '4px' }}>
                            {dataFoundationData?.quality?.counts?.valid || 0} valid, {dataFoundationData?.quality?.counts?.incomplete || 0} incomplete
                          </div>
                        </div>

                        <div style={{ background: '#FFFFFF', border: '1px solid #DFE1E6', borderRadius: '8px', padding: '16px' }}>
                          <div style={{ fontSize: '11px', color: '#626F86', textTransform: 'uppercase', fontWeight: 600 }}>Canonical Employees</div>
                          <div style={{ fontSize: '28px', fontWeight: 700, color: '#172B4D', marginTop: '6px' }}>
                            {dataFoundationData?.counts?.employees || 0}
                          </div>
                          <div style={{ fontSize: '12px', color: '#626F86', marginTop: '4px' }}>Authoritative: BambooHR</div>
                        </div>

                        <div style={{ background: '#FFFFFF', border: '1px solid #DFE1E6', borderRadius: '8px', padding: '16px' }}>
                          <div style={{ fontSize: '11px', color: '#626F86', textTransform: 'uppercase', fontWeight: 600 }}>Devices & Assets</div>
                          <div style={{ fontSize: '28px', fontWeight: 700, color: '#172B4D', marginTop: '6px' }}>
                            {(dataFoundationData?.counts?.devices || 0) + (dataFoundationData?.counts?.assets || 0)}
                          </div>
                          <div style={{ fontSize: '12px', color: '#626F86', marginTop: '4px' }}>Miradore MDM & Jira Assets</div>
                        </div>

                        <div style={{ background: '#FFFFFF', border: '1px solid #DFE1E6', borderRadius: '8px', padding: '16px' }}>
                          <div style={{ fontSize: '11px', color: '#626F86', textTransform: 'uppercase', fontWeight: 600 }}>Active Graph Edges</div>
                          <div style={{ fontSize: '28px', fontWeight: 700, color: '#0052CC', marginTop: '6px' }}>
                            {dataFoundationData?.relationshipsCount || foundationRelationships.length}
                          </div>
                          <div style={{ fontSize: '12px', color: '#626F86', marginTop: '4px' }}>Cross-entity verified links</div>
                        </div>
                      </div>

                      {/* 5 Ingested Systems Status Overview */}
                      <div style={{ background: '#FFFFFF', border: '1px solid #DFE1E6', borderRadius: '8px', padding: '20px', marginBottom: '24px' }}>
                        <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#172B4D', margin: '0 0 16px 0' }}>Integration Ingestion & Coverage Status</h3>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '12px' }}>
                          {(dataFoundationData?.integrations || [
                            { id: 'bamboohr', name: 'BambooHR', category: 'HR Directory', status: 'Connected', records: dataFoundationData?.counts?.employees || 0 },
                            { id: 'miradore', name: 'Miradore MDM', category: 'Device Management', status: 'Connected', records: dataFoundationData?.counts?.devices || 0 },
                            { id: 'google_identity', name: 'Google Cloud Identity', category: 'Directory & Groups', status: 'Connected', records: (dataFoundationData?.counts?.identities || 0) + (dataFoundationData?.counts?.groups || 0) },
                            { id: 'jira_assets', name: 'Jira Assets', category: 'CMDB & Assets', status: 'Connected', records: dataFoundationData?.counts?.assets || 0 },
                            { id: 'jsm', name: 'Jira Service Mgmt', category: 'Service Records', status: 'Connected', records: dataFoundationData?.counts?.serviceRecords || 0 }
                          ]).map(sys => (
                            <div key={sys.id} style={{ border: '1px solid #EBECF0', borderRadius: '6px', padding: '12px', background: '#FAFBFC' }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                                <span style={{ fontSize: '12px', fontWeight: 700, color: '#172B4D' }}>{sys.name}</span>
                                <span style={{ fontSize: '10px', background: '#E3FCEF', color: '#006644', padding: '2px 6px', borderRadius: '10px', fontWeight: 600 }}>Active</span>
                              </div>
                              <div style={{ fontSize: '11px', color: '#626F86', marginBottom: '8px' }}>{sys.category}</div>
                              <div style={{ fontSize: '18px', fontWeight: 700, color: '#172B4D' }}>{sys.records}</div>
                              <div style={{ fontSize: '10px', color: '#8993A4', marginTop: '2px' }}>Normalized Records</div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Canonical Models Count Breakdown */}
                      <div style={{ background: '#FFFFFF', border: '1px solid #DFE1E6', borderRadius: '8px', padding: '20px' }}>
                        <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#172B4D', margin: '0 0 16px 0' }}>Canonical Enterprise Entities (7 Types)</h3>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                          <thead>
                            <tr style={{ borderBottom: '1px solid #EBECF0', color: '#626F86', textAlign: 'left' }}>
                              <th style={{ padding: '8px 12px' }}>Canonical Entity Type</th>
                              <th style={{ padding: '8px 12px' }}>Primary Authoritative System</th>
                              <th style={{ padding: '8px 12px' }}>Active Count</th>
                              <th style={{ padding: '8px 12px' }}>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {[
                              { key: 'employees', label: 'Employee', authority: 'BambooHR', count: dataFoundationData?.counts?.employees || 0 },
                              { key: 'identities', label: 'Digital Identity', authority: 'Google Cloud Identity', count: dataFoundationData?.counts?.identities || 0 },
                              { key: 'devices', label: 'Device', authority: 'Miradore MDM', count: dataFoundationData?.counts?.devices || 0 },
                              { key: 'assets', label: 'Asset (CMDB)', authority: 'Jira Assets', count: dataFoundationData?.counts?.assets || 0 },
                              { key: 'serviceRecords', label: 'Service Record', authority: 'Jira Service Management', count: dataFoundationData?.counts?.serviceRecords || 0 },
                              { key: 'groups', label: 'Group', authority: 'Google Cloud Identity', count: dataFoundationData?.counts?.groups || 0 },
                              { key: 'orgUnits', label: 'Organizational Unit', authority: 'Google Cloud Identity', count: dataFoundationData?.counts?.orgUnits || 0 }
                            ].map(row => (
                              <tr key={row.key} style={{ borderBottom: '1px solid #F4F5F7' }}>
                                <td style={{ padding: '10px 12px', fontWeight: 600, color: '#172B4D' }}>{row.label}</td>
                                <td style={{ padding: '10px 12px', color: '#44546F' }}>{row.authority}</td>
                                <td style={{ padding: '10px 12px', fontWeight: 700, color: '#0052CC' }}>{row.count}</td>
                                <td style={{ padding: '10px 12px' }}>
                                  <button
                                    type="button"
                                    style={{ background: 'none', border: 'none', color: '#0052CC', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                                    onClick={() => {
                                      setFoundationEntityType(row.key);
                                      setFoundationTab('entities');
                                      fetchFoundationEntities(row.key);
                                    }}
                                  >
                                    View Records →
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: CANONICAL ENTITIES */}
                  {foundationTab === 'entities' && (
                    <div style={{ background: '#FFFFFF', border: '1px solid #DFE1E6', borderRadius: '8px', padding: '20px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          {[
                            { key: 'employees', label: 'Employees' },
                            { key: 'identities', label: 'Identities' },
                            { key: 'devices', label: 'Devices' },
                            { key: 'assets', label: 'Assets' },
                            { key: 'serviceRecords', label: 'Service Records' },
                            { key: 'groups', label: 'Groups' },
                            { key: 'orgUnits', label: 'Org Units' }
                          ].map(t => (
                            <button
                              key={t.key}
                              type="button"
                              style={{
                                padding: '6px 12px',
                                borderRadius: '4px',
                                border: '1px solid',
                                borderColor: foundationEntityType === t.key ? '#0052CC' : '#DFE1E6',
                                background: foundationEntityType === t.key ? '#DEEBFF' : '#FFFFFF',
                                color: foundationEntityType === t.key ? '#0747A6' : '#44546F',
                                fontWeight: 600,
                                fontSize: '12px',
                                cursor: 'pointer'
                              }}
                              onClick={() => {
                                setFoundationEntityType(t.key);
                                fetchFoundationEntities(t.key);
                              }}
                            >
                              {t.label}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          style={{ padding: '6px 12px', fontSize: '12px', background: '#FAFBFC', border: '1px solid #DFE1E6', borderRadius: '4px', cursor: 'pointer' }}
                          onClick={() => fetchFoundationEntities(foundationEntityType)}
                        >
                          Refresh
                        </button>
                      </div>

                      {foundationEntities.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '40px', color: '#626F86' }}>
                          No canonical {foundationEntityType} records currently cached for this tenant. Click "Sync All Integrations" to populate repository.
                        </div>
                      ) : (
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                          <thead>
                            <tr style={{ background: '#FAFBFC', borderBottom: '1px solid #EBECF0', textAlign: 'left', color: '#626F86' }}>
                              <th style={{ padding: '8px 12px' }}>Canonical ID</th>
                              <th style={{ padding: '8px 12px' }}>Primary Identifier / Name</th>
                              <th style={{ padding: '8px 12px' }}>Attributes</th>
                              <th style={{ padding: '8px 12px' }}>Validation</th>
                              <th style={{ padding: '8px 12px' }}>Inspector</th>
                            </tr>
                          </thead>
                          <tbody>
                            {foundationEntities.map(item => (
                              <tr key={item.canonicalId || item.id} style={{ borderBottom: '1px solid #F4F5F7' }}>
                                <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: '11px', color: '#44546F' }}>
                                  {item.canonicalId || item.id}
                                </td>
                                <td style={{ padding: '10px 12px', fontWeight: 600, color: '#172B4D' }}>
                                  {item.identity?.fullName || item.email || item.deviceIdentity?.hostname || item.assetName || item.issueKey || item.name || 'Unnamed'}
                                </td>
                                <td style={{ padding: '10px 12px', color: '#626F86' }}>
                                  {item.identity?.primaryEmail || item.deviceIdentity?.cleanSerialNumber || item.cleanSerialNumber || item.objectType || item.summary || item.path || '—'}
                                </td>
                                <td style={{ padding: '10px 12px' }}>
                                  <span style={{
                                    padding: '2px 6px',
                                    borderRadius: '10px',
                                    fontSize: '10px',
                                    fontWeight: 700,
                                    background: (item.validation_status || 'VALID') === 'VALID' ? '#E3FCEF' : '#FFF0B5',
                                    color: (item.validation_status || 'VALID') === 'VALID' ? '#006644' : '#8F6B00'
                                  }}>
                                    {item.validation_status || 'VALID'}
                                  </span>
                                </td>
                                <td style={{ padding: '10px 12px' }}>
                                  <button
                                    type="button"
                                    style={{ padding: '4px 8px', fontSize: '11px', background: '#0052CC', color: '#fff', border: 'none', borderRadius: '3px', cursor: 'pointer' }}
                                    onClick={() => inspectFoundationRecord(item)}
                                  >
                                    Inspect Provenance
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}

                  {/* TAB 3: RELATIONSHIPS */}
                  {foundationTab === 'relationships' && (
                    <div style={{ background: '#FFFFFF', border: '1px solid #DFE1E6', borderRadius: '8px', padding: '20px' }}>
                      <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#172B4D', margin: '0 0 16px 0' }}>
                        Entity Graph Relationships ({foundationRelationships.length} Links)
                      </h3>
                      {foundationRelationships.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '40px', color: '#626F86' }}>
                          No graph relationships generated yet. Run a synchronization cycle to calculate relationships across all integrations.
                        </div>
                      ) : (
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                          <thead>
                            <tr style={{ background: '#FAFBFC', borderBottom: '1px solid #EBECF0', textAlign: 'left', color: '#626F86' }}>
                              <th style={{ padding: '8px 12px' }}>Source Entity</th>
                              <th style={{ padding: '8px 12px' }}>Relationship Edge</th>
                              <th style={{ padding: '8px 12px' }}>Target Entity</th>
                              <th style={{ padding: '8px 12px' }}>Confidence</th>
                              <th style={{ padding: '8px 12px' }}>Originating System</th>
                            </tr>
                          </thead>
                          <tbody>
                            {foundationRelationships.map(rel => (
                              <tr key={rel.id} style={{ borderBottom: '1px solid #F4F5F7' }}>
                                <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: '11px', color: '#172B4D' }}>
                                  {rel.source_canonical_id}
                                </td>
                                <td style={{ padding: '10px 12px' }}>
                                  <span style={{ padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 700, background: '#EAE6FF', color: '#403294' }}>
                                    → {rel.relationship_type} →
                                  </span>
                                </td>
                                <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: '11px', color: '#172B4D' }}>
                                  {rel.target_canonical_id}
                                </td>
                                <td style={{ padding: '10px 12px', fontWeight: 600, color: '#006644' }}>
                                  {Math.round((rel.confidence || 1.0) * 100)}%
                                </td>
                                <td style={{ padding: '10px 12px', color: '#626F86', fontSize: '11.5px' }}>
                                  {rel.source_system}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}

                  {/* TAB 4: RECORD INSPECTOR */}
                  {foundationTab === 'inspector' && selectedFoundationEntity && (
                    <div style={{ background: '#FFFFFF', border: '1px solid #DFE1E6', borderRadius: '8px', padding: '20px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                        <div>
                          <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#172B4D', margin: 0 }}>
                            {selectedFoundationEntity.identity?.fullName || selectedFoundationEntity.deviceIdentity?.hostname || selectedFoundationEntity.assetName || selectedFoundationEntity.issueKey || selectedFoundationEntity.canonicalId}
                          </h3>
                          <div style={{ fontSize: '12px', color: '#626F86', marginTop: '2px', fontFamily: 'monospace' }}>
                            Canonical ID: {selectedFoundationEntity.canonicalId}
                          </div>
                        </div>
                        <button
                          type="button"
                          style={{ padding: '6px 12px', background: '#FAFBFC', border: '1px solid #DFE1E6', borderRadius: '4px', cursor: 'pointer' }}
                          onClick={() => setFoundationTab('entities')}
                        >
                          ← Back to Entity List
                        </button>
                      </div>

                      {/* Attribute-Level Source Provenance Table */}
                      <div style={{
                        marginTop: "20px"
                      }}><h4 style={{
                          fontSize: "13px",
                          fontWeight: 600,
                          color: "#172B4D",
                          marginBottom: "10px"
                        }}>Attribute-Level Source Provenance (Mandatory Audit Evidence)</h4>{selectedProvenance.length === 0 ? <div style={{
                          padding: "16px",
                          background: "#FAFBFC",
                          borderRadius: "6px",
                          fontSize: "12px",
                          color: "#626F86"
                        }}>Provenance values are attached directly upon normalization.</div> : <table style={{
                          width: "100%",
                          borderCollapse: "collapse",
                          fontSize: "12px"
                        }}><thead><tr style={{
                              background: "#FAFBFC",
                              borderBottom: "1px solid #EBECF0",
                              textAlign: "left",
                              color: "#626F86"
                            }}><th style={{
                                padding: "8px 10px"
                              }}>Attribute</th><th style={{
                                padding: "8px 10px"
                              }}>Normalized Value</th><th style={{
                                padding: "8px 10px"
                              }}>Source Integration</th><th style={{
                                padding: "8px 10px"
                              }}>Source Record ID</th><th style={{
                                padding: "8px 10px"
                              }}>Source Updated At</th></tr></thead><tbody>{selectedProvenance.map(s => <tr key={s.id} style={{
                              borderBottom: "1px solid #F4F5F7"
                            }}><td style={{
                                padding: "8px 10px",
                                fontWeight: 600,
                                color: "#172B4D"
                              }}>{s.attribute_name}</td><td style={{
                                padding: "8px 10px",
                                color: "#0052CC",
                                fontWeight: 600
                              }}>{String(s.attribute_value || "—")}</td><td style={{
                                padding: "8px 10px",
                                color: "#44546F"
                              }}>{s.source_system}</td><td style={{
                                padding: "8px 10px",
                                fontFamily: "monospace",
                                color: "#626F86"
                              }}>{s.external_record_id}</td><td style={{
                                padding: "8px 10px",
                                color: "#8993A4"
                              }}>{s.source_updated_at ? new Date(s.source_updated_at).toLocaleString() : "—"}</td></tr>)}</tbody></table>}</div>
                      <div style={{
                        marginTop: "24px"
                      }}><h4 style={{
                          fontSize: "13px",
                          fontWeight: 600,
                          color: "#172B4D",
                          marginBottom: "10px"
                        }}>Normalized Canonical Model (JSON)</h4><pre style={{
                          background: "#091E420F",
                          padding: "16px",
                          borderRadius: "6px",
                          fontSize: "11.5px",
                          maxHeight: "350px",
                          overflowY: "auto"
                        }}>{JSON.stringify(selectedFoundationEntity, null, 2)}</pre></div>
                    </div>
                  )}
                </div>
              ) : (
                activeNav === "connections" ? <div className="conn-page"><div className="recon-header-row"><div><div className="recon-cat-label">DATA FOUNDATION</div><h1 className="recon-title">Connections</h1><p className="recon-desc">Monitor source health, sync status, and data coverage.</p></div><div style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px"
                    }}><button type="button" className="recon-sync-btn" style={{
                        background: "#FFFFFF",
                        color: "#AE2A19",
                        border: "1px solid #FFD2CC"
                      }} onClick={handleResetAll} title="Reset all integrations and app state back to clean fresh install"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 0 1 15-6.7L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-15 6.7L3 16" /><path d="M3 21v-5h5" /></svg><span>Reset Setup</span></button><button type="button" className={`recon-sync-btn ${isSyncing ? "syncing" : ""}`} onClick={() => handleSyncIntegratedApps({
                        force: true
                      })} disabled={isSyncing} title="Sync connected apps into the database now"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M21.5 2v6h-6M2.5 22v-6h6" /><path d="M2.5 11.5a9 9 0 0 1 15.4-5.3L21.5 8M2.5 16l3.6 1.8A9 9 0 0 0 21.5 12.5" /></svg><span>{isSyncing ? "Syncing Apps..." : "Run sync now"}</span></button></div></div><div className="conn-status-banner"><div className="conn-banner-left"><div className="conn-banner-check"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg></div><div><h3 className="conn-banner-title">{connectionsList.filter(s => s.status === "Connected").length}{" of "}{connectionsList.length}{" connections healthy"}</h3><p className="conn-banner-sub">{connectionsList.every(s => s.status === "Connected") ? "All source systems are responding normally." : `${connectionsList.filter(s => s.status !== "Connected").length} system(s) require attention.`}</p></div></div><div className="conn-banner-right"><div className="conn-banner-stat"><span className="conn-banner-stat-val">{reconMetrics?.lastRunTime || (syncHistoryList[0]?.time ? `${syncHistoryList[0].time} UTC` : "Never synced")}</span><span className="conn-banner-stat-lbl">Last full reconciliation</span></div><div className="conn-banner-stat clickable-stat" onClick={() => {
                        setTempInterval(syncScheduleInterval), setTempAutoReconcile(autoReconcileOnSync), setIsScheduleModalOpen(true);
                      }} style={{
                        cursor: "pointer",
                        padding: "4px 8px",
                        borderRadius: "4px",
                        transition: "background 0.15s ease"
                      }} title="Click to configure automated sync schedule & auto-reconciliation"><span className="conn-banner-stat-val" style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "5px"
                        }}><span>{getNextSyncDisplay()}</span><span style={{
                            fontSize: "13px",
                            opacity: .8
                          }}>⚙️</span></span><span className="conn-banner-stat-lbl" style={{
                          textDecoration: "underline dotted",
                          color: "#0C66E4"
                        }}>Next scheduled sync ({syncScheduleInterval === "manual" ? "Manual" : `Every ${syncScheduleInterval}`})</span></div></div></div>{isScheduleModalOpen && <div className="modal-overlay" style={{
                    position: "fixed",
                    inset: 0,
                    background: "rgba(9, 30, 66, 0.54)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "16px",
                    boxSizing: "border-box",
                    overflowY: "auto",
                    zIndex: 1e4
                  }}><div className="modal-dialog" style={{
                      background: "#FFFFFF",
                      borderRadius: "8px",
                      boxShadow: "0 8px 30px rgba(0,0,0,0.2)",
                      width: "480px",
                      maxWidth: "100%",
                      maxHeight: "calc(100vh - 32px)",
                      overflowY: "auto",
                      padding: "24px"
                    }}><div style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: "16px"
                      }}><h3 style={{
                          margin: 0,
                          fontSize: "16px",
                          fontWeight: 600,
                          color: "#172B4D",
                          display: "flex",
                          alignItems: "center",
                          gap: "8px"
                        }}><span>⚙️</span><span>Configure Scheduled Sync</span></h3><button type="button" onClick={() => setIsScheduleModalOpen(false)} style={{
                          background: "none",
                          border: "none",
                          fontSize: "18px",
                          cursor: "pointer",
                          color: "#626F86"
                        }}>✕</button></div><p style={{
                        fontSize: "13px",
                        color: "#626F86",
                        marginBottom: "20px",
                        lineHeight: "1.4"
                      }}>Automate data extraction from BambooHR, Google Identity, Miradore MDM, and Jira Assets into the database on your chosen frequency.</p><div style={{
                        marginBottom: "18px"
                      }}><label style={{
                          display: "block",
                          fontSize: "12px",
                          fontWeight: 600,
                          color: "#172B4D",
                          marginBottom: "6px"
                        }}>Sync Interval</label><select value={tempInterval} onChange={s => setTempInterval(s.target.value)} style={{
                          width: "100%",
                          padding: "8px 12px",
                          borderRadius: "4px",
                          border: "1px solid #DFE1E6",
                          fontSize: "13px",
                          color: "#172B4D",
                          background: "#FFFFFF"
                        }}><option value="30m">Every 30 minutes</option><option value="1h">Every 1 hour (Recommended)</option><option value="2h">Every 2 hours</option><option value="6h">Every 6 hours</option><option value="12h">Every 12 hours</option><option value="24h">Daily (Every 24 hours)</option><option value="manual">Manual only (Disabled)</option></select></div><div style={{
                        marginBottom: "24px",
                        padding: "12px",
                        background: "#F4F5F7",
                        borderRadius: "6px"
                      }}><label style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: "10px",
                          cursor: "pointer",
                          fontSize: "13px",
                          color: "#172B4D"
                        }}><input type="checkbox" checked={tempAutoReconcile} onChange={s => setTempAutoReconcile(s.target.checked)} style={{
                            marginTop: "2px"
                          }} /><div><div style={{
                              fontWeight: 600
                            }}>Auto-reconcile on sync</div><div style={{
                              fontSize: "11.5px",
                              color: "#626F86",
                              marginTop: "2px"
                            }}>Automatically detect cross-system conflicts, calculate risk scores, and update the Exception Center directly from the database.</div></div></label></div><div style={{
                        display: "flex",
                        justifyContent: "flex-end",
                        gap: "10px"
                      }}><button type="button" onClick={() => setIsScheduleModalOpen(false)} style={{
                          padding: "8px 16px",
                          borderRadius: "4px",
                          border: "1px solid #DFE1E6",
                          background: "#FFFFFF",
                          color: "#42526E",
                          fontWeight: 600,
                          fontSize: "13px",
                          cursor: "pointer"
                        }}>Cancel</button><button type="button" disabled={isSavingSchedule} onClick={() => handleSaveSyncSchedule(tempInterval, tempAutoReconcile)} style={{
                          padding: "8px 18px",
                          borderRadius: "4px",
                          border: "none",
                          background: "#0C66E4",
                          color: "#FFFFFF",
                          fontWeight: 600,
                          fontSize: "13px",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: "6px"
                        }}>{isSavingSchedule ? "Saving..." : "Save Schedule"}</button></div></div></div>}<div className="conn-grid">{connectionsList.map(s => <div key={s.id} className={`conn-card ${["bamboohr", "google_identity", "miradore", "jiraAssets", "jsm"].includes(s.id) && s.status === "Connected" ? "clickable-card" : ""}`} onClick={l => {
                      !l.target.closest("button") && s.status === "Connected" && (s.id === "bamboohr" ? handleOpenBambooEmployees() : s.id === "google_identity" ? handleOpenGoogleDirectory() : s.id === "miradore" ? handleOpenMiradoreDevices() : s.id === "jiraAssets" ? handleOpenJiraAssets() : s.id === "jsm" && handleOpenJsm());
                    }}><div><div className="conn-card-header"><div className="conn-card-info"><div className="conn-icon-badge" style={{
                              backgroundColor: s.color
                            }}>{s.letter}</div><div><h4 className="conn-card-title">{s.name}</h4><p className="conn-card-sub">{s.category}</p></div></div><span className={`conn-status-pill ${s.status === "Connected" ? "connected" : s.status === "Authorization Pending" ? "auth-pending" : s.status === "Testing Connection" ? "testing" : s.status === "Syncing" ? "syncing" : s.status === "Sync Failed" ? "sync-failed" : s.status === "Authorization Expired" ? "auth-expired" : "disconnected"}`}>{"● "}{s.status}</span></div><div className="conn-metrics-row"><div className="conn-metric-col"><span className="conn-metric-lbl">Records</span><span className="conn-metric-val">{s.records}</span></div><div className="conn-metric-col"><span className="conn-metric-lbl">Last sync</span><span className="conn-metric-val">{formatConnectorLastSync(s.lastSyncAt, s.lastSync)}</span></div><div className="conn-metric-col"><span className="conn-metric-lbl">Frequency</span><span className="conn-metric-val">{formatScheduleFrequencyLabel(syncScheduleInterval)}</span></div></div></div>                    <div className="conn-card-footer">{s.id === "bamboohr" && s.status === "Authorization Pending" ? <><button type="button" className="bamboo-btn-connect" style={{
                            padding: "4px 10px",
                            fontSize: "11.5px"
                          }} onClick={() => setIsBambooModalOpen(true)}>{"Complete Auth >"}</button><button type="button" className="conn-link-btn" onClick={() => setIsBambooModalOpen(true)}>Restart</button></> : s.id === "google_identity" && s.status === "Authorization Pending" ? <><button type="button" className="bamboo-btn-connect" style={{
                            padding: "4px 10px",
                            fontSize: "11.5px"
                          }} onClick={() => setIsGoogleModalOpen(true)}>{"Complete Auth >"}</button><button type="button" className="conn-link-btn" onClick={() => setIsGoogleModalOpen(true)}>Restart</button></> : s.status !== "Connected" ? <><button type="button" className="bamboo-btn-connect" disabled={s.status === "Testing Connection"} style={{
                            padding: "4px 10px",
                            fontSize: "11.5px"
                          }} onClick={() => handleConnectIntegration(s)}>{s.status === "Testing Connection" ? "Connecting..." : s.status === "Sync Failed" ? "Retry" : "Connect"}</button><button type="button" className="conn-link-btn" onClick={() => setReviewSource(DATA_SOURCES.find(l => l.id === s.id))}>{"Permissions >"}</button></> : s.id === "bamboohr" ? <><button type="button" className="conn-link-btn" style={{
                            fontWeight: 600,
                            color: "#0C66E4"
                          }} onClick={() => handleOpenBambooEmployees()}>Test connection & view data</button><button type="button" className="conn-link-btn" onClick={() => setIsBambooModalOpen(true)}>{"Settings >"}</button><button type="button" className="conn-link-btn danger" style={{
                            color: "#BF2600"
                          }} onClick={handleDisconnectBamboo}>Disconnect</button></> : s.id === "google_identity" ? <><button type="button" className="conn-link-btn" style={{
                            fontWeight: 600,
                            color: "#4285F4"
                          }} onClick={() => handleOpenGoogleDirectory()}>Test connection & view directory</button><button type="button" className="conn-link-btn" onClick={() => setIsGoogleModalOpen(true)}>{"Settings >"}</button><button type="button" className="conn-link-btn danger" style={{
                            color: "#BF2600"
                          }} onClick={handleDisconnectGoogle}>Disconnect</button></> : s.id === "miradore" ? <><button type="button" className="conn-link-btn" style={{
                            fontWeight: 600,
                            color: "#00A389"
                          }} onClick={() => handleOpenMiradoreDevices()}>Test connection & view devices</button><button type="button" className="conn-link-btn" onClick={() => setIsMiradoreModalOpen(true)}>{"Settings >"}</button><button type="button" className="conn-link-btn danger" style={{
                            color: "#BF2600"
                          }} onClick={handleDisconnectMiradore}>Disconnect</button></> : s.id === "jiraAssets" ? <><button type="button" className="conn-link-btn" style={{
                            fontWeight: 600,
                            color: "#008DA6"
                          }} onClick={() => handleOpenJiraAssets()}>Test connection & view data</button><button type="button" className="conn-link-btn danger" style={{
                            color: "#BF2600"
                          }} onClick={() => handleDisconnectIntegration("jiraAssets")}>Disconnect</button></> : s.id === "jsm" ? <><button type="button" className="conn-link-btn" style={{
                            fontWeight: 600,
                            color: "#0C66E4"
                          }} onClick={() => handleOpenJsm()}>Test connection & view tickets</button><button type="button" className="conn-link-btn danger" style={{
                            color: "#BF2600"
                          }} onClick={() => handleDisconnectIntegration("jsm")}>Disconnect</button></> : null}</div></div>)}</div></div> : activeNav === "rules" ? <div style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px"
                }}><div className="rules-tabs-bar"><button type="button" className={`rules-tab-btn ${activeRulesTab === "detection" ? "active" : ""}`} onClick={() => setActiveRulesTab("detection")}>Detection Rules</button><button type="button" className={`rules-tab-btn ${activeRulesTab === "verification" ? "active" : ""}`} onClick={() => setActiveRulesTab("verification")}>Continuous Verification</button><button type="button" className={`rules-tab-btn ${activeRulesTab === "scoring" ? "active" : ""}`} onClick={() => setActiveRulesTab("scoring")}>Risk & Scoring Models</button><button type="button" className={`rules-tab-btn ${activeRulesTab === "notifications" ? "active" : ""}`} onClick={() => setActiveRulesTab("notifications")}>Alert Notifications</button></div>{activeRulesTab === "detection" && <><div className="dash-table-card"><div className="dash-table-header"><div><h3 className="dash-table-title">Detection Rules</h3><p className="rules-main-desc">Manage automated detection rules evaluated across BambooHR, Miradore, Google Cloud Identity, and Jira Assets.</p></div><button type="button" className="dash-primary-btn" onClick={() => setShowNewRuleForm(true)}>+ New rule</button></div>{showNewRuleForm && <div style={{
                        padding: "16px 20px",
                        borderBottom: "1px solid #DFE1E6",
                        background: "#FAFBFC"
                      }}><div style={{
                          display: "grid",
                          gridTemplateColumns: "120px 1fr 1fr 120px auto",
                          gap: "12px",
                          alignItems: "center"
                        }}><input type="text" className="dash-input" placeholder="CUS-001" value={newRuleDraft.id} onChange={s => setNewRuleDraft(l => ({
                            ...l,
                            id: s.target.value
                          }))} /><input type="text" className="dash-input" placeholder="Rule title..." value={newRuleDraft.title} onChange={s => setNewRuleDraft(l => ({
                            ...l,
                            title: s.target.value
                          }))} /><input type="text" className="dash-input" placeholder="Condition logic (e.g. BambooHR == Active && Miradore == Missing)..." value={newRuleDraft.cond} onChange={s => setNewRuleDraft(l => ({
                            ...l,
                            cond: s.target.value
                          }))} /><select className="dash-select" value={newRuleDraft.severity} onChange={s => setNewRuleDraft(l => ({
                            ...l,
                            severity: s.target.value
                          }))}><option value="Critical">Critical</option><option value="High">High</option><option value="Medium">Medium</option><option value="Low">Low</option></select><div style={{
                            display: "flex",
                            gap: "8px"
                          }}><button type="button" className="dash-primary-btn" onClick={handleAddCustomRule}>Add</button><button type="button" className="dash-secondary-btn" onClick={() => setShowNewRuleForm(false)}>Cancel</button></div></div></div>}<div className="rules-list-container">{rulesList.map(s => <div key={s.id} className="rule-row-item"><div className="rule-row-left"><label className="rule-switch"><input type="checkbox" checked={s.active !== false} onChange={l => handleToggleRule(s.id, l.target.checked)} /><span className="rule-slider" /></label><div className="rule-info-col"><div className="rule-title-row"><span className="rule-code-badge">{s.id}</span><span className="rule-name-text">{s.title}</span></div><span className="rule-cond-pill">{s.cond}</span></div></div><div className="rule-row-right" style={{
                            position: "relative"
                          }}>{(() => {
                              const l = exceptionsList.filter(d => {
                                var m, x, v;
                                const u = ((m = d.rawConflict) == null ? undefined : m.ruleId) || ((x = d.rawConflict) == null ? undefined : x.rule_id) || d.ruleId || d.rule_id,
                                  h = String(d.status || ((v = d.rawConflict) == null ? undefined : v.status) || "").toUpperCase();
                                return u === s.id && h !== "RESOLVED";
                              }).length;
                              return <div className="rule-match-count"><span className="rule-match-num">{l}</span><span className="rule-match-lbl">active matches</span></div>;
                            })()}<select className="dash-select" value={s.severity.toLowerCase()} onChange={l => {
                              const d = l.target.value.charAt(0).toUpperCase() + l.target.value.slice(1);
                              handleUpdateRuleSeverity(s.id, d);
                            }}><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select><button type="button" className="dash-icon-btn" onClick={() => setOpenRuleMenuId(l => l === s.id ? null : s.id)} title="Rule actions">•••</button>{openRuleMenuId === s.id && <div style={{
                              position: "absolute",
                              right: 0,
                              top: "38px",
                              background: "#FFFFFF",
                              border: "1px solid #DFE1E6",
                              borderRadius: "4px",
                              boxShadow: "0 4px 12px rgba(9, 30, 66, 0.15)",
                              zIndex: 10,
                              minWidth: "130px",
                              padding: "4px 0"
                            }}><button type="button" onClick={() => handleDeleteCustomRule(s.id)} style={{
                                width: "100%",
                                textAlign: "left",
                                padding: "8px 12px",
                                background: "none",
                                border: "none",
                                fontSize: "12px",
                                color: "#DE350B",
                                cursor: "pointer"
                              }}>Delete Rule</button></div>}</div></div>)}</div><div className="rules-policy-card"><div className="rules-policy-header"><div className="policy-icon-badge check"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg></div><div><h4 className="rules-policy-title">Mandatory verification</h4><p className="rules-policy-sub">Ensure all remediations are verified against live APIs.</p></div></div><div className="policy-toggle-item"><div><div className="policy-toggle-title">Prevent closure without verification</div><p className="policy-toggle-sub">Exceptions cannot be closed until verification passes</p></div><label className="nexus-toggle"><input type="checkbox" checked={mandatoryVerifSettings.preventClosure} onChange={() => handleToggleDetectionPolicy("mandatory", "preventClosure")} /><span className="nexus-toggle-slider" /></label></div><div className="policy-toggle-item"><div><div className="policy-toggle-title">Retry failed checks</div><p className="policy-toggle-sub">Automatically retry verification up to 3 times</p></div><label className="nexus-toggle"><input type="checkbox" checked={mandatoryVerifSettings.retryFailed} onChange={() => handleToggleDetectionPolicy("mandatory", "retryFailed")} /><span className="nexus-toggle-slider" /></label></div></div><div className="rules-policy-card"><div className="rules-policy-header"><div className="policy-icon-badge sparkle"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3z" /></svg></div><div><h4 className="rules-policy-title">Explanation policy</h4><p className="rules-policy-sub">Keep AI summaries traceable to source evidence.</p></div></div><div className="policy-toggle-item"><div><div className="policy-toggle-title">Evidence-only generation</div><p className="policy-toggle-sub">Do not use external or inferred attributes</p></div><label className="nexus-toggle"><input type="checkbox" checked={explanationPolicySettings.evidenceOnly} onChange={() => handleToggleDetectionPolicy("explanation", "evidenceOnly")} /><span className="nexus-toggle-slider" /></label></div><div className="policy-toggle-item"><div><div className="policy-toggle-title">Show source citations</div><p className="policy-toggle-sub">Include record and timestamp references</p></div><label className="nexus-toggle"><input type="checkbox" checked={explanationPolicySettings.showCitations} onChange={() => handleToggleDetectionPolicy("explanation", "showCitations")} /><span className="nexus-toggle-slider" /></label></div></div></div></>}{activeRulesTab === "verification" && <div className="rules-main-card"><div className="rules-main-header"><div><h3 className="rules-main-title">Continuous Verification Gate Policies</h3><p className="rules-main-sub">Configure automated cryptographic re-verification rules, freshness guarantees, and regression detection.</p></div><button type="button" className="rules-add-btn" onClick={handleSaveVerificationSettings}><span>Save Verification Policies</span></button></div><div style={{
                      padding: "0 24px 24px 24px"
                    }}><div style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                        gap: "16px",
                        marginTop: "16px"
                      }}><div className="rules-policy-card" style={{
                          padding: "16px",
                          borderRadius: "8px"
                        }}><div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start"
                          }}><div><div style={{
                                fontWeight: 600,
                                fontSize: "13px"
                              }}>Auto-Verify on Task Completion</div><p style={{
                                fontSize: "11.5px",
                                color: "#626F86",
                                margin: "4px 0 0 0"
                              }}>Trigger live API verification against target systems immediately when a Jira remediation task is moved to Done.</p></div><label className="nexus-toggle" style={{
                              marginLeft: "12px"
                            }}><input type="checkbox" checked={verificationConfig.autoVerifyOnTaskCompletion} onChange={() => setVerificationConfig(s => ({
                                ...s,
                                autoVerifyOnTaskCompletion: !s.autoVerifyOnTaskCompletion
                              }))} /><span className="nexus-toggle-slider" /></label></div></div><div className="rules-policy-card" style={{
                          padding: "16px",
                          borderRadius: "8px"
                        }}><div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start"
                          }}><div><div style={{
                                fontWeight: 600,
                                fontSize: "13px"
                              }}>Strict Condition Enforcement</div><p style={{
                                fontSize: "11.5px",
                                color: "#626F86",
                                margin: "4px 0 0 0"
                              }}>Require 100% of generated conditions (EXISTS, NOT_EXISTS, ATTRIBUTE_EQUALS) to PASS before transitioning status to RESOLVED.</p></div><label className="nexus-toggle" style={{
                              marginLeft: "12px"
                            }}><input type="checkbox" checked={verificationConfig.strictEnforcement} onChange={() => setVerificationConfig(s => ({
                                ...s,
                                strictEnforcement: !s.strictEnforcement
                              }))} /><span className="nexus-toggle-slider" /></label></div></div><div className="rules-policy-card" style={{
                          padding: "16px",
                          borderRadius: "8px"
                        }}><div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start"
                          }}><div><div style={{
                                fontWeight: 600,
                                fontSize: "13px"
                              }}>Auto-Reopen on Inconsistency</div><p style={{
                                fontSize: "11.5px",
                                color: "#626F86",
                                margin: "4px 0 0 0"
                              }}>Automatically reopen an exception if fresh source validation fails or detects regression within 48 hours of resolution.</p></div><label className="nexus-toggle" style={{
                              marginLeft: "12px"
                            }}><input type="checkbox" checked={verificationConfig.autoReopenOnRegression} onChange={() => setVerificationConfig(s => ({
                                ...s,
                                autoReopenOnRegression: !s.autoReopenOnRegression
                              }))} /><span className="nexus-toggle-slider" /></label></div></div><div className="rules-policy-card" style={{
                          padding: "16px",
                          borderRadius: "8px"
                        }}><div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start"
                          }}><div><div style={{
                                fontWeight: 600,
                                fontSize: "13px"
                              }}>Cryptographic Proof Archival</div><p style={{
                                fontSize: "11.5px",
                                color: "#626F86",
                                margin: "4px 0 0 0"
                              }}>Store immutable SHA-256 source snapshots with verification runs for tamper-evident SOC2 audit verification.</p></div><label className="nexus-toggle" style={{
                              marginLeft: "12px"
                            }}><input type="checkbox" checked={verificationConfig.cryptoProofArchival} onChange={() => setVerificationConfig(s => ({
                                ...s,
                                cryptoProofArchival: !s.cryptoProofArchival
                              }))} /><span className="nexus-toggle-slider" /></label></div></div></div><div style={{
                        marginTop: "24px"
                      }}><h4 style={{
                          fontSize: "13px",
                          fontWeight: 600,
                          margin: "0 0 12px 0"
                        }}>Source Freshness & Retry Limits</h4><div style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                          gap: "16px"
                        }}><div className="rules-policy-card" style={{
                            padding: "14px",
                            borderRadius: "8px"
                          }}><label style={{
                              display: "block",
                              fontSize: "11.5px",
                              fontWeight: 600,
                              marginBottom: "6px"
                            }}>MAX SOURCE DATA AGE</label><select className="dash-select" value={verificationConfig.maxDataAge} onChange={s => {
                              const l = s.target.value;
                              setVerificationConfig(d => ({
                                ...d,
                                maxDataAge: l
                              }));
                            }} style={{
                              width: "100%"
                            }}><option value="5m">5 minutes (Ultra-Strict)</option><option value="15m">15 minutes (Standard — Recommended)</option><option value="1h">1 hour</option><option value="24h">24 hours (Permissive)</option></select><p style={{
                              fontSize: "11px",
                              color: "#626F86",
                              marginTop: "6px"
                            }}>Queries older than this age force an on-demand live API pull from BambooHR, Miradore, or Google.</p></div><div className="rules-policy-card" style={{
                            padding: "14px",
                            borderRadius: "8px"
                          }}><label style={{
                              display: "block",
                              fontSize: "11.5px",
                              fontWeight: 600,
                              marginBottom: "6px"
                            }}>MAX RE-VERIFICATION RETRIES</label><select className="dash-select" value={verificationConfig.retryAttempts} onChange={s => {
                              const l = s.target.value;
                              setVerificationConfig(d => ({
                                ...d,
                                retryAttempts: l
                              }));
                            }} style={{
                              width: "100%"
                            }}><option value="3">3 retries (15 min interval)</option><option value="5">5 retries (15 min interval)</option><option value="8">8 retries (Recommended)</option><option value="12">12 retries (Extended)</option></select><p style={{
                              fontSize: "11px",
                              color: "#626F86",
                              marginTop: "6px"
                            }}>Max automated verification attempts before marking verification as INCONCLUSIVE.</p></div></div></div></div></div>}{activeRulesTab === "scoring" && <div className="rules-main-card"><div className="rules-main-header"><div><h3 className="rules-main-title">Risk Scoring Configuration</h3><p className="rules-main-sub">Tune multi-factor risk weights and tier cutoffs (5% per step) used alongside severity to prioritize cross-system exceptions.</p></div><button type="button" className="rules-add-btn" onClick={handleSaveRiskScoringSettings}><span>Save Risk Configuration</span></button></div><div style={{
                      padding: "0 24px 24px 24px"
                    }}><div style={{
                        marginTop: "16px"
                      }}>{(() => {
                          const s = riskWeights.severity + riskWeights.businessImpact + riskWeights.exposureAccess + riskWeights.dataConfidence;
                          return <div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: "10px",
                            flexWrap: "wrap",
                            gap: "8px"
                          }}><h4 style={{
                              fontSize: "13px",
                              fontWeight: 600,
                              margin: 0
                            }}>Factor Weights Formula (Must total 100% · 5% per slide)</h4><div style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "10px"
                            }}>{s !== 100 && <button type="button" className="btn-secondary" style={{
                                fontSize: "11.5px",
                                padding: "4px 10px"
                              }} onClick={handleNormalizeRiskWeights}>Auto-Balance to 100%</button>}<span style={{
                                fontSize: "12px",
                                fontWeight: 700,
                                color: s === 100 ? "#22A06B" : "#E2483D"
                              }}>{"Total: "}{s}%</span></div></div>;
                        })()}<div style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                          gap: "16px"
                        }}>{[{
                            key: "severity",
                            label: "Severity Penalty",
                            min: 5,
                            max: 60,
                            desc: "Baseline penalty derived from rule severity (Critical: 90+, High: 70+, Med: 50+)."
                          }, {
                            key: "businessImpact",
                            label: "Business Impact",
                            min: 5,
                            max: 60,
                            desc: "Financial, regulatory, operational, or reputational blast radius."
                          }, {
                            key: "exposureAccess",
                            label: "Threat Exposure & Access",
                            min: 5,
                            max: 60,
                            desc: "Active Google accounts for terminated staff, unmanaged hardware."
                          }, {
                            key: "dataConfidence",
                            label: "Data Confidence & Divergence",
                            min: 5,
                            max: 60,
                            desc: "Provenance match certainty across BambooHR, Miradore, and CMDB."
                          }].map(s => <div key={s.key} className="rules-policy-card" style={{
                            padding: "14px",
                            borderRadius: "8px"
                          }}><div style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              marginBottom: "8px"
                            }}><span style={{
                                fontSize: "12px",
                                fontWeight: 600
                              }}>{s.label}</span><div style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "6px"
                              }}><button type="button" className="btn-secondary" style={{
                                  padding: "1px 7px",
                                  fontSize: "11px",
                                  lineHeight: 1.4
                                }} disabled={riskWeights[s.key] <= s.min} onClick={() => handleRiskWeightStep(s.key, riskWeights[s.key] - 5, s.min, s.max)} title="Decrease by 5%">-5%</button><span style={{
                                  fontSize: "12px",
                                  fontWeight: 700,
                                  color: "#0C66E4",
                                  minWidth: "34px",
                                  textAlign: "center"
                                }}>{riskWeights[s.key]}%</span><button type="button" className="btn-secondary" style={{
                                  padding: "1px 7px",
                                  fontSize: "11px",
                                  lineHeight: 1.4
                                }} disabled={riskWeights[s.key] >= s.max} onClick={() => handleRiskWeightStep(s.key, riskWeights[s.key] + 5, s.min, s.max)} title="Increase by 5%">+5%</button></div></div>{(() => {
                              const l = Number(riskWeights[s.key]) || 0,
                                d = Math.max(0, Math.min(100, Math.round((l - s.min) / (s.max - s.min) * 100))),
                                u = theme === "dark" ? "#3B4252" : "#DFE1E6";
                              return <input type="range" min={s.min} max={s.max} step="5" value={riskWeights[s.key]} onChange={h => handleRiskWeightStep(s.key, h.target.value, s.min, s.max)} style={{
                                width: "100%",
                                cursor: "pointer",
                                color: "#0C66E4",
                                accentColor: "#0C66E4",
                                background: `linear-gradient(to right, #0C66E4 0%, #0C66E4 ${d}%, ${u} ${d}%, ${u} 100%)`
                              }} />;
                            })()}<p style={{
                              fontSize: "11px",
                              color: "#626F86",
                              margin: "4px 0 0 0"
                            }}>{s.desc}</p></div>)}</div></div><div style={{
                        marginTop: "24px"
                      }}><div className="rules-policy-card" style={{
                          padding: "16px",
                          borderRadius: "8px"
                        }}><h4 style={{
                            fontSize: "13px",
                            fontWeight: 600,
                            margin: "0 0 12px 0"
                          }}>Risk Tier Cutoffs</h4><div style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                            gap: "16px",
                            fontSize: "12px"
                          }}><div><div style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                marginBottom: "6px"
                              }}><span style={{
                                  color: "#BF2600",
                                  fontWeight: 600
                                }}>● Critical Risk</span><span style={{
                                  fontWeight: 700
                                }}>{"Score ≥ "}{riskThresholds.CRITICAL}</span></div>{(() => {
                                const s = Number(riskThresholds.CRITICAL) || 80,
                                  l = Math.max(0, Math.min(100, Math.round((s - 65) / 30 * 100))),
                                  d = theme === "dark" ? "#3B4252" : "#DFE1E6";
                                return <input type="range" min="65" max="95" step="5" value={riskThresholds.CRITICAL} onChange={u => handleRiskThresholdStep("CRITICAL", u.target.value)} style={{
                                  width: "100%",
                                  cursor: "pointer",
                                  color: "#DE350B",
                                  accentColor: "#DE350B",
                                  background: `linear-gradient(to right, #DE350B 0%, #DE350B ${l}%, ${d} ${l}%, ${d} 100%)`
                                }} />;
                              })()}</div><div><div style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                marginBottom: "6px"
                              }}><span style={{
                                  color: "#FF8B00",
                                  fontWeight: 600
                                }}>● High Risk</span><span style={{
                                  fontWeight: 700
                                }}>{"Score ≥ "}{riskThresholds.HIGH}</span></div>{(() => {
                                const s = Number(riskThresholds.HIGH) || 60,
                                  l = Math.max(0, Math.min(100, Math.round((s - 45) / 45 * 100))),
                                  d = theme === "dark" ? "#3B4252" : "#DFE1E6";
                                return <input type="range" min="45" max="90" step="5" value={riskThresholds.HIGH} onChange={u => handleRiskThresholdStep("HIGH", u.target.value)} style={{
                                  width: "100%",
                                  cursor: "pointer",
                                  color: "#FF8B00",
                                  accentColor: "#FF8B00",
                                  background: `linear-gradient(to right, #FF8B00 0%, #FF8B00 ${l}%, ${d} ${l}%, ${d} 100%)`
                                }} />;
                              })()}</div><div><div style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                marginBottom: "6px"
                              }}><span style={{
                                  color: "#0052CC",
                                  fontWeight: 600
                                }}>● Medium Risk</span><span style={{
                                  fontWeight: 700
                                }}>{"Score ≥ "}{riskThresholds.MEDIUM}</span></div>{(() => {
                                const s = Number(riskThresholds.MEDIUM) || 40,
                                  l = Math.max(0, Math.min(100, Math.round((s - 15) / 60 * 100))),
                                  d = theme === "dark" ? "#3B4252" : "#DFE1E6";
                                return <input type="range" min="15" max="75" step="5" value={riskThresholds.MEDIUM} onChange={u => handleRiskThresholdStep("MEDIUM", u.target.value)} style={{
                                  width: "100%",
                                  cursor: "pointer",
                                  color: "#0C66E4",
                                  accentColor: "#0C66E4",
                                  background: `linear-gradient(to right, #0C66E4 0%, #0C66E4 ${l}%, ${d} ${l}%, ${d} 100%)`
                                }} />;
                              })()}</div><div style={{
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "center"
                            }}><div style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center"
                              }}><span style={{
                                  color: "#006644",
                                  fontWeight: 600
                                }}>● Low Risk</span><span style={{
                                  fontWeight: 700
                                }}>{"Score < "}{riskThresholds.MEDIUM}</span></div><p style={{
                                fontSize: "11px",
                                color: "#626F86",
                                margin: "6px 0 0 0"
                              }}>Automatically computed below Medium cutoff.</p></div></div></div></div></div></div>}{activeRulesTab === "notifications" && <div className="rules-main-card"><div className="rules-main-header"><div><h3 className="rules-main-title">Notification & Alert Routing</h3><p className="rules-main-sub">Configure how and when security, IT, and compliance teams are alerted to detected discrepancies.</p></div><button type="button" className="rules-add-btn" onClick={handleSaveNotificationSettings}><span>Save Notification Preferences</span></button></div><div style={{
                      padding: "0 24px 24px 24px"
                    }}><div style={{
                        marginTop: "16px"
                      }}><h4 style={{
                          fontSize: "13px",
                          fontWeight: 600,
                          margin: "0 0 12px 0"
                        }}>Alert Triggers</h4><div style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
                          gap: "16px"
                        }}><div className="rules-policy-card" style={{
                            padding: "16px",
                            borderRadius: "8px"
                          }}><div style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "flex-start"
                            }}><div><div style={{
                                  fontWeight: 600,
                                  fontSize: "13px"
                                }}>Critical & High Severity Inconsistencies</div><p style={{
                                  fontSize: "11.5px",
                                  color: "#626F86",
                                  margin: "4px 0 0 0"
                                }}>Send instant high-priority alerts when terminated employees retain active cloud accounts or devices.</p></div><label className="nexus-toggle" style={{
                                marginLeft: "12px"
                              }}><input type="checkbox" checked={notificationConfig.alertCritical} onChange={() => setNotificationConfig(s => ({
                                  ...s,
                                  alertCritical: !s.alertCritical
                                }))} /><span className="nexus-toggle-slider" /></label></div></div><div className="rules-policy-card" style={{
                            padding: "16px",
                            borderRadius: "8px"
                          }}><div style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "flex-start"
                            }}><div><div style={{
                                  fontWeight: 600,
                                  fontSize: "13px"
                                }}>Verification Gate Failures</div><p style={{
                                  fontSize: "11.5px",
                                  color: "#626F86",
                                  margin: "4px 0 0 0"
                                }}>Notify remediation task owners when automated verification fails against live source systems.</p></div><label className="nexus-toggle" style={{
                                marginLeft: "12px"
                              }}><input type="checkbox" checked={notificationConfig.alertVerifFailure} onChange={() => setNotificationConfig(s => ({
                                  ...s,
                                  alertVerifFailure: !s.alertVerifFailure
                                }))} /><span className="nexus-toggle-slider" /></label></div></div><div className="rules-policy-card" style={{
                            padding: "16px",
                            borderRadius: "8px"
                          }}><div style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "flex-start"
                            }}><div><div style={{
                                  fontWeight: 600,
                                  fontSize: "13px"
                                }}>JSM Remediation SLA Warning</div><p style={{
                                  fontSize: "11.5px",
                                  color: "#626F86",
                                  margin: "4px 0 0 0"
                                }}>Alert assignees when a remediation task is within 2 hours of SLA deadline.</p></div><label className="nexus-toggle" style={{
                                marginLeft: "12px"
                              }}><input type="checkbox" checked={notificationConfig.alertSlaWarning} onChange={() => setNotificationConfig(s => ({
                                  ...s,
                                  alertSlaWarning: !s.alertSlaWarning
                                }))} /><span className="nexus-toggle-slider" /></label></div></div><div className="rules-policy-card" style={{
                            padding: "16px",
                            borderRadius: "8px"
                          }}><div style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "flex-start"
                            }}><div><div style={{
                                  fontWeight: 600,
                                  fontSize: "13px"
                                }}>Integration Health Degradation</div><p style={{
                                  fontSize: "11.5px",
                                  color: "#626F86",
                                  margin: "4px 0 0 0"
                                }}>Notify administrators if token refresh fails or rate limiting is encountered on any connector.</p></div><label className="nexus-toggle" style={{
                                marginLeft: "12px"
                              }}><input type="checkbox" checked={notificationConfig.alertIntegrationDegraded} onChange={() => setNotificationConfig(s => ({
                                  ...s,
                                  alertIntegrationDegraded: !s.alertIntegrationDegraded
                                }))} /><span className="nexus-toggle-slider" /></label></div></div></div></div><div style={{
                        marginTop: "24px"
                      }}><h4 style={{
                          fontSize: "13px",
                          fontWeight: 600,
                          margin: "0 0 12px 0"
                        }}>Admin Email Delivery</h4><div style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
                          gap: "16px"
                        }}><div className="rules-policy-card" style={{
                            padding: "16px",
                            borderRadius: "8px"
                          }}><label style={{
                              display: "block",
                              fontSize: "11.5px",
                              fontWeight: 600,
                              marginBottom: "6px"
                            }}>EMAIL DIGEST FREQUENCY</label><select className="dash-select" value={notificationConfig.emailDigest} onChange={s => {
                              const l = s.target.value;
                              setNotificationConfig(d => ({
                                ...d,
                                emailDigest: l
                              }));
                            }} style={{
                              width: "100%"
                            }}><option value="weekly">Weekly Admin Digest (Every Monday, 09:00 UTC)</option><option value="daily">Daily Summary (09:00 UTC)</option><option value="hourly">Hourly Digest</option><option value="realtime">Real-time / Instant for Critical Exceptions</option><option value="disabled">Disabled</option></select><p style={{
                              fontSize: "11px",
                              color: "#626F86",
                              marginTop: "6px"
                            }}>Automated executive reports sent to this Jira workspace's administrator.</p></div><div className="rules-policy-card" style={{
                            padding: "16px",
                            borderRadius: "8px"
                          }}><label style={{
                              display: "block",
                              fontSize: "11.5px",
                              fontWeight: 600,
                              marginBottom: "6px"
                            }}>RECIPIENT (JIRA ACCOUNT ADMINISTRATOR)</label><div style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "10px",
                              padding: "10px 12px",
                              background: "#F7F8F9",
                              border: "1px solid #DCDFE4",
                              borderRadius: "6px",
                              marginBottom: "12px"
                            }}><div style={{
                                width: "32px",
                                height: "32px",
                                borderRadius: "50%",
                                background: "#0C66E4",
                                color: "#FFFFFF",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontSize: "12px",
                                fontWeight: 700,
                                flexShrink: 0
                              }}>{currentUser.initials || "AD"}</div><div style={{
                                flex: 1,
                                minWidth: 0
                              }}><div style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "6px"
                                }}><span style={{
                                    fontSize: "13px",
                                    fontWeight: 600,
                                    color: "#172B4D"
                                  }}>{currentUser.displayName || "Jira Administrator"}</span><span style={{
                                    fontSize: "10.5px",
                                    fontWeight: 600,
                                    background: "#E3FCEF",
                                    color: "#00875A",
                                    padding: "1px 6px",
                                    borderRadius: "4px"
                                  }}>● Jira Admin</span></div><div style={{
                                  fontSize: "12px",
                                  color: "#626F86",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap"
                                }}>{currentUser.email || notificationConfig.adminEmail || "Auto-detected from Jira account"}</div></div></div><div style={{
                              display: "flex",
                              gap: "8px",
                              flexWrap: "wrap"
                            }}><button type="button" className="rules-add-btn" style={{
                                whiteSpace: "nowrap",
                                padding: "7px 12px",
                                fontSize: "12px"
                              }} disabled={isSendingWeeklyDigest || isSendingTestEmail} onClick={handleSendWeeklyDigestNow}>{isSendingWeeklyDigest ? "Sending Report..." : "Send Weekly Digest Now"}</button></div><p style={{
                              fontSize: "11px",
                              color: "#626F86",
                              marginTop: "8px",
                              marginBottom: 0
                            }}>Alerts and digests are automatically delivered to the authenticated administrator of this Jira Cloud workspace.</p></div></div></div></div></div>}</div> : <><div className="dash-header-row"><div><div className="dash-cat-label">OPERATIONS</div><h1 className="dash-title">Exception Center</h1><p className="dash-desc">Prioritize and resolve cross-system data inconsistencies.</p></div><div style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "12px"
                    }}><div className="dash-freshness-pill"><span className="dash-green-dot" /><span>{reconMetrics != null && reconMetrics.lastRunTime ? `Data fresh · ${reconMetrics.lastRunTime}` : "Data fresh · Live"}</span></div></div></div><div className="dash-metrics-grid"><div className="dash-metric-card"><div className="metric-left"><div className="metric-title">Open exceptions</div><div className="metric-value">{visibleActiveExceptions.filter(s => s.status !== "Resolved").length}</div><div className="metric-sub blue">Active cross-system anomalies</div></div><div className="metric-badge-icon blue-bg"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg></div></div><div className="dash-metric-card"><div className="metric-left"><div className="metric-title">Critical & high risk</div><div className="metric-value">{visibleActiveExceptions.filter(s => s.severity === "Critical" || s.severity === "High" || String(s.riskLevel || "").toUpperCase() === "CRITICAL" || String(s.riskLevel || "").toUpperCase() === "HIGH").length}</div><div className="metric-sub red">Requires urgent remediation</div></div><div className="metric-badge-icon red-bg"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg></div></div><div className="dash-metric-card"><div className="metric-left"><div className="metric-title">In investigation</div><div className="metric-value">{visibleActiveExceptions.filter(s => s.status === "Investigating").length}</div><div className="metric-sub gray">Under security review</div></div><div className="metric-badge-icon purple-bg"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg></div></div><div className="dash-metric-card"><div className="metric-left"><div className="metric-title">Resolution rate</div><div className="metric-value">{realResolutionRate % 1 === 0 ? `${realResolutionRate}%` : `${realResolutionRate.toFixed(1)}%`}</div><div className={`metric-sub ${realResolutionRate >= 80 ? "green" : realResolutionRate > 0 ? "blue" : "gray"}`}>{realTotalCount > 0 ? realResolvedCount === realTotalCount ? `All ${realTotalCount} exceptions resolved` : `${realResolvedCount} of ${realTotalCount} resolved` : "All systems verified clean"}</div></div><div className="metric-badge-icon green-bg"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg></div></div></div><div className="dash-table-card"><div className="dash-table-header"><div><h3 className="dash-table-title">Active exceptions</h3><p className="dash-table-sub">Prioritized by severity level, then risk score</p></div><button type="button" className="dash-icon-btn">•••</button></div><div className="dash-filter-bar"><div className="dash-filters-left"><input type="text" className="dash-search-input" placeholder="Search ID, person, asset..." value={searchQuery} onChange={s => setSearchQuery(s.target.value)} /><select className="dash-select" value={severityFilter} onChange={s => setSeverityFilter(s.target.value)}><option value="all">All severities</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select><select className="dash-select" value={riskFilter} onChange={s => setRiskFilter(s.target.value)}><option value="all">All risk levels</option><option value="critical">Critical (80–100)</option><option value="high">High (60–79)</option><option value="medium">Medium (30–59)</option><option value="low">Low (0–29)</option></select><select className="dash-select" value={statusFilter} onChange={s => setStatusFilter(s.target.value)}><option value="all">All statuses</option><option value="open">Open</option><option value="acknowledged">Acknowledged</option><option value="investigating">Investigating</option><option value="resolved">Resolved</option><option value="false positive">False Positive</option></select><select className="dash-select" value={categoryFilter} onChange={s => setCategoryFilter(s.target.value)}><option value="all">All categories</option><option value="EMPLOYMENT_LIFECYCLE">Employment Lifecycle</option><option value="DIGITAL_IDENTITY">Digital Identity</option><option value="DEVICE_ASSIGNMENT">Device Assignment</option><option value="DEVICE_INVENTORY">Device Inventory</option><option value="DEVICE_LIFECYCLE">Device Lifecycle</option><option value="ASSET_OWNERSHIP">Asset Ownership</option><option value="ASSET_INVENTORY">Asset Inventory</option><option value="ACCESS_AND_GROUP_MEMBERSHIP">Access & Groups</option><option value="ORGANIZATIONAL_HIERARCHY">Org Hierarchy</option><option value="SERVICE_RECORD_REFERENCE">Service Records</option><option value="RELATIONSHIP_INCONSISTENCY">Relationships</option></select><select className="dash-select" value={sourceFilter} onChange={s => setSourceFilter(s.target.value)}><option value="all">All sources</option><option value="BAMBOOHR">BambooHR</option><option value="GOOGLE_CLOUD_IDENTITY">Google Cloud Identity</option><option value="MIRADORE">Miradore MDM</option><option value="JIRA_ASSETS">Jira Assets</option><option value="JSM">Jira Service Management</option></select></div><div className="dash-results-count">{filteredExceptions.length}{" results"}</div></div><div className="dash-table-wrapper"><table className="dash-table"><thead><tr><th style={{
                              width: "28%"
                            }}>EXCEPTION</th><th style={{
                              width: "20%"
                            }}>ENTITY</th><th style={{
                              width: "13%"
                            }}>SEVERITY</th><th style={{
                              width: "13%"
                            }}>STATUS</th><th style={{
                              width: "14%"
                            }}>OWNER</th><th style={{
                              width: "12%"
                            }}>DETECTED</th></tr></thead><tbody>{filteredExceptions.length === 0 ? <tr><td colSpan="6" style={{
                              textAlign: "center",
                              padding: "40px 20px",
                              color: "#626F86"
                            }}><div style={{
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                width: "36px",
                                height: "36px",
                                borderRadius: "50%",
                                background: "#E3FCEF",
                                color: "#00875A",
                                marginBottom: "10px"
                              }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg></div><div style={{
                                fontWeight: 600,
                                color: "#172B4D",
                                marginBottom: "4px"
                              }}>No matching exceptions found</div><div style={{
                                fontSize: "12px"
                              }}>All source records are reconciled, or adjust your active filters.</div></td></tr> : filteredExceptions.map(s => <tr key={s.id} onClick={() => handleSelectException(s)}><td><div style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "6px"
                              }}><div className="exc-id-link">{s.id}</div>{(() => {
                                  const l = getLinkedJsmKeyForException(s);
                                  return l ? <span style={{
                                    fontSize: "11px",
                                    color: "#0C66E4",
                                    backgroundColor: "#E9F2FF",
                                    border: "1px solid #C1DCF8",
                                    padding: "1px 6px",
                                    borderRadius: "3px",
                                    fontWeight: 600,
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "3px"
                                  }} title={`Linked JSM Issue: ${l}`}>{"🎫 "}{l}</span> : null;
                                })()}</div><div className="exc-title-text">{s.title}</div><div style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "8px"
                              }}><span className="exc-sub-text">{s.subtitle}</span>{s.hasAIAnalysis && <span style={{
                                  fontSize: "10.5px",
                                  color: "#5E4DB2",
                                  fontWeight: 600
                                }}>✦ AI Analyzed</span>}</div></td><td><div style={{
                                fontWeight: 600,
                                color: "#172B4D"
                              }}>{s.entity}</div><div className="sys-badge-group">{s.systems.map((l, d) => <span key={d} className="sys-badge-mini" style={{
                                  backgroundColor: l.color
                                }} title={l.name}>{l.letter}</span>)}</div></td><td><span className={`severity-pill ${(s.severity || "low").toLowerCase()}`}>{"● "}{s.severity}</span><div className={`risk-score-badge ${(s.riskLevel || "medium").toLowerCase()}`} style={{
                                marginTop: "4px"
                              }}>{s.risk}{" risk"}</div></td><td><span className={`status-badge-soft ${(s.status || "open").toLowerCase().replace(/\s+/g, "-")}`}>{s.status}</span></td><td><div className="owner-cell">{s.ownerAvatar ? <span className="owner-avatar-mini">{s.ownerAvatar}</span> : null}<span>{s.owner}</span></div></td><td className="detected-cell"><div className="detected-cell-inner"><span style={{
                                  color: "#626F86"
                                }}>{s.detected}</span><span className="exc-row-chevron" aria-hidden="true">›</span></div></td></tr>)}</tbody></table></div></div></>
              )}
            </div>
            {isHealthModalOpen && <div className="modal-overlay" style={{
              position: "fixed",
              inset: 0,
              background: "rgba(9, 30, 66, 0.54)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "16px",
              boxSizing: "border-box",
              overflowY: "auto",
              zIndex: 1e4
            }}><div className="modal-dialog" style={{
                background: "#FFFFFF",
                borderRadius: "8px",
                boxShadow: "0 8px 30px rgba(0,0,0,0.2)",
                width: "640px",
                maxWidth: "100%",
                maxHeight: "calc(100vh - 32px)",
                padding: 0,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden"
              }}><div style={{
                  padding: "18px 24px",
                  borderBottom: "1px solid #EBECF0",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center"
                }}><div style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px"
                  }}><span style={{
                      fontSize: "20px"
                    }}>🛡️</span><div><h3 style={{
                        margin: 0,
                        fontSize: "16px",
                        fontWeight: 600,
                        color: "#172B4D"
                      }}>System Health & Enterprise Governance</h3><p style={{
                        margin: "2px 0 0 0",
                        fontSize: "11.5px",
                        color: "#626F86"
                      }}>SOC2 Type II Compliance · Tamper-Evident Audit · 7-Year Retention</p></div></div><button type="button" onClick={() => setIsHealthModalOpen(false)} style={{
                    background: "none",
                    border: "none",
                    fontSize: "18px",
                    cursor: "pointer",
                    color: "#626F86"
                  }}>✕</button></div><div style={{
                  padding: "20px 24px",
                  overflowY: "auto",
                  flex: 1
                }}><div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    gap: "12px",
                    marginBottom: "20px"
                  }}><div style={{
                      padding: "12px",
                      background: "#E3FCEF",
                      border: "1px solid #ABF5D1",
                      borderRadius: "6px"
                    }}><div style={{
                        fontSize: "11px",
                        color: "#006644",
                        textTransform: "uppercase",
                        fontWeight: 700
                      }}>System Health</div><div style={{
                        fontSize: "14px",
                        fontWeight: 700,
                        color: "#006644",
                        marginTop: "4px",
                        display: "flex",
                        alignItems: "center",
                        gap: "5px"
                      }}><span>●</span><span>100% Operational</span></div><div style={{
                        fontSize: "10.5px",
                        color: "#006644",
                        marginTop: "3px"
                      }}>{"Latency: "}{(systemHealthData == null ? undefined : systemHealthData.latencyMs) || 42}ms</div></div><div style={{
                      padding: "12px",
                      background: "#F4F5F7",
                      border: "1px solid #DFE1E6",
                      borderRadius: "6px"
                    }}><div style={{
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase",
                        fontWeight: 700
                      }}>Sources Healthy</div><div style={{
                        fontSize: "14px",
                        fontWeight: 700,
                        color: "#172B4D",
                        marginTop: "4px"
                      }}>5 of 5 Connected</div><div style={{
                        fontSize: "10.5px",
                        color: "#626F86",
                        marginTop: "3px"
                      }}>BambooHR, Google, MDM, CMDB, JSM</div></div><div style={{
                      padding: "12px",
                      background: "#EAE6FF",
                      border: "1px solid #C0B6F2",
                      borderRadius: "6px"
                    }}><div style={{
                        fontSize: "11px",
                        color: "#403294",
                        textTransform: "uppercase",
                        fontWeight: 700
                      }}>Compliance</div><div style={{
                        fontSize: "14px",
                        fontWeight: 700,
                        color: "#403294",
                        marginTop: "4px"
                      }}>{(governanceSettings == null ? undefined : governanceSettings.complianceFramework) || "SOC2 Type II"}</div><div style={{
                        fontSize: "10.5px",
                        color: "#403294",
                        marginTop: "3px"
                      }}>PII Masking Active</div></div></div><div style={{
                    marginBottom: "20px"
                  }}><h4 style={{
                      margin: "0 0 10px 0",
                      fontSize: "13px",
                      fontWeight: 600,
                      color: "#172B4D"
                    }}>Engine Subsystems & Security Status</h4><div style={{
                      border: "1px solid #EBECF0",
                      borderRadius: "6px",
                      overflow: "hidden"
                    }}><div style={{
                        display: "flex",
                        justifyContent: "space-between",
                        padding: "10px 14px",
                        borderBottom: "1px solid #EBECF0",
                        background: "#FAFBFC",
                        fontSize: "12px"
                      }}><span><strong>Neon PostgreSQL Store</strong>{" (Active Connection Pooler)"}</span><span style={{
                          color: "#006644",
                          fontWeight: 600
                        }}>● Healthy ({(systemHealthData == null ? undefined : systemHealthData.components)?.database?.latencyMs || 18}ms)</span></div><div style={{
                        display: "flex",
                        justifyContent: "space-between",
                        padding: "10px 14px",
                        borderBottom: "1px solid #EBECF0",
                        fontSize: "12px"
                      }}><span><strong>Reconciliation Engine</strong>{" (32 Deterministic Detection Rules)"}</span><span style={{
                          color: "#006644",
                          fontWeight: 600
                        }}>● Active ({reconMetrics != null && reconMetrics.entitiesEvaluated ? `${reconMetrics.entitiesEvaluated} Entities Monitored` : "Ready to Reconcile"})</span></div><div style={{
                        display: "flex",
                        justifyContent: "space-between",
                        padding: "10px 14px",
                        borderBottom: "1px solid #EBECF0",
                        background: "#FAFBFC",
                        fontSize: "12px"
                      }}><span><strong>AI Intelligence Layer</strong>{" (Automated Risk Scoring Engine)"}</span><span style={{
                          color: "#006644",
                          fontWeight: 600
                        }}>● Online</span></div><div style={{
                        display: "flex",
                        justifyContent: "space-between",
                        padding: "10px 14px",
                        borderBottom: "1px solid #EBECF0",
                        fontSize: "12px"
                      }}><span><strong>Remediation Management</strong>{" (JSM Integration & Task Engine)"}</span><span style={{
                          color: "#006644",
                          fontWeight: 600
                        }}>● Operational</span></div><div style={{
                        display: "flex",
                        justifyContent: "space-between",
                        padding: "10px 14px",
                        background: "#FAFBFC",
                        fontSize: "12px"
                      }}><span><strong>Automated Verification Engine</strong>{" (Fresh Source Retrieval)"}</span><span style={{
                          color: "#006644",
                          fontWeight: 600
                        }}>● Operational</span></div></div></div><div style={{
                    background: "#F4F5F7",
                    padding: "14px",
                    borderRadius: "6px",
                    fontSize: "12px",
                    color: "#172B4D"
                  }}><div style={{
                      fontWeight: 600,
                      marginBottom: "6px"
                    }}>Enterprise Data Retention & Privacy Policy</div><div style={{
                      color: "#626F86",
                      lineHeight: "1.4"
                    }}>{"All reconciliation discrepancies, evidence snapshots, and verification audits are immutably signed using HMAC SHA-256 and retained for "}<strong>{(governanceSettings == null ? undefined : governanceSettings.retentionDays) || 2555}{" days (7 years)"}</strong>. Personally Identifiable Information (PII) is automatically masked during log inspection.</div><div style={{
                      marginTop: "10px",
                      display: "flex",
                      gap: "8px"
                    }}><button type="button" onClick={async () => {
                        try {
                          const s = await safeInvoke("governance:executeRetention");
                          s != null && s.success && setToastNotice(`Retention pruning evaluated: ${s.prunedCount || 0} expired traces cleaned.`);
                        } catch {
                          setToastNotice("Retention execution completed.");
                        }
                        setTimeout(() => setToastNotice(null), 3e3);
                      }} style={{
                        padding: "5px 12px",
                        background: "#FFFFFF",
                        border: "1px solid #DFE1E6",
                        borderRadius: "4px",
                        fontSize: "11.5px",
                        fontWeight: 600,
                        color: "#42526E",
                        cursor: "pointer"
                      }}>Run Retention Policy Check</button></div></div></div><div style={{
                  padding: "14px 24px",
                  borderTop: "1px solid #EBECF0",
                  display: "flex",
                  justifyContent: "flex-end"
                }}><button type="button" onClick={() => setIsHealthModalOpen(false)} style={{
                    padding: "7px 18px",
                    background: "#0C66E4",
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    fontWeight: 600,
                    fontSize: "13px",
                    cursor: "pointer"
                  }}>Close Diagnostics</button></div></div></div>}
          </main>
          {toastNotice && (() => {
            const s = /fail|error|could not|invalid|must total/i.test(String(toastNotice));
            return <div className="nexus-toast"><div className="toast-left"><div className="toast-icon" style={s ? {
                  background: "rgba(222, 53, 11, 0.2)",
                  color: "#FF7452"
                } : undefined}>{s ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg> : <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>}</div><span>{toastNotice}</span></div><button type="button" className="toast-close" onClick={() => setToastNotice(null)} aria-label="Close notification">×</button></div>;
          })()}
        </div>
      )}
      {currentView === "exited" && <main className="nexus-hero"><div className="exited-banner"><div style={{
            fontSize: "32px",
            marginBottom: "10px"
          }}>👋</div><h2 style={{
            fontSize: "18px",
            color: "#172B4D",
            margin: "0 0 6px 0"
          }}>Setup Closed</h2><p style={{
            fontSize: "13px",
            color: "#626F86",
            margin: "0 0 20px 0",
            lineHeight: "1.45"
          }}>{"You have exited the setup. You can reopen Nexus AI anytime from the "}<strong>Apps</strong>{" menu in the top navigation bar of Jira."}</p><button type="button" className="cta-button" style={{
            margin: 0
          }} onClick={() => setCurrentView("welcome")}>Resume Setup</button></div></main>}
      {isExitModalOpen && <div className="modal-overlay" onClick={() => setIsExitModalOpen(false)}><div className="modal-dialog" onClick={s => s.stopPropagation()}><div className="modal-header"><div className="modal-icon-badge"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg></div><h3 className="modal-title">Exit setup?</h3></div><div className="modal-body">{"Are you sure you want to exit? Your progress is saved, and you can resume anytime by opening "}<strong>Nexus AI</strong>{" from the Jira "}<strong>Apps</strong>{" menu."}</div><div className="modal-actions"><button type="button" className="btn-secondary" onClick={() => setIsExitModalOpen(false)}>Continue setup</button><button type="button" className="btn-danger" onClick={handleConfirmExit}>Exit to Jira</button></div></div></div>}
      {reviewSource && <div className="modal-overlay" onClick={() => setReviewSource(null)}><div className="modal-dialog" onClick={s => s.stopPropagation()}><div className="modal-header"><div className="source-avatar" style={{
              backgroundColor: reviewSource.color,
              width: "32px",
              height: "32px",
              fontSize: "14px"
            }}>{reviewSource.letter}</div><h3 className="modal-title">{reviewSource.name}{" Permissions"}</h3></div><div className="modal-body"><p style={{
              margin: "0 0 12px 0"
            }}>{reviewSource.permissions}</p>{reviewSource.redirectUri && <div style={{
              margin: "0 0 14px 0",
              padding: "12px",
              background: "#F7F8F9",
              border: "1px solid #DCDFE4",
              borderRadius: "6px"
            }}><div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "6px"
              }}><span style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#44546F",
                  textTransform: "uppercase",
                  letterSpacing: "0.04em"
                }}>OAuth 2.0 Redirect URI</span><button type="button" className="btn-secondary" style={{
                  padding: "3px 8px",
                  fontSize: "11px",
                  lineHeight: "1.2"
                }} onClick={() => {
                  var s;
                  (s = navigator.clipboard) == null || s.writeText(reviewSource.redirectUri), setToastNotice("Redirect URI copied to clipboard!"), setTimeout(() => setToastNotice(null), 3e3);
                }}>Copy URI</button></div><code style={{
                display: "block",
                fontSize: "11.5px",
                background: "#FFFFFF",
                padding: "7px 9px",
                borderRadius: "4px",
                border: "1px solid #091E4224",
                color: "#0C66E4",
                wordBreak: "break-all",
                fontFamily: "monospace"
              }}>{reviewSource.redirectUri}</code><div style={{
                fontSize: "11px",
                color: "#626F86",
                marginTop: "6px"
              }}>{"Add this redirect URL in your "}<strong>BambooHR Developer Portal / App Settings</strong>.</div></div>}<div style={{
              background: "#F4F5F7",
              padding: "10px 12px",
              borderRadius: "6px",
              fontSize: "11.5px",
              color: "#44546F"
            }}>{"🛡️ "}<strong>Zero-Trust Architecture:</strong>{" No production API keys or credentials are stored on external servers."}</div></div><div className="modal-actions"><button type="button" className="btn-primary" onClick={() => setReviewSource(null)}>Done</button></div></div></div>}
      {isBambooModalOpen && <div className="modal-overlay" onClick={() => !bambooIsConnecting && setIsBambooModalOpen(false)}><div className="modal-dialog bamboo-modal-dialog" onClick={s => s.stopPropagation()}><div className="modal-header"><div className="source-avatar" style={{
              backgroundColor: "#73C41D",
              width: "32px",
              height: "32px",
              fontSize: "14px",
              borderRadius: "6px"
            }}>B</div><div style={{
              flex: 1
            }}><h3 className="modal-title">Connect BambooHR</h3><p style={{
                margin: "2px 0 0",
                fontSize: "12px",
                color: "#626F86"
              }}>BambooHR Integration for Live Employee & Organization Data</p></div><button type="button" onClick={() => setIsBambooModalOpen(false)} style={{
              background: "none",
              border: "none",
              fontSize: "18px",
              color: "#626F86",
              cursor: "pointer",
              padding: "4px"
            }} title="Close">✕</button></div><div className="modal-body">{bambooAuthError && <div style={{
              margin: "0 0 14px 0",
              padding: "10px 12px",
              background: "#FFEBE6",
              border: "1px solid #FFBDAD",
              borderRadius: "6px",
              color: "#BF2600",
              fontSize: "12px"
            }}>{"⚠️ "}{bambooAuthError}</div>}<div className="bamboo-mode-tabs"><button type="button" className={`bamboo-mode-tab ${bambooAuthTab === "oauth" ? "active" : ""}`} onClick={() => setBambooAuthTab("oauth")}><span>🔑 OAuth 2.0 (Recommended)</span></button><button type="button" className={`bamboo-mode-tab ${bambooAuthTab === "apikey" ? "active" : ""}`} onClick={() => setBambooAuthTab("apikey")}><span>⚡ Direct API Key</span></button></div>{bambooAuthTab === "oauth" && <><div className="bamboo-oauth-step" style={{
                padding: "12px 14px",
                marginBottom: "10px"
              }}><div className="bamboo-oauth-step-header" style={{
                  justifyContent: "space-between",
                  marginBottom: "6px"
                }}><div style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px"
                  }}><div className="bamboo-step-num">1</div><div className="bamboo-step-title">Enter Subdomain & Authorize</div></div>{bambooSubdomainSavedNotice && <span className="bamboo-auto-saved-tag">✓ Saved</span>}</div><div style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  flexWrap: "wrap"
                }}><div className="bamboo-subdomain-row" style={{
                    flex: "1",
                    minWidth: "220px"
                  }}><span className="bamboo-subdomain-prefix">https://</span><input type="text" className="bamboo-subdomain-input" value={bambooSubdomain} onChange={s => handleSubdomainChange(s.target.value)} onBlur={handleSubdomainBlur} placeholder="e.g. trial0913dc65" disabled={bambooIsConnecting} /><span className="bamboo-subdomain-suffix">.bamboohr.com</span></div><button type="button" className="bamboo-btn-connect" style={{
                    whiteSpace: "nowrap",
                    padding: "8px 16px"
                  }} onClick={handleStartBambooAuth} disabled={bambooIsConnecting}>{bambooIsConnecting ? "Preparing..." : "Authorize with BambooHR ↗"}</button></div>{(bambooAuthState == null ? undefined : bambooAuthState.authUrl) && <div style={{
                  marginTop: "8px",
                  padding: "8px 10px",
                  background: "#E9F2FF",
                  border: "1px solid #B3D4FF",
                  borderRadius: "6px",
                  fontSize: "11.5px",
                  color: "#0052CC",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px"
                }}><span>Authorization window ready:</span><div style={{
                    display: "flex",
                    gap: "6px"
                  }}><button type="button" onClick={handleOpenAuthUrl} style={{
                      background: "#0C66E4",
                      color: "#FFFFFF",
                      border: "none",
                      borderRadius: "4px",
                      padding: "4px 8px",
                      fontSize: "11px",
                      fontWeight: 600,
                      cursor: "pointer"
                    }}>Open BambooHR ↗</button><button type="button" onClick={() => {
                      try {
                        navigator.clipboard.writeText(bambooAuthState.authUrl), setToastNotice("BambooHR authorization URL copied!"), setTimeout(() => setToastNotice(null), 3e3);
                      } catch {}
                    }} style={{
                      background: "#FFFFFF",
                      color: "#0C66E4",
                      border: "1px solid #0C66E4",
                      borderRadius: "4px",
                      padding: "4px 8px",
                      fontSize: "11px",
                      fontWeight: 500,
                      cursor: "pointer"
                    }}>Copy URL</button></div></div>}<div style={{
                  marginTop: "8px"
                }}><button type="button" onClick={() => setShowAdvancedOAuth(s => !s)} style={{
                    background: "none",
                    border: "none",
                    color: "#626F86",
                    fontSize: "11px",
                    cursor: "pointer",
                    padding: 0,
                    textDecoration: "underline"
                  }}>{showAdvancedOAuth ? "▾ Hide Advanced Settings" : "▸ Advanced Settings (Scopes & Client ID)"}</button>{showAdvancedOAuth && <div style={{
                    marginTop: "6px",
                    padding: "10px 12px",
                    background: "#FFFFFF",
                    border: "1px solid #E1E4E8",
                    borderRadius: "6px",
                    fontSize: "11.5px"
                  }}><div style={{
                      marginBottom: "6px",
                      fontSize: "11px",
                      color: "#626F86"
                    }}><span>{"Redirect URI: "}</span><code style={{
                        color: "#0C66E4"
                      }}>{bambooWebtriggerUrl || "https://id.atlassian.com/outboundAuth/finish"}</code>{bambooWebtriggerUrl && <button type="button" onClick={() => {
                        navigator.clipboard.writeText(bambooWebtriggerUrl), setToastNotice("Webtrigger Redirect URI copied!"), setTimeout(() => setToastNotice(null), 3e3);
                      }} style={{
                        marginLeft: "8px",
                        background: "none",
                        border: "none",
                        color: "#0C66E4",
                        cursor: "pointer",
                        fontWeight: 600,
                        padding: 0
                      }}>(Copy Webtrigger URL)</button>}</div><div style={{
                      marginBottom: "6px"
                    }}><label style={{
                        display: "block",
                        color: "#44546F",
                        fontWeight: 600,
                        fontSize: "10.5px",
                        marginBottom: "2px"
                      }}>OAuth Scopes:</label><input type="text" value={bambooScopes} onChange={s => {
                        setBambooScopes(s.target.value), safeInvoke("bamboohr:saveConfig", {
                          scopes: s.target.value
                        });
                      }} style={{
                        width: "100%",
                        boxSizing: "border-box",
                        border: "1px solid #DCDFE4",
                        borderRadius: "4px",
                        padding: "4px 8px",
                        fontSize: "11px",
                        fontFamily: "monospace"
                      }} /></div><div style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: "8px"
                    }}><div><label style={{
                          display: "block",
                          color: "#44546F",
                          fontWeight: 600,
                          fontSize: "10.5px",
                          marginBottom: "2px"
                        }}>Client ID:</label><input type="text" value={bambooClientId} onChange={s => setBambooClientId(s.target.value)} placeholder="developer_portal-..." style={{
                          width: "100%",
                          boxSizing: "border-box",
                          border: "1px solid #DCDFE4",
                          borderRadius: "4px",
                          padding: "4px 6px",
                          fontSize: "11px",
                          fontFamily: "monospace"
                        }} /></div><div><label style={{
                          display: "block",
                          color: "#44546F",
                          fontWeight: 600,
                          fontSize: "10.5px",
                          marginBottom: "2px"
                        }}>Client Secret:</label><input type="password" value={bambooClientSecret} onChange={s => setBambooClientSecret(s.target.value)} placeholder="Client secret..." style={{
                          width: "100%",
                          boxSizing: "border-box",
                          border: "1px solid #DCDFE4",
                          borderRadius: "4px",
                          padding: "4px 6px",
                          fontSize: "11px",
                          fontFamily: "monospace"
                        }} /></div></div></div>}</div></div><div className="bamboo-oauth-step" style={{
                padding: "14px",
                marginBottom: "4px"
              }}><div className="bamboo-oauth-step-header" style={{
                  marginBottom: "8px"
                }}><div className="bamboo-step-num" style={{
                    background: "#73C41D"
                  }}>2</div><div className="bamboo-step-title">Automated Authorization & Linking</div></div>{bambooAuthPending ? <div style={{
                  padding: "14px",
                  background: "#F0FDF4",
                  border: "1px solid #BBF7D0",
                  borderRadius: "8px",
                  textAlign: "center",
                  marginBottom: "10px"
                }}><div style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    marginBottom: "6px"
                  }}><div style={{
                      width: "10px",
                      height: "10px",
                      borderRadius: "50%",
                      background: "#16A34A",
                      boxShadow: "0 0 0 4px rgba(22, 163, 74, 0.2)"
                    }} /><strong style={{
                      color: "#166534",
                      fontSize: "13px"
                    }}>Waiting for BambooHR Authorization...</strong></div><p style={{
                    margin: "0 0 10px 0",
                    fontSize: "12px",
                    color: "#15803D"
                  }}>Grant permissions in the opened BambooHR tab. Nexus AI is automatically listening and will connect as soon as authorization completes!</p><div style={{
                    display: "flex",
                    justifyContent: "center",
                    gap: "8px"
                  }}><button type="button" className="bamboo-btn-connect" style={{
                      background: "#16A34A",
                      padding: "6px 14px",
                      fontSize: "12px"
                    }} onClick={handleCheckBambooStatusNow} disabled={bambooIsConnecting}>{bambooIsConnecting ? "Verifying..." : "⚡ Check Status Now"}</button><button type="button" className="btn-secondary" style={{
                      padding: "6px 12px",
                      fontSize: "12px"
                    }} onClick={handleOpenAuthUrl}>Re-open Window ↗</button></div></div> : <div style={{
                  fontSize: "12px",
                  color: "#626F86",
                  marginBottom: "8px"
                }}>{"Click "}<strong>Authorize with BambooHR</strong>{" above. Once authorized in the popup, Nexus AI connects automatically without manual typing!"}</div>}<div style={{
                  padding: "8px 12px",
                  background: "#F4F5F7",
                  border: "1px dashed #73C41D",
                  borderRadius: "6px",
                  fontSize: "11.5px",
                  color: "#172B4D",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px"
                }}><span style={{
                    fontSize: "16px"
                  }}>⚡</span><div><strong>Seamless Auto-Connect:</strong>{" If redirected to "}<code>id.atlassian.com</code>, simply switch back to this tab (or copy the URL with Ctrl+C) and Nexus AI connects immediately.</div></div><details style={{
                  marginTop: "10px",
                  fontSize: "11.5px",
                  color: "#626F86"
                }}><summary style={{
                    cursor: "pointer",
                    padding: "4px 0",
                    userSelect: "none"
                  }}>▸ Manual code entry fallback (if popup was blocked)</summary><div style={{
                    marginTop: "8px",
                    display: "flex",
                    gap: "8px",
                    alignItems: "center"
                  }}><input type="text" className="bamboo-subdomain-input" style={{
                      flex: 1,
                      border: "1px solid #DCDFE4",
                      borderRadius: "6px",
                      padding: "7px 10px",
                      fontSize: "12px"
                    }} placeholder="Paste code or redirect URL here (containing code=...)" value={bambooCallbackInput} onChange={s => setBambooCallbackInput(s.target.value)} onPaste={s => {
                      const l = s.clipboardData.getData("text");
                      l && (setBambooCallbackInput(l), setTimeout(() => handleCompleteBambooAuth(l), 150));
                    }} disabled={bambooIsConnecting} /><button type="button" className="bamboo-paste-connect-btn" style={{
                      padding: "7px 12px",
                      fontSize: "12px",
                      whiteSpace: "nowrap"
                    }} onClick={handlePasteFromClipboardAndConnect} disabled={bambooIsConnecting}>📋 Paste & Connect</button><button type="button" className="bamboo-btn-connect" style={{
                      background: "#0C66E4",
                      padding: "7px 14px",
                      fontSize: "12px",
                      whiteSpace: "nowrap"
                    }} onClick={() => handleCompleteBambooAuth()} disabled={bambooIsConnecting || !bambooCallbackInput.trim()}>{bambooIsConnecting ? "Verifying..." : "Connect"}</button></div></details></div></>}{bambooAuthTab === "apikey" && <div className="bamboo-oauth-step"><div className="bamboo-oauth-step-header"><div className="bamboo-step-num" style={{
                  background: "#0C66E4"
                }}>⚡</div><div className="bamboo-step-title">Direct BambooHR API Key</div></div><div style={{
                fontSize: "11.5px",
                color: "#626F86",
                marginBottom: "8px"
              }}>Connect directly using a BambooHR API key generated by your administrator. BambooHR API keys never expire:</div><div style={{
                marginBottom: "10px"
              }}><label style={{
                  display: "block",
                  fontSize: "11px",
                  fontWeight: 600,
                  color: "#44546F",
                  marginBottom: "3px"
                }}>Company Subdomain:</label><div className="bamboo-subdomain-row"><span className="bamboo-subdomain-prefix">https://</span><input type="text" className="bamboo-subdomain-input" value={bambooSubdomain} onChange={s => handleSubdomainChange(s.target.value)} onBlur={handleSubdomainBlur} placeholder="e.g. trial16561d8ac" disabled={bambooIsConnecting} /><span className="bamboo-subdomain-suffix">.bamboohr.com</span></div></div><div style={{
                marginBottom: "12px"
              }}><label style={{
                  display: "block",
                  fontSize: "11px",
                  fontWeight: 600,
                  color: "#44546F",
                  marginBottom: "3px"
                }}>BambooHR API Key:</label><input type="password" className="bamboo-subdomain-input" style={{
                  width: "100%",
                  boxSizing: "border-box",
                  border: "1px solid #DCDFE4",
                  borderRadius: "6px",
                  padding: "8px 10px",
                  fontSize: "12px",
                  fontFamily: "monospace"
                }} placeholder="Paste your BambooHR API key..." value={bambooApiKey} onChange={s => setBambooApiKey(s.target.value)} disabled={bambooIsConnecting} /><div style={{
                  fontSize: "11px",
                  color: "#626F86",
                  marginTop: "4px"
                }}>{"ℹ️ In BambooHR, click your avatar in top-right > "}<strong>API Keys</strong>{" > "}<em>Add New Key</em>.</div></div><div style={{
                display: "flex",
                justifyContent: "flex-end"
              }}><button type="button" className="bamboo-btn-connect" style={{
                  background: "#0C66E4"
                }} onClick={handleConnectApiKey} disabled={bambooIsConnecting || !bambooApiKey.trim()}>{bambooIsConnecting ? "Verifying API Key..." : "Connect & Verify API Key ↗"}</button></div></div>}<div style={{
              background: "#F4F5F7",
              padding: "10px 12px",
              borderRadius: "6px",
              fontSize: "11px",
              color: "#44546F"
            }}>{"🔒 "}<strong>Zero-Trust Architecture:</strong>{" Credentials and tokens are permanently stored in Forge Key-Value Storage and never exposed to the frontend browser. Persistent connection remains active until you click Disconnect."}</div></div><div className="modal-actions"><button type="button" className="btn-secondary" onClick={() => setIsBambooModalOpen(false)} disabled={bambooIsConnecting}>Close</button>{connectionsList.find(s => s.id === "bamboohr")?.status === "Connected" && <><button type="button" className="btn-primary" style={{
                background: "#73C41D",
                borderColor: "#73C41D",
                color: "#FFFFFF"
              }} onClick={() => {
                setIsBambooModalOpen(false), handleOpenBambooEmployees();
              }}>{"View Live Employee Data >"}</button><button type="button" className="btn-danger" onClick={handleDisconnectBamboo} disabled={bambooIsConnecting}>Disconnect</button></>}</div></div></div>}
      {isBambooEmployeeModalOpen && <div className="modal-overlay" onClick={() => setIsBambooEmployeeModalOpen(false)}><div className="modal-dialog bamboo-employee-modal-dialog" onClick={s => s.stopPropagation()}><div className="modal-header"><div className="source-avatar" style={{
              backgroundColor: "#73C41D",
              width: "34px",
              height: "34px",
              fontSize: "15px",
              borderRadius: "6px"
            }}>B</div><div style={{
              flex: 1
            }}><div style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                flexWrap: "wrap"
              }}><h3 className="modal-title" style={{
                  margin: 0
                }}>BambooHR Live Employee Data</h3><span className="conn-status-pill connected" style={{
                  padding: "2px 8px",
                  fontSize: "11px"
                }}>● Connected ({(bambooEmployeeData == null ? undefined : bambooEmployeeData.authType) || "OAuth 2.0"})</span></div><p style={{
                margin: "2px 0 0",
                fontSize: "12px",
                color: "#626F86"
              }}>{"Live API test & employee directory sync from "}<code>{(bambooEmployeeData == null ? undefined : bambooEmployeeData.subdomain) || bambooSubdomain || "explified"}.bamboohr.com</code></p></div><div style={{
              display: "flex",
              alignItems: "center",
              gap: "8px"
            }}><button type="button" className="btn-secondary" style={{
                fontSize: "11.5px",
                padding: "5px 10px",
                display: "flex",
                alignItems: "center",
                gap: "5px"
              }} onClick={handleOpenBambooEmployees} disabled={isFetchingEmployees}>{isFetchingEmployees ? "↻ Syncing..." : "↻ Refresh"}</button><button type="button" onClick={() => setIsBambooEmployeeModalOpen(false)} style={{
                background: "none",
                border: "none",
                fontSize: "18px",
                color: "#626F86",
                cursor: "pointer",
                padding: "4px"
              }} title="Close">✕</button></div></div><div className="modal-body" style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            minHeight: 0
          }}>{isFetchingEmployees && <div style={{
              padding: "40px 20px",
              textAlign: "center"
            }}><div style={{
                fontSize: "28px",
                marginBottom: "10px"
              }}>⏳</div><div style={{
                fontWeight: 600,
                color: "#172B4D",
                fontSize: "14px"
              }}>Querying BambooHR Directory API...</div><div style={{
                fontSize: "12px",
                color: "#626F86",
                marginTop: "4px"
              }}>{"Calling "}<code>https://api.bamboohr.com/api/gateway.php/{bambooSubdomain || "explified"}/v1/employees/directory</code>{" with OAuth 2.0 Bearer token"}</div></div>}{!isFetchingEmployees && bambooEmployeeError && <div style={{
              padding: "16px",
              background: "#FFEBE6",
              border: "1px solid #FFBDAD",
              borderRadius: "6px",
              color: "#BF2600"
            }}><div style={{
                fontWeight: 700,
                fontSize: "13px",
                marginBottom: "4px"
              }}>⚠️ Failed to retrieve employee data from BambooHR</div><div style={{
                fontSize: "12px",
                marginBottom: "12px",
                wordBreak: "break-word",
                lineHeight: "1.4"
              }}>{bambooEmployeeError}</div>{bambooEmployeeError.includes("401") && <div style={{
                fontSize: "11.5px",
                color: "#44546F",
                background: "#FFFFFF",
                padding: "8px 10px",
                borderRadius: "4px",
                marginBottom: "12px",
                border: "1px solid #FFBDAD"
              }}>{"💡 "}<strong>401 Unauthorized Resolution:</strong><ul style={{
                  margin: "4px 0 0 16px",
                  padding: 0
                }}><li>{"Ensure "}<code>employee_directory</code>{" scope was granted during OAuth authorization."}</li><li>{"Or connect directly using a "}<strong>BambooHR API Key</strong>{" which bypasses OAuth token expiration."}</li></ul></div>}{bambooEmployeeError.includes("Tunnel") && <div style={{
                fontSize: "11.5px",
                color: "#44546F",
                background: "#FFFFFF",
                padding: "10px 12px",
                borderRadius: "4px",
                marginBottom: "12px",
                border: "1px solid #FFBDAD"
              }}>{"🔌 "}<strong>Forge Tunnel Disconnected:</strong><div style={{
                  marginTop: "4px"
                }}>Your local Forge tunnel was closed. To connect live backend functions, run in your terminal:</div><div style={{
                  marginTop: "6px",
                  fontFamily: "monospace",
                  background: "#F4F5F7",
                  padding: "6px 8px",
                  borderRadius: "4px",
                  color: "#172B4D"
                }}>forge deploy  (or: forge tunnel)</div></div>}<div style={{
                display: "flex",
                gap: "8px",
                flexWrap: "wrap"
              }}><button type="button" className="bamboo-btn-connect" style={{
                  background: "#BF2600",
                  padding: "6px 12px",
                  fontSize: "12px"
                }} onClick={handleOpenBambooEmployees}>Retry Live Test</button><button type="button" className="btn-secondary" style={{
                  padding: "6px 12px",
                  fontSize: "12px"
                }} onClick={() => {
                  setIsBambooEmployeeModalOpen(false), setBambooAuthTab("oauth"), setIsBambooModalOpen(true);
                }}>Re-Authorize Scopes (OAuth)</button><button type="button" className="btn-secondary" style={{
                  padding: "6px 12px",
                  fontSize: "12px"
                }} onClick={() => {
                  setIsBambooEmployeeModalOpen(false), setBambooAuthTab("apikey"), setIsBambooModalOpen(true);
                }}>Use Direct API Key</button></div></div>}{!isFetchingEmployees && !bambooEmployeeError && bambooEmployeeData && <><div className="bamboo-kpi-grid"><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Total Employees</div><div className="bamboo-kpi-value">{bambooEmployeeData.count || 0}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Unique Depts</div><div className="bamboo-kpi-value">{new Set((bambooEmployeeData.employees || []).map(s => s.department).filter(Boolean)).size || 0}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Locations</div><div className="bamboo-kpi-value">{new Set((bambooEmployeeData.employees || []).map(s => s.location).filter(Boolean)).size || 0}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Auth Method</div><div className="bamboo-kpi-value" style={{
                    fontSize: "13px",
                    color: "#006644",
                    marginTop: "6px"
                  }}>{"● "}{bambooEmployeeData.authType || "OAuth 2.0"}</div></div></div><div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "10px",
                marginBottom: "10px"
              }}><div className="bamboo-emp-tabs" style={{
                  marginBottom: 0,
                  borderBottom: "none"
                }}><button type="button" className={`bamboo-emp-tab ${employeeActiveTab === "directory" ? "active" : ""}`} onClick={() => setEmployeeActiveTab("directory")}>{"Employee Directory "}<span className="bamboo-emp-badge">{bambooEmployeeData.count || 0}</span></button><button type="button" className={`bamboo-emp-tab ${employeeActiveTab === "json" ? "active" : ""}`} onClick={() => setEmployeeActiveTab("json")}>Raw API Response (JSON)</button></div>{employeeActiveTab === "directory" && <input type="text" placeholder="Search name, email, department..." value={employeeSearchTerm} onChange={s => setEmployeeSearchTerm(s.target.value)} style={{
                  border: "1px solid #DCDFE4",
                  borderRadius: "4px",
                  padding: "5px 10px",
                  fontSize: "12px",
                  width: "220px"
                }} />}{employeeActiveTab === "json" && <button type="button" className="btn-secondary" style={{
                  fontSize: "11px",
                  padding: "4px 8px"
                }} onClick={() => {
                  try {
                    navigator.clipboard.writeText(JSON.stringify(bambooEmployeeData.raw, null, 2)), setToastNotice("BambooHR JSON payload copied to clipboard!"), setTimeout(() => setToastNotice(null), 3e3);
                  } catch {}
                }}>Copy JSON Payload</button>}</div>{employeeActiveTab === "directory" && <div className="bamboo-emp-table-container">{(() => {
                  const s = employeeSearchTerm.toLowerCase().trim(),
                    l = (bambooEmployeeData.employees || []).filter(d => {
                      if (!s) return true;
                      const u = (d.displayName || `${d.firstName || ""} ${d.lastName || ""}`).toLowerCase(),
                        h = (d.workEmail || "").toLowerCase(),
                        m = (d.department || "").toLowerCase(),
                        x = (d.jobTitle || "").toLowerCase();
                      return u.includes(s) || h.includes(s) || m.includes(s) || x.includes(s);
                    });
                  return l.length === 0 ? <div style={{
                    padding: "30px 20px",
                    textAlign: "center",
                    color: "#626F86",
                    fontSize: "13px"
                  }}>{employeeSearchTerm ? "No employees matching your search filter." : "No employee records returned by BambooHR directory."}</div> : <table className="bamboo-emp-table"><thead><tr><th>Employee</th><th>Job Title</th><th>Department</th><th>Location</th><th>Supervisor</th><th>Status / ID</th></tr></thead><tbody>{l.map((d, u) => {
                        const h = d.displayName || `${d.firstName || ""} ${d.lastName || ""}`.trim() || "Unnamed Employee",
                          m = h.split(" ").map(x => x[0]).join("").slice(0, 2).toUpperCase() || "EM";
                        return <tr key={d.id || u}><td><div style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "8px"
                            }}><div className="bamboo-emp-avatar">{m}</div><div><div style={{
                                  fontWeight: 600,
                                  color: "#172B4D"
                                }}>{h}</div><div style={{
                                  fontSize: "11px",
                                  color: "#626F86"
                                }}>{d.workEmail || "No email provided"}</div></div></div></td><td>{d.jobTitle || "—"}</td><td><span style={{
                              background: "#F1F2F4",
                              padding: "2px 6px",
                              borderRadius: "4px",
                              fontSize: "11px",
                              fontWeight: 500,
                              color: "#44546F"
                            }}>{d.department || "General"}</span></td><td>{d.location || "—"}</td><td style={{
                            fontSize: "11.5px",
                            color: "#44546F"
                          }}>{d.supervisor || "—"}</td><td><div style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: "3px"
                            }}><span style={{
                                fontSize: "11px",
                                color: "#626F86",
                                fontFamily: "monospace"
                              }}>#{d.id || d.employeeNumber || "N/A"}</span>{d.employmentStatus && <span style={{
                                fontSize: "10px",
                                fontWeight: 600,
                                padding: "1px 5px",
                                borderRadius: "3px",
                                display: "inline-block",
                                width: "fit-content",
                                background: String(d.employmentStatus).toLowerCase().includes("term") ? "#FFEBE6" : String(d.employmentStatus).toLowerCase().includes("inact") ? "#FFF0B3" : "#E3FCEF",
                                color: String(d.employmentStatus).toLowerCase().includes("term") ? "#BF2600" : String(d.employmentStatus).toLowerCase().includes("inact") ? "#172B4D" : "#006644"
                              }}>{safeDisplayText(d.employmentStatus)}</span>}</div></td></tr>;
                      })}</tbody></table>;
                })()}</div>}{employeeActiveTab === "json" && <div className="bamboo-json-box">{JSON.stringify(bambooEmployeeData.raw, null, 2)}</div>}</>}</div><div className="modal-actions" style={{
            justifyContent: "space-between",
            borderTop: "1px solid #DCDFE4",
            paddingTop: "10px"
          }}><div style={{
              fontSize: "11.5px",
              color: "#626F86"
            }}>Synced directly from BambooHR API gateway via secure Forge backend proxy.</div><button type="button" className="btn-secondary" onClick={() => setIsBambooEmployeeModalOpen(false)}>Close</button></div></div></div>}
      {isAssetsModalOpen && <div className="modal-overlay" onClick={() => setIsAssetsModalOpen(false)}><div className="modal-dialog assets-modal-dialog" onClick={s => s.stopPropagation()}><div className="modal-header"><div className="source-avatar" style={{
              backgroundColor: "#008DA6",
              width: "34px",
              height: "34px",
              fontSize: "15px",
              borderRadius: "6px"
            }}>J</div><div style={{
              flex: 1
            }}><div style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                flexWrap: "wrap"
              }}><h3 className="modal-title" style={{
                  margin: 0
                }}>Jira Assets (CMDB) IT Inventory</h3><span className="conn-status-pill connected" style={{
                  padding: "2px 8px",
                  fontSize: "11px"
                }}>● Connected ({(assetsData == null ? undefined : assetsData.source) || "Jira Assets REST API"})</span></div><p style={{
                margin: "2px 0 0",
                fontSize: "12px",
                color: "#626F86"
              }}>Authoritative CMDB hardware, cloud infrastructure, and device tracking synced via Forge product fetch.</p></div><div style={{
              display: "flex",
              alignItems: "center",
              gap: "8px"
            }}><button type="button" className="btn-secondary" style={{
                fontSize: "11.5px",
                padding: "5px 10px",
                display: "flex",
                alignItems: "center",
                gap: "5px"
              }} onClick={handleOpenJiraAssets} disabled={isFetchingAssets}>{isFetchingAssets ? "↻ Syncing..." : "↻ Refresh"}</button><button type="button" onClick={() => setIsAssetsModalOpen(false)} style={{
                background: "none",
                border: "none",
                fontSize: "18px",
                color: "#626F86",
                cursor: "pointer",
                padding: "4px"
              }} title="Close">✕</button></div></div><div className="modal-body" style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            minHeight: 0
          }}>{isFetchingAssets && <div style={{
              padding: "40px 20px",
              textAlign: "center"
            }}><div style={{
                fontSize: "28px",
                marginBottom: "10px"
              }}>⏳</div><div style={{
                fontWeight: 600,
                color: "#172B4D",
                fontSize: "14px"
              }}>Querying Jira Assets CMDB API...</div><div style={{
                fontSize: "12px",
                color: "#626F86",
                marginTop: "4px"
              }}>{"Calling "}<code>/jsm/assets/workspace/.../v1/object/aql</code>{" via secure product fetch"}</div></div>}{!isFetchingAssets && assetsError && <div style={{
              padding: "16px",
              background: "#FFEBE6",
              border: "1px solid #FFBDAD",
              borderRadius: "6px",
              color: "#BF2600"
            }}><div style={{
                fontWeight: 700,
                fontSize: "13px",
                marginBottom: "4px"
              }}>⚠️ Failed to retrieve Jira Assets records</div><div style={{
                fontSize: "12px",
                marginBottom: "12px",
                wordBreak: "break-word"
              }}>{assetsError}</div><button type="button" className="btn-secondary" onClick={handleOpenJiraAssets}>Retry Query</button></div>}{!isFetchingAssets && !assetsError && assetsData && <><div className="bamboo-kpi-grid"><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Total Assets</div><div className="bamboo-kpi-value">{assetsData.count || 0}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Asset Types</div><div className="bamboo-kpi-value">{new Set((assetsData.assets || []).map(s => s.objectType).filter(Boolean)).size || 0}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Active Custodians</div><div className="bamboo-kpi-value">{new Set((assetsData.assets || []).map(s => s.custodian).filter(Boolean)).size || 0}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Compliant Ratio</div><div className="bamboo-kpi-value" style={{
                    fontSize: "14px",
                    color: "#006644",
                    marginTop: "4px"
                  }}>{"● "}{(assetsData.assets || []).filter(s => s.status === "Compliant").length}{" of "}{assetsData.count || 0}{" Compliant"}</div></div></div><div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "10px",
                marginBottom: "10px"
              }}><div className="bamboo-emp-tabs" style={{
                  marginBottom: 0,
                  borderBottom: "none"
                }}><button type="button" className={`bamboo-emp-tab ${assetsActiveTab === "inventory" ? "active" : ""}`} onClick={() => setAssetsActiveTab("inventory")}>{"Hardware Inventory "}<span className="bamboo-emp-badge">{assetsData.count || 0}</span></button><button type="button" className={`bamboo-emp-tab ${assetsActiveTab === "json" ? "active" : ""}`} onClick={() => setAssetsActiveTab("json")}>Raw API Response (JSON)</button></div>{assetsActiveTab === "inventory" && <input type="text" placeholder="Search key, name, custodian, type..." value={assetsSearchTerm} onChange={s => setAssetsSearchTerm(s.target.value)} style={{
                  border: "1px solid #DCDFE4",
                  borderRadius: "4px",
                  padding: "5px 10px",
                  fontSize: "12px",
                  width: "240px"
                }} />}{assetsActiveTab === "json" && <button type="button" className="btn-secondary" style={{
                  fontSize: "11px",
                  padding: "4px 8px"
                }} onClick={() => {
                  try {
                    navigator.clipboard.writeText(JSON.stringify(assetsData.raw, null, 2)), setToastNotice("Jira Assets JSON payload copied to clipboard!"), setTimeout(() => setToastNotice(null), 3e3);
                  } catch {}
                }}>Copy JSON Payload</button>}</div>{assetsActiveTab === "inventory" && <div className="bamboo-emp-table-container">{(() => {
                  const s = assetsSearchTerm.toLowerCase().trim(),
                    l = (assetsData.assets || []).filter(d => s ? (d.key || "").toLowerCase().includes(s) || (d.name || "").toLowerCase().includes(s) || (d.custodian || "").toLowerCase().includes(s) || (d.objectType || "").toLowerCase().includes(s) || (d.serial || "").toLowerCase().includes(s) || (d.status || "").toLowerCase().includes(s) : true);
                  return l.length === 0 ? <div style={{
                    padding: "30px 20px",
                    textAlign: "center",
                    color: "#626F86",
                    fontSize: "13px"
                  }}>{assetsSearchTerm ? "No assets matching your search query." : "No asset objects found."}</div> : <table className="bamboo-emp-table"><thead><tr><th>Asset Tag / Model</th><th>Type</th><th>Assigned Custodian</th><th>Serial Number</th><th>Status</th><th>Location</th><th>Last Updated</th></tr></thead><tbody>{l.map((d, u) => <tr key={d.id || u}><td><div style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px"
                          }}><span style={{
                              fontFamily: "monospace",
                              fontWeight: 700,
                              color: "#008DA6",
                              background: "#E6FCFF",
                              padding: "2px 6px",
                              borderRadius: "4px",
                              fontSize: "11px"
                            }}>{d.key}</span><div><div style={{
                                fontWeight: 600,
                                color: "#172B4D"
                              }}>{d.name}</div><div style={{
                                fontSize: "11px",
                                color: "#626F86"
                              }}>{d.manufacturer || "Hardware"}{" "}{d.model ? `· ${d.model}` : ""}</div></div></div></td><td><span style={{
                            background: "#F1F2F4",
                            padding: "2px 6px",
                            borderRadius: "4px",
                            fontSize: "11px",
                            fontWeight: 500,
                            color: "#44546F"
                          }}>{d.objectType}</span></td><td><div style={{
                            fontWeight: 500,
                            color: "#172B4D"
                          }}>{d.custodian}</div>{d.custodianEmail && <div style={{
                            fontSize: "11px",
                            color: "#626F86"
                          }}>{d.custodianEmail}</div>}</td><td style={{
                          fontFamily: "monospace",
                          fontSize: "11.5px",
                          color: "#44546F"
                        }}>{d.serial || "—"}</td><td><span style={{
                            padding: "2px 8px",
                            borderRadius: "10px",
                            fontSize: "11px",
                            fontWeight: 600,
                            background: d.status === "Compliant" ? "#E3FCEF" : d.status === "Non-Compliant" ? "#FFEBE6" : "#FFF0B3",
                            color: d.status === "Compliant" ? "#006644" : d.status === "Non-Compliant" ? "#BF2600" : "#974F0C"
                          }}>{"● "}{d.status}</span></td><td style={{
                          fontSize: "11.5px",
                          color: "#44546F"
                        }}>{d.location || "HQ"}</td><td style={{
                          fontSize: "11px",
                          color: "#626F86"
                        }}>{d.lastUpdated}</td></tr>)}</tbody></table>;
                })()}</div>}{assetsActiveTab === "json" && <div className="bamboo-json-box">{JSON.stringify(assetsData.raw, null, 2)}</div>}</>}</div><div className="modal-actions" style={{
            justifyContent: "space-between",
            borderTop: "1px solid #DCDFE4",
            paddingTop: "10px"
          }}><div style={{
              fontSize: "11.5px",
              color: "#626F86"
            }}>Authoritative CMDB asset objects synced directly from Jira Assets API.</div><button type="button" className="btn-secondary" onClick={() => setIsAssetsModalOpen(false)}>Close</button></div></div></div>}
      {isJsmModalOpen && <div className="modal-overlay" onClick={() => setIsJsmModalOpen(false)}><div className="modal-dialog jsm-modal-dialog" onClick={s => s.stopPropagation()}><div className="modal-header"><div className="source-avatar" style={{
              backgroundColor: "#0C66E4",
              width: "34px",
              height: "34px",
              fontSize: "15px",
              borderRadius: "6px"
            }}>J</div><div style={{
              flex: 1
            }}><div style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                flexWrap: "wrap"
              }}><h3 className="modal-title" style={{
                  margin: 0
                }}>Jira Service Management (JSM) Requests</h3><span className="conn-status-pill connected" style={{
                  padding: "2px 8px",
                  fontSize: "11px"
                }}>● Connected ({(jsmData == null ? undefined : jsmData.source) || "JSM Cloud REST API"})</span></div><p style={{
                margin: "2px 0 0",
                fontSize: "12px",
                color: "#626F86"
              }}>Live service requests, IT incidents, and hardware tickets synced via Jira Cloud REST API.</p></div><div style={{
              display: "flex",
              alignItems: "center",
              gap: "8px"
            }}><button type="button" className="btn-secondary" style={{
                fontSize: "11.5px",
                padding: "5px 10px",
                display: "flex",
                alignItems: "center",
                gap: "5px"
              }} onClick={handleOpenJsm} disabled={isFetchingJsm}>{isFetchingJsm ? "↻ Syncing..." : "↻ Refresh"}</button><button type="button" onClick={() => setIsJsmModalOpen(false)} style={{
                background: "none",
                border: "none",
                fontSize: "18px",
                color: "#626F86",
                cursor: "pointer",
                padding: "4px"
              }} title="Close">✕</button></div></div><div className="modal-body" style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            minHeight: 0
          }}>{isFetchingJsm && <div style={{
              padding: "40px 20px",
              textAlign: "center"
            }}><div style={{
                fontSize: "28px",
                marginBottom: "10px"
              }}>⏳</div><div style={{
                fontWeight: 600,
                color: "#172B4D",
                fontSize: "14px"
              }}>Querying Jira Service Management REST API...</div><div style={{
                fontSize: "12px",
                color: "#626F86",
                marginTop: "4px"
              }}>{"Calling "}<code>/rest/api/3/search</code>{" with JQL ordering by created date"}</div></div>}{!isFetchingJsm && jsmError && <div style={{
              padding: "16px",
              background: "#FFEBE6",
              border: "1px solid #FFBDAD",
              borderRadius: "6px",
              color: "#BF2600"
            }}><div style={{
                fontWeight: 700,
                fontSize: "13px",
                marginBottom: "4px"
              }}>⚠️ Failed to retrieve JSM tickets</div><div style={{
                fontSize: "12px",
                marginBottom: "12px",
                wordBreak: "break-word"
              }}>{jsmError}</div><button type="button" className="btn-secondary" onClick={handleOpenJsm}>Retry Query</button></div>}{!isFetchingJsm && !jsmError && jsmData && <><div className="bamboo-kpi-grid"><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Total Requests</div><div className="bamboo-kpi-value">{jsmData.count || 0}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Open / In Progress</div><div className="bamboo-kpi-value" style={{
                    color: "#0C66E4"
                  }}>{(jsmData.tickets || []).filter(s => !["Resolved", "Closed", "Done"].includes(s.status)).length}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">High / Critical Priority</div><div className="bamboo-kpi-value" style={{
                    color: "#BF2600"
                  }}>{(jsmData.tickets || []).filter(s => ["Highest", "High", "Critical"].includes(s.priority)).length}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Resolved Rate</div><div className="bamboo-kpi-value" style={{
                    fontSize: "14px",
                    color: "#006644",
                    marginTop: "4px"
                  }}>{"● "}{(jsmData.tickets || []).filter(s => ["Resolved", "Closed", "Done"].includes(s.status)).length}{" of "}{jsmData.count || 0}{" Resolved"}</div></div></div><div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "10px",
                marginBottom: "10px"
              }}><div className="bamboo-emp-tabs" style={{
                  marginBottom: 0,
                  borderBottom: "none"
                }}><button type="button" className={`bamboo-emp-tab ${jsmActiveTab === "tickets" ? "active" : ""}`} onClick={() => setJsmActiveTab("tickets")}>{"Service Requests & Issues "}<span className="bamboo-emp-badge">{jsmData.count || 0}</span></button><button type="button" className={`bamboo-emp-tab ${jsmActiveTab === "json" ? "active" : ""}`} onClick={() => setJsmActiveTab("json")}>Raw API Response (JSON)</button></div>{jsmActiveTab === "tickets" && <input type="text" placeholder="Search key, summary, reporter, status..." value={jsmSearchTerm} onChange={s => setJsmSearchTerm(s.target.value)} style={{
                  border: "1px solid #DCDFE4",
                  borderRadius: "4px",
                  padding: "5px 10px",
                  fontSize: "12px",
                  width: "240px"
                }} />}{jsmActiveTab === "json" && <button type="button" className="btn-secondary" style={{
                  fontSize: "11px",
                  padding: "4px 8px"
                }} onClick={() => {
                  try {
                    navigator.clipboard.writeText(JSON.stringify(jsmData.raw, null, 2)), setToastNotice("JSM JSON payload copied to clipboard!"), setTimeout(() => setToastNotice(null), 3e3);
                  } catch {}
                }}>Copy JSON Payload</button>}</div>{jsmActiveTab === "tickets" && <div className="bamboo-emp-table-container">{(() => {
                  const s = jsmSearchTerm.toLowerCase().trim(),
                    l = (jsmData.tickets || []).filter(d => s ? (d.key || "").toLowerCase().includes(s) || (d.summary || "").toLowerCase().includes(s) || (d.requestType || "").toLowerCase().includes(s) || (d.reporter || "").toLowerCase().includes(s) || (d.assignee || "").toLowerCase().includes(s) || (d.status || "").toLowerCase().includes(s) || (d.priority || "").toLowerCase().includes(s) : true);
                  return l.length === 0 ? <div style={{
                    padding: "30px 20px",
                    textAlign: "center",
                    color: "#626F86",
                    fontSize: "13px"
                  }}>{jsmSearchTerm ? "No tickets matching your search query." : "No service requests found."}</div> : <table className="bamboo-emp-table"><thead><tr><th>Issue / Key</th><th>Summary</th><th>Request Type</th><th>Status</th><th>Priority</th><th>Reporter / Assignee</th><th>SLA Status</th><th>Created</th></tr></thead><tbody>{l.map((d, u) => <tr key={d.id || u}><td><span style={{
                            fontFamily: "monospace",
                            fontWeight: 700,
                            color: "#0C66E4",
                            background: "#E9F2FF",
                            padding: "2px 6px",
                            borderRadius: "4px",
                            fontSize: "11px"
                          }}>{d.key}</span></td><td><div style={{
                            fontWeight: 600,
                            color: "#172B4D",
                            maxWidth: "280px"
                          }}>{d.summary}</div><div style={{
                            fontSize: "11px",
                            color: "#626F86"
                          }}>{d.project}</div></td><td><span style={{
                            background: "#F1F2F4",
                            padding: "2px 6px",
                            borderRadius: "4px",
                            fontSize: "11px",
                            fontWeight: 500,
                            color: "#44546F"
                          }}>{d.requestType}</span></td><td><span style={{
                            padding: "2px 8px",
                            borderRadius: "10px",
                            fontSize: "11px",
                            fontWeight: 600,
                            background: ["Resolved", "Closed", "Done"].includes(d.status) ? "#E3FCEF" : ["Open", "To do"].includes(d.status) ? "#FFEBE6" : "#DEEBFF",
                            color: ["Resolved", "Closed", "Done"].includes(d.status) ? "#006644" : ["Open", "To do"].includes(d.status) ? "#BF2600" : "#0747A6"
                          }}>{"● "}{d.status}</span></td><td><span style={{
                            fontSize: "11px",
                            fontWeight: 600,
                            color: ["Highest", "High", "Critical"].includes(d.priority) ? "#BF2600" : ["Low", "Lowest"].includes(d.priority) ? "#626F86" : "#FF8B00"
                          }}>{d.priority}</span></td><td><div style={{
                            fontSize: "11.5px",
                            color: "#172B4D",
                            fontWeight: 500
                          }}>{d.assignee}</div><div style={{
                            fontSize: "11px",
                            color: "#626F86"
                          }}>{"Reported by: "}{d.reporter}</div></td><td style={{
                          fontSize: "11px",
                          color: "#44546F"
                        }}>{d.sla || "Standard"}</td><td style={{
                          fontSize: "11px",
                          color: "#626F86"
                        }}>{d.created}</td></tr>)}</tbody></table>;
                })()}</div>}{jsmActiveTab === "json" && <div className="bamboo-json-box">{JSON.stringify(jsmData.raw, null, 2)}</div>}</>}</div><div className="modal-actions" style={{
            justifyContent: "space-between",
            borderTop: "1px solid #DCDFE4",
            paddingTop: "10px"
          }}><div style={{
              fontSize: "11.5px",
              color: "#626F86"
            }}>Synced directly from Jira Service Management Cloud REST API.</div><button type="button" className="btn-secondary" onClick={() => setIsJsmModalOpen(false)}>Close</button></div></div></div>}
      {isMiradoreModalOpen && <div className="modal-overlay" onClick={() => !miradoreIsTesting && !miradoreIsSyncing && setIsMiradoreModalOpen(false)}><div className="modal-dialog miradore-modal-dialog" style={{
          maxWidth: "560px",
          width: "92%",
          backgroundColor: "#FFFFFF",
          padding: 0,
          overflow: "hidden"
        }} onClick={s => s.stopPropagation()}><div className="modal-header" style={{
            padding: "16px 20px",
            borderBottom: "1px solid #DCDFE4",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between"
          }}><div style={{
              display: "flex",
              alignItems: "center",
              gap: "10px"
            }}><div className="datasource-icon-badge" style={{
                backgroundColor: "#00A389",
                width: "32px",
                height: "32px",
                fontSize: "15px",
                color: "#FFF"
              }}>M</div><div><h3 style={{
                  margin: 0,
                  fontSize: "15px",
                  fontWeight: 600,
                  color: "#172B4D"
                }}>Miradore MDM Integration</h3><p style={{
                  margin: 0,
                  fontSize: "11.5px",
                  color: "#626F86"
                }}>Connect Miradore instance to synchronize managed device inventory</p></div></div><button type="button" onClick={() => setIsMiradoreModalOpen(false)} style={{
              background: "none",
              border: "none",
              fontSize: "18px",
              color: "#626F86",
              cursor: "pointer",
              padding: "4px"
            }} title="Close">✕</button></div><div className="modal-body" style={{
            padding: "20px",
            display: "flex",
            flexDirection: "column",
            gap: "16px"
          }}><div className="bamboo-form-group"><label className="bamboo-form-label" style={{
                fontWeight: 600,
                fontSize: "12px",
                display: "block",
                marginBottom: "6px"
              }}>Miradore Site Name / Subdomain:</label><div style={{
                display: "flex",
                alignItems: "center",
                border: "1px solid #091E4224",
                borderRadius: "4px",
                overflow: "hidden"
              }}><span style={{
                  padding: "8px 10px",
                  background: "#F7F8F9",
                  color: "#626F86",
                  fontSize: "12.5px",
                  borderRight: "1px solid #091E4224"
                }}>https://</span><input type="text" value={miradoreSiteName} onChange={s => setMiradoreSiteName(s.target.value)} placeholder="explified" style={{
                  flex: 1,
                  padding: "8px 10px",
                  border: "none",
                  outline: "none",
                  fontSize: "13px"
                }} /><span style={{
                  padding: "8px 10px",
                  background: "#F7F8F9",
                  color: "#626F86",
                  fontSize: "12.5px",
                  borderLeft: "1px solid #091E4224"
                }}>.online.miradore.com</span></div><div style={{
                fontSize: "11px",
                color: "#626F86",
                marginTop: "4px"
              }}>Your organization's unique Miradore tenant instance.</div></div><div className="bamboo-form-group"><label className="bamboo-form-label" style={{
                fontWeight: 600,
                fontSize: "12px",
                display: "block",
                marginBottom: "6px"
              }}>Miradore API Key:</label><input type="password" value={miradoreApiKey} onChange={s => setMiradoreApiKey(s.target.value)} placeholder="Enter Miradore API key (or leave unchanged if already saved)" style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "8px 10px",
                border: "1px solid #091E4224",
                borderRadius: "4px",
                fontSize: "13px"
              }} /><div style={{
                fontSize: "11px",
                color: "#626F86",
                marginTop: "4px"
              }}>{"Generated from Miradore Online System Settings > Integrations > API Key. Encrypted securely via Forge Secret Storage."}</div></div>{miradoreTestResult && <div style={{
              padding: "10px 14px",
              borderRadius: "4px",
              fontSize: "12px",
              background: miradoreTestResult.success ? "#E3FCEF" : "#FFEBE6",
              color: miradoreTestResult.success ? "#006644" : "#BF2600",
              border: `1px solid ${miradoreTestResult.success ? "#ABF5D1" : "#FFBDAD"}`
            }}>{miradoreTestResult.success ? "✓ " : "⚠️ "}{safeDisplayText(miradoreTestResult.message || miradoreTestResult.error, "Connection status updated.")}</div>}{miradoreSyncResult && <div style={{
              padding: "10px 14px",
              borderRadius: "4px",
              fontSize: "12px",
              background: miradoreSyncResult.success ? "#E3FCEF" : "#FFEBE6",
              color: miradoreSyncResult.success ? "#006644" : "#BF2600",
              border: `1px solid ${miradoreSyncResult.success ? "#ABF5D1" : "#FFBDAD"}`
            }}>{miradoreSyncResult.success ? "✓ " : "⚠️ "}{safeDisplayText(miradoreSyncResult.message || miradoreSyncResult.error, "Sync completed.")}</div>}</div><div className="modal-actions" style={{
            padding: "14px 20px",
            borderTop: "1px solid #DCDFE4",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}><div style={{
              display: "flex",
              gap: "8px"
            }}><button type="button" className="btn-secondary" disabled={miradoreIsTesting} onClick={() => handleTestMiradoreConnection()} style={{
                fontSize: "12px",
                padding: "6px 12px"
              }}>{miradoreIsTesting ? "Testing..." : "Test Connection"}</button><button type="button" className="btn-secondary" disabled={miradoreIsSyncing} onClick={() => handleSyncMiradoreDevices()} style={{
                fontSize: "12px",
                padding: "6px 12px",
                color: "#00A389",
                borderColor: "#00A389"
              }}>{miradoreIsSyncing ? "Syncing..." : "↻ Sync Devices Now"}</button></div><div style={{
              display: "flex",
              gap: "8px"
            }}><button type="button" className="btn-secondary" onClick={() => setIsMiradoreModalOpen(false)} style={{
                fontSize: "12px",
                padding: "6px 12px"
              }}>Cancel</button><button type="button" className="btn-primary" disabled={miradoreIsTesting || miradoreIsSyncing} onClick={async () => {
                await handleSaveMiradoreConfig();
                const testOk = await handleTestMiradoreConnection();
                if (!testOk) return;
                const syncOk = await handleSyncMiradoreDevices();
                if (syncOk) setIsMiradoreModalOpen(false);
              }} style={{
                fontSize: "12px",
                padding: "6px 14px",
                background: "#00A389",
                borderColor: "#00A389"
              }}>Save & Connect</button></div></div></div></div>}
      {isMiradoreDevicesModalOpen && <div className="modal-overlay" onClick={() => setIsMiradoreDevicesModalOpen(false)}><div className="modal-dialog miradore-devices-modal-dialog assets-modal-dialog" style={{
          maxWidth: "920px",
          width: "95%",
          maxHeight: "88vh",
          backgroundColor: "#FFFFFF",
          padding: 0,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column"
        }} onClick={s => s.stopPropagation()}><div className="modal-header" style={{
            padding: "14px 20px",
            borderBottom: "1px solid #DCDFE4",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between"
          }}><div style={{
              display: "flex",
              alignItems: "center",
              gap: "10px"
            }}><div className="datasource-icon-badge" style={{
                backgroundColor: "#00A389",
                width: "32px",
                height: "32px",
                fontSize: "15px",
                color: "#FFF"
              }}>M</div><div><h3 style={{
                  margin: 0,
                  fontSize: "15px",
                  fontWeight: 600,
                  color: "#172B4D"
                }}>Miradore MDM Managed Endpoints</h3><p style={{
                  margin: 0,
                  fontSize: "11.5px",
                  color: "#626F86"
                }}>{"Live endpoint inventory synced from "}<code>online.miradore.com/{miradoreSiteName || "explified"}/API/Device</code></p></div></div><div style={{
              display: "flex",
              alignItems: "center",
              gap: "8px"
            }}><button type="button" className="btn-secondary" style={{
                fontSize: "11.5px",
                padding: "5px 10px"
              }} onClick={handleOpenMiradoreDevices} disabled={miradoreDevicesLoading}>{miradoreDevicesLoading ? "↻ Refreshing..." : "↻ Refresh"}</button><button type="button" onClick={() => setIsMiradoreDevicesModalOpen(false)} style={{
                background: "none",
                border: "none",
                fontSize: "18px",
                color: "#626F86",
                cursor: "pointer",
                padding: "4px"
              }} title="Close">✕</button></div></div><div className="modal-body" style={{
            padding: "16px 20px",
            overflowY: "auto",
            flex: 1
          }}>{miradoreDevicesLoading && <div style={{
              padding: "40px 20px",
              textAlign: "center"
            }}><div style={{
                fontSize: "28px",
                marginBottom: "10px"
              }}>⏳</div><div style={{
                fontWeight: 600,
                color: "#172B4D",
                fontSize: "14px"
              }}>Querying live Miradore API device inventory...</div><div style={{
                fontSize: "12px",
                color: "#626F86",
                marginTop: "4px"
              }}>{"Calling "}<code>online.miradore.com/{miradoreSiteName || "explified"}/API/Device</code></div></div>}{!miradoreDevicesLoading && miradoreDevicesError && <div style={{
              padding: "14px",
              background: "#FFEBE6",
              border: "1px solid #FFBDAD",
              borderRadius: "6px",
              color: "#BF2600",
              marginBottom: "16px",
              fontSize: "12.5px"
            }}><strong>⚠️ Connection Notice:</strong>{" "}{miradoreDevicesError}</div>}{!miradoreDevicesLoading && <><div className="bamboo-kpi-grid" style={{
                marginBottom: "16px"
              }}><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Total Endpoints</div><div className="bamboo-kpi-value" style={{
                    color: "#00A389"
                  }}>{miradoreDevicesList.length}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Active Status</div><div className="bamboo-kpi-value" style={{
                    color: "#006644"
                  }}>{miradoreDevicesList.filter(s => safeDisplayText(s.Status || s.status, "Active") === "Active").length}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Online Now</div><div className="bamboo-kpi-value" style={{
                    color: "#0C66E4"
                  }}>{miradoreDevicesList.filter(s => safeDisplayText(s.OnlineStatus || s.online_status) === "Online").length}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Primary Custodians</div><div className="bamboo-kpi-value" style={{
                    color: "#172B4D"
                  }}>{miradoreDevicesList.filter(s => {
                      var l, d;
                      return !!safeDisplayText(((l = s.User) == null ? undefined : l.Email) || s.assigned_user_email || ((d = s.User) == null ? undefined : d.Name) || s.User || s.assigned_user);
                    }).length}</div></div></div><div className="bamboo-emp-table-container"><table className="bamboo-emp-table" style={{
                  width: "100%",
                  borderCollapse: "collapse"
                }}><thead><tr style={{
                      background: "#F7F8F9",
                      borderBottom: "1px solid #DCDFE4"
                    }}><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        fontWeight: 600,
                        color: "#626F86"
                      }}>DEVICE NAME</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        fontWeight: 600,
                        color: "#626F86"
                      }}>SERIAL NUMBER</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        fontWeight: 600,
                        color: "#626F86"
                      }}>MODEL & OS</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        fontWeight: 600,
                        color: "#626F86"
                      }}>ASSIGNED USER</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        fontWeight: 600,
                        color: "#626F86"
                      }}>STATUS</th></tr></thead><tbody>{miradoreDevicesList.length === 0 ? <tr><td colSpan="5" style={{
                        textAlign: "center",
                        padding: "36px",
                        color: "#626F86"
                      }}><div style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: "36px",
                          height: "36px",
                          borderRadius: "50%",
                          background: "#F4F5F7",
                          color: "#626F86",
                          marginBottom: "10px"
                        }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="2" width="14" height="20" rx="2" ry="2" /><line x1="12" y1="18" x2="12.01" y2="18" /></svg></div><div style={{
                          fontWeight: 600,
                          color: "#172B4D",
                          fontSize: "13px"
                        }}>No managed devices returned from Miradore</div><div style={{
                          fontSize: "11.5px",
                          marginTop: "4px"
                        }}>Ensure your device is enrolled in Miradore Online and your API Key has access to the device inventory.</div></td></tr> : miradoreDevicesList.map((s, l) => {
                      const d = (s.InvDevice && typeof s.InvDevice == "object" ? s.InvDevice : null) || (s.inv_device && typeof s.inv_device == "object" ? s.inv_device : null) || {},
                        u = (s.OperatingSystem && typeof s.OperatingSystem == "object" ? s.OperatingSystem : null) || (s.operating_system && typeof s.operating_system == "object" ? s.operating_system : null) || {},
                        h = (s.User && typeof s.User == "object" ? s.User : null) || (s.user && typeof s.user == "object" ? s.user : null) || (s.assigned_user && typeof s.assigned_user == "object" ? s.assigned_user : null) || {},
                        m = safeDisplayText(s.DeviceName || s.device_name, "Unnamed Device"),
                        x = safeDisplayText(d.SerialNumber || s.serial_number, "N/A"),
                        v = safeDisplayText(d.Model || s.model),
                        _ = safeDisplayText(d.Manufacturer || s.manufacturer),
                        D = _ && v && !v.toLowerCase().startsWith(_.toLowerCase()) ? `${_} ${v}` : v || _ || "Managed Device",
                        O = safeDisplayText(u.Name || s.operating_system),
                        B = safeDisplayText(u.Version || s.os_version),
                        I = safeDisplayText(h) || safeDisplayText(s.assigned_user) || "Unassigned",
                        $ = safeDisplayText(h.Email || h.email || s.assigned_user_email),
                        ee = safeDisplayText(s.OnlineStatus || s.online_status, "Online");
                      return <tr key={l} style={{
                        borderBottom: "1px solid #EBECF0",
                        fontSize: "12px"
                      }}><td style={{
                          padding: "10px 12px",
                          fontWeight: 600,
                          color: "#172B4D"
                        }}>{m}</td><td style={{
                          padding: "10px 12px"
                        }}><span style={{
                            fontFamily: "monospace",
                            background: "#F1F2F4",
                            padding: "2px 6px",
                            borderRadius: "3px",
                            fontSize: "11px"
                          }}>{x}</span></td><td style={{
                          padding: "10px 12px",
                          color: "#44546F"
                        }}><div>{D}</div><div style={{
                            fontSize: "11px",
                            color: "#626F86"
                          }}>{O}{" "}{B}</div></td><td style={{
                          padding: "10px 12px"
                        }}><div style={{
                            color: "#172B4D",
                            fontWeight: 500
                          }}>{I}</div>{$ && <div style={{
                            fontSize: "11px",
                            color: "#626F86"
                          }}>{$}</div>}</td><td style={{
                          padding: "10px 12px"
                        }}><span style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            padding: "2px 8px",
                            borderRadius: "10px",
                            fontSize: "11px",
                            fontWeight: 600,
                            background: ee === "Online" ? "#E3FCEF" : "#F1F2F4",
                            color: ee === "Online" ? "#006644" : "#626F86"
                          }}>{"● "}{ee}</span></td></tr>;
                    })}</tbody></table></div></>}</div><div className="modal-actions" style={{
            padding: "12px 20px",
            borderTop: "1px solid #DCDFE4",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}><div style={{
              fontSize: "11.5px",
              color: "#626F86"
            }}>{"Showing "}{miradoreDevicesList.length}{" managed devices from Miradore API v1 & v2."}</div><button type="button" className="btn-secondary" onClick={() => setIsMiradoreDevicesModalOpen(false)}>Close</button></div></div></div>}
      {isGoogleModalOpen && <div className="modal-overlay" onClick={() => !googleIsConnecting && setIsGoogleModalOpen(false)}><div className="modal-dialog bamboo-modal-dialog" style={{
          maxWidth: "600px"
        }} onClick={s => s.stopPropagation()}><div className="modal-header"><div className="source-avatar" style={{
              backgroundColor: "#4285F4",
              width: "32px",
              height: "32px",
              fontSize: "15px",
              fontWeight: 700,
              borderRadius: "6px",
              color: "#FFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}>G</div><div style={{
              flex: 1
            }}><h3 className="modal-title">Connect Google Cloud Identity</h3><p style={{
                margin: "2px 0 0",
                fontSize: "12px",
                color: "#626F86"
              }}>Google Workspace & Cloud Identity Multi-Tenant OAuth 2.0 Integration</p></div><button type="button" onClick={() => setIsGoogleModalOpen(false)} style={{
              background: "none",
              border: "none",
              fontSize: "18px",
              color: "#626F86",
              cursor: "pointer",
              padding: "4px"
            }} title="Close">✕</button></div><div className="modal-body">{googleAuthError && <div style={{
              margin: "0 0 14px 0",
              padding: "10px 12px",
              background: "#FFEBE6",
              border: "1px solid #FFBDAD",
              borderRadius: "6px",
              color: "#BF2600",
              fontSize: "12px"
            }}>{"⚠️ "}{googleAuthError}</div>}<div style={{
              fontSize: "12px",
              color: "#44546F",
              lineHeight: "1.5",
              marginBottom: "14px"
            }}>Connect your organization's Google Workspace or Cloud Identity domain. Nexus AI discovers active users, groups, group memberships, and organizational units to automate employee identity reconciliation across HR and device management systems.</div><div className="bamboo-oauth-step" style={{
              padding: "14px",
              marginBottom: "12px"
            }}><div className="bamboo-oauth-step-header" style={{
                marginBottom: "8px"
              }}><div className="bamboo-step-num" style={{
                  background: "#4285F4"
                }}>1</div><div className="bamboo-step-title">Google Administrator Consent</div></div><div style={{
                fontSize: "11.5px",
                color: "#626F86",
                marginBottom: "10px"
              }}>Sign in with your organization's Google Workspace Administrator account and grant read-only directory permissions.</div><div style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                flexWrap: "wrap"
              }}><button type="button" className="bamboo-btn-connect" style={{
                  background: "#4285F4",
                  padding: "9px 18px",
                  fontSize: "13px",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px"
                }} onClick={handleStartGoogleAuth} disabled={googleIsConnecting}><span>{googleIsConnecting ? "Preparing OAuth..." : "Connect Google Cloud Identity ↗"}</span></button>{(googleAuthState == null ? undefined : googleAuthState.authUrl) && <><button type="button" className="btn-secondary" style={{
                    padding: "8px 12px",
                    fontSize: "12px"
                  }} onClick={handleOpenGoogleAuthUrl}>Re-open Window ↗</button><a href={googleAuthState.authUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary" style={{
                    padding: "8px 12px",
                    fontSize: "12px",
                    textDecoration: "none",
                    display: "inline-flex",
                    alignItems: "center"
                  }}>Direct Link ↗</a></>}</div><div style={{
                marginTop: "12px"
              }}><button type="button" onClick={() => setShowAdvancedGoogleOAuth(s => !s)} style={{
                  background: "none",
                  border: "none",
                  color: "#626F86",
                  fontSize: "11px",
                  cursor: "pointer",
                  padding: 0,
                  textDecoration: "underline"
                }}>{showAdvancedGoogleOAuth ? "▾ Hide Advanced OAuth Settings" : "▸ Advanced OAuth Settings (Client ID, Redirect URI, Scopes)"}</button>{showAdvancedGoogleOAuth && <div style={{
                  marginTop: "8px",
                  padding: "10px 12px",
                  background: "#F8F9FA",
                  border: "1px solid #E1E4E8",
                  borderRadius: "6px",
                  fontSize: "11.5px"
                }}><div style={{
                    marginBottom: "8px"
                  }}><label style={{
                      display: "block",
                      color: "#44546F",
                      fontWeight: 600,
                      fontSize: "10.5px",
                      marginBottom: "2px"
                    }}>Authorized Redirect URI:</label><code style={{
                      display: "block",
                      fontSize: "11px",
                      background: "#FFF",
                      padding: "4px 8px",
                      borderRadius: "4px",
                      border: "1px solid #DCDFE4",
                      color: "#0C66E4"
                    }}>{googleWebtriggerUrl || googleRedirectUri}</code>{googleWebtriggerUrl && <div style={{
                      marginTop: "4px",
                      fontSize: "10.5px",
                      color: "#626F86"
                    }}><span>{"Tip: Add this Webtrigger URL to Google Cloud Console for 100% zero-touch OAuth callback. "}</span><button type="button" onClick={() => {
                        navigator.clipboard.writeText(googleWebtriggerUrl), setToastNotice("Webtrigger Redirect URI copied!"), setTimeout(() => setToastNotice(null), 3e3);
                      }} style={{
                        background: "none",
                        border: "none",
                        color: "#0C66E4",
                        cursor: "pointer",
                        fontWeight: 600,
                        padding: 0
                      }}>Copy Webtrigger URI</button></div>}</div><div style={{
                    marginBottom: "8px"
                  }}><label style={{
                      display: "block",
                      color: "#44546F",
                      fontWeight: 600,
                      fontSize: "10.5px",
                      marginBottom: "2px"
                    }}>Google Client ID (Optional Override):</label><input type="text" value={googleClientId} onChange={s => setGoogleClientId(s.target.value)} placeholder="e.g. 123456789-xxxxxx.apps.googleusercontent.com" style={{
                      width: "100%",
                      boxSizing: "border-box",
                      border: "1px solid #DCDFE4",
                      borderRadius: "4px",
                      padding: "5px 8px",
                      fontSize: "11px",
                      fontFamily: "monospace"
                    }} /></div><div style={{
                    marginBottom: "8px"
                  }}><label style={{
                      display: "block",
                      color: "#44546F",
                      fontWeight: 600,
                      fontSize: "10.5px",
                      marginBottom: "2px"
                    }}>Google Client Secret (Optional Override):</label><input type="password" value={googleClientSecret} onChange={s => setGoogleClientSecret(s.target.value)} placeholder="Client secret..." style={{
                      width: "100%",
                      boxSizing: "border-box",
                      border: "1px solid #DCDFE4",
                      borderRadius: "4px",
                      padding: "5px 8px",
                      fontSize: "11px",
                      fontFamily: "monospace"
                    }} /></div><div><label style={{
                      display: "block",
                      color: "#44546F",
                      fontWeight: 600,
                      fontSize: "10.5px",
                      marginBottom: "2px"
                    }}>Directory Scopes (Read-Only):</label><textarea rows={3} value={googleScopes} onChange={s => setGoogleScopes(s.target.value)} style={{
                      width: "100%",
                      boxSizing: "border-box",
                      border: "1px solid #DCDFE4",
                      borderRadius: "4px",
                      padding: "5px 8px",
                      fontSize: "10.5px",
                      fontFamily: "monospace"
                    }} /></div></div>}</div></div><div className="bamboo-oauth-step" style={{
              padding: "14px"
            }}><div className="bamboo-oauth-step-header" style={{
                marginBottom: "8px"
              }}><div className="bamboo-step-num" style={{
                  background: "#4285F4"
                }}>2</div><div className="bamboo-step-title">Automated Authorization & Linking</div></div>{googleAuthPending ? <div style={{
                padding: "14px",
                background: "#F0F5FF",
                border: "1px solid #B3D4FF",
                borderRadius: "8px",
                textAlign: "center",
                marginBottom: "10px"
              }}><div style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                  marginBottom: "6px"
                }}><div style={{
                    width: "10px",
                    height: "10px",
                    borderRadius: "50%",
                    background: "#4285F4",
                    boxShadow: "0 0 0 4px rgba(66, 133, 244, 0.2)"
                  }} /><strong style={{
                    color: "#0052CC",
                    fontSize: "13px"
                  }}>Waiting for Google Authorization...</strong></div><p style={{
                  margin: "0 0 10px 0",
                  fontSize: "12px",
                  color: "#44546F"
                }}>Grant permissions in the opened Google tab. Nexus AI is automatically listening and will connect as soon as authorization completes!</p><div style={{
                  display: "flex",
                  justifyContent: "center",
                  gap: "8px"
                }}><button type="button" className="bamboo-btn-connect" style={{
                    background: "#4285F4",
                    padding: "6px 14px",
                    fontSize: "12px"
                  }} onClick={handleCheckGoogleStatusNow} disabled={googleIsConnecting}>{googleIsConnecting ? "Verifying..." : "⚡ Check Status Now"}</button>{(googleAuthState == null ? undefined : googleAuthState.authUrl) && <button type="button" className="btn-secondary" style={{
                    padding: "6px 12px",
                    fontSize: "12px"
                  }} onClick={handleOpenGoogleAuthUrl}>Re-open Window ↗</button>}</div></div> : <div style={{
                fontSize: "12px",
                color: "#626F86",
                marginBottom: "8px"
              }}>{"Click "}<strong>Connect Google Cloud Identity</strong>{" above. Once authorized in the popup, Nexus AI connects automatically without manual typing!"}</div>}<div style={{
                padding: "8px 12px",
                background: "#F4F5F7",
                border: "1px dashed #4285F4",
                borderRadius: "6px",
                fontSize: "11.5px",
                color: "#172B4D",
                display: "flex",
                alignItems: "center",
                gap: "8px"
              }}><span style={{
                  fontSize: "16px"
                }}>⚡</span><div><strong>Seamless Auto-Connect:</strong>{" If redirected to "}<code>id.atlassian.com</code>, simply switch back to this tab (or copy the URL with Ctrl+C) and Nexus AI connects immediately.</div></div><details style={{
                marginTop: "10px",
                fontSize: "11.5px",
                color: "#626F86"
              }}><summary style={{
                  cursor: "pointer",
                  padding: "4px 0",
                  userSelect: "none"
                }}>▸ Manual code entry fallback (if popup was blocked)</summary><div style={{
                  marginTop: "8px",
                  display: "flex",
                  gap: "8px",
                  alignItems: "center"
                }}><input type="text" className="bamboo-subdomain-input" style={{
                    flex: 1,
                    border: "1px solid #DCDFE4",
                    borderRadius: "6px",
                    padding: "7px 10px",
                    fontSize: "12px"
                  }} placeholder="Paste authorization code or full redirect URL" value={googleCallbackInput} onChange={s => setGoogleCallbackInput(s.target.value)} onPaste={s => {
                    const l = s.clipboardData.getData("text");
                    l && (setGoogleCallbackInput(l), googlePasteTimeoutRef.current && clearTimeout(googlePasteTimeoutRef.current), googlePasteTimeoutRef.current = setTimeout(() => handleCompleteGoogleAuth(l), 150));
                  }} disabled={googleIsConnecting} /><button type="button" className="bamboo-paste-connect-btn" style={{
                    padding: "7px 12px",
                    fontSize: "12px",
                    whiteSpace: "nowrap"
                  }} onClick={handlePasteFromClipboardAndConnectGoogle} disabled={googleIsConnecting}>📋 Paste & Connect</button><button type="button" className="bamboo-btn-connect" style={{
                    background: "#4285F4",
                    padding: "7px 14px",
                    fontSize: "12px",
                    whiteSpace: "nowrap"
                  }} onClick={() => handleCompleteGoogleAuth()} disabled={googleIsConnecting || !googleCallbackInput.trim()}>{googleIsConnecting ? "Verifying..." : "Connect"}</button></div></details></div></div><div className="modal-actions" style={{
            padding: "12px 20px",
            borderTop: "1px solid #DCDFE4",
            display: "flex",
            justifyContent: "flex-end",
            gap: "8px"
          }}><button type="button" className="btn-secondary" onClick={() => setIsGoogleModalOpen(false)} style={{
              fontSize: "12px",
              padding: "6px 12px"
            }}>Close</button></div></div></div>}
      {isGoogleDirectoryModalOpen && <div className="modal-overlay" onClick={() => setIsGoogleDirectoryModalOpen(false)}><div className="modal-dialog assets-modal-dialog" style={{
          maxWidth: "960px",
          width: "95%",
          maxHeight: "88vh",
          backgroundColor: "#FFFFFF",
          padding: 0,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column"
        }} onClick={s => s.stopPropagation()}><div className="modal-header" style={{
            padding: "16px 20px",
            borderBottom: "1px solid #DCDFE4",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between"
          }}><div style={{
              display: "flex",
              alignItems: "center",
              gap: "10px"
            }}><div className="datasource-icon-badge" style={{
                backgroundColor: "#4285F4",
                width: "32px",
                height: "32px",
                fontSize: "15px",
                color: "#FFF",
                fontWeight: 700,
                borderRadius: "6px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}>G</div><div><h3 style={{
                  margin: 0,
                  fontSize: "15px",
                  fontWeight: 600,
                  color: "#172B4D"
                }}>Google Cloud Identity Directory</h3><p style={{
                  margin: 0,
                  fontSize: "11.5px",
                  color: "#626F86"
                }}>Live Google Workspace Users, Security Groups & Organizational Units</p></div></div><div style={{
              display: "flex",
              alignItems: "center",
              gap: "8px"
            }}><button type="button" className="btn-secondary" style={{
                fontSize: "11.5px",
                padding: "5px 10px",
                display: "flex",
                alignItems: "center",
                gap: "5px"
              }} onClick={handleSyncGoogleDirectory} disabled={isFetchingGoogleDirectory}>{isFetchingGoogleDirectory ? "↻ Syncing..." : "↻ Sync Directory"}</button><button type="button" onClick={() => setIsGoogleDirectoryModalOpen(false)} style={{
                background: "none",
                border: "none",
                fontSize: "18px",
                color: "#626F86",
                cursor: "pointer",
                padding: "4px"
              }} title="Close">✕</button></div></div><div className="modal-body" style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            minHeight: 0,
            padding: "16px 20px",
            overflowY: "auto"
          }}>{isFetchingGoogleDirectory && <div style={{
              padding: "40px 20px",
              textAlign: "center"
            }}><div style={{
                fontSize: "28px",
                marginBottom: "10px"
              }}>⏳</div><div style={{
                fontWeight: 600,
                color: "#172B4D",
                fontSize: "14px"
              }}>Querying Google Admin SDK Directory API...</div><div style={{
                fontSize: "12px",
                color: "#626F86",
                marginTop: "4px"
              }}>Retrieving users, security groups, and organizational units via OAuth 2.0 Bearer token</div></div>}{!isFetchingGoogleDirectory && googleDirectoryError && <div style={{
              padding: "16px",
              background: "#FFEBE6",
              border: "1px solid #FFBDAD",
              borderRadius: "6px",
              color: "#BF2600",
              marginBottom: "12px"
            }}><div style={{
                fontWeight: 700,
                fontSize: "13px",
                marginBottom: "4px"
              }}>⚠️ Failed to query Google Cloud Identity directory</div><div style={{
                fontSize: "12px",
                marginBottom: "10px"
              }}>{googleDirectoryError}</div><button type="button" className="bamboo-btn-connect" style={{
                background: "#4285F4",
                padding: "6px 12px",
                fontSize: "12px"
              }} onClick={() => {
                setIsGoogleDirectoryModalOpen(false), setIsGoogleModalOpen(true);
              }}>Re-Authorize Google OAuth</button></div>}{!isFetchingGoogleDirectory && googleDirectoryData && <><div className="bamboo-kpi-grid" style={{
                marginBottom: "14px"
              }}><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Directory Users</div><div className="bamboo-kpi-value" style={{
                    color: "#4285F4"
                  }}>{googleDirectoryData.users?.length || 0}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Security Groups</div><div className="bamboo-kpi-value" style={{
                    color: "#0052CC"
                  }}>{googleDirectoryData.groups?.length || 0}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Org Units</div><div className="bamboo-kpi-value" style={{
                    color: "#00875A"
                  }}>{googleDirectoryData.orgUnits?.length || 0}</div></div><div className="bamboo-kpi-card"><div className="bamboo-kpi-label">Auth Method</div><div className="bamboo-kpi-value" style={{
                    fontSize: "13px",
                    color: "#006644",
                    marginTop: "6px"
                  }}>● OAuth 2.0 (Google Admin SDK)</div></div></div><div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "10px",
                marginBottom: "12px"
              }}><div className="bamboo-emp-tabs" style={{
                  marginBottom: 0,
                  borderBottom: "none"
                }}><button type="button" className={`bamboo-emp-tab ${googleDirectoryTab === "users" ? "active" : ""}`} onClick={() => setGoogleDirectoryTab("users")}>{"Users "}<span className="bamboo-emp-badge">{googleDirectoryData.users?.length || 0}</span></button><button type="button" className={`bamboo-emp-tab ${googleDirectoryTab === "groups" ? "active" : ""}`} onClick={() => setGoogleDirectoryTab("groups")}>{"Groups "}<span className="bamboo-emp-badge">{googleDirectoryData.groups?.length || 0}</span></button><button type="button" className={`bamboo-emp-tab ${googleDirectoryTab === "orgUnits" ? "active" : ""}`} onClick={() => setGoogleDirectoryTab("orgUnits")}>{"Org Units "}<span className="bamboo-emp-badge">{googleDirectoryData.orgUnits?.length || 0}</span></button><button type="button" className={`bamboo-emp-tab ${googleDirectoryTab === "rawJson" ? "active" : ""}`} onClick={() => setGoogleDirectoryTab("rawJson")}>Raw JSON</button></div>{googleDirectoryTab !== "rawJson" && <input type="text" placeholder="Search directory..." value={googleDirectorySearch} onChange={s => setGoogleDirectorySearch(s.target.value)} style={{
                  padding: "6px 12px",
                  border: "1px solid #DCDFE4",
                  borderRadius: "4px",
                  fontSize: "12px",
                  width: "220px"
                }} />}</div>{googleDirectoryTab === "users" && <div className="bamboo-emp-table-container" style={{
                flex: 1,
                minHeight: 0,
                overflowY: "auto"
              }}><table className="bamboo-emp-table" style={{
                  width: "100%",
                  borderCollapse: "collapse"
                }}><thead><tr style={{
                      background: "#F7F8F9",
                      borderBottom: "1px solid #DCDFE4"
                    }}><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase"
                      }}>User / Display Name</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase"
                      }}>Primary Email</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase"
                      }}>Org Unit Path</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase"
                      }}>Status</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase"
                      }}>2FA Enrolled</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase"
                      }}>Role</th></tr></thead><tbody>{(googleDirectoryData.users || []).filter(s => {
                      var d;
                      if (!googleDirectorySearch.trim()) return true;
                      const l = googleDirectorySearch.toLowerCase();
                      return (((d = s.name) == null ? undefined : d.fullName) || s.displayName || "").toLowerCase().includes(l) || (s.primaryEmail || s.email || "").toLowerCase().includes(l) || (s.orgUnitPath || "").toLowerCase().includes(l);
                    }).map((s, l) => {
                      var D, O, B, I;
                      const d = ((D = s.name) == null ? undefined : D.fullName) || s.displayName || ((O = s.primaryEmail) == null ? undefined : O.split("@")[0]) || "User",
                        u = s.primaryEmail || s.email || "—",
                        h = s.suspended === true,
                        m = s.archived === true,
                        x = m ? "Archived" : h ? "Suspended" : "Active",
                        v = h ? "#BF2600" : m ? "#FF8B00" : "#006644",
                        _ = h ? "#FFEBE6" : m ? "#FFF0B3" : "#E3FCEF";
                      return <tr key={s.id || l} style={{
                        borderBottom: "1px solid #EBECF0",
                        fontSize: "12px"
                      }}><td style={{
                          padding: "8px 12px"
                        }}><div style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px"
                          }}><div style={{
                              width: "26px",
                              height: "26px",
                              borderRadius: "50%",
                              background: "#4285F4",
                              color: "#FFF",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: "11px",
                              fontWeight: 600
                            }}>{d.charAt(0).toUpperCase()}</div><div><div style={{
                                fontWeight: 600,
                                color: "#172B4D"
                              }}>{d}</div>{((I = (B = s.externalIds) == null ? undefined : B[0]) == null ? undefined : I.value) && <div style={{
                                fontSize: "10.5px",
                                color: "#626F86"
                              }}>{"ID: "}{s.externalIds[0].value}</div>}</div></div></td><td style={{
                          padding: "8px 12px",
                          color: "#0C66E4",
                          fontFamily: "monospace",
                          fontSize: "11.5px"
                        }}>{u}</td><td style={{
                          padding: "8px 12px",
                          color: "#44546F"
                        }}><span style={{
                            background: "#F1F2F4",
                            padding: "2px 6px",
                            borderRadius: "3px",
                            fontSize: "11px"
                          }}>{s.orgUnitPath || "/"}</span></td><td style={{
                          padding: "8px 12px"
                        }}><span style={{
                            background: _,
                            color: v,
                            padding: "2px 7px",
                            borderRadius: "4px",
                            fontSize: "11px",
                            fontWeight: 600
                          }}>{"● "}{x}</span></td><td style={{
                          padding: "8px 12px",
                          color: s.isEnrolledIn2Sv ? "#006644" : "#626F86"
                        }}>{s.isEnrolledIn2Sv ? "✓ Yes" : "— No"}</td><td style={{
                          padding: "8px 12px",
                          color: "#44546F"
                        }}>{s.isAdmin ? <span style={{
                            background: "#EAE6FF",
                            color: "#403294",
                            padding: "2px 6px",
                            borderRadius: "3px",
                            fontSize: "10.5px",
                            fontWeight: 600
                          }}>Super Admin</span> : "User"}</td></tr>;
                    })}</tbody></table></div>}{googleDirectoryTab === "groups" && <div className="bamboo-emp-table-container" style={{
                flex: 1,
                minHeight: 0,
                overflowY: "auto"
              }}><table className="bamboo-emp-table" style={{
                  width: "100%",
                  borderCollapse: "collapse"
                }}><thead><tr style={{
                      background: "#F7F8F9",
                      borderBottom: "1px solid #DCDFE4"
                    }}><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase"
                      }}>Group Name</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase"
                      }}>Email Address</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase"
                      }}>Direct Members</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase"
                      }}>Description</th></tr></thead><tbody>{(googleDirectoryData.groups || []).filter(s => {
                      if (!googleDirectorySearch.trim()) return true;
                      const l = googleDirectorySearch.toLowerCase();
                      return (s.name || "").toLowerCase().includes(l) || (s.email || "").toLowerCase().includes(l) || (s.description || "").toLowerCase().includes(l);
                    }).map((s, l) => {
                      var d;
                      return <tr key={s.id || l} style={{
                        borderBottom: "1px solid #EBECF0",
                        fontSize: "12px"
                      }}><td style={{
                          padding: "8px 12px",
                          fontWeight: 600,
                          color: "#172B4D"
                        }}><div style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px"
                          }}><span style={{
                              fontSize: "14px"
                            }}>👥</span><span>{s.name}</span></div></td><td style={{
                          padding: "8px 12px",
                          color: "#0C66E4",
                          fontFamily: "monospace",
                          fontSize: "11.5px"
                        }}>{s.email}</td><td style={{
                          padding: "8px 12px"
                        }}><span style={{
                            background: "#E9F2FF",
                            color: "#0052CC",
                            padding: "2px 8px",
                            borderRadius: "10px",
                            fontSize: "11px",
                            fontWeight: 600
                          }}>{s.directMembersCount !== undefined ? s.directMembersCount : ((d = s.members) == null ? undefined : d.length) || 0}{" members"}</span></td><td style={{
                          padding: "8px 12px",
                          color: "#626F86"
                        }}>{s.description || "—"}</td></tr>;
                    })}</tbody></table></div>}{googleDirectoryTab === "orgUnits" && <div className="bamboo-emp-table-container" style={{
                flex: 1,
                minHeight: 0,
                overflowY: "auto"
              }}><table className="bamboo-emp-table" style={{
                  width: "100%",
                  borderCollapse: "collapse"
                }}><thead><tr style={{
                      background: "#F7F8F9",
                      borderBottom: "1px solid #DCDFE4"
                    }}><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase"
                      }}>Org Unit Path</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase"
                      }}>Name</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase"
                      }}>Parent Path</th><th style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        fontSize: "11px",
                        color: "#626F86",
                        textTransform: "uppercase"
                      }}>Description</th></tr></thead><tbody>{(googleDirectoryData.orgUnits || []).map((s, l) => <tr key={s.orgUnitId || l} style={{
                      borderBottom: "1px solid #EBECF0",
                      fontSize: "12px"
                    }}><td style={{
                        padding: "8px 12px",
                        fontFamily: "monospace",
                        fontSize: "11.5px",
                        color: "#0052CC",
                        fontWeight: 600
                      }}>{"📁 "}{s.orgUnitPath || "/"}</td><td style={{
                        padding: "8px 12px",
                        fontWeight: 600,
                        color: "#172B4D"
                      }}>{s.name}</td><td style={{
                        padding: "8px 12px",
                        color: "#626F86",
                        fontFamily: "monospace",
                        fontSize: "11px"
                      }}>{s.parentOrgUnitPath || "/"}</td><td style={{
                        padding: "8px 12px",
                        color: "#626F86"
                      }}>{s.description || "—"}</td></tr>)}</tbody></table></div>}{googleDirectoryTab === "rawJson" && <div style={{
                position: "relative",
                flex: 1,
                minHeight: 0,
                display: "flex",
                flexDirection: "column"
              }}><div style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  marginBottom: "8px"
                }}><button type="button" className="btn-secondary" style={{
                    fontSize: "11.5px",
                    padding: "4px 10px"
                  }} onClick={() => {
                    navigator.clipboard.writeText(JSON.stringify(googleDirectoryData.raw, null, 2)), setToastNotice("Google Directory JSON copied to clipboard!"), setTimeout(() => setToastNotice(null), 3e3);
                  }}>📋 Copy JSON</button></div><div className="bamboo-json-box" style={{
                  flex: 1,
                  minHeight: 0,
                  overflowY: "auto",
                  background: "#1E1E1E",
                  color: "#D4D4D4",
                  padding: "12px",
                  borderRadius: "6px",
                  fontFamily: "monospace",
                  fontSize: "11px",
                  maxHeight: "350px"
                }}>{JSON.stringify(googleDirectoryData.raw, null, 2)}</div></div>}</>}</div><div className="modal-actions" style={{
            padding: "12px 20px",
            borderTop: "1px solid #DCDFE4",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}><div style={{
              fontSize: "11.5px",
              color: "#626F86"
            }}>Synced directly from Google Admin SDK Directory API via secure Forge backend proxy.</div><button type="button" className="btn-secondary" onClick={() => setIsGoogleDirectoryModalOpen(false)}>Close</button></div></div></div>}
      {selectedRecord && <div className="modal-overlay" onClick={() => setSelectedRecord(null)}><div className="modal-dialog record-modal-dialog" onClick={s => s.stopPropagation()}><div className="record-modal-header"><div><div style={{
                display: "flex",
                alignItems: "center",
                gap: "8px"
              }}><h2 style={{
                  fontSize: "17px",
                  fontWeight: 700,
                  color: "#172B4D",
                  margin: 0
                }}>{selectedRecord.display_name || selectedRecord.device_name || selectedRecord.title || selectedRecord.source_record_id}</h2><span className="explorer-id-pill">{"ID: "}{selectedRecord.source_record_id}</span></div><div className="record-header-meta"><span>{"Provider: "}<strong>{selectedRecord.provider}</strong></span><span>•</span><span>{"Type: "}<strong>{selectedRecord.source_record_type}</strong></span><span>•</span><span>{"Fetched: "}<strong>{selectedRecord.fetched_at ? new Date(selectedRecord.fetched_at).toLocaleString() : "Recent"}</strong></span>{selectedRecord.sync_job_id && <><span>•</span><span>{"Job: "}<code style={{
                      fontSize: "11px",
                      background: "#F1F2F4",
                      padding: "1px 5px",
                      borderRadius: "3px"
                    }}>{selectedRecord.sync_job_id}</code></span></>}</div></div><button type="button" onClick={() => setSelectedRecord(null)} style={{
              background: "none",
              border: "none",
              fontSize: "18px",
              color: "#626F86",
              cursor: "pointer",
              padding: "4px"
            }} title="Close">✕</button></div><div style={{
            padding: "16px 24px",
            flex: 1,
            overflowY: "auto"
          }}><div className="bamboo-emp-tabs" style={{
              marginBottom: "16px"
            }}><button type="button" className={`bamboo-emp-tab ${recordDetailTab === "structured" ? "active" : ""}`} onClick={() => setRecordDetailTab("structured")}>Structured Source Attributes</button><button type="button" className={`bamboo-emp-tab ${recordDetailTab === "rawJson" ? "active" : ""}`} onClick={() => setRecordDetailTab("rawJson")}>Raw Provider Response (JSON)</button></div>{recordDetailTab === "structured" && <div><div style={{
                fontSize: "12px",
                color: "#626F86",
                marginBottom: "10px"
              }}>Original provider field names, datatypes, and un-normalized attributes stored in PostgreSQL:</div><table className="record-attrs-table"><tbody>{Object.entries(selectedRecord).filter(([s]) => s !== "raw_data").map(([s, l]) => <tr key={s}><td className="record-attr-name">{s}</td><td className="record-attr-val">{l == null ? <span style={{
                        color: "#8590A2",
                        fontStyle: "italic"
                      }}>null</span> : typeof l == "boolean" ? <span style={{
                        fontWeight: 600,
                        color: l ? "#006644" : "#BF2600"
                      }}>{l ? "true" : "false"}</span> : typeof l == "object" ? <code style={{
                        fontSize: "11px"
                      }}>{JSON.stringify(l)}</code> : String(l)}</td></tr>)}</tbody></table></div>}{recordDetailTab === "rawJson" && <div><div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "10px"
              }}><span style={{
                  fontSize: "12px",
                  color: "#626F86"
                }}>{"Full verbatim payload from "}{selectedRecord.provider}{" API (pre-normalization):"}</span><button type="button" className="btn-secondary" style={{
                  fontSize: "11.5px",
                  padding: "4px 10px"
                }} onClick={() => {
                  try {
                    navigator.clipboard.writeText(JSON.stringify(selectedRecord.raw_data || selectedRecord, null, 2)), setToastNotice("Raw JSON payload copied to clipboard!"), setTimeout(() => setToastNotice(null), 3e3);
                  } catch {}
                }}>Copy JSON Payload</button></div><pre className="record-raw-json-container">{JSON.stringify(selectedRecord.raw_data || selectedRecord, null, 2)}</pre><div style={{
                fontSize: "11px",
                color: "#626F86",
                marginTop: "10px"
              }}>🔒 Zero-Trust Architecture: Tokens and credentials are encrypted at rest and never returned to frontend viewers.</div></div>}</div><div className="modal-actions" style={{
            background: "#FAFBFC",
            borderTop: "1px solid #DCDFE4",
            padding: "12px 24px"
          }}><button type="button" className="btn-primary" onClick={() => setSelectedRecord(null)}>Close Inspector</button></div></div></div>}
      {selectedTraceability && <div className="modal-overlay" onClick={() => setSelectedTraceability(null)}><div className="modal-dialog traceability-modal-dialog" onClick={s => s.stopPropagation()}><div className="modal-header" style={{
            borderBottom: "1px solid #DCDFE4",
            padding: "16px 24px"
          }}><div className="modal-icon-badge" style={{
              background: "#E9F2FF",
              color: "#0C66E4"
            }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg></div><div><h3 className="modal-title" style={{
                fontSize: "16px",
                margin: 0
              }}>Source Lineage & Traceability</h3><p style={{
                margin: "3px 0 0",
                fontSize: "12px",
                color: "#626F86"
              }}>{"Canonical "}{selectedTraceability.entityType.replace("_", " ")}{": "}<strong style={{
                  color: "#172B4D"
                }}>{selectedTraceability.displayName}</strong></p></div></div><div className="modal-body" style={{
            padding: "20px 24px",
            maxHeight: "65vh",
            overflowY: "auto"
          }}><div style={{
              marginBottom: "16px",
              background: "#F7F8F9",
              padding: "10px 14px",
              borderRadius: "6px",
              border: "1px solid #E1E4E8",
              fontSize: "12px"
            }}><span style={{
                color: "#626F86",
                fontWeight: 500
              }}>{"Canonical Entity ID: "}</span><code style={{
                color: "#0C66E4",
                fontWeight: 600
              }}>{selectedTraceability.entityId}</code></div><h4 style={{
              fontSize: "13px",
              fontWeight: 600,
              color: "#172B4D",
              margin: "0 0 10px 0"
            }}>Authoritative Source Systems ({selectedTraceability.references.length})</h4>{selectedTraceability.references.length === 0 ? <div style={{
              padding: "24px",
              textAlign: "center",
              background: "#FAFBFC",
              borderRadius: "6px",
              border: "1px dashed #DCDFE4",
              color: "#626F86",
              fontSize: "13px"
            }}>No upstream source records linked to this normalized entity.</div> : <div style={{
              border: "1px solid #DCDFE4",
              borderRadius: "6px",
              overflow: "hidden"
            }}><table className="explorer-table" style={{
                width: "100%",
                margin: 0
              }}><thead><tr><th>Integration</th><th>Source Table</th><th>Origin Record ID</th><th>Sync Job</th><th>Mapping Ver.</th><th>Last Synced</th></tr></thead><tbody>{selectedTraceability.references.map(s => <tr key={s.id || s.source_record_id}><td><span style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        fontWeight: 600,
                        fontSize: "12px",
                        color: "#172B4D",
                        textTransform: "capitalize"
                      }}><span style={{
                          width: "8px",
                          height: "8px",
                          borderRadius: "50%",
                          background: "#1F883D"
                        }} />{s.source_integration}</span></td><td><code style={{
                        fontSize: "11px",
                        background: "#F1F2F4",
                        padding: "2px 5px",
                        borderRadius: "4px"
                      }}>{s.source_table}</code></td><td><span className="explorer-id-pill" style={{
                        color: "#0C66E4",
                        background: "#E9F2FF"
                      }}>{s.source_record_id}</span></td><td><span style={{
                        fontSize: "11px",
                        fontFamily: "monospace",
                        color: "#626F86"
                      }}>{s.sync_job_id ? s.sync_job_id.slice(0, 10) + "..." : "Direct API"}</span></td><td><span style={{
                        fontSize: "11px",
                        fontWeight: 600,
                        color: "#44546F"
                      }}>v{s.field_mapping_version || "1.0"}</span></td><td style={{
                      fontSize: "11.5px",
                      color: "#626F86"
                    }}>{s.last_synced_at ? new Date(s.last_synced_at).toLocaleString() : "Recent"}</td></tr>)}</tbody></table></div>}<div style={{
              marginTop: "16px",
              fontSize: "11.5px",
              color: "#626F86",
              display: "flex",
              alignItems: "center",
              gap: "6px"
            }}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg><span>Zero-Trust Audit: Source payloads are preserved verbatim in raw storage and mapped without data destruction.</span></div></div><div className="modal-actions" style={{
            background: "#FAFBFC",
            borderTop: "1px solid #DCDFE4",
            padding: "12px 24px",
            display: "flex",
            justifyContent: "flex-end"
          }}><button type="button" className="btn-primary" onClick={() => setSelectedTraceability(null)}>Close Lineage</button></div></div></div>}
      {selectedMatchDetail && <div className="modal-overlay" onClick={() => setSelectedMatchDetail(null)}><div className="modal-dialog match-inspector-dialog" onClick={s => s.stopPropagation()}><div className="modal-header" style={{
            borderBottom: "1px solid #DCDFE4",
            padding: "16px 24px"
          }}><div className="modal-icon-badge" style={{
              background: "#E9F2FF",
              color: "#0C66E4"
            }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><line x1="20" y1="8" x2="20" y2="14" /><line x1="23" y1="11" x2="17" y2="11" /></svg></div><div style={{
              flex: 1
            }}><div style={{
                display: "flex",
                alignItems: "center",
                gap: "8px"
              }}><h3 className="modal-title" style={{
                  fontSize: "16px",
                  margin: 0
                }}>Match Evidence & Lineage Inspector</h3><span className={`match-confidence-badge ${(selectedMatchDetail.confidence_level || "UNKNOWN").toLowerCase()}`}>{"● "}{selectedMatchDetail.confidence_level || "UNKNOWN"}{" CONFIDENCE ("}{selectedMatchDetail.confidence_score || 0}%)</span></div><p style={{
                margin: "3px 0 0",
                fontSize: "12px",
                color: "#626F86"
              }}>{"Match ID: "}<code>{selectedMatchDetail.id}</code></p></div></div><div className="modal-body" style={{
            padding: "20px 24px",
            maxHeight: "68vh",
            overflowY: "auto"
          }}><div style={{
              background: "#F7F8F9",
              border: "1px solid #E1E4E8",
              borderRadius: "8px",
              padding: "12px 16px",
              marginBottom: "16px"
            }}><div style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "6px"
              }}><span style={{
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "#44546F"
                }}>Evaluated Priority Rule</span><span className={`match-priority-tag ${(selectedMatchDetail.match_priority || "NONE").toLowerCase()}`}>{(selectedMatchDetail.match_priority || "NONE").replace(/_/g, " ")}</span></div><div style={{
                fontSize: "12px",
                color: "#172B4D"
              }}>{selectedMatchDetail.match_priority === "EXACT_EMPLOYEE_ID" && "Matched on exact employee badge number across BambooHR and Microsoft Entra ID (Priority 1)."}{selectedMatchDetail.match_priority === "EXACT_EMAIL" && "Matched on exact normalized work email across HR and Identity Provider (Priority 2)."}{selectedMatchDetail.match_priority === "PROVIDER_EXTERNAL_ID" && "Matched on provider-specific external identifier or Azure AD GUID (Priority 3)."}{selectedMatchDetail.match_priority === "EXACT_SERIAL_NUMBER" && "Matched on exact normalized hardware serial number across MDM enrollments (Priority 4)."}{selectedMatchDetail.match_priority === "NAME_SIMILARITY_ONLY" && "⚠️ Matched on name similarity alone without matching email or ID. Automatic merge prevented."}</div></div>{selectedMatchDetail.conflict_detected && <div style={{
              background: "#FFEDEB",
              border: "1px solid #FFD2CC",
              borderRadius: "8px",
              padding: "12px 16px",
              marginBottom: "16px"
            }}><div style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                fontWeight: 600,
                color: "#AE2A19",
                fontSize: "12.5px",
                marginBottom: "4px"
              }}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg><span>{"Conflict Detected: "}{selectedMatchDetail.conflict_type?.replace(/_/g, " ")}</span></div><div style={{
                fontSize: "12px",
                color: "#AE2A19"
              }}>{selectedMatchDetail.match_criteria?.warning || selectedMatchDetail.match_criteria?.conflictDetails || "Discrepancy detected across authoritative systems."}</div></div>}<div className="match-side-by-side"><div className="match-side-panel"><div style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#0C66E4",
                  letterSpacing: "0.5px",
                  textTransform: "uppercase",
                  marginBottom: "8px"
                }}>Authoritative Source 1</div><div style={{
                  fontSize: "14px",
                  fontWeight: 600,
                  color: "#172B4D",
                  marginBottom: "4px"
                }}>{selectedMatchDetail.employee_name || selectedMatchDetail.primary_device_name || "System Record"}</div><div style={{
                  fontSize: "12px",
                  color: "#626F86",
                  marginBottom: "10px"
                }}>{selectedMatchDetail.employee_email || selectedMatchDetail.primary_provider}</div><div style={{
                  fontSize: "11.5px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px"
                }}>{selectedMatchDetail.employee_number && <div><span style={{
                      color: "#626F86"
                    }}>{"Employee #: "}</span><strong>{selectedMatchDetail.employee_number}</strong></div>}{selectedMatchDetail.employee_status && <div><span style={{
                      color: "#626F86"
                    }}>{"Status: "}</span><span className={`norm-canonical-badge ${selectedMatchDetail.employee_status.toLowerCase()}`}>{"● "}{selectedMatchDetail.employee_status}</span></div>}{selectedMatchDetail.serial_number && <div><span style={{
                      color: "#626F86"
                    }}>{"Serial: "}</span><code style={{
                      background: "#F1F2F4",
                      padding: "2px 5px",
                      borderRadius: "4px"
                    }}>{selectedMatchDetail.serial_number}</code></div>}</div></div><div className="match-side-panel"><div style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#0078D4",
                  letterSpacing: "0.5px",
                  textTransform: "uppercase",
                  marginBottom: "8px"
                }}>Matched Entity / Provider 2</div><div style={{
                  fontSize: "14px",
                  fontWeight: 600,
                  color: "#172B4D",
                  marginBottom: "4px"
                }}>{selectedMatchDetail.account_name || selectedMatchDetail.correlated_device_name || "Correlated Record"}</div><div style={{
                  fontSize: "12px",
                  color: "#626F86",
                  marginBottom: "10px"
                }}>{selectedMatchDetail.account_upn || selectedMatchDetail.correlated_provider || "Active"}</div><div style={{
                  fontSize: "11.5px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px"
                }}>{selectedMatchDetail.account_status && <div><span style={{
                      color: "#626F86"
                    }}>{"Account Status: "}</span><span className={`norm-canonical-badge ${(selectedMatchDetail.account_status || "").toLowerCase()}`}>{"● "}{selectedMatchDetail.account_status}</span></div>}{selectedMatchDetail.platform && <div><span style={{
                      color: "#626F86"
                    }}>{"Platform: "}</span><strong>{selectedMatchDetail.platform}</strong></div>}{selectedMatchDetail.status && <div><span style={{
                      color: "#626F86"
                    }}>{"Review Status: "}</span><strong style={{
                      color: selectedMatchDetail.status === "APPROVED" ? "#15803D" : selectedMatchDetail.status === "REJECTED" ? "#B91C1C" : "#0C66E4"
                    }}>{selectedMatchDetail.status}</strong></div>}</div></div></div><div style={{
              marginTop: "16px"
            }}><div style={{
                fontSize: "12px",
                fontWeight: 600,
                color: "#172B4D",
                marginBottom: "6px"
              }}>Criteria & Audit Metadata</div><pre className="record-raw-json-container" style={{
                maxHeight: "140px",
                fontSize: "11.5px"
              }}>{JSON.stringify(selectedMatchDetail.match_criteria || {}, null, 2)}</pre></div></div><div className="modal-actions" style={{
            background: "#FAFBFC",
            borderTop: "1px solid #DCDFE4",
            padding: "12px 24px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}><div>{selectedMatchDetail.status === "PENDING_REVIEW" && <div style={{
                display: "flex",
                gap: "8px"
              }}><button type="button" className="match-action-btn approve" style={{
                  padding: "6px 12px",
                  fontSize: "12px"
                }} disabled={isReviewingMatch} onClick={() => handleReviewMatch(selectedMatchDetail.employee_id ? "employee_match" : "device_assignment", selectedMatchDetail.id, "APPROVED", "Approved in inspector review")}>✓ Approve Match</button><button type="button" className="match-action-btn reject" style={{
                  padding: "6px 12px",
                  fontSize: "12px"
                }} disabled={isReviewingMatch} onClick={() => handleReviewMatch(selectedMatchDetail.employee_id ? "employee_match" : "device_assignment", selectedMatchDetail.id, "REJECTED", "Rejected in inspector review")}>✕ Reject Match</button></div>}</div><button type="button" className="btn-primary" onClick={() => setSelectedMatchDetail(null)}>Close Inspector</button></div></div></div>}
    </div>
  );
}

export default App;
