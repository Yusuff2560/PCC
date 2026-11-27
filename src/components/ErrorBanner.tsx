import { AlertIcon, RefreshIcon } from './Icons';

interface ErrorBannerProps {
  title: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorBanner({
  title,
  message,
  onRetry,
  retryLabel = 'Yeniden dene',
}: ErrorBannerProps) {
  return (
    <div className="banner banner-error" role="alert">
      <span className="banner-icon" aria-hidden="true">
        <AlertIcon size={18} />
      </span>
      <div className="banner-copy">
        <strong>{title}</strong>
        <p>{message}</p>
      </div>
      {onRetry ? (
        <button type="button" className="btn btn-sm" onClick={onRetry}>
          <RefreshIcon size={14} />
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}
