"""The logo and favicons (Kim, 4 Dec 2026): the painted archipelago of tools/logo/paint.js in a pointy-top hex frame, with an ink coast.

usage: python3 tools/logo/icons.py [--work work/logo] [--out assets/logo]
  reads WORK/map.png and WORK/tiles.json (run `node tools/logo/paint.js` first); needs Pillow
  writes OUT/skargard-N.png for N in 16 32 48 64 128 180 256 512 1024, and OUT/favicon.ico (16, 32 and 48, each drawn at its own size),
  and OUT/touch-180.png, the iPhone's home screen icon

The hex is cut from the middle of the map, its top and bottom corners just inside the map's edge. The coast is an ink line round the
land tiles: smoothed at 64 px and under (where a tile is under a pixel), tile by tile above. The frame is thinner at small sizes, to
leave the pixels to the map. Each size is drawn at a multiple of itself and scaled down once.

The home screen icon is the map edge to edge, without the hex: iOS fills what is transparent with a colour of its own and rounds the
corners itself, so the picture is an opaque square.

The generator has changed since the logo was chosen: paint.js now paints another seed 38. The map the logo was cut from is kept outside the
repository (project files, logo/final), so run this on that map, or the logo's island changes.
"""
import argparse, json, math, os
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

INK = (31, 42, 38)
SIZES = [16, 32, 48, 64, 128, 180, 256, 512, 1024]
FRAME = {16: 1, 32: 1.5, 48: 2, 64: 2.4, 128: 4, 180: 5, 256: 7, 512: 12, 1024: 24}  # the frame's width, in pixels of the size


def load(work):
    paint = Image.open(os.path.join(work, "map.png")).convert("RGB")
    t = json.load(open(os.path.join(work, "tiles.json")))
    W, H = paint.size
    R = t["R"]
    mask = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(mask)
    for x, y, land in zip(t["hx"], t["hy"], t["land"]):
        if land:
            d.polygon([(x + R * 1.02 * math.cos(math.radians(a)), y + R * 1.02 * math.sin(math.radians(a))) for a in range(-90, 270, 60)], fill=255)
    r = H / 2 - 9  # the hex's top and bottom corners just inside the map
    box = (int(W / 2 - r), int(H / 2 - r), int(W / 2 + r), int(H / 2 + r))
    return paint.crop(box), mask.crop(box)


def hexagon(S, r):
    c = S / 2
    return [(c + r * math.cos(math.radians(a)), c + r * math.sin(math.radians(a))) for a in range(-90, 270, 60)]


def inked(P, M, S, blur, lw):
    """The painted map at S pixels a side, its colours strengthened, with the ink coast."""
    img = P.resize((S, S), Image.LANCZOS)
    img = ImageEnhance.Contrast(ImageEnhance.Color(img).enhance(1.35)).enhance(1.25)
    land = M.resize((S, S), Image.LANCZOS).filter(ImageFilter.GaussianBlur(blur)).point(lambda v: 255 if v > 118 else 0)
    coast = ImageChops.subtract(land.filter(ImageFilter.MaxFilter(1 + 2 * lw)), land)
    img.paste(INK, (0, 0), coast)
    return img


def icon(P, M, size):
    K = 8 if size <= 64 else 4 if size <= 256 else 2 if size <= 512 else 1
    S = size * K
    if size <= 64:
        blur, lw = S / 90, int(S / 110)
    else:
        blur, lw = 0.4 * K, max(1, round(size / 200 * K / 2))
    img = inked(P, M, S, blur, lw)
    clip = Image.new("L", (S, S), 0)
    ImageDraw.Draw(clip).polygon(hexagon(S, S / 2 * 0.96), fill=255)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(img, (0, 0), clip)
    ImageDraw.Draw(out).polygon(hexagon(S, S / 2 * 0.96), outline=INK + (255,), width=round(FRAME[size] * K))
    return out.resize((size, size), Image.LANCZOS)


def touch(P, M, size=180):
    """The home screen icon: an opaque square of the map, a little inside its edge."""
    K, e = 4, round(P.size[0] * 0.015)
    box = (e, e, P.size[0] - e, P.size[1] - e)
    return inked(P.crop(box), M.crop(box), size * K, 0.4 * K, K).resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--work", default="work/logo")
    ap.add_argument("--out", default="assets/logo")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    P, M = load(a.work)
    icons = {s: icon(P, M, s) for s in SIZES}
    for s, im in icons.items():
        im.save(os.path.join(a.out, f"skargard-{s}.png"), optimize=True)
    touch(P, M).save(os.path.join(a.out, "touch-180.png"), optimize=True)
    icons[48].save(os.path.join(a.out, "favicon.ico"), sizes=[(48, 48), (32, 32), (16, 16)], append_images=[icons[32], icons[16]])
    print(f"{len(icons)} sizes, favicon.ico and touch-180.png -> {a.out}")
