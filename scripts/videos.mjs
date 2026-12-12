#!/usr/bin/env node
/**
 * Gathers the finished videos in videos/ (project root): one MP4 per reel, named after the reel.
 *   npm run videos
 * Also runs on its own after every successful `npm run render` (see hf.mjs). Not versioned.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './env.mjs';

export function collectVideos({ quiet = false } = {}) {
  const dest = join(ROOT, 'videos');
  mkdirSync(dest, { recursive: true });
  let n = 0;
  if (!existsSync(join(ROOT, 'reels'))) return;
  for (const reel of readdirSync(join(ROOT, 'reels'))) {
    const mp4 = join(ROOT, 'reels', reel, 'renders', `${reel}.mp4`);
    if (!existsSync(mp4)) continue;
    const copy = join(dest, `${reel}.mp4`);
    if (existsSync(copy) && statSync(copy).mtimeMs >= statSync(mp4).mtimeMs) continue;
    copyFileSync(mp4, copy);
    n++;
    if (!quiet) console.log(`   videos/${reel}.mp4`);
  }
  if (!quiet || n) console.log(`videos/: ${n} video(s) updated`);
}

if (process.argv[1] && process.argv[1].endsWith('videos.mjs')) collectVideos();
