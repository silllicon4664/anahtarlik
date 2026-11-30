import { describe, it, expect } from 'vitest';
import { gecis, taramaOlayi, herkeseAcik, sahibeGorunur, DURUMLAR, ESIK, type Durum, type Olay, type Aktor } from '../src/durum';

/** Bir olay dizisini uygular; her adım başarılı olmalı */
function yurut(baslangic: Durum, adimlar: [Olay, Aktor][]): Durum {
  let d = baslangic;
  for (const [o, a] of adimlar) {
    const g = gecis(d, o, a);
    if (!g.ok) throw new Error(`${d} --${o}/${a}--> ${g.hata}`);
    d = g.durum;
  }
  return d;
}

describe('durum makinesi: mutlu yol', () => {
  it('beklemede -> taraniyor -> inceleme -> yayinda', () => {
    expect(yurut('beklemede', [['dosya_geldi', 'sistem'], ['tarama_temiz', 'sistem'], ['onayla', 'yonetici']])).toBe('yayinda');
  });
  it('şüpheli tarama da insana gider, yayına değil', () => {
    expect(yurut('beklemede', [['dosya_geldi', 'sistem'], ['tarama_supheli', 'sistem']])).toBe('inceleme');
  });
  it('bildirilen yayındaki iş gizlenir, incelemeden sonra geri döner', () => {
    expect(yurut('yayinda', [['bildirildi', 'sistem'], ['onayla', 'yonetici']])).toBe('yayinda');
  });
  it('ret -> itiraz -> inceleme -> yayinda', () => {
    expect(yurut('ret', [['itiraz_kabul', 'yonetici'], ['onayla', 'yonetici']])).toBe('yayinda');
  });
});

describe('durum makinesi: yasaklar', () => {
  it('hiçbir durumdan yönetici onayı olmadan yayına çıkılmaz', () => {
    for (const d of DURUMLAR) {
      for (const a of ['sistem', 'sahip'] as const) {
        for (const o of ['onayla', 'tarama_temiz', 'dosya_geldi', 'itiraz_kabul'] as Olay[]) {
          const g = gecis(d, o, a);
          if (g.ok) expect(g.durum).not.toBe('yayinda');
        }
      }
    }
  });
  it('taramadan doğrudan yayına geçiş yok', () => {
    expect(gecis('taraniyor', 'onayla', 'yonetici').ok).toBe(false);
  });
  it('sahip kendi işini onaylayamaz', () => {
    const g = gecis('inceleme', 'onayla', 'sahip');
    expect(g.ok).toBe(false);
  });
  it('kilitli son durumdur: hiçbir olay çıkaramaz', () => {
    const olaylar: Olay[] = ['dosya_geldi', 'tarama_temiz', 'tarama_supheli', 'tarama_ret', 'csam_eslesme', 'onayla', 'reddet', 'kilitle', 'bildirildi', 'kaldir', 'itiraz_kabul'];
    for (const o of olaylar) for (const a of ['sistem', 'sahip', 'yonetici'] as const) expect(gecis('kilitli', o, a).ok).toBe(false);
  });
  it('kaldırılan iş geri gelmez (yalnız kilitlenebilir)', () => {
    expect(gecis('kaldirildi', 'onayla', 'yonetici').ok).toBe(false);
    expect(gecis('kaldirildi', 'kilitle', 'yonetici')).toEqual({ ok: true, durum: 'kilitli' });
  });
  it('CSAM özet eşleşmesi taramada, incelemede ve yayında kilitler', () => {
    for (const d of ['taraniyor', 'inceleme', 'yayinda'] as Durum[]) expect(gecis(d, 'csam_eslesme', 'sistem')).toEqual({ ok: true, durum: 'kilitli' });
  });
  it('sahip yayındaki işini kaldırabilir, kilitleyemez', () => {
    expect(gecis('yayinda', 'kaldir', 'sahip')).toEqual({ ok: true, durum: 'kaldirildi' });
    expect(gecis('yayinda', 'kilitle', 'sahip').ok).toBe(false);
  });
});

describe('tarama eşikleri', () => {
  it('< 0.3 temiz, 0.3-0.85 şüpheli, > 0.85 ret', () => {
    expect(taramaOlayi(0)).toBe('tarama_temiz');
    expect(taramaOlayi(ESIK.temiz - 0.0001)).toBe('tarama_temiz');
    expect(taramaOlayi(ESIK.temiz)).toBe('tarama_supheli');
    expect(taramaOlayi(ESIK.ret)).toBe('tarama_supheli');
    expect(taramaOlayi(ESIK.ret + 0.0001)).toBe('tarama_ret');
    expect(taramaOlayi(1)).toBe('tarama_ret');
  });
  it('puan yoksa (tarayıcı yok / hata) şüpheli: insan bakar', () => {
    expect(taramaOlayi(null)).toBe('tarama_supheli');
    expect(taramaOlayi(undefined)).toBe('tarama_supheli');
    expect(taramaOlayi(Number.NaN)).toBe('tarama_supheli');
  });
});

describe('görünürlük', () => {
  it('herkese yalnız yayındaki', () => {
    expect(DURUMLAR.filter(herkeseAcik)).toEqual(['yayinda']);
  });
  it('sahibine kilitli ve kaldırılan dışında hepsi', () => {
    expect(DURUMLAR.filter((d) => !sahibeGorunur(d))).toEqual(['kaldirildi', 'kilitli']);
  });
});
