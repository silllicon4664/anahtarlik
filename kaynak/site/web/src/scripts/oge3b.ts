// Öğe sayfası: [data-sahne-oge] içindeki 2B cihazı, aynı ekranı oynatan 3B anahtarlığa yükseltir.
// Sürükleyerek çevrilir, halkasından hafifçe sallanır. Hareket azaltma / WebGL yok: 2B cihaz kalır.
import { MathUtils, PerspectiveCamera } from 'three';
import { Anahtarlik, hareketAz, rendererKur, TOPLAM_BOY, varliklariYukle, webglVar, Yay } from './anahtarlik3b';

export async function kur() {
  const kap = document.querySelector<HTMLElement>('[data-sahne-oge]');
  if (!kap || hareketAz() || !webglVar()) return;
  const geo = await varliklariYukle();
  const tuval = document.createElement('canvas');
  tuval.className = 'oge-tuval';
  tuval.setAttribute('aria-hidden', 'true');
  kap.appendChild(tuval);
  const { renderer, scene } = rendererKur(tuval);
  const kamera = new PerspectiveCamera(28, 1, 10, 2000);
  kamera.position.z = 260;
  const a = new Anahtarlik(geo);
  scene.add(a.kok);
  await a.ekran(kap.dataset.ekran || 'lav');

  const boyutla = () => {
    const w = kap.clientWidth, h = kap.clientHeight;
    renderer.setSize(w, h, false);
    kamera.aspect = w / h;
    kamera.updateProjectionMatrix();
    const gorunen = 2 * 260 * Math.tan(14 * Math.PI / 180);
    const s = Math.min(gorunen * 0.82 / TOPLAM_BOY, (gorunen * kamera.aspect * 0.8) / 50);
    a.kok.scale.setScalar(s);
    a.kok.position.y = -8.5 * s;
  };
  new ResizeObserver(boyutla).observe(kap);
  boyutla();
  kap.classList.add('uc-hazir');

  const yaw = new Yay(-0.35, 50, 11), egim = new Yay(0.08, 50, 11);
  let surukle: { x: number; y: number; a: number; b: number } | null = null, son = 0;
  tuval.addEventListener('pointerdown', (e) => { surukle = { x: e.clientX, y: e.clientY, a: yaw.hedef, b: egim.hedef }; tuval.setPointerCapture(e.pointerId); });
  tuval.addEventListener('pointermove', (e) => {
    if (!surukle) return;
    yaw.hedef = surukle.a + (e.clientX - surukle.x) * 0.012;
    egim.hedef = MathUtils.clamp(surukle.b + (e.clientY - surukle.y) * 0.008, -0.6, 0.6);
    son = performance.now();
  });
  const birak = () => { surukle = null; };
  tuval.addEventListener('pointerup', birak);
  tuval.addEventListener('pointercancel', birak);

  let teta = 0.2, tetaH = 0, onceki = performance.now(), gorunur = true;
  new IntersectionObserver(([g]) => { gorunur = g.isIntersecting; }).observe(kap);
  const dongu = (simdi: number) => {
    requestAnimationFrame(dongu);
    const dt = Math.min(0.05, (simdi - onceki) / 1000);
    onceki = simdi;
    if (!gorunur || document.hidden) return;
    if (!surukle && simdi - son > 2500) {
      yaw.hedef = -0.35 + Math.sin(simdi / 2200) * 0.35;
      egim.hedef = 0.08 + Math.sin(simdi / 1700) * 0.04;
    }
    a.donus.rotation.y = yaw.adim(dt);
    a.donus.rotation.x = egim.adim(dt);
    const ivme = -16 * Math.sin(teta) - 1.1 * tetaH - yaw.h * 0.6 + Math.sin(simdi / 1500) * 0.5;
    tetaH += ivme * dt; teta += tetaH * dt;
    a.sarkac.rotation.z = teta * 0.6;
    a.adim(simdi, dt, tetaH * 0.1);
    renderer.render(scene, kamera);
  };
  requestAnimationFrame(dongu);
}

if (document.readyState === 'complete') kur();
else addEventListener('load', () => kur());
