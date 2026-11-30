// Yeni Kıpır (v4) 3B sahnesi: kutu/v4 modeli (donanim-v4). Gövde raylı kızak üzerinde 30 mm kayar, altında oyun tuşları
// açılır; kızak tutsak (ayrılmaz). Kordon kulakları kızakta. Ekran: kapalıyken saat, açıkken oyun (UI tasarımından).
// [data-v4-sahne] içindeki görsel yedektir (JS / WebGL yok, hareket azaltma).
import {
  BufferGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NearestFilter,
  PerspectiveCamera, PlaneGeometry, SRGBColorSpace, Texture, TextureLoader, Box3, Vector3,
} from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { hareketAz, rendererKur, webglVar, Yay } from './anahtarlik3b';

type Olcu = {
  ekran: { aktif_alan: { x0: number; x1: number; y0: number; y1: number; merkez: [number, number]; z_goruntu: number }; pencere?: { z_lens_yuzu?: number } };
  oyun_kismi_hareket: { hareket_eden: string[]; yon: [number, number, number]; mesafe_mm: number };
  renk_onerisi?: { govde?: string; tus?: string; yuva?: string };
};

export async function kur() {
  const kap = document.querySelector<HTMLElement>('[data-v4-sahne]');
  if (!kap || hareketAz() || !webglVar()) return;
  const taban = kap.dataset.taban!;
  const olcu: Olcu = await fetch(taban + 'model/olcu.json').then((r) => r.json());
  const dosyalar = ['govde', 'yan_tuslar', 'arka_kapak', 'oyun_kismi', 'oyun_tuslari', 'kordon_ust', 'kordon_alt', 'yay_pimi'];
  const yukleyici = new STLLoader();
  const geo: Record<string, BufferGeometry> = Object.fromEntries(await Promise.all(dosyalar.map(async (d) => {
    const g = await yukleyici.loadAsync(`${taban}model/${d}.stl`);
    g.computeVertexNormals();
    return [d, g] as const;
  })));
  const [saatDoku, oyunDoku] = await Promise.all(['11-saat', '10-oyun-ici'].map((a) => new TextureLoader().loadAsync(`${taban}${a}.png`).then((d: Texture) => {
    d.colorSpace = SRGBColorSpace; d.magFilter = NearestFilter; d.minFilter = NearestFilter; d.generateMipmaps = false; return d;
  })));

  const tuval = document.createElement('canvas');
  tuval.className = 'v4-tuval';
  tuval.setAttribute('aria-hidden', 'true');
  kap.appendChild(tuval);
  const { renderer, scene } = rendererKur(tuval);
  const kamera = new PerspectiveCamera(26, 1, 10, 2000);
  kamera.position.set(0, 0, 300);

  const renk = olcu.renk_onerisi || {};
  const govdeM = new MeshPhysicalMaterial({ color: renk.govde || '#ff9a3d', roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.5 });
  const malzeme: Record<string, MeshStandardMaterial | MeshPhysicalMaterial> = {
    govde: govdeM, yan_tuslar: govdeM, arka_kapak: govdeM,
    oyun_kismi: new MeshStandardMaterial({ color: renk.yuva || '#2b1526', roughness: 0.6 }),
    oyun_tuslari: new MeshStandardMaterial({ color: renk.tus || '#fff1da', roughness: 0.45 }),
    kordon_ust: new MeshStandardMaterial({ color: '#3b1530', roughness: 0.85 }),
    kordon_alt: new MeshStandardMaterial({ color: '#3b1530', roughness: 0.85 }),
    yay_pimi: new MeshStandardMaterial({ color: '#d8d0c4', metalness: 1, roughness: 0.3 }),
  };

  // model koordinatı: ön yüz -z'ye bakar; Y'de 180° çevir, kapalı montajın merkezini orijine al
  const kok = new Group();
  const donus = new Group();
  donus.rotation.order = 'YXZ';
  const model = new Group();
  model.rotation.y = Math.PI;
  const kayan = new Group();
  model.add(kayan);
  const hareket = new Set(olcu.oyun_kismi_hareket.hareket_eden.map((d) => d.replace('.stl', '')));
  const parcalar: Record<string, Mesh> = {};
  for (const d of dosyalar) {
    const m = new Mesh(geo[d], malzeme[d]);
    parcalar[d] = m;
    (hareket.has(d) ? kayan : model).add(m);
  }
  // tuş kapakları kızak yüzüyle aynı düzlemde: öne al ki koyu yüzeyle çakışıp kaybolmasın
  parcalar.oyun_tuslari.position.z = -0.25;

  // ekran: gövdeyle birlikte kayar
  const a = olcu.ekran.aktif_alan;
  const ekranM = new MeshBasicMaterial({ map: saatDoku, toneMapped: false });
  const ekran = new Mesh(new PlaneGeometry(a.x1 - a.x0, a.y1 - a.y0), ekranM);
  ekran.rotation.y = Math.PI;
  // pencerede lens yüzü var (z_lens_yuzu): görüntü onun hemen önünde durur, yoksa katı yüzeyin arkasında kalır
  const lens = olcu.ekran.pencere?.z_lens_yuzu ?? a.z_goruntu;
  ekran.position.set(a.merkez[0], a.merkez[1], lens - 0.08);
  kayan.add(ekran);

  // ortalama yalnız gövde + kızağa göre (kordonlar bileğe kıvrılır, ekseni arkaya kaydırmasın)
  const kutu = new Box3().setFromObject(parcalar.govde).union(new Box3().setFromObject(parcalar.oyun_kismi));
  const merkez = kutu.getCenter(new Vector3());
  model.position.set(merkez.x, -merkez.y - olcu.oyun_kismi_hareket.mesafe_mm * 0.5, merkez.z);
  donus.add(model);
  kok.add(donus);
  scene.add(kok);

  const boyutla = () => {
    const w = kap.clientWidth, h = kap.clientHeight;
    renderer.setSize(w, h, false);
    kamera.aspect = w / h;
    kamera.updateProjectionMatrix();
  };
  new ResizeObserver(boyutla).observe(kap);
  boyutla();
  kap.classList.add('uc-hazir');

  // etkileşim: sürükle çevir, düğmeyle aç/kapat (yay)
  const yaw = new Yay(-0.35, 46, 11), egim = new Yay(0.18, 46, 11), acik = new Yay(0, 90, 15);
  const yon = new Vector3(...olcu.oyun_kismi_hareket.yon).multiplyScalar(olcu.oyun_kismi_hareket.mesafe_mm);
  let surukle: { x: number; y: number; a: number; b: number } | null = null, son = 0, elle = false;
  tuval.addEventListener('pointerdown', (e) => { surukle = { x: e.clientX, y: e.clientY, a: yaw.hedef, b: egim.hedef }; tuval.setPointerCapture(e.pointerId); });
  tuval.addEventListener('pointermove', (e) => {
    if (!surukle) return;
    yaw.hedef = surukle.a + (e.clientX - surukle.x) * 0.012;
    egim.hedef = MathUtils.clamp(surukle.b + (e.clientY - surukle.y) * 0.008, -0.8, 0.8);
    son = performance.now();
  });
  const birak = () => { surukle = null; };
  tuval.addEventListener('pointerup', birak);
  tuval.addEventListener('pointercancel', birak);

  const dugme = document.querySelector<HTMLButtonElement>('[data-v4-ac]');
  const ayarla = (ac: boolean) => {
    acik.hedef = ac ? 1 : 0;
    ekranM.map = ac ? oyunDoku : saatDoku;
    ekranM.needsUpdate = true;
    if (dugme) { dugme.textContent = ac ? 'Oyunu kapat' : 'Oyunu aç'; dugme.setAttribute('aria-pressed', String(ac)); }
  };
  dugme?.addEventListener('click', () => { elle = true; ayarla(acik.hedef < 0.5); son = performance.now(); });

  let gorunur = false, ilkAcilis = 0;
  new IntersectionObserver(([g]) => {
    gorunur = g.isIntersecting;
    if (gorunur && !elle && !ilkAcilis) ilkAcilis = window.setTimeout(() => { if (!elle) ayarla(true); }, 1200);
  }, { threshold: 0.4 }).observe(kap);

  let onceki = performance.now();
  const dongu = (simdi: number) => {
    requestAnimationFrame(dongu);
    const dt = Math.min(0.05, (simdi - onceki) / 1000);
    onceki = simdi;
    if (!gorunur || document.hidden) return;
    if (!surukle && simdi - son > 2500) {
      yaw.hedef = -0.35 + Math.sin(simdi / 2600) * 0.4;
      egim.hedef = 0.18 + Math.sin(simdi / 1900) * 0.06;
    }
    donus.rotation.y = yaw.adim(dt);
    donus.rotation.x = egim.adim(dt);
    const t = acik.adim(dt);
    kayan.position.copy(yon).multiplyScalar(t);
    renderer.render(scene, kamera);
  };
  requestAnimationFrame(dongu);
}

if (document.readyState === 'complete') kur();
else addEventListener('load', () => kur());
