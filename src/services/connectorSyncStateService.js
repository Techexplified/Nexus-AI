/**
 * Connector Sync State Service
 * Persists exact last-synced ISO timestamps and record counts per tenant + connector
 * in Neon Postgres (`connector_sync_state`), so the Connections page always displays
 * the real database sync timestamp instead of stale "Just now" strings.
 */
import { db } from './db.js';

const memorySyncState = new Map();
let tableEnsured = false;

async function ensureSyncStateTable() {
  if (tableEnsured) return;
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS connector_sync_state (
        tenant_id VARCHAR(100) NOT NULL,
        connector_id VARCHAR(64) NOT NULL,
        last_synced_at TIMESTAMPTZ,
        record_count INT DEFAULT 0,
        status VARCHAR(40) DEFAULT 'Connected',
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (tenant_id, connector_id)
      )
    `);
    tableEnsured = true;
  } catch (e) {
    // Fallback to memory cache if DB is temporarily unreachable
  }
}

export function formatSyncTimestamp(iso) {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'Never';

  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  const timeStr = d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });

  if (sameDay) {
    return `Today, ${timeStr}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();

  if (isYesterday) {
    return `Yesterday, ${timeStr}`;
  }

  const dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${dateStr}, ${timeStr}`;
}

export const connectorSyncStateService = {
  async recordSync(tenantId = 'default-org', connectorId, { recordCount = 0, status = 'Connected', syncedAt = null } = {}) {
    if (!connectorId) return null;
    const isDisconnected = status === 'Not Connected' || status === 'Disconnected' || status === 'Not Configured';
    const iso = syncedAt ? new Date(syncedAt).toISOString() : (isDisconnected ? null : new Date().toISOString());
    const nowIso = new Date().toISOString();
    const record = {
      tenantId,
      connectorId,
      lastSyncedAt: iso,
      recordCount: Number(recordCount) || 0,
      status,
      updatedAt: nowIso
    };

    memorySyncState.set(`${tenantId}:${connectorId}`, record);

    try {
      await ensureSyncStateTable();
      await db.query(
        `INSERT INTO connector_sync_state (tenant_id, connector_id, last_synced_at, record_count, status, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (tenant_id, connector_id) DO UPDATE SET
           last_synced_at = EXCLUDED.last_synced_at,
           record_count = EXCLUDED.record_count,
           status = EXCLUDED.status,
           updated_at = EXCLUDED.updated_at`,
        [tenantId, connectorId, iso, record.recordCount, status, nowIso]
      );
    } catch (e) {
      // Memory store already updated
    }

    return record;
  },

  async getSyncState(tenantId = 'default-org', connectorId) {
    const key = `${tenantId}:${connectorId}`;
    try {
      await ensureSyncStateTable();
      const res = await db.query(
        `SELECT tenant_id, connector_id, last_synced_at, record_count, status, updated_at
         FROM connector_sync_state
         WHERE tenant_id = $1 AND connector_id = $2
         LIMIT 1`,
        [tenantId, connectorId]
      );
      if (res?.rows && res.rows.length > 0) {
        const r = res.rows[0];
        const iso = r.last_synced_at ? new Date(r.last_synced_at).toISOString() : null;
        const record = {
          tenantId: r.tenant_id,
          connectorId: r.connector_id,
          lastSyncedAt: iso,
          recordCount: Number(r.record_count) || 0,
          status: r.status || 'Connected',
          updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : iso
        };
        memorySyncState.set(key, record);
        return record;
      }
    } catch (e) {}

    return memorySyncState.get(key) || null;
  },

  async getAllSyncStates(tenantId = 'default-org') {
    const map = {};
    for (const [key, val] of memorySyncState.entries()) {
      if (key.startsWith(`${tenantId}:`)) {
        map[val.connectorId] = val;
      }
    }

    try {
      await ensureSyncStateTable();
      const res = await db.query(
        `SELECT tenant_id, connector_id, last_synced_at, record_count, status, updated_at
         FROM connector_sync_state
         WHERE tenant_id = $1`,
        [tenantId]
      );
      if (res?.rows) {
        for (const r of res.rows) {
          const iso = r.last_synced_at ? new Date(r.last_synced_at).toISOString() : null;
          const record = {
            tenantId: r.tenant_id,
            connectorId: r.connector_id,
            lastSyncedAt: iso,
            recordCount: Number(r.record_count) || 0,
            status: r.status || 'Connected',
            updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : iso
          };
          memorySyncState.set(`${tenantId}:${r.connector_id}`, record);
          map[r.connector_id] = record;
        }
      }
    } catch (e) {}

    return map;
  },

  formatSyncTimestamp
};

