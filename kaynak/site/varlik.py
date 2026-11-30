"""3B sahne varliklari: kasa modeli + ekran kare seritleri.

    python -I site/varlik.py

- kutu/govde.stl (ASCII, on govde) -> site/web/public/medya/model/govde.stl (ikili, kucuk).
  kutu/kapak.* KULLANILMAZ: arka kapakta gercek bir kisinin adi var. Arka kapak sahnede isimsiz cizilir.
- site/web/public/medya/oyun/<id>.gif (onizleme.py) -> site/web/public/medya/serit/<id>.png: 128 px kareler yan yana,
  sikistirmasiz piksel (video codec'i pikseli bulaniklastirir). Ust bilgi: serit/serit.json.
"""
import json
import re
import shutil
import struct
import subprocess
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
MEDYA = KOK / "site" / "web" / "public" / "medya"
FPS = 12.5
SUTUN = 10
KARE_SAYISI = 50  # 4 sn


def model():
    metin = (KOK / "kutu" / "govde.stl").read_text(encoding="ascii", errors="ignore")
    sayi = r"(-?[\d.]+(?:e[-+]?\d+)?)"
    normaller = re.findall(rf"facet normal\s+{sayi}\s+{sayi}\s+{sayi}", metin)
    tepeler = re.findall(rf"vertex\s+{sayi}\s+{sayi}\s+{sayi}", metin)
    assert len(tepeler) == 3 * len(normaller), "STL okunamadi"
    hedef = MEDYA / "model" / "govde.stl"
    hedef.parent.mkdir(parents=True, exist_ok=True)
    with open(hedef, "wb") as f:
        f.write(b"anahtarlik govde (kapak yok)".ljust(80, b" "))
        f.write(struct.pack("<I", len(normaller)))
        for i, n in enumerate(normaller):
            f.write(struct.pack("<3f", *map(float, n)))
            for t in tepeler[3 * i:3 * i + 3]:
                f.write(struct.pack("<3f", *map(float, t)))
            f.write(b"\0\0")
    print(f"model: {len(normaller)} ucgen, {hedef.stat().st_size // 1024} KB")


def seritler():
    cikti = MEDYA / "serit"
    if cikti.exists():
        shutil.rmtree(cikti)
    cikti.mkdir(parents=True)
    satir = (KARE_SAYISI + SUTUN - 1) // SUTUN
    ust = {}
    for gif in sorted((MEDYA / "oyun").glob("*.gif")):
        hedef = cikti / f"{gif.stem}.png"
        filtre = f"fps={FPS},scale=128:128:flags=neighbor,tile={SUTUN}x{satir}"
        r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(gif), "-vf", filtre,
                            "-frames:v", "1", "-compression_level", "9", str(hedef)], capture_output=True, text=True)
        if r.returncode:
            print(gif.stem, "HATA", r.stderr[:200])
            continue
        ust[gif.stem] = {"kare": KARE_SAYISI, "sutun": SUTUN, "satir": satir, "fps": FPS}
        print(f"serit {gif.stem}: {hedef.stat().st_size // 1024} KB")
    (cikti / "serit.json").write_text(json.dumps(ust, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    model()
    seritler()
