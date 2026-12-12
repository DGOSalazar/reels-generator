/**
 * The environment every script runs with:
 *  - FFmpeg/FFprobe on the PATH even if the terminal was opened before installing them
 *    (winget puts them in %LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_*\ffmpeg-*\bin).
 *  - HyperFrames telemetry off.
 */
import { execSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export const env = { ...process.env, HYPERFRAMES_NO_TELEMETRY: '1', DO_NOT_TRACK: '1' };

function onPath(bin) {
  try { execSync(process.platform === 'win32' ? `where ${bin}` : `command -v ${bin}`, { stdio: 'ignore', env }); return true; } catch { return false; }
}

if (!onPath('ffmpeg') && process.platform === 'win32' && process.env.LOCALAPPDATA) {
  const base = join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages');
  const pkg = existsSync(base) && readdirSync(base).find((d) => d.startsWith('Gyan.FFmpeg'));
  const inner = pkg && readdirSync(join(base, pkg)).find((d) => d.startsWith('ffmpeg-'));
  const bin = inner && join(base, pkg, inner, 'bin');
  if (bin && existsSync(join(bin, 'ffmpeg.exe'))) {
    env.PATH = bin + delimiter + (env.PATH ?? env.Path ?? '');
    env.Path = env.PATH;
  }
}
