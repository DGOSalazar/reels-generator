#!/usr/bin/env node
/**
 * Creates a new reel by copying a template.
 *   npm run new -- <name> [--template phone-reel]
 * Leaves reels/<name>/ ready to edit: index.html, compositions/, assets/ (brand fonts + example
 * screenshots), hyperframes.json and a package.json with the commands.
 * (List reels don't need this: write reels/<name>/list.json and run npm run list -- <name>.)
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, env } from './env.mjs';

const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith('--'));
const t = args.indexOf('--template');
const template = t !== -1 ? args[t + 1] : 'phone-reel';

if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(name)) {
  console.error('Usage: npm run new -- <lowercase-name-with-dashes> [--template <template>]');
  console.error('Templates:', readdirSync(join(ROOT, 'templates')).join(', '));
  process.exit(1);
}
const src = join(ROOT, 'templates', template);
const dest = join(ROOT, 'reels', name);
if (!existsSync(src)) { console.error(`Template ${template} does not exist`); process.exit(1); }
if (existsSync(dest)) { console.error(`reels/${name} already exists`); process.exit(1); }

cpSync(src, dest, { recursive: true });
if (existsSync(join(ROOT, 'brand', 'fonts'))) cpSync(join(ROOT, 'brand', 'fonts'), join(dest, 'assets', 'fonts'), { recursive: true });
writeFileSync(join(dest, 'package.json'), JSON.stringify({
  name,
  private: true,
  type: 'module',
  scripts: {
    preview: 'node ../../scripts/hf.mjs preview --background',
    check: 'node ../../scripts/hf.mjs check',
    snapshot: 'node ../../scripts/hf.mjs snapshot --review',
    render: `node ../../scripts/hf.mjs render -q delivery -o renders/${name}.mp4`,
    sheet: `node ../../scripts/sheet.mjs renders/${name}.mp4`,
  },
}, null, 2) + '\n');

// Original music for the template's 16 s (beat drops after the hook, closing hit at 12 s).
let music = false;
try {
  const wav = join(tmpdir(), `reel-${name}-music.wav`);
  const run = (script, a) => execFileSync(process.execPath, [join(ROOT, 'scripts', script), ...a], { env, stdio: 'ignore' });
  run('py.mjs', [join(ROOT, 'scripts/compose.py'), wav, '--dur', '16', '--drop', '3.5', '--final', '12']);
  run('music.mjs', [wav, name, '--from', '0', '--dur', '16']);
  rmSync(wav, { force: true });
  music = true;
} catch { /* no .venv or no ffmpeg: the reel works without music once the <audio> tag is removed */ }

console.log(`✅ reels/${name} created from ${template}.
   1. Texts and price: variables in index.html (and texts in compositions/*.html).
   2. Real screenshots: npm run capture -- captures/<config>.json --dest reels/${name}/assets/screenshots
   3. Music: ${music ? 'original track generated in assets/music.mp3 (swap it with npm run music)' : 'could not generate it: add assets/music.mp3 or delete the <audio> tag in index.html'}.
   4. cd reels/${name} && npm run check && npm run render && npm run sheet`);
