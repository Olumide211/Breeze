"""
Makes simple equirectangular sky backgrounds (2048 x 1024 PNG) for four times of day, plus a
Washington skyline silhouette strip for the horizon. Made in code, no outside images.
For real lighting in three.js, the built-in Sky shader (three/examples/jsm/objects/Sky.js) looks better;
use these as a backdrop or for quick tests.

  python3 make_skies.py OUT_DIR
"""
import sys, os, math
import numpy as np
from PIL import Image, ImageDraw

OUT = sys.argv[1] if len(sys.argv) > 1 else "."
os.makedirs(OUT, exist_ok=True)
W, H = 2048, 1024
rng = np.random.default_rng(3)

def grad(stops):
    """stops: list of (elevation 0..1 from horizon to zenith, rgb). Below horizon = haze colour."""
    v = 1 - np.arange(H) / (H - 1)              # 1 at top, 0 at bottom
    el = (v - 0.5) * 2                           # -1 bottom, 0 horizon, 1 zenith
    img = np.zeros((H, 3))
    ks = [s[0] for s in stops]; cs = np.array([s[1] for s in stops], float)
    e = np.clip(el, 0, 1)
    for c in range(3): img[:, c] = np.interp(e, ks, cs[:, c])
    img[el < 0] = cs[0] * 0.85
    return np.repeat(img[:, None, :], W, 1)

def sun(img, az_deg, el_deg, color, size=18, glow=260, strength=1.0):
    yy, xx = np.mgrid[0:H, 0:W]
    sx = (az_deg / 360) * W; sy = H / 2 - (el_deg / 90) * (H / 2)
    dx = np.minimum(abs(xx - sx), W - abs(xx - sx)); d = np.hypot(dx, yy - sy)
    halo = np.exp(-(d / glow) ** 2) * 0.6 * strength
    disc = (d < size).astype(float) * strength
    c = np.array(color, float)
    return img * (1 - halo[..., None] * 0.4) + c * halo[..., None] + c * disc[..., None]

def clouds(img, amount, tint, seed):
    r = np.random.default_rng(seed); w = r.normal(size=(H // 4, W // 4))
    fy = np.fft.fftfreq(H // 4)[:, None]; fx = np.fft.fftfreq(W // 4)[None, :] * 3.0
    f = np.sqrt(fx ** 2 + fy ** 2); f[0, 0] = 1
    n = np.real(np.fft.ifft2(np.fft.fft2(w) / f ** 1.1)); n = (n - n.min()) / (n.max() - n.min())
    n = np.array(Image.fromarray((n * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)) / 255
    el = 1 - np.arange(H) / (H - 1); band = np.clip((el - 0.5) * 6, 0, 1) * np.clip((0.95 - el) * 4, 0, 1)
    m = np.clip((n - (1 - amount)) * 3, 0, 1) * band[:, None]
    return img * (1 - m[..., None]) + np.array(tint, float) * m[..., None]

def stars(img, count=2500):
    out = img.copy()
    ys = rng.integers(0, H // 2 - 20, count); xs = rng.integers(0, W, count); b = rng.uniform(80, 255, count)
    for y, x, v in zip(ys, xs, b): out[y, x] = np.maximum(out[y, x], v)
    return out

def save(name, img):
    Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(os.path.join(OUT, name))

dawn = grad([(0, (238, 196, 160)), (0.12, (214, 196, 200)), (0.45, (150, 170, 205)), (1, (92, 120, 170))])
dawn = sun(dawn, 90, 4, (255, 214, 160), glow=300, strength=0.8); dawn = clouds(dawn, 0.35, (240, 214, 200), 1)
save("sky_01_dawn_fog_1792.png", dawn)

noon = grad([(0, (206, 222, 236)), (0.2, (150, 190, 228)), (1, (64, 120, 196))])
noon = sun(noon, 180, 55, (255, 250, 235), size=14, glow=180, strength=0.7); noon = clouds(noon, 0.42, (250, 250, 252), 2)
save("sky_02_midday_build.png", noon)

sunset = grad([(0, (255, 150, 90)), (0.06, (246, 120, 110)), (0.2, (170, 110, 150)), (0.5, (70, 70, 120)), (1, (24, 30, 64))])
sunset = sun(sunset, 270, 2, (255, 190, 120), size=22, glow=340, strength=1.0); sunset = clouds(sunset, 0.38, (240, 140, 130), 3)
save("sky_03_sunset_turn.png", sunset)

night = grad([(0, (40, 44, 70)), (0.1, (22, 26, 52)), (1, (6, 8, 20))])
night = stars(night); night = sun(night, 120, 35, (230, 232, 240), size=10, glow=90, strength=0.5)
save("sky_04_night_reveal.png", night)

# Washington horizon silhouette (transparent PNG strip, tileable left-right): low city line with the
# Washington Monument as the one tall shape, for the dusk background.
SW, SH = 4096, 512
sil = Image.new("RGBA", (SW, SH), (0, 0, 0, 0)); d = ImageDraw.Draw(sil)
base = SH - 40; x = 0
while x < SW:
    w = int(rng.integers(20, 90)); h = int(rng.integers(10, 70))
    d.rectangle([x, base - h, x + w, SH], fill=(20, 22, 34, 255)); x += w
d.rectangle([0, base, SW, SH], fill=(20, 22, 34, 255))
mx = SW // 2; mw = 26; mh = 300
d.polygon([(mx - mw, base), (mx + mw, base), (mx + mw * 0.72, base - mh), (mx, base - mh - 34), (mx - mw * 0.72, base - mh)], fill=(20, 22, 34, 255))
for k in range(2):  # two red aircraft lights near the top
    d.ellipse([mx - 4 + (k * 2 - 1) * 10, base - mh - 6, mx + 4 + (k * 2 - 1) * 10, base - mh + 2], fill=(255, 40, 40, 255))
sil.save(os.path.join(OUT, "horizon_washington_silhouette.png"))
print("skies written to", OUT)
