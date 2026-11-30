// Giriş: GitHub / Google OAuth, e-posta kodu; ilk girişte kayıt adımı (takma ad + KVKK aydınlatma + yaş).
// Oturum: 32 baytlık belirteç HttpOnly çerezde, D1'de yalnız SHA-256 özeti. 30 gün.
import type { Baglam, Env, Kullanici } from './ortam';
import {
  hata, json, govde, belirtec, sha256, hmac, imzala, imzaCoz, altiHane, cerez, cerezOku, simdi, sonra, kimlik, esit,
} from './yardimci';
import { hizSiniri, kaydet, engelliMi } from './guvenlik';
import { epostaGonder } from './eposta';
import { TAKMA_AD, AYRILMIS_ADLAR } from './kurallar';

const OTURUM_CEREZ = 'kp_oturum';
const KAYIT_CEREZ = 'kp_kayit';
const DURUM_CEREZ = 'kp_durum';
const OTURUM_SN = 30 * 24 * 3600;
const KAYIT_SN = 15 * 60;
const KOD_SN = 10 * 60;
const KURUCU_SAYISI = 50;

// ---------- Oturum ----------

export async function oturumKullanicisi(env: Env, req: Request): Promise<Kullanici | null> {
  const b = cerezOku(req, OTURUM_CEREZ);
  if (!b || b.length > 100) return null;
  const k = await env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ?1 AND s.expires_at > ?2`,
  ).bind(await sha256(b), simdi()).first<Kullanici>();
  if (!k || k.banned) return null;
  return k;
}

async function oturumAc(env: Env, kullaniciId: string): Promise<string> {
  // Kurucu/yönetici: doğrulanmış e-postası YONETICI_EPOSTA listesindeyse rolü her girişte yönetici yapılır.
  const liste = (env.YONETICI_EPOSTA || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (liste.length) {
    await env.DB.prepare(
      `UPDATE users SET role = 'yonetici' WHERE id = ?1 AND email_verified = 1 AND lower(email) IN (${liste.map((_, i) => `?${i + 2}`).join(',')})`,
    ).bind(kullaniciId, ...liste).run();
  }
  const b = belirtec();
  await env.DB.prepare('INSERT INTO sessions (id_hash, user_id, expires_at) VALUES (?1, ?2, ?3)')
    .bind(await sha256(b), kullaniciId, sonra(OTURUM_SN)).run();
  return cerez(OTURUM_CEREZ, b, OTURUM_SN, env.CEREZ_ALANI);
}

export async function cikis(c: Baglam): Promise<Response> {
  const b = cerezOku(c.req, OTURUM_CEREZ);
  if (b) await c.env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?1').bind(await sha256(b)).run();
  return json({ ok: true }, 200, { 'Set-Cookie': cerez(OTURUM_CEREZ, '', 0, c.env.CEREZ_ALANI) });
}

export async function oturumBilgisi(c: Baglam): Promise<Response> {
  const ben = await c.ben();
  if (!ben) return json({ kullanici: null });
  const p = await c.env.DB.prepare('SELECT avatar, palette FROM profile_settings WHERE user_id = ?1').bind(ben.id)
    .first<{ avatar: string; palette: string }>();
  const { seviyeBul } = await import('./rank');
  return json({
    kullanici: {
      id: ben.id, ad: ben.handle, gorunen: ben.display_name, avatar: p?.avatar ?? '', palet: JSON.parse(p?.palette ?? '[]'),
      seviye: seviyeBul(ben.xp).seviye.no, xp: ben.xp, rol: ben.role === 'yonetici' ? 'yonetici' : 'uye',
    },
  });
}

// ---------- Dönüş adresi (açık yönlendirme yok) ----------

function guvenliDonus(env: Env, ham: string | null): string {
  if (ham && ham.startsWith('/') && !ham.startsWith('//') && !ham.includes('\\') && ham.length < 300) return env.SITE_ADRESI + ham;
  return `${env.SITE_ADRESI}/atolye/`;
}

// ---------- OAuth ----------

type Saglayici = 'github' | 'google';

const OAUTH = {
  github: {
    yetki: 'https://github.com/login/oauth/authorize',
    belirtec: 'https://github.com/login/oauth/access_token',
    kapsam: 'read:user user:email',
  },
  google: {
    yetki: 'https://accounts.google.com/o/oauth2/v2/auth',
    belirtec: 'https://oauth2.googleapis.com/token',
    kapsam: 'openid email',
  },
} as const;

function istemci(env: Env, s: Saglayici): { id: string; gizli: string } {
  const id = s === 'github' ? env.GITHUB_ID : env.GOOGLE_ID;
  const gizli = s === 'github' ? env.GITHUB_GIZLI : env.GOOGLE_GIZLI;
  if (!id || !gizli) throw hata(503, 'saglayici', 'Bu giriş yolu henüz açık değil.');
  return { id, gizli };
}

export async function oauthBasla(c: Baglam, s: Saglayici): Promise<Response> {
  const { id } = istemci(c.env, s);
  await hizSiniri(c.env, `oauth:${c.ip}`, 30, 3600);
  const nonce = belirtec();
  const durum = await imzala(c.env.OTURUM_GIZLI, 'oauth', { s, n: await sha256(nonce), d: c.url.searchParams.get('donus') ?? '' }, 600);
  const q = new URLSearchParams({
    client_id: id,
    redirect_uri: `${c.env.API_ADRESI}/api/v1/auth/${s}/donus`,
    scope: OAUTH[s].kapsam,
    state: durum,
    response_type: 'code',
  });
  if (s === 'github') q.set('allow_signup', 'true');
  if (s === 'google') q.set('prompt', 'select_account');
  return new Response(null, {
    status: 302,
    headers: { Location: `${OAUTH[s].yetki}?${q}`, 'Set-Cookie': cerez(DURUM_CEREZ, nonce, 600, undefined) },
  });
}

interface OAuthKimlik { saglayiciId: string; eposta: string | null; dogrulanmis: boolean; onerilenAd: string | null }

async function kimlikAl(env: Env, s: Saglayici, kod: string): Promise<OAuthKimlik> {
  const { id, gizli } = istemci(env, s);
  const tokenYanit = await fetch(OAUTH[s].belirtec, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: id, client_secret: gizli, code: kod, grant_type: 'authorization_code',
      redirect_uri: `${env.API_ADRESI}/api/v1/auth/${s}/donus`,
    }),
  });
  const t = (await tokenYanit.json().catch(() => ({}))) as { access_token?: string };
  if (!t.access_token) throw hata(400, 'oauth', 'Giriş tamamlanamadı.');
  const yetki = { Authorization: `Bearer ${t.access_token}`, 'User-Agent': 'kipir-atolye', Accept: 'application/json' };
  if (s === 'github') {
    const u = (await (await fetch('https://api.github.com/user', { headers: yetki })).json()) as { id: number; login: string };
    const e = (await (await fetch('https://api.github.com/user/emails', { headers: yetki })).json().catch(() => [])) as
      { email: string; primary: boolean; verified: boolean }[];
    const birincil = Array.isArray(e) ? e.find((x) => x.primary && x.verified) : undefined;
    return { saglayiciId: String(u.id), eposta: birincil?.email ?? null, dogrulanmis: !!birincil, onerilenAd: u.login ?? null };
  }
  const u = (await (await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: yetki })).json()) as
    { sub: string; email?: string; email_verified?: boolean };
  return { saglayiciId: u.sub, eposta: u.email ?? null, dogrulanmis: !!u.email_verified, onerilenAd: null };
}

export async function oauthDonus(c: Baglam, s: Saglayici): Promise<Response> {
  const hataAdresi = `${c.env.SITE_ADRESI}/giris/?hata=1`;
  const kod = c.url.searchParams.get('code');
  const durumHam = c.url.searchParams.get('state') ?? '';
  const nonce = cerezOku(c.req, DURUM_CEREZ);
  const d = await imzaCoz<{ s: string; n: string; d: string }>(c.env.OTURUM_GIZLI, 'oauth', durumHam);
  if (!kod || !d || d.s !== s || !nonce || !esit(d.n, await sha256(nonce))) return Response.redirect(hataAdresi, 302);

  let k: OAuthKimlik;
  try {
    k = await kimlikAl(c.env, s, kod);
  } catch {
    return Response.redirect(hataAdresi, 302);
  }
  const silDurum = cerez(DURUM_CEREZ, '', 0);
  const mevcut = await c.env.DB.prepare('SELECT user_id FROM oauth_accounts WHERE provider = ?1 AND provider_user_id = ?2')
    .bind(s, k.saglayiciId).first<{ user_id: string }>();
  if (mevcut) {
    const h = new Headers({ Location: guvenliDonus(c.env, d.d) });
    h.append('Set-Cookie', await oturumAc(c.env, mevcut.user_id));
    h.append('Set-Cookie', silDurum);
    await kaydet(c, 'giris', s, mevcut.user_id);
    return new Response(null, { status: 302, headers: h });
  }
  // Yeni: kayıt adımına (takma ad, KVKK, yaş). Kimlik bilgisi kısa ömürlü sunucu kaydında, tarayıcıda yalnız belirteç.
  const b = belirtec();
  await c.env.DB.prepare(
    `INSERT INTO pending_signups (id_hash, provider, provider_user_id, email, email_verified, suggested_handle, expires_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
  ).bind(await sha256(b), s, k.saglayiciId, k.dogrulanmis ? k.eposta?.toLowerCase() ?? null : null, k.dogrulanmis ? 1 : 0, k.onerilenAd, sonra(KAYIT_SN)).run();
  const h = new Headers({ Location: `${c.env.SITE_ADRESI}/giris/?adim=kayit&donus=${encodeURIComponent(d.d || '/atolye/')}` });
  h.append('Set-Cookie', cerez(KAYIT_CEREZ, b, KAYIT_SN, c.env.CEREZ_ALANI));
  h.append('Set-Cookie', silDurum);
  return new Response(null, { status: 302, headers: h });
}

// ---------- E-posta kodu ----------

const EPOSTA_DESEN = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

export async function epostaKod(c: Baglam): Promise<Response> {
  const g = await govde<{ eposta?: string }>(c.req);
  const eposta = String(g.eposta ?? '').trim().toLowerCase();
  if (!EPOSTA_DESEN.test(eposta)) throw hata(400, 'eposta', 'Geçerli bir e-posta adresi yaz.');
  if (await engelliMi(c.env, 'ip', c.ip)) throw hata(403, 'engel', 'Bu bağlantıdan giriş kapalı.');
  await hizSiniri(c.env, `kod-ip:${c.ip}`, 10, 3600);
  await hizSiniri(c.env, `kod-eposta:${await sha256(eposta)}`, 3, 3600, 'Bu adrese çok kod gitti, bir saat sonra dene.');
  const kod = altiHane();
  await c.env.DB.prepare(
    `INSERT INTO email_codes (email, code_hash, attempts, expires_at) VALUES (?1, ?2, 0, ?3)
     ON CONFLICT (email) DO UPDATE SET code_hash = excluded.code_hash, attempts = 0, expires_at = excluded.expires_at, created_at = excluded.created_at`,
  ).bind(eposta, await hmac(c.env.OTURUM_GIZLI, `kod|${eposta}|${kod}`), sonra(KOD_SN)).run();
  await epostaGonder(c.env, eposta, `Kıpır Atölye giriş kodun: ${kod}`,
    `Kodun: ${kod}\n\n10 dakika geçerli. Bu isteği sen yapmadıysan bu e-postayı yok say; hesabına kimse giremez.\n\nKıpır Atölye`);
  return json({ ok: true });
}

export async function epostaDogrula(c: Baglam): Promise<Response> {
  const g = await govde<{ eposta?: string; kod?: string }>(c.req);
  const eposta = String(g.eposta ?? '').trim().toLowerCase();
  const kod = String(g.kod ?? '').trim();
  await hizSiniri(c.env, `dogrula-ip:${c.ip}`, 30, 3600);
  const satir = await c.env.DB.prepare('SELECT code_hash, attempts, expires_at FROM email_codes WHERE email = ?1').bind(eposta)
    .first<{ code_hash: string; attempts: number; expires_at: string }>();
  if (!satir || satir.expires_at < simdi() || satir.attempts >= 5) throw hata(400, 'kod', 'Kodun süresi doldu. Yeni kod iste.');
  const beklenen = await hmac(c.env.OTURUM_GIZLI, `kod|${eposta}|${kod}`);
  if (!/^\d{6}$/.test(kod) || !esit(beklenen, satir.code_hash)) {
    await c.env.DB.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE email = ?1').bind(eposta).run();
    throw hata(400, 'kod', 'Kod tutmadı. Yeniden dene.');
  }
  await c.env.DB.prepare('DELETE FROM email_codes WHERE email = ?1').bind(eposta).run();
  const k = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?1 AND banned = 0').bind(eposta).first<{ id: string }>();
  if (k) {
    await c.env.DB.prepare('UPDATE users SET email_verified = 1 WHERE id = ?1').bind(k.id).run();
    await kaydet(c, 'giris', 'eposta', k.id);
    return json({ durum: 'giris' }, 200, { 'Set-Cookie': await oturumAc(c.env, k.id) });
  }
  const b = belirtec();
  await c.env.DB.prepare(
    `INSERT INTO pending_signups (id_hash, provider, provider_user_id, email, email_verified, expires_at) VALUES (?1, 'eposta', ?2, ?2, 1, ?3)`,
  ).bind(await sha256(b), eposta, sonra(KAYIT_SN)).run();
  return json({ durum: 'kayit' }, 200, { 'Set-Cookie': cerez(KAYIT_CEREZ, b, KAYIT_SN, c.env.CEREZ_ALANI) });
}

// ---------- Kayıt ----------

export async function adUygunMu(env: Env, ad: string): Promise<string | null> {
  if (ad.length < TAKMA_AD.enAz || ad.length > TAKMA_AD.enCok || !TAKMA_AD.desen.test(ad)) {
    return `${TAKMA_AD.enAz}-${TAKMA_AD.enCok} karakter: küçük harf, rakam, tire.`;
  }
  if ((AYRILMIS_ADLAR as readonly string[]).includes(ad)) return 'Bu ad ayrılmış.';
  const v = await env.DB.prepare('SELECT 1 FROM users WHERE handle = ?1').bind(ad).first();
  return v ? `@${ad} alınmış.` : null;
}

export async function adSorgu(c: Baglam): Promise<Response> {
  await hizSiniri(c.env, `ad:${c.ip}`, 120, 3600);
  const ad = (c.url.searchParams.get('ad') ?? '').toLowerCase();
  const neden = await adUygunMu(c.env, ad);
  return json({ bos: neden === null, neden: neden ?? undefined });
}

export async function kayit(c: Baglam): Promise<Response> {
  const b = cerezOku(c.req, KAYIT_CEREZ);
  if (!b) throw hata(400, 'kayit', 'Kayıt süresi doldu, yeniden giriş yap.');
  const bekleyen = await c.env.DB.prepare('SELECT * FROM pending_signups WHERE id_hash = ?1 AND expires_at > ?2')
    .bind(await sha256(b), simdi())
    .first<{ id_hash: string; provider: string; provider_user_id: string; email: string | null; email_verified: number }>();
  if (!bekleyen) throw hata(400, 'kayit', 'Kayıt süresi doldu, yeniden giriş yap.');
  const g = await govde<{ ad?: string; kvkk?: boolean; yas?: string }>(c.req);
  const ad = String(g.ad ?? '').toLowerCase();
  if (g.kvkk !== true) throw hata(400, 'kvkk', 'Aydınlatma metnini onaylaman gerekiyor.');
  if (g.yas !== '16+' && g.yas !== 'veli') throw hata(400, 'yas', 'Yaşını seç.');
  const sorun = await adUygunMu(c.env, ad);
  if (sorun) throw hata(400, 'ad', sorun);
  await hizSiniri(c.env, `kayit:${c.ip}`, 5, 86400, 'Bu bağlantıdan bugün yeterince hesap açıldı.');

  const id = kimlik(14);
  const sayi = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE official = 0').first<{ n: number }>();
  const { uretAvatar } = await import('./avatar');
  const a = uretAvatar(ad);
  const ifadeler = [
    c.env.DB.prepare(
      `INSERT INTO users (id, handle, display_name, email, email_verified, age_band, kvkk_ack_at, founder) VALUES (?1, ?2, ?2, ?3, ?4, ?5, ?6, ?7)`,
    ).bind(id, ad, bekleyen.email, bekleyen.email_verified, g.yas, simdi(), (sayi?.n ?? 0) < KURUCU_SAYISI ? 1 : 0),
    c.env.DB.prepare('INSERT INTO profile_settings (user_id, avatar, palette) VALUES (?1, ?2, ?3)').bind(id, a.avatar, JSON.stringify(a.palet)),
    c.env.DB.prepare('DELETE FROM pending_signups WHERE id_hash = ?1').bind(bekleyen.id_hash),
  ];
  if (bekleyen.provider !== 'eposta') {
    ifadeler.push(c.env.DB.prepare('INSERT INTO oauth_accounts (provider, provider_user_id, user_id) VALUES (?1, ?2, ?3)')
      .bind(bekleyen.provider, bekleyen.provider_user_id, id));
  }
  try {
    await c.env.DB.batch(ifadeler);
  } catch {
    throw hata(409, 'ad', 'Bu ad ya da e-posta başka bir hesapta.');
  }
  if (sayi && sayi.n < KURUCU_SAYISI) {
    const { rozetleriGuncelle } = await import('./xp');
    await rozetleriGuncelle(c.env, id);
  }
  await kaydet(c, 'kayit', bekleyen.provider, id);
  const h = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  h.append('Set-Cookie', await oturumAc(c.env, id));
  h.append('Set-Cookie', cerez(KAYIT_CEREZ, '', 0, c.env.CEREZ_ALANI));
  return new Response(JSON.stringify({ kullanici: { id, ad } }), { status: 200, headers: h });
}
