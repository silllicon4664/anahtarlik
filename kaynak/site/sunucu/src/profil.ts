// Profil (herkese açık görünüm, sahibin düzenlemesi), kullanıcıya abone olma, KVKK: verimi indir ve hesabımı sil.
import type { Baglam } from './ortam';
import { hata, json, govde, simdi, cerez } from './yardimci';
import { hizSiniri, kaydet } from './guvenlik';
import { IS_SECIM, isOzet, isDosyalariniSil, type IsSatiri } from './isler';
import { KOZMETIKLER, ROZETLER, VITRIN_IS, VITRIN_ROZET, kozmetikAcikMi, seviyeBul } from './rank';
import { TANITIM_EN_COK } from './kurallar';

const IZINLI_RENK = new Set(['krem', 'gunes', 'mandalina', 'domates', 'ahududu', 'seftali', 'erik', 'murekkep', 'kagit', 'kasa', 'ekran']);

interface ProfilSatiri {
  id: string; handle: string; display_name: string; official: number; xp: number; created_at: string; banned: number;
  avatar: string | null; palette: string | null; banner: string | null; title: string | null; frame: string | null;
  costume: string | null; bio: string | null; shown_badges: string | null; showcase: string | null;
}

async function profilSatiri(c: Baglam, ad: string): Promise<ProfilSatiri> {
  const p = await c.env.DB.prepare(
    `SELECT u.id, u.handle, u.display_name, u.official, u.xp, u.created_at, u.banned,
            p.avatar, p.palette, p.banner, p.title, p.frame, p.costume, p.bio, p.shown_badges, p.showcase
     FROM users u LEFT JOIN profile_settings p ON p.user_id = u.id WHERE u.handle = ?1`,
  ).bind(ad.toLowerCase()).first<ProfilSatiri>();
  if (!p || p.banned) throw hata(404, 'yok', 'Bu profil bulunamadı.');
  return p;
}

export async function profilGetir(c: Baglam): Promise<Response> {
  await hizSiniri(c.env, `profil:${c.ip}`, 600, 3600);
  const p = await profilSatiri(c, c.p.ad);
  const [isler, rozetler, kol] = await c.env.DB.batch([
    c.env.DB.prepare(`${IS_SECIM} WHERE w.user_id = ?1 AND w.state = 'yayinda' ORDER BY w.published_at DESC LIMIT 200`).bind(p.id),
    c.env.DB.prepare('SELECT badge_id FROM user_badges WHERE user_id = ?1 ORDER BY earned_at').bind(p.id),
    c.env.DB.prepare(
      `SELECT c.id, c.name AS ad, (SELECT COUNT(*) FROM collection_items i JOIN works w ON w.id = i.work_id WHERE i.collection_id = c.id AND w.state = 'yayinda') AS isSayisi
       FROM collections c WHERE c.user_id = ?1 AND c.public = 1 ORDER BY c.created_at`,
    ).bind(p.id),
  ]);
  const ozetler = (isler.results as IsSatiri[]).map((r) => isOzet(c.env, r));
  const vitrinId = JSON.parse(p.showcase ?? '[]') as string[];
  return json({
    profil: {
      ad: p.handle,
      gorunen: p.display_name,
      unvan: p.title ?? 'Yeni gelen',
      tanitim: p.bio ?? '',
      serit: p.banner ?? 'gunes',
      avatar: p.avatar ?? '',
      palet: JSON.parse(p.palette ?? '[]'),
      cerceve: p.frame,
      kostum: p.costume,
      resmi: !!p.official,
      xp: p.official ? 0 : p.xp,
      rozetler: (rozetler.results as { badge_id: string }[]).map((r) => r.badge_id),
      vitrinRozet: JSON.parse(p.shown_badges ?? '[]'),
      vitrin: vitrinId.map((id) => ozetler.find((o) => o.id === id)).filter(Boolean),
      isler: ozetler,
      koleksiyonlar: kol.results,
      katildi: p.created_at.slice(0, 10),
    },
  }, 200, { 'Cache-Control': 'private, max-age=30' });
}

/** PATCH /ben/profil: yalnız açılmış kozmetikler, kazanılmış rozetler, kendi yayındaki işleri */
export async function profilGuncelle(c: Baglam): Promise<Response> {
  const ben = await c.ben();
  if (!ben) throw hata(401, 'giris', 'Giriş yap.');
  await hizSiniri(c.env, `profil-yaz:${ben.id}`, 60, 3600);
  const g = await govde<Record<string, unknown>>(c.req);
  const seviye = seviyeBul(ben.xp).seviye.no;
  const kazanilan = ((await c.env.DB.prepare('SELECT badge_id FROM user_badges WHERE user_id = ?1').bind(ben.id).all<{ badge_id: string }>()).results)
    .map((r) => r.badge_id);
  const acik = (tur: string, kosul: (k: (typeof KOZMETIKLER)[number]) => boolean) => {
    const k = KOZMETIKLER.find((x) => x.tur === tur && kosul(x));
    if (!k) throw hata(400, tur, 'Bu seçenek yok.');
    if (!ben.official && !kozmetikAcikMi(k, seviye, kazanilan)) throw hata(403, tur, `${k.ad} henüz açılmadı.`);
    return k;
  };
  const alan: Record<string, unknown> = {};
  if (g.avatar !== undefined) {
    if (typeof g.avatar !== 'string' || !/^[0-3]{64}$/.test(g.avatar)) throw hata(400, 'avatar', 'Avatar 8x8 olmalı.');
    alan.avatar = g.avatar;
  }
  if (g.palet !== undefined) {
    const pal = g.palet as unknown[];
    if (!Array.isArray(pal) || pal.length !== 4 || pal[0] !== '' || !pal.slice(1).every((r) => typeof r === 'string' && IZINLI_RENK.has(r))) {
      throw hata(400, 'palet', 'Renkler paletten seçilmeli.');
    }
    alan.palette = JSON.stringify(pal);
  }
  if (g.serit !== undefined) alan.banner = acik('serit', (k) => k.renk === g.serit).renk;
  if (g.unvan !== undefined) alan.title = acik('unvan', (k) => k.ad === g.unvan).ad;
  if (g.cerceve !== undefined) alan.frame = g.cerceve === null ? null : acik('cerceve', (k) => k.id === g.cerceve).id;
  if (g.kostum !== undefined) alan.costume = g.kostum === null ? null : acik('kostum', (k) => k.id === g.kostum).id;
  if (g.tanitim !== undefined) alan.bio = String(g.tanitim).replace(/\s+/g, ' ').trim().slice(0, TANITIM_EN_COK);
  if (g.rozetler !== undefined) {
    const r = g.rozetler as unknown[];
    if (!Array.isArray(r) || r.length > VITRIN_ROZET || !r.every((x) => typeof x === 'string' && kazanilan.includes(x) && ROZETLER.some((b) => b.id === x))) {
      throw hata(400, 'rozet', `En çok ${VITRIN_ROZET} kazandığın rozeti seçebilirsin.`);
    }
    alan.shown_badges = JSON.stringify([...new Set(r)]);
  }
  if (g.vitrin !== undefined) {
    const v = g.vitrin as unknown[];
    if (!Array.isArray(v) || v.length > VITRIN_IS || !v.every((x) => typeof x === 'string')) throw hata(400, 'vitrin', `En çok ${VITRIN_IS} iş.`);
    for (const id of v) {
      const w = await c.env.DB.prepare(`SELECT 1 FROM works WHERE id = ?1 AND user_id = ?2 AND state = 'yayinda'`).bind(id, ben.id).first();
      if (!w) throw hata(400, 'vitrin', 'Vitrine yalnız yayındaki kendi işlerin konur.');
    }
    alan.showcase = JSON.stringify([...new Set(v)]);
  }
  const anahtarlar = Object.keys(alan);
  if (anahtarlar.length) {
    await c.env.DB.prepare(
      `UPDATE profile_settings SET ${anahtarlar.map((a, i) => `${a} = ?${i + 2}`).join(', ')}, updated_at = ?${anahtarlar.length + 2} WHERE user_id = ?1`,
    ).bind(ben.id, ...anahtarlar.map((a) => alan[a]), simdi()).run();
    await kaydet(c, 'profil', null, ben.id);
  }
  return json({ ok: true });
}

export async function kullaniciAbone(c: Baglam, ol: boolean): Promise<Response> {
  const ben = await c.ben();
  if (!ben) throw hata(401, 'giris', 'Abone olmak için giriş yap.');
  const p = await profilSatiri(c, c.p.ad);
  if (p.id === ben.id) throw hata(400, 'kendi', 'Kendine abone olamazsın.');
  await hizSiniri(c.env, `abone:${ben.id}`, 300, 86400);
  await (ol
    ? c.env.DB.prepare(`INSERT OR IGNORE INTO subscriptions (user_id, target_type, target_id) VALUES (?1, 'kullanici', ?2)`).bind(ben.id, p.id)
    : c.env.DB.prepare(`DELETE FROM subscriptions WHERE user_id = ?1 AND target_type = 'kullanici' AND target_id = ?2`).bind(ben.id, p.id)
  ).run();
  return json({ aboneyim: ol });
}

// ---------- KVKK md. 11: erişim ve silme ----------

/** GET /ben/veri: hakkında tutulan her şey (trafik kaydı dahil, yalnız kendi satırların) JSON olarak */
export async function verimiIndir(c: Baglam): Promise<Response> {
  const ben = await c.ben();
  if (!ben) throw hata(401, 'giris', 'Giriş yap.');
  await hizSiniri(c.env, `veri:${ben.id}`, 5, 86400);
  const q = (s: string) => c.env.DB.prepare(s).bind(ben.id);
  const [profil, oauth, isler, yorumlar, oylar, abonelikler, koleksiyonlar, xp, rozetler, bildirimler, trafik] = await c.env.DB.batch([
    q('SELECT * FROM profile_settings WHERE user_id = ?1'),
    q('SELECT provider, created_at FROM oauth_accounts WHERE user_id = ?1'),
    q('SELECT id, type, title, description, license, state, created_at, published_at FROM works WHERE user_id = ?1'),
    q('SELECT id, work_id, body, state, created_at FROM comments WHERE user_id = ?1'),
    q('SELECT work_id, created_at FROM votes WHERE user_id = ?1'),
    q('SELECT target_type, target_id, created_at FROM subscriptions WHERE user_id = ?1'),
    q('SELECT id, name, public, created_at FROM collections WHERE user_id = ?1'),
    q('SELECT source, amount, ref, created_at FROM xp_events WHERE user_id = ?1'),
    q('SELECT badge_id, earned_at FROM user_badges WHERE user_id = ?1'),
    q('SELECT target_type, target_id, reason, state, created_at FROM reports WHERE reporter_id = ?1'),
    q('SELECT at, ip, action, target FROM traffic_log WHERE user_id = ?1 ORDER BY id DESC LIMIT 5000'),
  ]);
  await kaydet(c, 'kvkk_indir', null, ben.id);
  const { email, ...hesap } = ben;
  return json({
    olusturuldu: simdi(),
    hesap: { ...hesap, email },
    profil: profil.results[0] ?? null,
    girisYollari: oauth.results, isler: isler.results, yorumlar: yorumlar.results, oylar: oylar.results,
    abonelikler: abonelikler.results, koleksiyonlar: koleksiyonlar.results, xp: xp.results, rozetler: rozetler.results,
    bildirimler: bildirimler.results, trafikKaydi: trafik.results,
    not: 'Trafik kaydı 5651 sayılı Kanun gereği 1 yıl saklanır; hesap silinse de bu süre dolana kadar kalır.',
  }, 200, { 'Content-Disposition': 'attachment; filename="kipir-verim.json"' });
}

/**
 * DELETE /ben {onay: "SİL"}: hesap ve bütün içerik silinir (KVKK md. 7). Kalan: trafik kaydı (yasal süre),
 * çocuk istismarı şüphesiyle kilitlenmiş içerik ve kaydı (delil; makam talimatına kadar).
 */
export async function hesabimiSil(c: Baglam): Promise<Response> {
  const ben = await c.ben();
  if (!ben) throw hata(401, 'giris', 'Giriş yap.');
  const g = await govde<{ onay?: string }>(c.req);
  if (g.onay !== 'SİL' && g.onay !== 'SIL') throw hata(400, 'onay', 'Silmek için onay kutusuna SİL yaz.');
  if (ben.official) throw hata(400, 'resmi', 'Resmî hesap buradan silinmez.');
  await kaydet(c, 'kvkk_sil', null, ben.id);
  const { results: isler } = await c.env.DB.prepare('SELECT id FROM works WHERE user_id = ?1').bind(ben.id).all<{ id: string }>();
  for (const w of isler) await isDosyalariniSil(c.env, w.id);
  await c.env.DB.batch([
    // Verdiği oy ve gönderimler başkalarının sayaçlarından düşer
    c.env.DB.prepare('UPDATE works SET vote_count = MAX(0, vote_count - 1) WHERE id IN (SELECT work_id FROM votes WHERE user_id = ?1)').bind(ben.id),
    c.env.DB.prepare('UPDATE works SET send_count = MAX(0, send_count - 1) WHERE id IN (SELECT work_id FROM sends WHERE user_id = ?1)').bind(ben.id),
    c.env.DB.prepare(`UPDATE works SET sub_count = MAX(0, sub_count - 1) WHERE id IN (SELECT target_id FROM subscriptions WHERE user_id = ?1 AND target_type = 'is')`).bind(ben.id),
    c.env.DB.prepare(`DELETE FROM subscriptions WHERE target_type = 'kullanici' AND target_id = ?1`).bind(ben.id),
    // Kilitli işler (yasal saklama) kullanıcıdan koparılır, silinmez
    c.env.DB.prepare(`UPDATE legal_holds SET uploader_id = 'silinmis:' || uploader_id WHERE uploader_id = ?1`).bind(ben.id),
    c.env.DB.prepare('DELETE FROM users WHERE id = ?1').bind(ben.id), // ON DELETE CASCADE: oturum, profil, işler, sürümler, oylar, yorumlar, xp, koleksiyonlar
  ]);
  return json({ ok: true }, 200, { 'Set-Cookie': cerez('kp_oturum', '', 0, c.env.CEREZ_ALANI) });
}
