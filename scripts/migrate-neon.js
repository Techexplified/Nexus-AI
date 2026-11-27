import dotenv from 'dotenv';
dotenv.config();

import { neon } from '@neondatabase/serverless';

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error('DATABASE_URL is not set in .env!');
  process.exit(1);
}

const sql = neon(dbUrl);

const ddlStatements = [
  // 1. Sync Jobs Table
  `CREATE TABLE IF NOT EXISTS sync_jobs (
    id VARCHAR(100) PRIMARY KEY,
    organization_id VARCHAR(100) NOT NULL,
    integration_id VARCHAR(50) NOT NULL,
    provider VARCHAR(50) NOT NULL,
    status VARCHAR(30) NOT NULL,
    records_fetched INT DEFAULT 0,
    records_stored INT DEFAULT 0,
    error_message TEXT,
    metadata JSONB DEFAULT '{}',
    started_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sync_jobs_org_prov ON sync_jobs(organization_id, provider)`,
  `CREATE INDEX IF NOT EXISTS idx_sync_jobs_started ON sync_jobs(started_at DESC)`,

  // 2. BambooHR Employees
  `CREATE TABLE IF NOT EXISTS source_bamboo_employees (
    id VARCHAR(100) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    integration_id VARCHAR(50) NOT NULL DEFAULT 'bamboohr',
    provider VARCHAR(50) NOT NULL DEFAULT 'bamboohr',
    source_record_id VARCHAR(100) NOT NULL,
    source_record_type VARCHAR(50) NOT NULL DEFAULT 'employee',
    first_name VARCHAR(150),
    last_name VARCHAR(150),
    display_name VARCHAR(300),
    work_email VARCHAR(255),
    employee_number VARCHAR(100),
    department VARCHAR(200),
    job_title VARCHAR(200),
    employment_status VARCHAR(100),
    hire_date VARCHAR(50),
    termination_date VARCHAR(50),
    raw_data JSONB NOT NULL,
    fetched_at TIMESTAMPTZ DEFAULT NOW(),
    last_updated_at TIMESTAMPTZ DEFAULT NOW(),
    sync_job_id VARCHAR(100),
    PRIMARY KEY (organization_id, provider, source_record_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_bamboo_org_email ON source_bamboo_employees(organization_id, work_email)`,
  `CREATE INDEX IF NOT EXISTS idx_bamboo_org_status ON source_bamboo_employees(organization_id, employment_status)`,

  // 3. Google Cloud Identity Users
  `CREATE TABLE IF NOT EXISTS source_google_users (
    id VARCHAR(100) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    integration_id VARCHAR(50) NOT NULL DEFAULT 'google_identity',
    provider VARCHAR(50) NOT NULL DEFAULT 'google_cloud_identity',
    source_record_id VARCHAR(100) NOT NULL,
    source_record_type VARCHAR(50) NOT NULL DEFAULT 'user',
    primary_email VARCHAR(255),
    full_name VARCHAR(300),
    given_name VARCHAR(150),
    family_name VARCHAR(150),
    is_admin BOOLEAN DEFAULT false,
    is_suspended BOOLEAN DEFAULT false,
    is_archived BOOLEAN DEFAULT false,
    org_unit_path VARCHAR(500),
    department VARCHAR(200),
    job_title VARCHAR(200),
    employee_id VARCHAR(100),
    manager_email VARCHAR(255),
    last_login_time VARCHAR(100),
    raw_data JSONB NOT NULL,
    fetched_at TIMESTAMPTZ DEFAULT NOW(),
    last_updated_at TIMESTAMPTZ DEFAULT NOW(),
    sync_job_id VARCHAR(100),
    PRIMARY KEY (organization_id, provider, source_record_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_google_org_email ON source_google_users(organization_id, primary_email)`,
  `CREATE INDEX IF NOT EXISTS idx_google_org_empid ON source_google_users(organization_id, employee_id)`,

  // 3c. Google Cloud Identity Groups
  `CREATE TABLE IF NOT EXISTS source_google_groups (
    id VARCHAR(100) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    integration_id VARCHAR(50) NOT NULL DEFAULT 'google_identity',
    provider VARCHAR(50) NOT NULL DEFAULT 'google_cloud_identity',
    source_record_id VARCHAR(100) NOT NULL,
    name VARCHAR(300),
    email VARCHAR(255),
    description TEXT,
    member_count INT DEFAULT 0,
    members JSONB DEFAULT '[]'::jsonb,
    raw_data JSONB NOT NULL,
    fetched_at TIMESTAMPTZ DEFAULT NOW(),
    last_updated_at TIMESTAMPTZ DEFAULT NOW(),
    sync_job_id VARCHAR(100),
    PRIMARY KEY (organization_id, provider, source_record_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_google_group_email ON source_google_groups(organization_id, email)`,

  // 3d. Google Cloud Identity Organizational Units
  `CREATE TABLE IF NOT EXISTS source_google_org_units (
    id VARCHAR(100) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    integration_id VARCHAR(50) NOT NULL DEFAULT 'google_identity',
    provider VARCHAR(50) NOT NULL DEFAULT 'google_cloud_identity',
    source_record_id VARCHAR(100) NOT NULL,
    name VARCHAR(300),
    org_unit_path VARCHAR(500),
    parent_org_unit_id VARCHAR(100),
    parent_org_unit_path VARCHAR(500),
    raw_data JSONB NOT NULL,
    fetched_at TIMESTAMPTZ DEFAULT NOW(),
    last_updated_at TIMESTAMPTZ DEFAULT NOW(),
    sync_job_id VARCHAR(100),
    PRIMARY KEY (organization_id, provider, source_record_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_google_ou_path ON source_google_org_units(organization_id, org_unit_path)`,

  // 3e. Google Identity Connections
  `CREATE TABLE IF NOT EXISTS google_identity_connections (
    id VARCHAR(100) PRIMARY KEY,
    organization_id VARCHAR(100) NOT NULL,
    status VARCHAR(50) NOT NULL,
    admin_email VARCHAR(255),
    domain VARCHAR(255),
    customer_id VARCHAR(100),
    user_count INT DEFAULT 0,
    group_count INT DEFAULT 0,
    org_unit_count INT DEFAULT 0,
    connected_at TIMESTAMPTZ DEFAULT NOW(),
    last_sync_at TIMESTAMPTZ,
    metadata JSONB DEFAULT '{}'
  )`,
  `CREATE INDEX IF NOT EXISTS idx_google_conn_org ON google_identity_connections(organization_id)`,

  // 4. Unified Source Records Catalog
  `CREATE TABLE IF NOT EXISTS source_records (
    id VARCHAR(100) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    integration_id VARCHAR(50) NOT NULL,
    provider VARCHAR(50) NOT NULL,
    source_record_id VARCHAR(100) NOT NULL,
    source_record_type VARCHAR(50) NOT NULL,
    title VARCHAR(300),
    subtitle VARCHAR(300),
    status VARCHAR(100),
    raw_data JSONB NOT NULL,
    fetched_at TIMESTAMPTZ DEFAULT NOW(),
    last_updated_at TIMESTAMPTZ DEFAULT NOW(),
    sync_job_id VARCHAR(100),
    PRIMARY KEY (organization_id, provider, source_record_type, source_record_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_source_records_org_prov ON source_records(organization_id, provider)`,
  `CREATE INDEX IF NOT EXISTS idx_source_records_type ON source_records(organization_id, source_record_type)`,

  // 8. Normalized Employees
  `CREATE TABLE IF NOT EXISTS normalized_employees (
    id VARCHAR(100) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    source_integration VARCHAR(50) NOT NULL,
    source_record_id VARCHAR(100) NOT NULL,
    employee_number VARCHAR(100),
    first_name VARCHAR(150),
    last_name VARCHAR(150),
    full_name VARCHAR(300),
    work_email VARCHAR(255),
    personal_email VARCHAR(255),
    department_code VARCHAR(150),
    department_name VARCHAR(200),
    job_title VARCHAR(200),
    employment_status VARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
    employment_type VARCHAR(50) DEFAULT 'FULL_TIME',
    hire_date DATE,
    termination_date DATE,
    location VARCHAR(200),
    manager_email VARCHAR(255),
    source_metadata JSONB DEFAULT '{}',
    normalized_at TIMESTAMPTZ DEFAULT NOW(),
    last_synced_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (organization_id, source_integration, source_record_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_norm_emp_org_email ON normalized_employees(organization_id, work_email)`,
  `CREATE INDEX IF NOT EXISTS idx_norm_emp_status ON normalized_employees(organization_id, employment_status)`,
  `CREATE INDEX IF NOT EXISTS idx_norm_emp_num ON normalized_employees(organization_id, employee_number)`,

  // 9. Normalized Identity Accounts
  `CREATE TABLE IF NOT EXISTS normalized_identity_accounts (
    id VARCHAR(100) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    source_integration VARCHAR(50) NOT NULL,
    source_record_id VARCHAR(100) NOT NULL,
    account_id VARCHAR(150),
    user_principal_name VARCHAR(255) NOT NULL,
    email VARCHAR(255),
    display_name VARCHAR(300),
    first_name VARCHAR(150),
    last_name VARCHAR(150),
    employee_id VARCHAR(100),
    department VARCHAR(200),
    job_title VARCHAR(200),
    account_status VARCHAR(50) NOT NULL DEFAULT 'ENABLED',
    is_account_enabled BOOLEAN DEFAULT true,
    account_type VARCHAR(50) DEFAULT 'MEMBER',
    created_at_provider TIMESTAMPTZ,
    last_sign_in_at TIMESTAMPTZ,
    source_metadata JSONB DEFAULT '{}',
    normalized_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (organization_id, source_integration, source_record_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_norm_acc_upn ON normalized_identity_accounts(organization_id, user_principal_name)`,
  `CREATE INDEX IF NOT EXISTS idx_norm_acc_email ON normalized_identity_accounts(organization_id, email)`,
  `CREATE INDEX IF NOT EXISTS idx_norm_acc_empid ON normalized_identity_accounts(organization_id, employee_id)`,

  // 10. Normalized Managed Devices
  `CREATE TABLE IF NOT EXISTS normalized_devices (
    id VARCHAR(100) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    source_integration VARCHAR(50) NOT NULL,
    source_record_id VARCHAR(100) NOT NULL,
    device_name VARCHAR(300) NOT NULL,
    serial_number VARCHAR(150),
    clean_serial_number VARCHAR(150),
    model VARCHAR(200),
    manufacturer VARCHAR(100),
    platform VARCHAR(50) NOT NULL,
    os_name VARCHAR(100),
    os_version VARCHAR(100),
    assigned_user_email VARCHAR(255),
    assigned_user_name VARCHAR(255),
    compliance_state VARCHAR(50) NOT NULL DEFAULT 'UNKNOWN',
    management_state VARCHAR(50) NOT NULL DEFAULT 'MANAGED',
    last_check_in_at TIMESTAMPTZ,
    source_metadata JSONB DEFAULT '{}',
    normalized_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (organization_id, source_integration, source_record_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_norm_dev_serial ON normalized_devices(organization_id, clean_serial_number)`,
  `CREATE INDEX IF NOT EXISTS idx_norm_dev_user ON normalized_devices(organization_id, assigned_user_email)`,
  `CREATE INDEX IF NOT EXISTS idx_norm_dev_platform ON normalized_devices(organization_id, platform)`,

  // 11. Normalized Departments
  `CREATE TABLE IF NOT EXISTS normalized_departments (
    id VARCHAR(100) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    code VARCHAR(150) NOT NULL,
    name VARCHAR(200) NOT NULL,
    source_integration VARCHAR(50),
    active_employee_count INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (organization_id, code)
  )`,

  // 12. Normalized Source References (Traceability Linkage)
  `CREATE TABLE IF NOT EXISTS normalized_source_references (
    id VARCHAR(150) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    normalized_entity_type VARCHAR(50) NOT NULL,
    normalized_entity_id VARCHAR(100) NOT NULL,
    source_integration VARCHAR(50) NOT NULL,
    source_table VARCHAR(100) NOT NULL,
    source_record_id VARCHAR(100) NOT NULL,
    source_fetched_at TIMESTAMPTZ,
    sync_job_id VARCHAR(100),
    linked_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (organization_id, normalized_entity_type, normalized_entity_id, source_integration)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_norm_ref_src ON normalized_source_references(organization_id, source_integration, source_record_id)`,

  // 13. Matched Employees & Identity Accounts (BambooHR <-> Entra ID)
  `CREATE TABLE IF NOT EXISTS matched_employees (
    id VARCHAR(100) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    employee_id VARCHAR(100),
    identity_account_id VARCHAR(100),
    match_priority VARCHAR(50) NOT NULL,
    confidence_level VARCHAR(30) NOT NULL,
    confidence_score NUMERIC(5,2) DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'CONFIRMED',
    match_criteria JSONB DEFAULT '{}',
    conflict_detected BOOLEAN DEFAULT false,
    conflict_type VARCHAR(100),
    matched_at TIMESTAMPTZ DEFAULT NOW(),
    reviewed_by VARCHAR(100),
    reviewed_at TIMESTAMPTZ,
    PRIMARY KEY (organization_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_match_emp_org ON matched_employees(organization_id, employee_id)`,
  `CREATE INDEX IF NOT EXISTS idx_match_emp_acc ON matched_employees(organization_id, identity_account_id)`,
  `CREATE INDEX IF NOT EXISTS idx_match_emp_conf ON matched_employees(organization_id, confidence_level)`,

  // 14. Matched Managed Devices Across MDMs (Intune <-> Kandji <-> Jamf Pro)
  `CREATE TABLE IF NOT EXISTS matched_devices (
    id VARCHAR(100) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    primary_device_id VARCHAR(100) NOT NULL,
    correlated_device_id VARCHAR(100) NOT NULL,
    match_priority VARCHAR(50) NOT NULL,
    confidence_level VARCHAR(30) NOT NULL,
    confidence_score NUMERIC(5,2) DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'CONFIRMED',
    match_criteria JSONB DEFAULT '{}',
    conflict_detected BOOLEAN DEFAULT false,
    conflict_type VARCHAR(100),
    matched_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (organization_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_match_dev_prim ON matched_devices(organization_id, primary_device_id)`,
  `CREATE INDEX IF NOT EXISTS idx_match_dev_corr ON matched_devices(organization_id, correlated_device_id)`,

  // 15. Matched Device Assignments (Employee <-> Device)
  `CREATE TABLE IF NOT EXISTS matched_device_assignments (
    id VARCHAR(100) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    employee_id VARCHAR(100),
    device_id VARCHAR(100) NOT NULL,
    match_priority VARCHAR(50) NOT NULL,
    confidence_level VARCHAR(30) NOT NULL,
    confidence_score NUMERIC(5,2) DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'CONFIRMED',
    match_criteria JSONB DEFAULT '{}',
    conflict_detected BOOLEAN DEFAULT false,
    conflict_type VARCHAR(100),
    matched_at TIMESTAMPTZ DEFAULT NOW(),
    reviewed_by VARCHAR(100),
    reviewed_at TIMESTAMPTZ,
    PRIMARY KEY (organization_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_match_asgn_emp ON matched_device_assignments(organization_id, employee_id)`,
  `CREATE INDEX IF NOT EXISTS idx_match_asgn_dev ON matched_device_assignments(organization_id, device_id)`,

  // 16. Manual Match Reviews
  `CREATE TABLE IF NOT EXISTS manual_match_reviews (
    id VARCHAR(100) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    target_type VARCHAR(50) NOT NULL,
    target_id VARCHAR(100) NOT NULL,
    decision VARCHAR(30) NOT NULL,
    notes TEXT,
    reviewed_by VARCHAR(100),
    reviewed_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (organization_id, target_type, target_id)
  )`,

  // 17. Organization Settings
  `CREATE TABLE IF NOT EXISTS organization_settings (
    organization_id VARCHAR(100) PRIMARY KEY,
    authoritative_sources JSONB DEFAULT '{}',
    reconciliation_rules JSONB DEFAULT '{}',
    settings JSONB DEFAULT '{}',
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`,

  // 18. Reconciliation Runs & History
  `CREATE TABLE IF NOT EXISTS reconciliation_runs (
    id VARCHAR(100) NOT NULL,
    organization_id VARCHAR(100) NOT NULL,
    trigger_type VARCHAR(50) NOT NULL DEFAULT 'MANUAL',
    status VARCHAR(30) NOT NULL DEFAULT 'COMPLETED',
    systems_compared JSONB NOT NULL DEFAULT '[]',
    summary JSONB NOT NULL DEFAULT '{}',
    results JSONB NOT NULL DEFAULT '[]',
    started_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    PRIMARY KEY (organization_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_reconcil_org_time ON reconciliation_runs(organization_id, started_at DESC)`,

  // 19. Raw Source Records Layer
  `CREATE TABLE IF NOT EXISTS raw_source_records (
    id VARCHAR(150) NOT NULL,
    tenant_id VARCHAR(100) NOT NULL,
    connection_id VARCHAR(100),
    source_system VARCHAR(50) NOT NULL,
    entity_category VARCHAR(50) NOT NULL,
    external_id VARCHAR(150) NOT NULL,
    raw_payload JSONB NOT NULL,
    payload_hash VARCHAR(64) NOT NULL,
    source_updated_at TIMESTAMPTZ,
    retrieved_at TIMESTAMPTZ DEFAULT NOW(),
    ingestion_run_id VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (tenant_id, source_system, entity_category, external_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_raw_tenant_hash ON raw_source_records(tenant_id, payload_hash)`,
  `CREATE INDEX IF NOT EXISTS idx_raw_tenant_run ON raw_source_records(tenant_id, ingestion_run_id)`,

  // 20. Canonical Employees
  `CREATE TABLE IF NOT EXISTS canonical_employees (
    canonical_id VARCHAR(100) NOT NULL,
    tenant_id VARCHAR(100) NOT NULL,
    employee_id VARCHAR(100),
    first_name VARCHAR(150),
    last_name VARCHAR(150),
    full_name VARCHAR(300),
    primary_email VARCHAR(255),
    secondary_email VARCHAR(255),
    department VARCHAR(200),
    designation VARCHAR(200),
    employment_status VARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
    joining_date DATE,
    termination_date DATE,
    manager_canonical_id VARCHAR(100),
    employee_type VARCHAR(50),
    business_unit VARCHAR(200),
    location VARCHAR(200),
    country VARCHAR(100),
    source_references JSONB DEFAULT '[]'::jsonb,
    validation_status VARCHAR(30) DEFAULT 'VALID',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    last_normalized_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (tenant_id, canonical_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_can_emp_email ON canonical_employees(tenant_id, primary_email)`,
  `CREATE INDEX IF NOT EXISTS idx_can_emp_empid ON canonical_employees(tenant_id, employee_id)`,

  // 21. Canonical Digital Identities
  `CREATE TABLE IF NOT EXISTS canonical_digital_identities (
    canonical_id VARCHAR(100) NOT NULL,
    tenant_id VARCHAR(100) NOT NULL,
    provider VARCHAR(50) NOT NULL,
    external_user_id VARCHAR(150) NOT NULL,
    username VARCHAR(255),
    email VARCHAR(255),
    account_status VARCHAR(50) DEFAULT 'ACTIVE',
    is_admin BOOLEAN DEFAULT false,
    organizational_unit VARCHAR(500),
    groups JSONB DEFAULT '[]'::jsonb,
    linked_employee_id VARCHAR(100),
    source_references JSONB DEFAULT '[]'::jsonb,
    validation_status VARCHAR(30) DEFAULT 'VALID',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (tenant_id, canonical_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_can_ident_email ON canonical_digital_identities(tenant_id, email)`,
  `CREATE INDEX IF NOT EXISTS idx_can_ident_emp ON canonical_digital_identities(tenant_id, linked_employee_id)`,

  // 22. Canonical Devices
  `CREATE TABLE IF NOT EXISTS canonical_devices (
    canonical_id VARCHAR(100) NOT NULL,
    tenant_id VARCHAR(100) NOT NULL,
    hostname VARCHAR(300),
    serial_number VARCHAR(150),
    clean_serial_number VARCHAR(150),
    hardware_uuid VARCHAR(150),
    manufacturer VARCHAR(150),
    model VARCHAR(200),
    external_device_id VARCHAR(150),
    os_name VARCHAR(100),
    os_version VARCHAR(100),
    os_architecture VARCHAR(50),
    enrollment_status VARCHAR(50),
    compliance_status VARCHAR(50),
    last_check_in TIMESTAMPTZ,
    management_provider VARCHAR(50),
    assigned_employee_id VARCHAR(100),
    source_references JSONB DEFAULT '[]'::jsonb,
    validation_status VARCHAR(30) DEFAULT 'VALID',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (tenant_id, canonical_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_can_dev_serial ON canonical_devices(tenant_id, clean_serial_number)`,
  `CREATE INDEX IF NOT EXISTS idx_can_dev_emp ON canonical_devices(tenant_id, assigned_employee_id)`,

  // 23. Canonical Assets
  `CREATE TABLE IF NOT EXISTS canonical_assets (
    canonical_id VARCHAR(100) NOT NULL,
    tenant_id VARCHAR(100) NOT NULL,
    external_asset_id VARCHAR(150) NOT NULL,
    object_type VARCHAR(150),
    asset_name VARCHAR(300),
    asset_category VARCHAR(150),
    serial_number VARCHAR(150),
    clean_serial_number VARCHAR(150),
    asset_status VARCHAR(50),
    lifecycle_status VARCHAR(50),
    assigned_employee_id VARCHAR(100),
    linked_device_id VARCHAR(100),
    location VARCHAR(200),
    source_references JSONB DEFAULT '[]'::jsonb,
    validation_status VARCHAR(30) DEFAULT 'VALID',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (tenant_id, canonical_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_can_ast_serial ON canonical_assets(tenant_id, clean_serial_number)`,

  // 24. Canonical Service Records
  `CREATE TABLE IF NOT EXISTS canonical_service_records (
    canonical_id VARCHAR(100) NOT NULL,
    tenant_id VARCHAR(100) NOT NULL,
    issue_key VARCHAR(100) NOT NULL,
    issue_id VARCHAR(100),
    issue_type VARCHAR(100),
    summary VARCHAR(500),
    description TEXT,
    status VARCHAR(100),
    priority VARCHAR(50),
    reporter_identity_id VARCHAR(100),
    assignee_identity_id VARCHAR(100),
    related_employee_id VARCHAR(100),
    related_device_id VARCHAR(100),
    related_asset_id VARCHAR(100),
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    source_references JSONB DEFAULT '[]'::jsonb,
    validation_status VARCHAR(30) DEFAULT 'VALID',
    PRIMARY KEY (tenant_id, canonical_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_can_srv_key ON canonical_service_records(tenant_id, issue_key)`,

  // 25. Canonical Groups
  `CREATE TABLE IF NOT EXISTS canonical_groups (
    canonical_id VARCHAR(100) NOT NULL,
    tenant_id VARCHAR(100) NOT NULL,
    external_group_id VARCHAR(150) NOT NULL,
    name VARCHAR(300),
    email VARCHAR(255),
    description TEXT,
    source_references JSONB DEFAULT '[]'::jsonb,
    validation_status VARCHAR(30) DEFAULT 'VALID',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (tenant_id, canonical_id)
  )`,

  // 26. Canonical Organizational Units
  `CREATE TABLE IF NOT EXISTS canonical_organizational_units (
    canonical_id VARCHAR(100) NOT NULL,
    tenant_id VARCHAR(100) NOT NULL,
    name VARCHAR(300),
    path VARCHAR(500),
    parent_canonical_id VARCHAR(100),
    source_references JSONB DEFAULT '[]'::jsonb,
    validation_status VARCHAR(30) DEFAULT 'VALID',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (tenant_id, canonical_id)
  )`,

  // 27. Entity Relationships Graph
  `CREATE TABLE IF NOT EXISTS entity_relationships (
    id VARCHAR(150) NOT NULL,
    tenant_id VARCHAR(100) NOT NULL,
    source_canonical_id VARCHAR(100) NOT NULL,
    relationship_type VARCHAR(50) NOT NULL,
    target_canonical_id VARCHAR(100) NOT NULL,
    source_system VARCHAR(50) NOT NULL,
    external_relationship_id VARCHAR(150),
    confidence NUMERIC(5,2) DEFAULT 1.0,
    valid_from TIMESTAMPTZ DEFAULT NOW(),
    valid_to TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (tenant_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_rel_src ON entity_relationships(tenant_id, source_canonical_id)`,
  `CREATE INDEX IF NOT EXISTS idx_rel_tgt ON entity_relationships(tenant_id, target_canonical_id)`,

  // 28. Attribute-Level Source Provenance (Mandatory)
  `CREATE TABLE IF NOT EXISTS source_attribute_values (
    id VARCHAR(150) NOT NULL,
    tenant_id VARCHAR(100) NOT NULL,
    canonical_entity_id VARCHAR(100) NOT NULL,
    attribute_name VARCHAR(100) NOT NULL,
    attribute_value JSONB,
    source_system VARCHAR(50) NOT NULL,
    external_record_id VARCHAR(150) NOT NULL,
    source_updated_at TIMESTAMPTZ,
    retrieved_at TIMESTAMPTZ DEFAULT NOW(),
    ingestion_run_id VARCHAR(100),
    validation_status VARCHAR(30) DEFAULT 'VALID',
    PRIMARY KEY (tenant_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_attr_prov_ent ON source_attribute_values(tenant_id, canonical_entity_id, attribute_name)`,

  // 29. Data Validation Results
  `CREATE TABLE IF NOT EXISTS data_validation_results (
    id VARCHAR(150) NOT NULL,
    tenant_id VARCHAR(100) NOT NULL,
    canonical_entity_id VARCHAR(100) NOT NULL,
    entity_type VARCHAR(50) NOT NULL,
    validation_status VARCHAR(30) NOT NULL,
    issues JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (tenant_id, id)
  )`,

  // 30. Ingestion Runs
  `CREATE TABLE IF NOT EXISTS ingestion_runs (
    id VARCHAR(100) NOT NULL,
    tenant_id VARCHAR(100) NOT NULL,
    source_system VARCHAR(50) NOT NULL,
    status VARCHAR(30) NOT NULL,
    total_retrieved INT DEFAULT 0,
    total_normalized INT DEFAULT 0,
    total_failed INT DEFAULT 0,
    started_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    error_message TEXT,
    PRIMARY KEY (tenant_id, id)
  )`
];

async function runMigration() {
  console.log(`Starting migration on Neon database (${ddlStatements.length} DDL statements)...`);
  let created = 0;
  for (const ddl of ddlStatements) {
    try {
      await sql.query(ddl);
      created++;
    } catch (e) {
      console.warn(`DDL Notice: ${e.message}`);
    }
  }
  console.log(`Successfully applied ${created}/${ddlStatements.length} DDL statements!`);

  console.log('\nQuerying information_schema.tables to verify:');
  const tables = await sql`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    ORDER BY table_name;
  `;
  console.log(`Found ${tables.length} tables in NeonDB public schema:`);
  tables.forEach((t, i) => console.log(`  ${i + 1}. ${t.table_name}`));
}

runMigration().catch(err => {
  console.error('Migration failed:', err);
});

