#!/usr/bin/env node
/**
 * Prepares a reel's music: trims the section, normalizes loudness (-14 LUFS, what Instagram and
 * TikTok use) and saves it to reels/<reel>/assets/music.mp3.
 *   npm run music -- <song.mp3> <reel> --from 28 [--dur 16]
 * Then, in index.html: data-media-start="0" and data-duration equal to the reel.
 * (Fade in/out is done by HyperFrames with data-fade-in / data-fade-out.)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ROOT, env } from './env.mjs';

const args = process.argv.slice(2);
const [src, reel] = args.filter((a) => !a.startsWith('--'));
const opt = (k, d) => { const i = args.indexOf(k); return i === -1 ? d : Number(args[i + 1]); };
if (!src || !reel || !existsSync(src)) { console.error('Usage: npm run music -- <song.mp3> <reel> --from 28 [--dur 16]'); process.exit(1); }

const dest = join(ROOT, 'reels', reel, 'assets');
mkdirSync(dest, { recursive: true });
const out = join(dest, 'music.mp3');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(opt('--from', 0)), '-t', String(opt('--dur', 16) + 1),
  '-i', resolve(src), '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', '44100', '-b:a', '192k', out], { env });
console.log('🎵', out);
