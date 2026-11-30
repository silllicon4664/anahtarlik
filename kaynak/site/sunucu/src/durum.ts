// İş (ve sürüm) durum makinesi. Saf modül, test/durum.test.ts sınar.
//
//   beklemede ──dosya_geldi──▶ taraniyor ──tarama_temiz/supheli──▶ inceleme ──onayla──▶ yayinda
//       │                          │  └─tarama_ret──▶ ret                │  └─reddet──▶ ret
//       │                          └─csam_eslesme──▶ kilitli             └─kilitle──▶ kilitli
//       └─kaldir──▶ kaldirildi     yayinda ──bildirildi──▶ inceleme (gizlenir, insan bakar)
//
// "kilitli": çocuk istismarı şüphesi (topluluk-denetim-ve-hukuk.md 3.1). Dosya silinmez (delil), kimse açamaz,
// geri dönüşü yok; imha yalnız makam talimatıyla, elle.

export const DURUMLAR = ['beklemede', 'taraniyor', 'inceleme', 'yayinda', 'ret', 'kaldirildi', 'kilitli'] as const;
export type Durum = (typeof DURUMLAR)[number];

export type Olay =
  | 'dosya_geldi'
  | 'tarama_temiz'
  | 'tarama_supheli'
  | 'tarama_ret'
  | 'csam_eslesme'
  | 'onayla'
  | 'reddet'
  | 'kilitle'
  | 'bildirildi'
  | 'kaldir'
  | 'itiraz_kabul';

export type Aktor = 'sistem' | 'sahip' | 'yonetici';

interface Kenar { hedef: Durum; aktor: readonly Aktor[] }

const GECISLER: Record<Durum, Partial<Record<Olay, Kenar>>> = {
  beklemede: {
    dosya_geldi: { hedef: 'taraniyor', aktor: ['sistem'] },
    kaldir: { hedef: 'kaldirildi', aktor: ['sahip', 'yonetici', 'sistem'] },
  },
  taraniyor: {
    tarama_temiz: { hedef: 'inceleme', aktor: ['sistem'] },
    tarama_supheli: { hedef: 'inceleme', aktor: ['sistem'] },
    tarama_ret: { hedef: 'ret', aktor: ['sistem'] },
    csam_eslesme: { hedef: 'kilitli', aktor: ['sistem'] },
    kilitle: { hedef: 'kilitli', aktor: ['sistem', 'yonetici'] },
  },
  inceleme: {
    onayla: { hedef: 'yayinda', aktor: ['yonetici'] },
    reddet: { hedef: 'ret', aktor: ['yonetici'] },
    kilitle: { hedef: 'kilitli', aktor: ['yonetici', 'sistem'] },
    csam_eslesme: { hedef: 'kilitli', aktor: ['sistem'] },
    kaldir: { hedef: 'kaldirildi', aktor: ['sahip', 'yonetici'] },
  },
  yayinda: {
    bildirildi: { hedef: 'inceleme', aktor: ['sistem'] },
    kaldir: { hedef: 'kaldirildi', aktor: ['sahip', 'yonetici'] },
    kilitle: { hedef: 'kilitli', aktor: ['yonetici', 'sistem'] },
    csam_eslesme: { hedef: 'kilitli', aktor: ['sistem'] },
  },
  ret: {
    itiraz_kabul: { hedef: 'inceleme', aktor: ['yonetici'] },
    kaldir: { hedef: 'kaldirildi', aktor: ['sahip', 'yonetici'] },
    kilitle: { hedef: 'kilitli', aktor: ['yonetici'] },
  },
  kaldirildi: {
    kilitle: { hedef: 'kilitli', aktor: ['yonetici'] },
  },
  kilitli: {},
};

export type GecisSonucu = { ok: true; durum: Durum } | { ok: false; hata: string };

export function gecis(durum: Durum, olay: Olay, aktor: Aktor): GecisSonucu {
  const kenar = GECISLER[durum]?.[olay];
  if (!kenar) return { ok: false, hata: `'${durum}' durumunda '${olay}' olmaz` };
  if (!kenar.aktor.includes(aktor)) return { ok: false, hata: `'${olay}' işlemini '${aktor}' yapamaz` };
  return { ok: true, durum: kenar.hedef };
}

export function durumMu(x: unknown): x is Durum {
  return typeof x === 'string' && (DURUMLAR as readonly string[]).includes(x);
}

/** Herkese görünür mü (liste, arama, dosya sunumu) */
export const herkeseAcik = (d: Durum) => d === 'yayinda';

/** Sahibi kendi listesinde görür mü (kilitli ve kaldırılmışlar görünmez) */
export const sahibeGorunur = (d: Durum) => d !== 'kilitli' && d !== 'kaldirildi';

// ---------- Otomatik tarama eşikleri (topluluk-denetim-ve-hukuk.md bölüm 2.4) ----------

export const ESIK = { temiz: 0.3, ret: 0.85 } as const;

/**
 * Tarama puanından olay: < 0.3 temiz, 0.3-0.85 şüpheli, > 0.85 ret.
 * Puan yoksa (tarayıcı anahtarı yok ya da hata) şüpheli sayılır: insan zaten her şeye bakıyor.
 */
export function taramaOlayi(puan: number | null | undefined): Olay {
  if (puan === null || puan === undefined || !Number.isFinite(puan)) return 'tarama_supheli';
  if (puan > ESIK.ret) return 'tarama_ret';
  if (puan < ESIK.temiz) return 'tarama_temiz';
  return 'tarama_supheli';
}

/** Ekranda gösterilecek Türkçe ad */
export const DURUM_AD: Record<Durum, string> = {
  beklemede: 'Dosya bekleniyor',
  taraniyor: 'Otomatik taramada',
  inceleme: 'İnsan incelemesinde',
  yayinda: 'Yayında',
  ret: 'Reddedildi',
  kaldirildi: 'Kaldırıldı',
  kilitli: 'Kilitli',
};
