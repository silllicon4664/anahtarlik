// İşler: liste, ayrıntı, oluşturma + imzalı yükleme, dosya sunumu, düzenleme, silme, oy, abone, gönderim, yorum,
// koleksiyon, bildirim.
import type { Baglam, Env, Kullanici } from './ortam';
import {
  hata, json, govde, kimlik, imzala, imzaCoz, sha256, simdi, once, saatFarki, likeKac, sihirliTur, isoHafta,
} from './yardimci';
import { hizSiniri, kaydet, engelliMi } from './guvenlik';
import { gecis, herkeseAcik, sahibeGorunur, type Durum } from './durum';
import { surumDurumu, surumuTara } from './tarama';
import { xpVer } from './xp';
import { seviyeBul, xpSaydirirMi, SINIRLAR } from './rank';
import {
  turKurali, BASLIK, ACIKLAMA_EN_COK, ETIKET, YORUM_EN_COK, LISANSLAR, etiketSadelestir, kisaAd,
} from './kurallar';
import { yoneticiyeUyar } from './eposta';

const SAYFA = 24;
const YUKLEME_SN = 15 * 60;

// ---------- Ortak ----------

export interface IsSatiri {
  id: string; user_id: string; type: string; title: string; summary: string; description: string; license: string;
  state: Durum; current_version_id: string | null; preview_url: string | null; vote_count: number; send_count: number;
  sub_count: number; published_at: string | null; created_at: string;
  handle: string; display_name: string; official: number; xp: number; avatar: string | null; palette: string | null; tags: string | null;
}

export const IS_SECIM = `
  SELECT w.id, w.user_id, w.type, w.title, w.summary, w.description, w.license, w.state, w.current_version_id, w.preview_url,
         w.vote_count, w.send_count, w.sub_count, w.published_at, w.created_at,
         u.handle, u.display_name, u.official, u.xp, p.avatar, p.palette,
         (SELECT group_concat(t.name, '|') FROM work_tags wt JOIN tags t ON t.id = wt.tag_id WHERE wt.work_id = w.id) AS tags
  FROM works w JOIN users u ON u.id = w.user_id LEFT JOIN profile_settings p ON p.user_id = u.id`;

export function yazarOzet(r: Pick<IsSatiri, 'handle' | 'display_name' | 'official' | 'xp' | 'avatar' | 'palette'>) {
  return {
    ad: r.handle,
    gorunen: r.display_name,
    avatar: r.avatar ?? '',
    palet: JSON.parse(r.palette ?? '[]') as string[],
    seviye: r.official ? null : seviyeBul(r.xp).seviye.no,
    resmi: !!r.official,
  };
}

export function isOzet(env: Env, r: IsSatiri) {
  return {
    id: r.id,
    baslik: r.title,
    alt: r.summary,
    tur: r.type,
    etiketler: r.tags ? r.tags.split('|') : [],
    yazar: yazarOzet(r),
    oy: r.vote_count,
    gonderim: r.send_count,
    eklendi: r.published_at ?? r.created_at,
    onizleme: r.preview_url ?? (r.current_version_id ? `${env.API_ADRESI}/api/v1/dosya/${r.current_version_id}` : ''),
  };
}

async function isGetir(env: Env, id: string): Promise<IsSatiri> {
  const r = await env.DB.prepare(`${IS_SECIM} WHERE w.id = ?1`).bind(id).first<IsSatiri>();
  if (!r) throw hata(404, 'yok', 'Bu iş bulunamadı.');
  return r;
}

function girisGerekli(ben: Kullanici | null): Kullanici {
  if (!ben) throw hata(401, 'giris', 'Bunun için giriş yapman gerekiyor.');
  return ben;
}

async function dogrulanmisMi(env: Env, k: Kullanici): Promise<boolean> {
  if (k.email_verified) return true;
  return !!(await env.DB.prepare('SELECT 1 FROM oauth_accounts WHERE user_id = ?1 LIMIT 1').bind(k.id).first());
}

// ---------- Liste ----------

export async function isListesi(c: Baglam): Promise<Response> {
  const q = c.url.searchParams;
  const sekme = q.get('sekme') ?? 'populer';
  const tur = q.get('tur') ?? '';
  const etiket = q.get('etiket') ?? '';
  const ara = (q.get('q') ?? '').trim().slice(0, 60);
  const aralik = q.get('aralik') ?? 'tum';
  const ofset = Math.min(Math.max(0, Number.parseInt(q.get('imlec') ?? '0', 10) || 0), 2400);
  await hizSiniri(c.env, `liste:${c.ip}`, 600, 3600);

  const kosul = [`w.state = 'yayinda'`, `(w.type != 'oyun' OR w.preview_url IS NOT NULL)`];
  const arg: unknown[] = [];
  if (tur) { kosul.push('w.type = ?'); arg.push(tur); }
  if (etiket) {
    kosul.push('EXISTS (SELECT 1 FROM work_tags wt JOIN tags t ON t.id = wt.tag_id WHERE wt.work_id = w.id AND t.slug = ?)');
    arg.push(kisaAd(etiket));
  }
  if (ara) {
    const l = `%${likeKac(ara.toLocaleLowerCase('tr'))}%`;
    kosul.push(`(lower(w.title) LIKE ? ESCAPE '\\' OR lower(w.summary) LIKE ? ESCAPE '\\'
      OR EXISTS (SELECT 1 FROM work_tags wt JOIN tags t ON t.id = wt.tag_id WHERE wt.work_id = w.id AND t.name LIKE ? ESCAPE '\\'))`);
    arg.push(l, l, l);
  }
  let sira = 'w.published_at DESC';
  const gunSay = aralik === 'hafta' ? 7 : aralik === 'ay' ? 30 : 0;
  const siraArg: unknown[] = [];
  if (sekme === 'populer' || sekme === 'gonderilen') {
    const tablo = sekme === 'populer' ? 'votes' : 'sends';
    const sutun = sekme === 'populer' ? 'w.vote_count' : 'w.send_count';
    if (gunSay) {
      sira = `(SELECT COUNT(*) FROM ${tablo} x WHERE x.work_id = w.id AND x.created_at >= ?) DESC, ${sutun} DESC, w.published_at DESC`;
      siraArg.push(once(gunSay * 86400));
    } else {
      sira = `${sutun} DESC, w.published_at DESC`;
    }
  } else if (sekme === 'takip') {
    const ben = girisGerekli(await c.ben());
    kosul.push(`(w.user_id IN (SELECT target_id FROM subscriptions WHERE user_id = ? AND target_type = 'kullanici')
      OR w.id IN (SELECT target_id FROM subscriptions WHERE user_id = ? AND target_type = 'is'))`);
    arg.push(ben.id, ben.id);
  }
  const sorgu = `${IS_SECIM} WHERE ${kosul.join(' AND ')} ORDER BY ${sira} LIMIT ${SAYFA + 1} OFFSET ${ofset}`;
  const { results } = await c.env.DB.prepare(sorgu).bind(...arg, ...siraArg).all<IsSatiri>();
  const sonraki = results.length > SAYFA ? String(ofset + SAYFA) : null;
  const isler = results.slice(0, SAYFA).map((r) => isOzet(c.env, r));
  return json({ isler, sonraki }, 200, { 'Cache-Control': sekme === 'takip' ? 'no-store' : 'private, max-age=30' });
}

// ---------- Ayrıntı ----------

export async function isAyrinti(c: Baglam): Promise<Response> {
  const r = await isGetir(c.env, c.p.id);
  const ben = await c.ben();
  const sahip = ben?.id === r.user_id;
  if (!herkeseAcik(r.state) && !(sahip && sahibeGorunur(r.state)) && ben?.role !== 'yonetici') throw hata(404, 'yok', 'Bu iş bulunamadı.');
  const [surumler, oy, abone] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT no, note, COALESCE(reviewed_at, created_at) AS tarih FROM versions WHERE work_id = ?1 AND state = 'yayinda' ORDER BY no DESC LIMIT 20`).bind(r.id),
    c.env.DB.prepare('SELECT 1 FROM votes WHERE user_id = ?1 AND work_id = ?2').bind(ben?.id ?? '', r.id),
    c.env.DB.prepare(`SELECT 1 FROM subscriptions WHERE user_id = ?1 AND target_type = 'is' AND target_id = ?2`).bind(ben?.id ?? '', r.id),
  ]);
  return json({
    is: {
      ...isOzet(c.env, r),
      aciklama: r.description,
      lisans: LISANSLAR.find((l) => l.id === r.license)?.ad ?? r.license,
      abone: r.sub_count,
      oyum: oy.results.length > 0,
      aboneyim: abone.results.length > 0,
      durum: sahip || ben?.role === 'yonetici' ? r.state : undefined,
      surumler: (surumler.results as { no: number; note: string; tarih: string }[]).map((s) => ({ no: s.no, not: s.note, tarih: s.tarih })),
    },
  });
}

// ---------- Oluşturma ve yükleme ----------

async function yuklemeIzni(c: Baglam, ben: Kullanici) {
  if (ben.banned) throw hata(403, 'engel', 'Hesabın kapalı.');
  // Şimdilik yükleme yalnız yöneticiye açık (kullanıcı kararı 01.12); YUKLEME="herkes" ile herkese açılır.
  if ((c.env.YUKLEME ?? 'yonetici') !== 'herkes' && ben.role !== 'yonetici') {
    throw hata(403, 'kapali', 'Yükleme şimdilik yalnız kurucuya açık. Yakında herkese açılacak.');
  }
  if (ben.upload_blocked_until && ben.upload_blocked_until > simdi()) throw hata(403, 'engel', 'Şu an yükleme yapamazsın.');
  if (await engelliMi(c.env, 'ip', c.ip)) throw hata(403, 'engel', 'Bu bağlantıdan yükleme kapalı.');
  if (await engelliMi(c.env, 'kullanici', ben.id)) throw hata(403, 'engel', 'Şu an yükleme yapamazsın.');
  await hizSiniri(c.env, `yukle:${ben.id}`, SINIRLAR.gunlukYukleme, 86400, 'Bugünlük yükleme sınırına geldin.');
  await hizSiniri(c.env, `yukle-ip:${c.ip}`, 30, 86400, 'Bu bağlantıdan bugün yeterince yükleme yapıldı.');
}

function etiketleriAyikla(ham: unknown): string[] {
  if (!Array.isArray(ham)) return [];
  return [...new Set(ham.map((e) => etiketSadelestir(String(e))).filter((e) => e && kisaAd(e)))].slice(0, ETIKET.enCok);
}

async function etiketleriYaz(env: Env, isId: string, etiketler: string[]) {
  const ifade = [env.DB.prepare('DELETE FROM work_tags WHERE work_id = ?1').bind(isId)];
  for (const e of etiketler) {
    ifade.push(env.DB.prepare('INSERT OR IGNORE INTO tags (name, slug) VALUES (?1, ?2)').bind(e, kisaAd(e)));
    ifade.push(env.DB.prepare('INSERT OR IGNORE INTO work_tags (work_id, tag_id) SELECT ?1, id FROM tags WHERE slug = ?2').bind(isId, kisaAd(e)));
  }
  await env.DB.batch(ifade);
}

async function yuklemeAdresi(env: Env, surumId: string, kullaniciId: string, mime: string, boyut: number) {
  const t = await imzala(env.OTURUM_GIZLI, 'yukleme', { v: surumId, u: kullaniciId, m: mime, b: boyut }, YUKLEME_SN);
  return { adres: `${env.API_ADRESI}/api/v1/yukleme/${t}`, bitis: new Date(Date.now() + YUKLEME_SN * 1000).toISOString() };
}

export async function isOlustur(c: Baglam): Promise<Response> {
  const ben = girisGerekli(await c.ben());
  await yuklemeIzni(c, ben);
  const g = await govde<Record<string, unknown>>(c.req);
  const k = turKurali(String(g.tur));
  if (!k) throw hata(400, 'tur', 'Tür seç.');
  const baslik = String(g.baslik ?? '').trim().replace(/\s+/g, ' ');
  if (baslik.length < BASLIK.enAz || baslik.length > BASLIK.enCok) throw hata(400, 'baslik', `Başlık ${BASLIK.enAz}-${BASLIK.enCok} karakter olmalı.`);
  const aciklama = String(g.aciklama ?? '').trim().slice(0, ACIKLAMA_EN_COK);
  const lisans = LISANSLAR.find((l) => l.id === g.lisans);
  if (!lisans) throw hata(400, 'lisans', 'Lisans seç.');
  if (g.yas !== '16+' && g.yas !== 'veli') throw hata(400, 'yas', 'Yaş onayını seç.');
  if (g.hak !== true || g.kisiYok !== true) throw hata(400, 'onay', 'İki onay kutusunu da işaretle.');
  const mime = String(g.mime ?? '');
  const boyut = Number(g.boyut);
  if (!k.mime.includes(mime)) throw hata(400, 'bicim', `${k.ad} için ${k.uzanti.join(' ')} dosyası seç.`);
  if (!Number.isInteger(boyut) || boyut <= 0 || boyut > k.enCokBayt) throw hata(400, 'boyut', `${k.ad} için dosya çok büyük.`);

  const isId = kimlik(10);
  const surumId = kimlik(14);
  await c.env.DB.batch([
    c.env.DB.prepare(`INSERT INTO works (id, user_id, type, title, summary, description, license) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`)
      .bind(isId, ben.id, k.id, baslik, aciklama.split('\n')[0].slice(0, 80), aciklama, lisans.id),
    c.env.DB.prepare('INSERT INTO versions (id, work_id, no, mime, size, note) VALUES (?1, ?2, 1, ?3, ?4, ?5)')
      .bind(surumId, isId, mime, boyut, 'İlk sürüm'),
  ]);
  await etiketleriYaz(c.env, isId, etiketleriAyikla(g.etiketler));
  await kaydet(c, 'is_olustur', isId, ben.id);
  return json({ is: { id: isId }, yukleme: await yuklemeAdresi(c.env, surumId, ben.id, mime, boyut) }, 201);
}

export async function surumEkle(c: Baglam): Promise<Response> {
  const ben = girisGerekli(await c.ben());
  const r = await isGetir(c.env, c.p.id);
  if (r.user_id !== ben.id) throw hata(403, 'yetki', 'Bu iş senin değil.');
  if (r.state === 'kilitli' || r.state === 'kaldirildi') throw hata(400, 'durum', 'Bu işe sürüm eklenemez.');
  await yuklemeIzni(c, ben);
  const g = await govde<{ not?: string; mime?: string; boyut?: number }>(c.req);
  const k = turKurali(r.type)!;
  const mime = String(g.mime ?? '');
  const boyut = Number(g.boyut);
  if (!k.mime.includes(mime)) throw hata(400, 'bicim', `${k.ad} için ${k.uzanti.join(' ')} dosyası seç.`);
  if (!Number.isInteger(boyut) || boyut <= 0 || boyut > k.enCokBayt) throw hata(400, 'boyut', 'Dosya çok büyük.');
  const bekleyen = await c.env.DB.prepare(`SELECT 1 FROM versions WHERE work_id = ?1 AND state IN ('beklemede', 'taraniyor', 'inceleme')`).bind(r.id).first();
  if (bekleyen) throw hata(409, 'bekliyor', 'Önceki sürüm hâlâ incelemede.');
  const no = (await c.env.DB.prepare('SELECT COALESCE(MAX(no), 0) + 1 AS no FROM versions WHERE work_id = ?1').bind(r.id).first<{ no: number }>())!.no;
  const surumId = kimlik(14);
  await c.env.DB.prepare('INSERT INTO versions (id, work_id, no, mime, size, note) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(surumId, r.id, no, mime, boyut, String(g.not ?? '').trim().slice(0, 300)).run();
  await kaydet(c, 'surum_olustur', surumId, ben.id);
  return json({ surum: { id: surumId, no }, yukleme: await yuklemeAdresi(c.env, surumId, ben.id, mime, boyut) }, 201);
}

/** PUT /yukleme/<imzalı belirteç>: dosya Worker'dan geçip ÖZEL R2 kovasına yazılır, sonra taramaya girer */
export async function dosyaYukle(c: Baglam): Promise<Response> {
  const t = await imzaCoz<{ v: string; u: string; m: string; b: number }>(c.env.OTURUM_GIZLI, 'yukleme', c.p.belirtec);
  if (!t) throw hata(403, 'imza', 'Yükleme adresinin süresi doldu. Yeniden dene.');
  const ben = girisGerekli(await c.ben());
  if (ben.id !== t.u) throw hata(403, 'yetki', 'Bu yükleme senin değil.');
  const s = await c.env.DB.prepare(
    'SELECT v.id, v.work_id, v.state, w.type FROM versions v JOIN works w ON w.id = v.work_id WHERE v.id = ?1',
  ).bind(t.v).first<{ id: string; work_id: string; state: Durum; type: string }>();
  if (!s || s.state !== 'beklemede') throw hata(409, 'durum', 'Bu sürüm zaten yüklendi.');
  const k = turKurali(s.type)!;
  const uzunluk = Number(c.req.headers.get('Content-Length') ?? '0');
  if (uzunluk > t.b || uzunluk > k.enCokBayt) throw hata(413, 'boyut', 'Dosya çok büyük.');
  const veri = new Uint8Array(await c.req.arrayBuffer());
  if (veri.byteLength === 0 || veri.byteLength > t.b || veri.byteLength > k.enCokBayt) throw hata(413, 'boyut', 'Dosya boyutu bildirilenle uyuşmuyor.');
  const gercek = sihirliTur(veri.subarray(0, 16));
  if (gercek !== t.m || !k.mime.includes(gercek)) throw hata(415, 'bicim', 'Dosyanın içi türüyle uyuşmuyor.');
  const ozet = await sha256(veri);
  const anahtar = `isler/${s.work_id}/${s.id}`;
  await c.env.DOSYALAR.put(anahtar, veri, {
    httpMetadata: { contentType: gercek },
    customMetadata: { sahip: ben.id, sha256: ozet },
  });
  const g = gecis('beklemede', 'dosya_geldi', 'sistem');
  if (!g.ok) throw hata(409, 'durum', g.hata);
  await surumDurumu(c.env, s.id, g.durum, { r2_key: anahtar, size: veri.byteLength, sha256: ozet, uploader_ip: c.ip });
  await kaydet(c, 'yukleme', s.id, ben.id);
  c.ctx.waitUntil(surumuTara(c.env, s.id).catch((e) => console.error('[tarama]', s.id, e)));
  return json({ durum: 'taraniyor' });
}

/** GET /dosya/<sürüm>: yalnız yayındaki sürüm herkese; sahibi kendi bekleyenini görür. Kilitli hiç kimseye. */
export async function dosyaSun(c: Baglam, yonetim = false): Promise<Response> {
  const s = await c.env.DB.prepare(
    `SELECT v.id, v.state, v.r2_key, v.mime, w.state AS is_durum, w.type, w.user_id FROM versions v JOIN works w ON w.id = v.work_id WHERE v.id = ?1`,
  ).bind(c.p.id).first<{ id: string; state: Durum; r2_key: string | null; mime: string; is_durum: Durum; type: string; user_id: string }>();
  if (!s || !s.r2_key) throw hata(404, 'yok', 'Dosya yok.');
  if (s.state === 'kilitli' || s.is_durum === 'kilitli') throw hata(451, 'kilitli', 'Bu içerik erişime kapalı.');
  const acik = s.state === 'yayinda' && s.is_durum === 'yayinda' && s.type !== 'oyun';
  if (!acik && !yonetim) {
    const ben = await c.ben();
    if (!ben || ben.id !== s.user_id || !sahibeGorunur(s.state)) throw hata(404, 'yok', 'Dosya yok.');
  }
  const nesne = await c.env.DOSYALAR.get(s.r2_key);
  if (!nesne) throw hata(404, 'yok', 'Dosya yok.');
  return new Response(nesne.body, {
    headers: {
      'Content-Type': s.mime,
      'Content-Length': String(nesne.size),
      'Cache-Control': acik && !yonetim ? 'public, max-age=86400' : 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Disposition': `inline; filename="kipir-${s.id}"`,
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  });
}

// ---------- Düzenleme ve silme ----------

export async function isDuzenle(c: Baglam): Promise<Response> {
  const ben = girisGerekli(await c.ben());
  const r = await isGetir(c.env, c.p.id);
  if (r.user_id !== ben.id) throw hata(403, 'yetki', 'Bu iş senin değil.');
  if (r.state === 'kilitli' || r.state === 'kaldirildi') throw hata(400, 'durum', 'Bu iş düzenlenemez.');
  await hizSiniri(c.env, `duzenle:${ben.id}`, 60, 86400);
  const g = await govde<{ baslik?: string; aciklama?: string; etiketler?: unknown }>(c.req);
  const baslik = g.baslik === undefined ? r.title : String(g.baslik).trim().replace(/\s+/g, ' ');
  if (baslik.length < BASLIK.enAz || baslik.length > BASLIK.enCok) throw hata(400, 'baslik', `Başlık ${BASLIK.enAz}-${BASLIK.enCok} karakter olmalı.`);
  const aciklama = g.aciklama === undefined ? r.description : String(g.aciklama).trim().slice(0, ACIKLAMA_EN_COK);
  await c.env.DB.prepare('UPDATE works SET title = ?1, description = ?2, summary = ?3, updated_at = ?4 WHERE id = ?5')
    .bind(baslik, aciklama, aciklama.split('\n')[0].slice(0, 80), simdi(), r.id).run();
  if (g.etiketler !== undefined) await etiketleriYaz(c.env, r.id, etiketleriAyikla(g.etiketler));
  await kaydet(c, 'is_duzenle', r.id, ben.id);
  return json({ ok: true });
}

/** R2'deki dosyaları siler; yasal saklamadakilere (kilitli) dokunmaz */
export async function isDosyalariniSil(env: Env, isId: string) {
  const { results } = await env.DB.prepare(
    `SELECT id, r2_key FROM versions WHERE work_id = ?1 AND r2_key IS NOT NULL AND state != 'kilitli'
     AND id NOT IN (SELECT version_id FROM legal_holds)`,
  ).bind(isId).all<{ id: string; r2_key: string }>();
  if (results.length) await env.DOSYALAR.delete(results.map((r) => r.r2_key));
  await env.DB.prepare(`UPDATE versions SET r2_key = NULL WHERE work_id = ?1 AND state != 'kilitli' AND id NOT IN (SELECT version_id FROM legal_holds)`).bind(isId).run();
}

export async function isSil(c: Baglam): Promise<Response> {
  const ben = girisGerekli(await c.ben());
  const r = await isGetir(c.env, c.p.id);
  if (r.user_id !== ben.id) throw hata(403, 'yetki', 'Bu iş senin değil.');
  const g = gecis(r.state, 'kaldir', 'sahip');
  if (!g.ok) throw hata(400, 'durum', 'Bu iş şu an kaldırılamaz.');
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE works SET state = 'kaldirildi', updated_at = ?2 WHERE id = ?1`).bind(r.id, simdi()),
    c.env.DB.prepare(`UPDATE versions SET state = 'kaldirildi' WHERE work_id = ?1 AND state != 'kilitli'`).bind(r.id),
    c.env.DB.prepare(`UPDATE moderation_queue SET state = 'karar', decision = 'sahibi_kaldirdi', decided_at = ?2 WHERE work_id = ?1 AND state = 'bekliyor'`).bind(r.id, simdi()),
  ]);
  await isDosyalariniSil(c.env, r.id);
  await kaydet(c, 'is_sil', r.id, ben.id);
  return json({ ok: true });
}

// ---------- Oy ----------

export async function oy(c: Baglam, ver: boolean): Promise<Response> {
  const ben = girisGerekli(await c.ben());
  const r = await isGetir(c.env, c.p.id);
  if (r.state !== 'yayinda') throw hata(404, 'yok', 'Bu iş bulunamadı.');
  if (r.user_id === ben.id) throw hata(400, 'kendi', 'Kendi işine oy veremezsin.');
  if (ver) {
    await hizSiniri(c.env, `oy:${ben.id}`, SINIRLAR.gunlukOy, 86400, 'Bugünlük oy sınırına geldin.');
    const e = await c.env.DB.prepare('INSERT OR IGNORE INTO votes (user_id, work_id) VALUES (?1, ?2)').bind(ben.id, r.id).run();
    if (e.meta.changes) {
      await c.env.DB.prepare('UPDATE works SET vote_count = vote_count + 1 WHERE id = ?1').bind(r.id).run();
      const veren = { kullaniciId: ben.id, hesapYasiSaat: saatFarki(ben.created_at), dogrulanmis: await dogrulanmisMi(c.env, ben) };
      if (xpSaydirirMi(veren, r.user_id)) await xpVer(c.env, r.user_id, 'oy_alindi', `${ben.id}:${r.id}`);
      await oyPatlamasi(c.env, r.id);
    }
  } else {
    const e = await c.env.DB.prepare('DELETE FROM votes WHERE user_id = ?1 AND work_id = ?2').bind(ben.id, r.id).run();
    if (e.meta.changes) await c.env.DB.prepare('UPDATE works SET vote_count = MAX(0, vote_count - 1) WHERE id = ?1').bind(r.id).run();
  }
  const s = await c.env.DB.prepare('SELECT vote_count FROM works WHERE id = ?1').bind(r.id).first<{ vote_count: number }>();
  return json({ oy: s?.vote_count ?? 0, oyum: ver });
}

/** Bir saatte eşikten fazla oy, çoğu 72 saatten genç hesaplardan: insan incelemesine (bir kez) */
async function oyPatlamasi(env: Env, isId: string) {
  const r = await env.DB.prepare(
    `SELECT COUNT(*) AS n, SUM(CASE WHEN u.created_at > ?2 THEN 1 ELSE 0 END) AS yeni
     FROM votes v JOIN users u ON u.id = v.user_id WHERE v.work_id = ?1 AND v.created_at > ?3`,
  ).bind(isId, once(72 * 3600), once(3600)).first<{ n: number; yeni: number }>();
  if (!r || r.n <= SINIRLAR.oyPatlamasiSaatlik || r.yeni * 2 <= r.n) return;
  const var_ = await env.DB.prepare(`SELECT 1 FROM moderation_queue WHERE work_id = ?1 AND reason = 'oy_patlamasi' AND state = 'bekliyor'`).bind(isId).first();
  if (!var_) await env.DB.prepare(`INSERT INTO moderation_queue (work_id, reason, priority) VALUES (?1, 'oy_patlamasi', 3)`).bind(isId).run();
}

// ---------- Abone ----------

export async function isAbone(c: Baglam, ol: boolean): Promise<Response> {
  const ben = girisGerekli(await c.ben());
  const r = await isGetir(c.env, c.p.id);
  if (r.state !== 'yayinda') throw hata(404, 'yok', 'Bu iş bulunamadı.');
  await hizSiniri(c.env, `abone:${ben.id}`, 300, 86400);
  const ifade = ol
    ? c.env.DB.prepare(`INSERT OR IGNORE INTO subscriptions (user_id, target_type, target_id) VALUES (?1, 'is', ?2)`).bind(ben.id, r.id)
    : c.env.DB.prepare(`DELETE FROM subscriptions WHERE user_id = ?1 AND target_type = 'is' AND target_id = ?2`).bind(ben.id, r.id);
  const e = await ifade.run();
  if (e.meta.changes) await c.env.DB.prepare(`UPDATE works SET sub_count = MAX(0, sub_count + ?1) WHERE id = ?2`).bind(ol ? 1 : -1, r.id).run();
  const s = await c.env.DB.prepare('SELECT sub_count FROM works WHERE id = ?1').bind(r.id).first<{ sub_count: number }>();
  return json({ abone: s?.sub_count ?? 0, aboneyim: ol });
}

// ---------- Kıpır'a gönderim (uygulama bildirir) ----------

export async function gonderim(c: Baglam): Promise<Response> {
  const ben = girisGerekli(await c.ben());
  const r = await isGetir(c.env, c.p.id);
  if (r.state !== 'yayinda') throw hata(404, 'yok', 'Bu iş bulunamadı.');
  await hizSiniri(c.env, `gonderim:${ben.id}`, 200, 86400);
  const e = await c.env.DB.prepare('INSERT OR IGNORE INTO sends (user_id, work_id) VALUES (?1, ?2)').bind(ben.id, r.id).run();
  if (e.meta.changes) {
    await c.env.DB.prepare('UPDATE works SET send_count = send_count + 1 WHERE id = ?1').bind(r.id).run();
    const veren = { kullaniciId: ben.id, hesapYasiSaat: saatFarki(ben.created_at), dogrulanmis: await dogrulanmisMi(c.env, ben) };
    if (xpSaydirirMi(veren, r.user_id)) await xpVer(c.env, r.user_id, 'gonderildi', `${ben.id}:${r.id}`);
  }
  return json({ ok: true });
}

// ---------- Yorum ----------

export async function yorumlar(c: Baglam): Promise<Response> {
  const r = await isGetir(c.env, c.p.id);
  if (r.state !== 'yayinda') throw hata(404, 'yok', 'Bu iş bulunamadı.');
  const { results } = await c.env.DB.prepare(
    `SELECT c.id, c.body, c.created_at, u.handle, u.display_name, u.official, u.xp, p.avatar, p.palette
     FROM comments c JOIN users u ON u.id = c.user_id LEFT JOIN profile_settings p ON p.user_id = u.id
     WHERE c.work_id = ?1 AND c.state = 'yayinda' AND u.banned = 0 ORDER BY c.created_at ASC LIMIT 200`,
  ).bind(r.id).all<{ id: string; body: string; created_at: string } & Pick<IsSatiri, 'handle' | 'display_name' | 'official' | 'xp' | 'avatar' | 'palette'>>();
  return json({ yorumlar: results.map((y) => ({ id: y.id, metin: y.body, tarih: y.created_at, yazar: yazarOzet(y) })) });
}

export async function yorumYaz(c: Baglam): Promise<Response> {
  const ben = girisGerekli(await c.ben());
  const r = await isGetir(c.env, c.p.id);
  if (r.state !== 'yayinda') throw hata(404, 'yok', 'Bu iş bulunamadı.');
  await hizSiniri(c.env, `yorum:${ben.id}`, SINIRLAR.gunlukYorum, 86400, 'Bugünlük yorum sınırına geldin.');
  await hizSiniri(c.env, `yorum-dk:${ben.id}`, 5, 60, 'Biraz yavaş: bir dakikada en çok 5 yorum.');
  const g = await govde<{ metin?: string }>(c.req);
  const metin = String(g.metin ?? '').replace(/\r\n/g, '\n').trim();
  if (!metin || metin.length > YORUM_EN_COK) throw hata(400, 'metin', `Yorum 1-${YORUM_EN_COK} karakter olmalı.`);
  const id = kimlik(12);
  await c.env.DB.prepare('INSERT INTO comments (id, work_id, user_id, body, ip) VALUES (?1, ?2, ?3, ?4, ?5)').bind(id, r.id, ben.id, metin, c.ip).run();
  await kaydet(c, 'yorum', id, ben.id);
  return json({ id }, 201);
}

// ---------- Koleksiyon ----------

export async function koleksiyonlarim(c: Baglam): Promise<Response> {
  const ben = girisGerekli(await c.ben());
  const { results } = await c.env.DB.prepare('SELECT id, name AS ad FROM collections WHERE user_id = ?1 ORDER BY created_at').bind(ben.id).all();
  return json({ koleksiyonlar: results });
}

export async function koleksiyonAc(c: Baglam): Promise<Response> {
  const ben = girisGerekli(await c.ben());
  const g = await govde<{ ad?: string; herkeseAcik?: boolean }>(c.req);
  const ad = String(g.ad ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (ad.length < 2) throw hata(400, 'ad', 'Koleksiyona bir ad ver.');
  const n = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM collections WHERE user_id = ?1').bind(ben.id).first<{ n: number }>();
  if ((n?.n ?? 0) >= 50) throw hata(400, 'sinir', 'En çok 50 koleksiyon açabilirsin.');
  const id = kimlik(10);
  await c.env.DB.prepare('INSERT INTO collections (id, user_id, name, public) VALUES (?1, ?2, ?3, ?4)').bind(id, ben.id, ad, g.herkeseAcik === false ? 0 : 1).run();
  return json({ id }, 201);
}

export async function koleksiyonaEkle(c: Baglam, ekle: boolean): Promise<Response> {
  const ben = girisGerekli(await c.ben());
  const k = await c.env.DB.prepare('SELECT id FROM collections WHERE id = ?1 AND user_id = ?2').bind(c.p.id, ben.id).first();
  if (!k) throw hata(404, 'yok', 'Koleksiyon bulunamadı.');
  if (ekle) {
    const g = await govde<{ isId?: string }>(c.req);
    const r = await isGetir(c.env, String(g.isId ?? ''));
    if (r.state !== 'yayinda') throw hata(404, 'yok', 'Bu iş bulunamadı.');
    const n = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM collection_items WHERE collection_id = ?1').bind(c.p.id).first<{ n: number }>();
    if ((n?.n ?? 0) >= 500) throw hata(400, 'sinir', 'Koleksiyon dolu.');
    await c.env.DB.prepare('INSERT OR IGNORE INTO collection_items (collection_id, work_id) VALUES (?1, ?2)').bind(c.p.id, r.id).run();
  } else {
    await c.env.DB.prepare('DELETE FROM collection_items WHERE collection_id = ?1 AND work_id = ?2').bind(c.p.id, c.p.isId).run();
  }
  return json({ ok: true });
}

// ---------- Bildirim ----------

const NEDENLER = ['cinsel', 'siddet', 'nefret', 'kisisel', 'telif', 'spam', 'cocuk', 'diger'] as const;

/**
 * Herkes bildirebilir (girişsiz de: IP ile sınırlı). Bildirilen iş incelenene kadar gizlenir (plan 12.1 madde 5).
 * Çocuk istismarı şüphesi: en üst öncelik, yönetim önizlemesi kapalı, yöneticiye acil e-posta.
 */
export async function bildir(c: Baglam): Promise<Response> {
  const ben = await c.ben();
  const g = await govde<{ hedefTur?: string; hedefId?: string; neden?: string; aciklama?: string }>(c.req);
  const tur = g.hedefTur;
  const neden = g.neden as (typeof NEDENLER)[number];
  if (tur !== 'is' && tur !== 'yorum' && tur !== 'kullanici') throw hata(400, 'hedef', 'Neyi bildirdiğini seç.');
  if (!NEDENLER.includes(neden)) throw hata(400, 'neden', 'Bir neden seç.');
  const hedefId = String(g.hedefId ?? '').slice(0, 40);
  if (ben) {
    if (ben.report_blocked_until && ben.report_blocked_until > simdi()) throw hata(403, 'engel', 'Bildirim hakkın bir süre kapalı.');
    await hizSiniri(c.env, `bildir:${ben.id}`, SINIRLAR.gunlukBildirim, 86400);
  } else {
    await hizSiniri(c.env, `bildir-ip:${c.ip}`, 10, 86400);
  }
  const id = kimlik(12);
  await c.env.DB.prepare('INSERT INTO reports (id, target_type, target_id, reporter_id, reporter_ip, reason, note) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
    .bind(id, tur, hedefId, ben?.id ?? null, c.ip, neden, String(g.aciklama ?? '').slice(0, 500)).run();

  if (tur === 'is') {
    const r = await c.env.DB.prepare('SELECT id, state FROM works WHERE id = ?1').bind(hedefId).first<{ id: string; state: Durum }>();
    if (r) {
      const gc = gecis(r.state, 'bildirildi', 'sistem');
      if (gc.ok) await c.env.DB.prepare(`UPDATE works SET state = ?1, hidden_reason = 'bildirim', updated_at = ?3 WHERE id = ?2`).bind(gc.durum, r.id, simdi()).run();
      const acil = neden === 'cocuk';
      const var_ = await c.env.DB.prepare(`SELECT id FROM moderation_queue WHERE work_id = ?1 AND state = 'bekliyor' AND reason IN ('bildirim', 'cocuk')`).bind(r.id).first<{ id: number }>();
      if (!var_) {
        await c.env.DB.prepare('INSERT INTO moderation_queue (work_id, reason, priority, note) VALUES (?1, ?2, ?3, ?4)')
          .bind(r.id, acil ? 'cocuk' : 'bildirim', acil ? 100 : 10, `bildirim ${id}`).run();
      } else if (acil) {
        await c.env.DB.prepare(`UPDATE moderation_queue SET reason = 'cocuk', priority = 100 WHERE id = ?1`).bind(var_.id).run();
      }
      if (acil) await yoneticiyeUyar(c.env, 'ACİL: Çocuk istismarı şüphesi bildirimi', `İş ${r.id} bildirildi ve gizlendi. Önizlemeyi AÇMA; prosedür 3.1.`);
    }
  } else if (tur === 'yorum') {
    await c.env.DB.prepare(`UPDATE comments SET state = 'gizli' WHERE id = ?1 AND state = 'yayinda'`).bind(hedefId).run();
  }
  await kaydet(c, 'bildirim', `${tur}:${hedefId}`, ben?.id ?? null);
  return json({ ok: true }, 201);
}

/** Haftalık tema: yayına çıkan iş bu haftanın tema etiketini taşıyorsa katılım XP'si (haftada bir) */
export async function temaKatilimi(env: Env, isId: string, sahipId: string) {
  const hafta = isoHafta();
  const t = await env.DB.prepare(
    `SELECT 1 FROM themes th JOIN tags t ON t.slug = th.tag_slug JOIN work_tags wt ON wt.tag_id = t.id WHERE th.week = ?1 AND wt.work_id = ?2`,
  ).bind(hafta, isId).first();
  if (t) await xpVer(env, sahipId, 'tema_katilim', hafta);
}
