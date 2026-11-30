// CORS, CSRF, hız sınırı, trafik kaydı (5651, 1 yıl, hash zinciri), engel listesi, Cloudflare Access (yönetim).
import type { Baglam, Env, Kullanici } from './ortam';
import { hata, sha256, simdi, b64urlCoz } from './yardimci';

// ---------- CORS ----------

export function corsBasliklari(env: Env, req: Request): Record<string, string> {
  const koken = req.headers.get('Origin');
  if (!koken || koken !== env.SITE_ADRESI) return {};
  return {
    'Access-Control-Allow-Origin': koken,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Kipir',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

/**
 * Durum değiştiren her istek: X-Kipir başlığı (başka site düz formla gönderemez, ön uçuş ister) ve
 * Origin varsa site kökeni. Çerez SameSite=Lax zaten çapraz site POST'ta gitmez; bu ikinci kat.
 */
export function csrfDenetle(env: Env, req: Request) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return;
  if (req.headers.get('X-Kipir') !== '1') throw hata(403, 'csrf', 'İstek reddedildi.');
  const koken = req.headers.get('Origin');
  if (koken && koken !== env.SITE_ADRESI && koken !== env.API_ADRESI) throw hata(403, 'csrf', 'İstek reddedildi.');
}

// ---------- Hız sınırı (D1, sabit pencere) ----------

/**
 * `anahtar` için `pencereSn` içinde en çok `adet` istek. Aşılırsa 429.
 * D1 tek yazıcılı; sayaç UPSERT + RETURNING ile atomik.
 */
export async function hizSiniri(env: Env, anahtar: string, adet: number, pencereSn: number, mesaj = 'Biraz yavaşla, sonra yeniden dene.') {
  const pencere = Math.floor(Date.now() / 1000 / pencereSn) * pencereSn;
  const r = await env.DB.prepare(
    `INSERT INTO rate_counters (key, window_start, count) VALUES (?1, ?2, 1)
     ON CONFLICT (key, window_start) DO UPDATE SET count = count + 1 RETURNING count`,
  ).bind(anahtar, pencere).first<{ count: number }>();
  if ((r?.count ?? 0) > adet) throw hata(429, 'hiz', mesaj);
}

// ---------- Engel listesi ----------

export async function engelliMi(env: Env, tur: 'ip' | 'cihaz' | 'sha256' | 'kullanici', deger: string): Promise<string | null> {
  const r = await env.DB.prepare(
    `SELECT reason FROM blocklist WHERE kind = ?1 AND value = ?2 AND (until IS NULL OR until > ?3)`,
  ).bind(tur, deger, simdi()).first<{ reason: string }>();
  return r?.reason ?? null;
}

export async function engelle(env: Env, tur: 'ip' | 'cihaz' | 'sha256' | 'kullanici', deger: string, neden: string, bitis: string | null = null) {
  await env.DB.prepare(
    `INSERT INTO blocklist (kind, value, reason, until) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (kind, value) DO UPDATE SET reason = excluded.reason, until = excluded.until`,
  ).bind(tur, deger, neden, bitis).run();
}

// ---------- Trafik kaydı ----------

/**
 * 5651 md. 5 için: zaman, IP, işlem, içerik, cihaz. 1 yıl sonra cron siler.
 * Hash zinciri: her satır önceki satırın özetini taşır; eşzamanlı yazımda zincir dallanabilir (kayıp değil, sıra belirsizliği).
 */
export async function kaydet(c: Pick<Baglam, 'env' | 'ip' | 'req'>, islem: string, hedef: string | null, kullaniciId: string | null) {
  const at = simdi();
  const cihaz = c.req.headers.get('X-Kipir-Cihaz')?.slice(0, 64) ?? null;
  const onceki = await c.env.DB.prepare('SELECT hash FROM traffic_log ORDER BY id DESC LIMIT 1').first<{ hash: string }>();
  const prev = onceki?.hash ?? '';
  const hash = await sha256([prev, at, c.ip, kullaniciId ?? '', islem, hedef ?? '', cihaz ?? ''].join('|'));
  await c.env.DB.prepare(
    'INSERT INTO traffic_log (at, ip, user_id, action, target, device, prev_hash, hash) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)',
  ).bind(at, c.ip, kullaniciId, islem, hedef, cihaz, prev || null, hash).run();
}

// ---------- Yönetim: Cloudflare Access JWT ----------

interface Jwk { kid: string; kty: string; n: string; e: string; alg?: string }
let anahtarOnbellek: { zaman: number; anahtarlar: Jwk[] } | null = null;

async function accessAnahtarlari(takim: string): Promise<Jwk[]> {
  if (anahtarOnbellek && Date.now() - anahtarOnbellek.zaman < 3600_000) return anahtarOnbellek.anahtarlar;
  const y = await fetch(`https://${takim}/cdn-cgi/access/certs`);
  if (!y.ok) throw hata(503, 'access', 'Yönetim doğrulaması şu an yapılamıyor.');
  const g = (await y.json()) as { keys: Jwk[] };
  anahtarOnbellek = { zaman: Date.now(), anahtarlar: g.keys };
  return g.keys;
}

/** Cf-Access-Jwt-Assertion başlığını RS256 ile doğrular (imza, aud, süre). E-posta döner. */
export async function accessDogrula(env: Env, req: Request): Promise<string> {
  if (!env.ACCESS_TAKIM || !env.ACCESS_AUD) {
    if (env.ORTAM === 'gelistirme') return 'gelistirme';
    throw hata(503, 'access', 'Yönetim için Cloudflare Access ayarlanmamış.');
  }
  const jwt = req.headers.get('Cf-Access-Jwt-Assertion');
  if (!jwt) throw hata(403, 'access', 'Yönetim girişi gerekli.');
  const [b64Bas, b64Yuk, b64Imza] = jwt.split('.');
  if (!b64Bas || !b64Yuk || !b64Imza) throw hata(403, 'access', 'Yönetim girişi geçersiz.');
  const bas = JSON.parse(new TextDecoder().decode(b64urlCoz(b64Bas))) as { kid: string; alg: string };
  if (bas.alg !== 'RS256') throw hata(403, 'access', 'Yönetim girişi geçersiz.');
  const jwk = (await accessAnahtarlari(env.ACCESS_TAKIM)).find((k) => k.kid === bas.kid);
  if (!jwk) throw hata(403, 'access', 'Yönetim girişi geçersiz.');
  const anahtar = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const tamam = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', anahtar, b64urlCoz(b64Imza), new TextEncoder().encode(`${b64Bas}.${b64Yuk}`));
  if (!tamam) throw hata(403, 'access', 'Yönetim girişi geçersiz.');
  const yuk = JSON.parse(new TextDecoder().decode(b64urlCoz(b64Yuk))) as { aud: string | string[]; exp: number; email?: string };
  const aud = Array.isArray(yuk.aud) ? yuk.aud : [yuk.aud];
  if (!aud.includes(env.ACCESS_AUD) || yuk.exp * 1000 < Date.now()) throw hata(403, 'access', 'Yönetim girişi süresi doldu.');
  return yuk.email ?? 'bilinmiyor';
}

/** Yönetim uçları: hem oturumda yönetici rolü hem Cloudflare Access (iki aşamalı) */
export async function yoneticiGerekli(c: Baglam): Promise<Kullanici> {
  const ben = await c.ben();
  if (!ben || ben.role !== 'yonetici') throw hata(403, 'yetki', 'Bu iş için yetkin yok.');
  await accessDogrula(c.env, c.req);
  return ben;
}
