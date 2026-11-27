import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError, api } from '../api';
import type { DailyReport, PublicConfig, Route } from '../types';
import { formatDay, formatExactBytes, formatGb } from '../format';
import { EmptyState } from '../components/EmptyState';
import { ErrorBanner } from '../components/ErrorBanner';
import { DownloadIcon, FileDownIcon, InfoIcon, MonitorIcon, RefreshIcon } from '../components/Icons';
import { StatStrip } from '../components/StatStrip';

interface DownloadsViewProps {
  config: PublicConfig;
  onAuthRequired: () => void;
  onNavigate: (route: Route) => void;
}

const RANGE_OPTIONS = [7, 14, 30];

export function DownloadsView({ config, onAuthRequired, onNavigate }: DownloadsViewProps) {
  const [days, setDays] = useState(14);
  const [report, setReport] = useState<DailyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [csvLoading, setCsvLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.getDailyReport(days);
      setReport(data);
      setError(null);
    } catch (loadError) {
      if (loadError instanceof ApiError && loadError.status === 401) {
        onAuthRequired();
        setError('Yönetim anahtarı gerekli.');
      } else {
        setError(loadError instanceof Error ? loadError.message : 'Rapor alınamadı.');
      }
    } finally {
      setLoading(false);
    }
  }, [days, onAuthRequired]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    await load();
  }, [load]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, [load]);

  const maxDayBytes = useMemo(
    () => Math.max(0, ...(report?.days.map((day) => day.receivedBytes) ?? [])),
    [report],
  );

  async function handleCsv() {
    setCsvLoading(true);
    setError(null);
    try {
      const { blob, filename } = await api.downloadCsv(days);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (csvError) {
      if (csvError instanceof ApiError && csvError.status === 401) {
        onAuthRequired();
      }
      setError(csvError instanceof Error ? csvError.message : 'CSV indirilemedi.');
    } finally {
      setCsvLoading(false);
    }
  }

  const hasRows = Boolean(report && report.rows.length > 0);

  return (
    <>
      <section className="page-head">
        <div>
          <p className="eyebrow">Ağ kartı raporu</p>
          <h1>İndirmeler</h1>
          <p className="lede">
            Gözlenen fiziksel adaptör sayaç farklarından türeyen cihaz + gün toplam alınan veri.
            Gönderilen byte, heartbeat sayısı veya gün içi saatler raporlanmaz.
          </p>
        </div>
        <div className="page-actions">
          <div className="select-field inline-select">
            <label htmlFor="report-range">Aralık</label>
            <select
              id="report-range"
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
            >
              {RANGE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  Son {option} gün
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn" onClick={() => void reload()} disabled={loading}>
            <RefreshIcon size={15} />
            Yenile
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleCsv()}
            disabled={!hasRows || csvLoading}
          >
            <FileDownIcon size={15} />
            {csvLoading ? 'Hazırlanıyor…' : 'CSV indir'}
          </button>
        </div>
      </section>

      <StatStrip
        label="Rapor özeti"
        items={[
          {
            label: 'Toplam alınan',
            value: hasRows ? formatGb(report!.totals.receivedBytes) : '—',
            hint: hasRows ? formatExactBytes(report!.totals.receivedBytes) : 'Henüz veri yok',
          },
          {
            label: 'Kısmi cihaz-gün',
            value: hasRows ? String(report!.totals.partialDays) : '—',
            hint: hasRows ? 'Gözlenen aralık' : 'Henüz veri yok',
          },
          {
            label: 'Cihaz-gün',
            value: hasRows ? String(report!.totals.deviceDays) : '—',
            hint: hasRows ? `${report!.totals.deviceCount} cihaz` : 'Heartbeat bekleniyor',
          },
          {
            label: 'Tarih aralığı',
            value: report ? `${formatDay(report.from)} – ${formatDay(report.to)}` : '—',
            hint: config.timezone,
          },
        ]}
      />

      {error ? (
        <ErrorBanner
          title="Rapor alınamadı"
          message={error}
          onRetry={() => void reload()}
        />
      ) : null}

      {loading && !report ? (
        <section className="ledger-panel">
          <div className="skeleton-list" aria-label="Rapor yükleniyor">
            {[0, 1, 2, 3].map((row) => (
              <div className="skeleton-row" key={row}>
                <span />
                <span />
                <span />
              </div>
            ))}
          </div>
        </section>
      ) : !hasRows ? (
        <section className="ledger-panel">
          <EmptyState
            icon={DownloadIcon}
            title="Henüz günlük veri yok"
            action={
              <button type="button" className="btn btn-primary" onClick={() => onNavigate('ekranlar')}>
                <MonitorIcon size={15} />
                Ekranlar’a git
              </button>
            }
          >
            Rapor, cihaz eklendikten ve ajan heartbeat gönderdikten sonra oluşur. Boş tablo sentetik
            satırlarla doldurulmaz.
          </EmptyState>
        </section>
      ) : (
        <>
          <section className="chart-panel" aria-label="Günlük alınan veri grafiği">
            <div className="panel-head">
              <h2>Günlük alınan</h2>
              <span className="count-chip">Ondalık GB · kısmi ölçüm</span>
            </div>
            <div className="daily-bars">
              {report!.days.map((day) => (
                <div className="bar-row" key={day.day}>
                  <span className="bar-day">{formatDay(day.day)}</span>
                  <span className="bar-track">
                    <span
                      className="bar-fill"
                      style={{
                        width: `${maxDayBytes > 0 ? Math.max(1, (day.receivedBytes / maxDayBytes) * 100) : 0}%`,
                      }}
                    />
                  </span>
                  <span className="bar-value mono">{formatGb(day.receivedBytes)}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="ledger-panel">
            <div className="panel-head">
              <h2>Günlük cihaz toplamları</h2>
              <span className="count-chip">{report!.rows.length} satır</span>
            </div>
            <div className="table-wrap">
              <table className="ledger-table report-table">
                <thead>
                  <tr>
                    <th scope="col">Gün</th>
                    <th scope="col">Cihaz</th>
                    <th scope="col">Alınan</th>
                    <th scope="col">Ölçüm</th>
                  </tr>
                </thead>
                <tbody>
                  {report!.rows.map((row) => (
                    <tr key={`${row.deviceId}-${row.day}`}>
                      <td className="mono">{formatDay(row.day)}</td>
                      <td>
                        <strong>{row.deviceName}</strong>
                      </td>
                      <td className="mono" title={formatExactBytes(row.receivedBytes)}>
                        {formatGb(row.receivedBytes)}
                      </td>
                      <td>
                        {row.partial ? (
                          <span className="reset-flag">Kısmi ölçüm</span>
                        ) : (
                          'Tam ölçüm'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <div className="callout callout-info page-callout">
        <strong>
          <InfoIcon size={15} /> Gün ve sayaç yöntemi
        </strong>
        <span>
          Gün sınırı {config.timezone} saat dilimine göre belirlenir. Her günün ilk sample’ı baz
          çizgisidir; aynı gün içinde adaptör başına alınan byte farkları toplanır. İlk görülen
          adaptör, gün değişimi, adaptör seti değişimi, adaptörün kaybolup geri gelmesi veya sayaç
          düşüşünde gün kaydı <strong>Kısmi ölçüm</strong> olarak işaretlenir. Gece yarısı arası fark
          tek güne yazılmaz. 1 GB = 1.000.000.000 bayt; ham heartbeat geçmişi tutulmaz.
        </span>
      </div>
    </>
  );
}
