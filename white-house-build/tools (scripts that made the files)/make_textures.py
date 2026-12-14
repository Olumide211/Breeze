"""
Makes seamless (tiling) PBR textures in code: colour, normal and roughness maps, 1024 x 1024 PNG.
No outside images are used, so the files are original work.

  python3 make_textures.py OUT_DIR
"""
import sys, os
import numpy as np
from PIL import Image

OUT = sys.argv[1] if len(sys.argv) > 1 else "."
N = 1024
rng = np.random.default_rng(7)

def fnoise(beta=2.0, seed=0, n=N):
    """Tileable fractal noise from filtered white noise (FFT based, so it wraps)."""
    r = np.random.default_rng(seed)
    w = r.normal(size=(n, n))
    fx = np.fft.fftfreq(n)[:, None]; fy = np.fft.fftfreq(n)[None, :]
    f = np.sqrt(fx ** 2 + fy ** 2); f[0, 0] = 1
    spec = np.fft.fft2(w) / f ** (beta / 2)
    spec[0, 0] = 0
    x = np.real(np.fft.ifft2(spec))
    x -= x.min(); x /= x.max() + 1e-9
    return x

def aniso(seed, sx=1.0, sy=8.0, beta=2.0):
    """Stretched noise for wood grain / streaks (still tileable)."""
    r = np.random.default_rng(seed)
    w = r.normal(size=(N, N))
    fx = np.fft.fftfreq(N)[:, None] * sx; fy = np.fft.fftfreq(N)[None, :] * sy
    f = np.sqrt(fx ** 2 + fy ** 2); f[0, 0] = 1
    spec = np.fft.fft2(w) / f ** (beta / 2); spec[0, 0] = 0
    x = np.real(np.fft.ifft2(spec)); x -= x.min(); x /= x.max() + 1e-9
    return x

def colorize(h, c0, c1):
    c0 = np.array(c0, float); c1 = np.array(c1, float)
    return c0[None, None] + (c1 - c0)[None, None] * h[..., None]

def normal_from_height(h, strength=4.0):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return ((n * 0.5 + 0.5) * 255).astype(np.uint8)

def save(name, col, height, rough, strength=4.0):
    d = os.path.join(OUT, name); os.makedirs(d, exist_ok=True)
    Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).save(os.path.join(d, f"{name}_color.png"))
    Image.fromarray(normal_from_height(height, strength)).save(os.path.join(d, f"{name}_normal.png"))
    Image.fromarray((np.clip(rough, 0, 1) * 255).astype(np.uint8)).save(os.path.join(d, f"{name}_roughness.png"))
    Image.fromarray((np.clip(height, 0, 1) * 255).astype(np.uint8)).save(os.path.join(d, f"{name}_height.png"))

def ashlar(rows=8, cols=4, mortar=0.012, seed=1):
    """Coursed stone blocks (like the Aquia sandstone walls). Returns block mask and per-block id noise."""
    y = (np.arange(N) / N)[:, None] * rows; x = (np.arange(N) / N)[None, :] * cols
    row = np.floor(y).astype(int) % rows
    xs = x + (row % 2) * 0.5
    fy = y - np.floor(y); fx = xs - np.floor(xs)
    m = (np.minimum(fy, 1 - fy) > mortar * rows) & (np.minimum(fx, 1 - fx) > mortar * cols)
    r = np.random.default_rng(seed); tint = r.uniform(-1, 1, size=(rows, cols * 2 + 2))
    bid = tint[row, (np.floor(xs).astype(int)) % (cols * 2 + 2)]
    edge = np.minimum(np.minimum(fy, 1 - fy) / rows, np.minimum(fx, 1 - fx) / cols)
    return m.astype(float), bid, np.clip(edge * 60, 0, 1)

# 1. Aquia sandstone ashlar (bare walls, 1792-1797 look)
m, bid, edge = ashlar()
g = fnoise(2.2, 11); fine = fnoise(1.2, 12)
h = m * (0.6 + 0.25 * g + 0.15 * fine) * (0.7 + 0.3 * edge)
col = colorize(0.55 * g + 0.45 * fine, (168, 140, 98), (214, 190, 146)) * (1 + 0.06 * bid[..., None])
col = col * m[..., None] + (1 - m[..., None]) * np.array([150, 138, 118])
save("aquia_sandstone_ashlar", col, h, 0.85 + 0.1 * fine)

# 2. Lime whitewash over stone (finished walls): white, chalky, blocks faintly visible
lw = fnoise(1.8, 21)
h2 = 0.5 * h + 0.3 * lw
col2 = colorize(lw, (230, 228, 220), (250, 249, 244)) * (0.97 + 0.03 * m[..., None])
save("limewash_over_stone", col2, h2, 0.9 + 0.08 * lw, strength=2.0)

# 3. Whitewash wipe mask (white where painted): use as an alpha/threshold map for the "turning white" moment
streak = aniso(31, 1.0, 10.0, 2.0) * 0.6 + fnoise(2.0, 32) * 0.4
d = os.path.join(OUT, "whitewash_wipe_mask"); os.makedirs(d, exist_ok=True)
Image.fromarray((streak * 255).astype(np.uint8)).save(os.path.join(d, "whitewash_wipe_mask.png"))

# 4. Rough-sawn timber (scaffolding poles and frames)
grain = aniso(41, 1.0, 14.0, 2.4); knots = fnoise(3.0, 42)
h4 = 0.7 * grain + 0.3 * knots
col4 = colorize(h4, (102, 72, 44), (164, 122, 80))
save("rough_timber", col4, h4, 0.8 + 0.15 * grain, strength=6.0)

# 5. Scaffold planks (boards with gaps)
y = (np.arange(N) / N)[:, None] * 6
gap = ((y - np.floor(y)) > 0.04).astype(float) * np.ones((1, N))
h5 = gap * (0.6 + 0.4 * aniso(51, 14.0, 1.0, 2.2))
col5 = colorize(h5, (80, 56, 34), (150, 112, 72)) * (0.4 + 0.6 * gap[..., None])
save("scaffold_planks", col5, h5, 0.85 + 0.1 * gap, strength=6.0)

# 6. Lawn grass
gr = fnoise(0.9, 61); patches = fnoise(2.6, 62)
h6 = 0.6 * gr + 0.4 * patches
col6 = colorize(gr, (52, 86, 34), (110, 150, 62)) * (0.85 + 0.25 * patches[..., None])
save("lawn_grass", col6, h6, 0.95 + 0 * gr, strength=3.0)

# 7. Building-site mud and trampled earth (1792 open)
mu = fnoise(2.4, 71); pebbles = (fnoise(0.6, 72) > 0.82).astype(float)
h7 = 0.7 * mu + 0.3 * pebbles
col7 = colorize(mu, (74, 54, 36), (132, 102, 70)) + pebbles[..., None] * 25
save("site_mud", col7, h7, 0.75 + 0.2 * (1 - mu), strength=5.0)

# 8. Gravel drive
gv = fnoise(0.4, 81); gv2 = fnoise(1.5, 82)
h8 = 0.7 * gv + 0.3 * gv2
col8 = colorize(h8, (150, 142, 128), (214, 206, 190))
save("gravel_drive", col8, h8, 0.9 + 0 * gv, strength=7.0)

# 9. Standing-seam metal roof (grey)
x = (np.arange(N) / N)[None, :] * 16
seam = np.exp(-((x - np.round(x)) ** 2) / 0.002) * np.ones((N, 1))
h9 = 0.3 + 0.6 * seam + 0.1 * fnoise(2.0, 91)
col9 = colorize(fnoise(2.0, 92), (100, 104, 108), (140, 144, 148))
save("standing_seam_roof", col9, h9, 0.45 + 0.2 * fnoise(2.0, 93), strength=5.0)

# 10. Scorch / soot overlay (for the 1814 fire beat): dark where burned
soot = np.clip(aniso(101, 1.0, 3.0, 2.2) * 1.4 - 0.4, 0, 1)
d = os.path.join(OUT, "scorch_soot_overlay"); os.makedirs(d, exist_ok=True)
rgba = np.zeros((N, N, 4), np.uint8); rgba[..., :3] = 20; rgba[..., 3] = (soot * 255).astype(np.uint8)
Image.fromarray(rgba).save(os.path.join(d, "scorch_soot_overlay.png"))

print("textures written to", OUT)
