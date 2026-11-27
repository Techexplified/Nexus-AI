/**
 * Migration Script: Initialize Reconciliation and Conflict Detection Tables
 * Sets up PostgreSQL tables for Nexus AI Cross-System Reconciliation Engine.
 */
import { db, initDbSchema } from '../src/services/db.js';

async function migrate() {
  console.log('--- Migrating Reconciliation Engine Tables to Neon PostgreSQL ---');
  try {
    const success = await initDbSchema();
    console.log(`Migration result: ${success ? 'SUCCESS' : 'FAILED / OFFLINE'}`);
    process.exit(0);
  } catch (err) {
    console.error('Migration error:', err.message);
    process.exit(1);
  }
}

migrate();

