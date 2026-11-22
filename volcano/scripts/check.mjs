// Verifies out/volcano.mp4: 1080x1920, 30 fps, 90 frames, 3.0 s, H.264 yuv420p, no audio.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../out/volcano.mp4');
const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', file]).toString());
const v = probe.streams.filter((s) => s.codec_type === 'video');
const a = probe.streams.filter((s) => s.codec_type === 'audio');
const s = v[0];
const [n, d] = s.r_frame_rate.split('/').map(Number);
const checks = {
  'one video stream': v.length === 1,
  'no audio stream': a.length === 0,
  'codec h264': s.codec_name === 'h264',
  'pix_fmt yuv420p': s.pix_fmt === 'yuv420p',
  'width 1080': s.width === 1080,
  'height 1920': s.height === 1920,
  'fps 30': n / d === 30,
  'frames 90': Number(s.nb_read_frames) === 90,
  'duration 3.0 s': Math.abs(Number(probe.format.duration) - 3.0) < 0.02,
};
console.log(`${s.width}x${s.height} ${s.codec_name} ${s.pix_fmt} ${s.r_frame_rate} fps, ${s.nb_read_frames} frames, ${Number(probe.format.duration).toFixed(3)} s, audio streams: ${a.length}`);
let ok = true;
for (const [k, pass] of Object.entries(checks)) { console.log(`${pass ? 'PASS' : 'FAIL'}  ${k}`); ok &&= pass; }
process.exit(ok ? 0 : 1);
