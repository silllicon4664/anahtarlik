// Anahtarlık 3B modeli: gerçek kasa (kutu/govde.stl), isimsiz arka kapak, halka, ekranda gerçek oyun çıktısı.
// İç parçalar bilerek yok. Hiyerarşi: kok (konum, ölçek) > sarkac (halkadan salınım, z) > donus (y/x) > model.
import {
  ACESFilmicToneMapping, AmbientLight, Color, DirectionalLight, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, NearestFilter, PlaneGeometry, PMREMGenerator, Scene, Shape,
  SRGBColorSpace, Texture, TextureLoader, TorusGeometry, WebGLRenderer, BufferGeometry,
} from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const TABAN = import.meta.env.BASE_URL;

// kutu/anahtarlik_kutu.scad ölçüleri (mm). Ön yüz z=0, arka z=19.5.
export const OLCU = { en: 38.2, boy: 61, derin: 19.5, kapak: 1.6, koseR: 4, pencereEn: 27.6, pencereBoy: 28.6, pencereY: 42.7 };
/** Gövde merkezinden halkanın tepesine (sarkaç ekseni). */
export const SARKAC_Y = 47;
/** Halka dahil toplam yükseklik (mm): ölçeklemede kullanılır. */
export const TOPLAM_BOY = 80;

export const hareketAz = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function webglVar() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

type Serit = { kare: number; sutun: number; satir: number; fps: number };
let seritBilgi: Record<string, Serit> | null = null;
let govdeGeo: Promise<BufferGeometry> | null = null;

export async function varliklariYukle() {
  govdeGeo ||= new STLLoader().loadAsync(TABAN + 'medya/model/govde.stl').then((g) => { g.computeVertexNormals(); return g; });
  const [geo, bilgi] = await Promise.all([
    govdeGeo,
    seritBilgi ? Promise.resolve(seritBilgi) : fetch(TABAN + 'medya/serit/serit.json').then((r) => r.json()),
  ]);
  seritBilgi = bilgi;
  return geo;
}

export function rendererKur(tuval: HTMLCanvasElement) {
  const r = new WebGLRenderer({ canvas: tuval, antialias: true, alpha: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  r.outputColorSpace = SRGBColorSpace;
  r.toneMapping = ACESFilmicToneMapping;
  r.toneMappingExposure = 0.95;
  const scene = new Scene();
  const pmrem = new PMREMGenerator(r);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environmentIntensity = 0.4;
  scene.add(new AmbientLight(0xfff1e0, 0.3));
  const anahtar = new DirectionalLight(0xffe6c8, 2.3);
  anahtar.position.set(-40, 60, 90);
  const dolgu = new DirectionalLight(0xffc9a0, 0.6);
  dolgu.position.set(70, -20, 40);
  scene.add(anahtar, dolgu);
  return { renderer: r, scene };
}

export class Anahtarlik {
  kok = new Group();
  sarkac = new Group();
  donus = new Group();
  halka: Mesh;
  kasa: MeshPhysicalMaterial;
  private ekranMalzeme: MeshBasicMaterial;
  private dokular = new Map<string, Promise<Texture>>();
  private serit: (Serit & { doku: Texture; bas: number }) | null = null;
  istenen = '';
  private parlama = 0;

  constructor(geo: BufferGeometry, renk = '#b9531f') {
    this.kasa = new MeshPhysicalMaterial({ color: new Color(renk), roughness: 0.62, clearcoat: 0.2, clearcoatRoughness: 0.55 });
    // model koordinatı: ön yüz -z'ye bakar; Y'de 180° çevir, gövde merkezini orijine al
    const model = new Group();
    model.rotation.y = Math.PI;
    model.position.set(0, -30.5, 10);
    model.add(new Mesh(geo, this.kasa));

    // ekran: koyu cam + kare görüntü, pencerenin hemen arkasında
    const ekran = new Group();
    ekran.add(new Mesh(new PlaneGeometry(OLCU.pencereEn + 1, OLCU.pencereBoy + 1), new MeshBasicMaterial({ color: 0x0d0a08 })));
    this.ekranMalzeme = new MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const goruntu = new Mesh(new PlaneGeometry(OLCU.pencereEn - 0.6, OLCU.pencereEn - 0.6), this.ekranMalzeme);
    goruntu.position.z = 0.02;
    ekran.add(goruntu);
    ekran.rotation.y = Math.PI;
    ekran.position.set(0, OLCU.pencereY, 1.7);
    model.add(ekran);

    // isimsiz arka kapak
    const k = OLCU, r = k.koseR, s = new Shape();
    const x0 = -k.en / 2, x1 = k.en / 2, y0 = 0, y1 = k.boy;
    s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
    s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1); s.lineTo(x0 + r, y1);
    s.quadraticCurveTo(x0, y1, x0, y1 - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
    const kapak = new Mesh(new ExtrudeGeometry(s, { depth: k.kapak, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.5, bevelSegments: 3, curveSegments: 10 }), this.kasa);
    kapak.position.z = k.derin;
    model.add(kapak);

    // halka: kulaktaki delikten geçer
    this.halka = new Mesh(new TorusGeometry(6.2, 0.75, 16, 64), new MeshStandardMaterial({ color: 0xd8d0c4, metalness: 1, roughness: 0.25 }));
    this.halka.rotation.y = Math.PI / 2;
    this.halka.position.set(0, k.boy + 10.7, 2);
    model.add(this.halka);

    // sarkaç ekseni halkanın tepesinde
    this.donus.add(model);
    this.donus.position.y = -SARKAC_Y;
    this.sarkac.position.y = SARKAC_Y;
    this.sarkac.add(this.donus);
    this.donus.rotation.order = 'YXZ';
    this.kok.add(this.sarkac);
  }

  async ekran(id: string) {
    if (!seritBilgi || !seritBilgi[id] || (this.istenen === id && this.serit)) return;
    this.istenen = id;
    const bilgi = seritBilgi[id];
    if (!this.dokular.has(id)) {
      this.dokular.set(id, new TextureLoader().loadAsync(TABAN + `medya/serit/${id}.png`).then((d) => {
        d.colorSpace = SRGBColorSpace;
        d.magFilter = d.minFilter = NearestFilter;
        d.generateMipmaps = false;
        d.repeat.set(1 / bilgi.sutun, 1 / bilgi.satir);
        return d;
      }));
    }
    const doku = await this.dokular.get(id)!;
    if (this.istenen !== id) return;
    this.ekranMalzeme.map = doku;
    this.ekranMalzeme.needsUpdate = true;
    this.serit = { ...bilgi, doku, bas: performance.now() };
    this.parlama = 1;
  }

  /** Ekran karesini ve halka sallanmasını ilerletir. */
  adim(simdi: number, dt: number, salinim = 0) {
    if (this.serit) {
      const s = this.serit, kare = Math.floor(((simdi - s.bas) / 1000) * s.fps) % s.kare;
      s.doku.offset.set((kare % s.sutun) / s.sutun, 1 - (Math.floor(kare / s.sutun) + 1) / s.satir);
    }
    if (this.parlama > 0) {
      this.parlama = Math.max(0, this.parlama - dt * 4);
      this.ekranMalzeme.color.setScalar(1 - this.parlama * 0.85);
    }
    this.halka.rotation.x = Math.sin(simdi / 650) * 0.1 - salinim * 0.4;
  }
}

/** Kritik altına yakın yay: hedefe esnek yaklaşır. */
export class Yay {
  d = 0; h = 0; hedef = 0;
  constructor(d = 0, public k = 70, public s = 13) { this.d = this.hedef = d; }
  adim(dt: number) {
    const f = (this.hedef - this.d) * this.k - this.h * this.s;
    this.h += f * dt;
    this.d += this.h * dt;
    return this.d;
  }
}
