"""Put manor.js's shots together as labelled sheets: python3 docs/mocks/manor/sheet.py SHOTS_DIR OUT_DIR"""
import sys
from PIL import Image, ImageDraw, ImageFont

src, out = sys.argv[1:3]
NAMES = {"A": "A  Timber hall on a stone cellar", "B": "B  White stone house", "C": "C  Brick hall with a stair turret"}
FONT = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 34)


def crop(name, box):
    return Image.open(f"{src}/{name}.png").convert("RGB").crop(box)


def label(im, text):
    d = ImageDraw.Draw(im)
    w = d.textlength(text, font=FONT)
    d.rounded_rectangle((14, 14, 38 + w, 66), 10, fill=(247, 239, 220), outline=(44, 32, 28), width=3)
    d.text((26, 20), text, font=FONT, fill=(44, 32, 28))
    return im


def stack(ims, path, gap=10):
    sheet = Image.new("RGB", (ims[0].width, sum(i.height + gap for i in ims) - gap), (247, 239, 220))
    y = 0
    for im in ims:
        sheet.paste(im, (0, y))
        y += im.height + gap
    sheet.save(path)


NEAR = (960, 610, 2060, 1130)
stack([label(crop(f"{k}-near", NEAR), t) for k, t in NAMES.items()]
      + [label(crop("A-farm", (1240, 690, 2340, 1130)), "An ordinary farm, same zoom")], f"{out}/1-three-houses.png")
stack([label(crop(f"{k}-far", (760, 560, 2060, 1160)), t) for k, t in NAMES.items()], f"{out}/2-from-afar.png")
label(crop("winter-B-near", NEAR), "B in winter").save(f"{out}/3-winter.png")
