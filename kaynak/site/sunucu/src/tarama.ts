// Otomatik tarama kancası ve çocuk istismarı (CSAM) şüphesi prosedürü.
// Kaynak: arastirma/topluluk-denetim-ve-hukuk.md bölüm 2 (hat) ve 3.1 (prosedür).
//
// Sınırlar (dürüst not):
// - Sightengine yanıt alanları bu oturumda belgeden doğrulanmadı [VARSAYIM]; puan çıkarımı tek yerde (sightenginePuani).
// - Worker'da görüntü çözücü yok: GIF'in 8 karesini ayırmak ve pHash için wasm çözücü gerekir. Şimdilik dosyanın tamamı
//   gönderilir ve parmak izi olarak tam SHA-256 kullanılır (aynı dosyanın yeniden yüklenmesini yakalar, değiştirilmişini yakalamaz).
// - Cloudflare CSAM Scanning Tool yalnız özel alan adından önbellekle sunulan herkese açık içeriği tarar; Worker'dan çağrılmaz.
//   Eşleşme e-postası gelince yönetici /api/v1/yonetim/csam ucuyla içeriği kilitler (aynı prosedür).
import type { Env } from './ortam';
import { gecis, taramaOlayi, type Durum } from './durum';
import { engelle, engelliMi } from './guvenlik';
import { yoneticiyeUyar } from './eposta';
import { simdi } from './yardimci';

export interface TaramaSonucu {
  /** 0..1, en kötü sınıfın olasılığı. null: tarama yapılamadı (insan bakar). */
  puan: number | null;
  saglayici: string;
  ayrinti?: unknown;
}

export interface Tarayici {
  ad: string;
  tara(dosya: ArrayBuffer, mime: string): Promise<TaramaSonucu>;
}

/** Anahtar yoksa tarama atlanır; her iş zaten insan onayından geçer */
export const atlayanTarayici: Tarayici = {
  ad: 'yok',
  async tara() {
    return { puan: null, saglayici: 'yok' };
  },
};

/** Sightengine yanıtından tek puan [VARSAYIM: alan adları belgeden doğrulanmadı] */
export function sightenginePuani(y: Record<string, unknown>): number | null {
  const n = (y.nudity ?? {}) as Record<string, number>;
  const g = (y.gore ?? {}) as Record<string, number>;
  const adaylar = [n.sexual_activity, n.sexual_display, n.erotica, n.very_suggestive, g.prob].filter((x): x is number => typeof x === 'number');
  return adaylar.length ? Math.max(...adaylar) : null;
}

export function sightengine(kullanici: string, gizli: string): Tarayici {
  return {
    ad: 'sightengine',
    async tara(dosya, mime) {
      const form = new FormData();
      form.append('media', new Blob([dosya], { type: mime }), 'dosya');
      form.append('models', 'nudity-2.1,gore-2.0');
      form.append('api_user', kullanici);
      form.append('api_secret', gizli);
      const y = await fetch('https://api.sightengine.com/1.0/check.json', { method: 'POST', body: form });
      if (!y.ok) return { puan: null, saglayici: 'sightengine', ayrinti: { http: y.status } };
      const g = (await y.json()) as Record<string, unknown>;
      if (g.status !== 'success') return { puan: null, saglayici: 'sightengine', ayrinti: g.error ?? g };
      return { puan: sightenginePuani(g), saglayici: 'sightengine', ayrinti: { nudity: g.nudity, gore: g.gore } };
    },
  };
}

export function tarayiciSec(env: Env): Tarayici {
  return env.SIGHTENGINE_KULLANICI && env.SIGHTENGINE_GIZLI ? sightengine(env.SIGHTENGINE_KULLANICI, env.SIGHTENGINE_GIZLI) : atlayanTarayici;
}

interface SurumSatiri {
  id: string;
  work_id: string;
  state: Durum;
  r2_key: string | null;
  mime: string;
  sha256: string | null;
  uploader_ip: string | null;
  user_id: string;
  type: string;
}

async function surumOku(env: Env, surumId: string): Promise<SurumSatiri | null> {
  return env.DB.prepare(
    `SELECT v.id, v.work_id, v.state, v.r2_key, v.mime, v.sha256, v.uploader_ip, w.user_id, w.type
     FROM versions v JOIN works w ON w.id = v.work_id WHERE v.id = ?1`,
  ).bind(surumId).first<SurumSatiri>();
}

/** Sürüm durumunu değiştirir; ilk sürümse işin durumunu da (yayındaki iş yeni sürüm yüzünden gizlenmez) */
export async function surumDurumu(env: Env, surumId: string, yeni: Durum, ek: Record<string, unknown> = {}) {
  const alanlar = Object.keys(ek);
  await env.DB.prepare(
    `UPDATE versions SET state = ?1${alanlar.map((a, i) => `, ${a} = ?${i + 3}`).join('')} WHERE id = ?2`,
  ).bind(yeni, surumId, ...alanlar.map((a) => ek[a] ?? null)).run();
  await env.DB.prepare(
    `UPDATE works SET state = ?1, updated_at = ?2
     WHERE id = (SELECT work_id FROM versions WHERE id = ?3) AND (current_version_id IS NULL OR ?1 = 'kilitli')`,
  ).bind(yeni, simdi(), surumId).run();
}

/**
 * Yükleme bitince (ctx.waitUntil): özet engel listesi, otomatik tarama, eşiklere göre sonraki durum.
 * Hiçbir yol doğrudan "yayinda"ya gitmez: temiz olan da insan kuyruğuna düşer.
 */
export async function surumuTara(env: Env, surumId: string): Promise<Durum> {
  const s = await surumOku(env, surumId);
  if (!s || s.state !== 'taraniyor' || !s.r2_key) return s?.state ?? 'beklemede';

  if (s.sha256) {
    const engel = await engelliMi(env, 'sha256', s.sha256);
    if (engel === 'csam') {
      await kilitle(env, surumId, 'ozet_eslesme');
      return 'kilitli';
    }
    if (engel) {
      const g = gecis('taraniyor', 'tarama_ret', 'sistem');
      if (g.ok) await surumDurumu(env, surumId, g.durum, { review_reason: 'daha önce reddedilen dosya' });
      return 'ret';
    }
  }

  let sonuc: TaramaSonucu = { puan: null, saglayici: 'yok' };
  if (s.type !== 'oyun') {
    const nesne = await env.DOSYALAR.get(s.r2_key);
    if (nesne) {
      try {
        sonuc = await tarayiciSec(env).tara(await nesne.arrayBuffer(), s.mime);
      } catch (e) {
        sonuc = { puan: null, saglayici: 'hata', ayrinti: String(e) };
      }
    }
  }
  const olay = taramaOlayi(sonuc.puan);
  const g = gecis('taraniyor', olay, 'sistem');
  if (!g.ok) return s.state;
  await surumDurumu(env, surumId, g.durum, {
    scan_score: sonuc.puan,
    scan_provider: sonuc.saglayici,
    scan_detail: JSON.stringify(sonuc.ayrinti ?? null).slice(0, 2000),
  });
  if (g.durum === 'ret' && s.sha256) await engelle(env, 'sha256', s.sha256, 'ret');
  if (g.durum === 'inceleme') {
    const ilk = await env.DB.prepare('SELECT current_version_id FROM works WHERE id = ?1').bind(s.work_id).first<{ current_version_id: string | null }>();
    await env.DB.prepare('INSERT INTO moderation_queue (work_id, version_id, reason, priority) VALUES (?1, ?2, ?3, ?4)')
      .bind(s.work_id, surumId, ilk?.current_version_id ? 'surum' : 'yeni', olay === 'tarama_supheli' ? 5 : 0).run();
  }
  return g.durum;
}

/**
 * Çocuk istismarı şüphesi (denetim belgesi 3.1):
 * 1. Dosya silinmez, açılmaz, kopyalanmaz; yalnız durum kilitli (sunum kapalı, yönetim önizlemesi de kapalı).
 * 2. Kayıt: legal_holds (kimlik, zaman, IP, özet, R2 anahtarı).
 * 3. Yükleyen hesap ve IP yüklemeden süresiz engellenir; dosya özeti engel listesine girer.
 * 4. Yöneticiye acil e-posta: ihbar (ihbarweb.org.tr / 166 / savcılık) insan tarafından yapılır, sonra
 *    /api/v1/yonetim/kilit/<sürüm>/ihbar ile kayda geçer. İmha yalnız makam talimatıyla, elle.
 */
export async function kilitle(env: Env, surumId: string, kaynak: 'ozet_eslesme' | 'bildirim' | 'yonetici' | 'cloudflare'): Promise<void> {
  const s = await surumOku(env, surumId);
  if (!s) return;
  if (s.state !== 'kilitli') {
    await surumDurumu(env, surumId, 'kilitli');
    await env.DB.prepare(`UPDATE works SET state = 'kilitli', updated_at = ?2 WHERE id = ?1`).bind(s.work_id, simdi()).run();
  }
  await env.DB.prepare(
    `INSERT OR IGNORE INTO legal_holds (version_id, work_id, r2_key, sha256, uploader_id, uploader_ip, source)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
  ).bind(surumId, s.work_id, s.r2_key, s.sha256, s.user_id, s.uploader_ip, kaynak).run();
  if (s.sha256) await engelle(env, 'sha256', s.sha256, 'csam');
  if (s.uploader_ip) await engelle(env, 'ip', s.uploader_ip, 'csam');
  await engelle(env, 'kullanici', s.user_id, 'csam');
  await env.DB.prepare(`UPDATE users SET banned = 1, upload_blocked_until = '9999-12-31T00:00:00.000Z' WHERE id = ?1`).bind(s.user_id).run();
  await env.DB.prepare(`UPDATE moderation_queue SET state = 'karar', decision = 'kilitle', decided_at = ?2 WHERE work_id = ?1 AND state = 'bekliyor'`)
    .bind(s.work_id, simdi()).run();
  await yoneticiyeUyar(
    env,
    'ACİL: Kilitlenen içerik, ihbar gerekli',
    `Bir içerik çocuk istismarı şüphesiyle kilitlendi (kaynak: ${kaynak}, sürüm: ${surumId}).\n` +
      'İçeriği AÇMA, indirme, kimseye gönderme. ihbarweb.org.tr ya da 166 üzerinden ihbar et,\n' +
      'sonra yönetim sayfasından ihbar kaydını gir. Prosedür: arastirma/topluluk-denetim-ve-hukuk.md 3.1',
  );
}
