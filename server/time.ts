const formatterCache = new Map<string, Intl.DateTimeFormat>();

function dayFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

/** Sunucunun UTC anını, yapılandırılmış saat diliminde YYYY-MM-DD gün anahtarına çevirir. */
export function dayKey(date: Date, timeZone: string): string {
  const parts = dayFormatter(timeZone).formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  if (!year || !month || !day) {
    throw new Error('Gün anahtarı hesaplanamadı.');
  }
  return `${year}-${month}-${day}`;
}

/** YYYY-MM-DD gün anahtarını takvim günü olarak kaydırır; saat dilimi dönüşümü yapmaz. */
export function addDaysToDayKey(day: string, delta: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw new Error(`Geçersiz gün anahtarı: ${day}`);
  }
  const [year, month, date] = day.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, date + delta));
  return shifted.toISOString().slice(0, 10);
}

export function dayRange(timeZone: string, days: number, now: Date): { from: string; to: string } {
  const to = dayKey(now, timeZone);
  return { from: addDaysToDayKey(to, -(days - 1)), to };
}
