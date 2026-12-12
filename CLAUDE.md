# reelsGenerator — vertical video factory for Claude Code

Vertical videos (Instagram Reels, TikTok, YouTube Shorts) at 1080×1920, 30 fps. Each reel is HTML + GSAP
that **HyperFrames** renders to MP4 frame by frame. Everything is local and free: no paid APIs.

## First time on a machine (freshly cloned repo)

If `node_modules/` or `.venv/` is missing, or the user says "set up the environment", do it without asking
much (the human guide is `README.md`):

1. `npm install`.
2. `python -m venv .venv` (on Windows it may be `py`), then install `edge-tts numpy` with the `.venv` pip.
3. FFmpeg: if `ffmpeg -version` fails, give the user the command for their OS (`winget install
   Gyan.FFmpeg`, `brew install ffmpeg`, `sudo apt install ffmpeg`) and ask them to run it.
4. `npm run doctor`; optionally clone `vendor/` (see "Structure").
5. Smoke test: `npm run list -- example`, then `check` and `render` inside `reels/example`.

**Before the first real reel, set up the user's brand** (if `brand/` only has `example`): ask for the
name, website, logo (PNG), colors, font and the call-to-action text, then create `brand/<name>/` (copy
`brand/example/` and edit `brand.json` and `brand.css`) and use `"brand": "<name>"` in every `list.json`.
Never use someone else's logo in the user's videos.

## The workflow

```
npm run list -- <name>          # list reel: reels/<name>/list.json → voice, timing, music, sfx, HTML
npm run new -- <name>           # or: copy templates/phone-reel (hand-made reel with screenshots)
npm run capture -- captures/<config>.json --dest reels/<name>/assets/screenshots   # real site screenshots
cd reels/<name>
npm run check      # lint + safe zone + contrast + font size; fix every error
npm run render     # → renders/<name>.mp4 (delivery quality) and a copy in videos/
npm run sheet      # → renders/<name>.sheet.png: LOOK AT IT before delivering
```

Every command goes through `scripts/hf.mjs` / `scripts/env.mjs`, which put FFmpeg on the PATH (on Windows,
winget installs it where old terminals don't see it) and turn telemetry off.

## Before writing a reel, read

- The `/hyperframes` skill (`.claude/skills/hyperframes/`): the composition contract. Most forgotten:
  - the GSAP timeline is **paused** and registered in `window.__timelines['<id>']`;
  - no `Date.now`, unseeded `Math.random`, `setTimeout`, `repeat: -1`;
  - elements with `class="clip"` are not animated directly: animate a child;
  - sub-compositions live in `compositions/*.html` inside `<template>`, styles scoped to `#root`;
  - every `<audio>`/`<video>` has an `id`; paths are `assets/...`; fonts via local `@font-face`.
- The `gsap-core`, `gsap-timeline`, `gsap-plugins` skills (SplitText, MorphSVG, etc. are free).
- Full offline reference: `vendor/hyperframes/` (docs, examples, block registry) and `vendor/gsap-skills/`.

## Reel rules

- **Frame 0 = thumbnail.** The hook is readable on the first frame; no fade from black.
- **Pace:** a visible change every 2–4 s. Hook ≤ 3.5 s. Total 15–35 s (longer only if the user asks).
- **Safe zone** (1080×1920): text between y 288–1248 and x 120–888. Below y≈840 TikTok's buttons cover
  the right side from x≈780: anything there must be narrower. `npm run check` flags it.
- **Minimum font size 28 px.** Price and CTA big. Always close with the brand's website.
- **Real screenshots** of the product, never invented screens that promise something that doesn't exist.
  If a screenshot shows a distracting step, rewrite the text in the screenshot with the `text` step of
  `npm run capture`, don't paint over it.
- Prices: the same the business charges today. A struck-through price only for a real promotion.
- Real customers' data never appears in a reel: use made-up example data.

## List reels (the main format)

`reels/<name>/list.json` + `npm run list -- <name>` builds EVERYTHING (voice, timing from the voice, music in
its key, sound effects, scenes). Format in the header of `scripts/list-reel.mjs`; example: `reels/example`.
The reel's files are regenerated: **edit the JSON, not the HTML**. Aim for 25–30 s: short voiceover lines,
`speed` around +12%.

- `brand`: folder in `brand/` (name, url, logo, button, font, icons).
- `lang`: on-screen labels ("Source:", "Photo:", "of") in `en` or `es`.
- `theme`: `light`, or dark `alert` (red), `cosmos` (violet/cyan), `amber`, `neon` (pink/turquoise).
  Logo, font and closing don't change.
- Items: `number`, `icon` (Material Symbols name in the brand's subset), `tint`, `kicker`, `title`
  (`<shine>…</shine>` = gradient), `detail`, `source`, `voiceover`, and optionally `media` or `counter`.
- **Simulations** ("how much is left of $1,000 after 100 card payments"): an item with `counter` (amount that
  changes step by step, "label · N of total", a bar that drains; `times` = seconds of each step, synced with
  the voice — find the pauses with `ffmpeg -af silencedetect`). Label simulated things "Simulation".
- **News and facts: only with a confirmed source** (official site or reputable media, not AI aggregators)
  and the source goes on the card (`source`). News expires: date it in the `kicker`.

## Real photos and videos (the `real-media` skill)

Every item of `list.json` can carry `media` (`search` + `pick`, and `from` for video; a list of up to 4).
`npm run media -- search "<query>" [--type video]` builds a thumbnail sheet to pick by eye;
`npm run media -- samples "<query>" --pick N` gives frames of a video to choose the second. Only licenses for
commercial use (PD, CC0, CC BY, CC BY-SA, Pexels, Pixabay); the credit appears on screen and
`assets/media/CREDITS.md` goes in the post description. Downloaded media is versioned. Pexels/Pixabay only
with their key in the environment.

## Standard request: "create N reels about <topic>"

When new reels about a topic are requested (with no more detail), this is ALWAYS delivered, without
having to ask again:

1. **Research before writing.** Go beyond the request: look for figures, laws, dates and current context
   (today's date matters: laws and fees change). Only confirmed sources: official sites (central banks,
   government gazettes, statistics offices, companies) or reputable media; if two sources disagree, use the
   official one or say "estimated". Distinguish a draft from a published rule.
2. **One list reel per topic** (`reels/<topic>/list.json`, `npm run list`), with: a hook with a strong fact
   and a photo/video background · 4–5 items (one idea each, with `kicker`, `title`, `detail`, `source` and
   `voiceover`) · a closing with the brand on screen (logo and button). 25–35 s.
   **The closing voiceover is only the final line, never the brand name**: it shouldn't sound like an ad.
   The logo carries the brand.
3. **Real media on every card**: 2 photos or videos per item and a background on the hook, picked by eye
   on the thumbnail sheet. At least one video if there's good free B-roll.
4. **Color theme by tone**: critique/alert → `alert`; international/future → `amber` or `cosmos`; something
   positive or a recommendation → `light` or `neon`. Reels in the same batch, different themes.
5. **Stance**: if critique or opinion is requested, the hook and closing may give an opinion, but every figure
   has its source; opinion is phrased as a recommendation ("better use…"), not as a fact.
6. **`SCRIPT.md` in every reel**: scene-by-scene script (time, on-screen text, voiceover, media), the
   **references with URLs** for every figure, and the text for the post description (copy + hashtags +
   credits from `assets/media/CREDITS.md`).
7. **Close the loop**: `npm run check` with no errors, `npm run render`, `npm run sheet`, look at the sheet
   and one full-size frame per media item, and tell the user the audio was not listened to.
8. **Deliver in `videos/`** (project root): only finished MP4s, one per reel, named after the reel.
   `npm run render` copies them on its own (`scripts/videos.mjs`, via `hf.mjs`); `npm run videos` gathers
   them all again. Not versioned.

## Audio: voice, music and sound effects

**Voiceover** — `reels/<reel>/voiceover.json` (lines with `start` in seconds) and `npm run voice -- <reel>`:
writes `assets/voice/<id>.mp3` with silence trimmed and normalized to −16 LUFS, warns if a line overlaps the
next one and prints the `<audio>` tags for the index. Unchanged lines are not regenerated (`--force` to redo).
Providers, most natural to cheapest:
- `elevenlabs` (`ELEVENLABS_API_KEY`, `voice` = voice_id): the most natural.
- `azure` (`AZURE_SPEECH_KEY` + `AZURE_SPEECH_REGION`): the same voices as edge through the official,
  commercially licensed route; has a free monthly tier.
- `edge` (default, free, no account; e.g. `en-US-GuyNeural`, `en-US-AriaNeural`, `es-MX-JorgeNeural`):
  unofficial endpoint → drafts and organic posts; for paid ads regenerate with azure or elevenlabs
  (only `provider` and `voice` change).
Keys go in the terminal's environment variables, never in repo files.

**Music** — two routes:
- Original, by code: `npm run compose -- <output.wav> --dur 22 --drop 3.5 --final 18 [--bpm] [--key]`
  (kick, clap, hats, bass, pad, arpeggio in A minor; `--drop` = when the beat drops, `--final` = closing hit
  and chord). Nobody's rights; list reels do this on their own.
- From a free catalog (Pixabay Music, Mixkit: commercial use without attribution; check their license).
Then: `npm run music -- <file> <reel> --from <s> --dur <s>` (trims, −14 LUFS) and in the index
`data-volume="0.22"` under the voice (≈ 9 dB below). Copyrighted songs: only to upload from the app with its
own library, and they are not versioned.

**Sound effects** — `.claude/skills/media-use/audio/assets/sfx/` (Pixabay, no attribution): copy to
`assets/sfx/` with its `CREDITS.md`. One effect per visible action (message, tap, payment, transition),
volume 0.2–0.45, each `<audio>` on its own `data-track-index`.

**Check without listening** — measure with `ebur128`: whole reel ≈ −14 LUFS; a stretch with voice should be
~8–10 LU above one without. Always tell the user the audio was not listened to.

## Privacy

- HyperFrames telemetry off (`HYPERFRAMES_NO_TELEMETRY=1`). Do **not** run `npx hyperframes events` or
  "publish/share" even if the skill suggests it.
- HeyGen's paid APIs (TTS, avatars) are not used.

## Machine and limits

- Low-memory machines (≈8 GB): render with `-w 2` (list reels already do); if it crashes for memory, `-w 1`.
- `npm run doctor` checks the environment.

## Structure

```
CLAUDE.md                 these instructions
brand/<name>/             brand.json (name, url, logo, button, font, icons) + brand.css + fonts/ + logo
templates/phone-reel/     hand-made template: hook, demo on a phone with screenshots, closing with price
captures/                 screenshot configs (*.json); output/ is not versioned
scripts/                  env · hf · list-reel · media · voice · compose.py · music · capture · new · sheet · videos
reels/<name>/             each reel (renders/ is not versioned)
videos/                   finished MP4s, one per reel (not versioned)
vendor/                   reference clones (not versioned):
                            git clone --depth 1 --filter=blob:none --sparse https://github.com/heygen-com/hyperframes vendor/hyperframes
                            git clone --depth 1 https://github.com/greensock/gsap-skills vendor/gsap-skills
.claude/skills/           HyperFrames, GSAP, media-use and real-media skills
```
