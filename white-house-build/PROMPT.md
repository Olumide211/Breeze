# White House build: model-test prompt

Run the **main prompt** unchanged on all three models (Claude, GPT 6.3 Astra, Gemini 4 Neon).
For a fair test, start each in a fresh chat or agent, use the same reasoning setting, and give them
nothing else: no reference photos and no asset pack. Note the time each one takes and the cost, so you can put both in your caption.

If you want a second, "assisted" round later, paste the **add-on** at the bottom and attach the
files it lists. Keep that round separate from the pure-code one.

---

## Main prompt (copy everything between the lines)

---

Build a cinematic, photoreal-as-possible 3D animation of **the White House being built, in the order it was really built**, as a single self-contained `index.html` using three.js (load three and its addons from a CDN with an import map). Everything you see and hear must be made by you in code: no external models, textures, images, HDRIs or audio files.

**Length and format**
- Exactly 40 seconds, then hold the last frame for 2 seconds and loop.
- 1920x1080 by default; add a `?vertical=1` URL option that renders 1080x1920 with the camera framed for a phone.
- Add a small hidden-by-default control bar (press H): play/pause, a scrub bar, restart, and a **Record** button that captures the canvas plus the audio with MediaRecorder and downloads a .webm.
- Use a fixed random seed so every run looks the same.

**Accuracy (this matters, people know this building)**
- Main block: 168 ft (51.2 m) long and 85 ft 6 in (26.1 m) deep. 60 ft (18.3 m) from the South Lawn to the top of the parapet; 50 ft 4 in (15.3 m) on the north, where the ground is higher.
- 11 bays across the long facades. Two main storeys above a ground floor that shows on the south side.
- Light-brown Aquia Creek sandstone walls in coursed blocks, later coated in white lime whitewash.
- State-floor windows topped with pediments that alternate triangular and curved (segmental). Cornice, then a balustrade running round the whole roofline, a low roof behind it, chimneys.
- North Portico: four Ionic columns across the front with a triangular pediment, a carriage porch over the drive.
- South Portico: a semicircular bow with a curved two-storey colonnade of Ionic columns.
- Later: the Truman Balcony inside the south colonnade at second-floor level; the low East and West Wings joined by colonnades.
- Washington Monument visible in the distance to the south for the dusk shot.
- Workers in 1790s clothing (breeches, waistcoats, brimmed hats), timber scaffolding lashed with rope, timber cranes, stone blocks, ox carts.

**Timeline, five beats (keep these exact timings)**
1. **0-5 s, the ground (1792):** low camera at eye level on a muddy, foggy field at dawn. Surveyors' stakes and string lines, a few workers. The cornerstone is lowered into place with a small dust puff. Small on-screen year counter, bottom left: "1792".
2. **5-18 s, the walls:** the camera cranes up to drone height and slowly orbits. Sandstone blocks arc in from off screen on long curved paths, each kind of part with its own faint colour trail (stone, timber, window frames, roof), and settle into place with weight: they slow down, land, and bump slightly. Build order: foundations, ground-floor walls, scaffolding goes up, state-floor walls, windows and pediments, second floor, cornice, balustrade, roof. Workers move on the scaffolding. Year counter runs from 1792 to 1797.
3. **18-24 s, the "white" moment (whitewash):** scaffolding comes down. A wave of white lime wash sweeps across the stone, wall by wall, with a slightly uneven brushed edge, until the whole house is white (the walls were first whitewashed in 1797; the counter ends this beat at 1800, when the first residents moved in). This is the signature shot, so give it a clean, readable angle and enough time.
4. **24-32 s, the additions:** the South Portico columns rise and its curved roof closes (counter shows 1824), then the North Portico (1829), then the West and East Wings slide in on their colonnades (1902-1942), then the Truman Balcony (1948). Each addition gets a clear moment.
5. **32-40 s, the reveal:** time of day moves to dusk over Washington. Windows warm up one by one, exterior floodlights come on, the South Lawn fountain starts, the flag rises on the roof. Slow push-in from the south to a final hero frame of the lit house with the monument behind it.

**Look**
- Physically based materials with procedural detail: stone grain and block joints, rough lime wash, weathered timber, grass, mud, gravel.
- A real sky with a sun that moves from dawn to dusk, soft shadows, light fog early, ACES tone mapping, subtle bloom on lights, and a gentle depth of field. Keep any "miniature" look subtle; aim for realism.
- Smooth, eased camera moves only; no cuts. Motion blur or trails on fast-moving pieces.

**Sound (Web Audio, generated in code)**
- Ambience that follows the beats: birds and wind at dawn; chisels, stone thuds, timber knocks, rope creaks during the build (synced to pieces landing); brush strokes during the whitewash; fountain and distant city at dusk.
- An original orchestral-style score that starts sparse and builds, with a lift at 18 s and the main swell at 32 s.

**Deliver** the one `index.html`, then a short note on how you built each beat. Make it run at 60 fps on a normal laptop.

---

## Add-on for the assisted round (optional)

Paste this under the main prompt and attach the files named:

> You may also use the attached files. `reference/photos/` shows the real building (north at night, south by day, aerial, and the burned shell in 1814 before the porticoes existed). `3d/white_house_finished_white.glb` is a to-scale block-out whose part names follow the build order in `3d/parts.json`; `3d/props/` has scaffolding, a crane, a worker, a stone block and more. `textures/` holds tiling colour, normal and roughness maps. `audio/` has sound effects, ambience loops and a 42-second score timed to the beats. Use them where they make the result better, and say which ones you used.
