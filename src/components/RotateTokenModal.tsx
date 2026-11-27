import { useState } from 'react';
import { ApiError, api } from '../api';
import type { CreatedDeviceResponse, Device } from '../types';
import { KeyIcon } from './Icons';
import { Modal } from './Modal';

interface RotateTokenModalProps {
  open: boolean;
  device: Device | null;
  onClose: () => void;
  onRotated: (result: CreatedDeviceResponse) => void;
  onAuthRequired: () => void;
}

export function RotateTokenModal(props: RotateTokenModalProps) {
  if (!props.open || !props.device) return null;
  return <RotateTokenContent {...props} device={props.device} />;
}

function RotateTokenContent({
  device,
  onClose,
  onRotated,
  onAuthRequired,
}: RotateTokenModalProps & { device: Device }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleRotate() {
    setSubmitting(true);
    setError('');
    try {
      const result = await api.rotateToken(device.id);
      onRotated(result);
    } catch (rotateError) {
      if (rotateError instanceof ApiError) {
        if (rotateError.status === 401) {
          onAuthRequired();
          setError('Yönetim anahtarı gerekli.');
        } else {
          setError(rotateError.message);
        }
      } else {
        setError('Anahtar yenilenemedi.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open
      title="Ajan anahtarını yenile"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={submitting}>
            Vazgeç
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleRotate}
            disabled={submitting}
          >
            <KeyIcon size={15} />
            {submitting ? 'Yenileniyor…' : 'Eski anahtarı iptal et ve yenile'}
          </button>
        </>
      }
    >
      <p className="modal-lede">
        <strong>{device.name}</strong> için yeni bir ajan token’ı üretilecek. Eski token anında
        geçersiz olur; çalışan ajan yeni token girilene kadar heartbeat gönderemez.
      </p>
      <div className="callout callout-warn">
        <strong>Yeni token yalnızca bir kez gösterilecek.</strong>
        <span>
          İşlem geri alınamaz. Hazırsanız devam edin; ardından ajanı yeni token ile yeniden
          başlatmanız gerekir.
        </span>
      </div>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}
