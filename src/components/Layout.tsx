import type { ComponentType, ReactNode } from 'react';
import type { Health, PublicConfig, Route } from '../types';
import {
  DownloadIcon,
  KeyIcon,
  MonitorIcon,
  RefreshIcon,
  SettingsIcon,
  type IconProps,
} from './Icons';

interface NavItem {
  id: Route;
  label: string;
  Icon: ComponentType<IconProps>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'ekranlar', label: 'Ekranlar', Icon: MonitorIcon },
  { id: 'guncellemeler', label: 'Güncellemeler', Icon: RefreshIcon },
  { id: 'indirmeler', label: 'İndirmeler', Icon: DownloadIcon },
  { id: 'ayarlar', label: 'Ayarlar', Icon: SettingsIcon },
];

interface LayoutProps {
  route: Route;
  onNavigate: (route: Route) => void;
  config: PublicConfig | null;
  health: Health | null;
  healthLoading: boolean;
  adminAuthRequired: boolean;
  hasAdminToken: boolean;
  onOpenAuth: () => void;
  children: ReactNode;
}

export function Layout({
  route,
  onNavigate,
  config,
  health,
  healthLoading,
  adminAuthRequired,
  hasAdminToken,
  onOpenAuth,
  children,
}: LayoutProps) {
  const apiState = healthLoading
    ? { className: 'is-pending', label: 'API kontrol ediliyor' }
    : health?.status === 'ok'
      ? { className: 'is-ok', label: 'API çevrimiçi' }
      : { className: 'is-error', label: 'API erişilemiyor' };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        İçeriğe geç
      </a>

      <header className="masthead">
        <a
          className="brand"
          href="#/ekranlar"
          onClick={() => onNavigate('ekranlar')}
          aria-label="PC Kontrol Merkezi ana sayfa"
        >
          <span className="brand-mark" aria-hidden="true">
            PC
          </span>
          <span className="brand-copy">
            <strong>PC Kontrol Merkezi</strong>
            <small>14 PC’lik kafe · tek PC pilotu</small>
          </span>
        </a>

        <div className="masthead-meta">
          <span className={`api-status ${apiState.className}`} aria-live="polite">
            <span className="api-dot" aria-hidden="true" />
            {apiState.label}
          </span>
          {adminAuthRequired ? (
            <button
              type="button"
              className={`masthead-key ${hasAdminToken ? 'is-set' : ''}`}
              onClick={onOpenAuth}
            >
              <KeyIcon size={15} />
              <span>{hasAdminToken ? 'Anahtar açık' : 'Anahtar gir'}</span>
            </button>
          ) : null}
          <span className="pilot-chip">Pilot</span>
        </div>
      </header>

      <nav className="main-nav" aria-label="Ana navigasyon">
        {NAV_ITEMS.map(({ id, label, Icon }) => (
          <a
            key={id}
            href={`#/${id}`}
            className={`nav-item ${route === id ? 'is-active' : ''}`}
            aria-current={route === id ? 'page' : undefined}
            onClick={() => onNavigate(id)}
          >
            <Icon size={16} />
            <span>{label}</span>
          </a>
        ))}
      </nav>

      <main id="main-content" className="app-main" tabIndex={-1}>
        {children}
      </main>

      <footer className="app-footer">
        <span>PCC · yerel pilot</span>
        <span>{config ? `Saat dilimi: ${config.timezone}` : 'Saat dilimi: —'}</span>
        <span>Fiziksel saha testi yapılmadı · sentetik cihaz yok</span>
      </footer>
    </div>
  );
}
