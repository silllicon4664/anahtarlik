# Kıpır Atölye sunucusu

Atölye'nin (topluluk sayfaları, `site/web/src/pages/atolye/`) arka ucu: **Cloudflare Worker + D1 (veritabanı) + R2 (dosyalar)**.

**Durum: YAYINLANMADI.** Hesap açılmadı, hiçbir yere yüklenmedi. Kod derleniyor ve yerelde (Miniflare, `wrangler dev --local`)
uçtan uca denendi; gerçek Cloudflare'de hiç çalışmadı.

## Ne yapar

| Konu | Nasıl |
|---|---|
| Giriş | GitHub ya da Google OAuth, e-postaya 6 haneli kod. İlk girişte takma ad + KVKK aydınlatma onayı + yaş (16+ ya da veli izni). |
| Oturum | 32 baytlık rastgele belirteç, HttpOnly + Secure + SameSite=Lax çerez; veritabanında yalnız SHA-256 özeti. 30 gün. |
| İşler | Resim, GIF, saat kadranı, oyun önerisi. Durumlar: `beklemede → taraniyor → inceleme → yayinda / ret` (+ `kaldirildi`, `kilitli`). Kurallar `src/durum.ts`. |
| Yükleme | Sunucu 15 dakikalık **imzalı** yükleme adresi verir; dosya Worker'dan geçip **özel** R2 kovasına yazılır. Boyut ve dosyanın ilk baytları (gerçek türü) denetlenir. |
| Denetim | Yüklenen her şey otomatik taramadan (Sightengine, anahtar varsa) sonra **her durumda** insan kuyruğuna düşer. Hiçbir yol yönetici onayı olmadan yayına çıkmaz (testli). |
| Oy, abone, koleksiyon, yorum, Kıpır'a gönderim | Bir kişi bir işe bir oy; kendi işine oy yok; günlük sınırlar. |
| Rank | XP, seviye, rozet, profil süsleri: `src/rank.ts` (site `/rank/` sayfası da aynı dosyayı okur). Para ve ödül yok. |
| Bildirim | Girişsiz de bildirilebilir. Bildirilen iş incelenene kadar gizlenir. Çocuk istismarı şüphesi: en üst öncelik, önizleme kapalı, yöneticiye acil e-posta. |
| CSAM prosedürü | `src/tarama.ts` `kilitle()`: dosya silinmez (delil), açılmaz; kayıt (`legal_holds`), yükleyen hesap + IP + dosya özeti engellenir, ihbar insan tarafından yapılıp kayda geçer. Kaynak: `arastirma/topluluk-denetim-ve-hukuk.md` 3.1. |
| Trafik kaydı (5651) | Her durum değiştiren işlem: zaman, IP, kullanıcı, işlem, hedef, cihaz; hash zinciri. **1 yıl** sonra günlük cron siler. Hesap silinse de yasal süre dolana kadar kalır. |
| KVKK | `GET /api/v1/ben/veri` (hakkında tutulan her şey, JSON), `DELETE /api/v1/ben` (`{"onay":"SİL"}`: hesap ve içerik silinir). |
| Hız sınırı | D1 sayaçları (IP ve kullanıcı başına, uç başına). |
| Yönetim | `/api/v1/yonetim/...` uçları: oturumda `yonetici` rolü **ve** Cloudflare Access (iki aşamalı giriş). Yönetim sayfası henüz yok. |

## Senin oluşturman gerekenler (sırayla)

1. **Alan adı** (ör. `kipir.app`). Şart, çünkü:
   - Oturum çerezi site ile API aynı kayıtlı alan adında olunca çalışır (`kipir.app` + `api.kipir.app`). `github.io` + `workers.dev` ikilisinde tarayıcılar çerezi üçüncü taraf sayıp engeller.
   - Cloudflare CSAM Scanning Tool yalnız özel alan adından sunulan içeriği tarar.
2. **Cloudflare hesabı** (ücretsiz plan yeter: Workers günde 100 bin istek, D1, R2). Alan adını Cloudflare'e bağla.
3. **D1 veritabanı ve R2 kovası** (aşağıdaki komutlar). R2 kovasında herkese açık erişimi **açma**.
4. **GitHub OAuth uygulaması**: GitHub > Settings > Developer settings > OAuth Apps > New.
   - Homepage URL: `https://kipir.app`
   - Authorization callback URL: `https://api.kipir.app/api/v1/auth/github/donus`
5. İsteğe bağlı:
   - **Google OAuth istemcisi** (Google Cloud Console > Credentials > OAuth client, Web). Yönlendirme: `https://api.kipir.app/api/v1/auth/google/donus`
   - **Resend** hesabı + alan adı doğrulaması (e-posta koduyla giriş için). Yoksa e-posta girişi kapalı kalır, GitHub/Google çalışır.
   - **Sightengine** hesabı (ücretsiz ayda 2000 işlem). Yoksa tarama atlanır, her şey yalnız insan incelemesinden geçer.
6. **Cloudflare Zero Trust > Access**: `api.kipir.app/api/v1/yonetim/*` için bir uygulama, yalnız senin e-postan. Takım alan adını ve uygulamanın AUD etiketini not et.
7. **Hukukçu görüşü** ve künye: yüklemeyi açmadan önce (`arastirma/topluluk-denetim-ve-hukuk.md` bölüm 5).

## Kurulum

Komutlar `site/sunucu/` içinde. `npx wrangler login` tarayıcıda Cloudflare hesabını ister.

```sh
npm install
export WRANGLER_SEND_METRICS=false          # wrangler'ın anonim telemetrisini kapat
npx wrangler login
npx wrangler d1 create kipir-atolye         # çıktıdaki database_id'yi wrangler.toml'a yaz
npx wrangler r2 bucket create kipir-atolye-dosyalar
```

`wrangler.toml` içindeki `<alan-adi>` yerlerini doldur (ör. `kipir.app`). `seed.sql` içinde de `<alan-adi>` var.

```sh
npx wrangler d1 execute kipir-atolye --remote --file=schema.sql
npx wrangler d1 execute kipir-atolye --remote --file=seed.sql      # resmî hesap, rozetler, 6 resmî iş

# Gizli değerler (her biri sorar, yapıştır)
openssl rand -base64 48 | npx wrangler secret put OTURUM_GIZLI
npx wrangler secret put GITHUB_ID
npx wrangler secret put GITHUB_GIZLI
npx wrangler secret put ACCESS_TAKIM        # ör. kipir.cloudflareaccess.com
npx wrangler secret put ACCESS_AUD
npx wrangler secret put YONETIM_EPOSTA
# isteğe bağlı: GOOGLE_ID, GOOGLE_GIZLI, RESEND_ANAHTAR, EPOSTA_KIMDEN, SIGHTENGINE_KULLANICI, SIGHTENGINE_GIZLI

npx tsc --noEmit && npx vitest run         # önce denetim
npx wrangler deploy --env=""
```

Kendini yönetici yap (bir kez, önce siteden hesap aç):

```sh
npx wrangler d1 execute kipir-atolye --remote --command "UPDATE users SET role='yonetici' WHERE handle='<takma-adin>'"
```

### Siteyi sunucuya bağlama

Site derlenirken `PUBLIC_API` verilirse Atölye sayfaları sunucuyu kullanır, verilmezse bugünkü gibi yalnız resmî işleri gösterir:

```sh
cd ../web
PUBLIC_API=https://api.kipir.app SITE=https://kipir.app npx astro build
```

`PUBLIC_API` ayarlıyken "Atölye açılıyor" duyurusu kendiliğinden kalkar.

## Yerel deneme (hesapsız)

```sh
cp .dev.vars.ornek .dev.vars
npx wrangler d1 execute kipir-atolye-gelistirme --local --env gelistirme --file=schema.sql
npx wrangler d1 execute kipir-atolye-gelistirme --local --env gelistirme --file=seed.sql
npx wrangler dev --env gelistirme --port 8787 --local
# başka terminalde: cd ../web && PUBLIC_API=http://127.0.0.1:8787 npm run dev
```

Geliştirme ortamında e-posta kodu günlüğe yazılır, Access denetimi atlanır (`ORTAM=gelistirme`).

## Uçlar (`/api/v1`)

| Yöntem | Adres | Kim |
|---|---|---|
| GET | `/oturum` | herkes |
| GET | `/auth/github/basla`, `/auth/github/donus`, `/auth/google/...` | herkes |
| POST | `/auth/eposta/kod`, `/auth/eposta/dogrula`, `/auth/kayit`, `/auth/cikis`; GET `/auth/ad?ad=` | herkes |
| GET | `/isler?sekme=populer\|yeni\|gonderilen\|takip&tur=&etiket=&q=&aralik=tum\|ay\|hafta&imlec=` | herkes (`takip`: üye) |
| POST | `/isler` (yeni iş + yükleme adresi), `/isler/<id>/surum` | üye |
| PUT | `/yukleme/<imzalı belirteç>` | yükleyen üye |
| GET | `/isler/<id>`, `/isler/<id>/yorumlar`, `/dosya/<sürüm>`, `/u/<ad>`, `/rank/kurallar` | herkes |
| PATCH, DELETE | `/isler/<id>` | sahibi |
| POST, DELETE | `/isler/<id>/oy`, `/isler/<id>/abone`, `/u/<ad>/abone` | üye |
| POST | `/isler/<id>/gonderim` (Kıpır uygulaması bildirir), `/isler/<id>/yorumlar` | üye |
| GET, POST, DELETE | `/ben/koleksiyonlar`, `/koleksiyonlar`, `/koleksiyonlar/<id>/isler[/<işId>]` | üye |
| PATCH | `/ben/profil` (yalnız açılmış süsler) | üye |
| GET, DELETE | `/ben/veri`, `/ben` (KVKK) | üye |
| POST | `/bildir` | herkes |
| GET, POST | `/yonetim/kuyruk`, `/yonetim/onizleme/<sürüm>`, `/yonetim/is/<id>/karar`, `/yonetim/bildirimler`, `/yonetim/bildirim/<id>/karar`, `/yonetim/kullanici/<id>/engelle`, `/yonetim/csam`, `/yonetim/kilit/<sürüm>/ihbar`, `/yonetim/tema`, `/yonetim/tema/<hafta>/secki` | yönetici + Access |

Güvenlik: durum değiştiren her istek `X-Kipir: 1` başlığı ister (başka siteden düz form gönderilemez) ve `Origin` varsa site kökeni olmalı. CORS yalnız `SITE_ADRESI`.

## Dosyalar

| Dosya | İçerik |
|---|---|
| `schema.sql` | 27 tablo + dizinler (users, oauth_accounts, sessions, works, versions, tags, votes, subscriptions, collections, comments, reports, moderation_queue, xp_events, badges, profile_settings, sends, legal_holds, blocklist, traffic_log, ...) |
| `seed.sql` | Resmî hesap (`kipir`, rank dışı), rozet kataloğu, uygulamada hazır 6 resmî iş |
| `src/index.ts` | Yönlendirici, CORS, hata biçimi, günlük cron |
| `src/oturum.ts` | OAuth, e-posta kodu, kayıt, oturum |
| `src/isler.ts` | İşler, yükleme, dosya sunumu, oy, abone, gönderim, yorum, koleksiyon, bildirim |
| `src/profil.ts` | Profil, KVKK indir/sil |
| `src/yonetim.ts` | İnceleme kararları, bildirimler, engel, CSAM, tema |
| `src/tarama.ts` | Tarama kancası (Sightengine), CSAM kilidi |
| `src/guvenlik.ts` | CSRF, hız sınırı, trafik kaydı, engel listesi, Access JWT doğrulama |
| `src/rank.ts`, `src/durum.ts`, `src/kurallar.ts`, `src/avatar.ts` | Saf kurallar (site de içe aktarır), `test/` ile sınanır |

## Denetim

```sh
npx tsc --noEmit     # tip denetimi
npx vitest run       # 47 test: XP/tavan/seviye/rozet/kozmetik, durum makinesi, imza, dosya türü, rotalar
npx wrangler deploy --dry-run --outdir /tmp/cikti   # paketleme (yüklemez)
```

## Bilinen sınırlar (dürüst liste)

- **Gerçek Cloudflare'de hiç çalışmadı.** Yerelde (Miniflare) denenenler: kayıt (e-posta kodu), yanlış kod, KVKK onaysız kayıt reddi,
  iş oluşturma, sahte dosya (HTML) reddi, büyük dosya reddi, başkasının yükleme adresi reddi, tarama atlanınca inceleme kuyruğu,
  onay sonrası yayın + 25 XP + rozetler, kendi işine oy reddi, genç hesabın oyu XP saydırmaz, abone/takip listesi, yorum,
  girişsiz bildirim ile gizleme ve geri açma, CSAM kilidi (dosya 451, hesap kapanır, aynı dosyayı başkası yükleyince kendiliğinden kilit),
  KVKK indir/sil (trafik kaydı kalır, hash zinciri kırılmadı), günlük cron. GitHub/Google girişi ve Resend/Sightengine **denenmedi** (hesap yok).
- Sightengine yanıt alanları belgeden doğrulanmadı `[VARSAYIM]` (`sightenginePuani`).
- Worker'da görüntü çözücü yok: GIF'in 8 karesini ayrı taramak ve pHash için wasm çözücü gerekir. Şimdilik dosyanın tamamı taranır,
  parmak izi tam SHA-256 (aynı dosyayı yakalar, değiştirilmişini yakalamaz).
- SQLite `lower()` yalnız ASCII küçültür: aramada büyük Türkçe harfler (İ, Ş, Ğ) tam eşleşmeyebilir.
- Trafik kaydının hash zinciri eşzamanlı yazımda dallanabilir (kayıp olmaz, sıra belirsizleşir).
- D1'de yabancı anahtarlar açık varsayıldı (silmede `ON DELETE CASCADE`) `[VARSAYIM]`; ilk kurulumda bir deneme hesabını silip kontrol et.
- Yönetim arayüzü yok (uçlar hazır). Kuyruktaki önizleme arayüzde varsayılan bulanık gösterilmeli.
- Kıpır uygulaması henüz girişi ve `/isler/<id>/gonderim` bildirimini bilmiyor; gönderim sayıları uygulama güncellenince dolar.
- Site metinleri: alt bilgi "çerez yok" diyor, giriş açılınca zorunlu oturum çerezi olacak; `/gizlilik` buna göre güncellenmeli.
