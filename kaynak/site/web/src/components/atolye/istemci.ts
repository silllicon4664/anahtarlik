// Atölye sayfalarının ortak tarayıcı yardımcıları (küçük tutulur; ogeler.json'u paketlemez).
import { SEVIYELER, seviyeBul } from '../../../../sunucu/src/rank';

export const seviyeNo = (xp: number) => seviyeBul(xp).seviye.no;

/** XpCubuk.astro'yu yeni XP ile günceller */
export function xpYaz(kap: Element, xp: number) {
  const d = seviyeBul(xp);
  const yaz = (ad: string, m: string) => { const el = kap.querySelector(`[data-alan="${ad}"]`); if (el) el.textContent = m; };
  yaz('sev-no', String(d.seviye.no));
  yaz('sev-ad', d.seviye.ad);
  yaz('xp-sayi', d.sonraki ? `${d.xp} / ${d.sonraki.esik} XP` : `${d.xp} XP`);
  yaz('xp-kalan', d.sonraki ? `${d.sonraki.ad} için ${d.kalan} XP kaldı.` : 'En üst seviye.');
  const dolu = Math.round(d.ilerleme * 20);
  kap.querySelectorAll('.serit i').forEach((i, n) => i.classList.toggle('dolu', n < dolu));
  const m = kap.querySelector('[role="meter"]');
  m?.setAttribute('aria-valuemin', String(d.seviye.esik));
  m?.setAttribute('aria-valuemax', String(d.sonraki?.esik ?? d.xp));
  m?.setAttribute('aria-valuenow', String(d.xp));
}
import { kisaAd } from '../../../../sunucu/src/kurallar';
import type { IsOzet, YazarOzet } from '../../veri/atolye-api';

const TABAN = import.meta.env.BASE_URL.replace(/\/$/, '');
/** Taban yola göre iç adres (veri/ayar.ts u() ile aynı kural) */
export function u(yol: string): string {
  const [parca, capa] = yol.split('#');
  const [yolKismi, sorgu] = parca.split('?');
  let p = yolKismi.replace(/^\/+/, '');
  if (p && !/\.[a-z0-9]+$/i.test(p) && !p.endsWith('/')) p += '/';
  return `${TABAN}/${p}${sorgu ? '?' + sorgu : ''}${capa ? '#' + capa : ''}`;
}

const SVGNS = 'http://www.w3.org/2000/svg';
const BELIRTEC = /^[a-z0-9-]+$/;

export function avatarSvg(avatar: string, palet: readonly string[]): SVGSVGElement {
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 8 8');
  svg.setAttribute('shape-rendering', 'crispEdges');
  for (let i = 0; i < 64; i++) {
    const p = Number.parseInt(avatar[i] ?? '0', 10);
    const renk = palet[p];
    if (!p || !renk || !BELIRTEC.test(renk)) continue;
    const r = document.createElementNS(SVGNS, 'rect');
    r.setAttribute('x', String(i % 8));
    r.setAttribute('y', String(Math.floor(i / 8)));
    r.setAttribute('width', '1');
    r.setAttribute('height', '1');
    r.setAttribute('fill', `var(--${renk})`);
    svg.append(r);
  }
  return svg;
}

/** RankRozet.astro ile aynı görünüş; bileşenin sınıfları kapsamlı olduğu için şablondan kopyalanan düğüm düzenlenir */
export function rankYaz(kap: Element, seviye: number | null, resmi: boolean) {
  const kutu = kap.querySelector<HTMLElement>('.kutu-r');
  const gizli = kap.querySelector<HTMLElement>('.gizli');
  const rr = kap.querySelector<HTMLElement>('.rr');
  const s = seviye ? SEVIYELER.find((x) => x.no === seviye) : undefined;
  if (!rr || !kutu) return;
  if (!resmi && !s) { rr.hidden = true; return; }
  const renk = resmi ? 'murekkep' : s!.no <= 2 ? 'gunes' : s!.no <= 4 ? 'mandalina' : s!.no <= 6 ? 'domates' : s!.no <= 8 ? 'ahududu' : 'erik';
  rr.style.setProperty('--rr', `var(--${renk})`);
  rr.style.setProperty('--ry', `var(--${s && s.no <= 2 ? 'murekkep' : 'kagit'})`);
  kutu.textContent = resmi ? 'resmî' : String(s!.no);
  const etiket = resmi ? 'Resmî hesap, rank dışı' : `Seviye ${s!.no}: ${s!.ad}`;
  rr.title = etiket;
  if (gizli) gizli.textContent = etiket;
}

export function yazarAdresi(y: YazarOzet): string {
  return y.resmi ? u(`/u/${y.ad}`) : u(`/u/?ad=${encodeURIComponent(y.ad)}`);
}

export function isAdresi(is: { id: string; yazar: YazarOzet }): string {
  return is.yazar.resmi ? u(`/atolye/${is.id}`) : u(`/atolye/is/?id=${encodeURIComponent(is.id)}`);
}

const TUR_AD: Record<string, string> = { resim: 'Resim', gif: 'GIF', saat: 'Saat kadranı', oyun: 'Oyun' };

/** <template data-is-sablon> içindeki IsKart'tan sunucu verisiyle kart üretir. Metinler yalnız textContent ile yazılır. */
export function kartUret(sablon: HTMLTemplateElement, is: IsOzet): HTMLElement {
  const parca = sablon.content.firstElementChild!.cloneNode(true) as HTMLElement;
  const kart = parca.matches('.is-kart') ? parca : parca.querySelector<HTMLElement>('.is-kart')!;
  const al = <T extends Element = HTMLElement>(ad: string) => parca.querySelector<T>(`[data-alan="${ad}"]`);
  kart.dataset.is = is.id;
  kart.dataset.tur = is.tur;
  kart.dataset.etiketler = is.etiketler.map(kisaAd).join(' ');
  kart.dataset.eklendi = is.eklendi;
  kart.dataset.durum = 'yayinda';
  kart.dataset.ara = [is.baslik, is.alt, ...is.etiketler].join(' ').toLocaleLowerCase('tr');
  const SAHNE: Record<string, string> = { oyun: 'seftali', saat: 'gunes', gif: 'mandalina', resim: 'kagit' };
  kart.style.setProperty('--sahne', `var(--${SAHNE[is.tur] ?? 'seftali'})`);
  const bag = al<HTMLAnchorElement>('bag')!;
  bag.textContent = is.baslik;
  bag.href = isAdresi(is);
  al('alt')!.textContent = is.alt;
  const img = parca.querySelector<HTMLImageElement>('[data-alan="onizleme"] img');
  if (img) {
    img.src = is.onizleme;
    img.alt = `${is.baslik}: Kıpır ekranındaki görüntü`;
  }
  const yb = al<HTMLAnchorElement>('yazar-bag')!;
  yb.href = yazarAdresi(is.yazar);
  al('yazar')!.textContent = is.yazar.gorunen;
  const svg = parca.querySelector('[data-alan="avatar"] svg');
  svg?.replaceWith(avatarSvg(is.yazar.avatar, is.yazar.palet));
  rankYaz(al('rank')!, is.yazar.seviye, is.yazar.resmi);
  al('tur')!.textContent = TUR_AD[is.tur] ?? is.tur;
  const oy = al('oy')!;
  oy.hidden = false;
  al('oy-sayi')!.textContent = String(is.oy);
  const gonder = al<HTMLAnchorElement>('gonder');
  if (gonder) gonder.href = `${isAdresi(is)}#gonder`;
  return parca;
}

/** Durum satırına kısa mesaj yazar; bağlantı verilirse sonuna ekler */
export function mesajYaz(hedef: HTMLElement | null, metin: string, bag?: { ad: string; adres: string }) {
  if (!hedef) return;
  hedef.textContent = metin;
  if (bag) {
    const a = document.createElement('a');
    a.href = bag.adres;
    a.textContent = bag.ad;
    hedef.append(' ', a, '.');
  }
  hedef.hidden = false;
}
