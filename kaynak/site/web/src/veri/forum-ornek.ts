// ÖRNEK forum içeriği: forumun nasıl çalıştığını göstermek için, kurucuyla yapılan gerçek tasarım konuşmalarından derlendi.
// Sayfalarda "örnek" diye işaretlenir. Sunucu açılınca (PUBLIC_API) gerçek konular gelir, bu dosya kaldırılır.
import { uretAvatar } from './atolye-avatar';

export const KATEGORILER = [
  { id: 'genel', ad: 'Genel', alt: 'Kıpır, Pıtır ve her şey hakkında sohbet.' },
  { id: 'oyunlar', ad: 'Oyunlar', alt: 'Oyun önerileri, rekorlar, hatalar.' },
  { id: 'atolye', ad: 'Atölye', alt: 'Eserlerin için geri bildirim iste, birlikte üret.' },
  { id: 'donanim', ad: 'Donanım', alt: 'Kasa, kordon, tuş kızağı, baskı ve tamir.' },
  { id: 'yardim', ad: 'Yardım', alt: 'Kurulum ve bağlantı soruları.' },
] as const;

type Rol = 'kurucu' | 'ekip' | 'uye';
export const KISILER: Record<string, { ad: string; rol: Rol; unvan: string }> = {
  kurucu: { ad: 'kurucu', rol: 'kurucu', unvan: "Kıpır'ın kurucusu" },
  kipir: { ad: 'kipir', rol: 'ekip', unvan: 'Kıpır ekibi' },
  tasarim: { ad: 'tasarim', rol: 'ekip', unvan: 'Arayüz ve Pıtır' },
  donanim: { ad: 'donanim', rol: 'ekip', unvan: 'Kasa ve kart' },
};
export const avatar = (ad: string) => uretAvatar(ad);

export interface Yazi { yazar: keyof typeof KISILER; tarih: string; metin: string[] }
export interface Konu { id: string; kategori: string; baslik: string; sabit?: boolean; cozuldu?: boolean; yazilar: Yazi[] }

export const KONULAR: Konu[] = [
  {
    id: 'urunun-adi-kipir', kategori: 'genel', baslik: 'Ürünün adı artık Kıpır', sabit: true,
    yazilar: [
      { yazar: 'kipir', tarih: '2026-11-30T23:40', metin: ['Anahtarlık olarak başlayan cihazın adı artık Kıpır. Anahtarlık, takılma biçimlerinden yalnız biri: bilekte saat, cepte konsol, çantada ekran da olabiliyor.', 'İçinde yaşayan küçük robotun adı Pıtır.'] },
      { yazar: 'kurucu', tarih: '2026-11-30T23:52', metin: ['Güzel. Artık her yerde "anahtarlık" demeyelim, ürün olarak gösterelim.'] },
    ],
  },
  {
    id: 'oyun-kismi-acilsin-mi', kategori: 'donanim', baslik: 'Oyun kısmı açılıp kapansın mı, mıknatısla mı takılsın?', cozuldu: true,
    yazilar: [
      { yazar: 'kurucu', tarih: '2026-12-01T00:20', metin: ['Oyun konsolu gibi olsun demiştim: kordon olacak, oyun kısmı da açılıp kapanabilecek.', 'Mıknatıslı da olur, ona da okeyim; ama kaybolmaması için bir şey yapmalı.'] },
      { yazar: 'donanim', tarih: '2026-12-01T00:38', metin: ['Üç yolu karşılaştırdım: raylı kızak, alttan menteşeli kapak, arkaya mıknatısla yapışan parça.', 'Seçtiğim: gövdenin arkasında 30 mm kayan raylı kızak. Mıknatıs yalnız açık ve kapalı uçta tutuyor, ray sonundaki durdurucu yüzünden kızak gövdeden ayrılmıyor, yani kaybolmuyor. Kapalıyken 12,2 mm kalınlık.'] },
      { yazar: 'kurucu', tarih: '2026-12-01T01:02', metin: ['Kol saatindeyken tuş takımı oyun zevkini bozmaz mı? Ayrıca takılabilse iyi olur, herkes böyle kullanmayabilir.'] },
      { yazar: 'kipir', tarih: '2026-12-01T01:05', metin: ['Bilekte oynamak rahat değil, haklısın. Kordon kulakları kızakta ve kordon hızlı pimle takılıyor: birkaç saniyede sökülür, Kıpır avucunda küçük bir konsol olur. Bilekte saat, elde konsol.'] },
    ],
  },
  {
    id: 'pitirin-gozleri', kategori: 'atolye', baslik: 'Pıtır\'ın gözleri ayrı oynamalı',
    yazilar: [
      { yazar: 'kurucu', tarih: '2026-12-01T00:45', metin: ['Gözü ayrı oynayabilmeli, böyle bitişik olmaz. Gözler matematiksel oynasın, ağızla sıkışmasın.', 'Mimiklere sabit resme sıkıştırma efekti atarak çizmemeliyiz, farklı unsurlar olmalılar. Tamagotchi için de bir davranış ağacı lazım.'] },
      { yazar: 'tasarim', tarih: '2026-12-01T00:53', metin: ['Yaptım: gözler, kaşlar, ağız ve yanaklar artık ayrı unsurlar, her birinin yeri ayrı hesaplanıyor. Üstüne göz matematiği geldi (yay, sekme, kırpma, nefes) ve 12 yeni bağımsız göz hareketi.', 'Pıtır artık bir davranış ağacıyla yaşıyor: acıkınca, sıkılınca, uykusu gelince kendisi tepki veriyor.'] },
    ],
  },
  {
    id: 'sehir-gece', kategori: 'oyunlar', baslik: 'Şehir oyununda gece olunca neler oluyor?',
    yazilar: [
      { yazar: 'kipir', tarih: '2026-12-01T00:30', metin: ['Şehirde bir gün 6 dakika sürüyor. Gece pencereler ve sokak lambaları yanıyor, arabaların farları açılıyor. Bazen meydanda havai fişek patlıyor; bir keresinde arkasından bir UFO çekiciyle çekildi.'] },
      { yazar: 'kurucu', tarih: '2026-12-01T00:41', metin: ['Olay çeşidi artsın. Trafik, acil durum, şenlik gibi şeyler de olsun.'] },
      { yazar: 'kipir', tarih: '2026-12-01T00:44', metin: ['Şu an 24 olay var; trafik, acil, doğa, şenlik ve iş paketleri boş. Buraya fikir yazarsanız olay paketlerine ekleriz.'] },
    ],
  },
  {
    id: 'ekran-modu-adi', kategori: 'genel', baslik: '"Ekran" modunun adı "Galeri" olsun mu?',
    yazilar: [
      { yazar: 'tasarim', tarih: '2026-12-01T00:31', metin: ['Fotoğraf ve GIF gösteren modun adı şimdilik "Ekran". Ama her mod bir ekran; "Galeri" daha açık olabilir. Siz ne dersiniz?'] },
    ],
  },
  {
    id: 'hotspot-gorunmuyor', kategori: 'yardim', baslik: 'Kıpır telefon hotspot\'umu görmüyor', cozuldu: true,
    yazilar: [
      { yazar: 'kurucu', tarih: '2026-11-12T15:40', metin: ['Telefonumun hotspot\'una bağlanamıyor, listede bile çıkmıyor.'] },
      { yazar: 'kipir', tarih: '2026-11-12T15:52', metin: ['Kıpır yalnız 2.4 GHz ağları görür. Hotspot ayarlarında "2.4 GHz" ya da "Uyumluluğu artır" seçeneğini aç; telefon 5 GHz\'deyken Kıpır onu göremez.'] },
      { yazar: 'kurucu', tarih: '2026-11-12T16:03', metin: ['Oldu, bağlandı.'] },
    ],
  },
];

export const sonEtkinlik = (k: Konu) => k.yazilar[k.yazilar.length - 1].tarih;
export const tarihYaz = (t: string) => {
  const d = new Date(t);
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }) + ' ' + d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
};
