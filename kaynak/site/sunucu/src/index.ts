// Kıpır Atölye API (Cloudflare Worker). Bütün uçlar /api/v1 altında. Yayınlanmadı: kurulum README.md.
//
// Herkese açık: GET isler, isler/<id>, isler/<id>/yorumlar, u/<ad>, dosya/<sürüm>, rank/kurallar, oturum
// Giriş: auth/github|google/basla|donus, auth/eposta/kod|dogrula, auth/ad, auth/kayit, auth/cikis
// Üye: isler (POST), isler/<id> (PATCH, DELETE), isler/<id>/surum, yukleme/<belirteç> (PUT), isler/<id>/oy|abone (POST, DELETE),
//      isler/<id>/gonderim, isler/<id>/yorumlar (POST), koleksiyonlar..., u/<ad>/abone, ben/profil, ben/veri, ben (DELETE)
// Herkes (girişsiz de): bildir
// Yönetim (yönetici + Cloudflare Access): yonetim/...
import type { Baglam, Env } from './ortam';
import { Hata, json } from './yardimci';
import { corsBasliklari, csrfDenetle } from './guvenlik';
import * as oturum from './oturum';
import * as isler from './isler';
import * as profil from './profil';
import * as yonetim from './yonetim';
import { XP_KURALLARI, SEVIYELER, ROZETLER, KOZMETIKLER, SINIRLAR } from './rank';

type Isleyici = (c: Baglam) => Promise<Response>;
type Rota = [yontem: string, desen: RegExp, isleyici: Isleyici];

const K = '[a-z0-9]{3,20}'; // kimlik deseni: rastgele (yardimci.ts kimlik(), 10-14) ya da resmî iş kimliği (sarkac, lav)
const r = (s: string) => new RegExp(`^/api/v1${s.replace(/:(\w+)/g, (_, ad) => `(?<${ad}>${ad === 'ad' ? '[a-z0-9-]{1,20}' : ad === 'belirtec' ? '[A-Za-z0-9_.-]{20,600}' : ad === 'hafta' ? '\\d{4}-W\\d{2}' : K})`)}$`);

export const ROTALAR: Rota[] = [
  ['GET', r('/oturum'), oturum.oturumBilgisi],
  ['GET', r('/auth/github/basla'), (c) => oturum.oauthBasla(c, 'github')],
  ['GET', r('/auth/github/donus'), (c) => oturum.oauthDonus(c, 'github')],
  ['GET', r('/auth/google/basla'), (c) => oturum.oauthBasla(c, 'google')],
  ['GET', r('/auth/google/donus'), (c) => oturum.oauthDonus(c, 'google')],
  ['POST', r('/auth/eposta/kod'), oturum.epostaKod],
  ['POST', r('/auth/eposta/dogrula'), oturum.epostaDogrula],
  ['GET', r('/auth/ad'), oturum.adSorgu],
  ['POST', r('/auth/kayit'), oturum.kayit],
  ['POST', r('/auth/cikis'), oturum.cikis],

  ['GET', r('/isler'), isler.isListesi],
  ['POST', r('/isler'), isler.isOlustur],
  ['GET', r('/isler/:id'), isler.isAyrinti],
  ['PATCH', r('/isler/:id'), isler.isDuzenle],
  ['DELETE', r('/isler/:id'), isler.isSil],
  ['POST', r('/isler/:id/surum'), isler.surumEkle],
  ['PUT', r('/yukleme/:belirtec'), isler.dosyaYukle],
  ['GET', r('/dosya/:id'), (c) => isler.dosyaSun(c)],
  ['POST', r('/isler/:id/oy'), (c) => isler.oy(c, true)],
  ['DELETE', r('/isler/:id/oy'), (c) => isler.oy(c, false)],
  ['POST', r('/isler/:id/abone'), (c) => isler.isAbone(c, true)],
  ['DELETE', r('/isler/:id/abone'), (c) => isler.isAbone(c, false)],
  ['POST', r('/isler/:id/gonderim'), isler.gonderim],
  ['GET', r('/isler/:id/yorumlar'), isler.yorumlar],
  ['POST', r('/isler/:id/yorumlar'), isler.yorumYaz],
  ['GET', r('/ben/koleksiyonlar'), isler.koleksiyonlarim],
  ['POST', r('/koleksiyonlar'), isler.koleksiyonAc],
  ['POST', r('/koleksiyonlar/:id/isler'), (c) => isler.koleksiyonaEkle(c, true)],
  ['DELETE', r('/koleksiyonlar/:id/isler/:isId'), (c) => isler.koleksiyonaEkle(c, false)],
  ['POST', r('/bildir'), isler.bildir],

  ['GET', r('/u/:ad'), profil.profilGetir],
  ['POST', r('/u/:ad/abone'), (c) => profil.kullaniciAbone(c, true)],
  ['DELETE', r('/u/:ad/abone'), (c) => profil.kullaniciAbone(c, false)],
  ['PATCH', r('/ben/profil'), profil.profilGuncelle],
  ['GET', r('/ben/veri'), profil.verimiIndir],
  ['DELETE', r('/ben'), profil.hesabimiSil],

  ['GET', r('/rank/kurallar'), async () => json({
    xp: XP_KURALLARI, seviyeler: SEVIYELER, rozetler: ROZETLER.map(({ id, ad, kosul }) => ({ id, ad, kosul })), kozmetik: KOZMETIKLER, sinirlar: SINIRLAR,
  }, 200, { 'Cache-Control': 'public, max-age=3600' })],

  ['GET', r('/yonetim/kuyruk'), yonetim.kuyruk],
  ['GET', r('/yonetim/onizleme/:id'), yonetim.onizleme],
  ['POST', r('/yonetim/is/:id/karar'), yonetim.karar],
  ['GET', r('/yonetim/bildirimler'), yonetim.bildirimler],
  ['POST', r('/yonetim/bildirim/:id/karar'), yonetim.bildirimKarar],
  ['POST', r('/yonetim/kullanici/:id/engelle'), yonetim.kullaniciEngelle],
  ['POST', r('/yonetim/csam'), yonetim.csamBildirimi],
  ['POST', r('/yonetim/kilit/:id/ihbar'), yonetim.ihbarKaydi],
  ['POST', r('/yonetim/tema'), yonetim.temaAyarla],
  ['POST', r('/yonetim/tema/:hafta/secki'), yonetim.temaSecki],
];

export function eslestir(yontem: string, yol: string): { isleyici: Isleyici; p: Record<string, string> } | 'yontem' | null {
  let yolVar = false;
  for (const [y, desen, isleyici] of ROTALAR) {
    const m = desen.exec(yol);
    if (!m) continue;
    yolVar = true;
    if (y === yontem || (yontem === 'HEAD' && y === 'GET')) return { isleyici, p: { ...(m.groups ?? {}) } };
  }
  return yolVar ? 'yontem' : null;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const cors = corsBasliklari(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const ip = req.headers.get('CF-Connecting-IP') ?? '0.0.0.0';
    let benSozu: ReturnType<Baglam['ben']> | null = null;
    const c: Baglam = {
      req, env, ctx, url, ip, p: {},
      ben: () => (benSozu ??= oturum.oturumKullanicisi(env, req)),
    };
    let yanit: Response;
    try {
      const e = eslestir(req.method, url.pathname);
      if (e === null) throw new Hata(404, 'yok', 'Böyle bir adres yok.');
      if (e === 'yontem') throw new Hata(405, 'yontem', 'Bu adres bu yöntemi kabul etmiyor.');
      // OAuth dönüşü sağlayıcıdan GET ile gelir; diğer durum değiştirenler CSRF denetiminden geçer
      csrfDenetle(env, req);
      c.p = e.p;
      yanit = await e.isleyici(c);
    } catch (h) {
      if (h instanceof Hata) {
        yanit = json({ kod: h.kod, hata: h.message }, h.durum);
      } else {
        console.error('[hata]', req.method, url.pathname, h);
        yanit = json({ kod: 'sunucu', hata: 'Bir şey ters gitti, biraz sonra yeniden dene.' }, 500);
      }
    }
    const h = new Headers(yanit.headers);
    for (const [k, v] of Object.entries(cors)) h.set(k, v);
    h.set('X-Content-Type-Options', 'nosniff');
    h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    return new Response(yanit.body, { status: yanit.status, headers: h });
  },

  /** Günlük bakım (wrangler.toml crons): süresi dolanları sil, trafik kaydını 1 yılda temizle */
  async scheduled(_olay: ScheduledController, env: Env): Promise<void> {
    const simdi = new Date();
    const iso = (gunOnce: number) => new Date(simdi.getTime() - gunOnce * 86400000).toISOString();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM traffic_log WHERE at < ?1').bind(iso(365)),
      env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?1').bind(simdi.toISOString()),
      env.DB.prepare('DELETE FROM pending_signups WHERE expires_at < ?1').bind(simdi.toISOString()),
      env.DB.prepare('DELETE FROM email_codes WHERE expires_at < ?1').bind(simdi.toISOString()),
      env.DB.prepare('DELETE FROM rate_counters WHERE window_start < ?1').bind(Math.floor(simdi.getTime() / 1000) - 2 * 86400),
      env.DB.prepare('DELETE FROM blocklist WHERE until IS NOT NULL AND until < ?1').bind(simdi.toISOString()),
    ]);
    // Dosyası hiç gelmeyen taslaklar (1 gün) ve 30 günlük reddedilenler: dosya silinir (yasal saklamadakiler hariç)
    await env.DB.prepare(`UPDATE versions SET state = 'kaldirildi' WHERE state = 'beklemede' AND created_at < ?1`).bind(iso(1)).run();
    await env.DB.prepare(`UPDATE works SET state = 'kaldirildi' WHERE state = 'beklemede' AND created_at < ?1`).bind(iso(1)).run();
    const { results } = await env.DB.prepare(
      `SELECT id, r2_key FROM versions WHERE state = 'ret' AND r2_key IS NOT NULL AND created_at < ?1
       AND id NOT IN (SELECT version_id FROM legal_holds) LIMIT 500`,
    ).bind(iso(30)).all<{ id: string; r2_key: string }>();
    if (results.length) {
      await env.DOSYALAR.delete(results.map((r) => r.r2_key));
      await env.DB.batch(results.map((r) => env.DB.prepare('UPDATE versions SET r2_key = NULL WHERE id = ?1').bind(r.id)));
    }
  },
} satisfies ExportedHandler<Env>;
