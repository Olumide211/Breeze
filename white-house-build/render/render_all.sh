#!/bin/bash
# Renders every frame of both formats with 4 headless Chromium workers each (frames are independent).
# Needs the page served: python3 -m http.server 8765   (from this folder)
cd "$(dirname "$0")/.."
for fmt in 16x9 9x16; do
  V=0; [ $fmt = 9x16 ] && V=1
  for k in 0 1 2 3; do node render/render_frames.cjs render/frames_$fmt $V $k 2519 4 > render/worker_${fmt}_$k.log 2>&1 & done
  wait
  echo "$fmt done: $(ls render/frames_$fmt | grep -c '^f.*png$') frames"
done
