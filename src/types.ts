export type Route = 'ekranlar' | 'guncellemeler' | 'indirmeler' | 'ayarlar';
export type DeviceStatus = 'online' | 'offline' | 'never';

export interface AdapterStat {
  name: string;
  receivedBytes: number;
}

export interface DailyStat {
  day: string;
  receivedBytes: number;
  partial: boolean;
}

export interface Device {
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
  today: DailyStat | null;
}

export interface PublicConfig {
  appName: string;
  version: string;
  maxDevices: number;
  timezone: string;
  offlineAfterSeconds: number;
  adminAuthRequired: boolean;
  wol: {
    enabled: boolean;
    broadcast: string | null;
    subnetCidr: string | null;
    port: number | null;
  };
  meshcentral: {
    configured: boolean;
    url: string | null;
  };
  agent: {
    heartbeatPath: string;
    apiBaseUrl: string | null;
    intervalSecondsHint: number;
  };
}

export interface Health {
  status: 'ok' | 'degraded';
  database: 'ok' | 'error';
  time: string;
  version: string;
}

export interface DeviceListResponse {
  devices: Device[];
  maxDevices: number;
  timezone: string;
  offlineAfterSeconds: number;
  serverTime: string;
}

export interface CreatedDeviceResponse {
  device: Device;
  agentToken: string;
  agentTokenCreatedAt: string;
}

export interface CreateDeviceInput {
  name: string;
  hostname: string;
  mac: string;
  identityVerified: true;
}

export interface WakeResponse {
  sent: boolean;
  mac: string;
  broadcast: string;
  port: number;
  note: string;
}

export interface ReportRow {
  day: string;
  deviceId: number;
  deviceName: string;
  receivedBytes: number;
  receivedGb: number;
  partial: boolean;
}

export interface ReportDay {
  day: string;
  receivedBytes: number;
  receivedGb: number;
  deviceDays: number;
  partialDays: number;
}

export interface DailyReport {
  timezone: string;
  from: string;
  to: string;
  rows: ReportRow[];
  days: ReportDay[];
  totals: {
    receivedBytes: number;
    receivedGb: number;
    deviceDays: number;
    deviceCount: number;
    partialDays: number;
  };
}
