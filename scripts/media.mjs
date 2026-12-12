#!/usr/bin/env node
/**
 * Real, freely licensed photos and videos for the reels.
 *
 *   npm run media -- search "<query in English>" [--type photo|video] [--provider auto|wikimedia|openverse|pexels|pixabay] [--n 8]
 *       → lists the candidates and builds a sheet of numbered thumbnails (.cache/media/<query>.png)
 *   npm run media -- samples "<query>" --pick 2 [--count 12]
 *       → frames from the whole video with their second, to choose "from" (avoid interviews, titles, black)
 *   npm run media -- download <reel> <name> "<query>" --pick 3 [--type video] [--from 2] [--dur 6]
 *       → downloads the chosen candidate to reels/<reel>/assets/media/<name>.jpg|mp4 and records the credit
 *
 * Providers:
 *   wikimedia  Wikimedia Commons, no key. Photos and videos; great for history, science, NASA, places.
 *   openverse  Openverse (Flickr and others under CC), no key. Photos only.
 *   pexels     High-quality stock photos and videos. Needs PEXELS_API_KEY (free, pexels.com/api).
 *   pixabay    Same. Needs PIXABAY_API_KEY (free, pixabay.com/api/docs).
 * Only licenses that allow commercial use and modification (cropping) are accepted: public domain, CC0,
 * CC BY, CC BY-SA, and the Pexels/Pixabay licenses. Nothing NC or ND.
 *
 * As a library: import { search, download, fetchMedia, creditShort } from './media.mjs' (used by list-reel.mjs).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, env } from './env.mjs';

const UA = 'reelsGenerator/1.0 (local tool for making videos)';
const CACHE = join(ROOT, '.cache', 'media');
const PEXELS = process.env.PEXELS_API_KEY;
const PIXABAY = process.env.PIXABAY_API_KEY;

const clean = (html = '') => String(html).replace(/User:/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, ' ').trim();
const licenseOk = (l = '') => !/\b(NC|ND)\b|non-?commercial|no ?deriv/i.test(l) && /(public domain|^pd\b|cc0|cc[ -]by|pexels|pixabay|no restrictions)/i.test(l);
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

async function json(url, headers = {}) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(25000) });
    if (r.ok) return r.json();
    // Wikimedia and Openverse rate-limit bursts: wait as long as they ask and retry.
    if (r.status === 429 && attempt < 4) { await new Promise((ok) => setTimeout(ok, 1000 * Math.max(3, Number(r.headers.get('retry-after')) || 0) * (attempt + 1))); continue; }
    throw new Error(`${r.status} from ${url.split('?')[0]}`);
  }
}

// ---------- Providers ----------
async function wikimedia(q, type, n) {
  const p = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrlimit: String(n * 3),
    gsrsearch: `${q} filetype:${type === 'video' ? 'video' : 'bitmap'}`, prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata', iiurlwidth: '1600', iiextmetadatafilter: 'LicenseShortName|Artist|Credit',
  });
  const d = await json(`https://commons.wikimedia.org/w/api.php?${p}`);
  return Object.values(d.query?.pages ?? {}).sort((a, b) => a.index - b.index).map((pg) => {
    const ii = pg.imageinfo?.[0]; if (!ii) return null;
    const m = ii.extmetadata ?? {};
    const license = clean(m.LicenseShortName?.value);
    let url = type === 'video' ? ii.url : (ii.thumburl ?? ii.url);
    if (type === 'video') {
      // Commons keeps transcoded versions: the 720p one weighs a fraction of the original.
      const u = new URL(ii.url); const name = u.pathname.split('/').pop();
      url = `${u.origin}${u.pathname.replace('/commons/', '/commons/transcoded/')}/${name}.720p.vp9.webm`;
    }
    return {
      source: 'wikimedia', id: String(pg.pageid), title: pg.title.replace(/^File:/, ''), type,
      width: ii.width, height: ii.height, dur: ii.duration ? Math.round(ii.duration) : undefined,
      url, original: ii.url, mime: ii.mime, thumb: ii.thumburl, author: clean(m.Artist?.value) || 'Wikimedia Commons', license, page: ii.descriptionurl,
    };
  }).filter((c) => c && licenseOk(c.license) && (type !== 'video' || /video|ogg/.test(c.mime ?? '')));
}

async function openverse(q, type, n) {
  if (type === 'video') return [];
  const d = await json(`https://api.openverse.org/v1/images/?${new URLSearchParams({ q, license_type: 'commercial,modification', page_size: String(n) })}`);
  return d.results.map((r) => ({
    source: 'openverse', id: r.id, title: r.title, type, width: r.width, height: r.height, url: r.url, thumb: r.thumbnail,
    author: r.creator || r.source, license: `${r.license === 'cc0' || r.license === 'pdm' ? r.license.toUpperCase() : 'CC ' + r.license.toUpperCase()} ${r.license_version ?? ''}`.trim(),
    page: r.foreign_landing_url,
  })).filter((c) => licenseOk(c.license));
}

async function pexels(q, type, n) {
  if (!PEXELS) return [];
  const h = { Authorization: PEXELS };
  if (type === 'video') {
    const d = await json(`https://api.pexels.com/videos/search?${new URLSearchParams({ query: q, per_page: String(n), size: 'medium' })}`, h);
    return d.videos.map((v) => {
      const f = v.video_files.filter((x) => x.file_type === 'video/mp4' && x.width).sort((a, b) => Math.abs(a.width - 1280) - Math.abs(b.width - 1280))[0];
      return { source: 'pexels', id: String(v.id), title: v.url.split('/').filter(Boolean).pop(), type, width: v.width, height: v.height, dur: v.duration,
        url: f?.link, thumb: v.image, author: v.user?.name ?? 'Pexels', license: 'Pexels License', page: v.url };
    }).filter((c) => c.url);
  }
  const d = await json(`https://api.pexels.com/v1/search?${new URLSearchParams({ query: q, per_page: String(n) })}`, h);
  return d.photos.map((p) => ({ source: 'pexels', id: String(p.id), title: p.alt || 'photo', type, width: p.width, height: p.height,
    url: p.src.large2x, thumb: p.src.medium, author: p.photographer, license: 'Pexels License', page: p.url }));
}

async function pixabay(q, type, n) {
  if (!PIXABAY) return [];
  const base = type === 'video' ? 'https://pixabay.com/api/videos/' : 'https://pixabay.com/api/';
  const d = await json(`${base}?${new URLSearchParams({ key: PIXABAY, q, per_page: String(Math.max(3, n)), safesearch: 'true' })}`);
  return d.hits.map((h) => type === 'video'
    ? { source: 'pixabay', id: String(h.id), title: h.tags, type, width: h.videos.medium.width, height: h.videos.medium.height, dur: h.duration,
        url: h.videos.medium.url, thumb: h.videos.medium.thumbnail, author: h.user, license: 'Pixabay License', page: h.pageURL }
    : { source: 'pixabay', id: String(h.id), title: h.tags, type, width: h.imageWidth, height: h.imageHeight,
        url: h.largeImageURL, thumb: h.webformatURL, author: h.user, license: 'Pixabay License', page: h.pageURL });
}

const PROVIDERS = { wikimedia, openverse, pexels, pixabay };

/** Candidates for a query. The result is cached: the same query always gives the same list. */
export async function search(q, { type = 'photo', provider = 'auto', n = 8 } = {}) {
  mkdirSync(CACHE, { recursive: true });
  const file = join(CACHE, `${provider}-${type}-${slug(q)}-${createHash('md5').update(q).digest('hex').slice(0, 6)}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const order = provider !== 'auto' ? [provider]
    : type === 'video' ? ['pexels', 'pixabay', 'wikimedia'] : ['pexels', 'pixabay', 'wikimedia', 'openverse'];
  let all = [], failed = false;
  for (const p of order) {
    try { all.push(...(await PROVIDERS[p](q, type, n)).slice(0, n)); } catch (e) { failed = true; console.warn(`  (${p}: ${e.message})`); }
  }
  all = all.slice(0, n * 2);
  // Saved if it brought anything (even if one provider failed): the number picked on the sheet must keep pointing to the same thing.
  if (all.length || !failed) writeFileSync(file, JSON.stringify(all, null, 2));
  return all;
}

/**
 * The full video in the local cache (downloaded once, with retries). Commons cuts off (429) when
 * ffmpeg requests ranges over the network; downloading the whole file with waits gets through.
 * The transcoded versions (720p, 480p) are tried first and the original last.
 */
async function localVideo(c) {
  mkdirSync(CACHE, { recursive: true });
  const local = join(CACHE, `video-${c.source}-${slug(c.id)}-hd.${c.source === 'wikimedia' ? 'webm' : 'mp4'}`);
  if (existsSync(local)) return local;
  const urls = c.source === 'wikimedia' ? [c.url, c.url.replace('.720p.vp9.webm', '.480p.vp9.webm'), c.original] : [c.url];
  for (const u of urls) {
    try { await fetchFile(u, local); return local; } catch (e) { if (!/^404/.test(e.message)) throw e; }
  }
  throw new Error(`Could not download the video "${c.title}".`);
}

/** Frames from a whole candidate video, each with its second, to choose "from". */
export async function samples(q, c, count = 12) {
  // The small version is downloaded ONCE (Commons cuts off if asked for many ranges in a row) and sampled locally.
  const src = join(CACHE, `video-${c.source}-${slug(c.id)}.${c.source === 'wikimedia' ? 'webm' : 'mp4'}`);
  if (!existsSync(src)) {
    const small = c.source === 'wikimedia' ? [c.url.replace('.720p.vp9.webm', '.360p.vp9.webm'), c.url.replace('.720p.vp9.webm', '.360p.webm'), c.url] : [c.url];
    let ok = false;
    for (const u of small) { try { await fetchFile(u, src); ok = true; break; } catch (e) { if (!/^404/.test(e.message)) throw e; } }
    if (!ok) throw new Error('Could not download the video to sample it.');
  }
  const dur = c.dur ?? 60;
  const tmp = join(CACHE, `samples-${process.pid}`); mkdirSync(tmp, { recursive: true });
  for (let i = 0; i < count; i++) {
    const t = Math.floor(((i + 0.5) * dur) / count);
    ff(['-ss', String(t), '-i', src, '-frames:v', '1',
      '-vf', `scale=360:202:force_original_aspect_ratio=increase,crop=360:202,drawtext=${drawFont}text='${t}s':x=8:y=8:fontsize=24:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=6`,
      join(tmp, `m${String(i + 1).padStart(2, '0')}.png`)]);
  }
  const out = join(CACHE, `${slug(q)}-${slug(c.id)}-samples.png`);
  ff(['-framerate', '1', '-i', join(tmp, 'm%02d.png'), '-vf', 'tile=4x3:padding=6:color=white', '-frames:v', '1', out]);
  rmSync(tmp, { recursive: true, force: true });
  return out;
}

async function fetchFile(url, dest) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(120000) });
    if (r.ok) { writeFileSync(dest, Buffer.from(await r.arrayBuffer())); return; }
    if (r.status === 429 && attempt < 4) { await new Promise((ok) => setTimeout(ok, 1000 * Math.max(5, Number(r.headers.get('retry-after')) || 0) * (attempt + 1))); continue; }
    throw new Error(`${r.status} downloading ${url}`);
  }
}

const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { env });
const drawFont = process.platform === 'win32' ? "fontfile='C\\:/Windows/Fonts/arialbd.ttf':" : '';

/** Sheet of numbered thumbnails, to pick by eye. */
export async function sheet(q, candidates) {
  const dir = join(CACHE, 'thumbs'); mkdirSync(dir, { recursive: true });
  const tmp = join(CACHE, `sheet-${process.pid}`); mkdirSync(tmp, { recursive: true });
  let k = 0, i = 0;
  for (const c of candidates) {
    i++;
    const thumb = join(dir, `${c.source}-${slug(c.id)}.jpg`);
    try { if (!existsSync(thumb)) await fetchFile(c.thumb, thumb); } catch { continue; } // a thumbnail that fails doesn't stop the sheet
    k++;
    const label = `${i}${c.type === 'video' ? ` VIDEO ${c.dur ?? '?'}s` : ''} ${c.source}`.replace(/:/g, '');
    ff(['-i', thumb, '-vf', `scale=360:270:force_original_aspect_ratio=increase,crop=360:270,drawtext=${drawFont}text='${label}':x=8:y=8:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=6`,
      '-frames:v', '1', join(tmp, `t${String(k).padStart(2, '0')}.png`)]);
  }
  const out = join(CACHE, `${slug(q)}.png`);
  const cols = Math.min(4, k);
  ff(['-framerate', '1', '-i', join(tmp, 't%02d.png'), '-vf', `tile=${cols}x${Math.ceil(k / cols)}:padding=6:color=white`, '-frames:v', '1', out]);
  rmSync(tmp, { recursive: true, force: true });
  return out;
}

/** Writes assets/media/CREDITS.md from the credits ledger. */
export function writeCredits(dir, ledger) {
  writeFileSync(join(dir, 'CREDITS.md'), `# Photo and video credits\n\nPaste into the post description when the license requires attribution (CC BY, CC BY-SA).\n\n` +
    Object.entries(ledger).map(([k, v]) => `- **${k}** (${v.type}): "${v.title}", ${v.author} · ${v.license} · ${v.page}`).join('\n') + '\n');
}

/**
 * Downloads a candidate into the reel: <name>.jpg (photo) or <name>.mp4 + <name>.jpg (video; the .jpg is its first frame).
 * Videos: trimmed to [from, from+dur], no audio, 1280 px wide, H.264, 30 fps.
 * Records the credit in assets/media/credits.json and CREDITS.md. Doesn't download again if nothing changed.
 */
export async function download(reelDir, name, c, { from = 0, dur = 6, signature: givenSignature } = {}) {
  const dir = join(reelDir, 'assets', 'media'); mkdirSync(dir, { recursive: true });
  const ledgerPath = join(dir, 'credits.json');
  const ledger = existsSync(ledgerPath) ? JSON.parse(readFileSync(ledgerPath, 'utf8')) : {};
  const signature = givenSignature ?? `${c.url}|${from}|${dur}`;
  const file = c.type === 'video' ? `${name}.mp4` : `${name}.jpg`;
  if (ledger[name]?.signature === signature && existsSync(join(dir, file))) return { ...ledger[name], file: `assets/media/${file}` };

  if (c.type === 'video') {
    const src = await localVideo(c);
    // Black bars (4:3 videos inside 16:9, old files) are detected in the clip and cropped.
    // The clip is re-encoded on the fly: copying without re-encoding cuts at the keyframe and the clip comes out shorter.
    const raw = join(dir, `${name}.raw.mkv`);
    ff(['-ss', String(from), '-t', String(dur), '-i', src, '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '14', raw]);
    const det = spawnSync('ffmpeg', ['-i', raw, '-t', '4', '-vf', 'cropdetect=24:2:0', '-f', 'null', '-'], { env, encoding: 'utf8' }).stderr;
    const crop = (det.match(/crop=\d+:\d+:\d+:\d+/g) ?? []).pop();
    ff(['-i', raw, '-vf', `${crop ? crop + ',' : ''}scale=1280:-2,fps=30`, '-c:v', 'libx264', '-crf', '22', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(dir, file)]);
    rmSync(raw);
    ff(['-i', join(dir, file), '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '3', join(dir, `${name}.jpg`)]);
  } else {
    const tmp = join(dir, `${name}.download`);
    await fetchFile(c.url, tmp);
    ff(['-i', tmp, '-vf', "scale='min(1600,iw)':-2", '-q:v', '3', '-frames:v', '1', join(dir, file)]);
    rmSync(tmp);
  }
  ledger[name] = { signature, type: c.type, author: c.author, license: c.license, source: c.source, page: c.page, title: c.title };
  writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2) + '\n');
  writeCredits(dir, ledger);
  return { ...ledger[name], file: `assets/media/${file}` };
}

/**
 * What list-reel uses: resolves a "media" entry from list.json into assets/media/<name>.
 *   { "search": "<query>", "pick": 3, "type": "photo|video", "provider": "auto", "from": 0 }
 *   { "url": "https://…", "type": "photo", "author": "…", "license": "…", "page": "…" }   (your own file or one already chosen)
 * If the file is there and the request didn't change, nothing is searched or downloaded: the reel can be
 * rebuilt identically even if search results change over time (media files are versioned).
 */
export async function fetchMedia(reelDir, name, m, dur) {
  const type = m.type ?? 'photo';
  const signature = JSON.stringify([m.search ?? m.url, m.pick ?? 1, type, m.provider ?? 'auto', m.from ?? 0, type === 'video' ? dur : 0]);
  const ledgerPath = join(reelDir, 'assets', 'media', 'credits.json');
  const ledger = existsSync(ledgerPath) ? JSON.parse(readFileSync(ledgerPath, 'utf8')) : {};
  const file = `${name}.${type === 'video' ? 'mp4' : 'jpg'}`;
  if (ledger[name]?.signature === signature && existsSync(join(reelDir, 'assets', 'media', file))) return { ...ledger[name], file: `assets/media/${file}` };
  let c;
  if (m.url) c = { type, url: m.url, author: m.author ?? 'own', license: m.license ?? 'own', source: 'own', page: m.page ?? m.url, title: m.title ?? name };
  else {
    const cs = await search(m.search, { type, provider: m.provider ?? 'auto', n: m.n ?? 8 });
    c = cs[(m.pick ?? 1) - 1];
    if (!c) throw new Error(`"${m.search}" has no candidate ${m.pick ?? 1} (${cs.length} results). Check the sheet with: npm run media -- search "${m.search}"${type === 'video' ? ' --type video' : ''}`);
  }
  return download(reelDir, name, c, { from: m.from ?? 0, dur, signature });
}

/** Short text for the on-screen credit. */
export const creditShort = (m, unknownAuthor = 'unknown author') => {
  // Commons sometimes returns "Unknown authorUnknown author".
  const base = /^(\s*unknown author\s*)+$/i.test(m.author) || !m.author.trim() ? unknownAuthor : m.author;
  const author = base.length > 34 ? base.slice(0, 32).trim() + '…' : base;
  return /pexels|pixabay/i.test(m.license) ? `${author} · ${m.source === 'pexels' ? 'Pexels' : 'Pixabay'}` : `${author} · ${m.license}`;
};

// ---------- CLI ----------
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, ...rest] = process.argv.slice(2);
  const opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : d; };
  const free = rest.filter((x, i) => !x.startsWith('--') && !(i > 0 && rest[i - 1].startsWith('--')));
  const type = opt('type', 'photo'), provider = opt('provider', 'auto'), n = Number(opt('n', 8));
  if (cmd === 'search') {
    const q = free.join(' ');
    const cs = await search(q, { type, provider, n });
    if (!cs.length) { console.log('No freely licensed results. Try another query (English usually finds more) or another --provider.'); process.exitCode = 1; }
    else cs.forEach((c, i) => console.log(`[${i + 1}] ${c.source} · ${c.width}×${c.height}${c.dur ? ` · ${c.dur}s` : ''} · ${c.license} · ${c.author.slice(0, 40)} · ${c.title.slice(0, 60)}`));
    if (cs.length) console.log(`Sheet: ${await sheet(q, cs)}`);
    if (!PEXELS && !PIXABAY) console.log('(No PEXELS_API_KEY or PIXABAY_API_KEY: Wikimedia and Openverse only.)');
  } else if (cmd === 'samples') {
    const q = free.join(' ');
    const c = (await search(q, { type: 'video', provider, n }))[Number(opt('pick', 1)) - 1];
    if (!c) { console.error('That candidate does not exist.'); process.exitCode = 1; }
    else console.log(`Frames of "${c.title}" (${c.dur}s): ${await samples(q, c, Number(opt('count', 12)))}`);
  } else if (cmd === 'download') {
    const [reel, name, ...q] = free;
    const cs = await search(q.join(' '), { type, provider, n });
    const c = cs[Number(opt('pick', 1)) - 1];
    if (!c) { console.error('That candidate does not exist.'); process.exit(1); }
    const m = await download(join(ROOT, 'reels', reel), name, c, { from: Number(opt('from', 0)), dur: Number(opt('dur', 6)) });
    console.log(`✅ ${m.file} · ${creditShort(m)}`);
  } else {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]);
  }
}
