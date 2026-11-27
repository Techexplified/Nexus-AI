import dotenv from 'dotenv';
dotenv.config();

import { neon } from '@neondatabase/serverless';

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error('DATABASE_URL is not set in .env!');
  process.exit(1);
}

const sql = neon(dbUrl);

const legacyTables = [
  'source_entra_users',
  'source_intune_devices',
  'source_kandji_devices',
  'source_jamf_devices'
];

async function dropLegacyTables() {
  console.log(`Dropping legacy tables (${legacyTables.join(', ')})...`);
  for (const table of legacyTables) {
    try {
      await sql.query(`DROP TABLE IF EXISTS ${table} CASCADE;`);
      console.log(`  ✓ Dropped ${table} (if existed)`);
    } catch (e) {
      console.warn(`  Notice dropping ${table}:`, e.message);
    }
  }

  console.log('\nQuerying remaining live tables in public schema:');
  const tables = await sql`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    ORDER BY table_name;
  `;
  console.log(`\nActive Neon Tables (${tables.length}):`);
  tables.forEach((t, i) => console.log(`  ${i + 1}. ${t.table_name}`));
}

dropLegacyTables().catch(err => {
  console.error('Cleanup failed:', err);
  process.exit(1);
});

