// Kıpır Atölye: XP, seviye, rozet ve kozmetik kuralları.
// TEK KAYNAK: sunucu XP'yi bununla hesaplar, site /rank sayfası da aynı dosyayı okur (site/web/src/veri/atolye-rank.ts).
// Saf modül: Worker/DOM bağımlılığı yok, vitest ile sınanır (test/rank.test.ts).
// Para yok, gerçek ödül yok, XP devredilmez ve satılmaz.

export type XpKaynak =
  | 'is_yayinlandi'
  | 'oy_alindi'
  | 'gonderildi'
  | 'tema_katilim'
  | 'tema_secildi'
  | 'bildirim_yararli'
  | 'is_kaldirildi';

export interface XpKurali {
  kaynak: XpKaynak;
  ad: string;
  miktar: number;
  /** Bu kaynaktan bir kullanıcının bir günde (UTC) alabileceği en çok XP; null = sınır yok */
  gunlukTavan: number | null;
  /** Aynı olay ancak bir kez sayılır; anahtar biçimi (xp_events.ref) */
  tekil: string;
  aciklama: string;
}

export const XP_KURALLARI: readonly XpKurali[] = [
  {
    kaynak: 'is_yayinlandi', ad: 'Yayına çıkan iş', miktar: 25, gunlukTavan: 75, tekil: 'iş kimliği',
    aciklama: 'İncelemeden geçip yayına çıkan her iş. Günde en çok 3 iş XP getirir; yeni sürüm XP getirmez.',
  },
  {
    kaynak: 'oy_alindi', ad: 'İşine verilen oy', miktar: 2, gunlukTavan: 60, tekil: 'oy veren + iş',
    aciklama: 'Başkasının işine verdiği her oy. Oyu geri alıp yeniden vermek ikinci kez saymaz.',
  },
  {
    kaynak: 'gonderildi', ad: 'Kıpır\'a gönderilme', miktar: 1, gunlukTavan: 40, tekil: 'gönderen + iş',
    aciklama: 'Biri işini kendi Kıpır\'ına gönderdiğinde. Aynı kişi aynı işi kaç kez gönderirse göndersin bir kez sayılır.',
  },
  {
    kaynak: 'tema_katilim', ad: 'Haftalık temaya katılım', miktar: 15, gunlukTavan: 15, tekil: 'hafta',
    aciklama: 'O haftanın temasına uyan ve yayına çıkan ilk işin. Haftada bir kez.',
  },
  {
    kaynak: 'tema_secildi', ad: 'Temada seçilmek', miktar: 50, gunlukTavan: null, tekil: 'hafta',
    aciklama: 'Haftanın seçkisine girersen. Seçkiyi ekip yapar, oyla belirlenmez.',
  },
  {
    kaynak: 'bildirim_yararli', ad: 'Yerinde bildirim', miktar: 10, gunlukTavan: 30, tekil: 'bildirim kimliği',
    aciklama: 'Bildirdiğin içerik incelemede gerçekten kurala aykırı çıkarsa. Boş bildirim XP getirmez.',
  },
  {
    kaynak: 'is_kaldirildi', ad: 'Kurala aykırı iş', miktar: -50, gunlukTavan: null, tekil: 'iş kimliği',
    aciklama: 'İşin kurala aykırı bulunup kaldırılırsa. O işin getirdiği XP de geri alınır.',
  },
] as const;

export function kural(kaynak: XpKaynak): XpKurali {
  const k = XP_KURALLARI.find((x) => x.kaynak === kaynak);
  if (!k) throw new Error(`bilinmeyen XP kaynağı: ${kaynak}`);
  return k;
}

/**
 * Günlük tavanı uygular: bugün bu kaynaktan zaten `bugunToplam` XP alınmışsa yeni olayın gerçekte kaç XP vereceği.
 * Eksi miktarlar (ceza) tavana takılmaz.
 */
export function tavanliMiktar(kaynak: XpKaynak, bugunToplam: number, miktar = kural(kaynak).miktar): number {
  const k = kural(kaynak);
  if (miktar <= 0 || k.gunlukTavan === null) return miktar;
  return Math.max(0, Math.min(miktar, k.gunlukTavan - Math.max(0, bugunToplam)));
}

// ---------- Oy ve gönderim XP'si için hesap koşulları ----------

/** Oy veren hesabın XP saydırması için en düşük yaşı (saat). Oy herkese görünür sayılır ama XP getirmez. */
export const XP_ICIN_HESAP_YASI_SAAT = 72;

export interface OyVeren { kullaniciId: string; hesapYasiSaat: number; dogrulanmis: boolean }

/** Bir oy ya da gönderim işin sahibine XP saydırır mı? */
export function xpSaydirirMi(veren: OyVeren, isSahibiId: string): boolean {
  if (veren.kullaniciId === isSahibiId) return false; // kendi işine oy yok
  if (!veren.dogrulanmis) return false;
  return veren.hesapYasiSaat >= XP_ICIN_HESAP_YASI_SAAT;
}

// ---------- Seviyeler ----------

export interface Seviye { no: number; ad: string; esik: number; soz: string }

export const SEVIYELER: readonly Seviye[] = [
  { no: 1, ad: 'Tek piksel', esik: 0, soz: 'Ekranda ilk ışık yandı.' },
  { no: 2, ad: 'Kıpırtı', esik: 40, soz: 'Bir şeyler oynamaya başladı.' },
  { no: 3, ad: 'Karecik', esik: 120, soz: 'İlk kareler senden.' },
  { no: 4, ad: 'Palet avcısı', esik: 250, soz: 'Az renkle çok iş çıkarırsın.' },
  { no: 5, ad: 'Kare kare', esik: 450, soz: 'Ekranda hareket senin işin.' },
  { no: 6, ad: 'Pıtır\'ın arkadaşı', esik: 750, soz: 'Pıtır adını biliyor.' },
  { no: 7, ad: 'Tarama çizgisi', esik: 1200, soz: 'Ekranın her satırından geçtin.' },
  { no: 8, ad: 'Ekran cambazı', esik: 1900, soz: 'Küçük ekranda akrobasi.' },
  { no: 9, ad: 'Atölye ustası', esik: 3000, soz: 'Yeni gelenler senin işlerine bakıp öğrenir.' },
  { no: 10, ad: 'Altın piksel', esik: 4800, soz: 'Atölyenin parlayan noktası.' },
] as const;

export interface SeviyeDurumu {
  seviye: Seviye;
  sonraki: Seviye | null;
  /** Bu seviyede ilerleme, 0..1 (son seviyede 1) */
  ilerleme: number;
  /** Sonraki seviyeye kalan XP (son seviyede 0) */
  kalan: number;
  xp: number;
}

export function seviyeBul(xpHam: number): SeviyeDurumu {
  const xp = Math.max(0, Math.floor(Number.isFinite(xpHam) ? xpHam : 0));
  let i = 0;
  while (i + 1 < SEVIYELER.length && xp >= SEVIYELER[i + 1].esik) i++;
  const seviye = SEVIYELER[i];
  const sonraki = SEVIYELER[i + 1] ?? null;
  if (!sonraki) return { seviye, sonraki: null, ilerleme: 1, kalan: 0, xp };
  const aralik = sonraki.esik - seviye.esik;
  return { seviye, sonraki, ilerleme: (xp - seviye.esik) / aralik, kalan: sonraki.esik - xp, xp };
}

// ---------- Rozetler ----------

export interface Istatistik {
  yayinlanan: number;
  turler: { resim: number; gif: number; saat: number; oyun: number };
  /** Tek bir işin aldığı en çok oy */
  enCokOy: number;
  temaKatilim: number;
  temaSecilen: number;
  yararliBildirim: number;
  /** Atölye açıldıktan sonra ilk 50 hesaptan biri mi (kayıt sırasına göre, sunucu yazar) */
  kurucu: boolean;
}

export interface Rozet { id: string; ad: string; kosul: string; sart: (s: Istatistik) => boolean }

export const ROZETLER: readonly Rozet[] = [
  { id: 'ilk-is', ad: 'İlk iş', kosul: 'İlk işin yayına çıktı.', sart: (s) => s.yayinlanan >= 1 },
  { id: 'kurucu', ad: 'Kurucu', kosul: 'Atölyenin ilk 50 hesabından birisin.', sart: (s) => s.kurucu },
  { id: 'gifci', ad: 'GIF\'çi', kosul: '5 GIF\'in yayında.', sart: (s) => s.turler.gif >= 5 },
  { id: 'kadranci', ad: 'Kadrancı', kosul: '3 saat kadranın yayında.', sart: (s) => s.turler.saat >= 3 },
  { id: 'cok-yonlu', ad: 'Çok yönlü', kosul: 'Resim, GIF ve saat kadranı: üçünden de en az birer iş.', sart: (s) => s.turler.resim > 0 && s.turler.gif > 0 && s.turler.saat > 0 },
  { id: 'tema-5', ad: 'Tema avcısı', kosul: '5 haftalık temaya katıldın.', sart: (s) => s.temaKatilim >= 5 },
  { id: 'secki', ad: 'Seçkide', kosul: 'Bir işin haftanın seçkisine girdi.', sart: (s) => s.temaSecilen >= 1 },
  { id: 'yuz-oy', ad: 'Yüz oy', kosul: 'Tek bir işin 100 oy aldı.', sart: (s) => s.enCokOy >= 100 },
  { id: 'nobetci', ad: 'Nöbetçi', kosul: '5 bildirimin yerinde çıktı.', sart: (s) => s.yararliBildirim >= 5 },
  { id: 'oyun-yapimcisi', ad: 'Oyun yapımcısı', kosul: 'Önerdiğin oyun imzalanıp yayına çıktı.', sart: (s) => s.turler.oyun >= 1 },
] as const;

export function rozetHakki(s: Istatistik): string[] {
  return ROZETLER.filter((r) => r.sart(s)).map((r) => r.id);
}

/** Profilde aynı anda gösterilecek en çok rozet */
export const VITRIN_ROZET = 3;
/** Profil vitrininde en çok iş */
export const VITRIN_IS = 3;

// ---------- Kozmetik (yalnız görünüş; avantaj vermez) ----------

export type KozmetikTur = 'cerceve' | 'kostum' | 'serit' | 'unvan';

export interface Kozmetik {
  id: string;
  tur: KozmetikTur;
  ad: string;
  /** Açılması için gereken seviye */
  seviye?: number;
  /** ya da gereken rozet */
  rozet?: string;
  /** serit için: site belirteci (tokens.css) */
  renk?: string;
}

export const KOZMETIKLER: readonly Kozmetik[] = [
  // Profil şeridi rengi (site belirteçleri)
  { id: 'serit-gunes', tur: 'serit', ad: 'Güneş', seviye: 1, renk: 'gunes' },
  { id: 'serit-seftali', tur: 'serit', ad: 'Şeftali', seviye: 1, renk: 'seftali' },
  { id: 'serit-mandalina', tur: 'serit', ad: 'Mandalina', seviye: 1, renk: 'mandalina' },
  { id: 'serit-krem', tur: 'serit', ad: 'Krem', seviye: 1, renk: 'krem' },
  { id: 'serit-domates', tur: 'serit', ad: 'Domates', seviye: 3, renk: 'domates' },
  { id: 'serit-ahududu', tur: 'serit', ad: 'Ahududu', seviye: 5, renk: 'ahududu' },
  { id: 'serit-erik', tur: 'serit', ad: 'Koyu erik', seviye: 7, renk: 'erik' },
  // Avatar çerçeveleri
  { id: 'cerceve-kasa', tur: 'cerceve', ad: 'Kasa turuncusu', seviye: 2 },
  { id: 'cerceve-tarama', tur: 'cerceve', ad: 'Tarama çizgili', seviye: 4 },
  { id: 'cerceve-kare-kare', tur: 'cerceve', ad: 'Kare kare (oynar)', seviye: 6 },
  { id: 'cerceve-altin', tur: 'cerceve', ad: 'Altın piksel', seviye: 10 },
  { id: 'cerceve-nobet', tur: 'cerceve', ad: 'Nöbetçi feneri', rozet: 'nobetci' },
  // Pıtır kostümleri (profilinde Pıtır bununla durur)
  { id: 'kostum-atki', tur: 'kostum', ad: 'Kırmızı atkı', seviye: 3 },
  { id: 'kostum-gozluk', tur: 'kostum', ad: 'Yuvarlak gözlük', seviye: 5 },
  { id: 'kostum-kulaklik', tur: 'kostum', ad: 'Kulaklık', seviye: 6 },
  { id: 'kostum-pelerin', tur: 'kostum', ad: 'Pelerin', seviye: 8 },
  { id: 'kostum-tac', tur: 'kostum', ad: 'Piksel taç', seviye: 10 },
  { id: 'kostum-ressam', tur: 'kostum', ad: 'Ressam beresi', rozet: 'secki' },
  // Unvanlar (serbest yazı yok: hakaret ve taklit denetimi gerekmesin)
  { id: 'unvan-yeni', tur: 'unvan', ad: 'Yeni gelen', seviye: 1 },
  { id: 'unvan-pikselci', tur: 'unvan', ad: 'Pikselci', seviye: 2 },
  { id: 'unvan-animasyoncu', tur: 'unvan', ad: 'Animasyoncu', seviye: 5 },
  { id: 'unvan-kadranci', tur: 'unvan', ad: 'Kadran ustası', rozet: 'kadranci' },
  { id: 'unvan-gifci', tur: 'unvan', ad: 'GIF ustası', rozet: 'gifci' },
  { id: 'unvan-tema', tur: 'unvan', ad: 'Tema avcısı', rozet: 'tema-5' },
  { id: 'unvan-nobetci', tur: 'unvan', ad: 'Atölye nöbetçisi', rozet: 'nobetci' },
  { id: 'unvan-usta', tur: 'unvan', ad: 'Atölye ustası', seviye: 9 },
] as const;

export function kozmetikAcikMi(k: Kozmetik, seviyeNo: number, rozetler: readonly string[]): boolean {
  if (k.rozet) return rozetler.includes(k.rozet);
  return seviyeNo >= (k.seviye ?? 1);
}

// ---------- Kötüye kullanım sınırları (sunucu uygular, /rank sayfası anlatır) ----------

export const SINIRLAR = {
  /** Kullanıcı başına günde en çok yükleme */
  gunlukYukleme: 10,
  /** Kullanıcı başına günde en çok oy */
  gunlukOy: 200,
  /** Kullanıcı başına günde en çok yorum */
  gunlukYorum: 60,
  /** Kullanıcı başına günde en çok bildirim */
  gunlukBildirim: 20,
  /** Aynı işe kısa sürede gelen oy, bu sayıyı aşarsa ve çoğu yeni hesaptan gelirse işin oyları incelemeye düşer */
  oyPatlamasiSaatlik: 60,
  /** Boş çıkan bildirim sayısı bunu geçerse bildirim hakkı 30 gün kapanır */
  bosBildirimEsigi: 5,
} as const;
