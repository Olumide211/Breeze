"""
Synthesises every sound effect, ambience loop and the music bed from scratch (numpy + scipy,
no samples, no downloads), so all audio here is original work you can use freely.

  python3 make_audio.py OUT_DIR

Music: 42 s, timed to the 5-beat plan (0-5 open, 5-18 build, 18-24 whitewash, 24-32 additions, 32-42 reveal),
written as a full mix plus three stems (pads, pulse, percussion) so you can re-balance in CapCut.
"""
import os, sys, math
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt, lfilter

SR = 44100
OUT = sys.argv[1] if len(sys.argv) > 1 else "."
rng = np.random.default_rng(1792)

def t_(d): return np.arange(int(d * SR)) / SR
def noise(d): return rng.uniform(-1, 1, int(d * SR))
def env(n, a=0.005, decay=0.2):
    t = np.arange(n) / SR
    return np.minimum(t / max(a, 1e-4), 1) * np.exp(-np.maximum(t - a, 0) / max(decay, 1e-4))
def lp(x, f, o=2): return sosfilt(butter(o, f, "low", fs=SR, output="sos"), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, "high", fs=SR, output="sos"), x)
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], "band", fs=SR, output="sos"), x)
def norm(x, p=0.89):
    m = np.max(np.abs(x)); return x / m * p if m > 0 else x
def fade(x, i=0.01, o=0.05):
    n = len(x); a = int(i * SR); b = int(o * SR)
    if a: x[:a] *= np.linspace(0, 1, a)
    if b: x[-b:] *= np.linspace(1, 0, b)
    return x
def loopify(x, xf=0.5):
    n = int(xf * SR); head = x[:n].copy(); body = x[n:].copy()
    body[-n:] = body[-n:] * np.linspace(1, 0, n) + head * np.linspace(0, 1, n)
    return body
def write(path, x, p=0.89):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    sf.write(path, norm(np.asarray(x, float), p).astype(np.float32), SR, subtype="PCM_16")

def reverb(x, size=1.6, mix=0.25, seed=0):
    r = np.random.default_rng(seed); n = int(size * SR)
    ir = r.normal(size=n) * np.exp(-np.arange(n) / SR * (6.9 / size)); ir = lp(ir, 6000)
    wet = np.convolve(x, ir)[: len(x)]; wet = norm(wet, np.max(np.abs(x)) + 1e-9)
    return x * (1 - mix) + wet * mix

# ------------------------------------------------------------------ sound effects
def chisel(seed):
    global rng; rng = np.random.default_rng(seed); d = 0.6; n = int(d * SR); t = t_(d)
    click = hp(noise(d), 3000) * env(n, 0.0005, 0.012)
    ring = sum(a * np.sin(2 * math.pi * f * t) for f, a in ((3150 + seed * 40, 1), (4720, .5), (6900, .3))) * env(n, 0.001, 0.09)
    grit = bp(noise(d), 1500, 6000) * env(n, 0.002, 0.04) * 0.6
    return fade(click * 1.2 + ring * 0.35 + grit)

def stone_set(seed, heavy=False):
    global rng; rng = np.random.default_rng(seed); d = 1.2 if heavy else 0.7; n = int(d * SR); t = t_(d)
    f0 = 55 if heavy else 80
    thud = np.sin(2 * math.pi * (f0 + 40 * np.exp(-t * 25)) * t) * env(n, 0.002, 0.25 if heavy else 0.12)
    crunch = lp(noise(d), 2200) * env(n, 0.002, 0.08)
    debris = np.zeros(n)
    for _ in range(40 if heavy else 18):
        i = int(rng.uniform(0.02, 0.5 if heavy else 0.3) * SR); L = int(rng.uniform(0.002, 0.01) * SR)
        debris[i:i + L] += rng.uniform(-1, 1, L) * rng.uniform(0.1, 0.6) * math.exp(-i / SR * 6)
    return fade(thud * 1.4 + crunch * 0.5 + hp(debris, 800) * 0.5)

def wood_knock(seed):
    global rng; rng = np.random.default_rng(seed); d = 0.5; n = int(d * SR); t = t_(d)
    modes = sum(a * np.sin(2 * math.pi * f * t) * np.exp(-t * k) for f, a, k in
                ((210 + seed * 9, 1, 22), (470, .6, 30), (890, .35, 40), (1400, .2, 55)))
    hit = lp(noise(d), 3500) * env(n, 0.0005, 0.01)
    return fade(modes * 0.8 + hit)

def hammer_wood(seed):
    return np.concatenate([wood_knock(seed + k) * (1 - 0.15 * k) for k in range(3) for _ in [0]] )

def pulley_creak():
    d = 2.2; t = t_(d)
    f = 520 + 180 * np.sin(2 * math.pi * 0.7 * t) + 60 * np.sin(2 * math.pi * 3.1 * t)
    ph = 2 * math.pi * np.cumsum(f) / SR
    stick = (np.sin(2 * math.pi * 23 * t) > 0.2).astype(float)          # stick-slip pulses
    x = np.sign(np.sin(ph)) * lp(stick, 200) * (0.6 + 0.4 * np.sin(2 * math.pi * 0.45 * t + 1))
    x = bp(x, 300, 3000) + bp(noise(d), 800, 2500) * 0.05
    return fade(x, 0.1, 0.3)

def whoosh(seed, d=0.9, up=True):
    global rng; rng = np.random.default_rng(seed); n = int(d * SR); x = noise(d)
    out = np.zeros(n); blocks = 64; step = n // blocks
    for b in range(blocks):
        u = b / (blocks - 1); u = u if up else 1 - u
        fc = 300 * (12 ** u); seg = slice(b * step, (b + 1) * step if b < blocks - 1 else n)
        out[seg] = bp(x, fc * 0.7, min(fc * 1.4, 18000))[seg]
    shape = np.sin(np.linspace(0, math.pi, n)) ** 1.5
    return fade(out * shape)

def brush_sweep(seed):
    global rng; rng = np.random.default_rng(seed); d = 1.4; n = int(d * SR); t = t_(d)
    x = bp(noise(d), 1200, 7000) * (0.5 + 0.5 * np.sin(np.linspace(0, math.pi, n)))
    wet = lp(noise(d), 600) * 0.3 * np.sin(np.linspace(0, math.pi, n))
    return fade(x + wet, 0.05, 0.2)

def wind_loop(d=20):
    b = np.cumsum(rng.normal(size=int((d + 0.5) * SR))); b = hp(b, 15, 1); b = lp(b, 900)
    gust = 0.55 + 0.45 * np.sin(2 * math.pi * np.cumsum(0.06 + 0.04 * np.sin(np.arange(len(b)) / SR * 0.3)) / SR)
    whistle = bp(rng.normal(size=len(b)), 600, 900) * 0.15 * gust
    return loopify(norm(b) * gust + whistle)

def birds_loop(d=15):
    n = int((d + 0.5) * SR); x = np.zeros(n)
    for _ in range(int(d * 2.2)):
        s = int(rng.uniform(0, d) * SR); k = int(rng.integers(2, 6)); f = rng.uniform(2600, 4800)
        for j in range(k):
            L = int(rng.uniform(0.04, 0.12) * SR); tt = np.arange(L) / SR
            sweep = f * (1 + rng.uniform(-0.25, 0.35) * tt / tt[-1])
            ch = np.sin(2 * math.pi * np.cumsum(sweep) / SR + 3 * np.sin(2 * math.pi * 40 * tt)) * np.hanning(L)
            st = s + j * int(0.13 * SR)
            if st + L < n: x[st:st + L] += ch * rng.uniform(0.2, 0.8)
    x += lp(rng.normal(size=n), 300) * 0.02
    return loopify(reverb(x, 1.2, 0.3))

def fire_loop(d=10):
    n = int((d + 0.5) * SR); roar = lp(np.cumsum(rng.normal(size=n)), 400); roar = hp(roar, 30) ; roar = norm(roar) * 0.5
    crack = np.zeros(n)
    for _ in range(int(d * 25)):
        i = int(rng.uniform(0, d) * SR); L = int(rng.uniform(0.001, 0.006) * SR)
        if i + L < n: crack[i:i + L] += rng.uniform(-1, 1, L) * rng.uniform(0.2, 1)
    return loopify(roar + hp(crack, 1500) * 0.8)

def fountain_loop(d=12):
    n = int((d + 0.5) * SR); x = bp(rng.normal(size=n), 400, 9000)
    x *= 0.8 + 0.2 * lp(np.abs(rng.normal(size=n)), 8)
    drops = np.zeros(n)
    for _ in range(int(d * 40)):
        i = int(rng.uniform(0, d) * SR); L = int(0.02 * SR); f = rng.uniform(900, 2400)
        if i + L < n: drops[i:i + L] += np.sin(2 * math.pi * f * np.arange(L) / SR * (1 + np.arange(L) / L)) * np.hanning(L) * 0.3
    return loopify(x * 0.6 + drops)

def crowd_loop(d=12):
    n = int((d + 0.5) * SR); x = np.zeros(n)
    for v in range(14):  # 14 "voices": formant-filtered noise with syllable rhythm
        f1 = rng.uniform(350, 800); syl = rng.uniform(3, 5.5)
        am = np.clip(np.sin(2 * math.pi * syl * np.arange(n) / SR + rng.uniform(0, 6)), 0, 1) ** 2
        am *= lp((rng.uniform(size=n) > 0.5).astype(float), 1.5) * 1.5
        x += bp(rng.normal(size=n), f1, f1 * 2.4) * am * rng.uniform(0.3, 1)
    return loopify(reverb(lp(x, 3000), 1.5, 0.35))

def shimmer():
    d = 3.5; t = t_(d); x = np.zeros(len(t))
    notes = [1174.7, 1480.0, 1760.0, 2349.3, 2960.0]  # D6 F#6 A6 D7 F#7
    for i, f in enumerate(notes):
        s = int(i * 0.09 * SR); tt = t[: len(t) - s]
        bell = (np.sin(2 * math.pi * f * tt) + 0.4 * np.sin(2 * math.pi * f * 2.76 * tt)) * np.exp(-tt * 2.2)
        x[s:] += bell * 0.5
    return fade(reverb(x, 2.5, 0.4), 0.001, 0.4)

def boom():
    d = 3.0; t = t_(d); n = len(t)
    sub = np.sin(2 * math.pi * (38 + 60 * np.exp(-t * 18)) * t) * np.exp(-t * 1.4)
    body = lp(noise(d), 300) * np.exp(-t * 4)
    return fade(reverb(sub * 1.2 + body * 0.6, 2.0, 0.25))

SFX = {
    "construction/chisel_tap_01": chisel(1), "construction/chisel_tap_02": chisel(2), "construction/chisel_tap_03": chisel(3),
    "construction/stone_block_set_down_01": stone_set(11), "construction/stone_block_set_down_02": stone_set(12),
    "construction/stone_block_land_heavy": stone_set(13, heavy=True),
    "construction/wood_scaffold_knock_01": wood_knock(21), "construction/wood_scaffold_knock_02": wood_knock(22),
    "construction/rope_pulley_creak": pulley_creak(),
    "motion/whoosh_fly_in_01": whoosh(31, 0.9, True), "motion/whoosh_fly_in_02": whoosh(32, 0.6, True),
    "motion/whoosh_pass_long": whoosh(33, 1.6, False),
    "whitewash/brush_sweep_01": brush_sweep(41), "whitewash/brush_sweep_02": brush_sweep(42),
    "reveal/shimmer_chime": shimmer(), "reveal/impact_boom_low": boom(),
}
for k, v in SFX.items(): write(os.path.join(OUT, "sfx", k + ".wav"), v)
LOOPS = {"wind_ambience_loop_20s": wind_loop(), "birds_morning_loop_15s": birds_loop(), "fire_crackle_loop_10s_1814_option": fire_loop(),
         "fountain_water_loop_12s": fountain_loop(), "distant_crowd_murmur_loop_12s": crowd_loop()}
for k, v in LOOPS.items(): write(os.path.join(OUT, "ambience", k + ".wav"), v, 0.7)

# ------------------------------------------------------------------ music bed (42 s)
BPM = 84; BEAT = 60 / BPM; DUR = 42.0; N = int(DUR * SR); T = np.arange(N) / SR
def hz(m): return 440 * 2 ** ((m - 69) / 12)
# chords (midi roots) per bar of 4 beats: D, Bm, G, A ... then lift to Em, G, A, D for the reveal
prog = [(50, "M"), (47, "m"), (43, "M"), (45, "M")] * 3 + [(40, "m"), (43, "M"), (45, "M"), (50, "M")] * 2
def chord(root, q): return [root, root + (3 if q == "m" else 4), root + 7, root + 12]
bar = 4 * BEAT

def saw_pad(freqs, d, det=0.006):
    t = t_(d); x = np.zeros(len(t))
    for f in freqs:
        for k in (-1, 0, 1):
            ff = f * (1 + k * det); x += 2 * ((t * ff) % 1) - 1
    return x

pads = np.zeros(N); pulse = np.zeros(N); perc = np.zeros(N); bells = np.zeros(N)
def section_gain(tsec):   # how full the arrangement is at each moment, following the 5 beats
    return np.interp(tsec, [0, 5, 18, 24, 32, 38, 42], [0.35, 0.55, 0.8, 0.7, 0.95, 1.0, 0.0])

for i, (root, q) in enumerate(prog):
    s = i * bar
    if s >= DUR: break
    d = min(bar + 0.6, DUR - s); n0 = int(s * SR); seg = saw_pad([hz(m + 12) for m in chord(root, q)], d)
    seg = lp(seg, 900 + 1800 * section_gain(s)) * env(len(seg), 0.6, 3.0) * 0.12
    pads[n0:n0 + len(seg)] += seg[: N - n0]
    bass = np.sin(2 * math.pi * hz(root - 12) * t_(d)) * env(int(d * SR), 0.05, 2.5) * 0.5
    pads[n0:n0 + len(bass)] += bass[: N - n0]
    if s >= 5:   # string ostinato (8th notes) from the build onward
        notes = chord(root, q)
        for k in range(8):
            ts = s + k * BEAT / 2
            if ts >= DUR - 0.3: break
            f = hz(notes[k % 4] + 24); L = int(BEAT / 2 * SR * 0.95); tt = np.arange(L) / SR
            tone = lp(2 * ((tt * f) % 1) - 1, 2500) * np.exp(-tt * 6) * (0.10 if k % 2 else 0.14)
            a = int(ts * SR); pulse[a:a + L] += tone[: N - a]
    if s >= 5:   # low drum on beats 1 and 3, timpani roll into the reveal
        for bt in (0, 2):
            ts = s + bt * BEAT
            if ts >= DUR - 0.5: continue
            L = int(0.6 * SR); tt = np.arange(L) / SR
            hit = np.sin(2 * math.pi * (55 + 50 * np.exp(-tt * 30)) * tt) * np.exp(-tt * 7) + lp(rng.uniform(-1, 1, L), 1200) * np.exp(-tt * 30) * 0.3
            a = int(ts * SR); perc[a:a + L] += hit[: N - a] * 0.5
for k in range(int(1.6 / 0.07)):   # timpani roll 30.4-32 s
    ts = 30.4 + k * 0.07; L = int(0.3 * SR); tt = np.arange(L) / SR
    hit = np.sin(2 * math.pi * 73.4 * tt) * np.exp(-tt * 9) * (0.15 + 0.5 * k / 23)
    a = int(ts * SR); perc[a:a + L] += hit[: N - a]
# whitewash moment (18 s): high bell swell; reveal (32 s): big bell + cymbal-like noise swell
for ts, f in ((18.0, 1174.7), (18.4, 1480.0), (18.8, 1760.0), (32.0, 587.3), (32.0, 880.0), (32.0, 1174.7)):
    L = int(4 * SR); tt = np.arange(L) / SR
    b = (np.sin(2 * math.pi * f * tt) + 0.35 * np.sin(2 * math.pi * f * 2.76 * tt)) * np.exp(-tt * 1.1) * 0.12
    a = int(ts * SR); bells[a:a + L] += b[: N - a]
sw = int(2.0 * SR); swell = hp(rng.uniform(-1, 1, sw), 5000) * np.linspace(0, 1, sw) ** 2 * 0.15
a = int(30.0 * SR); perc[a:a + sw] += swell

g = section_gain(T)
pads *= g; pulse *= g; perc *= np.clip(g * 1.1, 0, 1)
stems = {"music_stem_pads_bass": pads + bells, "music_stem_strings_pulse": pulse, "music_stem_percussion": perc}
mix = reverb(pads + bells + pulse + perc, 2.2, 0.22, seed=5)
mix = fade(mix, 1.5, 3.0)
write(os.path.join(OUT, "music", "white_house_build_music_42s.wav"), mix)
for k, v in stems.items(): write(os.path.join(OUT, "music", "stems", k + ".wav"), fade(reverb(v, 2.2, 0.22, seed=5), 1.5, 3.0), 0.8)
print("audio written to", OUT)
