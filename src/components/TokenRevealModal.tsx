import { useState } from 'react';
import { checkAgentApiUrl } from '../agentUrl';
import type { CreatedDeviceResponse, PublicConfig } from '../types';
import { CheckIcon, CopyIcon, KeyIcon } from './Icons';
import { Modal } from './Modal';

interface TokenRevealModalProps {
  open: boolean;
  result: CreatedDeviceResponse | null;
  config: PublicConfig | null;
  mode: 'created' | 'rotated';
  onClose: () => void;
}

const DEFAULT_API_URL = 'http://127.0.0.1:8787';

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = value;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(area);
      return copied;
    } catch {
      return false;
    }
  }
}

export function TokenRevealModal(props: TokenRevealModalProps) {
  if (!props.open || !props.result) return null;
  return <TokenRevealContent {...props} result={props.result} />;
}

function TokenRevealContent({
  result,
  config,
  mode,
  onClose,
}: TokenRevealModalProps & { result: CreatedDeviceResponse }) {
  const [apiUrl, setApiUrl] = useState(config?.agent.apiBaseUrl ?? DEFAULT_API_URL);
  const [copied, setCopied] = useState<'token' | 'command' | null>(null);

  const urlCheck = checkAgentApiUrl(apiUrl);
  const safeApiUrl = apiUrl.trim().replace(/'/g, "''");
  const command = [
    `$env:PCC_API_URL = '${safeApiUrl}'`,
    `$env:PCC_AGENT_TOKEN = '${result.agentToken}'`,
    'powershell -ExecutionPolicy Bypass -File .\\pcc-agent.ps1',
  ].join('\n');

  async function handleCopy(kind: 'token' | 'command', value: string) {
    const ok = await copyText(value);
    setCopied(ok ? kind : null);
  }

  return (
    <Modal
      open
      title={mode === 'created' ? 'Cihaz kaydedildi' : 'Ajan anahtarı yenilendi'}
      onClose={onClose}
      closeOnBackdrop={false}
      size="lg"
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          <CheckIcon size={15} />
          Anahtarı kaydettim, kapat
        </button>
      }
    >
      <div className="callout callout-warn">
        <strong>Bu token yalnızca bir kez gösterilir.</strong>
        <span>
          Şimdi kopyalayın. Modal kapandıktan sonra token tekrar görüntülenemez; kaybolursa
          “Ajan anahtarını yenile” ile eski anahtarı iptal edip yenisini üretebilirsiniz.
        </span>
      </div>

      <div className="reveal-block">
        <div className="reveal-head">
          <span>
            <KeyIcon size={15} /> {result.device.name} · ajan token’ı
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => handleCopy('token', result.agentToken)}
          >
            {copied === 'token' ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
            {copied === 'token' ? 'Kopyalandı' : 'Token’ı kopyala'}
          </button>
        </div>
        <code className="token-value">{result.agentToken}</code>
      </div>

      <div className="reveal-block">
        <div className="reveal-head">
          <span>Windows ajanı kurulum komutu</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => handleCopy('command', command)}
            disabled={!urlCheck.valid}
            title={urlCheck.valid ? undefined : urlCheck.message}
          >
            {copied === 'command' ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
            {copied === 'command' ? 'Kopyalandı' : 'Komutu kopyala'}
          </button>
        </div>

        <div className="field compact-field">
          <label htmlFor="agent-api-url">Ajan API adresi</label>
          <input
            id="agent-api-url"
            value={apiUrl}
            onChange={(event) => setApiUrl(event.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
          <p className="field-hint">
            Hedef PC’den erişilebilen yönetim PC adresini girin. Sunucuda{' '}
            <span className="mono">PCC_PUBLIC_API_URL</span> tanımlıysa bu alan onunla dolar.
          </p>
        </div>

        {urlCheck.level === 'loopback-http' ? (
          <div className="callout callout-warn compact-callout">
            <strong>Loopback HTTP yalnızca geliştirme içindir.</strong>
            <span>
              {urlCheck.message} Ajanı başka bir PC’de çalıştıracaksanız yönetim PC’sinin HTTPS
              adresini yazın.
            </span>
          </div>
        ) : null}

        {urlCheck.level === 'error' ? (
          <div className="callout callout-warn compact-callout" role="alert">
            <strong>Komut kopyalanamıyor.</strong>
            <span>{urlCheck.message}</span>
          </div>
        ) : null}

        <pre className="code-block">
          <code>{command}</code>
        </pre>
      </div>

      <ol className="setup-steps">
        <li>
          <span className="mono">agent/pcc-agent.ps1</span> dosyasını hedef Windows PC’ye kopyalayın.
        </li>
        <li>PowerShell’i açın ve yukarıdaki komutu çalıştırın. Token yalnızca o oturumun ortamında tutulur.</li>
        <li>
          İlk heartbeat “Ekranlar” sayfasında görünene kadar bekleyin. Ajan yalnızca okuma yapar;
          ekran/klavye/fare/oyun kontrolü ve komut alma yoktur.
        </li>
      </ol>

      <p className="modal-note">
        Token’ı sohbet, e-posta veya ekran görüntüsüyle paylaşmayın. Anahtar yenilenirse eski token
        anında geçersiz olur ve çalışan ajan heartbeat gönderemez.
      </p>
    </Modal>
  );
}
