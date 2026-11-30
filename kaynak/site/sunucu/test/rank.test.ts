import { describe, it, expect } from 'vitest';
import {
  SEVIYELER, XP_KURALLARI, ROZETLER, KOZMETIKLER, seviyeBul, tavanliMiktar, xpSaydirirMi, rozetHakki, kozmetikAcikMi,
  XP_ICIN_HESAP_YASI_SAAT, type Istatistik,
} from '../src/rank';

const bos: Istatistik = {
  yayinlanan: 0, turler: { resim: 0, gif: 0, saat: 0, oyun: 0 }, enCokOy: 0, temaKatilim: 0, temaSecilen: 0, yararliBildirim: 0, kurucu: false,
};

describe('seviyeler', () => {
  it('eşikler artan, ilk eşik 0, numaralar 1..10', () => {
    expect(SEVIYELER[0].esik).toBe(0);
    SEVIYELER.forEach((s, i) => {
      expect(s.no).toBe(i + 1);
      if (i) expect(s.esik).toBeGreaterThan(SEVIYELER[i - 1].esik);
    });
  });

  it('seviyeBul: sınırlarda doğru seviye ve ilerleme', () => {
    expect(seviyeBul(0)).toMatchObject({ seviye: { no: 1 }, ilerleme: 0, kalan: 40 });
    expect(seviyeBul(39).seviye.no).toBe(1);
    expect(seviyeBul(40)).toMatchObject({ seviye: { no: 2 }, ilerleme: 0 });
    expect(seviyeBul(80).ilerleme).toBeCloseTo(0.5);
    const son = SEVIYELER[SEVIYELER.length - 1];
    expect(seviyeBul(son.esik)).toMatchObject({ seviye: { no: 10 }, sonraki: null, ilerleme: 1, kalan: 0 });
    expect(seviyeBul(999999).seviye.no).toBe(10);
  });

  it('seviyeBul: eksi, kesirli, NaN güvenli', () => {
    expect(seviyeBul(-50)).toMatchObject({ xp: 0, seviye: { no: 1 } });
    expect(seviyeBul(40.9).xp).toBe(40);
    expect(seviyeBul(Number.NaN).xp).toBe(0);
  });
});

describe('XP kuralları ve günlük tavan', () => {
  it('her kaynak bir kez tanımlı; ceza yalnız is_kaldirildi', () => {
    const k = XP_KURALLARI.map((x) => x.kaynak);
    expect(new Set(k).size).toBe(k.length);
    expect(XP_KURALLARI.filter((x) => x.miktar < 0).map((x) => x.kaynak)).toEqual(['is_kaldirildi']);
  });

  it('tavan: dolana kadar tam, sonra kısmi, sonra 0', () => {
    expect(tavanliMiktar('oy_alindi', 0)).toBe(2);
    expect(tavanliMiktar('oy_alindi', 59)).toBe(1);
    expect(tavanliMiktar('oy_alindi', 60)).toBe(0);
    expect(tavanliMiktar('oy_alindi', 500)).toBe(0);
    expect(tavanliMiktar('is_yayinlandi', 50)).toBe(25);
    expect(tavanliMiktar('is_yayinlandi', 75)).toBe(0);
  });

  it('tavansız kaynak ve ceza tavana takılmaz', () => {
    expect(tavanliMiktar('tema_secildi', 10_000)).toBe(50);
    expect(tavanliMiktar('is_kaldirildi', 10_000)).toBe(-50);
    expect(tavanliMiktar('is_kaldirildi', 0, -120)).toBe(-120);
  });

  it('bir günde bir kullanıcının oy XP\'si tavanı aşmaz (200 oy simülasyonu)', () => {
    let toplam = 0;
    for (let i = 0; i < 200; i++) toplam += tavanliMiktar('oy_alindi', toplam);
    expect(toplam).toBe(60);
  });
});

describe('oy ve gönderim XP koşulu', () => {
  const sahip = 'sahip';
  it('kendi işine oy XP saydırmaz', () => {
    expect(xpSaydirirMi({ kullaniciId: sahip, hesapYasiSaat: 1000, dogrulanmis: true }, sahip)).toBe(false);
  });
  it('genç ya da doğrulanmamış hesap saydırmaz', () => {
    expect(xpSaydirirMi({ kullaniciId: 'a', hesapYasiSaat: XP_ICIN_HESAP_YASI_SAAT - 1, dogrulanmis: true }, sahip)).toBe(false);
    expect(xpSaydirirMi({ kullaniciId: 'a', hesapYasiSaat: 1000, dogrulanmis: false }, sahip)).toBe(false);
  });
  it('yeterince yaşlı, doğrulanmış başka hesap saydırır', () => {
    expect(xpSaydirirMi({ kullaniciId: 'a', hesapYasiSaat: XP_ICIN_HESAP_YASI_SAAT, dogrulanmis: true }, sahip)).toBe(true);
  });
});

describe('rozetler', () => {
  it('boş istatistik: rozet yok', () => {
    expect(rozetHakki(bos)).toEqual([]);
  });
  it('koşullar', () => {
    expect(rozetHakki({ ...bos, yayinlanan: 1, turler: { ...bos.turler, resim: 1 } })).toEqual(['ilk-is']);
    expect(rozetHakki({ ...bos, kurucu: true })).toContain('kurucu');
    const cok = rozetHakki({ ...bos, yayinlanan: 9, turler: { resim: 1, gif: 5, saat: 3, oyun: 0 } });
    expect(cok).toEqual(expect.arrayContaining(['ilk-is', 'gifci', 'kadranci', 'cok-yonlu']));
    expect(rozetHakki({ ...bos, enCokOy: 99 })).not.toContain('yuz-oy');
    expect(rozetHakki({ ...bos, enCokOy: 100 })).toContain('yuz-oy');
    expect(rozetHakki({ ...bos, yararliBildirim: 5 })).toContain('nobetci');
  });
  it('rozet kimlikleri tekil', () => {
    expect(new Set(ROZETLER.map((r) => r.id)).size).toBe(ROZETLER.length);
  });
});

describe('kozmetik', () => {
  it('kimlikler tekil; rozetle açılanlar var olan rozete bağlı; seviyeler 1..10', () => {
    expect(new Set(KOZMETIKLER.map((k) => k.id)).size).toBe(KOZMETIKLER.length);
    for (const k of KOZMETIKLER) {
      if (k.rozet) expect(ROZETLER.some((r) => r.id === k.rozet)).toBe(true);
      else expect(k.seviye).toBeGreaterThanOrEqual(1);
      if (k.seviye) expect(k.seviye).toBeLessThanOrEqual(10);
    }
  });
  it('yeni hesap (Sv1, rozetsiz): yalnız Sv1 süsleri açık', () => {
    const acik = KOZMETIKLER.filter((k) => kozmetikAcikMi(k, 1, []));
    expect(acik.every((k) => k.seviye === 1 && !k.rozet)).toBe(true);
    expect(acik.some((k) => k.tur === 'unvan')).toBe(true);
    expect(acik.filter((k) => k.tur === 'kostum')).toEqual([]);
  });
  it('rozetle açılan süs seviyeyle açılmaz', () => {
    const nobet = KOZMETIKLER.find((k) => k.id === 'cerceve-nobet')!;
    expect(kozmetikAcikMi(nobet, 10, [])).toBe(false);
    expect(kozmetikAcikMi(nobet, 1, ['nobetci'])).toBe(true);
  });
});
