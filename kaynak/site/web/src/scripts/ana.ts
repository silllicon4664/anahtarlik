// Ana sayfa girişi: hafif. Ekran seçici 3B olmadan da çalışır; 3B sahne sayfa yüklendikten sonra tembel gelir.
import { hareketAz, webglVar } from './anahtarlik3b';

type KaruselOge = { id: string; ad: string; alt: string; renk: string; koyu: boolean; bag: string };

function karuselKur() {
  const bolum = document.querySelector<HTMLElement>('[data-karusel]');
  const veriEl = document.querySelector('[data-karusel-veri]');
  if (!bolum || !veriEl) return;
  const liste: KaruselOge[] = JSON.parse(veriEl.textContent || '[]');
  const yer = bolum.querySelector<HTMLElement>('[data-karusel-yer]')!;
  const img = yer.querySelector('img');
  const ad = bolum.querySelector('[data-ad]')!, alt = bolum.querySelector('[data-alt]')!;
  const sira = bolum.querySelector('[data-sira]'), bag = bolum.querySelector<HTMLAnchorElement>('[data-bag]')!;
  let i = 0;
  const git = (yon: number) => {
    i = (i + yon + liste.length) % liste.length;
    const o = liste[i];
    bolum.style.setProperty('--kz', `var(--${o.renk})`);
    bolum.toggleAttribute('data-koyu', o.koyu);
    ad.textContent = o.ad; alt.textContent = o.alt; if (sira) sira.textContent = String(i + 1); bag.href = o.bag;
    yer.dataset.ekran = o.id;
    if (img) { img.src = img.src.replace(/[^/]+\.gif$/, `${o.id}.gif`); img.alt = `${o.ad}: Kıpır'ın ekranındaki gerçek görüntü`; }
    window.dispatchEvent(new CustomEvent('karusel', { detail: { yon } }));
  };
  bolum.querySelector('[data-onceki]')!.addEventListener('click', () => git(-1));
  bolum.querySelector('[data-sonraki]')!.addEventListener('click', () => git(1));
  bolum.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') git(-1);
    if (e.key === 'ArrowRight') git(1);
  });
}

karuselKur();

const tasarruf = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
if (!hareketAz() && webglVar() && !tasarruf) {
  const yukle = () => import('./ana3b').then((m) => m.baslat()).catch((h) => console.warn('3B sahne açılamadı', h));
  if (document.readyState === 'complete') yukle();
  else addEventListener('load', () => ('requestIdleCallback' in window ? requestIdleCallback(yukle, { timeout: 1200 }) : setTimeout(yukle, 300)));
}
