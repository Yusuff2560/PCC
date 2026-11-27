import { chmodSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import { hashAgentToken } from './auth.ts';
import {
  MAX_DEVICES,
  assertSafeBind,
  loadConfig,
  type AppConfig,
} from './config.ts';
import { PccDatabase } from './db.ts';
import { toCsv, type ReportRow } from './reports.ts';
import { dayKey } from './time.ts';
import { MAGIC_PACKET_LENGTH, buildMagicPacket } from './wol.ts';

const ADMIN_TOKEN = 'test-admin-token-0123456789';

function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    host: '127.0.0.1',
    port: 8787,
    dbPath: ':memory:',
    adminToken: ADMIN_TOKEN,
    enableWol: false,
    wolBroadcast: '255.255.255.255',
    wolSubnetCidr: null,
    wolPort: 9,
    timezone: 'UTC',
    meshcentralUrl: null,
    offlineAfterSeconds: 180,
    publicApiUrl: null,
    serveStatic: false,
    ...overrides,
  };
}

function macFor(index: number): string {
  return `02:00:00:00:00:${index.toString(16).padStart(2, '0')}`;
}

function admin<T extends { set(field: string, value: string): T }>(req: T): T {
  return req.set('Authorization', `Bearer ${ADMIN_TOKEN}`);
}

type AdapterInput = { name: string; receivedBytes: number };

describe('PCC API', () => {
  let directory: string;
  let db: PccDatabase;
  let app: ReturnType<typeof createApp>;
  let config: AppConfig;
  let now: Date;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'pcc-test-'));
    db = new PccDatabase(join(directory, 'pcc.sqlite'));
    now = new Date('2026-11-27T10:00:00.000Z');
    config = makeConfig({ dbPath: join(directory, 'pcc.sqlite') });
    app = createApp({ config, db, now: () => now });
  });

  afterEach(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  async function createDevice(index = 1, overrides: Record<string, unknown> = {}) {
    return admin(request(app).post('/api/admin/devices')).send({
      name: `Kasa ${index}`,
      hostname: `PC-${index}`,
      mac: macFor(index),
      identityVerified: true,
      ...overrides,
    });
  }

  async function heartbeat(token: string, adapters: AdapterInput[], hostname = 'PC-1') {
    return request(app)
      .post('/api/agent/heartbeat')
      .set('Authorization', `Bearer ${token}`)
      .send({ hostname, adapters });
  }

  function wakeApp(overrides: Partial<AppConfig> = {}) {
    const sent: { mac: string; broadcast: string; port: number }[] = [];
    const wake = createApp({
      config: makeConfig({ enableWol: true, ...overrides }),
      db,
      now: () => now,
      sendWake: async (mac, broadcast, port) => {
        sent.push({ mac, broadcast, port });
      },
    });
    return { wake, sent };
  }

  it('public health and config do not require an admin token', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');
    expect(health.body.database).toBe('ok');

    const configResponse = await request(app).get('/api/config');
    expect(configResponse.status).toBe(200);
    expect(configResponse.body.maxDevices).toBe(MAX_DEVICES);
    expect(configResponse.body.timezone).toBe('UTC');
    expect(configResponse.body.adminAuthRequired).toBe(true);
    expect(configResponse.body.wol.enabled).toBe(false);
    expect(configResponse.body.wol.broadcast).toBeNull();
    expect(configResponse.body.wol.subnetCidr).toBeNull();
  });

  it('starts with an empty device ledger', async () => {
    const response = await admin(request(app).get('/api/admin/devices'));
    expect(response.status).toBe(200);
    expect(response.body.devices).toEqual([]);
    expect(response.body.maxDevices).toBe(MAX_DEVICES);
  });

  it('creates a device and stores only the token hash', async () => {
    const response = await createDevice(1);
    expect(response.status).toBe(201);
    expect(response.body.device.mac).toBe(macFor(1));
    expect(response.body.device.status).toBe('never');
    expect(response.body.device.identityVerifiedAt).toBe(now.toISOString());
    expect(response.body.agentToken).toMatch(/^pcc_agent_/);

    const row = db.getDeviceByMac(macFor(1));
    expect(row).not.toBeNull();
    expect(row?.agent_token_hash).toBe(hashAgentToken(response.body.agentToken));
    expect(row?.agent_token_hash).not.toBe(response.body.agentToken);
    expect(row?.identity_verified_at).toBe(now.toISOString());
    expect(JSON.stringify(row)).not.toContain(response.body.agentToken);
  });

  it('requires the operator physical identity checkbox', async () => {
    const response = await admin(request(app).post('/api/admin/devices')).send({
      name: 'Kasa 1',
      hostname: 'PC-1',
      mac: macFor(1),
    });
    expect(response.status).toBe(400);
    expect(response.body.error.field).toBe('identityVerified');
    expect(db.countDevices()).toBe(0);
  });

  it('does not create a raw heartbeat history table', () => {
    const tables = db.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as { name: string }[];
    const names = tables.map((table) => table.name);
    expect(names).not.toContain('heartbeats');
    expect(names).toContain('daily_stats');
    expect(names).toContain('adapter_state');
  });

  it('rejects the 15th device with the 14 device limit', async () => {
    for (let index = 1; index <= MAX_DEVICES; index += 1) {
      const response = await createDevice(index);
      expect(response.status).toBe(201);
    }

    const overflow = await createDevice(15);
    expect(overflow.status).toBe(409);
    expect(overflow.body.error.code).toBe('DEVICE_LIMIT');
    expect(db.countDevices()).toBe(MAX_DEVICES);
  });

  it.each([
    ['not-a-mac'],
    ['AA:BB:CC:DD:EE'],
    ['FF:FF:FF:FF:FF:FF'],
    ['01:00:00:00:00:01'],
    ['00:00:00:00:00:00'],
  ])('rejects invalid MAC %s', async (mac) => {
    const response = await createDevice(1, { mac });
    expect(response.status).toBe(400);
    expect(response.body.error.field).toBe('mac');
    expect(db.countDevices()).toBe(0);
  });

  it('requires the admin bearer token when configured', async () => {
    const missing = await request(app).get('/api/admin/devices');
    expect(missing.status).toBe(401);
    expect(missing.headers['www-authenticate']).toBe('Bearer');

    const wrong = await request(app)
      .get('/api/admin/devices')
      .set('Authorization', 'Bearer wrong-token-0123456789');
    expect(wrong.status).toBe(401);

    const correct = await admin(request(app).get('/api/admin/devices'));
    expect(correct.status).toBe(200);
  });

  it('allows loopback-only mode when no admin token is configured', async () => {
    const loopbackApp = createApp({ config: makeConfig({ adminToken: null }), db, now: () => now });
    const response = await request(loopbackApp).get('/api/admin/devices');
    expect(response.status).toBe(200);
  });

  it('authenticates heartbeat, baselines the first day, and accumulates received deltas', async () => {
    const created = await createDevice(1);
    const token = created.body.agentToken as string;

    const wrongToken = await heartbeat('pcc_agent_wrong', [
      { name: 'Ethernet', receivedBytes: 100 },
    ]);
    expect(wrongToken.status).toBe(401);

    const first = await heartbeat(token, [{ name: 'Ethernet', receivedBytes: 1000 }]);
    expect(first.status).toBe(200);
    expect(first.body.day).toBe('2026-11-27');
    expect(first.body.device.today.receivedBytes).toBe(0);
    expect(first.body.device.today.partial).toBe(true);
    expect(first.body.device.status).toBe('online');

    const second = await heartbeat(token, [{ name: 'Ethernet', receivedBytes: 1600 }]);
    expect(second.status).toBe(200);
    expect(second.body.device.today.receivedBytes).toBe(600);
    expect(second.body.device.today.partial).toBe(true);

    const reset = await heartbeat(token, [{ name: 'Ethernet', receivedBytes: 100 }]);
    expect(reset.status).toBe(200);
    expect(reset.body.device.today.receivedBytes).toBe(700);
    expect(reset.body.device.today.partial).toBe(true);

    const report = await admin(request(app).get('/api/admin/reports/daily?days=14'));
    expect(report.status).toBe(200);
    expect(report.body.rows).toHaveLength(1);
    expect(report.body.rows[0].receivedBytes).toBe(700);
    expect(report.body.rows[0].partial).toBe(true);
    expect(report.body.totals.receivedBytes).toBe(700);
  });

  it('tracks per-adapter joins, resets, set changes and day boundaries with partial flags', async () => {
    const created = await createDevice(1);
    const id = created.body.device.id as number;
    const token = created.body.agentToken as string;

    const first = await heartbeat(token, [{ name: 'Ethernet', receivedBytes: 1000 }]);
    expect(first.body.device.today).toMatchObject({ receivedBytes: 0, partial: true });

    const second = await heartbeat(token, [{ name: 'Ethernet', receivedBytes: 1600 }]);
    expect(second.body.device.today).toMatchObject({ receivedBytes: 600, partial: true });

    const reset = await heartbeat(token, [{ name: 'Ethernet', receivedBytes: 100 }]);
    expect(reset.body.device.today).toMatchObject({ receivedBytes: 700, partial: true });

    const addedAdapter = await heartbeat(token, [
      { name: 'Ethernet', receivedBytes: 200 },
      { name: 'Wi-Fi', receivedBytes: 500 },
    ]);
    expect(addedAdapter.body.device.today).toMatchObject({ receivedBytes: 800, partial: true });

    const removedAdapter = await heartbeat(token, [{ name: 'Ethernet', receivedBytes: 300 }]);
    expect(removedAdapter.body.device.today).toMatchObject({ receivedBytes: 900, partial: true });

    const readdedAdapter = await heartbeat(token, [
      { name: 'Ethernet', receivedBytes: 400 },
      { name: 'Wi-Fi', receivedBytes: 600 },
    ]);
    expect(readdedAdapter.body.device.today).toMatchObject({ receivedBytes: 1000, partial: true });
    expect(db.listAdapterStates(id)).toHaveLength(2);

    now = new Date('2026-11-28T10:00:00.000Z');
    const nextDay = await heartbeat(token, [
      { name: 'Ethernet', receivedBytes: 1000 },
      { name: 'Wi-Fi', receivedBytes: 600 },
    ]);
    expect(nextDay.body.day).toBe('2026-11-28');
    expect(nextDay.body.device.today).toMatchObject({ receivedBytes: 0, partial: true });

    const report = await admin(request(app).get('/api/admin/reports/daily?days=7'));
    expect(report.body.rows).toHaveLength(2);
    const previous = report.body.rows.find((row: { day: string }) => row.day === '2026-11-27');
    const current = report.body.rows.find((row: { day: string }) => row.day === '2026-11-28');
    expect(previous?.receivedBytes).toBe(1000);
    expect(previous?.partial).toBe(true);
    expect(current?.receivedBytes).toBe(0);
    expect(current?.partial).toBe(true);
  });

  it('starts a new baseline at the day boundary', async () => {
    const created = await createDevice(1);
    const token = created.body.agentToken as string;

    await heartbeat(token, [{ name: 'Ethernet', receivedBytes: 1000 }]);
    await heartbeat(token, [{ name: 'Ethernet', receivedBytes: 1500 }]);

    now = new Date('2026-11-28T10:00:00.000Z');
    const nextDay = await heartbeat(token, [{ name: 'Ethernet', receivedBytes: 2000 }]);
    expect(nextDay.body.day).toBe('2026-11-28');
    expect(nextDay.body.device.today.receivedBytes).toBe(0);

    const report = await admin(request(app).get('/api/admin/reports/daily?days=7'));
    expect(report.body.rows).toHaveLength(2);
    const previous = report.body.rows.find((row: { day: string }) => row.day === '2026-11-27');
    const current = report.body.rows.find((row: { day: string }) => row.day === '2026-11-28');
    expect(previous?.receivedBytes).toBe(500);
    expect(current?.receivedBytes).toBe(0);
  });

  it('uses PCC_TIMEZONE for the day key', async () => {
    const created = await createDevice(1);
    const token = created.body.agentToken as string;
    now = new Date('2026-11-27T22:30:00.000Z');
    const istanbulApp = createApp({
      config: makeConfig({ timezone: 'Europe/Istanbul' }),
      db,
      now: () => now,
    });

    const response = await request(istanbulApp)
      .post('/api/agent/heartbeat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        hostname: 'PC-1',
        adapters: [{ name: 'Ethernet', receivedBytes: 10 }],
      });

    expect(response.status).toBe(200);
    expect(response.body.day).toBe('2026-11-28');
    expect(dayKey(now, 'Europe/Istanbul')).toBe('2026-11-28');
  });

  it('rejects duplicate adapter names and invalid adapter counters', async () => {
    const created = await createDevice(1);
    const token = created.body.agentToken as string;

    const duplicate = await heartbeat(token, [
      { name: 'Ethernet', receivedBytes: 10 },
      { name: 'ethernet', receivedBytes: 20 },
    ]);
    expect(duplicate.status).toBe(400);
    expect(duplicate.body.error.field).toBe('adapters');

    const negative = await request(app)
      .post('/api/agent/heartbeat')
      .set('Authorization', `Bearer ${token}`)
      .send({ hostname: 'PC-1', adapters: [{ name: 'Ethernet', receivedBytes: -1 }] });
    expect(negative.status).toBe(400);
  });

  it('rotates the agent token and invalidates the old one', async () => {
    const created = await createDevice(1);
    const oldToken = created.body.agentToken as string;
    expect(
      (await heartbeat(oldToken, [{ name: 'Ethernet', receivedBytes: 100 }])).status,
    ).toBe(200);

    const rotated = await admin(request(app).post('/api/admin/devices/1/rotate-token'));
    expect(rotated.status).toBe(200);
    expect(rotated.body.agentToken).toMatch(/^pcc_agent_/);
    expect(rotated.body.agentToken).not.toBe(oldToken);

    const oldResponse = await heartbeat(oldToken, [{ name: 'Ethernet', receivedBytes: 200 }]);
    expect(oldResponse.status).toBe(401);
    const newResponse = await heartbeat(rotated.body.agentToken as string, [
      { name: 'Ethernet', receivedBytes: 300 },
    ]);
    expect(newResponse.status).toBe(200);
  });

  it('keeps the WoL endpoint disabled by default', async () => {
    const created = await createDevice(1);
    expect(created.status).toBe(201);
    const response = await admin(request(app).post('/api/admin/devices/1/wake'));
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('WOL_DISABLED');
  });

  it('gates WoL on identity confirmation, matching heartbeat and offline status', async () => {
    const created = await createDevice(1);
    const id = created.body.device.id as number;
    const token = created.body.agentToken as string;
    const { wake, sent } = wakeApp();

    db.sqlite.prepare('UPDATE devices SET identity_verified_at = NULL WHERE id = ?').run(id);
    const noIdentity = await admin(request(wake).post(`/api/admin/devices/${id}/wake`));
    expect(noIdentity.status).toBe(409);
    expect(noIdentity.body.error.code).toBe('WOL_IDENTITY_UNVERIFIED');
    expect(sent).toHaveLength(0);

    db.sqlite.prepare('UPDATE devices SET identity_verified_at = ? WHERE id = ?').run(
      now.toISOString(),
      id,
    );
    const noHeartbeat = await admin(request(wake).post(`/api/admin/devices/${id}/wake`));
    expect(noHeartbeat.status).toBe(409);
    expect(noHeartbeat.body.error.code).toBe('WOL_NEVER_ONLINE');
    expect(sent).toHaveLength(0);

    await heartbeat(token, [{ name: 'Ethernet', receivedBytes: 100 }], 'PC-2');
    const mismatch = await admin(request(wake).post(`/api/admin/devices/${id}/wake`));
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.error.code).toBe('WOL_HOSTNAME_UNVERIFIED');
    expect(sent).toHaveLength(0);

    db.sqlite
      .prepare('UPDATE devices SET hostname_mismatch = 0, last_hostname = ? WHERE id = ?')
      .run('PC-1', id);
    const online = await admin(request(wake).post(`/api/admin/devices/${id}/wake`));
    expect(online.status).toBe(409);
    expect(online.body.error.code).toBe('WOL_DEVICE_ONLINE');
    expect(sent).toHaveLength(0);

    now = new Date('2026-11-27T10:04:00.000Z');
    const offline = await admin(request(wake).post(`/api/admin/devices/${id}/wake`));
    expect(offline.status).toBe(200);
    expect(offline.body.sent).toBe(true);
    expect(sent).toEqual([
      { mac: macFor(1), broadcast: '255.255.255.255', port: 9 },
    ]);
  });

  it('exports only the approved report fields and marks partial measurements', async () => {
    const created = await createDevice(1);
    const token = created.body.agentToken as string;
    await heartbeat(token, [{ name: 'Ethernet', receivedBytes: 1000 }]);
    await heartbeat(token, [{ name: 'Ethernet', receivedBytes: 1600 }]);

    const report = await admin(request(app).get('/api/admin/reports/daily?days=14'));
    const row = report.body.rows[0] as Record<string, unknown>;
    expect(row.receivedBytes).toBe(600);
    expect(row.partial).toBe(true);
    for (const forbidden of [
      'sentBytes',
      'sentGb',
      'heartbeats',
      'resets',
      'firstAt',
      'lastAt',
      'mac',
      'hostname',
    ]) {
      expect(row).not.toHaveProperty(forbidden);
    }
    expect(report.body.totals).not.toHaveProperty('sentBytes');
    expect(report.body.totals).not.toHaveProperty('sentGb');

    const response = await admin(request(app).get('/api/admin/reports/daily.csv?days=14'));
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/csv');
    expect(response.headers['content-disposition']).toContain('pcc-indirmeler-');
    expect(response.text).toContain('Cihaz;Gün;Alınan bayt;Alınan GB;Ölçüm');
    expect(response.text).toContain('Kasa 1');
    expect(response.text).toContain('Kısmi ölçüm');
    expect(response.text).not.toContain('Gönderilen');
    expect(response.text).not.toContain('Heartbeat');
    expect(response.text).not.toContain('Sıfırlama');
  });

  it('does not add CORS headers', async () => {
    const response = await request(app).get('/api/config').set('Origin', 'https://example.invalid');
    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects an oversized JSON body', async () => {
    const response = await admin(request(app).post('/api/admin/devices')).send({
      name: 'a'.repeat(70_000),
      hostname: 'PC-1',
      mac: macFor(1),
      identityVerified: true,
    });
    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

describe('CSV formula injection', () => {
  const base: Omit<ReportRow, 'deviceId' | 'deviceName'> = {
    day: '2026-11-27',
    receivedBytes: 1234,
    receivedGb: 0.000001234,
    partial: true,
  };

  it('escapes formula-like user-controlled cells with an apostrophe', () => {
    const names = ['=SUM(1,2)', '+1+1', '-1+1', '@SUM(1)', '  =1+1', '\t@cmd'];
    const csv = toCsv(
      names.map((deviceName, index) => ({
        ...base,
        deviceId: index + 1,
        deviceName,
      })),
    );
    for (const name of names) {
      expect(csv).toContain(`'${name}`);
    }
  });

  it('leaves ordinary device names unchanged', () => {
    const csv = toCsv([{ ...base, deviceId: 1, deviceName: 'Kasa 1' }]);
    expect(csv).toContain('Kasa 1');
    expect(csv).not.toContain("'Kasa 1");
  });
});

describe('WoL magic packet', () => {
  it('builds the 102-byte magic packet without sending it', () => {
    const mac = '02:00:00:00:00:01';
    const packet = buildMagicPacket(mac);
    expect(packet).toHaveLength(MAGIC_PACKET_LENGTH);
    expect(packet.subarray(0, 6).equals(Buffer.alloc(6, 0xff))).toBe(true);

    const macBytes = Buffer.from('020000000001', 'hex');
    for (let repeat = 0; repeat < 16; repeat += 1) {
      const start = 6 + repeat * 6;
      expect(packet.subarray(start, start + 6).equals(macBytes)).toBe(true);
    }
  });

  it('rejects invalid MAC input', () => {
    expect(() => buildMagicPacket('not-a-mac')).toThrow();
    expect(() => buildMagicPacket('FF:FF:FF:FF:FF:FF')).toThrow();
  });
});

describe('Startup safety', () => {
  it('refuses non-loopback bind without an admin token', () => {
    expect(() => assertSafeBind('0.0.0.0', null)).toThrow(/PCC_ADMIN_TOKEN/);
    expect(() => assertSafeBind('192.168.1.10', null)).toThrow(/PCC_ADMIN_TOKEN/);
    expect(() => assertSafeBind('127.0.0.1', null)).not.toThrow();
    expect(() => assertSafeBind('127.1.2.3', null)).not.toThrow();
    expect(() => assertSafeBind('::1', null)).not.toThrow();
    expect(() => assertSafeBind('0.0.0.0', ADMIN_TOKEN)).not.toThrow();
  });

  it('loads safe defaults and rejects unsafe environment combinations', () => {
    const defaults = loadConfig({});
    expect(defaults.host).toBe('127.0.0.1');
    expect(defaults.timezone).toBe('Europe/Istanbul');
    expect(defaults.enableWol).toBe(false);
    expect(defaults.wolBroadcast).toBe('255.255.255.255');
    expect(defaults.wolSubnetCidr).toBeNull();

    expect(() => loadConfig({ PCC_HOST: '0.0.0.0' })).toThrow(/PCC_ADMIN_TOKEN/);
    expect(() =>
      loadConfig({ PCC_HOST: '0.0.0.0', PCC_ADMIN_TOKEN: ADMIN_TOKEN }),
    ).not.toThrow();
    expect(() => loadConfig({ PCC_TIMEZONE: 'Mars/Olympus' })).toThrow(/PCC_TIMEZONE/);
    expect(() => loadConfig({ PCC_ADMIN_TOKEN: 'short' })).toThrow(/PCC_ADMIN_TOKEN/);
  });

  it('validates limited and directed WoL broadcast targets', () => {
    const limited = loadConfig({ PCC_WOL_BROADCAST: '255.255.255.255' });
    expect(limited.wolBroadcast).toBe('255.255.255.255');
    expect(limited.wolSubnetCidr).toBeNull();

    const directed = loadConfig({
      PCC_WOL_BROADCAST: '192.168.1.255',
      PCC_WOL_SUBNET_CIDR: '192.168.1.0/24',
    });
    expect(directed.wolBroadcast).toBe('192.168.1.255');
    expect(directed.wolSubnetCidr).toBe('192.168.1.0/24');

    expect(() => loadConfig({ PCC_WOL_BROADCAST: 'not-an-ip' })).toThrow(/PCC_WOL_BROADCAST/);
    expect(() => loadConfig({ PCC_WOL_BROADCAST: '192.168.1.10' })).toThrow(
      /PCC_WOL_SUBNET_CIDR/,
    );
    expect(() => loadConfig({ PCC_WOL_BROADCAST: '8.8.8.8' })).toThrow(/PCC_WOL_SUBNET_CIDR/);
    expect(() =>
      loadConfig({
        PCC_WOL_BROADCAST: '192.168.1.255',
        PCC_WOL_SUBNET_CIDR: '192.168.1.0/31',
      }),
    ).toThrow(/\/31/);
    expect(() =>
      loadConfig({
        PCC_WOL_BROADCAST: '192.168.1.255',
        PCC_WOL_SUBNET_CIDR: '192.168.1.0/32',
      }),
    ).toThrow(/\/31/);
    expect(() =>
      loadConfig({
        PCC_WOL_BROADCAST: '192.168.1.254',
        PCC_WOL_SUBNET_CIDR: '192.168.1.0/24',
      }),
    ).toThrow(/broadcast/);
    expect(() =>
      loadConfig({
        PCC_WOL_BROADCAST: '192.168.1.255',
        PCC_WOL_SUBNET_CIDR: '192.168.1.128/24',
      }),
    ).toThrow(/ağ adresi/);
  });

  it('accepts HTTPS remote API URLs and only loopback HTTP', () => {
    expect(
      loadConfig({ PCC_PUBLIC_API_URL: 'https://pcc.example:8787' }).publicApiUrl,
    ).toBe('https://pcc.example:8787');
    expect(loadConfig({ PCC_PUBLIC_API_URL: 'http://127.0.0.1:8787' }).publicApiUrl).toBe(
      'http://127.0.0.1:8787',
    );
    expect(loadConfig({ PCC_PUBLIC_API_URL: 'http://127.1.2.3:8787' }).publicApiUrl).toBe(
      'http://127.1.2.3:8787',
    );
    expect(loadConfig({ PCC_PUBLIC_API_URL: 'http://localhost:8787' }).publicApiUrl).toBe(
      'http://localhost:8787',
    );
    expect(loadConfig({ PCC_PUBLIC_API_URL: 'http://[::1]:8787' }).publicApiUrl).toBe(
      'http://[::1]:8787',
    );

    expect(() =>
      loadConfig({ PCC_PUBLIC_API_URL: 'http://192.168.1.5:8787' }),
    ).toThrow(/HTTPS/);
    expect(() =>
      loadConfig({ PCC_PUBLIC_API_URL: 'https://user:pass@pcc.example' }),
    ).toThrow(/kullanıcı/);
    expect(() =>
      loadConfig({ PCC_PUBLIC_API_URL: 'https://pcc.example/?token=1' }),
    ).toThrow(/query/);
    expect(() =>
      loadConfig({ PCC_PUBLIC_API_URL: 'https://pcc.example/#fragment' }),
    ).toThrow(/query/);
  });
});

describe('Database file permissions', () => {
  it.skipIf(process.platform === 'win32')(
    'creates a new data directory with 0700 and a database file with 0600',
    () => {
      const root = mkdtempSync(join(tmpdir(), 'pcc-perm-'));
      const dataDir = join(root, 'data');
      const dbPath = join(dataDir, 'pcc.sqlite');
      const database = new PccDatabase(dbPath);
      try {
        expect(statSync(dataDir).mode & 0o777).toBe(0o700);
        expect(statSync(dbPath).mode & 0o777).toBe(0o600);
      } finally {
        database.close();
        rmSync(root, { recursive: true, force: true });
      }
    },
  );

  it.skipIf(process.platform === 'win32')(
    'refuses an existing data directory that is accessible by group/other',
    () => {
      const root = mkdtempSync(join(tmpdir(), 'pcc-perm-'));
      try {
        chmodSync(root, 0o755);
        expect(() => new PccDatabase(join(root, 'pcc.sqlite'))).toThrow(/group\/other/);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    },
  );
});
