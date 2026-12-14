#!/usr/bin/env python3
"""Mix the soundtrack with ffmpeg from the page's own event list (render/audio_events.json,
written by dump_audio_events.cjs from WH.audioEvents()). Mirrors the Web Audio graph in index.html:
  one-shots  -> gain -> equal-power StereoPanner (centre = 0.707 per side) -> master
  music      -> gain 0.85 -> panner at 0 -> master
  loops      -> looped, gain envelope * 0.707, mono up-mixed to both sides -> master
  master 0.9, then a brick-wall limiter. Output: 42.000 s, 48 kHz stereo WAV.
usage: python3 render/mix_audio.py [out.wav]"""
import json, math, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ev = json.load(open(os.path.join(HERE, 'audio_events.json')))
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'mix.wav')
DUR = float(ev['duration'])
files = ev['files']

def pan_gains(p):
    x = (p + 1) / 2
    return math.cos(x * math.pi / 2), math.sin(x * math.pi / 2)

inputs, graph, mixes = [], [], []
inputs_idx = []

# one input per distinct one-shot file, split as many times as it is used
uses = {}
for e in ev['one']:
    uses.setdefault(e['name'], []).append(e)
src = {}
for name in sorted(uses):
    inputs_idx.append(name); inputs.extend(['-i', os.path.join(ROOT, files[name])]); src[name] = len(inputs_idx) - 1
for name, lst in uses.items():
    i = src[name]
    labels = [f'{name}_{k}' for k in range(len(lst))]
    graph.append(f'[{i}:a]aformat=sample_rates=48000:channel_layouts=mono,asplit={len(lst)}' + ''.join(f'[{l}]' for l in labels) if len(lst) > 1
                 else f'[{i}:a]aformat=sample_rates=48000:channel_layouts=mono[{labels[0]}]')
    for l, e in zip(labels, lst):
        gl, gr = pan_gains(e['pan'])
        ms = int(round(e['t'] * 1000))
        graph.append(f'[{l}]pan=stereo|c0={e["gain"]*gl:.5f}*c0|c1={e["gain"]*gr:.5f}*c0,adelay={ms}|{ms}[o_{l}]')
        mixes.append(f'[o_{l}]')

# music
inputs_idx.append('music'); inputs.extend(['-i', os.path.join(ROOT, files['music'])]); mi = len(inputs_idx) - 1
gm = ev['music']['gain'] * math.sqrt(0.5)
graph.append(f'[{mi}:a]aformat=sample_rates=48000:channel_layouts=mono,pan=stereo|c0={gm:.5f}*c0|c1={gm:.5f}*c0[mus]')
mixes.append('[mus]')

# loops with piecewise-linear gain envelopes
def env_expr(env):
    # value at t: linear between points, held before the first / after the last
    e = f'{env[-1][1]}'
    for (t0, v0), (t1, v1) in reversed(list(zip(env[:-1], env[1:]))):
        seg = f'({v0}+({v1}-({v0}))*(t-{t0})/{max(t1 - t0, 1e-6)})'
        e = f'if(lt(t,{t1}),{seg},{e})'
    return f'if(lt(t,{env[0][0]}),{env[0][1]},{e})'
for L in ev['loops']:
    inputs_idx.append(L['name']); inputs.extend(['-stream_loop', '-1', '-i', os.path.join(ROOT, files[L['name']])]); li = len(inputs_idx) - 1
    k = math.sqrt(0.5)
    graph.append(f"[{li}:a]aformat=sample_rates=48000:channel_layouts=mono,atrim=0:{DUR},asetpts=N/SR/TB,"
                 f"volume='{env_expr(L['env'])}':eval=frame,pan=stereo|c0={k:.5f}*c0|c1={k:.5f}*c0[lp_{L['name']}]")
    mixes.append(f'[lp_{L["name"]}]')

graph.append(''.join(mixes) + f'amix=inputs={len(mixes)}:normalize=0:dropout_transition=0,'
             f'volume={ev["master"]},alimiter=limit=0.97:attack=3:release=60:level=0,'
             f'apad=whole_dur={DUR},atrim=0:{DUR}[out]')

script = os.path.join(HERE, 'mix_graph.txt')
open(script, 'w').write(';\n'.join(graph))
cmd = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error'] + inputs + ['-filter_complex_script', script, '-map', '[out]',
       '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', out]
subprocess.run(cmd, check=True)
print('wrote', out, len(ev['one']), 'one-shots', len(ev['loops']), 'loops')
