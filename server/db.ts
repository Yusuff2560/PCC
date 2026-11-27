import { chmodSync, mkdirSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashAgentToken } from './auth.ts';
import { ApiError } from './errors.ts';
import { MAX_DEVICES } from './config.ts';
import type {
  AdapterStateRow,
  DailyAggregateRow,
  DailyReportRow,
  DailyStatRow,
  DeviceRow,
  HeartbeatRecord,
} from './types.ts';
import type { AdapterStat } from './validation.ts';

interface DuplicateRow {
  id: number;
  mac: string;
  hostname: string;
}

function asDeviceRow(value: unknown): DeviceRow {
  return value as DeviceRow;
}

function asDailyStat(value: unknown): DailyStatRow | null {
  return (value as DailyStatRow | undefined) ?? null;
}

function permissions(mode: number): string {
  return (mode & 0o777).toString(8).padStart(3, '0');
}

/**
 * Yeni veri dizini 0700 olur. Mevcut dizin group/other erişimine açıksa
 * içindeki dosyaları sessizce değiştirmek yerine açıklayıcı hata verir.
 */
function ensureSecureDataDirectory(directory: string): void {
  const existing = statSync(directory, { throwIfNoEntry: false });
  if (!existing) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    if (process.platform !== 'win32') {
      chmodSync(directory, 0o700);
    }
    return;
  }

  if (!existing.isDirectory()) {
    throw new Error(`Veri yolu bir dizin değil: ${directory}`);
  }

  if (process.platform !== 'win32' && (existing.mode & 0o077) !== 0) {
    throw new Error(
      `Veri dizini ${directory} group/other erişimine açık (mode ${permissions(existing.mode)}). ` +
        'Güvenlik için dizini elle `chmod 700` yapın; uygulama mevcut dizindeki dosyaları sessizce değiştirmez.',
    );
  }
}

export class PccDatabase {
  readonly sqlite: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') {
      ensureSecureDataDirectory(dirname(path));
    }
    this.sqlite = new DatabaseSync(path);
    this.sqlite.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
    `);
    if (path !== ':memory:' && process.platform !== 'win32') {
      chmodSync(path, 0o600);
    }
    this.migrate();
  }

  private tableColumns(table: string): Set<string> {
    const rows = this.sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    return new Set(rows.map((row) => row.name));
  }

  private migrate(): void {
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS devices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        hostname TEXT NOT NULL COLLATE NOCASE UNIQUE,
        mac TEXT NOT NULL UNIQUE,
        agent_token_hash TEXT NOT NULL UNIQUE,
        agent_token_created_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        identity_verified_at TEXT,
        last_heartbeat_at TEXT,
        last_hostname TEXT,
        hostname_mismatch INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS daily_stats (
        device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
        day TEXT NOT NULL,
        received_delta_bytes INTEGER NOT NULL DEFAULT 0,
        partial INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (device_id, day)
      );

      CREATE INDEX IF NOT EXISTS idx_daily_stats_day ON daily_stats (day);

      CREATE TABLE IF NOT EXISTS adapter_state (
        device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
        adapter_name TEXT NOT NULL,
        day TEXT NOT NULL,
        received_bytes INTEGER NOT NULL,
        PRIMARY KEY (device_id, adapter_name)
      );
    `);

    // Eski sürümden kalan ham heartbeat geçmişi tutulmaz.
    this.sqlite.exec('DROP TABLE IF EXISTS heartbeats;');

    const deviceColumns = this.tableColumns('devices');
    if (!deviceColumns.has('identity_verified_at')) {
      this.sqlite.exec('ALTER TABLE devices ADD COLUMN identity_verified_at TEXT');
    }
    if (!deviceColumns.has('hostname_mismatch')) {
      this.sqlite.exec('ALTER TABLE devices ADD COLUMN hostname_mismatch INTEGER NOT NULL DEFAULT 0');
    }

    const dailyColumns = this.tableColumns('daily_stats');
    if (!dailyColumns.has('partial')) {
      this.transaction(() => {
        this.sqlite.exec(`
          DROP INDEX IF EXISTS idx_daily_stats_day;
          ALTER TABLE daily_stats RENAME TO daily_stats_legacy;
          CREATE TABLE daily_stats (
            device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
            day TEXT NOT NULL,
            received_delta_bytes INTEGER NOT NULL DEFAULT 0,
            partial INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (device_id, day)
          );
          INSERT INTO daily_stats (device_id, day, received_delta_bytes, partial)
            SELECT device_id, day, received_delta_bytes, 1 FROM daily_stats_legacy;
          DROP TABLE daily_stats_legacy;
          CREATE INDEX IF NOT EXISTS idx_daily_stats_day ON daily_stats (day);
        `);
      });
    }
  }

  private transaction<T>(work: () => T): T {
    this.sqlite.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.sqlite.exec('COMMIT');
      return result;
    } catch (error) {
      this.sqlite.exec('ROLLBACK');
      throw error;
    }
  }

  ping(): boolean {
    const row = this.sqlite.prepare('SELECT 1 AS ok').get() as { ok: number };
    return row.ok === 1;
  }

  countDevices(): number {
    const row = this.sqlite.prepare('SELECT COUNT(*) AS count FROM devices').get() as { count: number };
    return row.count;
  }

  createDevice(input: {
    name: string;
    hostname: string;
    mac: string;
    agentToken: string;
    createdAt: string;
    identityVerifiedAt: string | null;
  }): DeviceRow {
    return this.transaction(() => {
      if (this.countDevices() >= MAX_DEVICES) {
        throw new ApiError(
          409,
          'DEVICE_LIMIT',
          `Bu pilot en fazla ${MAX_DEVICES} cihaz kaydı kabul eder.`,
        );
      }

      const duplicate = this.sqlite
        .prepare('SELECT id, mac, hostname FROM devices WHERE mac = ? OR hostname = ? COLLATE NOCASE')
        .get(input.mac, input.hostname) as DuplicateRow | undefined;

      if (duplicate) {
        if (duplicate.mac === input.mac) {
          throw new ApiError(409, 'MAC_EXISTS', 'Bu MAC adresi zaten kayıtlı.');
        }
        throw new ApiError(409, 'HOSTNAME_EXISTS', 'Bu hostname zaten kayıtlı.');
      }

      const tokenHash = hashAgentToken(input.agentToken);
      const result = this.sqlite
        .prepare(
          `INSERT INTO devices
            (name, hostname, mac, agent_token_hash, agent_token_created_at, created_at,
             identity_verified_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          input.name,
          input.hostname,
          input.mac,
          tokenHash,
          input.createdAt,
          input.createdAt,
          input.identityVerifiedAt,
        );

      const device = this.getDeviceById(Number(result.lastInsertRowid));
      if (!device) {
        throw new Error('Cihaz kaydı oluşturuldu ancak okunamadı.');
      }
      return device;
    });
  }

  getDeviceById(id: number): DeviceRow | null {
    const row = this.sqlite.prepare('SELECT * FROM devices WHERE id = ?').get(id);
    return row ? asDeviceRow(row) : null;
  }

  getDeviceByMac(mac: string): DeviceRow | null {
    const row = this.sqlite.prepare('SELECT * FROM devices WHERE mac = ?').get(mac);
    return row ? asDeviceRow(row) : null;
  }

  getDeviceByTokenHash(tokenHash: string): DeviceRow | null {
    const row = this.sqlite.prepare('SELECT * FROM devices WHERE agent_token_hash = ?').get(tokenHash);
    return row ? asDeviceRow(row) : null;
  }

  listDeviceRows(): DeviceRow[] {
    return this.sqlite
      .prepare('SELECT * FROM devices ORDER BY name COLLATE NOCASE ASC, id ASC')
      .all()
      .map(asDeviceRow);
  }

  rotateAgentToken(deviceId: number, newToken: string, rotatedAt: string): DeviceRow | null {
    const tokenHash = hashAgentToken(newToken);
    const result = this.sqlite
      .prepare('UPDATE devices SET agent_token_hash = ?, agent_token_created_at = ? WHERE id = ?')
      .run(tokenHash, rotatedAt, deviceId);
    if (result.changes === 0) return null;
    return this.getDeviceById(deviceId);
  }

  getDailyStat(deviceId: number, day: string): DailyStatRow | null {
    const row = this.sqlite
      .prepare('SELECT * FROM daily_stats WHERE device_id = ? AND day = ?')
      .get(deviceId, day);
    return asDailyStat(row);
  }

  listAdapterStateRows(deviceId: number): AdapterStateRow[] {
    return this.sqlite
      .prepare(
        'SELECT * FROM adapter_state WHERE device_id = ? ORDER BY adapter_name COLLATE NOCASE ASC',
      )
      .all(deviceId) as unknown as AdapterStateRow[];
  }

  listAdapterStates(deviceId: number): AdapterStat[] {
    return this.listAdapterStateRows(deviceId).map((row) => ({
      name: row.adapter_name,
      receivedBytes: row.received_bytes,
    }));
  }

  recordHeartbeat(deviceId: number, heartbeat: HeartbeatRecord, day: string): DailyStatRow {
    return this.transaction(() => {
      const device = this.getDeviceById(deviceId);
      if (!device) {
        throw new Error('Heartbeat için cihaz kaydı bulunamadı.');
      }

      const previousRows = this.listAdapterStateRows(deviceId);
      const previousByName = new Map(previousRows.map((row) => [row.adapter_name, row]));
      const incomingNames = new Set(heartbeat.adapters.map((adapter) => adapter.name));

      let deltaBytes = 0;
      let partial = false;

      for (const adapter of heartbeat.adapters) {
        const previous = previousByName.get(adapter.name);
        if (!previous) {
          // İlk görülen adaptör: baseline, fark yok.
          partial = true;
        } else if (previous.day !== day) {
          // Gün değişimi: gece yarısı arası fark tek güne yazılmaz.
          partial = true;
        } else if (adapter.receivedBytes < previous.received_bytes) {
          // Sayaç resetlendi: mevcut değer fark olarak eklenir.
          deltaBytes += adapter.receivedBytes;
          partial = true;
        } else {
          deltaBytes += adapter.receivedBytes - previous.received_bytes;
        }

        this.sqlite
          .prepare(
            `INSERT INTO adapter_state (device_id, adapter_name, day, received_bytes)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(device_id, adapter_name)
             DO UPDATE SET day = excluded.day, received_bytes = excluded.received_bytes`,
          )
          .run(deviceId, adapter.name, day, adapter.receivedBytes);
      }

      for (const previous of previousRows) {
        if (!incomingNames.has(previous.adapter_name)) {
          // Adaptör kayboldu; geri gelirse yeni görülen adaptör gibi baseline olur.
          partial = true;
          this.sqlite
            .prepare('DELETE FROM adapter_state WHERE device_id = ? AND adapter_name = ?')
            .run(deviceId, previous.adapter_name);
        }
      }

      const currentMismatch =
        heartbeat.hostname.toLocaleLowerCase('en-US') !==
        device.hostname.toLocaleLowerCase('en-US');
      const hostnameMismatch = device.hostname_mismatch === 1 || currentMismatch ? 1 : 0;

      this.sqlite
        .prepare(
          `UPDATE devices
           SET last_heartbeat_at = ?, last_hostname = ?, hostname_mismatch = ?
           WHERE id = ?`,
        )
        .run(heartbeat.receivedAt, heartbeat.hostname, hostnameMismatch, deviceId);

      const existing = this.getDailyStat(deviceId, day);
      if (!existing) {
        this.sqlite
          .prepare(
            `INSERT INTO daily_stats (device_id, day, received_delta_bytes, partial)
             VALUES (?, ?, ?, ?)`,
          )
          .run(deviceId, day, deltaBytes, partial ? 1 : 0);
      } else {
        this.sqlite
          .prepare(
            `UPDATE daily_stats
             SET received_delta_bytes = received_delta_bytes + ?,
                 partial = CASE WHEN partial = 1 OR ? = 1 THEN 1 ELSE 0 END
             WHERE device_id = ? AND day = ?`,
          )
          .run(deltaBytes, partial ? 1 : 0, deviceId, day);
      }

      const updated = this.getDailyStat(deviceId, day);
      if (!updated) {
        throw new Error('Günlük istatistik güncellenemedi.');
      }
      return updated;
    });
  }

  listDailyReports(fromDay: string, toDay: string): DailyReportRow[] {
    return this.sqlite
      .prepare(
        `SELECT s.*, d.name AS device_name
         FROM daily_stats s
         JOIN devices d ON d.id = s.device_id
         WHERE s.day >= ? AND s.day <= ?
         ORDER BY s.day DESC, d.name COLLATE NOCASE ASC, d.id ASC`,
      )
      .all(fromDay, toDay) as unknown as DailyReportRow[];
  }

  listDailyAggregates(fromDay: string, toDay: string): DailyAggregateRow[] {
    return this.sqlite
      .prepare(
        `SELECT day,
                SUM(received_delta_bytes) AS receivedBytes,
                COUNT(*) AS deviceDays,
                SUM(partial) AS partialDays
         FROM daily_stats
         WHERE day >= ? AND day <= ?
         GROUP BY day
         ORDER BY day ASC`,
      )
      .all(fromDay, toDay) as unknown as DailyAggregateRow[];
  }

  close(): void {
    this.sqlite.close();
  }
}
