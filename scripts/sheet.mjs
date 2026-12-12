#!/usr/bin/env node
/**
 * Contact sheet of a video, to review it at a glance (and so Claude can "see" it).
 *   node scripts/sheet.mjs <video.mp4> [--every 2] [--cols 6]
 * Writes <video>.sheet.png: one frame every N seconds in a grid, with the second stamped on it.
 * Also prints duration, resolution, fps and whether it has audio.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { env } from './env.mjs';

const args = process.argv.slice(2);
const video = args.find((a) => !a.startsWith('--'));
const opt = (k, d) => { const i = args.indexOf(k); return i === -1 ? d : Number(args[i + 1]); };
if (!video || !existsSync(video)) { console.error('Usage: node scripts/sheet.mjs <video.mp4> [--every 2] [--cols 6]'); process.exit(1); }

const every = opt('--every', 2);
const cols = opt('--cols', 6);
const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', video], { env }).toString());
const dur = Number(probe.format.duration);
const v = probe.streams.find((s) => s.codec_type === 'video');
const a = probe.streams.find((s) => s.codec_type === 'audio');
const n = Math.ceil(dur / every);
const out = video.replace(/\.[^.]+$/, '') + '.sheet.png';

// drawtext needs an explicit font on Windows (no fontconfig).
const font = process.platform === 'win32' ? ":fontfile='C\\:/Windows/Fonts/arialbd.ttf'" : '';
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-vf',
  `fps=1/${every},scale=270:-1,drawtext=text='%{eif\\:n*${every}\\:d}s'${font}:x=8:y=8:fontsize=26:fontcolor=white:box=1:boxcolor=black@0.6,tile=${cols}x${Math.ceil(n / cols)}`,
  '-frames:v', '1', out], { env });

console.log(`${video}: ${dur.toFixed(2)} s · ${v.width}×${v.height} · ${v.r_frame_rate} fps · ${a ? 'with audio' : 'NO audio'}`);
console.log(`Sheet: ${out} (${n} frames, one every ${every} s)`);
