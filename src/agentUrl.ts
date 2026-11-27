export type AgentUrlLevel = 'ok' | 'loopback-http' | 'error';

export interface AgentUrlCheck {
  valid: boolean;
  level: AgentUrlLevel;
  message: string;
}

function isLoopbackHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/^\[/, '').replace(/\]$/, '');
  if (normalized === 'localhost' || normalized === '::1' || normalized === '0:0:0:0:0:0:0:1') {
    return true;
  }
  const parts = normalized.split('.');
  if (parts.length !== 4) return false;
  if (
    !parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255)
  ) {
    return false;
  }
  return parts[0] === '127';
}

/**
 * Ajan API adresi için sunucudaki PCC_PUBLIC_API_URL kuralının tarayıcı tarafı.
 * Uzak hedefler HTTPS olmalı; HTTP yalnızca loopback geliştirme içindir.
 */
export function checkAgentApiUrl(raw: string): AgentUrlCheck {
  const value = raw.trim();
  if (!value) {
    return { valid: false, level: 'error', message: 'Ajan API adresi gerekli.' };
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return {
      valid: false,
      level: 'error',
      message: 'Geçerli bir http(s) URL girin (ör. https://pcc-yonetim.yerel:8787).',
    };
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { valid: false, level: 'error', message: 'Yalnızca http veya https kullanılabilir.' };
  }
  if (url.username || url.password) {
    return {
      valid: false,
      level: 'error',
      message: 'URL kullanıcı adı veya şifre içermemeli; sırlar adrese yazılmaz.',
    };
  }
  if (url.search || url.hash || value.includes('?') || value.includes('#')) {
    return {
      valid: false,
      level: 'error',
      message: 'URL query veya fragment içermemeli; bunlar public yapılandırmaya sızabilir.',
    };
  }

  if (url.protocol === 'http:') {
    if (!isLoopbackHost(url.hostname)) {
      return {
        valid: false,
        level: 'error',
        message:
          'Uzak hedef için HTTP kabul edilmez. HTTPS kullanın; HTTP yalnızca localhost, 127/8 veya ::1 üzerinde geliştirme içindir.',
      };
    }
    return {
      valid: true,
      level: 'loopback-http',
      message:
        'Loopback HTTP yalnızca geliştirme içindir. Ajan başka bir PC’de çalışacaksa yönetim PC’sinin HTTPS adresini girin.',
    };
  }

  return { valid: true, level: 'ok', message: 'HTTPS hedef kullanılabilir.' };
}
