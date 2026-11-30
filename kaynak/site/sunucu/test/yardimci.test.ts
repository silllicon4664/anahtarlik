import { describe, it, expect } from 'vitest';
import { imzala, imzaCoz, sihirliTur, isoHafta, kimlik, altiHane, b64url, b64urlCoz, likeKac } from '../src/yardimci';
import { eslestir } from '../src/index';
import { kisaAd, etiketSadelestir, TAKMA_AD } from '../src/kurallar';
import { uretAvatar } from '../src/avatar';
import { sightenginePuani } from '../src/tarama';

const GIZLI = 'test-gizli-anahtar-en-az-32-bayt-uzunlukta!!';

describe('imzalı değer (yükleme adresi, OAuth durumu)', () => {
  it('imzala -> çöz, aynı yük', async () => {
    const t = await imzala(GIZLI, 'yukleme', { v: 'abc', b: 10 }, 60, 1000);
    expect(await imzaCoz(GIZLI, 'yukleme', t, 1001)).toEqual({ v: 'abc', b: 10 });
  });
  it('süresi geçmiş reddedilir', async () => {
    const t = await imzala(GIZLI, 'yukleme', { v: 'abc' }, 60, 1000);
    expect(await imzaCoz(GIZLI, 'yukleme', t, 1061)).toBeNull();
  });
  it('başka amaç, başka anahtar, değiştirilmiş yük reddedilir', async () => {
    const t = await imzala(GIZLI, 'yukleme', { v: 'abc' }, 60, 1000);
    expect(await imzaCoz(GIZLI, 'oauth', t, 1001)).toBeNull();
    expect(await imzaCoz(GIZLI + 'x', 'yukleme', t, 1001)).toBeNull();
    const [, bitis, imza] = t.split('.');
    const sahte = `${b64url(new TextEncoder().encode(JSON.stringify({ v: 'baska' })))}.${bitis}.${imza}`;
    expect(await imzaCoz(GIZLI, 'yukleme', sahte, 1001)).toBeNull();
    expect(await imzaCoz(GIZLI, 'yukleme', 'bozuk', 1001)).toBeNull();
  });
  it('b64url gidiş-dönüş', () => {
    const b = new Uint8Array([0, 255, 62, 63, 128, 1]);
    expect([...b64urlCoz(b64url(b))]).toEqual([...b]);
  });
});

describe('dosya türü (sihirli baytlar)', () => {
  it('png, jpeg, gif, zip', () => {
    expect(sihirliTur(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(sihirliTur(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sihirliTur(new TextEncoder().encode('GIF89a...'))).toBe('image/gif');
    expect(sihirliTur(new TextEncoder().encode('GIF87a...'))).toBe('image/gif');
    expect(sihirliTur(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe('application/zip');
  });
  it('uzantısı gif ama içi HTML olan dosya tanınmaz', () => {
    expect(sihirliTur(new TextEncoder().encode('<html><script>'))).toBeNull();
    expect(sihirliTur(new Uint8Array([]))).toBeNull();
  });
});

describe('küçük yardımcılar', () => {
  it('ISO hafta', () => {
    expect(isoHafta(new Date('2026-12-01T12:00:00Z'))).toBe('2026-W49');
    expect(isoHafta(new Date('2027-01-01T12:00:00Z'))).toBe('2026-W53');
    expect(isoHafta(new Date('2026-01-01T12:00:00Z'))).toBe('2026-W01');
  });
  it('kimlik ve kod biçimi', () => {
    expect(kimlik(12)).toMatch(/^[a-z2-9]{12}$/);
    for (let i = 0; i < 50; i++) expect(altiHane()).toMatch(/^\d{6}$/);
  });
  it('LIKE kaçışı', () => {
    expect(likeKac('50%_a\\b')).toBe('50\\%\\_a\\\\b');
  });
  it('etiket ve kısa ad (Türkçe)', () => {
    expect(kisaAd('Doğa Işığı')).toBe('doga-isigi');
    expect(kisaAd('  ŞÜPHELİ çöp  ')).toBe('supheli-cop');
    expect(etiketSadelestir('  GECE   Yarısı ')).toBe('gece yarısı');
  });
  it('takma ad deseni', () => {
    expect(TAKMA_AD.desen.test('piksel-kedi')).toBe(true);
    expect(TAKMA_AD.desen.test('-kedi')).toBe(false);
    expect(TAKMA_AD.desen.test('Kedi')).toBe(false);
    expect(TAKMA_AD.desen.test('kedi_1')).toBe(false);
  });
  it('avatar: aynı tohum aynı sonuç, simetrik, 64 karakter', () => {
    const a = uretAvatar('piksel-kedi');
    expect(a).toEqual(uretAvatar('piksel-kedi'));
    expect(a.avatar).toMatch(/^[0-3]{64}$/);
    for (let y = 0; y < 8; y++) {
      const s = a.avatar.slice(y * 8, y * 8 + 8);
      expect(s).toBe([...s].reverse().join(''));
    }
    expect(a.palet[0]).toBe('');
  });
  it('Sightengine puanı en kötü sınıftan [VARSAYIM: alan adları]', () => {
    expect(sightenginePuani({ nudity: { sexual_activity: 0.1, erotica: 0.6 }, gore: { prob: 0.2 } })).toBe(0.6);
    expect(sightenginePuani({})).toBeNull();
  });
});

describe('rotalar', () => {
  it('bilinen adresler eşleşir, parametreler çıkar', () => {
    const e = eslestir('GET', '/api/v1/isler/abcdef2345');
    expect(e && e !== 'yontem' && e.p).toEqual({ id: 'abcdef2345' });
    const u = eslestir('GET', '/api/v1/u/piksel-kedi');
    expect(u && u !== 'yontem' && u.p).toEqual({ ad: 'piksel-kedi' });
    const k = eslestir('DELETE', '/api/v1/koleksiyonlar/abcdef2345/isler/zyxwvu9876');
    expect(k && k !== 'yontem' && k.p).toEqual({ id: 'abcdef2345', isId: 'zyxwvu9876' });
  });
  it('yanlış yöntem ve bilinmeyen adres ayrılır', () => {
    expect(eslestir('PUT', '/api/v1/isler')).toBe('yontem');
    expect(eslestir('GET', '/api/v1/yok')).toBeNull();
    expect(eslestir('GET', '/api/v1/isler/../../ben')).toBeNull();
    expect(eslestir('GET', '/api/v1/u/BÜYÜK')).toBeNull();
  });
  it('HEAD, GET rotasını kullanır', () => {
    expect(eslestir('HEAD', '/api/v1/isler')).not.toBeNull();
  });
});
