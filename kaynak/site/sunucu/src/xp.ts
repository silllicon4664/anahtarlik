// XP olayları ve rozetler: kurallar rank.ts'de (tek kaynak), burada D1'e uygulanır.
import type { Env } from './ortam';
import { kural, tavanliMiktar, rozetHakki, type XpKaynak, type Istatistik } from './rank';
import { gun } from './yardimci';

/**
 * Bir XP olayını yazar. Aynı (kullanıcı, kaynak, ref) ikinci kez sayılmaz. Resmî hesap XP almaz.
 * Günlük tavan dolmuşsa olay 0 XP ile yazılır (sonradan yeniden sayılmasın diye). Verilen XP'yi döner.
 */
export async function xpVer(env: Env, kullaniciId: string, kaynak: XpKaynak, ref: string, miktar = kural(kaynak).miktar): Promise<number> {
  const k = await env.DB.prepare('SELECT official FROM users WHERE id = ?1').bind(kullaniciId).first<{ official: number }>();
  if (!k || k.official) return 0;
  const bugun = gun();
  const t = await env.DB.prepare(
    'SELECT COALESCE(SUM(amount), 0) AS toplam FROM xp_events WHERE user_id = ?1 AND source = ?2 AND day = ?3 AND amount > 0',
  ).bind(kullaniciId, kaynak, bugun).first<{ toplam: number }>();
  const ver = tavanliMiktar(kaynak, t?.toplam ?? 0, miktar);
  const r = await env.DB.prepare(
    'INSERT OR IGNORE INTO xp_events (user_id, source, amount, ref, day) VALUES (?1, ?2, ?3, ?4, ?5)',
  ).bind(kullaniciId, kaynak, ver, ref, bugun).run();
  if (!r.meta.changes) return 0;
  if (ver !== 0) await env.DB.prepare('UPDATE users SET xp = MAX(0, xp + ?1) WHERE id = ?2').bind(ver, kullaniciId).run();
  await rozetleriGuncelle(env, kullaniciId);
  return ver;
}

/** Kurala aykırı bulunup kaldırılan iş: o işin getirdiği XP geri alınır, üstüne ceza (rank.ts is_kaldirildi) */
export async function isXpGeriAl(env: Env, sahipId: string, isId: string): Promise<number> {
  const r = await env.DB.prepare(
    `SELECT COALESCE(SUM(amount), 0) AS toplam FROM xp_events
     WHERE user_id = ?1 AND amount > 0 AND (
       (source = 'is_yayinlandi' AND ref = ?2) OR (source IN ('oy_alindi', 'gonderildi') AND ref LIKE ?3)
     )`,
  ).bind(sahipId, isId, `%:${isId}`).first<{ toplam: number }>();
  const ceza = kural('is_kaldirildi').miktar - (r?.toplam ?? 0);
  return xpVer(env, sahipId, 'is_kaldirildi', isId, ceza);
}

export async function istatistik(env: Env, kullaniciId: string): Promise<Istatistik> {
  const [turler, enCok, xp, bildirim, kurucu] = await env.DB.batch([
    env.DB.prepare(`SELECT type, COUNT(*) AS n FROM works WHERE user_id = ?1 AND state = 'yayinda' GROUP BY type`).bind(kullaniciId),
    env.DB.prepare(`SELECT COALESCE(MAX(vote_count), 0) AS n FROM works WHERE user_id = ?1 AND state = 'yayinda'`).bind(kullaniciId),
    env.DB.prepare(`SELECT source, COUNT(*) AS n FROM xp_events WHERE user_id = ?1 AND source IN ('tema_katilim', 'tema_secildi') GROUP BY source`).bind(kullaniciId),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM reports WHERE reporter_id = ?1 AND state = 'gecerli'`).bind(kullaniciId),
    env.DB.prepare('SELECT founder FROM users WHERE id = ?1').bind(kullaniciId),
  ]);
  const t = { resim: 0, gif: 0, saat: 0, oyun: 0 };
  for (const r of turler.results as { type: keyof typeof t; n: number }[]) t[r.type] = r.n;
  const x = Object.fromEntries((xp.results as { source: string; n: number }[]).map((r) => [r.source, r.n]));
  return {
    yayinlanan: t.resim + t.gif + t.saat + t.oyun,
    turler: t,
    enCokOy: (enCok.results[0] as { n: number } | undefined)?.n ?? 0,
    temaKatilim: x.tema_katilim ?? 0,
    temaSecilen: x.tema_secildi ?? 0,
    yararliBildirim: (bildirim.results[0] as { n: number } | undefined)?.n ?? 0,
    kurucu: !!(kurucu.results[0] as { founder: number } | undefined)?.founder,
  };
}

/** Kazanılan rozetleri yazar. Rozet bir kez kazanılınca kalır (oy düşse de). */
export async function rozetleriGuncelle(env: Env, kullaniciId: string): Promise<string[]> {
  const hak = rozetHakki(await istatistik(env, kullaniciId));
  if (hak.length) {
    await env.DB.batch(hak.map((id) => env.DB.prepare('INSERT OR IGNORE INTO user_badges (user_id, badge_id) VALUES (?1, ?2)').bind(kullaniciId, id)));
  }
  return hak;
}
