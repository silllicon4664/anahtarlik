// Resmi Kıpır (v4, 240x280) modeli: kutu/v4 (donanim-v4) parçaları. Ana sayfa koreografisi için Anahtarlik ile aynı arayüz:
// kok > sarkac (anten halkasından salınır) > donus > model. Ekran 240x280 şeritlerinden (medya/serit240).
import {
  BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NearestFilter,
  Object3D, PlaneGeometry, SRGBColorSpace, Texture, TextureLoader,
} from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

const TABAN = import.meta.env.BASE_URL;
const MODEL = TABAN + 'medya/v4/model/';
// kutu/v4/model/olcu.json (kulak_oyunda): ön yüz z=0 (-z'ye bakar), gövde y 0..46.4, anten halkası (20.1, 48.0)
const EKRAN = { en: 27.97, boy: 32.63, x: 0, y: 26.985, z: 0.62 };
const MERKEZ = { y: 23.2, z: 6 };
const HALKA = { x: 20.147, y: 48.047 };
/** Gövde merkezinden anten halkasına (sarkaç ekseni), mm */
export const SARKAC_Y = HALKA.y - MERKEZ.y;
/** Ölçekleme için toplam yükseklik (halka dahil), mm */
export const TOPLAM_BOY = 62;

type Serit = { kare: number; sutun: number; satir: number; fps: number };
let bilgi: Record<string, Serit> | null = null;
const PARCALAR = ['govde', 'arka_kapak', 'yan_tuslar', 'oyun_kismi'];

export async function kipirYukle() {
  const y = new STLLoader();
  const [geo, b] = await Promise.all([
    Promise.all(PARCALAR.map((p) => y.loadAsync(MODEL + p + '.stl').then((g) => { g.computeVertexNormals(); return g; }))),
    bilgi ? Promise.resolve(bilgi) : fetch(TABAN + 'medya/serit240/serit.json').then((r) => r.json()),
  ]);
  bilgi = b;
  return Object.fromEntries(PARCALAR.map((p, i) => [p, geo[i]])) as Record<string, BufferGeometry>;
}

export class KipirV4 {
  kok = new Group();
  sarkac = new Group();
  donus = new Group();
  halka = new Object3D();
  private ekranM = new MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  private dokular = new Map<string, Promise<Texture>>();
  private serit: (Serit & { doku: Texture; bas: number }) | null = null;
  istenen = '';
  private parlama = 0;

  constructor(geo: Record<string, BufferGeometry>) {
    const kasa = new MeshPhysicalMaterial({ color: new Color('#ff9a3d'), roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.5 });
    const kizak = new MeshStandardMaterial({ color: '#2b1526', roughness: 0.6 });
    const model = new Group();
    model.rotation.y = Math.PI;
    for (const p of PARCALAR) model.add(new Mesh(geo[p], p === 'oyun_kismi' ? kizak : kasa));
    const ekran = new Mesh(new PlaneGeometry(EKRAN.en, EKRAN.boy), this.ekranM);
    ekran.rotation.y = Math.PI;
    ekran.position.set(EKRAN.x, EKRAN.y, EKRAN.z);
    model.add(ekran);
    // gövde merkezi orijine; Y'de 180° dönünce model x'i ters çevrilir
    model.position.set(0, -MERKEZ.y, MERKEZ.z);
    // sarkaç ekseni anten halkasında (önden bakana sol üst; dönüşten sonra -x)
    this.donus.add(model);
    this.donus.rotation.order = 'YXZ';
    this.donus.position.set(HALKA.x, -SARKAC_Y, 0);
    this.sarkac.position.set(-HALKA.x, SARKAC_Y, 0);
    this.sarkac.add(this.donus);
    this.kok.add(this.sarkac);
  }

  async ekran(id: string) {
    const ad = id.startsWith('pitir') || !bilgi?.[id] ? (bilgi?.[id] ? id : 'pitir-mutlu') : id;
    if (!bilgi || !bilgi[ad] || (this.istenen === ad && this.serit)) return;
    this.istenen = ad;
    const s = bilgi[ad];
    if (!this.dokular.has(ad)) {
      this.dokular.set(ad, new TextureLoader().loadAsync(TABAN + `medya/serit240/${ad}.png`).then((d) => {
        d.colorSpace = SRGBColorSpace; d.magFilter = d.minFilter = NearestFilter; d.generateMipmaps = false;
        d.repeat.set(1 / s.sutun, 1 / s.satir);
        return d;
      }));
    }
    const doku = await this.dokular.get(ad)!;
    if (this.istenen !== ad) return;
    this.ekranM.map = doku;
    this.ekranM.needsUpdate = true;
    this.serit = { ...s, doku, bas: performance.now() };
    this.parlama = 1;
  }

  adim(simdi: number, dt: number) {
    if (this.serit) {
      const s = this.serit, k = Math.floor(((simdi - s.bas) / 1000) * s.fps) % s.kare;
      s.doku.offset.set((k % s.sutun) / s.sutun, 1 - (Math.floor(k / s.sutun) + 1) / s.satir);
    }
    if (this.parlama > 0) {
      this.parlama = Math.max(0, this.parlama - dt * 4);
      this.ekranM.color.setScalar(1 - this.parlama * 0.85);
    }
  }
}
