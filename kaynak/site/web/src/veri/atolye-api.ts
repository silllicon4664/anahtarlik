// Atölye API istemcisi (tarayıcıda çalışır). PUBLIC_API ayarlı değilse `canli` false olur ve sayfalar
// derlemede gömülen resmî veriyle çalışır; hiçbir istek atılmaz.
// Sözleşme: site/sunucu/src/index.ts (aynı alan adları). Oturum çerezi HttpOnly; site ile API aynı kayıtlı alan
// adında olmalı (ör. kipir.app + api.kipir.app), yoksa tarayıcı üçüncü taraf çerezi engeller (README).

const TABAN = ((import.meta.env.PUBLIC_API as string | undefined) ?? '').replace(/\/+$/, '');
export const canli = TABAN !== '';

export interface YazarOzet {
  ad: string;
  gorunen: string;
  avatar: string;
  palet: string[];
  seviye: number | null;
  resmi: boolean;
}

export interface IsOzet {
  id: string;
  baslik: string;
  alt: string;
  tur: 'resim' | 'gif' | 'saat' | 'oyun';
  etiketler: string[];
  yazar: YazarOzet;
  oy: number;
  gonderim: number;
  eklendi: string;
  onizleme: string;
  /** Oturum açıksa: bu kullanıcı oy vermiş mi */
  oyum?: boolean;
}

export interface IsAyrinti extends IsOzet {
  aciklama: string;
  lisans: string;
  abone: number;
  aboneyim?: boolean;
  surumler: { no: number; not: string; tarih: string }[];
}

export interface Kullanici {
  id: string;
  ad: string;
  gorunen: string;
  avatar: string;
  palet: string[];
  seviye: number;
  xp: number;
  rol: 'uye' | 'yonetici';
}

export interface Profil {
  ad: string;
  gorunen: string;
  unvan: string;
  tanitim: string;
  serit: string;
  avatar: string;
  palet: string[];
  cerceve: string | null;
  kostum: string | null;
  resmi: boolean;
  xp: number;
  rozetler: string[];
  vitrinRozet: string[];
  vitrin: IsOzet[];
  isler: IsOzet[];
  koleksiyonlar: { id: string; ad: string; isSayisi: number }[];
  katildi: string;
}

export class ApiHatasi extends Error {
  constructor(public durum: number, public kod: string, mesaj: string) {
    super(mesaj);
  }
}

async function istek<T>(yol: string, secenek: RequestInit = {}): Promise<T> {
  if (!canli) throw new ApiHatasi(0, 'kapali', 'Sunucu henüz açık değil.');
  const basliklar: Record<string, string> = { 'X-Kipir': '1' };
  if (secenek.body && typeof secenek.body === 'string') basliklar['Content-Type'] = 'application/json';
  const yanit = await fetch(`${TABAN}/api/v1${yol}`, {
    credentials: 'include',
    ...secenek,
    headers: { ...basliklar, ...(secenek.headers as Record<string, string> | undefined) },
  });
  const govde = await yanit.json().catch(() => ({}));
  if (!yanit.ok) {
    const g = govde as { kod?: string; hata?: string };
    throw new ApiHatasi(yanit.status, g.kod ?? 'hata', g.hata ?? 'Bir şey ters gitti, biraz sonra yeniden dene.');
  }
  return govde as T;
}

const json = (veri: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(veri) });

export const api = {
  oturum: () => istek<{ kullanici: Kullanici | null }>('/oturum'),
  cikis: () => istek<{ ok: true }>('/auth/cikis', { method: 'POST' }),
  saglayiciAdresi: (s: 'github' | 'google', donus: string) =>
    `${TABAN}/api/v1/auth/${s}/basla?donus=${encodeURIComponent(donus)}`,
  epostaKod: (eposta: string) => istek<{ ok: true }>('/auth/eposta/kod', json({ eposta })),
  epostaDogrula: (eposta: string, kod: string) =>
    istek<{ durum: 'giris' | 'kayit' }>('/auth/eposta/dogrula', json({ eposta, kod })),
  /** Kayıt adımı: kimlik doğrulandıktan sonra sunucunun koyduğu kısa ömürlü HttpOnly kayıt çerezini kullanır */
  kayit: (v: { ad: string; kvkk: boolean; yas: '16+' | 'veli' }) =>
    istek<{ kullanici: Kullanici }>('/auth/kayit', json(v)),
  adBos: (ad: string) => istek<{ bos: boolean; neden?: string }>(`/auth/ad?ad=${encodeURIComponent(ad)}`),

  isler: (p: { sekme: string; tur?: string; etiket?: string; q?: string; aralik?: string; imlec?: string }) => {
    const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]);
    return istek<{ isler: IsOzet[]; sonraki: string | null }>(`/isler?${qs}`);
  },
  is: (id: string) => istek<{ is: IsAyrinti }>(`/isler/${encodeURIComponent(id)}`),
  oy: (id: string, ver: boolean) =>
    istek<{ oy: number; oyum: boolean }>(`/isler/${encodeURIComponent(id)}/oy`, { method: ver ? 'POST' : 'DELETE' }),
  abone: (id: string, ol: boolean) =>
    istek<{ abone: number; aboneyim: boolean }>(`/isler/${encodeURIComponent(id)}/abone`, { method: ol ? 'POST' : 'DELETE' }),
  yorumlar: (id: string) =>
    istek<{ yorumlar: { id: string; yazar: YazarOzet; metin: string; tarih: string }[] }>(`/isler/${encodeURIComponent(id)}/yorumlar`),
  yorumYaz: (id: string, metin: string) => istek<{ id: string }>(`/isler/${encodeURIComponent(id)}/yorumlar`, json({ metin })),
  bildir: (hedefTur: 'is' | 'yorum' | 'kullanici', hedefId: string, neden: string, aciklama: string) =>
    istek<{ ok: true }>('/bildir', json({ hedefTur, hedefId, neden, aciklama })),
  koleksiyonlarim: () => istek<{ koleksiyonlar: { id: string; ad: string }[] }>('/ben/koleksiyonlar'),
  koleksiyonaEkle: (kolId: string, isId: string) =>
    istek<{ ok: true }>(`/koleksiyonlar/${encodeURIComponent(kolId)}/isler`, json({ isId })),
  koleksiyonAc: (ad: string) => istek<{ id: string }>('/koleksiyonlar', json({ ad, herkeseAcik: true })),

  profil: (ad: string) => istek<{ profil: Profil }>(`/u/${encodeURIComponent(ad)}`),

  yuklemeBaslat: (meta: {
    tur: string; baslik: string; aciklama: string; etiketler: string[]; lisans: string;
    yas: '16+' | 'veli'; hak: boolean; kisiYok: boolean; boyut: number; mime: string;
  }) => istek<{ is: { id: string }; yukleme: { adres: string; bitis: string } }>('/isler', json(meta)),
  dosyaGonder: async (adres: string, dosya: File) => {
    const y = await fetch(adres, { method: 'PUT', body: dosya, credentials: 'include', headers: { 'Content-Type': dosya.type, 'X-Kipir': '1' } });
    const g = await y.json().catch(() => ({}));
    if (!y.ok) throw new ApiHatasi(y.status, (g as { kod?: string }).kod ?? 'hata', (g as { hata?: string }).hata ?? 'Yükleme olmadı.');
    return g as { durum: string };
  },
};

/** Oturumu bir kez sorar, sonucu sayfa boyunca saklar. Sunucu kapalıysa null. */
let oturumSozu: Promise<Kullanici | null> | null = null;
export function oturum(): Promise<Kullanici | null> {
  if (!canli) return Promise.resolve(null);
  oturumSozu ??= api.oturum().then((o) => o.kullanici).catch(() => null);
  return oturumSozu;
}
