#!/usr/bin/env bash
# §11 final checks on render/glacier-heart.mp4: stream facts, audio QC images, silence after the cut, loudness,
# final stills from the rendered frames. Output: audio/final_checks.txt (+ PNGs).
set -euo pipefail
cd "$(dirname "$0")"
MP4=render/glacier-heart.mp4
OUT=audio/final_checks.txt
{
  echo "== ffprobe streams"
  ffprobe -v error -show_entries stream=index,codec_type,codec_name,profile,width,height,pix_fmt,r_frame_rate,nb_frames,duration,sample_rate,channels,channel_layout,bit_rate -of default=nw=1 "$MP4"
  echo "== format"
  ffprobe -v error -show_entries format=duration,size,bit_rate -of default=nw=1 "$MP4"
  echo "== counted video frames"
  ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames -of csv=p=0 "$MP4"
  echo "== audio streams"
  ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$MP4" | wc -l
  echo "== volumedetect 57.0-57.5 s"
  ffmpeg -nostats -ss 57.0 -t 0.5 -i "$MP4" -af volumedetect -vn -f null - 2>&1 | grep -E "mean_volume|max_volume"
  echo "== volumedetect 57.0-60.0 s (title chime at 57.6 included)"
  ffmpeg -nostats -ss 57.0 -t 3.0 -i "$MP4" -af volumedetect -vn -f null - 2>&1 | grep -E "mean_volume|max_volume"
  echo "== ebur128"
  ffmpeg -nostats -i "$MP4" -af ebur128=peak=true -vn -f null - 2>&1 | sed -n '/Summary:/,$p'
} > "$OUT" 2>&1
ffmpeg -v error -y -i "$MP4" -lavfi showspectrumpic=s=1920x512:legend=1 audio/mix_spectrogram.png
ffmpeg -v error -y -i "$MP4" -lavfi showwavespic=s=1920x320:split_channels=1:colors=0x8fd6ff audio/mix_waveform.png
for T in 3 9 14 22 28 36 40 44.8 50 55.5 58.8; do
  n=$(node -e "console.log(Math.round($T * 30))")
  cp "frames/$(printf %05d "$n").png" "stills/final_${T}.png"
done
cat "$OUT"
