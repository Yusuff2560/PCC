import { isIPv4 } from 'node:net';
import { resolve } from 'node:path';

export const APP_NAME = 'PC Kontrol Merkezi';
export const APP_VERSION = '0.1.0';
export const MAX_DEVICES = 14;

export interface AppConfig {
  host: string;
  port: number;
  dbPath: string;
  adminToken: string | null;
  enableWol: boolean;
  wolBroadcast: string;
  wolSubnetCidr: string | null;
  wolPort: number;
  timezone: string;
  meshcentralUrl: string | null;
  offlineAfterSeconds: number;
  publicApiUrl: string | null;
  serveStatic: boolean;
}

function text(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function bool(value: string | undefined): boolean {
  return text(value)?.toLowerCase() === 'true';
}

function integer(value: string | undefined, fallback: number, min: number, max: number, name: string): number {
  const raw = text(value);
  if (!raw) return fallback;
  if (!/^\d+$/.test(raw)) {
    throw new Error(`${name} pozitif bir tam sayı olmalı.`);
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} ${min} ile ${max} arasında olmalı.`);
  }
  return parsed;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function isLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/^\[/, '').replace(/\]$/, '');
  if (normalized === 'localhost' || normalized === '::1' || normalized === '0:0:0:0:0:0:0:1') {
    return true;
  }
  return isIPv4(normalized) && normalized.startsWith('127.');
}

/**
 * Loopback dışına açılan bir API, yönetim anahtarı olmadan başlamamalıdır.
 * Bu kontrol hem PCC_HOST=0.0.0.0 hem de gerçek bir LAN IP'si için geçerlidir.
 */
export function assertSafeBind(host: string, adminToken: string | null): void {
  if (!isLoopbackHost(host) && !adminToken) {
    throw new Error(
      'PCC_HOST loopback dışında ancak PCC_ADMIN_TOKEN tanımlı değil. ' +
        'API başlatılmadı. Yönetim anahtarı olmadan LAN’a açılmasına izin verilmez.',
    );
  }
}

function parseHttpUrl(value: string | undefined, name: string): URL | null {
  const raw = text(value);
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${name} geçerli bir http(s) URL olmalı.`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${name} yalnızca http veya https olabilir.`);
  }
  if (url.username || url.password) {
    throw new Error(`${name} kullanıcı adı/şifre içermemeli.`);
  }
  if (url.search || url.hash || raw.includes('?') || raw.includes('#')) {
    throw new Error(`${name} query veya fragment içermemeli.`);
  }
  return url;
}

function httpUrl(value: string | undefined, name: string): string | null {
  const url = parseHttpUrl(value, name);
  return url ? url.toString().replace(/\/$/, '') : null;
}

/**
 * Ajan API adresi yalnızca HTTPS olabilir. Geliştirme için HTTP yalnızca loopback
 * (localhost, 127/8, ::1) hedeflerinde kabul edilir; uzak HTTP reddedilir.
 */
function agentApiUrl(value: string | undefined, name: string): string | null {
  const url = parseHttpUrl(value, name);
  if (!url) return null;
  if (url.protocol === 'http:' && !isLoopbackHost(url.hostname)) {
    throw new Error(
      `${name} uzak hedef için HTTPS olmalı. HTTP yalnızca localhost, 127/8 veya ::1 üzerinde kabul edilir.`,
    );
  }
  return url.toString().replace(/\/$/, '');
}

function ipv4ToInt(value: string): number {
  return value
    .split('.')
    .reduce((result, part) => ((result << 8) + Number(part)) >>> 0, 0);
}

function intToIpv4(value: number): string {
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 0xff).join('.');
}

/**
 * WoL hedefini sınırlar: varsayılan sınırlı broadcast 255.255.255.255'tir.
 * Directed broadcast kullanılacaksa PCC_WOL_SUBNET_CIDR zorunludur ve
 * PCC_WOL_BROADCAST tam olarak o alt ağın broadcast adresi olmalıdır.
 */
function wolTarget(
  broadcastValue: string | undefined,
  subnetValue: string | undefined,
): { broadcast: string; subnetCidr: string | null } {
  const rawBroadcast = text(broadcastValue) ?? '255.255.255.255';
  const rawSubnet = text(subnetValue);

  if (!isIPv4(rawBroadcast) || rawBroadcast === '0.0.0.0') {
    throw new Error('PCC_WOL_BROADCAST geçerli bir IPv4 yayın adresi olmalı.');
  }

  if (!rawSubnet) {
    if (rawBroadcast !== '255.255.255.255') {
      throw new Error(
        'PCC_WOL_BROADCAST yalnızca 255.255.255.255 olabilir. ' +
          'Directed broadcast için PCC_WOL_SUBNET_CIDR tanımlayın.',
      );
    }
    return { broadcast: '255.255.255.255', subnetCidr: null };
  }

  const match = /^([0-9.]+)\/(\d{1,2})$/.exec(rawSubnet);
  if (!match || !isIPv4(match[1])) {
    throw new Error('PCC_WOL_SUBNET_CIDR geçerli bir IPv4 CIDR olmalı (ör. 192.168.1.0/24).');
  }
  const prefix = Number(match[2]);
  if (prefix > 30) {
    throw new Error('PCC_WOL_SUBNET_CIDR /31 veya /32 olamaz; en fazla /30 kullanılabilir.');
  }

  const networkInt = ipv4ToInt(match[1]);
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  if ((networkInt & mask) >>> 0 !== networkInt) {
    throw new Error('PCC_WOL_SUBNET_CIDR ağ adresi olmalı; host bitleri sıfır olmalıdır.');
  }

  const broadcastInt = (networkInt | (~mask >>> 0)) >>> 0;
  const expectedBroadcast = intToIpv4(broadcastInt);
  if (rawBroadcast !== expectedBroadcast) {
    throw new Error(
      `PCC_WOL_BROADCAST ${rawBroadcast} bu alt ağın broadcast adresi değil. ` +
        `Beklenen: ${expectedBroadcast}.`,
    );
  }

  return {
    broadcast: expectedBroadcast,
    subnetCidr: `${intToIpv4(networkInt)}/${prefix}`,
  };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const host = text(env.PCC_HOST) ?? '127.0.0.1';
  const adminToken = text(env.PCC_ADMIN_TOKEN) ?? null;

  if (adminToken && adminToken.length < 16) {
    throw new Error('PCC_ADMIN_TOKEN en az 16 karakter olmalı.');
  }

  assertSafeBind(host, adminToken);

  const timezone = text(env.PCC_TIMEZONE) ?? 'Europe/Istanbul';
  if (!isValidTimeZone(timezone)) {
    throw new Error(`PCC_TIMEZONE geçerli bir IANA saat dilimi değil: ${timezone}`);
  }

  const wol = wolTarget(env.PCC_WOL_BROADCAST, env.PCC_WOL_SUBNET_CIDR);

  const dbPathRaw = text(env.PCC_DB_PATH) ?? './data/pcc.sqlite';

  return {
    host,
    port: integer(env.PCC_PORT, 8787, 1, 65535, 'PCC_PORT'),
    dbPath: dbPathRaw === ':memory:' ? dbPathRaw : resolve(process.cwd(), dbPathRaw),
    adminToken,
    enableWol: bool(env.PCC_ENABLE_WOL),
    wolBroadcast: wol.broadcast,
    wolSubnetCidr: wol.subnetCidr,
    wolPort: integer(env.PCC_WOL_PORT, 9, 1, 65535, 'PCC_WOL_PORT'),
    timezone,
    meshcentralUrl: httpUrl(env.PCC_MESHCENTRAL_URL, 'PCC_MESHCENTRAL_URL'),
    offlineAfterSeconds: integer(env.PCC_OFFLINE_AFTER_SECONDS, 180, 30, 86400, 'PCC_OFFLINE_AFTER_SECONDS'),
    publicApiUrl: agentApiUrl(env.PCC_PUBLIC_API_URL, 'PCC_PUBLIC_API_URL'),
    serveStatic: bool(env.PCC_SERVE_STATIC),
  };
}
