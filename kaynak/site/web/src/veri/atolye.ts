// Atölye verisi. Sunucu yokken tek gerçek içerik: ogeler.json'daki resmî işler, "Kıpır ekibi" (/u/kipir) adına.
// Kullanıcı, oy, yorum, sayı UYDURULMAZ. Sayılar yalnız PUBLIC_API ayarlıyken sunucudan gelir.
import veri from './ogeler.json';
import { TURLER, LISANSLAR, kisaAd, type IsTuru } from '../../../sunucu/src/kurallar';

export { TURLER, LISANSLAR, kisaAd };
export type { IsTuru };

export type Sekme = 'populer' | 'yeni' | 'gonderilen' | 'takip';
export const SEKMELER: readonly { id: Sekme; ad: string; bos: string }[] = [
  { id: 'populer', ad: 'Popüler', bos: 'Oylar hesaplar açılınca sayılacak. Şimdilik en yeniler önde.' },
  { id: 'yeni', ad: 'Yeni', bos: '' },
  { id: 'gonderilen', ad: 'En çok gönderilen', bos: 'Gönderim sayıları hesaplar açılınca tutulacak. Şimdilik en yeniler önde.' },
  { id: 'takip', ad: 'Takip ettiklerin', bos: '' },
];

export const ARALIKLAR = [
  { id: 'tum', ad: 'Tüm zamanlar' },
  { id: 'ay', ad: 'Son 30 gün' },
  { id: 'hafta', ad: 'Son 7 gün' },
] as const;

export interface Yazar {
  ad: string;
  gorunen: string;
  unvan: string;
  /** tokens.css belirteci */
  serit: string;
  resmi: boolean;
  tanitim: string;
  /** 8x8 = 64 karakter, her biri `palet` dizisinde sıra; '0' boş */
  avatar: string;
  palet: readonly string[];
}

// Kıpır'ın kendisi, 8x8: kasa, ekran, iki piksel, tuş.
const KIPIR_AVATAR = [
  '01111110',
  '12222221',
  '12224221',
  '12322221',
  '12222221',
  '11111111',
  '11111551',
  '01111110',
].join('');

export const RESMI: Yazar = {
  ad: 'kipir',
  gorunen: 'Kıpır ekibi',
  unvan: 'Resmî atölye',
  serit: 'mandalina',
  resmi: true,
  tanitim: 'Kıpır\'ı yapan ekip. Buradaki işler cihaz için hazırlanan resmî ekranlar; topluluk işleri yükleme açılınca yanlarına gelecek.',
  avatar: KIPIR_AVATAR,
  palet: ['', 'kasa', 'ekran', 'gunes', 'mandalina', 'murekkep'],
};

export const YAZARLAR: Record<string, Yazar> = { kipir: RESMI };

export interface AtolyeIs {
  id: string;
  baslik: string;
  alt: string;
  aciklama: string;
  tur: IsTuru;
  /** 'yayinda': uygulamadan gönderilebilir; 'denemede': kartta deneniyor */
  durum: 'yayinda' | 'denemede';
  yazar: string;
  etiketler: string[];
  /** ISO tarih; denemedekilerde yok */
  eklendi?: string;
  kontrol: string;
  /** Önizleme dosyası (site köküne göre) */
  onizleme: string;
}

// Resmî işlerin konu etiketleri (sayı değil, betimleme). Kaynak: ogeler.json'daki açıklamalar.
const ETIKETLER: Record<string, string[]> = {
  sarkac: ['fizik'],
  diyalog: ['karakter'],
  mantar: ['doğa', 'simülasyon'],
  lav: ['sakin'],
  pinpon: ['spor', 'bot'],
  saat: ['kadran'],
  akvaryum: ['doğa', 'sakin'],
  dama: ['klasik', 'bot'],
  hayat: ['simülasyon', 'klasik'],
  karinca: ['doğa', 'simülasyon'],
  kum: ['fizik', 'simülasyon'],
  labirent: ['bulmaca', 'bot'],
  tugla: ['klasik', 'bot'],
  yilan: ['klasik', 'bot'],
};

export const ISLER: AtolyeIs[] = veri.ogeler.map((o) => ({
  id: o.id,
  baslik: o.ad,
  alt: o.alt,
  aciklama: o.aciklama,
  tur: (o.tur === 'saat' ? 'saat' : 'oyun') as IsTuru,
  durum: o.durum === 'yayinda' ? 'yayinda' : 'denemede',
  yazar: 'kipir',
  etiketler: ETIKETLER[o.id] ?? [],
  eklendi: 'eklendi' in o ? (o as { eklendi?: string }).eklendi : undefined,
  kontrol: o.kontrol ?? '',
  onizleme: `/medya/oyun/${o.id}.gif`,
}));

/** Varsayılan sıra: yayındakiler önce, sonra en yeni; denemedekiler ada göre */
export function varsayilanSira(a: AtolyeIs, b: AtolyeIs): number {
  if (a.durum !== b.durum) return a.durum === 'yayinda' ? -1 : 1;
  if (a.eklendi && b.eklendi && a.eklendi !== b.eklendi) return a.eklendi < b.eklendi ? 1 : -1;
  return a.baslik.localeCompare(b.baslik, 'tr');
}

export const SIRALI_ISLER = [...ISLER].sort(varsayilanSira);

export const TUM_ETIKETLER: string[] = [...new Set(ISLER.flatMap((i) => i.etiketler))].sort((a, b) => a.localeCompare(b, 'tr'));

export function turAdi(t: IsTuru): string {
  return TURLER.find((x) => x.id === t)?.ad ?? t;
}

const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
export function tarihYaz(iso?: string): string {
  if (!iso) return '';
  const [y, a, g] = iso.split('-').map(Number);
  return `${g} ${AYLAR[a - 1]} ${y}`;
}

export { uretAvatar } from './atolye-avatar';
