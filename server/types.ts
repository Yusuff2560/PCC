import type { AdapterStat } from './validation.ts';

export interface DeviceRow {
  id: number;
  name: string;
  hostname: string;
  mac: string;
  agent_token_hash: string;
  agent_token_created_at: string;
  created_at: string;
  identity_verified_at: string | null;
  last_heartbeat_at: string | null;
  last_hostname: string | null;
  hostname_mismatch: number;
}

export interface DailyStatRow {
  device_id: number;
  day: string;
  received_delta_bytes: number;
  partial: number;
}

export interface AdapterStateRow {
  device_id: number;
  adapter_name: string;
  day: string;
  received_bytes: number;
}

export interface HeartbeatRecord {
  receivedAt: string;
  hostname: string;
  adapters: AdapterStat[];
}

export interface DailyReportRow extends DailyStatRow {
  device_name: string;
}

export interface DailyAggregateRow {
  day: string;
  receivedBytes: number;
  deviceDays: number;
  partialDays: number;
}

export interface DailyStat {
  day: string;
  receivedBytes: number;
  partial: boolean;
}
