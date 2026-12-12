#!/usr/bin/env node
/**
 * List reel (news, facts, tips, simulations…) built from a JSON file, with the brand from brand/<name>/.
 *   npm run list -- <reel>          (reads reels/<reel>/list.json)
 *
 * Does the whole build: voiceover (npm run voice), the timing of every scene from how long the voice lasts,
 * original music (compose.py) with the riser in the hook and the hit in the closing, sound effects,
 * index.html and compositions/. Then: cd reels/<reel> && npm run check && npm run render && npm run sheet.
 *
 * list.json:
 * {
 *   "brand": "example",  "lang": "en",  "voice": "en-US-GuyNeural",  "speed": "+10%",  "provider": "edge",
 *   "theme": "light|alert|cosmos|amber|neon",   "music": { "bpm": 104, "key": -2 },
 *   "hook": { "icon": "newspaper", "kicker": "Software news", "title": "3 news items <shine>your business</shine> should know", "voiceover": "…" },
 *   "items": [ { "number": "01", "icon": "auto_awesome", "tint": "teal|blue|orange|green|purple|red|amber|pink",
 *                "kicker": "OpenAI · Dec 2", "title": "…", "detail": "…", "source": "openai.com", "voiceover": "…" } ],
 *   "closing": { "title": "AI already works on its own. <shine>Does your business?</shine>", "button": "See plans", "voiceover": "…" }
 * }
 * Optional:
 *   "theme": light (bright) · alert (dark, red) · cosmos (dark, violet/cyan) · amber (dark, amber) · neon (dark, pink/turquoise)
 *   "lang": on-screen labels ("Source:", "Photo:", "of") in en or es (default en)
 *   "media" on an item: { search, pick, type, from, focus } or a LIST of up to 4 that alternate in the panel
 *   "media" on the hook: full-screen photo or video behind the headline
 *   (see scripts/media.mjs and the real-media skill)
 *   "counter" on an item (simulations): a big amount that changes step by step, "label · N of total" and a bar
 *     that drains in proportion. { "from": 1000, "total": 100, "label": "Card payments",
 *     "steps": [ { "n": 10, "value": 652.74 }, … ], "times": [4.6, 7.5, …] }  ("times" = seconds from the start of
 *     the scene for each step, synced to the voice; without it the steps are spread along the voice).
 * Icons are Material Symbols Rounded names present in the brand's icon subset (brand/<name>/brand.css).
 * brand/<name>/brand.json: { "name", "url", "logo", "button", "font": { "family", "file" }, "icons" }.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { ROOT, env } from './env.mjs';
import { creditShort as credit, fetchMedia, writeCredits } from './media.mjs';

const reel = process.argv[2];
if (!reel) { console.error('Usage: npm run list -- <reel>'); process.exit(1); }
const dir = join(ROOT, 'reels', reel);
const L = JSON.parse(readFileSync(join(dir, 'list.json'), 'utf8'));
const N = L.items.length;

const LABELS = {
  en: { source: 'Source', photo: 'Photo', video: 'Video', of: 'of', unknown: 'unknown author', step: 'Step' },
  es: { source: 'Fuente', photo: 'Foto', video: 'Video', of: 'de', unknown: 'autor desconocido', step: 'Pago' },
};
const LANG = L.lang ?? 'en';
const T_ = LABELS[LANG] ?? LABELS.en;
const creditShort = (m) => credit(m, T_.unknown);

// ---------- 1. Brand and reel folder ----------
const brandName = L.brand ?? 'example';
const brandDir = join(ROOT, 'brand', brandName);
if (!existsSync(join(brandDir, 'brand.json'))) { console.error(`Missing brand/${brandName}/brand.json (set "brand" in list.json).`); process.exit(1); }
const B = JSON.parse(readFileSync(join(brandDir, 'brand.json'), 'utf8'));
const FONT = B.font?.family ?? 'sans-serif';
const fontFile = B.font?.file ? basename(B.font.file) : null;
const iconFile = B.icons ? basename(B.icons) : null;
const logoFile = B.logo ? basename(B.logo) : null;

mkdirSync(join(dir, 'assets', 'fonts'), { recursive: true });
mkdirSync(join(dir, 'assets', 'sfx'), { recursive: true });
mkdirSync(join(dir, 'compositions'), { recursive: true });
if (B.font?.file) copyFileSync(join(brandDir, B.font.file), join(dir, 'assets/fonts', fontFile));
if (B.icons) copyFileSync(join(brandDir, B.icons), join(dir, 'assets/fonts', iconFile));
if (B.logo) copyFileSync(join(brandDir, B.logo), join(dir, 'assets', logoFile));
const SFX = join(ROOT, '.claude/skills/media-use/audio/assets/sfx');
for (const f of ['whoosh-short.mp3', 'pop.mp3', 'sparkle.mp3', 'impact-bass-1.mp3', 'notification.mp3', 'CREDITS.md']) copyFileSync(join(SFX, f), join(dir, 'assets/sfx', f));
copyFileSync(join(ROOT, 'templates/phone-reel/hyperframes.json'), join(dir, 'hyperframes.json'));
for (const f of readdirSync(join(dir, 'compositions'))) rmSync(join(dir, 'compositions', f));
writeFileSync(join(dir, 'package.json'), JSON.stringify({
  name: reel, private: true, type: 'module',
  scripts: {
    build: `node ../../scripts/list-reel.mjs ${reel}`,
    preview: 'node ../../scripts/hf.mjs preview --background',
    check: 'node ../../scripts/hf.mjs check',
    render: `node ../../scripts/hf.mjs render -q delivery -w 2 -o renders/${reel}.mp4`,
    sheet: `node ../../scripts/sheet.mjs renders/${reel}.mp4 --every 1 --cols 8`,
  },
}, null, 2) + '\n');

// ---------- 2. Voice ----------
const scenes = [{ id: 'hook', ...L.hook }, ...L.items.map((it, k) => ({ id: `item${k + 1}`, ...it })), { id: 'closing', ...L.closing }];
const voiceover = (starts) => ({
  provider: L.provider ?? 'edge', voice: L.voice ?? 'en-US-GuyNeural', speed: L.speed ?? '+10%',
  lines: scenes.map((e, i) => ({ id: e.id, start: starts[i], text: e.voiceover })),
});
writeFileSync(join(dir, 'voiceover.json'), JSON.stringify(voiceover(scenes.map((_, i) => i * 10)), null, 2) + '\n');
const v = spawnSync(process.execPath, [join(ROOT, 'scripts/voice.mjs'), reel], { encoding: 'utf8', env });
if (v.status !== 0 && v.status !== 2) { console.error(v.stdout, v.stderr); process.exit(1); }
const dur = Object.fromEntries(JSON.parse(readFileSync(join(dir, 'assets/voice/tracks.json'), 'utf8')).tracks.map((p) => [p.id, p.duration]));

// ---------- 3. Timing (the voice leads) ----------
const r2 = (x) => Math.round(x * 100) / 100;
const T = [];
let t = 0;
scenes.forEach((e, i) => {
  const d = dur[e.id];
  let enter, len;
  if (i === 0) { enter = 0.25; len = Math.max(3.2, enter + d + 0.5); }
  else if (e.id === 'closing') { enter = 0.6; len = Math.max(4.2, enter + d + 1.6); }
  else { enter = 0.55; len = Math.max(4.2, enter + d + 1.0); }
  T.push({ ...e, start: r2(t), len: r2(len), voiceAt: r2(t + enter), voiceDur: d });
  t += len;
});
const TOTAL = r2(t);
writeFileSync(join(dir, 'voiceover.json'), JSON.stringify(voiceover(T.map((x) => x.voiceAt)), null, 2) + '\n');

// ---------- 4. Music ----------
const wav = join(tmpdir(), `reel-${reel}-bgm.wav`);
const py = join(ROOT, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
execFileSync(py, [join(ROOT, 'scripts/compose.py'), wav, '--dur', String(TOTAL), '--drop', String(T[0].len),
  '--final', String(T.at(-1).start), '--bpm', String(L.music?.bpm ?? 108), '--key', String(L.music?.key ?? 0)], { env, stdio: 'ignore' });
execFileSync(process.execPath, [join(ROOT, 'scripts/music.mjs'), wav, reel, '--from', '0', '--dur', String(TOTAL)], { env, stdio: 'ignore' });
rmSync(wav);

// ---------- 5. Real photos and videos (see scripts/media.mjs and the real-media skill) ----------
// "media" on an item: one object, or a list of up to 4 that alternate in the panel.
// "media" on the hook: full-screen background behind the headline.
const asList = (m) => (m ? (Array.isArray(m) ? m : [m]) : []);
const LETTERS = ['', 'b', 'c', 'd'];
const media = {};
for (const [k, it] of L.items.entries()) {
  const requests = asList(it.media).slice(0, 4);
  if (!requests.length) continue;
  const slot = T[k + 1].len / requests.length;
  media[k] = [];
  for (const [j, m] of requests.entries()) {
    const r = await fetchMedia(dir, `item${k + 1}${LETTERS[j]}`, m, r2(slot + (requests.length === 1 ? 0.3 : 0.6)));
    media[k].push({ ...r, focus: m.focus ?? '50% 50%' });
    console.log(`   media item${k + 1}${LETTERS[j]}: ${r.file} · ${creditShort(r)}`);
  }
}
let hookBg = null;
if (L.hook.media) {
  hookBg = { ...(await fetchMedia(dir, 'hook', L.hook.media, r2(T[0].len + 0.3))), focus: L.hook.media.focus ?? '50% 50%' };
  console.log(`   media hook: ${hookBg.file} · ${creditShort(hookBg)}`);
}
// Media the reel no longer uses (items or photos removed): out of the ledger, CREDITS.md and the folder,
// so the credits pasted into the post are only those of what appears on screen.
{
  const dm = join(dir, 'assets', 'media'), ledgerPath = join(dm, 'credits.json');
  if (existsSync(ledgerPath)) {
    const used = new Set([...Object.entries(media).flatMap(([k, l]) => l.map((_, j) => `item${Number(k) + 1}${LETTERS[j]}`)), ...(hookBg ? ['hook'] : [])]);
    const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'));
    const extra = Object.keys(ledger).filter((n) => !used.has(n));
    if (extra.length) {
      for (const n of extra) { delete ledger[n]; for (const ext of ['.jpg', '.mp4']) rmSync(join(dm, n + ext), { force: true }); }
      writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2) + '\n');
      writeCredits(dm, ledger);
      console.log(`   unused media removed: ${extra.join(', ')}`);
    }
  }
}

// ---------- 6. Color theme ----------
// "theme" in list.json: light, or a dark one for series with another tone
// (alert: red · cosmos: violet and cyan · amber: amber · neon: pink and turquoise). The brand (logo, font, closing) doesn't change.
const DARK = {
  dark: true, bg: '#0D0F14', text: '#F2F3F6', text2: '#BAC0CB', muted: '#8E95A2', track: 'rgba(255, 255, 255, .16)',
  panel: '#1A1E27', badge: '#0D0F14', border: '#F2F3F6', shadow: 'rgba(0, 0, 0, .7)', pillText: '#F2F3F6', card: '#161A22', cardBorder: '#262B36',
  tints: { red: ['#3B1612', '#FF8B74'], amber: ['#3A2A0C', '#FFC766'], purple: ['#2A1D49', '#C6A6FF'], blue: ['#12284A', '#8DBBFF'],
    teal: ['#0E3330', '#5FE0CC'], green: ['#12321D', '#7BE39A'], orange: ['#3A2210', '#FFAA6B'] },
};
const THEMES = {
  light: {
    dark: false, bg: '#F6F8FC', text: '#1B1C1F', text2: '#444A55', muted: '#5C6370', track: '#E1E6EE', accent: '#0B8276', url: '#0A7268',
    button: '#0B8276', buttonText: '#FFFFFF', buttonShadow: 'rgba(11, 130, 118, .55)',
    shine: 'linear-gradient(95deg, #26A69A, #0B57D0 45%, #7B4DDB 72%, #E8710A)',
    glows: ['rgba(38, 166, 154, .22)', 'rgba(11, 87, 208, .13)', 'rgba(123, 77, 219, .10)'],
    panel: '#E9EEF6', badge: '#FFFFFF', border: '#FFFFFF', shadow: 'rgba(60, 64, 67, .45)', pillText: '#00201C', card: '#FFFFFF', cardBorder: '#E1E6EE',
    tints: { teal: ['#C6F2EA', '#0A7268'], blue: ['#D3E3FD', '#0B57D0'], orange: ['#FFDCC6', '#974800'], green: ['#C4EED0', '#146C2E'], purple: ['#E8DEF8', '#5B3BB5'] },
  },
  alert: { ...DARK, accent: '#FF5A3C', url: '#FFB04A', button: '#FF5A3C', buttonText: '#180905', buttonShadow: 'rgba(255, 90, 60, .5)',
    shine: 'linear-gradient(95deg, #FFC766, #FF5A3C 45%, #E8336F 78%)', glows: ['rgba(255, 90, 60, .24)', 'rgba(232, 51, 111, .15)', 'rgba(255, 199, 102, .10)'] },
  cosmos: { ...DARK, accent: '#9B6BFF', url: '#6FE3FF', button: '#9B6BFF', buttonText: '#0C0620', buttonShadow: 'rgba(155, 107, 255, .5)',
    shine: 'linear-gradient(95deg, #6FE3FF, #9B6BFF 50%, #FF6FD8)', glows: ['rgba(155, 107, 255, .26)', 'rgba(111, 227, 255, .15)', 'rgba(255, 111, 216, .10)'] },
  amber: { ...DARK, accent: '#FFB020', url: '#FFC766', button: '#FFB020', buttonText: '#1A1203', buttonShadow: 'rgba(255, 176, 32, .45)',
    shine: 'linear-gradient(95deg, #FFE08A, #FFB020 45%, #FF6A3D)', glows: ['rgba(255, 176, 32, .20)', 'rgba(255, 106, 61, .15)', 'rgba(95, 224, 204, .08)'] },
  neon: { ...DARK, bg: '#100B18', panel: '#1E1629', badge: '#100B18', card: '#19121F', cardBorder: '#2E2338',
    tints: { ...DARK.tints, pink: ['#3D1230', '#FF8AC6'] },
    accent: '#FF4FA3', url: '#3FE0D0', button: '#FF4FA3', buttonText: '#1A0611', buttonShadow: 'rgba(255, 79, 163, .5)',
    shine: 'linear-gradient(95deg, #FFB86B, #FF4FA3 48%, #3FE0D0)', glows: ['rgba(255, 79, 163, .24)', 'rgba(63, 224, 208, .15)', 'rgba(255, 184, 107, .10)'] },
};
const TM = THEMES[L.theme ?? 'light'];
if (!TM) throw new Error(`Unknown theme "${L.theme}". Available: ${Object.keys(THEMES).join(', ')}`);
const tint = (n, k) => TM.tints[n] ?? Object.values(TM.tints)[k % Object.keys(TM.tints).length];
const rgba = (hex, a) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')}, ${a})`;

// ---------- 7. HTML ----------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rich = (s) => esc(s).replace(/&lt;shine&gt;/g, '<span class="shine">').replace(/&lt;\/shine&gt;/g, '</span>');
const ms = (n) => `<span class="ms" data-layout-ignore>${n}</span>`;
const [pillBg, pillFg] = Object.values(TM.tints)[0];
const mediaLabel = (m) => (m.type === 'video' ? T_.video : T_.photo);

const BASE = `${fontFile ? `    @font-face { font-family: '${FONT}'; src: url('assets/fonts/${fontFile}') format('woff2'); font-weight: 400 700; }\n` : ''}${iconFile ? `    @font-face { font-family: 'Material Symbols Rounded'; src: url('assets/fonts/${iconFile}') format('woff2'); font-weight: 400; font-display: block; }\n` : ''}    #root { position: absolute; inset: 0; font-family: '${FONT}', sans-serif; color: ${TM.text}; }
    #root .ms { font-family: 'Material Symbols Rounded'; font-weight: normal; font-style: normal; line-height: 1; letter-spacing: normal; display: inline-block; white-space: nowrap; font-feature-settings: 'liga'; }
    #root .shine { background: ${TM.shine}; -webkit-background-clip: text; background-clip: text; color: transparent; }
    #root .pill { display: inline-flex; align-items: center; gap: 12px; font: 500 30px/1 '${FONT}', sans-serif; color: ${TM.pillText}; background: ${pillBg}; border-radius: 14px; padding: 15px 24px; }
    #root .pill .ms { font-size: 34px; color: ${pillFg}; }`;
const comp = (id, css, html, js) => `<template>
  <style>
${BASE}
${css}
  </style>
  <div id="root" data-composition-id="${id}" data-width="1080" data-height="1920">
${html}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
${js}
    window.__timelines['${id}'] = tl;
  </script>
</template>
`;
const mediaTag = (m, cls, start, d, id) => m.type === 'video'
  ? `<video id="${id}" class="clip ${cls}" src="${m.file}" muted playsinline data-start="${start}" data-duration="${d}" data-track-index="2" style="object-position:${m.focus}"></video>`
  : `<img class="${cls}" src="${m.file}" alt="" style="object-position:${m.focus}" />`;

// Hook: (full-screen background), pill, big headline and the thumbnails or icons of what's coming.
{
  const g = T[0];
  const withPhotos = L.items.every((_, k) => media[k]);
  const side = withPhotos ? Math.min(220, Math.floor((780 - 20 * (N - 1)) / N)) : 120;
  const tiles = L.items.map((it, k) => {
    const [bg, fg] = tint(it.tint, k);
    return withPhotos
      ? `      <div class="h-tile h-photo"><img src="assets/media/item${k + 1}.jpg" alt="" style="object-position:${media[k][0].focus}" /><span class="h-badge" style="background:${bg};color:${fg}">${ms(it.icon)}</span></div>`
      : `      <div class="h-tile" style="background:${bg};color:${fg}">${ms(it.icon)}</div>`;
  }).join('\n');
  const bgHtml = hookBg ? `    <div id="h-bg" data-layout-ignore><div class="h-zoom">${mediaTag(hookBg, 'h-media', 0, g.len, 'hook-video')}</div><div class="h-veil"></div></div>
    <div id="h-credit">${mediaLabel(hookBg)}: ${esc(creditShort(hookBg))}</div>\n` : '';
  writeFileSync(join(dir, 'compositions/hook.html'), comp('hook', `    #h-bg { position: absolute; inset: 0; overflow: hidden; }
    .h-zoom { position: absolute; inset: 0; }
    .h-media { position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: cover; }
    .h-veil { position: absolute; inset: 0; background: linear-gradient(180deg, ${rgba(TM.bg, 0.4)} 0%, ${rgba(TM.bg, 0.68)} 28%, ${rgba(TM.bg, 0.42)} 55%, ${rgba(TM.bg, 0.94)} 84%); }
    #h-credit { position: absolute; left: 150px; width: 600px; top: 1200px; font: 400 28px/1.1 '${FONT}', sans-serif; color: ${TM.text2}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #h-box { position: absolute; left: 165px; right: 165px; top: 340px; text-align: center; }
    #h-title { margin-top: 34px; font: 500 96px/1.0 '${FONT}', sans-serif; letter-spacing: -0.04em; }
    #h-tiles { position: absolute; left: 150px; width: ${withPhotos ? 780 : 630}px; top: ${withPhotos ? 880 : 900}px; display: flex; justify-content: center; gap: ${withPhotos ? 20 : 22}px; }
    .h-tile { width: ${side}px; height: ${side}px; border-radius: 32px; display: grid; place-items: center; box-shadow: 0 1px 3px rgba(0, 0, 0, .15), 0 4px 8px 3px rgba(0, 0, 0, .08); }
    .h-tile .ms { font-size: 64px; }
    .h-photo { position: relative; height: ${Math.round(side * 1.3)}px; border-radius: 30px; border: 6px solid ${TM.border}; background: ${TM.border}; box-shadow: 0 4px 10px rgba(0, 0, 0, .12), 0 24px 50px -14px ${TM.shadow}; }
    .h-photo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; border-radius: 24px; }
    .h-badge { position: absolute; right: -14px; bottom: -14px; width: 76px; height: 76px; border-radius: 22px; display: grid; place-items: center; border: 4px solid ${TM.border}; }
    .h-badge .ms { font-size: 42px; }`,
  `${bgHtml}    <div id="h-box"><div class="pill">${ms(L.hook.icon)}${esc(L.hook.kicker)}</div><div id="h-title">${rich(L.hook.title)}</div></div>
    <div id="h-tiles">
${tiles}
    </div>`,
  `    ${hookBg ? `tl.fromTo('.h-zoom', { scale: 1.18 }, { scale: 1.02, duration: ${g.len}, ease: 'none' }, 0);
    tl.fromTo('#h-credit', { opacity: 0 }, { opacity: 1, duration: 0.4 }, 0.8);` : ''}
    tl.fromTo('#h-box', { scale: 0.96 }, { scale: 1, duration: 0.6, ease: 'back.out(2)' }, 0);
    tl.fromTo('.h-tile', { y: 80, scale: 0.4, opacity: 0, rotate: (i) => (i % 2 ? 10 : -10) }, { y: 0, scale: 1, opacity: 1, rotate: (i) => ${withPhotos ? '[-5, 4, -3, 5][i % 4]' : '0'}, duration: 0.5, ease: 'back.out(2.4)', stagger: 0.16 }, 0.5);
    tl.to('.h-tile', { y: -14, duration: 0.3, yoyo: true, repeat: 1, ease: 'sine.inOut', stagger: 0.1 }, 1.6);
    tl.to('#root', { opacity: 0, scale: 0.94, duration: 0.3, ease: 'power2.in' }, ${r2(g.len - 0.32)});`));
}

const CSS_PROGRESS = `    .it-progress { position: absolute; left: 150px; top: 300px; display: flex; gap: 10px; }
    .it-progress i { display: block; width: 72px; height: 8px; border-radius: 4px; background: ${TM.track}; overflow: hidden; }
    .it-progress i.done { background: ${TM.accent}; }
    .it-progress i.now b { display: block; width: 100%; height: 100%; background: ${TM.accent}; transform-origin: 0 50%; }`;

// Shared styles of the 780×470 panel and the text box below it (cards with media or a counter).
// Text below y≈840 ends at x 780 (TikTok's buttons on the right): that's why the box is 630 wide.
const CSS_PANEL = (fg, footColor) => `    .it-media { position: absolute; left: 150px; top: 330px; width: 780px; height: 470px; border-radius: 36px; overflow: hidden; background: ${TM.panel};
      box-shadow: 0 4px 10px rgba(0, 0, 0, .12), 0 30px 70px -18px ${TM.shadow}; }
    .it-foot { position: absolute; left: 30px; right: 30px; bottom: 22px; display: flex; flex-direction: column; gap: 6px; font: 400 28px/1.15 '${FONT}', sans-serif; color: ${footColor}; }
    .it-foot div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .it-num { position: absolute; left: 24px; top: 24px; padding: 14px 26px 10px; border-radius: 26px; background: ${TM.badge}; font: 500 76px/1 '${FONT}', sans-serif; letter-spacing: -0.05em;
      box-shadow: 0 8px 24px -8px rgba(0, 0, 0, .35); }
    .it-box { position: absolute; left: 150px; width: 630px; top: 830px; display: flex; flex-direction: column; align-items: flex-start; gap: 22px; }
    .it-box .pill .ms { color: ${fg}; }
    .it-title { font: 500 56px/1.04 '${FONT}', sans-serif; letter-spacing: -0.035em; color: ${TM.text}; }
    .it-detail { font: 400 30px/1.3 '${FONT}', sans-serif; color: ${TM.text2}; border-left: 6px solid ${fg}; padding-left: 20px; }`;
const textBox = (it, bg) => `    <div class="it-box">
      <div class="pill" style="background:${bg}">${ms(it.icon)}${esc(it.kicker)}</div>
      <div class="it-title">${rich(it.title)}</div>
      <div class="it-detail">${rich(it.detail)}</div>
    </div>`;
const JS_TEXT = (s) => `    tl.fromTo('.it-num', { scale: 0.4, opacity: 0, rotate: -10 }, { scale: 1, opacity: 1, rotate: 0, duration: 0.5, ease: 'back.out(2.4)' }, 0.3);
    tl.fromTo('.it-box .pill', { x: -40, opacity: 0 }, { x: 0, opacity: 1, duration: 0.4, ease: 'power3.out' }, 0.35);
    tl.fromTo('.it-title', { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ease: 'power3.out' }, 0.5);
    tl.fromTo('.it-detail', { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ease: 'power3.out' }, 0.9);
    tl.to(['.it-media', '.it-box'], { opacity: 0, y: -40, duration: 0.3, ease: 'power2.in', stagger: 0.04 }, ${r2(s.len - 0.34)});`;
const JS_ENTER = (s) => `    tl.fromTo('.it-progress .now b', { scaleX: 0 }, { scaleX: 1, duration: ${r2(s.len - 0.2)}, ease: 'none' }, 0);
    tl.fromTo('.it-media', { y: 80, opacity: 0, scale: 0.9 }, { y: 0, opacity: 1, scale: 1, duration: 0.6, ease: 'power3.out' }, 0);`;

// Items with a photo or video: progress bar, panel with the media (they alternate, each with a slow zoom),
// number on the panel, source and credit at the foot; below it pill, headline and detail.
function itemWithMedia(it, k, s, id, bg, fg, progress) {
  const list = media[k], n = list.length, slot = s.len / n, FADE = 0.4;
  const slides = list.map((m, j) => {
    const start = r2(j * slot), d = r2(Math.min(slot + FADE, s.len - start));
    const foot = [it.source ? `${T_.source}: ${esc(it.source)}` : '', `${mediaLabel(m)}: ${esc(creditShort(m))}`].filter(Boolean).map((x) => `<div>${x}</div>`).join('');
    return `      <div class="it-slide s${j}"><div class="it-zoom">${mediaTag(m, 'it-m', start, d, `${id}-video${j}`)}</div><div class="it-shade"></div><div class="it-foot" data-layout-allow-overlap>${foot}</div></div>`;
  }).join('\n');
  const js = list.map((m, j) => {
    const start = r2(j * slot), d = r2(Math.min(slot + FADE, s.len - start)), video = m.type === 'video', sign = j % 2 ? -1 : 1;
    return [
      j > 0 ? `tl.fromTo('.s${j}', { opacity: 0 }, { opacity: 1, duration: ${FADE}, ease: 'sine.inOut' }, ${r2(start - FADE / 2)});` : '',
      `tl.fromTo('.s${j} .it-zoom', { scale: ${video ? 1.02 : 1.16}, x: ${video ? 0 : 20 * sign} }, { scale: ${video ? 1.1 : 1.0}, x: ${video ? 0 : -20 * sign}, duration: ${d}, ease: 'none' }, ${start});`,
      `tl.fromTo('.s${j} .it-foot', { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.4 }, ${r2(start + (j ? 0.2 : 0.6))});`,
    ].filter(Boolean).join('\n    ');
  }).join('\n    ');
  return comp(id, `${CSS_PROGRESS}
${CSS_PANEL(fg, '#fff')}
    .it-slide { position: absolute; inset: 0; }
    .it-slide:not(.s0) { opacity: 0; }
    .it-zoom { position: absolute; inset: 0; }
    .it-m { position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: cover; }
    .it-shade { position: absolute; left: 0; right: 0; bottom: 0; height: 190px; background: linear-gradient(180deg, rgba(0, 0, 0, 0), rgba(0, 0, 0, .72)); }
    .it-dots { position: absolute; right: 26px; top: 30px; display: flex; gap: 8px; }
    .it-dots i { width: 12px; height: 12px; border-radius: 6px; background: rgba(255, 255, 255, .5); }`,
  `    <div class="it-progress" data-layout-ignore>${progress}</div>
    <div class="it-media" data-layout-allow-overflow>
${slides}
      <div class="it-num"><span class="shine">${esc(it.number)}</span></div>
      ${n > 1 ? `<div class="it-dots" data-layout-ignore>${list.map((_, j) => `<i class="p${j}"></i>`).join('')}</div>` : ''}
    </div>
${textBox(it, bg)}`,
  `${JS_ENTER(s)}
    // Each media with its slow zoom (Ken Burns, alternating direction) and a crossfade to the next.
    ${js}
    ${n > 1 ? list.map((_, j) => `tl.fromTo('.it-dots .p${j}', { backgroundColor: 'rgba(255, 255, 255, .5)', scale: 1 }, { backgroundColor: '#ffffff', scale: 1.3, duration: 0.25 }, ${r2(j * slot)});${j < n - 1 ? `\n    tl.to('.it-dots .p${j}', { backgroundColor: 'rgba(255, 255, 255, .5)', scale: 1, duration: 0.25 }, ${r2((j + 1) * slot)});` : ''}`).join('\n    ') : ''}
${JS_TEXT(s)}`);
}

// "counter" item (simulations): in the panel, a big amount that changes step by step, "label · N of total"
// and a bar that drains in proportion. The item's first photo (if any) stays in the background, darkened.
// Numbers are written in onUpdate (deterministic: the engine seeks with events) from a proxy tweened with
// fromTo, so any frame renders the same in any order.
function itemWithCounter(it, k, s, id, bg, fg, progress) {
  const C = it.counter, P = C.steps, total = C.total ?? P.at(-1).n;
  const v0 = s.voiceAt - s.start, v1 = v0 + s.voiceDur;
  const times = C.times ?? P.map((_, j) => r2(v0 + 0.3 + (j * Math.max(1, v1 - v0 - 0.9)) / Math.max(1, P.length - 1 || 1)));
  const fmt = (v) => '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const m = media[k]?.[0];
  const bgHtml = m ? `<div class="ct-zoom">${mediaTag(m, 'ct-m', 0, s.len, `${id}-video0`)}</div><div class="ct-veil"></div>` : '';
  const foot = [it.source ? `${T_.source}: ${esc(it.source)}` : '', m ? `${mediaLabel(m)}: ${esc(creditShort(m))}` : ''].filter(Boolean).map((x) => `<div>${x}</div>`).join('');
  let prev = { v: C.from, p: 0 };
  const steps = P.map((p, j) => {
    const t0 = times[j], d = r2(Math.min(1.1, Math.max(0.5, (times[j + 1] ?? s.len - 0.5) - t0 - 0.15)));
    const a = prev; prev = { v: p.value, p: p.n };
    // immediateRender: false — otherwise every fromTo paints its start when created and the last one stays on screen.
    return [
      `tl.fromTo(ct${j}, { v: ${a.v}, p: ${a.p} }, { v: ${p.value}, p: ${p.n}, duration: ${d}, ease: 'power2.out', immediateRender: false, onUpdate: paint(ct${j}) }, ${t0});`,
      `tl.fromTo('.ct-fill', { scaleX: ${a.v / C.from} }, { scaleX: ${p.value / C.from}, duration: ${d}, ease: 'power2.out', immediateRender: false }, ${t0});`,
      p.value < a.v ? `tl.fromTo('.ct-amount', { x: 0 }, { x: -10, duration: 0.06, yoyo: true, repeat: 3, ease: 'sine.inOut' }, ${r2(t0 + d - 0.1)});` : '',
    ].filter(Boolean).join('\n    ');
  });
  return comp(id, `${CSS_PROGRESS}
${CSS_PANEL(fg, TM.text2)}
    .ct-zoom { position: absolute; inset: 0; }
    .ct-m { position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: cover; }
    .ct-veil { position: absolute; inset: 0; background: linear-gradient(180deg, ${rgba(TM.bg, 0.72)}, ${rgba(TM.bg, 0.9)}); }
    .ct-label { position: absolute; left: 150px; right: 40px; top: 44px; font: 500 30px/1.1 '${FONT}', sans-serif; color: ${TM.text2}; text-align: right; }
    .ct-label b { color: ${TM.text}; font-weight: 500; font-variant-numeric: tabular-nums; }
    .ct-amount { position: absolute; left: 40px; right: 40px; top: 150px; text-align: center; font: 500 132px/1 '${FONT}', sans-serif; letter-spacing: -0.04em; color: ${fg}; font-variant-numeric: tabular-nums; }
    .ct-track { position: absolute; left: 40px; right: 40px; top: 312px; height: 26px; border-radius: 13px; background: ${TM.track}; overflow: hidden; }
    .ct-fill { width: 100%; height: 100%; background: ${fg}; transform-origin: 0 50%; border-radius: 13px; }`,
  `    <div class="it-progress" data-layout-ignore>${progress}</div>
    <div class="it-media" data-layout-allow-overflow>
      ${bgHtml}
      <div class="ct-label">${esc(C.label ?? T_.step)} · <b class="ct-count">0</b> ${T_.of} ${total}</div>
      <div class="ct-amount">${fmt(C.from)}</div>
      <div class="ct-track"><div class="ct-fill"></div></div>
      <div class="it-foot" data-layout-allow-overlap>${foot}</div>
      <div class="it-num"><span class="shine">${esc(it.number)}</span></div>
    </div>
${textBox(it, bg)}`,
  `    const amount = document.querySelector('[data-composition-id="${id}"] .ct-amount');
    const count = document.querySelector('[data-composition-id="${id}"] .ct-count');
    const paint = (o) => () => { amount.textContent = '$' + o.v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); count.textContent = String(Math.round(o.p)); };
    ${P.map((_, j) => `const ct${j} = { v: 0, p: 0 };`).join(' ')}
    // Opening stretch that holds the starting amount, so seeking backwards repaints it too.
    const ct0i = { v: ${C.from}, p: 0 };
    tl.fromTo(ct0i, { v: ${C.from}, p: 0 }, { v: ${C.from}, p: 0, duration: ${times[0]}, ease: 'none', onUpdate: paint(ct0i) }, 0);
    tl.fromTo('.ct-fill', { scaleX: 1 }, { scaleX: 1, duration: ${times[0]}, ease: 'none' }, 0);
${JS_ENTER(s)}
    ${m ? `tl.fromTo('.ct-zoom', { scale: 1.14 }, { scale: 1.0, duration: ${s.len}, ease: 'none' }, 0);` : ''}
    tl.fromTo('.it-foot', { opacity: 0 }, { opacity: 1, duration: 0.4 }, 0.6);
    // The simulation: each step takes the amount, the count and the bar to the new value (and a shake if it went down).
    ${steps.join('\n    ')}
${JS_TEXT(s)}`);
}

// Items without media: progress bar, big gradient number, pill, headline, card with icon, and source.
L.items.forEach((it, k) => {
  const s = T[k + 1], id = `item${k + 1}`, [bg, fg] = tint(it.tint, k);
  const progress = L.items.map((_, j) => `<i class="${j < k ? 'done' : ''}${j === k ? ' now' : ''}"></i>`).join('').replace('<i class=" now"></i>', '<i class="now"><b></b></i>');
  if (it.counter) { writeFileSync(join(dir, `compositions/${id}.html`), itemWithCounter(it, k, s, id, bg, fg, progress)); return; }
  if (media[k]) { writeFileSync(join(dir, `compositions/${id}.html`), itemWithMedia(it, k, s, id, bg, fg, progress)); return; }
  writeFileSync(join(dir, `compositions/${id}.html`), comp(id, `${CSS_PROGRESS}
    .it-box { position: absolute; left: 150px; width: 700px; top: 340px; display: flex; flex-direction: column; align-items: flex-start; gap: 24px; }
    .it-num { font: 500 150px/0.95 '${FONT}', sans-serif; letter-spacing: -0.05em; }
    .it-title { font: 500 66px/1.04 '${FONT}', sans-serif; letter-spacing: -0.035em; color: ${TM.text}; }
    .it-card { width: 630px; display: flex; align-items: flex-start; gap: 22px; padding: 28px; border-radius: 28px; background: ${TM.card}; border: 1px solid ${TM.cardBorder};
      box-shadow: 0 4px 10px rgba(0, 0, 0, .1), 0 24px 60px -12px ${TM.shadow}; }
    .it-icon { flex: none; width: 88px; height: 88px; border-radius: 24px; display: grid; place-items: center; background: ${bg}; color: ${fg}; }
    .it-icon .ms { font-size: 50px; }
    .it-detail { font: 400 34px/1.3 '${FONT}', sans-serif; color: ${TM.text2}; }
    .it-src { font: 400 28px/1 '${FONT}', sans-serif; color: ${TM.muted}; }`,
  `    <div class="it-progress" data-layout-ignore>${progress}</div>
    <div class="it-box">
      <div class="it-num"><span class="shine">${esc(it.number)}</span></div>
      <div class="pill">${ms(it.icon)}${esc(it.kicker)}</div>
      <div class="it-title">${rich(it.title)}</div>
      <div class="it-card"><div class="it-icon">${ms(it.icon)}</div><div class="it-detail">${rich(it.detail)}</div></div>
      ${it.source ? `<div class="it-src">${T_.source}: ${esc(it.source)}</div>` : ''}
    </div>`,
  `    tl.fromTo('.it-progress .now b', { scaleX: 0 }, { scaleX: 1, duration: ${r2(s.len - 0.2)}, ease: 'none' }, 0);
    tl.fromTo('.it-num', { scale: 0.5, opacity: 0, transformOrigin: '0% 80%' }, { scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(2.2)' }, 0.05);
    tl.fromTo('.it-box .pill', { x: -40, opacity: 0 }, { x: 0, opacity: 1, duration: 0.4, ease: 'power3.out' }, 0.22);
    tl.fromTo('.it-title', { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ease: 'power3.out' }, 0.34);
    tl.fromTo('.it-card', { y: 70, opacity: 0, scale: 0.94 }, { y: 0, opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.8)' }, 0.8);
    tl.fromTo('.it-icon', { scale: 0, rotate: -20 }, { scale: 1, rotate: 0, duration: 0.45, ease: 'back.out(3)' }, 1.0);
    ${it.source ? "tl.fromTo('.it-src', { opacity: 0 }, { opacity: 1, duration: 0.4 }, 1.25);" : ''}
    // Never still: the box zooms in slowly the whole time and the icon pulses every ~2 s.
    tl.fromTo('.it-box', { scale: 1, transformOrigin: '0% 0%' }, { scale: 1.025, duration: ${r2(s.len - 0.4)}, ease: 'none' }, 0);
    for (let t0 = 2.6; t0 < ${r2(s.len - 0.9)}; t0 += 2.1) tl.to('.it-icon', { scale: 1.14, rotate: 8, duration: 0.22, yoyo: true, repeat: 1, ease: 'sine.inOut' }, t0);
    tl.to('.it-box', { opacity: 0, y: -40, duration: 0.3, ease: 'power2.in' }, ${r2(s.len - 0.32)});`));
});

// Closing: brand, headline, button and domain. On dark themes the logo sits on a light plate.
{
  writeFileSync(join(dir, 'compositions/closing.html'), comp('closing', `    #root { display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 28px; text-align: center; padding: 320px 200px 0; }
    #x-brand { display: flex; align-items: center; gap: 22px; }
    #x-brand img { width: 120px; height: 120px; ${TM.dark ? 'background: #F2F3F6; border-radius: 30px; padding: 10px;' : ''} }
    #x-brand span { font: 500 64px/1 '${FONT}', sans-serif; letter-spacing: -0.03em; }
    #x-title { margin-top: 14px; font: 500 72px/1.04 '${FONT}', sans-serif; letter-spacing: -0.035em; }
    #x-btn { margin-top: 12px; display: inline-flex; align-items: center; gap: 14px; font: 500 42px/1 '${FONT}', sans-serif; color: ${TM.buttonText};
      background: ${TM.button}; border-radius: 999px; padding: 30px 56px; box-shadow: 0 20px 50px -12px ${TM.buttonShadow}; }
    #x-btn .ms { font-size: 46px; }
    #x-url { font: 500 40px/1 '${FONT}', sans-serif; color: ${TM.url}; }`,
  `    <div id="x-brand">${logoFile ? `<img src="assets/${logoFile}" alt="" />` : ''}<span>${esc(B.name)}</span></div>
    <div id="x-title">${rich(L.closing.title)}</div>
    <div id="x-btn">${esc(L.closing.button ?? B.button ?? 'Learn more')} ${ms(L.closing.icon ?? 'arrow_forward')}</div>
    <div id="x-url">${esc(B.url ?? '')}</div>`,
  `    tl.fromTo('#x-brand img', { scale: 0.4, opacity: 0, rotate: -8 }, { scale: 1, opacity: 1, rotate: 0, duration: 0.55, ease: 'back.out(2.2)' }, 0.05);
    tl.fromTo('#x-brand span', { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: 0.45, ease: 'power3.out' }, 0.2);
    tl.fromTo(['#x-title', '#x-btn', '#x-url'], { y: 50, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45, ease: 'power3.out', stagger: 0.14 }, 0.4);
    tl.fromTo('#x-btn', { scale: 1 }, { scale: 1.06, duration: 0.42, yoyo: true, repeat: 3, ease: 'sine.inOut' }, 1.4);`));
}

// index.html with scenes, music, voice and sound effects.
const scenesHtml = T.map((s) => `      <div id="${s.id}" class="scene" data-composition-id="${s.id}" data-composition-src="compositions/${s.id}.html"
        data-start="${s.start}" data-duration="${s.len}" data-track-index="1" data-width="1080" data-height="1920"></div>`).join('\n');
const voiceHtml = T.map((s, i) => `      <audio id="voice-${s.id}" class="clip" src="assets/voice/${s.id}.mp3" data-start="${s.voiceAt}" data-duration="${s.voiceDur}" data-volume="1" data-track-index="${6 + (i % 2)}"></audio>`).join('\n');
const sfx = [];
T.forEach((s, i) => {
  if (i > 0) sfx.push(['whoosh-short', r2(s.start - 0.2), 0.32]);
  if (i === 0) { L.items.forEach((_, k) => sfx.push(['pop', r2(0.5 + k * 0.16), 0.22])); if (TM.dark) sfx.push(['impact-bass-1', 0.05, 0.34]); }
  else if (s.id !== 'closing') {
    sfx.push(['pop', r2(s.start + 0.85), 0.3]); sfx.push(['sparkle', r2(s.start + 0.05), 0.16]);
    const n = media[i - 1]?.length ?? 1;
    for (let j = 1; j < n; j++) sfx.push(['whoosh-short', r2(s.start + (j * s.len) / n - 0.25), 0.16]);
  } else sfx.push(['impact-bass-1', r2(s.start + 0.05), 0.42]);
});
const sfxDur = Object.fromEntries(['whoosh-short', 'pop', 'sparkle', 'impact-bass-1'].map((f) =>
  [f, Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(dir, 'assets/sfx', f + '.mp3')], { env }).toString())]));
const sfxHtml = sfx.map(([f, t0, vol], i) => `      <audio id="sfx-${i + 1}" class="clip" src="assets/sfx/${f}.mp3" data-start="${t0}" data-duration="${r2(Math.min(sfxDur[f], TOTAL - t0))}" data-volume="${vol}" data-track-index="${10 + i}"></audio>`).join('\n');

writeFileSync(join(dir, 'index.html'), `<!doctype html>
<!--
  ${B.name} · list reel "${reel}" · theme ${L.theme ?? 'light'} · 1080×1920 · 30 fps · ${TOTAL} s
  GENERATED by scripts/list-reel.mjs from list.json: edit the JSON and run \`npm run build\` again.
-->
<html lang="${LANG}" data-resolution="portrait">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1080, height=1920" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { margin: 0; width: 1080px; height: 1920px; overflow: hidden; background: ${TM.bg}; }
      #root { width: 100%; height: 100%; position: relative; }
      #bg { position: absolute; inset: 0; z-index: 0; overflow: hidden; background: ${TM.bg}; }
      #bg .glow { position: absolute; border-radius: 50%; filter: blur(130px); }
      #bg .l1 { width: 900px; height: 900px; left: -360px; top: 120px; background: ${TM.glows[0]}; }
      #bg .l2 { width: 800px; height: 800px; right: -340px; top: 900px; background: ${TM.glows[1]}; }
      #bg .l3 { width: 520px; height: 520px; right: -120px; top: -160px; background: ${TM.glows[2]}; }
      .scene { z-index: 2; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${TOTAL}" data-width="1080" data-height="1920">
      <div id="bg" data-layout-ignore><div class="glow l1"></div><div class="glow l2"></div><div class="glow l3"></div></div>
${scenesHtml}
      <!-- Original music (scripts/compose.py · ${L.music?.bpm ?? 108} BPM · key ${L.music?.key ?? 0}) -->
      <audio id="music" class="clip" src="assets/music.mp3" data-start="0" data-duration="${TOTAL}" data-volume="0.22" data-fade-out="0.8" data-track-index="5"></audio>
      <!-- Voice (${L.provider ?? 'edge'} · ${L.voice ?? 'en-US-GuyNeural'}) -->
${voiceHtml}
      <!-- Sound effects (Pixabay, see assets/sfx/CREDITS.md) -->
${sfxHtml}
    </div>
    <script>
      const tl = gsap.timeline({ paused: true });
      const half = ${r2(TOTAL / 2)};
      tl.fromTo('#bg .l1', { x: 0, y: 0 }, { x: 200, y: 300, duration: half, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 0);
      tl.fromTo('#bg .l2', { x: 0, y: 0 }, { x: -180, y: -320, duration: half, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 0);
      tl.fromTo('#bg .l3', { x: 0, y: 0 }, { x: -140, y: 160, duration: half, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 0);
      window.__timelines['main'] = tl;
    </script>
  </body>
</html>
`);

console.log(`✅ reels/${reel}: ${TOTAL} s · theme ${L.theme ?? 'light'}`);
T.forEach((s) => console.log(`   ${s.id.padEnd(7)} ${String(s.start).padStart(5)}–${r2(s.start + s.len)} s · voice ${s.voiceAt}–${r2(s.voiceAt + s.voiceDur)} s`));
