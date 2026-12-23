"""Restore the night photos: glare veil, orange cast, light streaks, noise, dark faces, softness.

Only light, colour and sharpness change. Nothing is generated or redrawn, so
faces stay exactly the people who were there.

Needs: pip install numpy pillow opencv-python-headless
"""
from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np

Array = np.ndarray


@dataclass(frozen=True)
class Recipe:
    veil: float = 0.0        # remove the pale glow that lamps spread over the lens
    cast: float = 0.35       # neutralise sodium-orange tint in dim areas
    streaks: tuple[float, ...] = field(default=())  # angles of lamp rays, degrees below horizontal
    denoise: float = 3.0
    lift: float = 0.35       # open up shadows (people against the light)
    tame: float = 0.25       # hold back glaring highlights
    sharpen: float = 0.7
    dodge: float = 0.35      # extra light on the family, see PEOPLE
    deblur: float = 0.0      # radius of the blur to reverse, in pixels at 2560 px


SIDE = Recipe(veil=0.35, dodge=0.45, lift=0.35, tame=0.3)
STAR = Recipe(cast=0.5, streaks=(42.0,), lift=0.45, sharpen=0.9)
SMEARED = Recipe(veil=0.7, cast=0.75, dodge=0.55, denoise=6.0, lift=0.55, tame=0.4, sharpen=0.8, deblur=3.0)
ACROSS = Recipe(veil=0.3, cast=0.6, dodge=0.5, streaks=(38.0, 33.0), denoise=6.0, lift=0.6, sharpen=1.0, deblur=2.4)

# Where the family stands: centre x, centre y, radius x, radius y as fractions.
PEOPLE: dict[int, tuple[float, float, float, float]] = {
    **{n: (0.42, 0.61, 0.24, 0.17) for n in range(1, 7)},
    21: (0.45, 0.66, 0.16, 0.14), 22: (0.48, 0.66, 0.16, 0.14), 23: (0.42, 0.65, 0.16, 0.14),
    24: (0.49, 0.61, 0.22, 0.15), 25: (0.52, 0.56, 0.22, 0.15), 26: (0.52, 0.56, 0.22, 0.15),
    29: (0.56, 0.60, 0.28, 0.20), 30: (0.58, 0.66, 0.28, 0.20),
    33: (0.50, 0.52, 0.19, 0.14), 34: (0.51, 0.53, 0.19, 0.14), 35: (0.51, 0.52, 0.19, 0.14),
    36: (0.44, 0.55, 0.28, 0.20), 37: (0.48, 0.56, 0.28, 0.20), 38: (0.65, 0.58, 0.22, 0.18),
}

RECIPES: dict[int, Recipe] = {
    **{n: SIDE for n in range(1, 7)},
    **{n: Recipe(cast=0.3, lift=0.35) for n in range(7, 14)},
    **{n: Recipe(cast=0.5, lift=0.4) for n in range(14, 18)},
    18: Recipe(cast=0.4, lift=0.4),
    19: Recipe(cast=0.75, veil=0.25, lift=0.35),
    20: Recipe(cast=0.3, lift=0.3, sharpen=0.8),
    21: STAR, 22: STAR, 23: STAR,
    24: SMEARED, 25: SMEARED, 26: SMEARED,
    29: Recipe(cast=0.45, veil=0.4, denoise=4.0, lift=0.5, tame=0.35, sharpen=1.0, deblur=1.8),
    30: Recipe(cast=0.45, veil=0.4, denoise=4.0, lift=0.55, tame=0.35, sharpen=1.0, deblur=2.2),
    31: Recipe(cast=0.4, lift=0.3),
    32: Recipe(cast=0.6, veil=0.3, streaks=(38.0,), denoise=5.0, lift=0.35, sharpen=0.9, deblur=1.4),
    33: ACROSS, 34: ACROSS, 35: ACROSS,
    36: Recipe(cast=0.4, lift=0.35, dodge=0.22), 37: Recipe(cast=0.4, lift=0.35, dodge=0.22),
    38: Recipe(cast=0.45, lift=0.35, dodge=0.22, sharpen=1.0, deblur=2.0),
}


def smoothstep(low: float, high: float, x: Array) -> Array:
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def guided(guide: Array, source: Array, radius: int, eps: float) -> Array:
    """Edge-aware smoothing (He et al.), grey guide, values in 0..1."""
    box = lambda x: cv2.blur(x, (radius, radius))
    mean_g, mean_s = box(guide), box(source)
    a = (box(guide * source) - mean_g * mean_s) / (box(guide * guide) - mean_g**2 + eps)
    return box(a) * guide + box(mean_s - a * mean_g)


def detail_mask(luma: Array) -> Array:
    """1 on textured parts (lit facade, people), 0 on plain sky."""
    edges = np.abs(luma - cv2.GaussianBlur(luma, (0, 0), 4))
    return smoothstep(0.010, 0.035, cv2.GaussianBlur(edges, (0, 0), 22))


def remove_streaks(rgb: Array, angles: tuple[float, ...]) -> Array:
    height, width = rgb.shape[:2]
    size = int(np.hypot(height, width)) + 4
    out = rgb
    for angle in angles:
        turn = cv2.getRotationMatrix2D((width / 2, height / 2), angle, 1)
        turn[:, 2] += (size / 2 - width / 2, size / 2 - height / 2)
        flat = cv2.warpAffine(out, turn, (size, size), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        along = cv2.blur(flat, (221, 3))
        floor = cv2.morphologyEx(along, cv2.MORPH_OPEN, np.ones((91, 1), np.uint8))
        ray = np.clip(along - cv2.GaussianBlur(floor, (0, 0), 9), 0, 0.3)
        back = cv2.warpAffine(ray, cv2.invertAffineTransform(turn), (width, height), flags=cv2.INTER_LINEAR)
        luma = out.mean(axis=2).astype(np.float32)
        # Lamps and the hanging star keep their full brightness.
        shining = cv2.GaussianBlur(cv2.dilate((luma > 0.72).astype(np.float32), np.ones((19, 19), np.uint8)), (0, 0), 7)
        plain = (1 - detail_mask(luma)) * (1 - np.clip(shining, 0, 1))
        # Only rays warmer than the sky are lamp glare, and nothing may drop below
        # the sky around it, otherwise the removal would leave dark scratches.
        small = cv2.resize(out, (width // 8, height // 8), interpolation=cv2.INTER_AREA)
        sky = np.dstack([cv2.medianBlur((small[..., c] * 255).astype(np.uint8), 41) for c in range(3)]).astype(np.float32) / 255
        sky = cv2.GaussianBlur(cv2.resize(sky, (width, height), interpolation=cv2.INTER_CUBIC), (0, 0), 12)
        top = 1 - smoothstep(0.40, 0.47, np.linspace(0, 1, height, dtype=np.float32))[:, None]
        cleared = np.maximum(out - back * 1.15, np.minimum(out, sky))
        out = (out + (cleared - out) * (plain * top)[..., None]).astype(np.float32)
    return out


def soften_rays_on_people(rgb: Array, angles: tuple[float, ...], people: tuple[float, float, float, float]) -> Array:
    """Subtract thin lamp rays that cross the family. Additive light only, no inpainting."""
    height, width = rgb.shape[:2]
    x, y, rx, ry = people
    left, right = int(max(0, x - rx * 1.6) * width), int(min(1, x + rx * 1.6) * width)
    top, bottom = int(max(0, y - ry * 1.6) * height), int(min(1, y + ry * 1.6) * height)
    patch = rgb[top:bottom, left:right].copy()
    h, w = patch.shape[:2]
    size = int(np.hypot(h, w)) + 4
    rows, columns = np.mgrid[0:h, 0:w].astype(np.float32)
    window = 1 - smoothstep(0.6, 1.0, np.hypot((columns / w - 0.5) * 2, (rows / h - 0.5) * 2))
    for angle in angles:
        turn = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1)
        turn[:, 2] += (size / 2 - w / 2, size / 2 - h / 2)
        flat = cv2.warpAffine(patch, turn, (size, size), borderMode=cv2.BORDER_REFLECT)
        # A ray is a thin ridge that stays bright along a long run; a cheek or a letter is not.
        ridge = np.clip(flat - cv2.morphologyEx(cv2.GaussianBlur(flat, (1, 5), 0), cv2.MORPH_OPEN, np.ones((27, 1), np.uint8)), 0, 0.35).min(axis=2)
        run = cv2.erode(cv2.blur(ridge, (41, 1)), np.ones((1, 61), np.uint8))
        run = cv2.dilate(run, np.ones((1, 61), np.uint8))
        ray = np.minimum(ridge, run * 1.6)
        back = cv2.warpAffine(cv2.GaussianBlur(ray, (9, 3), 0), cv2.invertAffineTransform(turn), (w, h))
        patch = np.clip(patch - (back * window)[..., None] * 0.85, 0, 1).astype(np.float32)
    out = rgb.copy(); out[top:bottom, left:right] = patch
    return out


def remove_veil(rgb: Array, strength: float) -> Array:
    luma = rgb.mean(axis=2)
    darkest = cv2.erode(rgb.min(axis=2), np.ones((25, 25), np.uint8))
    veil = np.clip(guided(luma, cv2.GaussianBlur(darkest, (0, 0), 14), 121, 2e-3), 0, 0.75)[..., None] * strength
    # A little stays, otherwise night air turns into cut-out black.
    veil = np.maximum(veil - 0.025, 0)
    return np.clip((rgb - veil) / (1 - veil), 0, 1).astype(np.float32)


def reverse_blur(luma: Array, radius: float) -> Array:
    """A few damped Richardson-Lucy steps, kept away from burnt-out lamps."""
    sigma = radius * 0.72
    estimate, observed = luma.copy(), np.clip(luma, 1e-3, 1)
    for _ in range(5):
        ratio = observed / np.clip(cv2.GaussianBlur(estimate, (0, 0), sigma), 1e-3, None)
        estimate = np.clip(estimate * cv2.GaussianBlur(np.clip(ratio, 0.75, 1.35), (0, 0), sigma), 0, 1)
    lamps = cv2.GaussianBlur(cv2.dilate((luma > 0.93).astype(np.float32), np.ones((15, 15), np.uint8)), (0, 0), 6)
    edges = np.abs(cv2.GaussianBlur(luma, (0, 0), 1.6) - cv2.GaussianBlur(luma, (0, 0), 5))
    where = smoothstep(0.004, 0.022, cv2.GaussianBlur(edges, (0, 0), 3)) * (1 - 0.85 * np.clip(lamps, 0, 1))
    # Edges get steeper but never overshoot their surroundings (no outlines).
    kernel = np.ones((9, 9), np.uint8)
    estimate = np.clip(estimate, cv2.erode(luma, kernel), cv2.dilate(luma, kernel))
    return luma + (estimate - luma) * where * 0.8


def sharpen(luma: Array, amount: float) -> Array:
    out = luma.copy()
    for sigma, share in ((1.2, 0.55), (3.0, 0.45)):
        high = luma - cv2.GaussianBlur(luma, (0, 0), sigma)
        out += np.sign(high) * np.maximum(np.abs(high) - 0.006, 0) * amount * share
    # Never brighter or darker than the neighbourhood: no halos.
    kernel = np.ones((5, 5), np.uint8)
    return np.clip(out, cv2.erode(luma, kernel) - 0.008, cv2.dilate(luma, kernel) + 0.008)


def enhance(image: Array, recipe: Recipe, people: tuple[float, float, float, float] | None = None) -> Array:
    """RGB uint8 in, RGB uint8 out."""
    # Keep a third of the original grain: fully smoothed skin looks painted.
    clean = cv2.fastNlMeansDenoisingColored(cv2.cvtColor(image, cv2.COLOR_RGB2BGR), None, recipe.denoise, recipe.denoise * 1.8, 5, 15)
    rgb = (cv2.cvtColor(clean, cv2.COLOR_BGR2RGB).astype(np.float32) * 0.67 + image.astype(np.float32) * 0.33) / 255
    if recipe.streaks:
        rgb = remove_streaks(rgb, recipe.streaks)
        if people and recipe is ACROSS:
            rgb = soften_rays_on_people(rgb, (52.0, 45.0, 38.0, 32.0, 26.0), people)
    if recipe.veil:
        rgb = remove_veil(rgb, recipe.veil)

    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB)  # L 0..100, a/b signed
    luma = lab[..., 0] / 100

    # Orange cast: pull the slow-moving colour of dim, orange areas to neutral.
    slow_a, slow_b = (cv2.GaussianBlur(lab[..., c], (0, 0), 45) for c in (1, 2))
    chroma = np.hypot(slow_a, slow_b) + 1e-3
    orange = smoothstep(0.35, 0.8, (0.45 * slow_a + 0.89 * slow_b) / chroma) * smoothstep(3, 12, chroma)
    dim = 1 - smoothstep(0.45, 0.8, cv2.GaussianBlur(luma, (0, 0), 20))
    # Plain sky is neutralised fully; ground and skin keep half of their warmth.
    pull = recipe.cast * orange * dim * (0.45 + 0.55 * (1 - detail_mask(luma)))
    lab[..., 1] -= slow_a * pull * 0.95
    lab[..., 2] -= slow_b * pull

    if recipe.deblur:
        luma = reverse_blur(luma, recipe.deblur)

    # Relight on a smooth base layer, so local contrast and texture survive.
    base = np.clip(guided(luma, luma, 81, 4e-3), 1e-3, 1)
    texture = luma - base
    height, width = luma.shape
    rows, columns = np.mgrid[0:height, 0:width].astype(np.float32)
    # Below the skyline shadows open up; the sky itself stays dark and clean.
    street = smoothstep(0.30, 0.44, rows / height) if height > width else np.ones_like(luma)
    strength = recipe.lift * street
    if people:
        x, y, rx, ry = people
        reach = np.hypot((columns / width - x) / rx, (rows / height - y) / ry)
        strength = strength + recipe.dodge * (1 - smoothstep(0.3, 1.5, reach))
    # base + k*base*(1-base)^3 rises steadily for every k used here, so nothing can
    # turn brighter than something that was brighter before: faces keep their modelling.
    room = (1 - base) ** 3 * smoothstep(0.015, 0.09, base)
    lifted = base + 2.0 * strength * base * room
    lifted -= recipe.tame * smoothstep(0.7, 1.0, base) * (base - 0.7) * 0.5
    out = lifted + texture * (1 + 0.9 * strength * room)
    # Clean black point for the night sky.
    floor = min(float(np.percentile(out, 0.7)), 0.09)
    out = np.clip((out - floor) / (1 - floor), 0, 1)
    out = sharpen(out.astype(np.float32), recipe.sharpen)

    lab[..., 1:] *= np.clip(out / np.maximum(luma, 0.04), 0.7, 1.9)[..., None] ** 0.8
    lab[..., 0] = np.clip(out, 0, 1) * 100
    result = cv2.cvtColor(lab.astype(np.float32), cv2.COLOR_LAB2RGB)
    return (np.clip(result, 0, 1) * 255 + 0.5).astype(np.uint8)
