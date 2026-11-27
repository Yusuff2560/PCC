import type {
  CreateDeviceInput,
  CreatedDeviceResponse,
  DailyReport,
  DeviceListResponse,
  Health,
  PublicConfig,
  WakeResponse,
} from './types';

const TOKEN_KEY = 'pcc.adminToken';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field?: string;

  constructor(status: number, code: string, message: string, field?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

export function getAdminToken(): string {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setAdminToken(token: string): void {
  try {
    if (token) window.sessionStorage.setItem(TOKEN_KEY, token);
    else window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // Gizli modda sessionStorage engellenirse oturum belleği çalışmaya devam eder.
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  admin?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers();
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (options.admin) {
    const token = getAdminToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'API’ye ulaşılamadı. Sunucunun çalıştığını kontrol edin.');
  }

  const contentType = response.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : null;

  if (!response.ok) {
    const body = payload as { error?: { code?: string; message?: string; field?: string } } | null;
    throw new ApiError(
      response.status,
      body?.error?.code ?? 'HTTP_ERROR',
      body?.error?.message ?? `İstek başarısız oldu (${response.status}).`,
      body?.error?.field,
    );
  }

  return payload as T;
}

export const api = {
  getConfig(): Promise<PublicConfig> {
    return request<PublicConfig>('/api/config');
  },

  getHealth(): Promise<Health> {
    return request<Health>('/api/health');
  },

  listDevices(): Promise<DeviceListResponse> {
    return request<DeviceListResponse>('/api/admin/devices', { admin: true });
  },

  createDevice(input: CreateDeviceInput): Promise<CreatedDeviceResponse> {
    return request<CreatedDeviceResponse>('/api/admin/devices', {
      method: 'POST',
      body: input,
      admin: true,
    });
  },

  rotateToken(deviceId: number): Promise<CreatedDeviceResponse> {
    return request<CreatedDeviceResponse>(`/api/admin/devices/${deviceId}/rotate-token`, {
      method: 'POST',
      admin: true,
    });
  },

  wakeDevice(deviceId: number): Promise<WakeResponse> {
    return request<WakeResponse>(`/api/admin/devices/${deviceId}/wake`, {
      method: 'POST',
      admin: true,
    });
  },

  getDailyReport(days: number): Promise<DailyReport> {
    return request<DailyReport>(`/api/admin/reports/daily?days=${days}`, { admin: true });
  },

  async downloadCsv(days: number): Promise<{ blob: Blob; filename: string }> {
    const headers = new Headers();
    const token = getAdminToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);

    let response: Response;
    try {
      response = await fetch(`/api/admin/reports/daily.csv?days=${days}`, {
        headers,
        cache: 'no-store',
      });
    } catch {
      throw new ApiError(0, 'NETWORK', 'API’ye ulaşılamadı. CSV indirilemedi.');
    }

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as {
        error?: { code?: string; message?: string };
      } | null;
      throw new ApiError(
        response.status,
        payload?.error?.code ?? 'HTTP_ERROR',
        payload?.error?.message ?? 'CSV indirilemedi.',
      );
    }

    const disposition = response.headers.get('content-disposition') ?? '';
    const filename =
      /filename="([^"]+)"/.exec(disposition)?.[1] ?? `pcc-indirmeler-${days}-gun.csv`;
    return { blob: await response.blob(), filename };
  },
};
