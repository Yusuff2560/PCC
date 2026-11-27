# PC Kontrol Merkezi — 14 PC’lik kafe için yerel çalıştırılabilir pilot iskeleti

Bu depo, bir internet kafedeki 14 PC için tasarlanmış **yerel çalıştırılabilir bir pilot iskeleti** içerir. Amaç; elle cihaz kaydı, salt-okunur Windows ajanı, heartbeat ve gözlenen fiziksel ağ kartı sayaç farklarından türeyen günlük alınan-veri raporunu uçtan uca denemektir.

Pilot bilerek dar kapsamlıdır:

- Sentetik cihaz, sahte IP, sahte telemetri, demo verisi, fixture veya örnek PC **yoktur**. Veritabanı ilk açılışta boştur.
- Uygulama ağda cihaz keşfetmez. Cihaz adı, Windows hostname ve MAC adresi operatör tarafından **elle** girilir.
- Ekran görüntüsü, ekran kaydı, klavye/fare/oyun kontrolü, oturum süresi takibi ve PC kapatma **yoktur**.
- Steam/Riot istemcilerini uzaktan güncelleme veya tersine mühendislikle yönetme **yoktur**.
- Ajan yalnızca aktif fiziksel adaptörlerin **alınan** byte sayaçlarını okur ve heartbeat gönderir; komut almaz, gönderilen byte’ı bildirmez.

> **Saha durumu:** Bu yazılım Linux geliştirme ortamında otomatik testlerle doğrulandı. Fiziksel entegrasyon **doğrulanmadı**: Windows ajanı gerçek bir Windows PC’de, Wake-on-LAN gerçek donanımda, MeshCentral bağlantısı ve kafe LAN’ı bu ortamda denenmedi. Ayrıntılar için [Test durumu](#test-durumu) bölümüne bakın.

---

## İçindekiler

- [Mimari](#mimari)
- [Gereksinimler](#gereksinimler)
- [Hızlı başlangıç](#hızlı-başlangıç)
- [Ortam değişkenleri](#ortam-değişkenleri)
- [Güvenlik ve ağ uyarıları](#güvenlik-ve-ağ-uyarıları)
- [Windows ajanı](#windows-ajanı)
- [Cihaz ekleme ve token](#cihaz-ekleme-ve-token)
- [Heartbeat ve günlük rapor](#heartbeat-ve-günlük-rapor)
- [Wake-on-LAN](#wake-on-lan)
- [MeshCentral](#meshcentral)
- [Güncellemeler sayfası ve platform sınırları](#güncellemeler-sayfası-ve-platform-sınırları)
- [API özeti](#api-özeti)
- [Veritabanı](#veritabanı)
- [Test ve doğrulama](#test-ve-doğrulama)
- [Test durumu](#test-durumu)
- [Sorun giderme](#sorun-giderme)

---

## Mimari

```
Windows PC (pcc-agent.ps1)
  │  HTTPS (veya yalnızca loopback HTTP) POST /api/agent/heartbeat
  │  Bearer: pcc_agent_...
  ▼
Node.js API (Express + node:sqlite)
  │  SQLite: data/pcc.sqlite
  │  Adaptör farkı / günlük toplam / rapor / CSV
  ▼
React arayüzü (Vite)
  │  /api proxy
  └─ Yönetim bearer token’ı sessionStorage’da
```

- **Frontend:** React 19, TypeScript, Vite. Hash tabanlı yönlendirme (`#/ekranlar`, `#/guncellemeler`, `#/indirmeler`, `#/ayarlar`).
- **API:** Express 5, TypeScript, Node’un yerleşik `node:sqlite` modülü.
- **Veritabanı:** Tek dosya SQLite (`data/pcc.sqlite`). Başlangıçta boş; migration tabloları otomatik oluşturur.
- **Ajan:** Windows PowerShell 5.1+ ile çalışan salt-okunur script.
- **Test:** Vitest + Supertest; geçici dizinde gerçek SQLite dosyası kullanır, ağa çıkmaz.

---

## Gereksinimler

- **Node.js 22.13 veya üzeri** (`node:sqlite` için). Bu depo Node 24 ile geliştirildi.
- **pnpm 10+** (bu depo pnpm 11 ile geliştirildi).
- Windows ajanı için **Windows PowerShell 5.1+** ve yönetici olmayan normal kullanıcı yeterlidir (ağ kartı sayaçlarını okumak için yönetici gerekmez).
- Ajanın hedef PC’den API’ye erişebilmesi için yerel ağ bağlantısı.

---

## Hızlı başlangıç

```bash
pnpm install
cp .env.example .env
```

`.env` içinde en az yönetim anahtarını doldurun:

```bash
# Örnek güçlü anahtar üretimi
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Ardından iki terminal kullanın:

```bash
# Terminal 1 — API
pnpm api

# Terminal 2 — Vite geliştirme sunucusu
pnpm dev
```

Veya tek komutla (Windows ve Unix uyumlu):

```bash
pnpm dev:all
```

Arayüz: `http://127.0.0.1:5173`  
API: `http://127.0.0.1:8787`  
Vite `/api` isteklerini `PCC_DEV_API_URL` veya `PCC_PORT` üzerinden API’ye proxy’ler.

Üretim derlemesi:

```bash
pnpm build      # tsc -b && vite build → dist/
pnpm start      # PCC_SERVE_STATIC=true ile API, dist/ arayüzünü de sunar
```

`pnpm start`, `dist/index.html` yoksa uyarı verir ve yalnızca API olarak çalışır.

### Komutlar

| Komut | Açıklama |
| --- | --- |
| `pnpm dev` | Vite geliştirme sunucusu (5173) |
| `pnpm api` | API’yi `tsx watch` ile çalıştırır (8787) |
| `pnpm dev:all` | API + Vite birlikte |
| `pnpm build` | TypeScript kontrolü + üretim derlemesi |
| `pnpm start` | Derlenmiş arayüzü API ile sunar |
| `pnpm test` | Vitest testlerini bir kez çalıştırır |
| `pnpm test:watch` | Vitest izleme modu |
| `pnpm typecheck` | `tsc -b` |
| `pnpm lint` | oxlint |

---

## Ortam değişkenleri

`.env.example` dosyasını kopyalayıp doldurun. Özet:

| Değişken | Varsayılan | Açıklama |
| --- | --- | --- |
| `PCC_HOST` | `127.0.0.1` | API’nin dinleyeceği adres. Loopback dışı için yönetim anahtarı zorunludur. |
| `PCC_PORT` | `8787` | API portu. |
| `PCC_DB_PATH` | `./data/pcc.sqlite` | SQLite dosyası. Dizin yoksa oluşturulur. Testlerde `:memory:` de kullanılabilir. |
| `PCC_ADMIN_TOKEN` | boş | Yönetim API’si bearer anahtarı. En az 16 karakter. Boşsa yalnızca loopback modu. |
| `PCC_TIMEZONE` | `Europe/Istanbul` | Günlük rapor gün sınırı için IANA saat dilimi. |
| `PCC_OFFLINE_AFTER_SECONDS` | `180` | Bu süre içinde heartbeat gelmezse cihaz çevrimdışı sayılır (30–86400). |
| `PCC_ENABLE_WOL` | `false` | `true` değilse WoL endpoint’i 403 döner. |
| `PCC_WOL_BROADCAST` | `255.255.255.255` | Varsayılan sınırlı broadcast. Başka bir hedef için `PCC_WOL_SUBNET_CIDR` zorunludur ve değer tam olarak o alt ağın broadcast adresi olmalıdır. `0.0.0.0`, keyfi unicast/public IPv4 reddedilir. |
| `PCC_WOL_SUBNET_CIDR` | boş | Yalnızca directed broadcast için, ör. `192.168.1.0/24`. `/31` ve `/32` reddedilir; ağ adresi host bitleri sıfır olmalıdır. |
| `PCC_WOL_PORT` | `9` | UDP hedef portu. |
| `PCC_MESHCENTRAL_URL` | boş | Genel MeshCentral portalı; seçili cihaza özel değildir, yalnızca dış sekme bağlantısı olarak gösterilir. |
| `PCC_PUBLIC_API_URL` | boş | Ajan kurulum ekranında önerilen API adresi. Uzak hedef HTTPS olmalı; HTTP yalnızca `localhost`, `127/8`, `::1` için kabul edilir. Userinfo, query ve fragment reddedilir. |
| `PCC_SERVE_STATIC` | `false` | `true` ise `dist/` API ile birlikte sunulur. |
| `PCC_DEV_API_URL` | `http://127.0.0.1:${PCC_PORT}` | Yalnızca Vite proxy hedefi. |

### Başlangıç güvenlik kontrolleri

- `PCC_HOST` loopback değilse ve `PCC_ADMIN_TOKEN` boşsa API **başlamaz**:

  ```text
  PCC_HOST loopback dışında ancak PCC_ADMIN_TOKEN tanımlı değil. API başlatılmadı.
  ```

- `PCC_ADMIN_TOKEN` 16 karakterden kısaysa API başlamaz.
- Geçersiz `PCC_TIMEZONE`, WoL hedefi veya URL değerleri başlangıçta reddedilir.
- `PCC_WOL_BROADCAST` varsayılan `255.255.255.255` dışındaysa `PCC_WOL_SUBNET_CIDR` zorunludur ve hedef o alt ağın broadcast adresi olmalıdır. Böylece keyfi unicast/public IPv4 hedefi engellenir.
- `PCC_PUBLIC_API_URL` uzak hedefte HTTPS olmalıdır. HTTP yalnızca loopback geliştirme içindir; URL’de userinfo, query veya fragment olamaz.
- Yönetim anahtarı yokken yönetim rotaları yalnızca loopback’te açıktır. Bu mod geliştirme içindir; kafe LAN’ında kullanılmamalıdır.

---

## Güvenlik ve ağ uyarıları

Bu pilot, güvenli bir uzaktan yönetim ürünü değildir. Üretimde en az şunlara uyun:

1. **Varsayılan olarak loopback’te kalın.** Arayüzü ve API’yi yalnızca yönetim PC’sinden kullanın.
2. **LAN’a açacaksanız yönetim anahtarı kullanın.** `PCC_HOST=0.0.0.0` veya gerçek LAN IP’si ile birlikte güçlü `PCC_ADMIN_TOKEN` tanımlayın. Anahtarsız yapılandırma başlamaz.
3. **HTTPS kullanın.** Bu depo TLS sonlandırması veya ters proxy içermez. Ajan ve yönetim arayüzü için uzak hedefte HTTPS kullanın; HTTP yalnızca `localhost`/`127/8`/`::1` geliştirme içindir. Ajan scripti sertifika doğrulamasını kapatmaz. Güvenilir bir ters proxy (Caddy, nginx, IIS) arkasına alın ve yalnızca yönetim LAN’ından erişilebilir yapın.
4. **Port yönlendirme yapmayın.** API’yi internete açmayın, router’da port forwarding/UPnP ile dışarı açmayın.
5. **Güvenlik duvarını daraltın.** API portuna yalnızca yönetim PC’si ve ajanların bulunduğu yerel alt ağ erişebilsin.
6. **SQLite dosyasını koruyun.** `data/pcc.sqlite` cihaz kayıtlarını ve token özetlerini içerir. POSIX’te yeni veri dizini `0700`, DB dosyası `0600` olarak oluşturulur. Mevcut veri dizini group/other erişimine açıksa uygulama sessizce `chmod` yapmaz; açıklayıcı hata verir. Windows’ta Node platform ACL’lerini zorlamaz; NTFS izinlerini ayrıca kısıtlayın. Yedekleri şifreli tutun.
7. **Yönetim anahtarını paylaşmayın.** Anahtar tarayıcıda `sessionStorage`’da tutulur; sekme kapanınca silinir. Ajan token’ı ise yalnızca bir kez gösterilir.
8. **Ajan token’ını ortam değişkeninde tutun.** Script token’ı ekrana veya günlüğe yazmaz. Ortam değişkenleri aynı kullanıcıyla çalışan süreçlerce okunabilir; hedef PC’de ayrı ve yetkisiz kullanıcı bırakmayın.
9. **Varsayılan CORS yoktur.** Tarayıcıdan farklı bir origin’e API açılmaz. Bu bilinçli bir tercihtir.
10. **İstek gövdesi 64 KB ile sınırlıdır.** JSON ayrıştırma hataları ve büyük gövdeler açık hata kodlarıyla döner.
11. **CSV formül enjeksiyonuna karşı kaçış vardır.** Kullanıcı kontrollü hücreler `=`, `+`, `-`, `@` ile veya baştaki whitespace sonrasında bu karakterlerle başlarsa hücrenin önüne apostrof (`'`) eklenir; Excel/LibreOffice hücreyi formül olarak çalıştırmaz.

> Bu proje bir güvenlik denetiminden geçmedi. Kafede gerçek kullanıma almadan önce ağ ayrımı, TLS, yedekleme, güncelleme ve erişim denetimi için bir uzmana danışın.

---

## Windows ajanı

Dosya: [`agent/pcc-agent.ps1`](agent/pcc-agent.ps1)

### Ne yapar?

- `Get-NetAdapter -Physical` ile **fiziksel** ve durumu `Up` olan adaptörleri bulur.
- Her adaptör için yalnızca `Get-NetAdapterStatistics` üzerinden `ReceivedBytes` okur.
- Adaptör adı + alınan byte listesini JSON olarak `POST /api/agent/heartbeat` adresine gönderir.
- Token’ı `Authorization: Bearer ...` başlığında taşır.
- Varsayılan 60 saniyede bir tekrarlar.
- Hedef URL’de HTTPS zorunludur; HTTP yalnızca `localhost`, `127/8` veya `::1` geliştirme hedeflerinde kabul edilir. URL’de userinfo, query veya fragment olamaz.

### Ne yapmaz?

- Gönderilen byte (`SentBytes`) okumaz veya göndermez.
- Ekran görüntüsü almaz, ekran kaydı yapmaz.
- Klavye, fare veya oyun kontrolü yapmaz.
- Komut almaz, servis kurmaz, PC kapatmaz.
- Token’ı diske, günlüğe veya ekrana yazmaz.
- Sertifika doğrulamasını kapatmaz; doğrulamayı devre dışı bırakan parametre veya özel callback kullanmaz.

### Kurulum

1. `agent/pcc-agent.ps1` dosyasını hedef Windows PC’ye kopyalayın.
2. Hedef PC’de PowerShell açın.
3. Aynı oturumda ortam değişkenlerini ayarlayın:

   ```powershell
   $env:PCC_API_URL = 'https://pcc-yonetim.example:8787'
   $env:PCC_AGENT_TOKEN = 'pcc_agent_...'
   ```

   `PCC_API_URL`, hedef PC’den erişilebilen **yönetim PC’sinin HTTPS adresi** olmalıdır. `http://127.0.0.1` yalnızca API ile aynı makinede geliştirme yaparken doğrudur; uzak hedefte HTTP reddedilir.

4. Ajanı çalıştırın:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\pcc-agent.ps1
   ```

   Aralığı değiştirmek için:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\pcc-agent.ps1 -IntervalSeconds 120
   ```

5. İlk heartbeat “Ekranlar” sayfasında görünene kadar bekleyin. Cihazın **hostname** değeri formda girdiğiniz değerle eşleşmiyorsa arayüz “Hostname uyuşmazlığı” uyarısı gösterir, WoL kapalı kalır; kayıt otomatik değiştirilmez.

### Sürekli çalıştırma

Script kendi başına servis kurmaz. Sürekli çalıştırmak isterseniz Windows **Task Scheduler** ile oturum açılışında başlatabilirsiniz. Token’ı görev tanımına düz metin yazmak yerine kullanıcı ortam değişkeni veya güvenli bir sır saklama yöntemi kullanın. Bu depo hazır bir görev tanımı içermez.

### Ajan güvenliği

- Her cihazın ayrı token’ı vardır. Token’lar veritabanında yalnızca **SHA-256 özeti** olarak saklanır.
- Token yalnızca cihaz oluşturma veya “Ajan anahtarını yenile” anında bir kez gösterilir.
- Yenileme eski token’ı anında geçersiz kılar.
- Ajan yalnızca heartbeat gönderebilir; yönetim rotalarına erişemez.
- Ajan yalnızca alınan byte’ı gönderir; gönderilen byte, heartbeat sayısı veya gün içi saat bilgisi sunucuya gitmez.

> **Önemli:** `agent/pcc-agent.ps1` bu geliştirme ortamında Windows üzerinde çalıştırılmadı. `Get-NetAdapterStatistics` davranışı, PowerShell sürümü ve gerçek ağ kartı sayaçları sahada doğrulanmalıdır.

---

## Cihaz ekleme ve token

1. “Ekranlar” sayfasında **Cihaz ekle**’ye basın.
2. Cihaz adı, Windows hostname ve fiziksel ağ kartı MAC adresini **elle** girin. Uygulama ağda cihaz keşfi yapmaz; bu değerleri hedef PC’de yerinde kontrol edin.
3. Zorunlu onay kutusunu işaretleyin: “hostname ve MAC’in hedef fiziksel PC’de yerinde kontrol edildiğini onaylıyorum.” Bu onay zamanı veritabanında `identity_verified_at` olarak saklanır ve yalnızca **operatörün saha kontrolü işareti** anlamına gelir; bağımsız doğrulama değildir.
4. Kaydedince ajan token’ı **yalnızca bir kez** gösterilir. Token’ı hemen kopyalayın.
5. Kurulum ekranındaki API adresini hedef PC’den erişilebilen HTTPS adresle değiştirin. Loopback HTTP seçiliyse uyarı görünür; uzak HTTP’de komut kopyalama düğmesi kapalıdır.
6. Oluşan PowerShell komutunu hedef PC’de çalıştırın.

Kurallar:

- En fazla **14 cihaz** kaydı.
- Hostname ve MAC birlikte kimliktir; aynı hostname veya MAC ikinci kez eklenemez.
- MAC adresi `AA:BB:CC:DD:EE:FF` biçimine normalize edilir.
- `00:00:00:00:00:00`, yayın (`FF:FF:FF:FF:FF:FF`) ve multicast MAC adresleri reddedilir.
- İlk heartbeat hostname’i kayıtla eşleşmezse veya hiç heartbeat gelmezse WoL o cihaz için kapalı kalır.
- Veritabanı boşken arayüz “14 PC varmış gibi” sentetik satır göstermez; ilk kaydı siz elle eklersiniz.

---

## Heartbeat ve günlük rapor

### Zaman

- Sunucu heartbeat zamanını **UTC ISO 8601** olarak kaydeder.
- Gün anahtarı `PCC_TIMEZONE` saat diliminde hesaplanır (varsayılan `Europe/Istanbul`).
- Gece yarısını geçen ilk heartbeat yeni günün baz çizgisi olur.

### Adaptör başına fark

Her cihaz + gün için `daily_stats` tek satırdır; `adapter_state` yalnızca adaptör başına son bilinen sayacı tutar. Ham heartbeat geçmişi **tutulmaz**.

- **Günün ilk sample’ı yalnızca baz çizgisidir.** O günün toplamı `0` başlar.
- Aynı adaptör aynı gün içinde süreklilik biliniyorsa fark = `mevcut − önceki` toplanır.
- Sayaç düşerse (ör. ağ kartı/Windows yeniden başladı) o adaptörün **mevcut değeri** farka eklenir.
- İlk görülen adaptör, gün değişimi, adaptörün kaybolup geri gelmesi, adaptör seti değişimi veya sayaç reseti ilgili `day` satırını **`partial=true`** yapar.
- Gece yarısını geçen fark tek bir güne yazılmaz; yeni günün ilk sample’ı baz olur. Bu nedenle her günlük kayıt sürekli **kısmi / gözlenen aralık** niteliğindedir.

Örnek (tek adaptör):

| Heartbeat | Alınan bayt | Günlük toplam | Ölçüm |
| --- | ---: | ---: | --- |
| 1 (baz) | 1.000 | 0 | Kısmi |
| 2 | 1.600 | 600 | Kısmi |
| 3 | 100 (reset) | 700 | Kısmi |

Adaptör eklenirse yeni adaptör baz alınır; mevcut adaptörlerin aynı gün farkı eklenir. Adaptör kaybolursa o gün kısmi işaretlenir; geri gelirse yeniden baz alınır.

### Rapor

- Yalnızca **cihaz + gün + toplam alınan bayt / ondalık GB** ve **ölçüm durumu (Kısmi/Tam)**.
- **Ondalık GB**: `1 GB = 1.000.000.000 bayt`.
- CSV: UTF-8 BOM, noktalı virgül (`;`) ayırıcı, Türkçe başlıklar. Kullanıcı kontrollü hücrelerde formül enjeksiyonuna karşı apostrof kaçışı uygulanır.
- Gönderilen byte, heartbeat sayısı, reset sayısı, günlük başlangıç/bitiş saatleri ve ham heartbeat geçmişi **raporlanmaz ve tutulmaz**.
- Oyun, uygulama veya Windows profili atfı **yapılmaz**.
- Geç gelen heartbeat, sunucunun **aldığı güne** yazılır; istemcinin yerel saatine göre geriye dönük dağıtım yapılmaz.

### Sınırlar

- Sayaçlar ağ kartı sürücüsünden okunur; router’daki gerçek WAN trafiğiyle birebir eşleşmeyebilir.
- Birden fazla adaptör varsa yalnızca aynı gün içinde sürekliliği bilinen farklar toplanır.
- Ajan çalışmadığı süre boyunca oluşan trafik, sonraki heartbeat’te tek fark olarak görünebilir; bu durum raporun kısmi/observed niteliğini değiştirmez.
- Rapor, ajanın gördüğü yerel sayaçlara dayanır; NAT, router veya ISS tarafındaki trafiği ayrıca doğrulamaz.

---

## Wake-on-LAN

WoL varsayılan olarak **kapalıdır**.

```env
PCC_ENABLE_WOL=true
# Varsayılan sınırlı broadcast:
PCC_WOL_BROADCAST=255.255.255.255
# Directed broadcast gerekiyorsa ikisi birlikte ve tam eşleşmeli:
# PCC_WOL_SUBNET_CIDR=192.168.1.0/24
# PCC_WOL_BROADCAST=192.168.1.255
PCC_WOL_PORT=9
```

- Endpoint yalnızca `PCC_ENABLE_WOL=true` iken çalışır; aksi halde `403 WOL_DISABLED` döner.
- `PCC_WOL_BROADCAST` varsayılan `255.255.255.255` dışındaysa `PCC_WOL_SUBNET_CIDR` zorunludur ve hedef tam olarak o alt ağın broadcast adresi olmalıdır. `/31` ve `/32` reddedilir; keyfi unicast/public IPv4 hedefi başlangıçta reddedilir.
- Backend ayrıca şu koşulları doğrular: operatör saha kontrolü (`identity_verified_at`) işaretli, en az bir heartbeat gelmiş, heartbeat hostname’i kayıtla eşleşiyor ve cihaz gerçekten `offline`. Çevrimiçi veya kimliği belirsiz cihaz reddedilir.
- API, 102 baytlık standart sihirli paketi (`6 × 0xFF + 16 × MAC`) UDP ile gönderir.
- Yanıt yalnızca **“paket gönderildi”** der. Cihazın açıldığını iddia etmez.
- Kapatma işlevi yoktur.
- MAC adresi göndermeden önce yeniden doğrulanır.

### Donanımda test

1. Hedef PC’nin **kablolu** ağ kartını kullanın; Wi-Fi ile WoL çoğu zaman çalışmaz.
2. BIOS/UEFI’de Wake-on-LAN / PCIe power ayarını açın.
3. Windows’ta ağ kartı sürücüsünde “Magic Packet” ve “Wake on LAN” seçeneklerini açın.
4. Windows Hızlı Başlatma (`Fast Startup`) kapalı olsun; aksi halde kapatma gerçek kapanma olmayabilir.
5. Aynı alt ağdan yayın adresini doğrulayın. Directed broadcast gerekiyorsa `PCC_WOL_SUBNET_CIDR` ve tam eşleşen `PCC_WOL_BROADCAST` tanımlayın; router’da yönlendirilmiş broadcast ayrıca açılmalıdır.
6. Cihaz çevrimdışıyken arayüzden “Sihirli paket gönder”e basın ve PC’nin gerçekten açılıp açılmadığını gözlemleyin.

> WoL bu ortamda gerçek donanımda denenmedi. Otomatik testler sihirli paketin bayt yapısını ve kimlik/hostname/offline kapılarını sahte bir sender ile doğrular; gerçek ağa paket göndermez.

---

## MeshCentral

`PCC_MESHCENTRAL_URL` tanımlanırsa:

- Arayüzde yalnızca **“Genel MeshCentral portalını aç”** biçiminde dış sekme bağlantısı görünür.
- URL **geneldir ve seçili cihaza özel değildir**. Hedef cihazın MeshCentral’da kayıtlı veya bağlı olduğu doğrulanmaz; yeşil çevrimiçi/doğrulanmış durum gösterilmez.
- Canlı ekran, uzaktan kontrol, dosya transferi veya ekran kaydı bu uygulamaya **gömülmez**.
- Uygulama MeshCentral oturumu açmaz, kimlik bilgisi istemez veya saklamaz.

Tanımlı değilse “MeshCentral URL’si tanımlı değil” durumu gösterilir. MeshCentral kurulumu, kimlik doğrulaması ve ağ erişimi bu depo kapsamında değildir ve bu ortamda doğrulanmadı.

---

## Güncellemeler sayfası ve platform sınırları

“Güncellemeler” sayfası bilerek **salt-okunur**dur. Hiçbir düğme gerçek oyun güncellemesi başlatmaz.

### Steam

- Steamworks’te belgelenen `GetDlcDownloadProgress`, yalnızca o anda indirilen isteğe bağlı DLC’nin ilerlemesini verir. Her oyun için genel “bekleyen yama boyutu” veya “uzaktan yama başlat” endpoint’i değildir.
- SteamCMD esas olarak dedicated server kurulumu/güncellemesi için belgelenmiştir; mevcut oyuncu kütüphanesini güvenli biçimde güncellemenin genel yolu olarak kullanılmamalıdır.
- Steam LAN aktarımı iki tarafın çevrimiçi olmasını, gönderici PC’nin boşta olmasını, güncel oyunu ve uygun hesap/transfer ayarlarını gerektirir; TCP 27040 ve UDP 27031–27036 kullanır. Hesap gizliliği ve sahibi onayı olmadan değiştirilmez.

### Riot

- Riot’un herkese açık API kataloğunda VALORANT/LoL istemci yaması boyutu veya uzaktan güncelleme başlatma endpoint’i belgelenmiyor.
- İstemci dosyalarını/servislerini tersine mühendislikle yönetmek bu pilotun kapsamı dışındadır.
- Bu, özel/iş ortağı yöntemlerinin olmadığı anlamına gelmez; yalnızca bu pilotta resmî ve herkese açık bir yol doğrulanmadı.

Gerçek yama boyutu ve güvenli başlatma yöntemi doğrulanmadan bu sayfaya aksiyon eklenmemelidir.

---

## API özeti

Tüm yanıtlar JSON’dur (CSV hariç). Hata biçimi:

```json
{
  "error": {
    "code": "INVALID_INPUT",
    "message": "mac adresi geçersiz...",
    "field": "mac"
  }
}
```

### Genel

| Yöntem | Yol | Açıklama |
| --- | --- | --- |
| `GET` | `/api/health` | API + SQLite durumu, UTC zaman, sürüm |
| `GET` | `/api/config` | Genel yapılandırma (token yok, sır yok) |

### Ajan

| Yöntem | Yol | Yetki | Açıklama |
| --- | --- | --- | --- |
| `POST` | `/api/agent/heartbeat` | `Bearer pcc_agent_...` | Hostname ve aktif adaptör başına ad + alınan byte |

Gövde örneği:

```json
{
  "hostname": "PC-1",
  "adapters": [
    { "name": "Ethernet", "receivedBytes": 123456789 }
  ]
}
```

Gönderilen byte, toplam alanları, heartbeat sayısı veya gün içi saat bilgisi kabul edilmez/gönderilmez. Sunucu farkları adaptör başına hesaplar.

### Yönetim

`PCC_ADMIN_TOKEN` tanımlıysa `Authorization: Bearer <token>` zorunludur.

| Yöntem | Yol | Açıklama |
| --- | --- | --- |
| `GET` | `/api/admin/devices` | Cihaz listesi, durum, son heartbeat, bugünkü toplam ve WoL uygunluğu |
| `POST` | `/api/admin/devices` | Yeni cihaz + tek seferlik ajan token’ı; `identityVerified: true` zorunlu |
| `POST` | `/api/admin/devices/:id/rotate-token` | Token’ı yenile, eskisini geçersiz kıl |
| `POST` | `/api/admin/devices/:id/wake` | WoL sihirli paketi gönder; kimlik + hostname + offline kapıları zorunlu |
| `GET` | `/api/admin/reports/daily?days=14` | Yalnızca cihaz + gün + alınan byte/GB + ölçüm durumu (1–90 gün) |
| `GET` | `/api/admin/reports/daily.csv?days=14` | Aynı alanlarla CSV indirme |

`POST /api/admin/devices` gövdesinde `identityVerified: true` yoksa istek `400` döner. Bu alan yalnızca operatörün saha kontrolü onayıdır; sunucu fiziksel cihazı bağımsız doğrulamaz.

---

## Veritabanı

Varsayılan dosya: `data/pcc.sqlite`

Tablolar:

- `devices` — ad, hostname, MAC, token **özeti**, operatör saha kontrolü zamanı (`identity_verified_at`), son heartbeat zamanı, son hostname ve hostname uyuşmazlık işareti. Gönderilen byte veya adaptör JSON’u tutulmaz.
- `daily_stats` — cihaz + gün başına tek aggregate: toplam alınan byte ve `partial` ölçüm işareti. Heartbeat sayısı, reset sayısı, günlük başlangıç/bitiş saati yoktur.
- `adapter_state` — adaptör başına son bilinen alınan byte ve gün; ham geçmiş yoktur.

Ham `heartbeats` tablosu **yoktur** ve yeni şema oluşturmaz. Eski bir veritabanında kalmış `heartbeats` tablosu açılışta kaldırılır.

Notlar:

- Veritabanı ilk açılışta **boştur**; örnek cihaz eklenmez.
- `agent_token_hash` yalnızca SHA-256 özetidir; düz metin token saklanmaz.
- POSIX’te yeni veri dizini `0700`, DB dosyası `0600` olur. Mevcut veri dizini group/other erişimine açıksa uygulama açıklayıcı hata verir ve içindeki dosyaları sessizce değiştirmez. Windows’ta NTFS ACL’lerini ayrıca kısıtlayın.
- Yedek alırken `-wal` ve `-shm` dosyalarını da dikkate alın veya API’yi düzgün kapatın.
- SQLite dosyasını sürüm kontrolüne eklemeyin (`.gitignore` zaten hariç tutar).

---

## Test ve doğrulama

```bash
pnpm typecheck
pnpm test
pnpm lint
pnpm build
```

Otomatik testler şunları kapsar:

- Sağlık ve yapılandırma uçlarının yönetim token’ı gerektirmemesi.
- Boş veritabanıyla başlama.
- Cihaz oluşturma, zorunlu `identityVerified` onayı ve token’ın yalnızca özetinin saklanması.
- 14 cihaz sınırı ve 15. kaydın reddedilmesi.
- Geçersiz MAC adreslerinin reddedilmesi.
- Yönetim bearer token doğrulaması.
- Token’sız loopback modu.
- Heartbeat kimlik doğrulaması, ilk gün baz çizgisi, adaptör farkı birikimi ve sayaç reseti.
- Adaptör ekleme/kaldırma/yeniden ekleme, set değişimi ve `partial` işaretleri.
- Gün sınırında yeni baz çizgisi; gece yarısı farkının tek güne yazılmaması.
- `PCC_TIMEZONE` etkisi.
- Aynı heartbeat içinde yinelenen adaptör adlarının reddedilmesi.
- Token yenileme ve eski token’ın geçersizleşmesi.
- WoL endpoint’inin varsayılan olarak kapalı olması.
- WoL kimlik + hostname + çevrimdışı kapıları (sahte sender; gerçek paket yok).
- Rapor ve CSV’de yalnızca onaylı alanların bulunması; gönderilen byte/heartbeat/saat alanlarının olmaması.
- CSV formül enjeksiyonu kaçışı.
- Ham `heartbeats` tablosunun oluşturulmaması.
- POSIX veri dizini `0700` / DB dosyası `0600` ve group/other erişimli mevcut dizinin reddedilmesi.
- `PCC_WOL_BROADCAST` sınırlı broadcast, geçerli `/24`, geçersiz unicast ve `/31`–`/32` subnet kuralları.
- `PCC_PUBLIC_API_URL` HTTPS/loopback HTTP, userinfo/query/fragment kuralları.
- CSV çıktısı ve UTF-8 BOM.
- CORS başlığı eklenmemesi.
- 64 KB üstü JSON gövdesinin reddedilmesi.
- Sihirli paketin 102 baytlık yapısı (ağa gönderim yok).
- Loopback dışı + token’sız başlatmanın reddedilmesi.
- Varsayılanlar ve güvenli olmayan ortam kombinasyonlarının reddedilmesi.

Testler geçici dizinde gerçek SQLite dosyası kullanır ve **gerçek ağa paket göndermez**, kafe PC’lerine bağlanmaz.

### Bu ortamda doğrulananlar

- `pnpm typecheck` — başarılı.
- `pnpm test` — 34 test başarılı.
- `pnpm lint` — başarılı.
- `pnpm build` — başarılı (Vite üretim derlemesi).
- API ve SQLite akışı otomatik testlerde çalıştırıldı.
- POSIX dosya izinleri Linux test ortamında doğrulandı; Windows ACL davranışı doğrulanmadı.

### Bu ortamda doğrulanmayanlar

- `agent/pcc-agent.ps1` gerçek Windows PowerShell’de çalıştırılmadı.
- `Get-NetAdapterStatistics` gerçek ağ kartlarıyla denenmedi.
- Wake-on-LAN gerçek donanımda, BIOS/UEFI ve router ile denenmedi.
- MeshCentral kurulumu/bağlantısı doğrulanmadı.
- Kafe LAN’ı, güvenlik duvarı ve 14 PC’lik eşzamanlı yük denenmedi.
- HTTPS/ters proxy yapılandırması bu depoda yok ve denenmedi.
- Router sayaçlarıyla karşılaştırma yapılmadı.
- Gerçek Steam/Riot istemci güncellemeleri gözlemlenmedi.

---

## Sorun giderme

### “API’ye ulaşılamıyor”

- `pnpm api` çalışıyor mu?
- `PCC_PORT` ile Vite proxy hedefi uyuşuyor mu?
- `pnpm dev` ve `pnpm api` iki ayrı terminalde mi?
- `pnpm dev:all` kullanıyorsanız iki süreç de ayakta mı?

### “Yönetim anahtarı gerekli”

- `.env` içinde `PCC_ADMIN_TOKEN` tanımlı mı?
- Arayüzdeki “Anahtar gir” ile aynı değeri girdiniz mi?
- Anahtar en az 16 karakter mi?

### Ajan 401 döndürüyor

- Token’ı cihaz oluşturma ekranından doğru kopyaladınız mı?
- Token yenilendiyse eski token geçersizdir; ajanı yeni token ile yeniden başlatın.
- `Authorization` başlığında `Bearer ` öneki var mı? Script bunu kendisi ekler.

### Ajan 400 döndürüyor

- Adaptör adı boş veya 128 karakterden uzun olabilir.
- Aynı heartbeat içinde yinelenen adaptör adı olabilir.
- Değerler negatif veya güvenli tam sayı sınırını aşıyor olabilir.
- `PCC_API_URL` uzak hedefte HTTP ise ajan başlamadan reddeder; HTTPS kullanın.

### Cihaz çevrimdışı görünüyor

- `PCC_OFFLINE_AFTER_SECONDS` süresi geçmiş olabilir.
- Ajan çalışmıyor veya API’ye erişemiyor olabilir.
- Windows uyku/hazırda bekleme moduna girmiş olabilir.

### WoL çalışmıyor

- `PCC_ENABLE_WOL=true` mi?
- Cihaz için operatör saha kontrolü (`identity_verified_at`) işaretli mi?
- En az bir heartbeat geldi mi ve hostname kayıtla eşleşiyor mu?
- Cihaz gerçekten çevrimdışı mı? API çevrimiçi cihazı reddeder.
- Yayın adresi doğru alt ağa mı ait? Directed broadcast için `PCC_WOL_SUBNET_CIDR` ve tam eşleşen broadcast gerekir.
- Hedef kablolu ağ kartı mı?
- BIOS/UEFI ve sürücüde magic packet açık mı?
- Windows Hızlı Başlatma kapalı mı?
- API yalnızca paketin gönderildiğini söyler; cihazın açıldığını garanti etmez.

### Veri dizini izni hatası

- POSIX’te mevcut `data` dizini group/other erişimine açıksa uygulama başlamaz. Dizini elle `chmod 700 data` yapın; uygulama başka dosyaları sessizce değiştirmez.
- Windows’ta NTFS ACL’lerini ayrıca kısıtlayın; Node platform izinlerini zorlamaz.

### Veritabanını sıfırlamak istiyorum

API’yi durdurun, `data/pcc.sqlite`, `data/pcc.sqlite-wal` ve `data/pcc.sqlite-shm` dosyalarını yedekleyip silin. API yeniden başladığında boş şema oluşturulur. Bu işlem tüm cihaz kayıtlarını ve token’ları siler.
