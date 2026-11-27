import { useState, type FormEvent } from 'react';
import { ApiError } from '../api';
import { KeyIcon } from './Icons';
import { Modal } from './Modal';

interface AuthDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (token: string) => Promise<void>;
  onClear: () => void;
  hasToken: boolean;
}

export function AuthDialog(props: AuthDialogProps) {
  if (!props.open) return null;
  return <AuthDialogContent {...props} />;
}

function AuthDialogContent({ onClose, onSubmit, onClear, hasToken }: AuthDialogProps) {
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = token.trim();
    if (trimmed.length < 16) {
      setError('Yönetim anahtarı en az 16 karakter olmalı.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSubmit(trimmed);
    } catch (submitError) {
      const message =
        submitError instanceof ApiError
          ? submitError.status === 401
            ? 'Anahtar geçersiz. PCC_ADMIN_TOKEN değerini kontrol edin.'
            : submitError.message
          : 'Anahtar doğrulanamadı.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open
      title="Yönetim anahtarı"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Vazgeç
          </button>
          <button type="submit" form="auth-form" className="btn btn-primary" disabled={submitting}>
            <KeyIcon size={15} />
            {submitting ? 'Doğrulanıyor…' : 'Anahtarı kullan'}
          </button>
        </>
      }
    >
      <p className="modal-lede">
        Bu API <span className="mono">PCC_ADMIN_TOKEN</span> ile korunuyor. Devam etmek için yönetim
        anahtarını girin. Anahtar yalnızca bu tarayıcı oturumunda saklanır.
      </p>

      <form id="auth-form" className="form-grid" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="admin-token">Yönetim anahtarı</label>
          <input
            id="admin-token"
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="admin-token-hint"
            aria-invalid={error ? true : undefined}
          />
          <p className="field-hint" id="admin-token-hint">
            Anahtar sunucuda düz metin olarak saklanmaz; yalnızca istek başlığında taşınır.
          </p>
        </div>
        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}
      </form>

      {hasToken ? (
        <div className="auth-clear">
          <button
            type="button"
            className="btn btn-sm btn-quiet"
            onClick={() => {
              onClear();
              setToken('');
              setError('');
            }}
          >
            Oturumdaki anahtarı temizle
          </button>
        </div>
      ) : null}
    </Modal>
  );
}
