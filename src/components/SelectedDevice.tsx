import type { Device, PublicConfig } from '../types';
import {
  formatBytes,
  formatDateTime,
  formatExactBytes,
  formatGb,
  formatRelative,
} from '../format';
import {
  ActivityIcon,
  ClockIcon,
  ExternalLinkIcon,
  KeyIcon,
  PowerIcon,
  ShieldIcon,
  WifiIcon,
} from './Icons';
import { StatusBadge } from './StatusBadge';

interface SelectedDeviceProps {
  device: Device;
  config: PublicConfig;
  waking: boolean;
  onWake: (device: Device) => void;
  onRotate: (device: Device) => void;
}

export function SelectedDevice({ device, config, waking, onWake, onRotate }: SelectedDeviceProps) {
  const meshUrl = config.meshcentral.configured ? config.meshcentral.url : null;

  return (
    <aside className="rail" aria-label={`Seçili cihaz: ${device.name}`}>
      <div className="rail-head">
        <div>
          <p className="rail-eyebrow">Seçili cihaz</p>
          <h2>{device.name}</h2>
          <p className="rail-sub mono">{device.hostname}</p>
        </div>
        <StatusBadge status={device.status} />
      </div>

      <section className="rail-section">
        <h3>Kimlik</h3>
        <dl className="kv">
          <dt>Hostname</dt>
          <dd className="mono">{device.hostname}</dd>
          <dt>MAC</dt>
          <dd className="mono">{device.mac}</dd>
          <dt>Kayıt</dt>
          <dd>{formatDateTime(device.createdAt, config.timezone)}</dd>
          <dt>Operatör saha kontrolü</dt>
          <dd>
            {device.identityVerifiedAt
              ? formatDateTime(device.identityVerifiedAt, config.timezone)
              : 'İşaretlenmemiş'}
          </dd>
          <dt>Token yenilendi</dt>
          <dd>{formatDateTime(device.tokenRotatedAt, config.timezone)}</dd>
        </dl>
        <p className="rail-meta">
          Hostname ve MAC elle girildi. “Operatör saha kontrolü” yalnızca kayıt sırasında işaretlenen
          onaydır; uygulama tarafından bağımsız doğrulama değildir.
        </p>
        {device.hostnameMismatch ? (
          <div className="callout callout-warn compact-callout">
            <strong>Hostname uyuşmazlığı</strong>
            <span>
              Kayıtlı hostname ile ajan bildirimi eşleşmiyor. Son bildirilen:{' '}
              <span className="mono">{device.lastHostname ?? '—'}</span>. Kayıt otomatik
              değiştirilmedi; cihazı yerinde doğrulayın.
            </span>
          </div>
        ) : null}
      </section>

      <section className="rail-section">
        <h3>
          <ClockIcon size={14} /> Son heartbeat
        </h3>
        {device.lastHeartbeatAt ? (
          <>
            <p className="rail-strong">
              {formatDateTime(device.lastHeartbeatAt, config.timezone)}
              <span className="rail-relative"> · {formatRelative(device.lastHeartbeatAt)}</span>
            </p>
            <p className="rail-meta mono" title="Sunucunun kaydettiği UTC zamanı">
              UTC {device.lastHeartbeatAt}
            </p>
            <p className="rail-meta">
              Bildirilen hostname: <span className="mono">{device.lastHostname ?? '—'}</span>
            </p>
          </>
        ) : (
          <p className="rail-meta">
            Bu cihazdan henüz heartbeat alınmadı. Ajan kurulumu ve token kontrolü bekleniyor.
          </p>
        )}
      </section>

      <section className="rail-section">
        <h3>
          <ActivityIcon size={14} /> Bugünkü sayaç
        </h3>
        {device.today ? (
          <>
            <dl className="kv">
              <dt>Alınan</dt>
              <dd className="mono" title={formatExactBytes(device.today.receivedBytes)}>
                {formatGb(device.today.receivedBytes)}
              </dd>
              <dt>Ölçüm</dt>
              <dd>
                {device.today.partial ? (
                  <span className="reset-flag">Kısmi ölçüm</span>
                ) : (
                  'Tam ölçüm'
                )}
              </dd>
            </dl>
            <p className="rail-meta">
              Günün ilk sample’ı baz çizgisidir; aynı gün içinde toplanan adaptör farkları rapora
              girer. Gece yarısı arası fark tek güne yazılmaz; bu nedenle kayıt sürekli kısmi
              (gözlenen aralık) niteliğindedir.
            </p>
          </>
        ) : (
          <p className="rail-meta">Bugün için heartbeat kaydı yok.</p>
        )}
      </section>

      <section className="rail-section">
        <h3>
          <WifiIcon size={14} /> Ağ bağdaştırıcıları
        </h3>
        {device.adapters.length > 0 ? (
          <ul className="adapter-list">
            {device.adapters.map((adapter, index) => (
              <li key={`${adapter.name}-${index}`}>
                <span className="adapter-name">{adapter.name}</span>
                <span className="adapter-bytes mono" title={formatExactBytes(adapter.receivedBytes)}>
                  ↓ {formatBytes(adapter.receivedBytes)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rail-meta">Son heartbeat’te adaptör listesi yok.</p>
        )}
        <p className="rail-meta">
          Toplamlar yalnızca açık fiziksel ağ kartlarının salt-okunur sayaçlarından gelir.
        </p>
      </section>

      <section className="rail-section rail-actions">
        <h3>
          <ShieldIcon size={14} /> Erişim
        </h3>

        {meshUrl ? (
          <a
            className="btn btn-block"
            href={meshUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLinkIcon size={15} />
            Genel MeshCentral portalını aç
          </a>
        ) : (
          <button type="button" className="btn btn-block" disabled>
            <ExternalLinkIcon size={15} />
            MeshCentral URL’si tanımlı değil
          </button>
        )}
        <p className="action-note">
          {meshUrl
            ? 'Bu URL geneldir ve seçili cihaza özel değildir. Hedef cihazın MeshCentral’da kayıtlı veya bağlı olduğu doğrulanmadı; yeşil çevrimiçi/doğrulanmış durum gösterilmez.'
            : 'PCC_MESHCENTRAL_URL tanımlı değil. Canlı ekran/kontrol entegrasyonu bağlı değil.'}
        </p>

        <button
          type="button"
          className="btn btn-block"
          onClick={() => onWake(device)}
          disabled={!device.wolEligible || waking}
          title={device.wolEligible ? undefined : device.wolBlockedReason ?? undefined}
        >
          <PowerIcon size={15} />
          {waking ? 'Paket gönderiliyor…' : 'Sihirli paket gönder'}
        </button>
        <p className="action-note">
          {device.wolEligible
            ? `Yalnızca ${config.wol.broadcast}:${config.wol.port} adresine UDP sihirli paket gönderilir. Cihazın açıldığı doğrulanmaz; kapatma işlevi yoktur.`
            : device.wolBlockedReason ??
              'Wake-on-LAN için operatör saha kontrolü, eşleşen heartbeat ve çevrimdışı durum gerekir.'}
        </p>

        <button type="button" className="btn btn-block" onClick={() => onRotate(device)}>
          <KeyIcon size={15} />
          Ajan anahtarını yenile
        </button>
        <p className="action-note">
          Eski token anında geçersiz olur. Yeni token yalnızca bir kez gösterilir.
        </p>
      </section>
    </aside>
  );
}
