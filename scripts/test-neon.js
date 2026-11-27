import dotenv from 'dotenv';
dotenv.config();

import { neon, neonConfig } from '@neondatabase/serverless';
import { initDbSchema, db } from '../src/services/db.js';

console.log('Testing connection to NeonDB with DATABASE_URL:');
const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error('DATABASE_URL is not set in .env!');
  process.exit(1);
}

console.log('Target:', dbUrl.replace(/:[^:@]+@/, ':****@'));

async function testNeon() {
  try {
    const sql = neon(dbUrl);
    console.log('Executing test query: SELECT NOW(), current_database(), current_user;');
    const result = await sql`SELECT NOW() as now, current_database() as db, current_user as user;`;
    console.log('Connection successful!');
    console.log('Result:', result);

    console.log('\nChecking existing tables in schema public:');
    const tables = await sql`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name;
    `;
    console.log(`Found ${tables.length} tables in public schema:`, tables.map(t => t.table_name));

  } catch (err) {
    console.error('Direct Neon test error:', err.message);
    if (err.cause) console.error('Cause:', err.cause);
  }
}

testNeon();

