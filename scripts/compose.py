"""
Original background music, composed by code (no third-party rights).
  python scripts/compose.py <output.wav> --dur 22 --drop 3.5 --final 18 [--bpm 110] [--key 0]
  (or npm run compose -- <output.wav> …, which uses the .venv Python on any OS)
  --key transposes the progression (each reel gets its own track without rewriting anything).

Structure: intro with a riser (0 → drop), full body (drop → final), final hit and a chord that
fades out (final → dur). Progression in A minor: Am – F – C – G.
Everything is deterministic (fixed seed): the same command always gives the same file.
Then: npm run music -- <output.wav> <reel> --from 0 --dur 22  (normalizes to −14 LUFS).
"""
import argparse
import wave

import numpy as np

SR = 44100
ap = argparse.ArgumentParser()
ap.add_argument('output')
ap.add_argument('--dur', type=float, default=22)
ap.add_argument('--drop', type=float, default=3.5)
ap.add_argument('--final', type=float, default=18)
ap.add_argument('--bpm', type=float, default=110)
ap.add_argument('--key', type=int, default=0, help='semitones to transpose (e.g. -2, 3)')
ap.add_argument('--seed', type=int, default=11)
a = ap.parse_args()

rng = np.random.default_rng(a.seed)
N = int(a.dur * SR)
t = np.arange(N) / SR
beat = 60 / a.bpm
mix = np.zeros((N, 2))

def note(midi):
    return 440 * 2 ** ((midi + a.key - 69) / 12)

def place(sound, start, gain=1.0, pan=0.0):
    i = int(start * SR)
    if i >= N:
        return
    s = sound[: N - i] * gain
    mix[i : i + len(s), 0] += s * (1 - max(pan, 0))
    mix[i : i + len(s), 1] += s * (1 + min(pan, 0))

def env(n, attack=0.005, decay=0.2):
    x = np.arange(n) / SR
    return np.minimum(1, x / attack) * np.exp(-x / decay)

def saw(f, n, harmonics=14, detune=0.0):
    x = np.arange(n) / SR
    s = np.zeros(n)
    for k in range(1, harmonics + 1):
        s += np.sin(2 * np.pi * f * (1 + detune) * k * x) / k
    return s * 0.6

def filtered_noise(n, lo, hi):
    r = rng.standard_normal(n)
    F = np.fft.rfft(r)
    fr = np.fft.rfftfreq(n, 1 / SR)
    F[(fr < lo) | (fr > hi)] = 0
    return np.fft.irfft(F, n)

# --- instruments ---
def kick():
    n = int(0.45 * SR); x = np.arange(n) / SR
    f = 45 + 110 * np.exp(-x / 0.035)
    phase = 2 * np.pi * np.cumsum(f) / SR
    return np.tanh(1.6 * np.sin(phase) * np.exp(-x / 0.16))

def clap():
    n = int(0.25 * SR)
    r = filtered_noise(n, 900, 5000)
    e = np.zeros(n)
    for d in (0, 0.011, 0.022):
        i = int(d * SR); e[i:] += env(n - i, 0.001, 0.06 if d == 0.022 else 0.008)
    return r / np.abs(r).max() * e * 0.8

def hat(open_=False):
    n = int((0.18 if open_ else 0.05) * SR)
    r = filtered_noise(n, 7000, 16000)
    return r / np.abs(r).max() * env(n, 0.001, 0.06 if open_ else 0.015)

def bass(midi, dur):
    n = int(dur * SR); x = np.arange(n) / SR; f = note(midi)
    s = np.sin(2 * np.pi * f * x) + 0.35 * np.sin(4 * np.pi * f * x)
    return np.tanh(1.4 * s) * env(n, 0.004, dur * 0.9)

def pad(midis, dur):
    n = int(dur * SR)
    s = sum(saw(note(m), n, 10, d) for m in midis for d in (-0.004, 0.004))
    x = np.arange(n) / SR
    return s / (2 * len(midis)) * np.minimum(1, x / 0.25) * np.minimum(1, (dur - x) / 0.15)

def pluck(midi):
    n = int(0.3 * SR); x = np.arange(n) / SR; f = note(midi)
    tri = 2 * np.abs(2 * ((f * x) % 1) - 1) - 1
    return (tri + 0.3 * np.sin(2 * np.pi * 2 * f * x)) * env(n, 0.002, 0.09)

def bell(midi, dur=2.5):
    n = int(dur * SR); x = np.arange(n) / SR; f = note(midi)
    return (np.sin(2 * np.pi * f * x) + 0.4 * np.sin(2 * np.pi * 2.76 * f * x) * np.exp(-x / 0.3)) * env(n, 0.002, 0.9)

# Am – F – C – G (root, chord, arpeggio)
prog = [
    (45, [57, 60, 64], [69, 72, 76, 72]),
    (41, [53, 57, 60], [65, 69, 72, 69]),
    (48, [55, 60, 64], [67, 72, 76, 72]),
    (43, [55, 59, 62], [67, 71, 74, 71]),
]
bar = 4 * beat
full = lambda s: a.drop <= s < a.final

# Pad and bass per bar (the pad also plays in the intro, quieter).
c = 0
while c * bar < a.final:
    s = c * bar
    root, chord, arp = prog[c % 4]
    place(pad(chord, bar), s, 0.30 if s >= a.drop else 0.18, 0)
    if s >= a.drop - 1e-6 or s + bar > a.drop:
        for k in range(8):
            ts = s + k * beat / 2
            if full(ts):
                place(bass(root if k % 4 != 3 else root + 12, beat / 2 * 0.95), ts, 0.38)
    # Sixteenth-note arpeggio from the drop on.
    for k in range(16):
        ts = s + k * beat / 4
        if full(ts) and ts >= a.drop + bar:
            place(pluck(arp[k % 4] + (12 if k % 8 == 6 else 0)), ts, 0.13, 0.35 if k % 2 else -0.35)
    c += 1

# Drums.
k = 0
while k * beat < a.final:
    ts = k * beat
    if full(ts):
        place(kick(), ts, 0.9)
        if k % 2 == 1:
            place(clap(), ts, 0.45, 0.1)
    elif ts < a.drop and ts >= a.drop - 2 * beat * 2:   # two bars before: soft quarter-note kick
        place(kick(), ts, 0.45)
    k += 1
k = 0
while k * beat / 2 < a.final:
    ts = k * beat / 2
    if k % 2 == 1 and ts < a.final:
        place(hat(open_=full(ts) and k % 8 == 7), ts, 0.16 if full(ts) else 0.09, 0.25)
    k += 1

# Noise riser into the drop and an entry hit.
n = int(min(a.drop, 2.2) * SR)
riser = filtered_noise(n, 2000, 12000)
riser = riser / np.abs(riser).max() * np.linspace(0, 1, n) ** 2
place(riser, a.drop - n / SR, 0.16)
place(kick(), a.drop, 0.6)
place(clap(), a.drop, 0.3)

# Ending: hit + Am chord with a bell that fades out until the end.
tail = a.dur - a.final
place(kick(), a.final, 0.9)
place(pad([57, 60, 64, 69], tail), a.final, 0.35)
place(bass(33, min(tail, 2.0)), a.final, 0.5)
for i, m in enumerate([69, 72, 76, 81]):
    place(bell(m, tail), a.final + i * beat / 2, 0.12, -0.3 + i * 0.2)

# "Sidechain": the pad and everything else breathe with the kick during the body.
duck = np.ones(N)
k = 0
while k * beat < a.final:
    ts = k * beat
    if full(ts):
        i = int(ts * SR); m = int(beat * SR)
        x = np.arange(min(m, N - i)) / SR
        duck[i : i + len(x)] = 1 - 0.35 * np.exp(-x / 0.12)
    k += 1
mix *= duck[:, None]

# Soft tail at the end and a limiter.
fade = int(0.8 * SR)
mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
mix = np.tanh(mix * 1.1)
mix /= np.abs(mix).max() / 0.89

with wave.open(a.output, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix * 32767).astype('<i2').tobytes())
print('Done:', a.output, f'{a.dur:.1f} s, {a.bpm:.0f} BPM, drop {a.drop}s, final {a.final}s')
