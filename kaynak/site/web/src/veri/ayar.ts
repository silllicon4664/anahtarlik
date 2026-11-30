// Kunye ve yayin ayarlari. Bos alanlar sayfada "doldurulacak" olarak gorunur (5651 md. 3, KVKK md. 10).
export const AYAR = {
  siteAdi: 'Kıpır',
  apk: 'https://github.com/silllicon4664/anahtarlik/releases/latest/download/Anahtarlik.apk',
  apkBoyut: '56 MB',
  apkSha256: 'c9cb02ba5fe4b9e7a1feb1b9533c954f01466f1ccfe3cc1ca3512a855efa0646',
  sorumlu: '',
  adres: '',
  eposta: '',
  kep: '',
  guncelleme: '30 Kasım 2026',
} as const;

/** Taban yola gore adres: u('/kesfet') -> '/yeni/kesfet/' */
export function u(yol: string): string {
  if (/^(https?:|mailto:|#)/.test(yol)) return yol;
  const taban = import.meta.env.BASE_URL.replace(/\/$/, '');
  const [parca, capa] = yol.split('#');
  let p = parca.replace(/^\/+/, '');
  if (p && !/\.[a-z0-9]+$/i.test(p) && !p.endsWith('/')) p += '/';
  return `${taban}/${p}${capa ? '#' + capa : ''}`;
}

// Henüz yazılmamış sayfalara kırık bağlantı vermemek için: derlemede sayfa varsa true.
const sayfalar = import.meta.glob('/src/pages/**/*.astro');
export const sayfaVar = (yol: string) => Object.keys(sayfalar).some((k) => k === `/src/pages${yol}.astro` || k === `/src/pages${yol}/index.astro`);
