"""Müzik modu için TEMSİLİ ekran animasyonu (site/web/public/medya/oyun/muzik.gif).

    python -I site/muzik_ekran.py && python -I site/varlik.py

Gerçek modda telefonda çalan şarkının kapağı, ritmi ve ilerlemesi gelir. Burada kapak yerine sıcak renkli soyut bir desen,
altında ritim çubukları ve ilerleme çubuğu çizilir. Şarkı adı/sanatçı UYDURULMAZ (yazı yok). Saf Python + ffmpeg.
"""
import math
import shutil
import subprocess
import tempfile
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
CIKTI = KOK / "site" / "web" / "public" / "medya" / "oyun" / "muzik.gif"
EN = BOY = 128
KARE = 100
FPS = 25

ZEMIN = (18, 13, 10)
RENK = [(255, 201, 51), (255, 122, 47), (232, 69, 44), (184, 38, 79), (255, 194, 166)]


def kare(n):
    p = [[ZEMIN] * EN for _ in range(BOY)]
    t = n / FPS
    # kapak: 84x84, (22, 8); eşmerkezli halkalar + dönen güneş dilimi
    kx, ky, kb = 22, 8, 84
    cx, cy = kx + kb / 2, ky + kb / 2
    for y in range(ky, ky + kb):
        for x in range(kx, kx + kb):
            dx, dy = x - cx + 0.5, y - cy + 0.5
            r = math.hypot(dx, dy)
            a = (math.atan2(dy, dx) + t * 0.6) % (2 * math.pi)
            halka = int(r / 7 + t * 1.5) % len(RENK)
            if (a // (math.pi / 6)) % 2 == 0 and r > 14:
                halka = (halka + 2) % len(RENK)
            p[y][x] = RENK[halka] if r > 5 else ZEMIN
    # ritim çubukları: 12 sütun
    for i in range(12):
        h = int(4 + 9 * abs(math.sin(t * (3.1 + i * 0.37) + i)))
        x0 = 22 + i * 7
        for y in range(108 - h, 108):
            for x in range(x0, x0 + 5):
                p[y][x] = RENK[(i // 3) % 4]
    # ilerleme çubuğu
    ilerleme = (t / (KARE / FPS)) % 1
    for x in range(22, 106):
        dolu = x < 22 + int(84 * ilerleme)
        for y in range(115, 118):
            p[y][x] = (255, 244, 226) if dolu else (70, 52, 44)
    bx = 22 + int(84 * ilerleme)
    for y in range(113, 120):
        for x in range(max(22, bx - 2), min(106, bx + 2)):
            p[y][x] = (255, 244, 226)
    return p


def main():
    gecici = Path(tempfile.mkdtemp(prefix="muzik_"))
    try:
        for n in range(KARE):
            with open(gecici / f"k{n:04d}.ppm", "wb") as f:
                f.write(f"P6\n{EN} {BOY}\n255\n".encode())
                f.write(bytes(c for satir in kare(n) for px in satir for c in px))
        CIKTI.parent.mkdir(parents=True, exist_ok=True)
        filtre = ("scale=iw*2:ih*2:flags=neighbor,split[a][b];[a]palettegen=max_colors=64[p];"
                  "[b][p]paletteuse=dither=none")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", str(gecici / "k%04d.ppm"),
                        "-filter_complex", filtre, "-loop", "0", str(CIKTI)], check=True)
        print(f"{CIKTI.name}: {CIKTI.stat().st_size // 1024} KB")
    finally:
        shutil.rmtree(gecici, ignore_errors=True)


if __name__ == "__main__":
    main()
