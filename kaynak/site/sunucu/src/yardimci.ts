// Ortak yardımcılar: yanıt, hata, kimlik, özet, imza, çerez, zaman. Yalnız Web Crypto (Workers ve Node 20+ aynı).

export class Hata extends Error {
  constructor(public durum: number, public kod: string, mesaj: string) {
    super(mesaj);
  }
}

export const hata = (durum: number, kod: string, mesaj: string) => new Hata(durum, kod, mesaj);

export function json(veri: unknown, durum = 200, ek: HeadersInit = {}): Response {
  return new Response(JSON.stringify(veri), {
    status: durum,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...ek },
  });
}

/** İstek gövdesini JSON olarak okur; en çok 64 KB */
export async function govde<T = Record<string, unknown>>(req: Request): Promise<T> {
  const uzunluk = Number(req.headers.get('Content-Length') ?? '0');
  if (uzunluk > 65536) throw hata(413, 'buyuk', 'İstek çok büyük.');
  const metin = await req.text();
  if (metin.length > 65536) throw hata(413, 'buyuk', 'İstek çok büyük.');
  try {
    const v = JSON.parse(metin || '{}');
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error();
    return v as T;
  } catch {
    throw hata(400, 'json', 'Geçersiz istek.');
  }
}

// ---------- Kimlik, özet, imza ----------

const ALFABE = 'abcdefghijkmnpqrstuvwxyz23456789';

/** Tahmin edilemez kısa kimlik (adreslerde kullanılır) */
export function kimlik(uzunluk = 12): string {
  const b = crypto.getRandomValues(new Uint8Array(uzunluk));
  let s = '';
  for (const x of b) s += ALFABE[x % ALFABE.length];
  return s;
}

/** 32 baytlık rastgele belirteç (oturum, kayıt) */
export function belirtec(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(32)));
}

export function b64url(b: ArrayBuffer | Uint8Array): string {
  const u8 = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  for (const x of u8) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlCoz(s: string): Uint8Array<ArrayBuffer> {
  const t = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const ham = atob(t);
  const u8 = new Uint8Array(new ArrayBuffer(ham.length));
  for (let i = 0; i < ham.length; i++) u8[i] = ham.charCodeAt(i);
  return u8;
}

export function hex(b: ArrayBuffer): string {
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export async function sha256(veri: string | ArrayBuffer | Uint8Array<ArrayBuffer>): Promise<string> {
  const b = typeof veri === 'string' ? new TextEncoder().encode(veri) : veri;
  return hex(await crypto.subtle.digest('SHA-256', b));
}

async function hmacAnahtar(gizli: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(gizli), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function hmac(gizli: string, metin: string): Promise<string> {
  const k = await hmacAnahtar(gizli);
  return b64url(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(metin)));
}

/** Sabit sürede karşılaştırma */
export function esit(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let f = 0;
  for (let i = 0; i < a.length; i++) f |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return f === 0;
}

/**
 * İmzalı kısa ömürlü değer: "<yük>.<bitiş sn>.<imza>". Yük nokta içermez (b64url).
 * Yükleme adresi, OAuth durumu için.
 */
export async function imzala(gizli: string, amac: string, yuk: Record<string, unknown>, omurSn: number, simdiSn = Math.floor(Date.now() / 1000)): Promise<string> {
  const y = b64url(new TextEncoder().encode(JSON.stringify(yuk)));
  const bitis = simdiSn + omurSn;
  const imza = await hmac(gizli, `${amac}|${y}|${bitis}`);
  return `${y}.${bitis}.${imza}`;
}

export async function imzaCoz<T = Record<string, unknown>>(gizli: string, amac: string, deger: string, simdiSn = Math.floor(Date.now() / 1000)): Promise<T | null> {
  const parca = deger.split('.');
  if (parca.length !== 3) return null;
  const [y, bitisS, imza] = parca;
  const bitis = Number(bitisS);
  if (!Number.isInteger(bitis) || bitis < simdiSn) return null;
  const beklenen = await hmac(gizli, `${amac}|${y}|${bitis}`);
  if (!esit(beklenen, imza)) return null;
  try {
    return JSON.parse(new TextDecoder().decode(b64urlCoz(y))) as T;
  } catch {
    return null;
  }
}

/** 6 haneli kod (e-posta girişi), modulo yanlılığı olmadan */
export function altiHane(): string {
  const b = new Uint32Array(1);
  do crypto.getRandomValues(b); while (b[0] >= 4294000000);
  return String(b[0] % 1000000).padStart(6, '0');
}

// ---------- Çerez ----------

export function cerezOku(req: Request, ad: string): string | null {
  const c = req.headers.get('Cookie');
  if (!c) return null;
  for (const parca of c.split(';')) {
    const [a, ...d] = parca.trim().split('=');
    if (a === ad) return d.join('=');
  }
  return null;
}

export function cerez(ad: string, deger: string, maxYasSn: number, alan?: string): string {
  return [
    `${ad}=${deger}`,
    'Path=/',
    `Max-Age=${maxYasSn}`,
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
    alan ? `Domain=${alan}` : '',
  ].filter(Boolean).join('; ');
}

// ---------- Zaman ----------

export const simdi = () => new Date().toISOString();
export const gun = (d = new Date()) => d.toISOString().slice(0, 10);
export const sonra = (sn: number, d = new Date()) => new Date(d.getTime() + sn * 1000).toISOString();
export const once = (sn: number, d = new Date()) => new Date(d.getTime() - sn * 1000).toISOString();
export function saatFarki(isoEski: string, d = new Date()): number {
  return (d.getTime() - Date.parse(isoEski)) / 3600000;
}

/** ISO hafta: "2026-W49" (haftalık tema anahtarı) */
export function isoHafta(d = new Date()): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const gunNo = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - gunNo);
  const yilBasi = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const hafta = Math.ceil(((t.getTime() - yilBasi.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(hafta).padStart(2, '0')}`;
}

/** LIKE için kaçış */
export const likeKac = (s: string) => s.replace(/[\\%_]/g, (m) => '\\' + m);

/** Dosyanın ilk baytlarından gerçek türü (uzantıya ve Content-Type'a güvenilmez) */
export function sihirliTur(b: Uint8Array): string | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) return 'image/gif';
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return 'application/zip';
  return null;
}
