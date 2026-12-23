"""Build web copies of every photo plus one atlas for the final photo swarm.

Usage: python tools/prepare_photos.py
Every photo is restored first, see enhance_photos.py. The originals are only read.
Needs: pip install numpy pillow opencv-python-headless
"""
import io
import json
from pathlib import Path

import numpy as np
from enhance_photos import PEOPLE, RECIPES, Recipe, enhance
from PIL import Image, ImageCms, ImageOps

ROOT = Path(__file__).resolve().parent.parent
# 24 to 26 are blurred by camera shake; somebody covers the lens in 27 and 28.
SKIPPED = {24, 25, 26, 27, 28}
OUT = ROOT / "public" / "memories"
ATLAS_WIDTH, ATLAS_HEIGHT = 2048, 2560
TALL, WIDE = (222, 488), (505, 230)


def load_srgb(path: Path) -> Image.Image:
    """Phone photos may carry a linear or wide-gamut profile; browsers get sRGB."""
    with Image.open(path) as raw:
        image = ImageOps.exif_transpose(raw).convert("RGB")
        profile = raw.info.get("icc_profile")
    if not profile:
        return image
    source = ImageCms.ImageCmsProfile(io.BytesIO(profile))
    return ImageCms.profileToProfile(image, source, ImageCms.createProfile("sRGB"), outputMode="RGB")


def main() -> None:
    sources = sorted(ROOT.parent.glob("*.jpg"))
    atlas = Image.new("RGB", (ATLAS_WIDTH, ATLAS_HEIGHT), (6, 10, 12))
    rects: list[dict[str, float | int]] = []
    tall_count = wide_count = 0
    for number, path in enumerate(sources, start=1):
        if number in SKIPPED:
            continue
        pixels = np.asarray(load_srgb(path))
        image = Image.fromarray(enhance(pixels, RECIPES.get(number, Recipe()), PEOPLE.get(number)))
        for suffix, limit, quality in (("", 1920, 90), ("-sm", 1024, 86), ("-xs", 720, 82)):
            target = OUT / f"{number}{suffix}.webp"
            copy = image.copy()
            copy.thumbnail((limit, limit), Image.Resampling.LANCZOS)
            copy.save(target, quality=quality, method=6)
        is_wide = image.width > image.height
        size = WIDE if is_wide else TALL
        if is_wide:
            x, y = (wide_count % 4) * 512, 2000 + (wide_count // 4) * 240
            wide_count += 1
        else:
            x, y = (tall_count % 9) * 227, (tall_count // 9) * 496
            tall_count += 1
        atlas.paste(ImageOps.fit(image, size, Image.Resampling.LANCZOS), (x, y))
        rects.append({
            "id": number,
            "aspect": round(size[0] / size[1], 4),
            "u": x / ATLAS_WIDTH, "v": 1 - (y + size[1]) / ATLAS_HEIGHT,
            "w": size[0] / ATLAS_WIDTH, "h": size[1] / ATLAS_HEIGHT,
        })
    atlas.save(OUT / "atlas.webp", quality=84, method=6)
    atlas.resize((ATLAS_WIDTH // 2, ATLAS_HEIGHT // 2), Image.Resampling.LANCZOS).save(OUT / "atlas-xs.webp", quality=80, method=6)
    (ROOT / "src" / "atlas.json").write_text(json.dumps(rects, indent=1), encoding="utf-8")
    print(f"{len(rects)} photos, {tall_count} tall, {wide_count} wide")


if __name__ == "__main__":
    main()
