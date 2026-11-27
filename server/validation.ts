import { InputError } from './errors.ts';

const HOSTNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;
const MAC_COMPACT_PATTERN = /^[0-9A-Fa-f]{12}$/;

export interface AdapterStat {
  name: string;
  receivedBytes: number;
}

export interface DeviceInput {
  name: string;
  hostname: string;
  mac: string;
  identityVerified: true;
}

export interface HeartbeatInput {
  hostname: string;
  adapters: AdapterStat[];
}

function asRecord(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InputError(`${field} bir nesne olmalı.`, field);
  }
  return value as Record<string, unknown>;
}

function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function asText(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== 'string') {
    throw new InputError(`${field} metin olmalı.`, field);
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new InputError(`${field} ${min}-${max} karakter arasında olmalı.`, field);
  }
  if (hasControlCharacter(trimmed)) {
    throw new InputError(`${field} kontrol karakteri içermemeli.`, field);
  }
  return trimmed;
}

function asHostname(value: unknown, field: string): string {
  const hostname = asText(value, field, 1, 63);
  if (!HOSTNAME_PATTERN.test(hostname) || hostname.endsWith('.')) {
    throw new InputError(
      `${field} yalnızca harf, rakam, nokta, tire ve alt çizgi içerebilir; harf veya rakamla başlamalı.`,
      field,
    );
  }
  return hostname;
}

function asBytes(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new InputError(`${field} negatif olmayan bir tam sayı olmalı.`, field);
  }
  return value;
}

/** MAC'i AA:BB:CC:DD:EE:FF biçimine getirir; çoklu yayın, yayın ve sıfır adreslerini reddeder. */
export function normalizeMac(value: unknown): string {
  if (typeof value !== 'string') {
    throw new InputError('mac metin olmalı.', 'mac');
  }
  const compact = value.trim().replace(/[:-]/g, '').replace(/\./g, '');
  if (!MAC_COMPACT_PATTERN.test(compact)) {
    throw new InputError('MAC adresi geçersiz. Örnek biçim: xx:xx:xx:xx:xx:xx', 'mac');
  }
  const upper = compact.toUpperCase();
  if (upper === '000000000000') {
    throw new InputError('MAC adresi 00:00:00:00:00:00 olamaz.', 'mac');
  }
  if (upper === 'FFFFFFFFFFFF') {
    throw new InputError('Yayın MAC adresi cihaz kimliği olarak kullanılamaz.', 'mac');
  }
  const firstOctet = Number.parseInt(upper.slice(0, 2), 16);
  if ((firstOctet & 1) === 1) {
    throw new InputError('Çoklu yayın (multicast) MAC adresi kullanılamaz.', 'mac');
  }
  return upper.match(/.{2}/g)!.join(':');
}

export function validateDeviceInput(value: unknown): DeviceInput {
  const body = asRecord(value, 'gövde');
  const name = asText(body.name, 'name', 1, 60);
  const hostname = asHostname(body.hostname, 'hostname');
  const mac = normalizeMac(body.mac);
  if (body.identityVerified !== true) {
    throw new InputError(
      'Fiziksel PC hostname ve MAC kontrolü onayı (identityVerified) zorunludur.',
      'identityVerified',
    );
  }
  return { name, hostname, mac, identityVerified: true };
}

export function validateHeartbeatInput(value: unknown): HeartbeatInput {
  const body = asRecord(value, 'gövde');
  const hostname = asHostname(body.hostname, 'hostname');

  if (!Array.isArray(body.adapters) || body.adapters.length < 1 || body.adapters.length > 32) {
    throw new InputError('adapters 1-32 öğe içeren bir dizi olmalı.', 'adapters');
  }

  const seenNames = new Set<string>();
  let receivedTotal = 0;
  const adapters = body.adapters.map((item, index) => {
    const adapter = asRecord(item, `adapters[${index}]`);
    const name = asText(adapter.name, `adapters[${index}].name`, 1, 128);
    const key = name.toLocaleLowerCase('en-US');
    if (seenNames.has(key)) {
      throw new InputError('Adaptör adları aynı heartbeat içinde benzersiz olmalı.', 'adapters');
    }
    seenNames.add(key);
    const receivedBytes = asBytes(adapter.receivedBytes, `adapters[${index}].receivedBytes`);
    receivedTotal += receivedBytes;
    if (!Number.isSafeInteger(receivedTotal)) {
      throw new InputError('Adaptör sayaç toplamı güvenli tam sayı sınırını aşıyor.', 'adapters');
    }
    return { name, receivedBytes };
  });

  return { hostname, adapters };
}

export function validateDeviceId(value: string): number {
  if (!/^\d+$/.test(value)) {
    throw new InputError('Cihaz kimliği geçersiz.', 'id');
  }
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new InputError('Cihaz kimliği geçersiz.', 'id');
  }
  return id;
}

export function validateDays(value: unknown, fallback = 14): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw new InputError('days 1-90 arasında bir tam sayı olmalı.', 'days');
  }
  const days = Number(value);
  if (!Number.isSafeInteger(days) || days < 1 || days > 90) {
    throw new InputError('days 1-90 arasında bir tam sayı olmalı.', 'days');
  }
  return days;
}
