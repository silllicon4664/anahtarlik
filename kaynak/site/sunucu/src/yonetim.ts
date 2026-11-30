// Yönetim uçları (oturumda yönetici rolü + Cloudflare Access). İnceleme kuyruğu, kararlar, bildirimler, engel, CSAM, tema.
// Yönetim sayfası bu sürümde yok: uçlar hazır, arayüz sonra (README "yapılacaklar").
import type { Baglam } from './ortam';
import { hata, json, govde, simdi, sonra, once, isoHafta } from './yardimci';
import { yoneticiGerekli, kaydet, engelle } from './guvenlik';
import { gecis, type Durum, type Olay } from './durum';
import { kilitle, surumDurumu } from './tarama';
import { xpVer, isXpGeriAl, rozetleriGuncelle } from './xp';
import { dosyaSun, isDosyalariniSil, temaKatilimi } from './isler';
import { SINIRLAR } from './rank';
import { kisaAd } from './kurallar';

/** GET /yonetim/kuyruk: bekleyenler, öncelik sırasıyla. Çocuk istismarı şüphesinde önizleme adresi verilmez. */
export async function kuyruk(c: Baglam): Promise<Response> {
  await yoneticiGerekli(c);
  const { results } = await c.env.DB.prepare(
    `SELECT q.id, q.work_id, q.version_id, q.reason, q.priority, q.created_at, q.note,
            w.title, w.type, w.state AS is_durum, u.handle, v.state AS surum_durum, v.scan_score, v.scan_provider, v.no
     FROM moderation_queue q JOIN works w ON w.id = q.work_id JOIN users u ON u.id = w.user_id
     LEFT JOIN versions v ON v.id = q.version_id
     WHERE q.state = 'bekliyor' ORDER BY q.priority DESC, q.created_at ASC LIMIT 100`,
  ).all<Record<string, unknown>>();
  return json({
    kuyruk: results.map((r) => ({
      ...r,
      // Yönetim arayüzü önizlemeyi varsayılan BULANIK gösterir (prosedür 3.1)
      onizleme: r.reason === 'cocuk' || !r.version_id ? null : `${c.env.API_ADRESI}/api/v1/yonetim/onizleme/${r.version_id}`,
    })),
  });
}

export async function onizleme(c: Baglam): Promise<Response> {
  await yoneticiGerekli(c);
  const acil = await c.env.DB.prepare(`SELECT 1 FROM moderation_queue WHERE version_id = ?1 AND reason = 'cocuk' AND state = 'bekliyor'`).bind(c.p.id).first();
  if (acil) throw hata(451, 'kilitli', 'Çocuk istismarı şüphesi: önizleme kapalı.');
  return dosyaSun(c, true);
}

type Karar = 'onayla' | 'reddet' | 'kilitle' | 'kaldir' | 'itiraz_kabul';

/**
 * POST /yonetim/is/<id>/karar {karar, gerekce, surum?, onizleme?}
 * onayla: sürüm ve (ilkse) iş yayına; ilk yayında XP. Oyun türünde imzalı paketin site önizlemesi (onizleme) şart.
 * reddet: ret (gerekçe sahibine gösterilir). kilitle: CSAM prosedürü. kaldir: kurala aykırı, XP geri.
 */
export async function karar(c: Baglam): Promise<Response> {
  const yonetici = await yoneticiGerekli(c);
  const g = await govde<{ karar?: Karar; gerekce?: string; surum?: string; onizleme?: string }>(c.req);
  const k = g.karar;
  if (!k || !['onayla', 'reddet', 'kilitle', 'kaldir', 'itiraz_kabul'].includes(k)) throw hata(400, 'karar', 'Karar seç.');
  const gerekce = String(g.gerekce ?? '').slice(0, 500);
  const w = await c.env.DB.prepare('SELECT id, user_id, type, state, current_version_id, published_at FROM works WHERE id = ?1').bind(c.p.id)
    .first<{ id: string; user_id: string; type: string; state: Durum; current_version_id: string | null; published_at: string | null }>();
  if (!w) throw hata(404, 'yok', 'İş yok.');
  // Karar verilecek sürüm: verilmişse o, yoksa incelemedeki son sürüm, o da yoksa yayındaki
  const surum = g.surum
    ? await c.env.DB.prepare('SELECT id, state FROM versions WHERE id = ?1 AND work_id = ?2').bind(g.surum, w.id).first<{ id: string; state: Durum }>()
    : await c.env.DB.prepare(`SELECT id, state FROM versions WHERE work_id = ?1 AND state IN ('inceleme', 'ret') ORDER BY no DESC LIMIT 1`).bind(w.id).first<{ id: string; state: Durum }>();

  if (k === 'kilitle') {
    const hedef = surum?.id ?? w.current_version_id;
    if (!hedef) throw hata(400, 'surum', 'Kilitlenecek sürüm yok.');
    await kilitle(c.env, hedef, 'yonetici');
  } else if (k === 'kaldir') {
    const gc = gecis(w.state, 'kaldir', 'yonetici');
    if (!gc.ok) throw hata(400, 'durum', gc.hata);
    await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE works SET state = 'kaldirildi', updated_at = ?2 WHERE id = ?1`).bind(w.id, simdi()),
      c.env.DB.prepare(`UPDATE versions SET state = 'kaldirildi', review_reason = ?2 WHERE work_id = ?1 AND state != 'kilitli'`).bind(w.id, gerekce),
    ]);
    await isDosyalariniSil(c.env, w.id);
    if (w.published_at) await isXpGeriAl(c.env, w.user_id, w.id);
  } else if (w.state === 'inceleme' && !surum && w.current_version_id && k === 'onayla') {
    // Bildirimle gizlenmiş yayındaki iş: incelendi, sorun yok -> geri yayına
    await c.env.DB.prepare(`UPDATE works SET state = 'yayinda', hidden_reason = NULL, updated_at = ?2 WHERE id = ?1`).bind(w.id, simdi()).run();
  } else {
    if (!surum) throw hata(400, 'surum', 'Karar verilecek sürüm yok.');
    const olay: Olay = k === 'reddet' ? 'reddet' : k === 'itiraz_kabul' ? 'itiraz_kabul' : 'onayla';
    const gc = gecis(surum.state, olay, 'yonetici');
    if (!gc.ok) throw hata(400, 'durum', gc.hata);
    if (olay === 'onayla' && w.type === 'oyun') {
      const oniz = String(g.onizleme ?? '');
      if (!oniz.startsWith(`${c.env.SITE_ADRESI}/`)) throw hata(400, 'oyun', 'Oyun yalnız imzalı paketi ve site önizlemesiyle yayınlanır.');
      await c.env.DB.prepare('UPDATE works SET preview_url = ?1 WHERE id = ?2').bind(oniz, w.id).run();
    }
    await surumDurumu(c.env, surum.id, gc.durum, { reviewed_at: simdi(), reviewed_by: yonetici.id, review_reason: gerekce || null });
    if (gc.durum === 'yayinda') {
      const ilk = !w.published_at;
      await c.env.DB.prepare(
        `UPDATE works SET state = 'yayinda', current_version_id = ?2, hidden_reason = NULL, published_at = COALESCE(published_at, ?3), updated_at = ?3 WHERE id = ?1`,
      ).bind(w.id, surum.id, simdi()).run();
      // Eski yayındaki sürümün dosyası kalır (sürüm notları), yalnız güncel olan sunulur
      if (ilk) {
        await xpVer(c.env, w.user_id, 'is_yayinlandi', w.id);
        await temaKatilimi(c.env, w.id, w.user_id);
      }
      await rozetleriGuncelle(c.env, w.user_id);
    }
  }
  await c.env.DB.prepare(`UPDATE moderation_queue SET state = 'karar', decision = ?2, decided_by = ?3, decided_at = ?4, note = COALESCE(note, '') || ?5 WHERE work_id = ?1 AND state = 'bekliyor'`)
    .bind(w.id, k, yonetici.id, simdi(), gerekce ? ` | ${gerekce}` : '').run();
  await kaydet(c, `karar_${k}`, w.id, yonetici.id);
  return json({ ok: true });
}

export async function bildirimler(c: Baglam): Promise<Response> {
  await yoneticiGerekli(c);
  const { results } = await c.env.DB.prepare(
    `SELECT r.id, r.target_type, r.target_id, r.reason, r.note, r.created_at, u.handle AS bildiren
     FROM reports r LEFT JOIN users u ON u.id = r.reporter_id WHERE r.state = 'acik'
     ORDER BY CASE r.reason WHEN 'cocuk' THEN 0 ELSE 1 END, r.created_at ASC LIMIT 200`,
  ).all();
  return json({ bildirimler: results });
}

/** POST /yonetim/bildirim/<id>/karar {gecerli}: yerindeyse bildirene XP, boşsa sayılır; eşik aşılınca bildirim hakkı 30 gün kapanır */
export async function bildirimKarar(c: Baglam): Promise<Response> {
  const yonetici = await yoneticiGerekli(c);
  const g = await govde<{ gecerli?: boolean }>(c.req);
  const r = await c.env.DB.prepare(`SELECT id, reporter_id, target_type, target_id FROM reports WHERE id = ?1 AND state = 'acik'`).bind(c.p.id)
    .first<{ id: string; reporter_id: string | null; target_type: string; target_id: string }>();
  if (!r) throw hata(404, 'yok', 'Bildirim yok.');
  const gecerli = g.gecerli === true;
  await c.env.DB.prepare(`UPDATE reports SET state = ?2, resolved_at = ?3, resolved_by = ?4 WHERE id = ?1`)
    .bind(r.id, gecerli ? 'gecerli' : 'gecersiz', simdi(), yonetici.id).run();
  if (r.reporter_id) {
    if (gecerli) {
      await xpVer(c.env, r.reporter_id, 'bildirim_yararli', r.id);
    } else {
      const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM reports WHERE reporter_id = ?1 AND state = 'gecersiz' AND resolved_at > ?2`)
        .bind(r.reporter_id, once(90 * 86400)).first<{ n: number }>();
      if ((n?.n ?? 0) >= SINIRLAR.bosBildirimEsigi) {
        await c.env.DB.prepare('UPDATE users SET report_blocked_until = ?2 WHERE id = ?1').bind(r.reporter_id, sonra(30 * 86400)).run();
      }
    }
  }
  if (!gecerli && r.target_type === 'yorum') {
    const acik = await c.env.DB.prepare(`SELECT 1 FROM reports WHERE target_type = 'yorum' AND target_id = ?1 AND state = 'acik'`).bind(r.target_id).first();
    if (!acik) await c.env.DB.prepare(`UPDATE comments SET state = 'yayinda' WHERE id = ?1 AND state = 'gizli'`).bind(r.target_id).run();
  }
  if (gecerli && r.target_type === 'yorum') await c.env.DB.prepare(`UPDATE comments SET state = 'silindi' WHERE id = ?1`).bind(r.target_id).run();
  await kaydet(c, 'bildirim_karar', r.id, yonetici.id);
  return json({ ok: true });
}

/** POST /yonetim/kullanici/<id>/engelle {gun, neden}: yükleme ve bildirimi kapatır; gun yoksa hesabı kapatır */
export async function kullaniciEngelle(c: Baglam): Promise<Response> {
  const yonetici = await yoneticiGerekli(c);
  const g = await govde<{ gun?: number; neden?: string }>(c.req);
  const gun = Number(g.gun);
  if (Number.isInteger(gun) && gun > 0 && gun <= 3650) {
    await c.env.DB.prepare('UPDATE users SET upload_blocked_until = ?2, report_blocked_until = ?2 WHERE id = ?1').bind(c.p.id, sonra(gun * 86400)).run();
  } else {
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE users SET banned = 1 WHERE id = ?1').bind(c.p.id),
      c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(c.p.id),
    ]);
    await engelle(c.env, 'kullanici', c.p.id, String(g.neden ?? 'kural').slice(0, 40));
  }
  await kaydet(c, 'kullanici_engelle', c.p.id, yonetici.id);
  return json({ ok: true });
}

/** POST /yonetim/csam {surum}: Cloudflare CSAM aracı e-postası ya da başka bir uyarı üzerine kilit (prosedür 3.1) */
export async function csamBildirimi(c: Baglam): Promise<Response> {
  const yonetici = await yoneticiGerekli(c);
  const g = await govde<{ surum?: string; kaynak?: 'cloudflare' | 'bildirim' | 'yonetici' }>(c.req);
  if (!g.surum) throw hata(400, 'surum', 'Sürüm kimliği gerekli.');
  await kilitle(c.env, g.surum, g.kaynak ?? 'cloudflare');
  await kaydet(c, 'csam_kilit', g.surum, yonetici.id);
  return json({ ok: true });
}

/** POST /yonetim/kilit/<sürüm>/ihbar {ref}: ihbarın yapıldığını kayda geçirir (ihbar elle yapılır) */
export async function ihbarKaydi(c: Baglam): Promise<Response> {
  const yonetici = await yoneticiGerekli(c);
  const g = await govde<{ ref?: string }>(c.req);
  await c.env.DB.prepare('UPDATE legal_holds SET reported_at = ?2, report_ref = ?3 WHERE version_id = ?1').bind(c.p.id, simdi(), String(g.ref ?? '').slice(0, 200)).run();
  await kaydet(c, 'ihbar_kaydi', c.p.id, yonetici.id);
  return json({ ok: true });
}

/** POST /yonetim/tema {kelime, hafta?}: haftanın teması (etiketi kelimeden). POST /yonetim/tema/<hafta>/secki {isId} */
export async function temaAyarla(c: Baglam): Promise<Response> {
  const yonetici = await yoneticiGerekli(c);
  const g = await govde<{ kelime?: string; hafta?: string }>(c.req);
  const kelime = String(g.kelime ?? '').trim().slice(0, 20);
  if (!kelime) throw hata(400, 'kelime', 'Tema kelimesi gerekli.');
  const hafta = /^\d{4}-W\d{2}$/.test(String(g.hafta)) ? String(g.hafta) : isoHafta();
  await c.env.DB.prepare('INSERT INTO themes (week, word, tag_slug) VALUES (?1, ?2, ?3) ON CONFLICT (week) DO UPDATE SET word = excluded.word, tag_slug = excluded.tag_slug')
    .bind(hafta, kelime, kisaAd(kelime)).run();
  await kaydet(c, 'tema', hafta, yonetici.id);
  return json({ hafta, kelime, etiket: kisaAd(kelime) });
}

export async function temaSecki(c: Baglam): Promise<Response> {
  const yonetici = await yoneticiGerekli(c);
  const g = await govde<{ isId?: string }>(c.req);
  const w = await c.env.DB.prepare(`SELECT id, user_id FROM works WHERE id = ?1 AND state = 'yayinda'`).bind(String(g.isId ?? '')).first<{ id: string; user_id: string }>();
  if (!w) throw hata(404, 'yok', 'İş yok.');
  await c.env.DB.prepare('UPDATE themes SET pick_work_id = ?2 WHERE week = ?1').bind(c.p.hafta, w.id).run();
  await xpVer(c.env, w.user_id, 'tema_secildi', c.p.hafta);
  await kaydet(c, 'tema_secki', w.id, yonetici.id);
  return json({ ok: true });
}
