import { useEffect, useRef, useState } from 'react';
import { HelpIcon, XIcon } from './Icons';

const HELP_ITEMS = [
  {
    title: 'Cihaz ekleme',
    body: 'Ekranlar sayfasında “Cihaz ekle” ile isim, hostname ve MAC’i elle girin; uygulama cihaz keşfetmez. Ajan token’ı yalnızca bir kez gösterilir; kaybolursa anahtarı yenileyin.',
  },
  {
    title: 'Heartbeat gelmiyor',
    body: 'Hedef PC’de PCC_API_URL ve PCC_AGENT_TOKEN değerlerini, yerel güvenlik duvarını ve ajan aralığını kontrol edin. Token yenilendiyse ajanı yeni anahtarla yeniden başlatın.',
  },
  {
    title: 'Wake-on-LAN',
    body: 'Yalnızca PCC_ENABLE_WOL=true, operatör saha kontrolü, kayıtla eşleşen heartbeat ve gerçek çevrimdışı durum birlikte sağlanırsa kullanılabilir. Uygulama sihirli paketi gönderir; cihazın açıldığını doğrulamaz. Kapatma işlevi yoktur.',
  },
  {
    title: 'Ekran erişimi',
    body: 'MeshCentral URL’si genel bir portaldır ve seçili cihaza özel değildir. Hedef cihazın kayıtlı/bağlı olduğu doğrulanmaz; yalnızca dış sekmede açılır. Uygulama içine canlı ekran gömülmez ve ekran kaydı yapılmaz.',
  },
  {
    title: 'İndirme raporu',
    body: 'Rapor yalnızca cihaz + gün + toplam alınan byte/ondalık GB gösterir. Gözlenen adaptör farkları sürekli kısmi ölçüm niteliğindedir; hangi oyunun veya Windows profilinin indirdiğini söylemez.',
  },
];

export function HelpWidget() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="help-widget" ref={rootRef}>
      {open ? (
        <div className="help-panel" id="pcc-help-panel" aria-label="Yerel pilot yardımı">
          <div className="help-head">
            <div>
              <strong>Pilot yardımı</strong>
              <span>Yerel notlar · yapay zekâ değil</span>
            </div>
            <button
              type="button"
              className="btn btn-icon btn-quiet"
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
              }}
              aria-label="Yardımı kapat"
            >
              <XIcon size={16} />
            </button>
          </div>
          <div className="help-body">
            {HELP_ITEMS.map((item) => (
              <div className="help-item" key={item.title}>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </div>
            ))}
          </div>
          <p className="help-foot">
            Bu yardım yereldir; istek göndermez ve sohbet/YZ iddiası taşımaz.
          </p>
        </div>
      ) : null}
      <button
        ref={buttonRef}
        type="button"
        className="help-toggle"
        aria-expanded={open}
        aria-controls="pcc-help-panel"
        onClick={() => setOpen((value) => !value)}
      >
        <HelpIcon size={17} />
        <span>Yardım</span>
      </button>
    </div>
  );
}
