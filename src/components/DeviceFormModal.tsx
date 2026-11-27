import { useState, type FormEvent } from 'react';
import { ApiError, api } from '../api';
import type { CreatedDeviceResponse } from '../types';
import { PlusIcon } from './Icons';
import { Modal } from './Modal';

interface DeviceFormModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (result: CreatedDeviceResponse) => void;
  currentCount: number;
  maxDevices: number;
  onAuthRequired: () => void;
}

const HOSTNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;

function macError(value: string): string | null {
  const compact = value.trim().replace(/[:-]/g, '').replace(/\./g, '');
  if (!/^[0-9A-Fa-f]{12}$/.test(compact)) {
    return 'MAC adresi geçersiz. 12 onaltılık karakter girin (xx:xx:xx:xx:xx:xx).';
  }
  const upper = compact.toUpperCase();
  if (upper === '000000000000') return '00:00:00:00:00:00 kullanılamaz.';
  if (upper === 'FFFFFFFFFFFF') return 'Yayın MAC adresi kullanılamaz.';
  if ((Number.parseInt(upper.slice(0, 2), 16) & 1) === 1) {
    return 'Çoklu yayın (multicast) MAC adresi kullanılamaz.';
  }
  return null;
}

export function DeviceFormModal(props: DeviceFormModalProps) {
  if (!props.open) return null;
  return <DeviceFormContent {...props} />;
}

function DeviceFormContent({
  onClose,
  onCreated,
  currentCount,
  maxDevices,
  onAuthRequired,
}: DeviceFormModalProps) {
  const [name, setName] = useState('');
  const [hostname, setHostname] = useState('');
  const [mac, setMac] = useState('');
  const [identityVerified, setIdentityVerified] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const limitReached = currentCount >= maxDevices;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setFieldError(null);

    if (limitReached) {
      setError(`Bu pilot en fazla ${maxDevices} cihaz kabul eder.`);
      return;
    }
    if (name.trim().length === 0) {
      setFieldError('name');
      setError('Cihaz adı gerekli.');
      return;
    }
    if (!HOSTNAME_PATTERN.test(hostname.trim()) || hostname.trim().endsWith('.')) {
      setFieldError('hostname');
      setError('Hostname geçersiz. Harf veya rakamla başlamalı; nokta, tire ve alt çizgi içerebilir.');
      return;
    }
    const macValidation = macError(mac);
    if (macValidation) {
      setFieldError('mac');
      setError(macValidation);
      return;
    }
    if (!identityVerified) {
      setFieldError('identityVerified');
      setError('Fiziksel PC hostname ve MAC kontrolünü onaylamadan kayıt yapılamaz.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.createDevice({
        name: name.trim(),
        hostname: hostname.trim(),
        mac: mac.trim(),
        identityVerified: true,
      });
      onCreated(result);
    } catch (submitError) {
      if (submitError instanceof ApiError) {
        if (submitError.status === 401) {
          onAuthRequired();
          setError('Yönetim anahtarı gerekli. Anahtarı girip yeniden deneyin.');
        } else {
          setError(submitError.message);
          setFieldError(submitError.field ?? null);
        }
      } else {
        setError('Cihaz kaydedilemedi.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open
      title="Fiziksel PC’yi elle kaydet"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Vazgeç
          </button>
          <button
            type="submit"
            form="device-form"
            className="btn btn-primary"
            disabled={submitting || limitReached || !identityVerified}
          >
            <PlusIcon size={15} />
            {submitting ? 'Kaydediliyor…' : 'Kaydet ve anahtar üret'}
          </button>
        </>
      }
    >
      <p className="modal-lede">
        Cihaz adı, Windows hostname ve MAC adresi <strong>elle</strong> girilir. Uygulama ağda cihaz
        keşfi yapmaz, hostname veya MAC’i kendiliğinden bulmaz. Bu kayıt fiziksel PC’ye bağlanmaz;
        yalnızca ajan heartbeat’i geldiğinde eşleşme görülür.
      </p>

      {limitReached ? (
        <div className="callout callout-warn">
          <strong>14 cihaz sınırı dolu.</strong>
          <span>Yeni kayıt için önce mevcut kayıtlardan birini kaldırmanız gerekir.</span>
        </div>
      ) : null}

      <form id="device-form" className="form-grid" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="device-name">Cihaz adı</label>
          <input
            id="device-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            autoComplete="off"
            placeholder="Örn. Kasa 1"
            aria-invalid={fieldError === 'name' ? true : undefined}
          />
          <p className="field-hint">Kafedeki fiziksel kasayı tanımlayan kısa ad.</p>
        </div>

        <div className="field">
          <label htmlFor="device-hostname">Windows hostname</label>
          <input
            id="device-hostname"
            value={hostname}
            onChange={(event) => setHostname(event.target.value)}
            maxLength={63}
            autoComplete="off"
            spellCheck={false}
            placeholder="Windows bilgisayar adı"
            aria-invalid={fieldError === 'hostname' ? true : undefined}
          />
          <p className="field-hint">
            Hedef PC’de <span className="mono">$env:COMPUTERNAME</span> değerini kendiniz okuyup
            yazın. Uygulama bu değeri keşfetmez; ajan heartbeat’te bu adı bildirir.
          </p>
        </div>

        <div className="field">
          <label htmlFor="device-mac">MAC adresi</label>
          <input
            id="device-mac"
            value={mac}
            onChange={(event) => setMac(event.target.value)}
            maxLength={17}
            autoComplete="off"
            spellCheck={false}
            inputMode="text"
            placeholder="xx:xx:xx:xx:xx:xx"
            aria-invalid={fieldError === 'mac' ? true : undefined}
          />
          <p className="field-hint">
            Hedef PC’nin fiziksel ağ kartı MAC’ini yerinde okuyup yazın. Cihaz kimliği hostname +
            MAC olarak kaydedilir; aynı MAC veya hostname ikinci kez eklenemez.
          </p>
        </div>

        <div className="checkbox-field">
          <input
            id="identity-verified"
            type="checkbox"
            checked={identityVerified}
            onChange={(event) => setIdentityVerified(event.target.checked)}
            aria-invalid={fieldError === 'identityVerified' ? true : undefined}
          />
          <label htmlFor="identity-verified">
            Bu kayıtta girdiğim hostname ve MAC’in hedef fiziksel PC’de <strong>yerinde kontrol
            edildiğini</strong> onaylıyorum. Bu, operatörün saha kontrolü işaretidir; uygulama
            tarafından bağımsız doğrulama değildir.
          </label>
        </div>

        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}
      </form>

      <div className="callout callout-info">
        <strong>Kayıt sayısı: {currentCount} / {maxDevices}</strong>
        <span>
          Kaydettikten sonra ajan token’ı yalnızca bir kez gösterilir. Token’ı hemen kopyalayın.
        </span>
      </div>
    </Modal>
  );
}
