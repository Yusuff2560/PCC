import type { AppConfig } from './config.ts';
import type { DailyStatRow, DeviceRow } from './types.ts';
import type { AdapterStat } from './validation.ts';

export type DeviceStatus = 'online' | 'offline' | 'never';

export interface DeviceApi {
  id: number;
  name: string;
  hostname: string;
  mac: string;
  createdAt: string;
  identityVerifiedAt: string | null;
  lastHeartbeatAt: string | null;
  lastHostname: string | null;
  status: DeviceStatus;
  adapters: AdapterStat[];
  hostnameMismatch: boolean;
  wolEligible: boolean;
  wolBlockedReason: string | null;
  tokenRotatedAt: string;
  today: {
    day: string;
    receivedBytes: number;
    partial: boolean;
  } | null;
}

export interface WolGate {
  eligible: boolean;
  code: string | null;
  reason: string | null;
}

function statusOf(row: DeviceRow, config: AppConfig, now: Date): DeviceStatus {
  if (!row.last_heartbeat_at) return 'never';
  const ageMs = now.getTime() - new Date(row.last_heartbeat_at).getTime();
  return ageMs <= config.offlineAfterSeconds * 1000 ? 'online' : 'offline';
}

export function evaluateWolGate(
  row: DeviceRow,
  config: AppConfig,
  now: Date,
  status: DeviceStatus = statusOf(row, config, now),
): WolGate {
  if (!config.enableWol) {
    return {
      eligible: false,
      code: 'WOL_DISABLED',
      reason: 'Wake-on-LAN kapalı. Etkinleştirmek için PCC_ENABLE_WOL=true gerekir.',
    };
  }
  if (!row.identity_verified_at) {
    return {
      eligible: false,
      code: 'WOL_IDENTITY_UNVERIFIED',
      reason:
        'Operatör saha kontrolü işaretlenmemiş. Fiziksel hostname/MAC kontrolü olmadan WoL kullanılamaz.',
    };
  }
  if (!row.last_heartbeat_at) {
    return {
      eligible: false,
      code: 'WOL_NEVER_ONLINE',
      reason: 'Bu cihazdan hiç heartbeat alınmadı; WoL için eşleşen heartbeat gerekir.',
    };
  }
  const currentMismatch =
    Boolean(row.last_hostname) &&
    row.last_hostname!.toLocaleLowerCase('en-US') !== row.hostname.toLocaleLowerCase('en-US');
  if (row.hostname_mismatch === 1 || currentMismatch) {
    return {
      eligible: false,
      code: 'WOL_HOSTNAME_UNVERIFIED',
      reason:
        'Heartbeat hostname’i kayıtlı hostname ile eşleşmiyor. WoL kapalı; cihazı yerinde doğrulayın.',
    };
  }
  if (status === 'online') {
    return {
      eligible: false,
      code: 'WOL_DEVICE_ONLINE',
      reason: 'Cihaz çevrimiçi. WoL yalnızca çevrimdışı cihaz için gönderilebilir.',
    };
  }
  if (status !== 'offline') {
    return {
      eligible: false,
      code: 'WOL_DEVICE_NOT_OFFLINE',
      reason: 'Cihaz çevrimdışı değil; WoL gönderilemez.',
    };
  }
  return { eligible: true, code: null, reason: null };
}

export function serializeDailyStat(row: DailyStatRow | null): DeviceApi['today'] {
  if (!row) return null;
  return {
    day: row.day,
    receivedBytes: row.received_delta_bytes,
    partial: row.partial === 1,
  };
}

export function serializeDevice(
  row: DeviceRow,
  today: DailyStatRow | null,
  adapters: AdapterStat[],
  config: AppConfig,
  now: Date,
): DeviceApi {
  const status = statusOf(row, config, now);
  const gate = evaluateWolGate(row, config, now, status);
  const currentMismatch =
    Boolean(row.last_hostname) &&
    row.last_hostname!.toLocaleLowerCase('en-US') !== row.hostname.toLocaleLowerCase('en-US');

  return {
    id: row.id,
    name: row.name,
    hostname: row.hostname,
    mac: row.mac,
    createdAt: row.created_at,
    identityVerifiedAt: row.identity_verified_at,
    lastHeartbeatAt: row.last_heartbeat_at,
    lastHostname: row.last_hostname,
    status,
    adapters,
    hostnameMismatch: row.hostname_mismatch === 1 || currentMismatch,
    wolEligible: gate.eligible,
    wolBlockedReason: gate.reason,
    tokenRotatedAt: row.agent_token_created_at,
    today: serializeDailyStat(today),
  };
}
