#!/bin/bash
# Encode both formats from the PNG frames + the ffmpeg mix, then check length, sync, black and frozen frames.
set -e
cd "$(dirname "$0")/.."
[ -f render/mix.wav ] || python3 render/mix_audio.py render/mix.wav
for fmt in 16x9 9x16; do
  n=$(ls render/frames_$fmt | grep -c '^f[0-9]*\.png$'); [ "$n" = 2520 ] || { echo "frames_$fmt has $n/2520 frames"; exit 1; }
  ffmpeg -y -hide_banner -loglevel error -framerate 60 -i render/frames_$fmt/f%05d.png -i render/mix.wav \
    -map 0:v -map 1:a -c:v libx264 -preset slow -crf 16 -profile:v high -pix_fmt yuv420p -r 60 \
    -x264-params keyint=120:min-keyint=60 -c:a aac -b:a 192k -ar 48000 -t 42 -movflags +faststart white-house-build_$fmt.mp4
  echo "== white-house-build_$fmt.mp4"
  ffprobe -v error -show_entries stream=codec_name,width,height,pix_fmt,r_frame_rate,nb_frames,duration,start_time -of compact=p=0 white-house-build_$fmt.mp4
  ffprobe -v error -show_entries format=duration,size -of compact=p=0 white-house-build_$fmt.mp4
  echo "-- black frames (expect none):"
  ffmpeg -hide_banner -i white-house-build_$fmt.mp4 -vf blackdetect=d=0.05:pix_th=0.06 -an -f null - 2>&1 | grep blackdetect || echo "none"
  echo "-- frozen stretches >0.25 s (expect only the 40-42 s end hold):"
  ffmpeg -hide_banner -i white-house-build_$fmt.mp4 -vf freezedetect=n=0.0005:d=0.25 -an -f null - 2>&1 | grep -E "freeze_(start|end)" || echo "none"
done
