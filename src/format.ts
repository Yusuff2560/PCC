const numberFormatter = new Intl.NumberFormat('tr-TR');
const compactFormatter = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
const gbFormatter = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 });

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—';
  if (bytes < 1000) return `${numberFormatter.format(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 'B';
  for (const nextUnit of units) {
    value /= 1000;
    unit = nextUnit;
    if (value < 1000) break;
  }
  return `${compactFormatter.format(value)} ${unit}`;
}

export function formatGb(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—';
  return `${gbFormatter.format(bytes / 1_000_000_000)} GB`;
}

export function formatExactBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—';
  return `${numberFormatter.format(bytes)} bayt`;
}

export function formatDateTime(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(date);
}

export function formatDay(day: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat('tr-TR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatRelative(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—';
  const timestamp = new Date(iso).getTime();
  if (Number.isNaN(timestamp)) return '—';
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (seconds < 60) return 'az önce';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} dk önce`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} sa önce`;
  const days = Math.floor(hours / 24);
  return `${days} gün önce`;
}

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

export function statusLabel(status: 'online' | 'offline' | 'never'): string {
  if (status === 'online') return 'Çevrimiçi';
  if (status === 'offline') return 'Çevrimdışı';
  return 'Hiç bağlanmadı';
}
