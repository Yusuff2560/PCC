import { ExternalLinkIcon, InfoIcon, RefreshIcon, ShieldIcon } from '../components/Icons';

interface UpdateRow {
  platform: string;
  scope: string;
  status: string;
  reason: string;
}

const UPDATE_ROWS: UpdateRow[] = [
  {
    platform: 'Steam oyun yamaları',
    scope: 'Bekleyen yama boyutu ve uzaktan başlatma',
    status: 'Bağlı değil',
    reason:
      'Steamworks GetDlcDownloadProgress yalnızca o anda indirilen isteğe bağlı DLC’nin ilerlemesini verir; her oyun için genel “bekleyen yama boyutu” veya uzaktan başlatma endpoint’i değildir.',
  },
  {
    platform: 'Steam LAN aktarımı',
    scope: 'Aynı LAN’daki istemcilerden güncelleme kopyalama',
    status: 'Yapılandırılmadı',
    reason:
      'İki tarafın çevrimiçi olması, gönderici PC’nin boşta ve oyunun güncel olması, uygun hesap/transfer ayarı ve TCP 27040 ile UDP 27031–27036 gerekir. Hesap gizliliği ve sahibi onayı olmadan değiştirilmez.',
  },
  {
    platform: 'Riot istemcisi',
    scope: 'VALORANT / LoL istemci yaması ve uzaktan başlatma',
    status: 'Bağlı değil',
    reason:
      'Riot’un herkese açık API kataloğunda istemci yaması boyutu veya uzaktan güncelleme başlatma endpoint’i belgelenmiyor. İstemci dosya/servislerini tersine mühendislikle yönetme bu pilotta yok.',
  },
];

export function UpdatesView() {
  return (
    <>
      <section className="page-head">
        <div>
          <p className="eyebrow">Pilot kapsamı</p>
          <h1>Güncellemeler</h1>
          <p className="lede">
            Bu sayfa bilerek salt-okunur. Hiçbir düğme gerçek oyun güncellemesi başlatmaz; Steam veya
            Riot istemcilerine komut gönderilmez.
          </p>
        </div>
        <span className="page-status is-off">Bağlı değil</span>
      </section>

      <div className="scope-banner">
        <span className="scope-icon" aria-hidden="true">
          <InfoIcon size={20} />
        </span>
        <div>
          <strong>Uzaktan güncelleme pilotta açık değil.</strong>
          <p>
            Gerçek yama boyutu, indirme durumu veya “güncelleme başladı” bilgisi gösterilmiyor.
            Steam/Riot istemcilerini otomatik açma, yama başlatma veya tersine mühendislik kapsam
            dışıdır.
          </p>
        </div>
      </div>

      <section className="ledger-panel">
        <div className="panel-head">
          <h2>Platform durumu</h2>
          <span className="count-chip">0 bağlı kaynak</span>
        </div>
        <div className="table-wrap">
          <table className="ledger-table updates-table">
            <thead>
              <tr>
                <th scope="col">Platform</th>
                <th scope="col">Kapsam</th>
                <th scope="col">Durum</th>
                <th scope="col">Neden / sınır</th>
              </tr>
            </thead>
            <tbody>
              {UPDATE_ROWS.map((row) => (
                <tr key={row.platform}>
                  <td>
                    <strong>{row.platform}</strong>
                  </td>
                  <td>{row.scope}</td>
                  <td>
                    <span className={`status-pill ${row.status === 'Bağlı değil' ? 'is-never' : 'is-offline'}`}>
                      <span className="status-dot" aria-hidden="true" />
                      {row.status}
                    </span>
                  </td>
                  <td className="reason-cell">{row.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="notes-grid">
        <section className="note-panel">
          <h2>
            <RefreshIcon size={16} /> Steam sınırı
          </h2>
          <p>
            Steamworks’te belgelenen DLC ilerleme yöntemi, genel oyun yaması boyutu sorgusu değildir.
            SteamCMD ise esas olarak dedicated server kurulumu/güncellemesi için anlatılır; mevcut
            oyuncu kütüphanesini güvenli biçimde güncellemenin genel yolu olarak kullanılmamalıdır.
          </p>
          <div className="note-links">
            <a
              href="https://partner.steamgames.com/doc/api/isteamapps"
              target="_blank"
              rel="noopener noreferrer"
            >
              Steamworks API <ExternalLinkIcon size={13} />
            </a>
            <a
              href="https://developer.valvesoftware.com/wiki/SteamCMD"
              target="_blank"
              rel="noopener noreferrer"
            >
              SteamCMD <ExternalLinkIcon size={13} />
            </a>
            <a
              href="https://help.steampowered.com/en/faqs/view/46BD-6BA8-B012-CE43"
              target="_blank"
              rel="noopener noreferrer"
            >
              Steam LAN aktarımı <ExternalLinkIcon size={13} />
            </a>
          </div>
        </section>

        <section className="note-panel">
          <h2>
            <ShieldIcon size={16} /> Riot sınırı
          </h2>
          <p>
            Riot’un kamu API kataloğunda VALORANT içerik, maç, sıralama ve durum API’leri var; genel
            bir istemci yaması boyutu veya uzaktan güncelleme başlatma endpoint’i belgelenmiyor. Bu,
            özel/iş ortağı yöntemlerinin olmadığı anlamına gelmez; yalnızca bu pilotta resmî ve
            herkese açık bir yol doğrulanmadı.
          </p>
          <div className="note-links">
            <a
              href="https://developer.riotgames.com/apis"
              target="_blank"
              rel="noopener noreferrer"
            >
              Riot API kataloğu <ExternalLinkIcon size={13} />
            </a>
          </div>
        </section>
      </div>

      <div className="callout callout-info page-callout">
        <strong>Gelecek adım</strong>
        <span>
          Önce tek PC’de küçük ve önemsiz bir Steam güncellemesi müşteri dışı saatte gözlemlenmeli;
          gerçek yama boyutu ve başlatma yöntemi doğrulanmadan bu sayfaya aksiyon eklenmemeli.
        </span>
      </div>
    </>
  );
}
