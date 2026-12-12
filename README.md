# reels-generator 🎬

**An empty vertical-video factory (Instagram Reels, TikTok, YouTube Shorts) built to work with
[Claude Code](https://claude.com/claude-code).** Ask Claude to "create 3 reels about X" and it researches
the topic with real sources, writes the script, finds freely licensed photos and videos, generates the
voiceover, music and sound effects, animates everything and drops the finished MP4s into `videos/`.

Each reel is HTML + [GSAP](https://gsap.com), rendered frame by frame to MP4 (1080×1920, 30 fps) by
[HyperFrames](https://github.com/heygen-com/hyperframes). Everything runs locally and for free: no paid
APIs, no accounts.

The repo ships empty: a neutral example brand (`brand/example`), one example reel (`reels/example`, only
its `list.json`) and a phone template with placeholder screenshots. Your reels and your brand are yours.

---

## The fastest way: hand this to Claude

1. Install [Claude Code](https://claude.com/claude-code) (CLI, desktop app or VS Code extension).
2. Clone the repo and open it with Claude:
   ```bash
   git clone https://github.com/DGOSalazar/reels-generator.git
   cd reels-generator
   claude
   ```
3. Tell it:

   > **Set up this project's environment following the README and run `npm run doctor`.**

   Claude then asks for your brand (name, website, logo, colors, font, button text) and creates
   `brand/<your-brand>/`. After that, for example:

   > **Create 3 reels about saving for retirement, in English.**

That's it. `CLAUDE.md` gives Claude the whole workflow and the rules (research with official sources,
safe zone, minimum font size, credits for every photo, checking the frame sheet before delivering…), and
the skills in `.claude/skills/` teach it HyperFrames, GSAP and how to find real footage. You don't have
to repeat any of that.

### Other things you can ask for

| Request | What it does |
|---|---|
| "Create N reels about *topic*" | The standard request: researches, writes one list reel per topic with photos/videos, voice, music, a `SCRIPT.md` with references and post copy, and renders it. |
| "The *X* one is too fast / the hook says nothing" | Rewrites the script (`list.json`), regenerates voice and timing, and re-renders. |
| "Simulate how much is left of $1,000 after 100 payments…" | Uses the animated `counter` (an amount that changes step by step, synced to the voice). |
| "Change the photo on card 2" | Builds a contact sheet of freely licensed candidates and swaps it. |
| "Make the reels in Spanish" | `"lang": "es"` for the on-screen labels and a Spanish voice (e.g. `es-MX-JorgeNeural`). |
| "Make a reel with screenshots of my site" | Uses `npm run capture` (Playwright) and the phone template. |

---

## Manual setup

Requirements: **Node.js 20+**, **Python 3.10+**, **FFmpeg** on the PATH and ~2 GB of free space
(HyperFrames downloads its own Chrome on the first render). Works on Windows, macOS and Linux.

```bash
npm install

# Python: free voice (edge-tts) and original music (numpy)
python -m venv .venv
.venv/bin/python -m pip install edge-tts numpy          # macOS / Linux
.venv\Scripts\python -m pip install edge-tts numpy      # Windows

npm run doctor          # checks FFmpeg, Chrome and the environment
```

FFmpeg: `winget install Gyan.FFmpeg` (Windows), `brew install ffmpeg` (macOS), `sudo apt install ffmpeg`
(Debian/Ubuntu). On Windows, `scripts/env.mjs` finds it even when the terminal doesn't see it on the PATH.

Optional, so Claude has the full documentation offline:

```bash
git clone --depth 1 --filter=blob:none --sparse https://github.com/heygen-com/hyperframes vendor/hyperframes
git clone --depth 1 https://github.com/greensock/gsap-skills vendor/gsap-skills
```

Try it:

```bash
npm run list -- example     # builds reels/example: voice, music, photos, HTML
cd reels/example
npm run check && npm run render && npm run sheet
```

---

## How it works

### List reels (the main format)

One reel = one `reels/<name>/list.json` file: a hook, 3–5 cards and a closing. One command builds it all:

```bash
npm run list -- <name>   # voice, timing from the voice, music, effects, photos/videos, HTML
cd reels/<name>
npm run check            # lint + safe zone + contrast + font size
npm run render           # → renders/<name>.mp4, plus a copy in videos/
npm run sheet            # → frame sheet (1 per second) to review without watching the video
```

The most used fields of `list.json` (full format in the header of `scripts/list-reel.mjs`):

```jsonc
{
  "brand": "example", "lang": "en",              // folder in brand/ · on-screen labels: en or es
  "theme": "cosmos",                             // light · alert · cosmos · amber · neon
  "voice": "en-US-GuyNeural", "speed": "+12%",   // any edge-tts voice
  "music": { "bpm": 100, "key": 2 },
  "hook": { "icon": "rocket_launch", "kicker": "…", "title": "Text with a <shine>gradient</shine>", "voiceover": "…",
            "media": { "search": "Saturn V launch", "type": "video", "pick": 1, "from": 12 } },   // background
  "items": [
    { "number": "01", "icon": "bolt", "tint": "teal", "kicker": "…", "title": "…", "detail": "…",
      "source": "nasa.gov", "voiceover": "…",                                 // source = on-screen source
      "media": [ { "search": "Apollo guidance computer", "pick": 1 }, { "search": "…", "pick": 4 } ] },
    { "number": "02", "kicker": "Simulation", "…": "…",
      "counter": { "from": 1000, "total": 100, "label": "Card payments",
                   "steps": [ { "n": 10, "value": 652.74 }, { "n": 100, "value": 14.04 } ],
                   "times": [ 4.6, 10.1 ] } }                                  // seconds of each step
  ],
  "closing": { "title": "…", "button": "Learn more", "voiceover": "…" }
}
```

The reel's files are regenerated each time: **edit the JSON, not the HTML**.

### Real footage

`npm run media -- search "<query>" [--type video]` searches Wikimedia Commons and Openverse (plus Pexels /
Pixabay if their key is in the environment), only for licenses that allow commercial use (public domain,
CC0, CC BY, CC BY-SA), and builds a numbered contact sheet to pick from by eye. The credit appears on screen
and in `assets/media/CREDITS.md`, ready to paste into the post description.

### Audio

- **Voice:** `edge-tts` (free, no account) by default. For paid ads, `azure` or `elevenlabs` are better
  (just change `provider` and `voice`; keys go in environment variables, never in the repo).
- **Music:** original, generated by code (`scripts/compose.py`): nobody owns the rights.
- **Sound effects:** from Pixabay (no attribution required), in `.claude/skills/media-use/audio/assets/sfx/`.
- Mixed to ≈ −14 LUFS. Claude measures it with `ebur128` but **can't listen**: check the result yourself.

### Phone template

`npm run new -- <name>` copies `templates/phone-reel` (hook, a demo on a phone with real screenshots of
your product, closing with price). `npm run capture -- captures/<config>.json --dest reels/<name>/assets/screenshots`
takes the screenshots with Playwright (steps: `go`, `wait`, `click`, `text`, `hide`, `shot`; see
`captures/example.json`).

---

## Your brand

`brand/<name>/brand.json` is all the list reels need:

```json
{ "name": "Your Brand", "url": "yourbrand.com", "logo": "logo.png", "button": "Learn more",
  "font": { "family": "Inter", "file": "fonts/Inter.woff2" }, "icons": "fonts/MaterialSymbolsRounded.woff2" }
```

plus `brand.css` (color tokens, for hand-made reels and for Claude) and the font files. Easiest: ask Claude
**"Adapt the project to my brand: *name*, site *url*, colors *…*, font *…*"**, and add your own rules
(prices, tone, what never to show) at the end of `CLAUDE.md`.

---

## Structure

```
CLAUDE.md                 instructions for Claude (workflow, rules, standard request)
.claude/skills/           skills: hyperframes, gsap-*, media-use, real-media…
scripts/                  list-reel · media · voice · compose.py · music · capture · new · sheet · videos · hf
brand/example/            neutral example brand (Inter, Material Symbols, placeholder logo)
templates/phone-reel/     phone template with placeholder screenshots
captures/                 screenshot configs for npm run capture
reels/<name>/             each reel: list.json, SCRIPT.md, assets/, compositions/ (renders/ not versioned)
videos/                   finished MP4s, one per reel (not versioned)
```

## Rules Claude follows (summary of `CLAUDE.md`)

- **Frame 0 = thumbnail**; hook ≤ 3.5 s; a visible change every 2–4 s.
- Text inside the TikTok/Reels **safe zone**, **minimum font size 28 px**.
- **Every figure has a confirmed source** (official sites or reputable media); simulations are labeled
  as such; news is dated.
- Only **footage licensed for commercial use**, with its credit.
- HyperFrames telemetry off; no paid APIs.

## Licenses

- Code in this repo: [MIT](LICENSE).
- Third-party skills in `.claude/skills/`: HyperFrames ([Apache-2.0](https://github.com/heygen-com/hyperframes))
  and GSAP skills ([MIT](https://github.com/greensock/gsap-skills)). GSAP is free for commercial use.
- Fonts: Inter (SIL Open Font License); Material Symbols (Apache-2.0).
- Photos and videos your reels download: each one's license is in the reel's `assets/media/CREDITS.md`
  (CC BY and CC BY-SA require credit; CC BY-SA also share-alike).
- edge-tts uses an unofficial Microsoft endpoint: fine for drafts and organic posts; for paid ads use
  `azure` or `elevenlabs`.
