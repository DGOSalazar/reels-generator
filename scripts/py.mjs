#!/usr/bin/env node
// Runs a script with the .venv Python on any OS: node scripts/py.mjs scripts/compose.py …
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, env } from './env.mjs';

const py = join(ROOT, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
if (!existsSync(py)) { console.error('Missing .venv: python -m venv .venv, then install edge-tts numpy (see README).'); process.exit(1); }
process.exit(spawnSync(py, process.argv.slice(2), { stdio: 'inherit', env }).status ?? 1);
