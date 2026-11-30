// Ana sayfa 3B koreografisi (Fizzi yöntemi): tek sabit tuval, tek anahtarlık.
// Sayfadaki [data-yer] işaretleri anahtarlığın nerede, ne boyda, hangi açıda durduğunu söyler; kaydırdıkça iki işaret
// arasında akar. Halkasından sarkaç gibi sallanır (fizik), girişte elle tutulup sallanabilir.
import { Color, InstancedMesh, MathUtils, MeshBasicMaterial, Object3D, PerspectiveCamera, PlaneGeometry } from 'three';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { Anahtarlik, rendererKur, SARKAC_Y, TOPLAM_BOY, varliklariYukle, Yay } from './anahtarlik3b';

const DERECE = Math.PI / 180;
const KAMERA_Z = 300;
const FOV = 30;
const TAKLA = Math.PI * 4;

type Yer = { el: HTMLElement; bolum: HTMLElement; dy: number; dx: number; sarkac: boolean };

export async function baslat() {
  const tuval = document.getElementById('sahne') as HTMLCanvasElement | null;
  if (!tuval) return;
  const geo = await varliklariYukle();
  const { renderer, scene } = rendererKur(tuval);
  const kamera = new PerspectiveCamera(FOV, 1, 10, 2000);
  kamera.position.set(0, 0, KAMERA_Z);
  const a = new Anahtarlik(geo);
  scene.add(a.kok);

  // ---- ölçü: ekran pikseli -> dünya birimi (z=0 düzleminde)
  let w = 1, h = 1, wpp = 1;
  const boyutla = () => {
    w = tuval.clientWidth; h = tuval.clientHeight;
    renderer.setSize(w, h, false);
    kamera.aspect = w / h;
    kamera.updateProjectionMatrix();
    wpp = (2 * KAMERA_Z * Math.tan((FOV / 2) * DERECE)) / h;
  };
  boyutla();
  addEventListener('resize', boyutla);

  // ---- yükselen pikseller (Fizzi'nin kabarcıkları yerine)
  const dar = innerWidth < 860;
  const PIKSEL = dar ? 16 : 26;
  const piksel = new InstancedMesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ transparent: true, toneMapped: false }), PIKSEL);
  const pv = Array.from({ length: PIKSEL }, () => ({
    x: Math.random(), y: Math.random(), z: -120 + Math.random() * 100, b: (dar ? 2.2 : 3) + Math.random() * (dar ? 2.5 : 4),
    hiz: 0.03 + Math.random() * 0.06, don: (Math.random() - 0.5) * 2,
  }));
  const renkler = ['#ff7a2f', '#b8264f', '#fffaf2', '#e8452c', '#ffc2a6'].map((c) => new Color(c));
  pv.forEach((_, i) => piksel.setColorAt(i, renkler[i % renkler.length]));
  scene.add(piksel);
  const yardimci = new Object3D();

  // ---- işaretler
  const yerler: Yer[] = [...document.querySelectorAll<HTMLElement>('[data-yer]')].map((el) => ({
    el, bolum: (el.closest('article, section') as HTMLElement) || el, dy: +(el.dataset.dy || 0) * DERECE, dx: +(el.dataset.dx || 0) * DERECE, sarkac: el.hasAttribute('data-sarkac'),
  }));
  if (!yerler.length) return;

  // ---- yaylar
  const px = new Yay(0, 170, 26), py = new Yay(0, 170, 26), ol = new Yay(1, 120, 22);
  const yaw = new Yay(0, 46, 11), egim = new Yay(0, 46, 11);
  let ekstra = 0;                       // ekran seçicide her değişimde tam tur
  addEventListener('karusel', (e) => { ekstra += ((e as CustomEvent).detail.yon || 1) * Math.PI * 2; });

  // sarkaç: θ'' = -ω² sinθ - c θ' - k·ivme
  let teta = 0.35, tetaH = 0;
  let oncekiVx = 0, oncekiX = 0;

  // girişte tut-salla ve imleç paralaksı
  const giris = yerler.find((y) => y.sarkac);
  let tutma: { x0: number; t0: number } | null = null;
  let fareX = 0.5;
  addEventListener('pointermove', (e) => { fareX = e.clientX / innerWidth; });
  if (giris) {
    giris.el.addEventListener('pointerdown', (e) => {
      tutma = { x0: e.clientX, t0: teta };
      giris.el.setPointerCapture(e.pointerId);
      giris.el.style.cursor = 'grabbing';
    });
    giris.el.addEventListener('pointermove', (e) => {
      if (!tutma) return;
      const yeni = MathUtils.clamp(tutma.t0 + (e.clientX - tutma.x0) / 140, -1.2, 1.2);
      tetaH = (yeni - teta) * 30;
      teta = yeni;
    });
    const birak = () => { tutma = null; giris.el.style.cursor = ''; };
    giris.el.addEventListener('pointerup', birak);
    giris.el.addEventListener('pointercancel', birak);
  }

  // ---- kaydırma: Lenis (ataletli) + ScrollTrigger
  gsap.registerPlugin(ScrollTrigger);
  const lenis = new Lenis({ lerp: 0.1, anchors: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);

  // düşüş: takla + uçan kelimeler
  let takla = 0, taklaAgirlik = 0;
  const dusus = document.querySelector<HTMLElement>('[data-dusus]');
  if (dusus) {
    ScrollTrigger.create({
      trigger: dusus, start: 'top top', end: 'bottom bottom',
      onUpdate: (st) => { takla = st.progress; },
      onToggle: (st) => { taklaAgirlik = st.isActive ? 1 : 0; },
      // takla tam iki tur: bölümden çıkınca kalıcı açıya eklenir, geri sarma olmaz
      onLeave: () => { ekstra += TAKLA; },
      onEnterBack: () => { ekstra -= TAKLA; },
    });
    const kelimeler = gsap.utils.toArray<HTMLElement>('.kelimeler span');
    const tl = gsap.timeline({ scrollTrigger: { trigger: dusus, start: 'top 60%', end: 'bottom top', scrub: 0.6 } });
    kelimeler.forEach((k, i) => {
      tl.fromTo(k, { x: 0 }, { x: () => -(innerWidth + k.offsetWidth * 1.1), ease: 'none', duration: 1 }, i * 0.22);
    });
  }

  document.documentElement.classList.add('uc');
  ScrollTrigger.refresh();

  // ---- döngü
  let onceki = performance.now();
  let cizili = false;
  const dongu = (simdi: number) => {
    requestAnimationFrame(dongu);
    if (document.hidden) { onceki = simdi; return; }
    const dt = Math.min(0.05, (simdi - onceki) / 1000);
    onceki = simdi;

    // Hangi bölümdeyiz: bir işaret, bölümü ekranın %35'ine kadar girince tam "geçerli" olur. Anahtarlık geçerli
    // işarete bağlı kalır (bölümle birlikte kayar); sıradaki bölüm aşağıdan girerken oraya uçar.
    let i0 = 0, gecis = 0;
    for (let i = 0; i < yerler.length; i++) {
      const ust = yerler[i].bolum.getBoundingClientRect().top;
      const giris = MathUtils.clamp((h - ust) / (h * 0.65), 0, 1);
      if (giris >= 1) { i0 = i; gecis = 0; } else if (i === i0 + 1) { gecis = giris; break; }
    }
    const kutu = (y: Yer) => ({ ...y, r: y.el.getBoundingClientRect() });
    const A = kutu(yerler[i0]);
    const B = yerler[i0 + 1] ? kutu(yerler[i0 + 1]) : A;
    const t = A.el === B.el ? 0 : gecis;
    const te = MathUtils.smootherstep(t, 0, 1);
    const cx = MathUtils.lerp(A.r.left + A.r.width / 2, B.r.left + B.r.width / 2, t);
    const cy = MathUtils.lerp(A.r.top + A.r.height / 2, B.r.top + B.r.height / 2, t);
    const hp = MathUtils.lerp(A.r.height, B.r.height, t);
    const baskin = te < 0.5 ? A : B;
    const ekranId = baskin.el.dataset.ekran;
    if (ekranId) a.ekran(ekranId);

    const s = (hp * wpp * 0.88) / TOPLAM_BOY;
    px.hedef = (cx - w / 2) * wpp;
    py.hedef = -(cy - h / 2) * wpp - 8.5 * s;
    ol.hedef = s;

    const girisAgirlik = (A.sarkac ? 1 - te : 0) + (B.sarkac ? te : 0);
    const dususAgirlik = taklaAgirlik * ((A.el.dataset.yer === 'dusus' ? 1 - te : 0) + (B.el.dataset.yer === 'dusus' ? te : 0));
    yaw.hedef = MathUtils.lerp(A.dy, B.dy, te) + ekstra + (fareX - 0.5) * 0.7 * girisAgirlik + dususAgirlik * takla * TAKLA;
    egim.hedef = MathUtils.lerp(A.dx, B.dx, te) + dususAgirlik * Math.sin(takla * Math.PI * 2) * 0.55;

    const x = px.adim(dt), y = py.adim(dt), sc = ol.adim(dt);
    a.kok.position.set(x, y, 0);
    a.kok.scale.setScalar(sc);
    a.donus.rotation.y = yaw.adim(dt);
    a.donus.rotation.x = egim.adim(dt);

    // sarkaç fiziği (yatay ivme salındırır; girişte hafif rüzgâr)
    const vx = (x - oncekiX) / Math.max(dt, 1e-3);
    const ax = (vx - oncekiVx) / Math.max(dt, 1e-3);
    oncekiX = x; oncekiVx = vx;
    if (!tutma) {
      const omega = 4.2, sonum = 1.1;
      const ruzgar = Math.sin(simdi / 1400) * 0.9 * girisAgirlik;
      const ivme = -omega * omega * Math.sin(teta) - sonum * tetaH - (MathUtils.clamp(ax, -4000, 4000) / (SARKAC_Y * sc + 1)) * 0.06 + ruzgar;
      tetaH += ivme * dt;
      teta += tetaH * dt;
    }
    a.sarkac.rotation.z = teta;
    a.adim(simdi, dt, tetaH * 0.1);

    // pikseller: girişte görünür, aşağı kaydırınca söner
    const gorunurluk = MathUtils.clamp(1 - scrollY / (h * 0.85), 0, 1);
    piksel.visible = gorunurluk > 0.01;
    if (piksel.visible) {
      (piksel.material as MeshBasicMaterial).opacity = gorunurluk;
      const W = w * wpp, H = h * wpp;
      pv.forEach((p, i) => {
        p.y += p.hiz * dt;
        if (p.y > 1.1) { p.y = -0.1; p.x = Math.random(); }
        // masaüstü: yalnız sağ yarı (metin solda); telefon: yalnız üst bölge (anahtarlığın çevresi)
        const px_ = dar ? (p.x - 0.5) * W * 1.1 : (0.02 + p.x * 0.55) * W * 0.95;
        const py_ = dar ? (0.12 + (p.y % 1) * 0.36) * H : (p.y - 0.5) * H * 1.1;
        yardimci.position.set(px_, py_, p.z);
        yardimci.rotation.set(0, 0, simdi / 1600 * p.don);
        yardimci.scale.setScalar(p.b);
        yardimci.updateMatrix();
        piksel.setMatrixAt(i, yardimci.matrix);
      });
      piksel.instanceMatrix.needsUpdate = true;
    }

    // ekranda değilse çizme
    const ekrandaY = cy + hp > -40 && cy - hp < h + 40;
    if (ekrandaY || piksel.visible) { renderer.render(scene, kamera); cizili = true; }
    else if (cizili) { renderer.clear(); cizili = false; }
  };
  requestAnimationFrame(dongu);
}
