import type { ReactNode } from 'react';
import type { PublicConfig, Route } from '../types';
import {
  ActivityIcon,
  DownloadIcon,
  ExternalLinkIcon,
  HardDriveIcon,
  InfoIcon,
  KeyIcon,
  MonitorIcon,
  PowerIcon,
  ServerIcon,
  ShieldIcon,
  WifiIcon,
} from '../components/Icons';

interface SettingsViewProps {
  config: PublicConfig;
  devicesCount: number;
  adminToken: string;
  onOpenAuth: () => void;
  onClearAuth: () => void;
  onNavigate: (route: Route) => void;
}

function SettingsSection({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="settings-panel">
      <h2>
        {icon}
        {title}
      </h2>
      <div className="settings-body">{children}</div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="settings-row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function SettingsView({
  config,
  devicesCount,
  adminToken,
  onOpenAuth,
  onClearAuth,
  onNavigate,
}: SettingsViewProps) {
  return (
    <>
      <section className="page-head">
        <div>
          <p className="eyebrow">Kurulum</p>
          <h1>Ayarlar</h1>
          <p className="lede">
            Pilot sınırları, güvenlik durumu ve bağlı olmayan entegrasyonlar. Bu sayfa ortam
            değişkenlerini tarayıcıdan değiştirmez.
          </p>
        </div>
        <span className="page-status is-pilot">Tek PC pilotu</span>
      </section>

      <div className="settings-grid">
        <SettingsSection icon={<MonitorIcon size={16} />} title="Pilot kapsamı">
          <dl className="settings-list">
            <Row label="Cihaz kaydı" value={`${devicesCount} / ${config.maxDevices}`} />
            <Row label="Saat dilimi" value={config.timezone} />
            <Row label="Çevrimdışı eşiği" value={`${config.offlineAfterSeconds} saniye`} />
            <Row label="Sürüm" value={<span className="mono">{config.version}</span>} />
          </dl>
          <p className="settings-note">
            Bu kurulum yerel çalıştırılabilir bir pilot iskeletidir. Fiziksel Windows kurulumu, kafe
            LAN’ı ve donanım testi bu makinede yapılmadı. Sentetik cihaz veya telemetri üretilmez;
            cihazlar ağda keşfedilmez, elle kaydedilir.
          </p>
        </SettingsSection>

        <SettingsSection icon={<KeyIcon size={16} />} title="Yönetim erişimi">
          <dl className="settings-list">
            <Row
              label="Yönetim anahtarı"
              value={
                config.adminAuthRequired ? (
                  <span className="status-pill is-offline">
                    <span className="status-dot" aria-hidden="true" />
                    Gerekli
                  </span>
                ) : (
                  <span className="status-pill is-never">
                    <span className="status-dot" aria-hidden="true" />
                    Loopback modu
                  </span>
                )
              }
            />
            <Row
              label="Oturum anahtarı"
              value={adminToken ? 'Bu tarayıcı oturumunda tanımlı' : 'Tanımlı değil'}
            />
            <Row label="Varsayılan host" value={<span className="mono">127.0.0.1</span>} />
          </dl>
          <p className="settings-note">
            Anahtar yalnızca <span className="mono">sessionStorage</span> içinde tutulur ve her
            yönetim isteğinde bearer başlığıyla gönderilir. Loopback dışına açılırken{' '}
            <span className="mono">PCC_ADMIN_TOKEN</span> zorunludur.
          </p>
          <div className="settings-actions">
            <button type="button" className="btn btn-sm" onClick={onOpenAuth}>
              <KeyIcon size={14} />
              {adminToken ? 'Anahtarı değiştir' : 'Anahtarı gir'}
            </button>
            {adminToken ? (
              <button type="button" className="btn btn-sm btn-quiet" onClick={onClearAuth}>
                Oturum anahtarını temizle
              </button>
            ) : null}
          </div>
        </SettingsSection>

        <SettingsSection icon={<WifiIcon size={16} />} title="Ajan bağlantısı">
          <dl className="settings-list">
            <Row
              label="Heartbeat yolu"
              value={<span className="mono">{config.agent.heartbeatPath}</span>}
            />
            <Row
              label="Ajan API adresi"
              value={
                config.agent.apiBaseUrl ? (
                  <span className="mono">{config.agent.apiBaseUrl}</span>
                ) : (
                  'PCC_PUBLIC_API_URL tanımlı değil'
                )
              }
            />
            <Row label="Önerilen aralık" value={`${config.agent.intervalSecondsHint} saniye`} />
            <Row label="Token gösterimi" value="Yalnızca oluşturma/yenileme anında" />
          </dl>
          <p className="settings-note">
            Ajan yalnızca aktif fiziksel adaptörlerin <span className="mono">ReceivedBytes</span>{' '}
            sayaçlarını okur; gönderilen byte, ekran, klavye, fare, oyun kontrolü veya komut alma
            yeteneği yoktur. Token veritabanında yalnızca SHA-256 özetiyle saklanır.
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate('ekranlar')}
            >
              <MonitorIcon size={14} />
              Cihaz kaydına git
            </button>
          </div>
        </SettingsSection>

        <SettingsSection icon={<PowerIcon size={16} />} title="Wake-on-LAN">
          <dl className="settings-list">
            <Row
              label="Durum"
              value={
                config.wol.enabled ? (
                  <span className="status-pill is-online">
                    <span className="status-dot" aria-hidden="true" />
                    Açık
                  </span>
                ) : (
                  <span className="status-pill is-never">
                    <span className="status-dot" aria-hidden="true" />
                    Kapalı
                  </span>
                )
              }
            />
            <Row label="Yayın adresi" value={<span className="mono">{config.wol.broadcast ?? '—'}</span>} />
            <Row
              label="Alt ağ (CIDR)"
              value={<span className="mono">{config.wol.subnetCidr ?? 'Sınırlı broadcast'}</span>}
            />
            <Row label="UDP port" value={<span className="mono">{config.wol.port ?? '—'}</span>} />
            <Row label="Kapatma" value="Yok" />
          </dl>
          <p className="settings-note">
            Yalnızca <span className="mono">PCC_ENABLE_WOL=true</span> iken ve cihaz için operatör
            saha kontrolü, eşleşen heartbeat ve çevrimdışı durum birlikte sağlanırsa sihirli paket
            gönderilir. Directed broadcast için <span className="mono">PCC_WOL_SUBNET_CIDR</span>{' '}
            zorunludur ve hedef tam olarak o alt ağın broadcast adresi olmalıdır. API yalnızca
            paketin gönderildiğini söyler; cihazın açıldığını iddia etmez.
          </p>
        </SettingsSection>

        <SettingsSection icon={<ServerIcon size={16} />} title="MeshCentral">
          <dl className="settings-list">
            <Row
              label="Durum"
              value={
                config.meshcentral.configured ? (
                  <span className="status-pill is-never">
                    <span className="status-dot" aria-hidden="true" />
                    URL tanımlı (genel)
                  </span>
                ) : (
                  <span className="status-pill is-never">
                    <span className="status-dot" aria-hidden="true" />
                    Bağlı değil
                  </span>
                )
              }
            />
            <Row
              label="URL"
              value={
                config.meshcentral.url ? (
                  <span className="mono">{config.meshcentral.url}</span>
                ) : (
                  'PCC_MESHCENTRAL_URL tanımlı değil'
                )
              }
            />
            <Row label="Gömülü ekran" value="Yok" />
            <Row label="Ekran kaydı" value="Yok" />
          </dl>
          <p className="settings-note">
            Bu URL geneldir ve seçili cihaza özel değildir. Hedef cihazın MeshCentral’da kayıtlı
            veya bağlı olduğu doğrulanmadı; bu nedenle yeşil çevrimiçi/doğrulanmış durum
            gösterilmez. Uygulama içine canlı görüntü veya kontrol gömülmez.
          </p>
          {config.meshcentral.url ? (
            <div className="settings-actions">
              <a
                className="btn btn-sm"
                href={config.meshcentral.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLinkIcon size={14} />
                Genel portalı dış sekmede aç
              </a>
            </div>
          ) : null}
        </SettingsSection>

        <SettingsSection icon={<ActivityIcon size={16} />} title="Güncellemeler">
          <dl className="settings-list">
            <Row label="Steam uzaktan yama" value="Bağlı değil" />
            <Row label="Riot uzaktan yama" value="Bağlı değil" />
            <Row label="Aksiyon düğmesi" value="Yok" />
          </dl>
          <p className="settings-note">
            Steam’in belgelenen DLC ilerleme yöntemi genel yama boyutu vermez; Riot’un kamu
            API’sinde istemci yaması/uzaktan başlatma endpoint’i belgelenmiyor. Tersine mühendislik
            ve otomatik istemci açma kapsam dışıdır.
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate('guncellemeler')}
            >
              <ActivityIcon size={14} />
              Sınırları gör
            </button>
          </div>
        </SettingsSection>

        <SettingsSection icon={<DownloadIcon size={16} />} title="Raporlama">
          <dl className="settings-list">
            <Row label="Kaynak" value="Gözlenen fiziksel adaptör sayaç farkları" />
            <Row label="Granülerlik" value="Cihaz + gün + toplam alınan" />
            <Row label="Birim" value="Bayt / ondalık GB" />
            <Row label="Ölçüm" value="Sürekli kısmi / gözlenen aralık" />
            <Row label="Gönderilen byte" value="Raporlanmaz" />
            <Row label="Oyun/profil atfı" value="Yok" />
          </dl>
          <p className="settings-note">
            Her günün ilk sample’ı baz çizgisidir; aynı gün içindeki adaptör farkları toplanır.
            İlk görülen adaptör, gün değişimi, adaptör seti değişimi, adaptörün kaybolup geri
            gelmesi veya sayaç düşüşü günü <strong>Kısmi ölçüm</strong> yapar. Gece yarısı arası fark
            tek güne yazılmaz; ham heartbeat geçmişi tutulmaz.
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate('indirmeler')}
            >
              <DownloadIcon size={14} />
              Raporlara git
            </button>
          </div>
        </SettingsSection>

        <SettingsSection icon={<ShieldIcon size={16} />} title="Saha testi durumu">
          <ul className="check-list">
            <li>
              <span className="check-mark is-off" aria-hidden="true" />
              Windows ajanı gerçek PC’de çalıştırılmadı
            </li>
            <li>
              <span className="check-mark is-off" aria-hidden="true" />
              Wake-on-LAN donanımda denenmedi
            </li>
            <li>
              <span className="check-mark is-off" aria-hidden="true" />
              MeshCentral bağlantısı doğrulanmadı
            </li>
            <li>
              <span className="check-mark is-off" aria-hidden="true" />
              Router sayaç karşılaştırması yapılmadı
            </li>
            <li>
              <span className="check-mark is-off" aria-hidden="true" />
              HTTPS/ters proxy bu projede yapılandırılmadı
            </li>
          </ul>
          <p className="settings-note">
            Bu maddeler tamamlanmadan üretim kullanımına geçilmemeli. Proje yalnızca yerel pilot
            yazılımını ve otomatik testleri sağlar.
          </p>
        </SettingsSection>

        <SettingsSection icon={<HardDriveIcon size={16} />} title="Veri ve gizlilik">
          <ul className="check-list">
            <li>
              <span className="check-mark is-on" aria-hidden="true" />
              Ekran görüntüsü/kaydı yok
            </li>
            <li>
              <span className="check-mark is-on" aria-hidden="true" />
              Klavye/fare/oyun kontrolü yok
            </li>
            <li>
              <span className="check-mark is-on" aria-hidden="true" />
              Oturum süresi/masa-koltuk takibi yok
            </li>
            <li>
              <span className="check-mark is-on" aria-hidden="true" />
              PC kapatma işlevi yok
            </li>
            <li>
              <span className="check-mark is-on" aria-hidden="true" />
              CafePlus bağlantısı yok
            </li>
            <li>
              <span className="check-mark is-on" aria-hidden="true" />
              Ham heartbeat geçmişi / gönderilen byte yok
            </li>
            <li>
              <span className="check-mark is-on" aria-hidden="true" />
              Günlük başlangıç/bitiş saati raporlanmaz
            </li>
          </ul>
          <p className="settings-note">
            Veritabanı <span className="mono">data/pcc.sqlite</span> dosyasındadır. POSIX’te yeni
            veri dizini 0700, DB dosyası 0600 olur; mevcut dizin group/other erişimine açıksa
            uygulama başlamaz. Windows’ta NTFS ACL’leri ayrıca yapılandırılmalıdır.
          </p>
        </SettingsSection>
      </div>

      <div className="callout callout-warn page-callout">
        <strong>
          <InfoIcon size={15} /> Kayıt kaynağı
        </strong>
        <span>
          Başlangıçta veritabanı boştur. Arayüzde gösterilen her cihaz, heartbeat, byte toplamı ve
          tarih elle eklenen kayıtlardan ve gelen heartbeat’lerden gelir; uygulama cihaz keşfetmez.
          Testler geçici veritabanı kullanır; bu veriler uygulamaya yüklenmez.
        </span>
      </div>
    </>
  );
}
