// Piksel avatar üretici. TEK KAYNAK: sunucu (yeni hesabın ilk avatarı) ve site (tarayıcıda deneme) aynı dosyayı kullanır.
// Saf modül.

export const AVATAR_PALETLERI: readonly (readonly string[])[] = [
  ['', 'mandalina', 'erik', 'gunes'],
  ['', 'domates', 'krem', 'erik'],
  ['', 'ahududu', 'seftali', 'gunes'],
  ['', 'erik', 'mandalina', 'seftali'],
  ['', 'kasa', 'gunes', 'erik'],
  ['', 'gunes', 'ahududu', 'erik'],
];

function ozet(metin: string): number {
  // FNV-1a 32 bit: tohum için yeterli, kripto değil
  let h = 0x811c9dc5;
  for (let i = 0; i < metin.length; i++) {
    h ^= metin.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Takma addan simetrik 8x8 piksel avatar (kullanıcı kendi çizene kadar) */
export function uretAvatar(tohum: string): { avatar: string; palet: string[] } {
  let h = ozet(tohum || 'kipir');
  const rastgele = () => {
    h ^= h << 13; h >>>= 0;
    h ^= h >>> 17;
    h ^= h << 5; h >>>= 0;
    return h / 0xffffffff;
  };
  const palet = [...AVATAR_PALETLERI[ozet(tohum + '#') % AVATAR_PALETLERI.length]];
  const satirlar: string[] = [];
  for (let y = 0; y < 8; y++) {
    const yarim: string[] = [];
    for (let x = 0; x < 4; x++) {
      const r = rastgele();
      yarim.push(r < 0.38 ? '0' : r < 0.78 ? '1' : r < 0.93 ? '2' : '3');
    }
    satirlar.push(yarim.join('') + [...yarim].reverse().join(''));
  }
  return { avatar: satirlar.join(''), palet };
}
