"""Oyun paketlerini PC'de calistirip site icin gercek onizleme GIF'i uretir.

    python -I site/onizleme.py [oyun_id ...]

firmware/oyunlar/onizle.cpp ile her oyunu derler (g++), 3 sn'lik kareleri PPM olarak alir,
ffmpeg ile 2x en-yakin-komsu buyutulmus GIF'e cevirir: site/web/public/medya/oyun/<id>.gif
Kart gerekmez, firmware'e dokunmaz.
"""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
OYUNLAR = KOK / "firmware" / "oyunlar"
CIKTI = KOK / "site" / "web" / "public" / "medya" / "oyun"
FPS = 25
SANIYE = 4


def uret(oyun: str, gecici: Path) -> str:
    klasor = OYUNLAR / oyun
    kaynaklar = sorted(str(p) for p in klasor.glob("*.cpp")) + sorted(str(p) for p in klasor.glob("*.c"))
    if not kaynaklar:
        return "kaynak yok"
    exe = gecici / f"{oyun}.exe"
    taban = OYUNLAR / "taban.c"
    derle = ["g++", "-std=gnu++17", "-O2", "-w", f"-I{klasor}", f"-I{KOK / 'firmware'}",
             str(OYUNLAR / "onizle.cpp"), *kaynaklar, "-o", str(exe)]
    r = subprocess.run(derle, capture_output=True, text=True)
    if r.returncode:
        return "derlenmedi: " + (r.stderr.strip().splitlines() or ["?"])[0][:160]
    kareler = gecici / oyun
    kareler.mkdir()
    aralik = 1000 // FPS  # onizle: her kare() cagrisi 1 ms
    r = subprocess.run([str(exe), str(kareler), str(aralik), str(FPS * SANIYE)], capture_output=True, text=True, timeout=300)
    if r.returncode or not any(kareler.iterdir()):
        return f"calismadi ({r.returncode})"
    CIKTI.mkdir(parents=True, exist_ok=True)
    hedef = CIKTI / f"{oyun}.gif"
    filtre = ("scale=iw*2:ih*2:flags=neighbor,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];"
              "[b][p]paletteuse=dither=none:diff_mode=rectangle")
    r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", str(kareler / "k%04d.ppm"),
                        "-filter_complex", filtre, "-loop", "0", str(hedef)], capture_output=True, text=True)
    if r.returncode:
        return "ffmpeg: " + r.stderr.strip()[:160]
    return f"tamam {hedef.stat().st_size // 1024} KB"


def main() -> int:
    istenen = sys.argv[1:] or sorted(p.name for p in OYUNLAR.iterdir() if (p / "oyun.cpp").exists())
    gecici = Path(tempfile.mkdtemp(prefix="onizleme_"))
    try:
        for oyun in istenen:
            print(f"{oyun:10s} {uret(oyun, gecici)}", flush=True)
    finally:
        shutil.rmtree(gecici, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
