// Yükleme kuralları: tür, dosya biçimi, boyut, etiket, lisans. Sunucu uygular; site /atolye/yukle formu aynı dosyayı okur.
// Saf modül.

export type IsTuru = 'resim' | 'gif' | 'saat' | 'oyun';

export interface TurKurali {
  id: IsTuru;
  ad: string;
  /** Kabul edilen MIME türleri */
  mime: readonly string[];
  /** Dosya uzantıları (form accept) */
  uzanti: readonly string[];
  enCokBayt: number;
  /** Herkese açık yayın mı, yoksa ekibe özel öneri mi (oyun kodu imzasız yayınlanmaz) */
  ozel: boolean;
  not: string;
}

const KB = 1024;
const MB = 1024 * KB;

export const TURLER: readonly TurKurali[] = [
  {
    id: 'resim', ad: 'Resim', mime: ['image/png', 'image/jpeg'], uzanti: ['.png', '.jpg', '.jpeg'], enCokBayt: 4 * MB, ozel: false,
    not: 'Fotoğraf ya da piksel çizim. Kişi fotoğrafı olmaz.',
  },
  {
    id: 'gif', ad: 'GIF', mime: ['image/gif'], uzanti: ['.gif'], enCokBayt: 1 * MB, ozel: false,
    not: 'Hareketli çizim ya da kısa döngü. Ekran ölçüsünde çizilenler en net görünür.',
  },
  {
    id: 'saat', ad: 'Saat kadranı', mime: ['image/png'], uzanti: ['.png'], enCokBayt: 512 * KB, ozel: false,
    not: 'İbresiz kadran görseli. İbreleri Kıpır kendisi çizer.',
  },
  {
    id: 'oyun', ad: 'Oyun', mime: ['application/zip'], uzanti: ['.zip'], enCokBayt: 2 * MB, ozel: true,
    not: 'Kaynak kodu ya da fikir notu. Herkese açılmaz: ekip inceler, kartta dener, imzalarsa yayınlanır.',
  },
] as const;

export function turKurali(t: string): TurKurali | undefined {
  return TURLER.find((x) => x.id === t);
}

export const BASLIK = { enAz: 2, enCok: 48 } as const;
export const ACIKLAMA_EN_COK = 600;
export const ETIKET = { enCok: 5, enCokUzunluk: 20 } as const;
export const YORUM_EN_COK = 1000;
export const TANITIM_EN_COK = 160;
export const TAKMA_AD = { enAz: 3, enCok: 20, desen: /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/ } as const;
/** Alınamayan takma adlar (taklit ve karışıklık) */
export const AYRILMIS_ADLAR = ['kipir', 'pitir', 'admin', 'yonetici', 'yonetim', 'ekip', 'destek', 'resmi', 'api', 'giris', 'u', 'atolye'] as const;

export interface Lisans { id: string; ad: string; kisa: string }

export const LISANSLAR: readonly Lisans[] = [
  { id: 'cc-by-4.0', ad: 'CC BY 4.0', kisa: 'Herkes kullanabilir, adını anarak.' },
  { id: 'cc-by-nc-4.0', ad: 'CC BY-NC 4.0', kisa: 'Adını anarak, ticari olmayan kullanım.' },
  { id: 'cc0', ad: 'CC0', kisa: 'Hiçbir koşul yok, kamu malı gibi.' },
  { id: 'kisisel', ad: 'Yalnız Kıpır\'da gösterim', kisa: 'Başkaları kendi Kıpır\'ına gönderebilir; başka yerde kullanamaz.' },
] as const;

/** Etiketi sadeleştir: küçük harf (Türkçe), boşlukları tek tire değil tek boşluk, baş/son boşluk yok */
export function etiketSadelestir(ham: string): string {
  return ham.toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim().slice(0, ETIKET.enCokUzunluk);
}

/** Adres için ASCII kısa ad: "doğa" -> "doga" */
export function kisaAd(ham: string): string {
  const harita: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
  return ham
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşüâîû]/g, (h) => harita[h] ?? h)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
