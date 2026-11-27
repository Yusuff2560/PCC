import type { PccDatabase } from './db.ts';
import type { DailyAggregateRow, DailyReportRow } from './types.ts';
import { dayKey, dayRange } from './time.ts';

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

export function gb(bytes: number): number {
  return Number((bytes / 1_000_000_000).toFixed(3));
}

function mapRow(row: DailyReportRow): ReportRow {
  return {
    day: row.day,
    deviceId: row.device_id,
    deviceName: row.device_name,
    receivedBytes: row.received_delta_bytes,
    receivedGb: gb(row.received_delta_bytes),
    partial: row.partial === 1,
  };
}

function mapDay(row: DailyAggregateRow): ReportDay {
  return {
    day: row.day,
    receivedBytes: row.receivedBytes,
    receivedGb: gb(row.receivedBytes),
    deviceDays: row.deviceDays,
    partialDays: row.partialDays,
  };
}

export function buildDailyReport(
  db: PccDatabase,
  days: number,
  timezone: string,
  now: Date,
): DailyReport {
  const range = dayRange(timezone, days, now);
  const rows = db.listDailyReports(range.from, range.to).map(mapRow);
  const dayRows = db.listDailyAggregates(range.from, range.to).map(mapDay);
  const receivedBytes = rows.reduce((sum, row) => sum + row.receivedBytes, 0);

  return {
    timezone,
    from: range.from,
    to: range.to,
    rows,
    days: dayRows,
    totals: {
      receivedBytes,
      receivedGb: gb(receivedBytes),
      deviceDays: rows.length,
      deviceCount: new Set(rows.map((row) => row.deviceId)).size,
      partialDays: rows.filter((row) => row.partial).length,
    },
  };
}

function csvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === 'string' && /^\s*[=+\-@]/.test(text)) {
    // Excel/LibreOffice formül yorumlamasını engelle: hücre metin olarak kalsın.
    text = `'${text}`;
  }
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvGb(bytes: number): string {
  return (bytes / 1_000_000_000).toFixed(3).replace('.', ',');
}

export function toCsv(rows: ReportRow[]): string {
  const header = ['Cihaz', 'Gün', 'Alınan bayt', 'Alınan GB', 'Ölçüm'];
  const lines = rows.map((row) =>
    [
      row.deviceName,
      row.day,
      row.receivedBytes,
      csvGb(row.receivedBytes),
      row.partial ? 'Kısmi ölçüm' : 'Tam ölçüm',
    ]
      .map(csvCell)
      .join(';'),
  );
  return [header.join(';'), ...lines].join('\r\n');
}

export function csvFilename(now: Date, timezone: string): string {
  return `pcc-indirmeler-${dayKey(now, timezone)}.csv`;
}
