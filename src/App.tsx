import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, getAdminToken, setAdminToken } from './api';
import { AuthDialog } from './components/AuthDialog';
import { DeviceFormModal } from './components/DeviceFormModal';
import { ErrorBanner } from './components/ErrorBanner';
import { HelpWidget } from './components/HelpWidget';
import { Layout } from './components/Layout';
import { RotateTokenModal } from './components/RotateTokenModal';
import { ToastStack, type ToastItem, type ToastTone } from './components/ToastStack';
import { TokenRevealModal } from './components/TokenRevealModal';
import { useHashRoute } from './hooks/useHashRoute';
import type { CreatedDeviceResponse, Device, Health, PublicConfig, Route } from './types';
import { DownloadsView } from './views/DownloadsView';
import { ScreensView } from './views/ScreensView';
import { SettingsView } from './views/SettingsView';
import { UpdatesView } from './views/UpdatesView';

const TITLES: Record<Route, string> = {
  ekranlar: 'Ekranlar',
  guncellemeler: 'Güncellemeler',
  indirmeler: 'İndirmeler',
  ayarlar: 'Ayarlar',
};

interface RevealState {
  result: CreatedDeviceResponse;
  mode: 'created' | 'rotated';
}

export default function App() {
  const { route, navigate } = useHashRoute();

  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configLoading, setConfigLoading] = useState(true);

  const [health, setHealth] = useState<Health | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);

  const [devices, setDevices] = useState<Device[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(true);
  const [devicesError, setDevicesError] = useState<string | null>(null);
  const [lastLoadedAt, setLastLoadedAt] = useState<Date | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [wakingId, setWakingId] = useState<number | null>(null);

  const [adminToken, setAdminTokenState] = useState(getAdminToken);
  const [authOpen, setAuthOpen] = useState(false);
  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [rotateTarget, setRotateTarget] = useState<Device | null>(null);
  const [reveal, setReveal] = useState<RevealState | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimers = useRef<number[]>([]);

  const pushToast = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current, { id, message, tone }]);
    const timer = window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 5000);
    toastTimers.current.push(timer);
  }, []);

  useEffect(
    () => () => {
      toastTimers.current.forEach((timer) => window.clearTimeout(timer));
    },
    [],
  );

  const loadConfig = useCallback(async () => {
    try {
      const next = await api.getConfig();
      setConfig(next);
      setConfigError(null);
      if (next.adminAuthRequired && !getAdminToken()) {
        setAuthOpen(true);
      }
    } catch (error) {
      setConfigError(error instanceof Error ? error.message : 'Yapılandırma alınamadı.');
    } finally {
      setConfigLoading(false);
    }
  }, []);

  const reloadConfig = useCallback(async () => {
    setConfigLoading(true);
    setConfigError(null);
    await loadConfig();
  }, [loadConfig]);

  const loadHealth = useCallback(async () => {
    try {
      setHealth(await api.getHealth());
    } catch {
      setHealth(null);
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    // Bu efekt yalnızca yerel API'den veri çeker; ilk yükleme durumu başlangıçta true'dur.
    // oxlint-disable-next-line react/set-state-in-effect
    void loadConfig();
    void loadHealth();
  }, [loadConfig, loadHealth]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadHealth();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [loadHealth]);

  const loadDevices = useCallback(
    async (options: { silent?: boolean } = {}) => {
      if (!config) return;
      if (config.adminAuthRequired && !getAdminToken()) {
        return;
      }
      try {
        const data = await api.listDevices();
        setDevices(data.devices);
        setDevicesError(null);
        setLastLoadedAt(new Date());
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          setDevices([]);
          setDevicesError(null);
          setAdminToken('');
          setAdminTokenState('');
          setAuthOpen(true);
        } else {
          setDevicesError(error instanceof Error ? error.message : 'Cihaz listesi alınamadı.');
        }
      } finally {
        if (!options.silent) setDevicesLoading(false);
      }
    },
    [config],
  );

  const reloadDevices = useCallback(async () => {
    setDevicesLoading(true);
    await loadDevices();
  }, [loadDevices]);

  useEffect(() => {
    if (!config) return;
    if (config.adminAuthRequired && !adminToken) return;
    // oxlint-disable-next-line react/set-state-in-effect
    void loadDevices();
  }, [config, adminToken, loadDevices]);

  useEffect(() => {
    if (!config) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadDevices({ silent: true });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [config, loadDevices]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    document.title = `${TITLES[route]} · PC Kontrol Merkezi`;
  }, [route]);

  const needsAuth = Boolean(config?.adminAuthRequired && !adminToken);

  async function handleAuthSubmit(token: string): Promise<void> {
    setAdminToken(token);
    try {
      const data = await api.listDevices();
      setAdminTokenState(token);
      setDevices(data.devices);
      setDevicesError(null);
      setLastLoadedAt(new Date());
      setDevicesLoading(false);
      setAuthOpen(false);
      pushToast('Yönetim anahtarı doğrulandı.', 'success');
    } catch (error) {
      setAdminToken('');
      setAdminTokenState('');
      throw error;
    }
  }

  function handleClearAuth() {
    setAdminToken('');
    setAdminTokenState('');
    setDevices([]);
    setDevicesError(null);
    setDevicesLoading(false);
    pushToast('Oturum anahtarı temizlendi.', 'info');
    if (config?.adminAuthRequired) {
      setAuthOpen(true);
    } else {
      void loadDevices();
    }
  }

  function handleOpenAdd() {
    if (needsAuth) {
      setAuthOpen(true);
      return;
    }
    setDeviceModalOpen(true);
  }

  function handleOpenRotate(device: Device) {
    if (needsAuth) {
      setAuthOpen(true);
      return;
    }
    setRotateTarget(device);
  }

  async function handleWake(device: Device) {
    setWakingId(device.id);
    try {
      const response = await api.wakeDevice(device.id);
      pushToast(response.note, 'success');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setAdminToken('');
        setAdminTokenState('');
        setAuthOpen(true);
      }
      pushToast(error instanceof Error ? error.message : 'Sihirli paket gönderilemedi.', 'error');
    } finally {
      setWakingId(null);
    }
  }

  function handleCreated(result: CreatedDeviceResponse) {
    setDeviceModalOpen(false);
    setSelectedId(result.device.id);
    setReveal({ result, mode: 'created' });
    pushToast('Cihaz kaydedildi. Ajan token’ını şimdi kopyalayın.', 'success');
    void loadDevices({ silent: true });
  }

  function handleRotated(result: CreatedDeviceResponse) {
    setRotateTarget(null);
    setReveal({ result, mode: 'rotated' });
    pushToast('Ajan anahtarı yenilendi. Eski token geçersiz.', 'success');
    void loadDevices({ silent: true });
  }

  const visibleDevices = needsAuth ? [] : devices;
  const deviceCount = visibleDevices.length;

  const content = (() => {
    if (configError) {
      return (
        <>
          <section className="page-head">
            <div>
              <p className="eyebrow">Bağlantı</p>
              <h1>API’ye ulaşılamıyor</h1>
              <p className="lede">
                Arayüz açıldı ancak yerel API yapılandırması alınamadı. Boş veri gösterilmedi.
              </p>
            </div>
          </section>
          <ErrorBanner
            title="Yerel API yanıt vermiyor"
            message={`${configError} İki terminalde pnpm api ve pnpm dev komutlarını veya pnpm dev:all komutunu çalıştırın.`}
            onRetry={() => void reloadConfig()}
          />
        </>
      );
    }

    if (configLoading || !config) {
      return (
        <div className="page-loading" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>Yapılandırma yükleniyor…</span>
        </div>
      );
    }

    if (route === 'ekranlar') {
      return (
        <ScreensView
          config={config}
          devices={visibleDevices}
          loading={devicesLoading}
          error={devicesError}
          needsAuth={needsAuth}
          selectedId={selectedId}
          lastLoadedAt={lastLoadedAt}
          wakingId={wakingId}
          onSelect={setSelectedId}
          onRefresh={() => void reloadDevices()}
          onAdd={handleOpenAdd}
          onRotate={handleOpenRotate}
          onWake={(device) => void handleWake(device)}
          onOpenAuth={() => setAuthOpen(true)}
        />
      );
    }

    if (route === 'guncellemeler') {
      return <UpdatesView />;
    }

    if (route === 'indirmeler') {
      return (
        <DownloadsView
          config={config}
          onAuthRequired={() => setAuthOpen(true)}
          onNavigate={navigate}
        />
      );
    }

    return (
      <SettingsView
        config={config}
        devicesCount={deviceCount}
        adminToken={adminToken}
        onOpenAuth={() => setAuthOpen(true)}
        onClearAuth={handleClearAuth}
        onNavigate={navigate}
      />
    );
  })();

  return (
    <>
      <Layout
        route={route}
        onNavigate={navigate}
        config={config}
        health={health}
        healthLoading={healthLoading}
        adminAuthRequired={Boolean(config?.adminAuthRequired)}
        hasAdminToken={Boolean(adminToken)}
        onOpenAuth={() => setAuthOpen(true)}
      >
        {content}
      </Layout>

      <HelpWidget />

      {config ? (
        <>
          <AuthDialog
            open={authOpen}
            onClose={() => setAuthOpen(false)}
            onSubmit={handleAuthSubmit}
            onClear={handleClearAuth}
            hasToken={Boolean(adminToken)}
          />
          <DeviceFormModal
            open={deviceModalOpen}
            onClose={() => setDeviceModalOpen(false)}
            onCreated={handleCreated}
            currentCount={deviceCount}
            maxDevices={config.maxDevices}
            onAuthRequired={() => setAuthOpen(true)}
          />
          <RotateTokenModal
            open={Boolean(rotateTarget)}
            device={rotateTarget}
            onClose={() => setRotateTarget(null)}
            onRotated={handleRotated}
            onAuthRequired={() => setAuthOpen(true)}
          />
          <TokenRevealModal
            open={Boolean(reveal)}
            result={reveal?.result ?? null}
            config={config}
            mode={reveal?.mode ?? 'created'}
            onClose={() => setReveal(null)}
          />
        </>
      ) : null}

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((current) => current.filter((toast) => toast.id !== id))}
      />
    </>
  );
}
