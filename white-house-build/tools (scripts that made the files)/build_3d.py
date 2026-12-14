"""
Builds a to-scale block-out of the White House Executive Residence and the construction props,
as glTF binary files (open in Blender, three.js, Spline, etc). Everything is made in code here,
so the files are original work with no outside assets.

  python3 build_3d.py OUT_DIR

Units are metres. +X runs east, +Y is up, +Z points south (the South Lawn side).
Sizes come from the White House Historical Association: main block 168 ft (51.2 m) long,
85 ft 6 in (26.1 m) deep, 60 ft (18.3 m) lawn-to-parapet on the south, 50 ft 4 in (15.3 m) on the north.
Facade has 11 bays. Everything else (window sizes, column sizes, portico depth) is an
estimate from photos: check against the reference photos before you rely on it.
"""
import sys, os, json, math
import numpy as np
import trimesh
from trimesh.creation import box, cylinder

OUT = sys.argv[1] if len(sys.argv) > 1 else "."
os.makedirs(OUT, exist_ok=True)

L, D = 51.2, 26.1          # length (x), depth (z)
H_SOUTH = 18.3             # south lawn to top of parapet
NORTH_GRADE = 3.0          # north ground sits ~3 m higher than the south lawn
BAYS = 11
BAY = L / BAYS

COL = {  # base colours (sRGB 0-255) so the block-out reads right before textures go on
    "sandstone": (196, 170, 128), "limewash": (242, 240, 232), "trim": (250, 249, 245),
    "roof": (120, 124, 128), "glass": (40, 52, 66), "glass_lit": (255, 206, 130),
    "wood": (139, 99, 62), "wood_dark": (94, 66, 40), "iron": (40, 40, 42),
    "earth": (110, 86, 60), "grass": (92, 128, 64), "rope": (190, 170, 120),
    "cloth": (120, 100, 80), "skin": (180, 130, 100), "hat": (60, 50, 40),
}

def mat(name):
    r, g, b = COL[name]
    return trimesh.visual.material.PBRMaterial(
        name=name, baseColorFactor=[r / 255, g / 255, b / 255, 1.0],
        metallicFactor=0.0 if name not in ("iron",) else 0.6,
        roughnessFactor=0.9 if name not in ("glass", "glass_lit") else 0.1,
        emissiveFactor=[1.0, 0.7, 0.35] if name == "glass_lit" else None)

def paint(m, name):
    m.visual = trimesh.visual.TextureVisuals(material=mat(name))
    return m

def at(m, x, y, z):
    m.apply_translation([x, y, z]); return m

def bx(sx, sy, sz, x, y, z, c):   # box by size, positioned by its bottom-centre
    return paint(at(box([sx, sy, sz]), x, y + sy / 2, z), c)

def cyl(r, h, x, y, z, c, sections=24):
    m = cylinder(radius=r, height=h, sections=sections)
    m.apply_transform(trimesh.transformations.rotation_matrix(-math.pi / 2, [1, 0, 0]))
    return paint(at(m, x, y + h / 2, z), c)

def prism(w, h, depth, x, y, z, c, axis="x"):  # triangular pediment, base width w, height h
    v = np.array([[-w/2, 0, -depth/2], [w/2, 0, -depth/2], [0, h, -depth/2],
                  [-w/2, 0, depth/2], [w/2, 0, depth/2], [0, h, depth/2]])
    f = np.array([[0, 2, 1], [3, 4, 5], [0, 1, 4], [0, 4, 3], [1, 2, 5], [1, 5, 4], [2, 0, 3], [2, 3, 5]])
    m = trimesh.Trimesh(v, f, process=True)
    if axis == "z":
        m.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2, [0, 1, 0]))
    return paint(at(m, x, y, z), c)

def seg_arch(w, h, depth, x, y, z, c, axis="x"):  # segmental (curved) pediment
    n = 16; pts = []
    for i in range(n + 1):
        u = -1 + 2 * i / n; pts.append((u * w / 2, h * (1 - u * u) ** 0.5 * 0.9 + 0.08))
    prof = [(-w/2, 0)] + pts + [(w/2, 0)]
    v = []; f = []
    for zz in (-depth/2, depth/2):
        for (px, py) in prof: v.append((px, py, zz))
    k = len(prof)
    for i in range(1, k - 1):
        f.append((0, i + 1, i)); f.append((k, k + i, k + i + 1))
    for i in range(k):
        j = (i + 1) % k; f.append((i, j, k + j)); f.append((i, k + j, k + i))
    m = trimesh.Trimesh(np.array(v), np.array(f), process=True)
    m.fix_normals()
    if axis == "z":
        m.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2, [0, 1, 0]))
    return paint(at(m, x, y, z), c)

KEEP_LIST = False
def merge(parts):
    parts = [p for p in parts if p is not None]
    if KEEP_LIST: return parts
    return trimesh.util.concatenate(parts)

def fn_parts(fn):
    global KEEP_LIST
    KEEP_LIST = True
    try:
        r = fn()
    finally:
        KEEP_LIST = False
    out = []
    def walk(x):
        if isinstance(x, list):
            for y in x: walk(y)
        else: out.append(x)
    walk(r); return out

# ------------------------------------------------------------------ the house, part by part
parts = {}   # name -> list of meshes; order = suggested build order

def add(name, *ms): parts.setdefault(name, []).extend(ms)

# 01 ground & foundations
add("01_site_south_lawn", bx(140, 0.1, 80, 0, -0.1, 40, "grass"))
add("01_site_north_terrace", bx(140, NORTH_GRADE, 60, 0, -0.1, -D / 2 - 30 + 0.01, "grass"))
add("02_foundation", bx(L + 0.6, 1.2, D + 0.6, 0, 0, 0, "sandstone"))

# 03 walls: ground floor (rusticated, exposed on the south), state floor, second floor
FLOORS = [("03_walls_ground_floor", 1.2, 4.0), ("04_walls_state_floor", 5.2, 6.2), ("05_walls_second_floor", 11.4, 5.4)]
for name, y0, h in FLOORS:
    add(name,
        bx(L, h, 0.9, 0, y0, -D / 2 + 0.45, "sandstone"),
        bx(L, h, 0.9, 0, y0, D / 2 - 0.45, "sandstone"),
        bx(0.9, h, D - 1.8, -L / 2 + 0.45, y0, 0, "sandstone"),
        bx(0.9, h, D - 1.8, L / 2 - 0.45, y0, 0, "sandstone"))
    add(name.replace("walls", "floor_slab"), bx(L - 1.8, 0.35, D - 1.8, 0, y0, 0, "wood"))

# 06 windows (glass + frames). State-floor windows get alternating triangular / segmental pediments.
win = {"03": (1.2, 2.0, 1.9), "04": (1.45, 3.0, 6.2), "05": (1.35, 2.3, 12.4)}  # w, h, sill y
for side, zf in (("north", -D / 2 - 0.02), ("south", D / 2 + 0.02)):
    for i in range(BAYS):
        x = -L / 2 + BAY * (i + 0.5)
        for key, (w, h, sy) in win.items():
            if side == "north" and key == "03":
                continue  # north ground floor sits below the raised north grade
            add(f"06_windows_{side}", bx(w, h, 0.12, x, sy, zf, "glass"),
                bx(w + 0.3, 0.18, 0.35, x, sy - 0.18, zf, "trim"))
            if key == "04":
                ped = prism if i % 2 == 0 else seg_arch
                add(f"07_pediments_{side}", ped(w + 0.7, 0.55, 0.4, x, sy + h + 0.15, zf, "trim"))
for side, xf in (("west", -L / 2 - 0.02), ("east", L / 2 + 0.02)):
    for j in range(5):
        z = -D / 2 + D / 5 * (j + 0.5)
        for key, (w, h, sy) in win.items():
            add(f"06_windows_{side}", bx(0.12, h, w, xf, sy, z, "glass"))

# 08 string course, cornice, parapet balustrade
add("08_cornice", bx(L + 1.0, 0.6, D + 1.0, 0, 16.8, 0, "trim"), bx(L + 0.4, 0.3, D + 0.4, 0, 5.0, 0, "trim"))
bal = []
for side in (-1, 1):
    zz = side * (D / 2 + 0.2)
    bal.append(bx(L + 0.6, 0.25, 0.5, 0, 17.4, zz, "trim"))
    bal.append(bx(L + 0.6, 0.2, 0.55, 0, 18.25, zz, "trim"))
    for k in range(int(L / 0.45)):
        bal.append(cyl(0.11, 0.6, -L / 2 + 0.25 + k * 0.45, 17.65, zz, "trim", 8))
for side in (-1, 1):
    xx = side * (L / 2 + 0.2)
    bal.append(bx(0.5, 0.25, D, xx, 17.4, 0, "trim")); bal.append(bx(0.55, 0.2, D, xx, 18.25, 0, "trim"))
add("09_balustrade", *bal)

# 10 roof (low hip hidden behind the parapet) + third floor set back + chimneys
add("10_roof", bx(L - 2, 0.5, D - 2, 0, 17.0, 0, "roof"),
    bx(L - 8, 3.2, D - 8, 0, 17.5, 0, "limewash"), bx(L - 7.5, 0.4, D - 7.5, 0, 20.7, 0, "roof"))
for x in (-20, -12, 12, 20):
    for z in (-6, 6):
        add("11_chimneys", bx(1.4, 2.6, 0.9, x, 18.5, z, "limewash"))

# 12 north portico: 4 Ionic columns across the front plus returns, triangular pediment (added 1829-30)
PZ = -D / 2 - 8.5
cols = []
for x in (-6.6, -2.2, 2.2, 6.6):
    cols.append(cyl(0.55, 12.6, x, NORTH_GRADE, PZ, "limewash"))
    cols.append(bx(1.3, 0.5, 1.3, x, NORTH_GRADE + 12.6, PZ, "trim"))      # capital block
for x in (-6.6, 6.6):
    for z in (PZ + 4.2,):
        cols.append(cyl(0.55, 12.6, x, NORTH_GRADE, z, "limewash"))
add("12_north_portico_columns", *cols)
add("13_north_portico_roof",
    bx(15.0, 1.2, 9.4, 0, NORTH_GRADE + 13.1, -D / 2 - 4.3, "trim"),
    prism(15.6, 3.2, 9.6, 0, NORTH_GRADE + 14.3, -D / 2 - 4.3, "limewash"))
add("13_north_steps", bx(13, 0.5, 3, 0, NORTH_GRADE - 0.5, PZ - 1.2, "sandstone"))

# 14 south portico: semicircular colonnade of 6 columns, two storeys high (added 1824)
R = 7.4; cz = D / 2
scol = []
for k in range(6):
    a = math.pi * (k + 0.5) / 6
    x, z = -R * math.cos(a), cz + R * math.sin(a)
    scol.append(cyl(0.6, 15.6, x, 1.2, z, "limewash"))
    scol.append(bx(1.4, 0.5, 1.4, x, 16.8, z, "trim"))
add("14_south_portico_columns", *scol)
bow = trimesh.creation.cylinder(radius=R - 2.2, height=15.6, sections=48)
bow.apply_transform(trimesh.transformations.rotation_matrix(-math.pi / 2, [1, 0, 0]))
bow = paint(at(bow, 0, 1.2 + 7.8, cz), "sandstone")
add("14_south_bow_wall", bow)
ent = trimesh.creation.cylinder(radius=R + 0.9, height=1.0, sections=48)
ent.apply_transform(trimesh.transformations.rotation_matrix(-math.pi / 2, [1, 0, 0]))
add("15_south_portico_roof", paint(at(ent, 0, 17.3, cz), "trim"))
# 16 Truman Balcony (1948), inside the colonnade at second-floor level
tb = trimesh.creation.annulus(r_min=R - 2.2, r_max=R - 0.2, height=0.35, sections=48)
tb.apply_transform(trimesh.transformations.rotation_matrix(-math.pi / 2, [1, 0, 0]))
add("16_truman_balcony", paint(at(tb, 0, 11.3, cz), "trim"))

# 17 west and east colonnades + wings (simplified; real wings are more complex)
add("17_west_colonnade", bx(22, 4.5, 6, -L / 2 - 11, 0, 4, "limewash"))
add("17_east_colonnade", bx(22, 4.5, 6, L / 2 + 11, 0, 4, "limewash"))
add("18_west_wing", bx(30, 9, 28, -L / 2 - 37, 0, 2, "limewash"))
add("18_east_wing", bx(26, 8, 22, L / 2 + 35, 0, 2, "limewash"))

# 19 night glow: lit copies of the window glass for the reveal (swap in at night)
lit = []
for side, zf in (("north", -D / 2 - 0.08), ("south", D / 2 + 0.08)):
    for i in range(BAYS):
        x = -L / 2 + BAY * (i + 0.5)
        for key, (w, h, sy) in win.items():
            if side == "north" and key == "03": continue
            lit.append(bx(w * 0.92, h * 0.92, 0.05, x, sy + 0.05, zf, "glass_lit"))
add("19_windows_lit_night", *lit)

def by_material(ms):
    groups = {}
    for m in ms:
        groups.setdefault(m.visual.material.name, []).append(m)
    return {k: merge(v) for k, v in groups.items()}

scene = trimesh.Scene()
order = []
for name, ms in parts.items():
    for mname, g in by_material(ms).items():
        g.visual = trimesh.visual.TextureVisuals(material=mat(mname))
        scene.add_geometry(g, node_name=f"{name}__{mname}", geom_name=f"{name}__{mname}")
    order.append(name)
scene.export(os.path.join(OUT, "white_house_stone_stage.glb"))   # bare Aquia sandstone, before the whitewash

finished = trimesh.Scene()
for name, ms in parts.items():
    for mname, g in by_material(ms).items():
        m2 = "limewash" if mname == "sandstone" else mname
        g = g.copy(); g.visual = trimesh.visual.TextureVisuals(material=mat(m2))
        finished.add_geometry(g, node_name=f"{name}__{m2}", geom_name=f"{name}__{m2}")
finished.export(os.path.join(OUT, "white_house_finished_white.glb"))

# ------------------------------------------------------------------ construction props
def worker():  # low-poly labourer, about 1.75 m, 1790s-style hat
    return merge([cyl(0.14, 0.8, -0.1, 0, 0, "cloth", 8), cyl(0.14, 0.8, 0.1, 0, 0, "cloth", 8),
                  bx(0.5, 0.65, 0.3, 0, 0.8, 0, "cloth"), cyl(0.12, 0.22, 0, 1.45, 0, "skin", 10),
                  cyl(0.24, 0.04, 0, 1.66, 0, "hat", 12), cyl(0.13, 0.12, 0, 1.68, 0, "hat", 12),
                  bx(0.12, 0.6, 0.12, -0.33, 0.85, 0, "cloth"), bx(0.12, 0.6, 0.12, 0.33, 0.85, 0, "cloth")])

def scaffold_bay(w=3.0, h=2.2, d=1.4, levels=4):
    ms = []
    for lv in range(levels):
        y = lv * h
        for x in (-w / 2, w / 2):
            for z in (0, d):
                ms.append(cyl(0.06, h, x, y, z, "wood", 6))
        ms.append(bx(w, 0.06, d + 0.2, 0, y + h, d / 2, "wood_dark"))           # plank deck
        ms.append(bx(w, 0.08, 0.08, 0, y + h * 0.5, 0, "wood"))                  # ledger
        diag = cylinder(radius=0.04, height=math.hypot(w, h), sections=6)
        diag.apply_transform(trimesh.transformations.rotation_matrix(math.atan2(w, h), [0, 0, 1]))
        ms.append(paint(at(diag, 0, y + h / 2, d), "wood"))
    return merge(ms)

def gin_pole_crane():  # simple 18th-century timber crane: mast, boom, rope, stone hook
    m = [cyl(0.18, 12, 0, 0, 0, "wood_dark", 10)]
    boom = cylinder(radius=0.12, height=9, sections=8)
    boom.apply_transform(trimesh.transformations.rotation_matrix(math.radians(70), [0, 0, 1]))
    m.append(paint(at(boom, 4.0, 10.5, 0), "wood"))
    m.append(cyl(0.02, 6, 8.1, 6, 0, "rope", 6))
    m.append(bx(1.0, 0.5, 0.6, 8.1, 5.5, 0, "sandstone"))
    m.append(cyl(1.6, 0.5, 0, 0, 0, "wood", 16))                                  # base / treadwheel stand-in
    return merge(m)

def stone_block(): return bx(1.2, 0.55, 0.7, 0, 0, 0, "sandstone")
def column_drum(): return cyl(0.6, 1.2, 0, 0, 0, "limewash", 24)
def ox_cart():
    return merge([bx(2.4, 0.15, 1.3, 0, 0.7, 0, "wood"), bx(2.4, 0.4, 0.06, 0, 0.85, -0.62, "wood"),
                  bx(2.4, 0.4, 0.06, 0, 0.85, 0.62, "wood"),
                  paint(at(trimesh.creation.cylinder(radius=0.55, height=0.1, sections=16).apply_transform(
                      trimesh.transformations.rotation_matrix(math.pi / 2, [1, 0, 0])), 0, 0.55, -0.75), "wood_dark"),
                  paint(at(trimesh.creation.cylinder(radius=0.55, height=0.1, sections=16).apply_transform(
                      trimesh.transformations.rotation_matrix(math.pi / 2, [1, 0, 0])), 0, 0.55, 0.75), "wood_dark")])
def wheelbarrow():
    return merge([bx(0.6, 0.3, 0.9, 0, 0.35, 0, "wood"), cyl(0.04, 1.3, -0.25, 0.4, 0.2, "wood", 6),
                  cyl(0.04, 1.3, 0.25, 0.4, 0.2, "wood", 6)])
def lime_bucket(): return merge([cyl(0.22, 0.4, 0, 0, 0, "wood", 14), cyl(0.2, 0.02, 0, 0.38, 0, "limewash", 14)])
def flagpole(): return merge([cyl(0.08, 12, 0, 0, 0, "trim", 10), bx(2.4, 1.3, 0.02, 1.25, 10.4, 0, "cloth")])

props = trimesh.Scene()
for i, (n, fn) in enumerate([("worker", worker), ("scaffold_bay_4_levels", scaffold_bay), ("timber_crane", gin_pole_crane),
                             ("stone_block_aquia", stone_block), ("column_drum", column_drum), ("ox_cart", ox_cart),
                             ("wheelbarrow", wheelbarrow), ("lime_bucket", lime_bucket), ("flagpole", flagpole)]):
    single = trimesh.Scene()
    for mname, g in by_material(fn_parts(fn)).items():
        g.visual = trimesh.visual.TextureVisuals(material=mat(mname))
        single.add_geometry(g.copy(), node_name=f"{n}__{mname}", geom_name=f"{n}__{mname}")
        g2 = g.copy(); g2.apply_translation([i * 6.0, 0, 0]); g2.visual = trimesh.visual.TextureVisuals(material=mat(mname))
        props.add_geometry(g2, node_name=f"{n}__{mname}", geom_name=f"{n}__{mname}")
    os.makedirs(os.path.join(OUT, "props"), exist_ok=True)
    single.export(os.path.join(OUT, "props", f"{n}.glb"))
props.export(os.path.join(OUT, "construction_props_all.glb"))

json.dump({"units": "metres", "axes": "+X east, +Y up, +Z south",
           "build_order": order,
           "note": "Part names start with a number in the order they were built. 12-13 (north portico, 1829-30), 14-15 (south portico, 1824), 16 (Truman Balcony, 1948) and 17-18 (wings, 1902 onward) did not exist at first."},
          open(os.path.join(OUT, "parts.json"), "w"), indent=2)
print("parts:", len(order)); print("\n".join(order))
