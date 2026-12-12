#!/usr/bin/env node
/**
 * Runs the HyperFrames CLI pinned in this project (node_modules), with FFmpeg on the PATH
 * and telemetry off (see env.mjs).
 *
 * From a reel folder:  node ../../scripts/hf.mjs render -o renders/final.mp4
 * From the root:       npm run hf -- check --cwd reels/<name>
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, env } from './env.mjs';

const args = process.argv.slice(2);
let cwd = process.cwd();
const i = args.indexOf('--cwd');
if (i !== -1) { cwd = join(ROOT, args[i + 1]); args.splice(i, 2); }

const cli = join(ROOT, 'node_modules', 'hyperframes', 'bin', 'hyperframes.mjs');
if (!existsSync(cli)) { console.error('Not installed yet: run npm install (in the project root)'); process.exit(1); }
const r = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit', env, cwd });
// A finished render is also copied to videos/<reel>.mp4 (see videos.mjs).
if (r.status === 0 && args[0] === 'render') (await import('./videos.mjs')).collectVideos({ quiet: true });
process.exit(r.status ?? 1);
