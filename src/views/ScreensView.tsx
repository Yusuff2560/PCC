import { useEffect, useMemo, useState } from 'react';
import type { Device, DeviceStatus, PublicConfig } from '../types';
import {
  formatDateTime,
  formatExactBytes,
  formatGb,
  formatRelative,
} from '../format';
import { EmptyState } from '../components/EmptyState';
import { ErrorBanner } from '../components/ErrorBanner';
import {
  KeyIcon,
  MonitorIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  ShieldIcon,
  XIcon,
} from '../components/Icons';
import { SelectedDevice } from '../components/SelectedDevice';
import { StatStrip } from '../components/StatStrip';
import { StatusBadge } from '../components/StatusBadge';

interface ScreensViewProps {
  config: PublicConfig;
  devices: Device[];
  loading: boolean;
  error: string | null;
  needsAuth: boolean;
  selectedId: number | null;
  lastLoadedAt: Date | null;
  wakingId: number | null;
  onSelect: (id: number) => void;
  onRefresh: () => void;
  onAdd: () => void;
  onRotate: (device: Device) => void;
  onWake: (device: Device) => void;
  onOpenAuth: () => void;
}

type Filter = 'all' | DeviceStatus;

function PilotRail() {
  return (
    <aside className="rail rail-pilot" aria-label="Pilot notu">
      <div className="rail-head">
        <div>
          <p className="rail-eyebrow">Pilot notu</p>
          <h2>Tek PC ile başlayın</h2>
        </div>
        <ShieldIcon size={20} />
      </div>
      <section className="rail-section">
        <ol className="pilot-steps">
          <li>
            <strong>Kimliği elle girin.</strong>
            <span>
              Windows hostname ve fiziksel ağ kartı MAC’ini hedef PC’de yerinde kontrol edip
              kendiniz yazın; uygulama cihaz keşfetmez.
            </span>
          </li>
          <li>
            <strong>Ajanı kurun.</strong>
            <span>Token’ı hedef PC’de ortam değişkenine koyup salt-okunur ajanı çalıştırın.</span>
          </li>
          <li>
            <strong>Heartbeat’i gözleyin.</strong>
            <span>Son heartbeat ve ağ kartı sayaçları görünene kadar başka PC eklemeyin.</span>
          </li>
        </ol>
      </section>
      <section className="rail-section">
        <h3>Veri ilkesi</h3>
        <p className="rail-meta">
          Bu kurulumda sentetik cihaz, sahte IP veya sahte telemetri yok. Tüm satırlar SQLite
          veritabanındaki elle eklenen kayıtlardan gelir; uygulama ağda cihaz keşfetmez.
        </p>
      </section>
    </aside>
  );
}

export function ScreensView({
  config,
  devices,
  loading,
  error,
  needsAuth,
  selectedId,
  lastLoadedAt,
  wakingId,
  onSelect,
  onRefresh,
  onAdd,
  onRotate,
  onWake,
  onOpenAuth,
}: ScreensViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  useEffect(() => {
    if (selectedId === null && devices.length > 0) {
      onSelect(devices[0].id);
    }
  }, [devices, selectedId, onSelect]);

  const selectedDevice = devices.find((device) => device.id === selectedId) ?? null;
  const onlineCount = devices.filter((device) => device.status === 'online').length;
  const withHeartbeat = devices.filter((device) => device.lastHeartbeatAt).length;
  const todayBytes = devices.reduce((sum, device) => sum + (device.today?.receivedBytes ?? 0), 0);
  const hasToday = devices.some((device) => device.today);
  const latestHeartbeat = devices
    .map((device) => device.lastHeartbeatAt)
    .filter((value): value is string => Boolean(value))
    .toSorted()
    .at(-1);

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('tr-TR');
    return devices.filter((device) => {
      const matchesFilter = filter === 'all' || device.status === filter;
      if (!matchesFilter) return false;
      if (!query) return true;
      return [device.name, device.hostname, device.mac]
        .join(' ')
        .toLocaleLowerCase('tr-TR')
        .includes(query);
    });
  }, [devices, filter, search]);

  const limitReached = devices.length >= config.maxDevices;

  return (
    <>
      <section className="page-head">
        <div>
          <p className="eyebrow">Filo</p>
          <h1>Ekranlar</h1>
          <p className="lede">
            Elle eklenen cihaz kayıtları ve son heartbeat. Uygulama cihaz keşfetmez. Canlı ekran bu
            uygulamaya gömülü değil; MeshCentral varsa yalnızca genel portal ayrı sekmede açılır.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn" onClick={onRefresh} disabled={loading || needsAuth}>
            <RefreshIcon size={15} />
            Yenile
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onAdd}
            disabled={limitReached}
            title={limitReached ? '14 cihaz sınırı dolu' : undefined}
          >
            <PlusIcon size={15} />
            Cihaz ekle
          </button>
        </div>
      </section>

      <StatStrip
        label="Cihaz özeti"
        items={[
          {
            label: 'Cihaz kaydı',
            value: `${devices.length} / ${config.maxDevices}`,
            hint: limitReached ? 'Sınır dolu' : 'En fazla 14',
          },
          {
            label: 'Çevrimiçi',
            value: String(onlineCount),
            hint: `${withHeartbeat} cihazdan heartbeat var`,
          },
          {
            label: 'Bugün alınan',
            value: hasToday ? formatGb(todayBytes) : '—',
            hint: hasToday ? 'Gözlenen adaptör farkı' : 'Henüz günlük veri yok',
          },
          {
            label: 'Son heartbeat',
            value: latestHeartbeat ? formatRelative(latestHeartbeat) : '—',
            hint: latestHeartbeat
              ? formatDateTime(latestHeartbeat, config.timezone)
              : 'Ajan bağlantısı bekleniyor',
          },
        ]}
      />

      <div className="workbench">
        <section className="ledger-panel" aria-busy={loading}>
          <div className="panel-head">
            <h2>Cihaz kaydı</h2>
            <span className="count-chip">
              {filtered.length} / {devices.length}
            </span>
          </div>

          <div className="toolbar">
            <div className="search-field">
              <SearchIcon size={15} />
              <label className="sr-only" htmlFor="device-search">
                Cihazlarda ara
              </label>
              <input
                id="device-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Ad, hostname veya MAC ara"
              />
            </div>
            <div className="select-field">
              <label htmlFor="device-filter">Durum</label>
              <select
                id="device-filter"
                value={filter}
                onChange={(event) => setFilter(event.target.value as Filter)}
              >
                <option value="all">Tümü</option>
                <option value="online">Çevrimiçi</option>
                <option value="offline">Çevrimdışı</option>
                <option value="never">Hiç bağlanmadı</option>
              </select>
            </div>
            <span className="toolbar-meta">
              Son yenileme:{' '}
              {lastLoadedAt ? formatDateTime(lastLoadedAt.toISOString(), config.timezone) : '—'}
            </span>
          </div>

          {needsAuth ? (
            <EmptyState
              icon={KeyIcon}
              title="Yönetim anahtarı gerekli"
              action={
                <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
                  <KeyIcon size={15} />
                  Anahtarı gir
                </button>
              }
            >
              API <span className="mono">PCC_ADMIN_TOKEN</span> ile korunuyor. Cihaz kayıtlarını
              görmek için yönetim anahtarını girin.
            </EmptyState>
          ) : error ? (
            <div className="panel-pad">
              <ErrorBanner
                title="Cihaz listesi alınamadı"
                message={error}
                onRetry={onRefresh}
              />
            </div>
          ) : loading && devices.length === 0 ? (
            <div className="skeleton-list" aria-label="Cihazlar yükleniyor">
              {[0, 1, 2].map((row) => (
                <div className="skeleton-row" key={row}>
                  <span />
                  <span />
                  <span />
                </div>
              ))}
            </div>
          ) : devices.length === 0 ? (
            <EmptyState
              icon={MonitorIcon}
              title="Henüz cihaz kaydı yok"
              action={
                <button type="button" className="btn btn-primary" onClick={onAdd}>
                  <PlusIcon size={15} />
                  İlk cihazı ekle
                </button>
              }
            >
              Bu SQLite veritabanı boş. 14 PC varmış gibi davranılmıyor; ilk Windows PC’yi
              hostname ve MAC ile elle siz ekleyin.
            </EmptyState>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={SearchIcon}
              title="Filtreye uyan cihaz yok"
              action={
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setSearch('');
                    setFilter('all');
                  }}
                >
                  <XIcon size={15} />
                  Filtreleri temizle
                </button>
              }
            >
              Arama veya durum filtresini değiştirin.
            </EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th scope="col">Cihaz</th>
                    <th scope="col">MAC</th>
                    <th scope="col">Durum</th>
                    <th scope="col">Son heartbeat</th>
                    <th scope="col">Bugün alınan</th>
                    <th scope="col">Adaptör</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((device) => (
                    <tr
                      key={device.id}
                      className={device.id === selectedId ? 'is-selected' : ''}
                      onClick={() => onSelect(device.id)}
                    >
                      <td>
                        <button
                          type="button"
                          className="row-select"
                          aria-pressed={device.id === selectedId}
                          onClick={(event) => {
                            event.stopPropagation();
                            onSelect(device.id);
                          }}
                        >
                          <span className="device-name">{device.name}</span>
                          <span className="device-host mono">{device.hostname}</span>
                        </button>
                      </td>
                      <td className="mono">{device.mac}</td>
                      <td>
                        <StatusBadge status={device.status} />
                      </td>
                      <td>
                        {device.lastHeartbeatAt ? (
                          <span
                            className="cell-stack"
                            title={formatDateTime(device.lastHeartbeatAt, config.timezone)}
                          >
                            <span>{formatRelative(device.lastHeartbeatAt)}</span>
                            <small>{formatDateTime(device.lastHeartbeatAt, config.timezone)}</small>
                          </span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td
                        title={
                          device.today
                            ? formatExactBytes(device.today.receivedBytes)
                            : 'Bugün heartbeat yok'
                        }
                      >
                        {device.today ? (
                          <span className="cell-stack">
                            <span className="mono">{formatGb(device.today.receivedBytes)}</span>
                            {device.today.partial ? <small>Kısmi ölçüm</small> : null}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        {device.adapters.length > 0 ? (
                          <span className="cell-stack">
                            <span>{device.adapters.length} adaptör</span>
                            <small>{device.adapters.map((adapter) => adapter.name).join(', ')}</small>
                          </span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {selectedDevice ? (
          <SelectedDevice
            device={selectedDevice}
            config={config}
            waking={wakingId === selectedDevice.id}
            onWake={onWake}
            onRotate={onRotate}
          />
        ) : (
          <PilotRail />
        )}
      </div>
    </>
  );
}
