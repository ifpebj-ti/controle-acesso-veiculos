"""Draw seeded, fictitious Brazilian plate crops for the offline OCR baseline.

The drawing is only a rough stand-in for a plate. It uses the generic Aileron
font bundled with Pillow, not the official plate typeface, and it never
simulates a vehicle, a scene or a camera.
"""

import argparse
from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
from random import Random
import string

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

FORMATS = ("legacy", "mercosur")
CONDITIONS = ("normal", "low_light", "angled", "blurred")
# Official plates measure 400 mm x 130 mm. Drawn at 2 px/mm, then reduced.
PLATE_SIZE = (800, 260)
OUTPUT_SIZE = (215, 80)
MARGIN = 7
BACKGROUND = (92, 94, 98)


@dataclass(frozen=True)
class Sample:
  index: int
  text: str
  plate_format: str
  condition: str
  image: Image.Image


def random_text(plate_format, rng):
  """LLLNNNN or LLLNLNN, uniform over letters and digits."""
  pattern = "LLLNNNN" if plate_format == "legacy" else "LLLNLNN"
  return "".join(rng.choice(string.ascii_uppercase if kind == "L" else string.digits)
                 for kind in pattern)


def _centered(draw, text, box, size, fill, stroke):
  font = ImageFont.load_default(size)
  left, top, right, bottom = draw.textbbox((0, 0), text, font=font, stroke_width=stroke)
  x = box[0] + (box[2] - box[0] - (right - left)) / 2 - left
  y = box[1] + (box[3] - box[1] - (bottom - top)) / 2 - top
  draw.text((round(x), round(y)), text, font=font, fill=fill,
            stroke_width=stroke, stroke_fill=fill)


def _paste_glyph(plate, character, box, ink):
  """Fit wide letters to their cell, because plate characters share one width."""
  font = ImageFont.load_default(176)
  mask = Image.new("L", (260, 260), 0)
  ImageDraw.Draw(mask).text((40, 20), character, font=font, fill=255,
                            stroke_width=5, stroke_fill=255)
  glyph = mask.crop(mask.getbbox())
  limit = round(box[2] - box[0]) - 12
  if glyph.width > limit:
    glyph = glyph.resize((limit, glyph.height), Image.Resampling.LANCZOS)
  position = (round((box[0] + box[2] - glyph.width) / 2),
              round((box[1] + box[3] - glyph.height) / 2))
  plate.paste(ink, (*position, position[0] + glyph.width, position[1] + glyph.height), glyph)


def draw_plate(text, plate_format):
  legacy = plate_format == "legacy"
  plate = Image.new("RGB", PLATE_SIZE, (184, 186, 188) if legacy else (238, 240, 240))
  draw = ImageDraw.Draw(plate)
  width, height = PLATE_SIZE
  ink = (24, 24, 26)
  if legacy:
    _centered(draw, "DEMONSTRACAO", (0, 14, width, 56), 34, ink, 1)
    cells = list(text[:3]) + ["-"] + list(text[3:])
    weights = [1, 1, 1, 0.45, 1, 1, 1, 1]
  else:
    draw.rectangle((0, 0, width, 60), fill=(22, 60, 140))
    _centered(draw, "BRASIL", (0, 8, width, 52), 38, (240, 240, 240), 1)
    cells, weights = list(text), [1] * 7
  draw.rectangle((0, 0, width - 1, height - 1), outline=ink, width=6)
  unit = (width - 40) / sum(weights)
  x = 20.0
  for character, weight in zip(cells, weights):
    _paste_glyph(plate, character, (x, 68, x + unit * weight, height - 12), ink)
    x += unit * weight
  return plate


def _add_noise(image, amplitude, rng):
  size = image.size
  noise = Image.frombytes("L", size, rng.randbytes(size[0] * size[1]))
  noise = noise.point([value * 2 * amplitude // 255 for value in range(256)])
  return ImageChops.add(image, Image.merge("RGB", (noise,) * 3), offset=-amplitude)


def _scale(image, gain, offset=0):
  return image.point([max(0, min(255, round(value * gain + offset)))
                      for value in range(256)] * 3)


def _perspective(quad, width, height):
  """Coefficients mapping an output rectangle to a source quad (NW, NE, SE, SW)."""
  (x0, y0), (x1, y1), (x2, y2), (x3, y3) = quad
  dx1, dx2, dx3 = x1 - x2, x3 - x2, x0 - x1 + x2 - x3
  dy1, dy2, dy3 = y1 - y2, y3 - y2, y0 - y1 + y2 - y3
  determinant = dx1 * dy2 - dx2 * dy1
  g = (dx3 * dy2 - dx2 * dy3) / determinant
  h = (dx1 * dy3 - dx3 * dy1) / determinant
  return ((x1 - x0 + g * x1) / width, (x3 - x0 + h * x3) / height, x0,
          (y1 - y0 + g * y1) / width, (y3 - y0 + h * y3) / height, y0,
          g / width, h / height)


def _angle(image, rng):
  """Side view (narrower, one end smaller) followed by an in-plane rotation."""
  width, height = image.size
  pad = rng.uniform(0.15, 0.40) * height
  left, right = (pad, 0) if rng.random() < 0.5 else (0, pad)
  quad = ((0, -left), (width, -right), (width, height + right), (0, height + left))
  size = (round(width * rng.uniform(0.60, 0.85)), height)
  image = image.convert("RGBA").transform(size, Image.Transform.PERSPECTIVE,
                                          _perspective(quad, *size),
                                          Image.Resampling.BICUBIC, fillcolor=(0, 0, 0, 0))
  image = image.rotate(rng.choice((-1, 1)) * rng.uniform(5, 12),
                       Image.Resampling.BICUBIC, expand=True, fillcolor=(0, 0, 0, 0))
  return image.crop(image.getchannel("A").getbbox())


def render(text, plate_format, condition, rng):
  image = draw_plate(text, plate_format).convert("RGBA")
  if condition == "angled":
    image = _angle(image, rng)
  image.thumbnail((OUTPUT_SIZE[0] - 2 * MARGIN, OUTPUT_SIZE[1] - 2 * MARGIN),
                  Image.Resampling.LANCZOS)
  output = Image.new("RGB", OUTPUT_SIZE, BACKGROUND)
  output.paste(image, ((OUTPUT_SIZE[0] - image.width) // 2,
                       (OUTPUT_SIZE[1] - image.height) // 2), image)
  if condition == "blurred":
    output = output.filter(ImageFilter.GaussianBlur(rng.uniform(1.5, 3.0)))
  if condition == "low_light":
    return _add_noise(_scale(output, rng.uniform(0.10, 0.25), 6), 18, rng)
  return _add_noise(_scale(output, rng.uniform(0.85, 1.05)), 5, rng)


def generate(seed, per_cell):
  """Return per_cell samples for each format and condition in shuffled order."""
  if per_cell < 1:
    raise ValueError("Each format and condition needs at least one sample.")
  rng = Random(seed)
  cells = [(plate_format, condition) for plate_format in FORMATS
           for condition in CONDITIONS for _ in range(per_cell)]
  rng.shuffle(cells)
  used, samples = set(), []
  for index, (plate_format, condition) in enumerate(cells):
    text = random_text(plate_format, rng)
    while text in used:
      text = random_text(plate_format, rng)
    used.add(text)
    samples.append(Sample(index, text, plate_format, condition,
                          render(text, plate_format, condition, rng)))
  return samples


def fingerprint(samples):
  """SHA-256 over labels and pixels, so a rerun can prove it saw the same set."""
  digest = hashlib.sha256()
  for sample in samples:
    digest.update(f"{sample.index}|{sample.text}|{sample.condition}|".encode())
    digest.update(sample.image.tobytes())
  return digest.hexdigest()


def main():
  parser = argparse.ArgumentParser(description=__doc__)
  parser.add_argument("--seed", type=int, required=True)
  parser.add_argument("--per-cell", type=int, default=2)
  parser.add_argument("--out", type=Path, required=True,
                      help="Folder outside the repository for PNG files and a manifest.")
  args = parser.parse_args()
  samples = generate(args.seed, args.per_cell)
  args.out.mkdir(parents=True, exist_ok=True)
  with (args.out / "manifest.jsonl").open("w", encoding="utf-8", newline="\n") as stream:
    for sample in samples:
      name = f"{sample.index:05d}.png"
      sample.image.save(args.out / name)
      stream.write(json.dumps({"file": name, "expected": sample.text,
                               "format": sample.plate_format,
                               "condition": sample.condition}) + "\n")
  print(json.dumps({"samples": len(samples), "sha256": fingerprint(samples)}))


if __name__ == "__main__":
  main()
