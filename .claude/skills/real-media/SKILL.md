---
name: real-media
description: Find, pick and add REAL, freely licensed photos and videos (Wikimedia Commons, Openverse, and Pexels/Pixabay with a key) to this project's reels, with their credit on screen and in CREDITS.md. Use when a reel looks empty, when the voiceover should be illustrated with real images or footage, or when building any list reel (news, facts, tips).
---

# Real photos and videos in the reels

Tool: `scripts/media.mjs` (CLI and library). `scripts/list-reel.mjs` uses it for the `media` field of every
item in `list.json`. Nothing is AI-generated: these are photos and videos that exist, with a license.

## Workflow

1. **One query per card, in English** (there are far more results) and concrete: the object or place the
   voice talks about, not the concept. "Apollo guidance computer DSKY", not "memory".
   ```bash
   npm run media -- search "data center server racks"            # photos
   npm run media -- search "Apollo 11 launch" --type video       # videos
   ```
   Prints the numbered candidates (provider, size, license, author) and builds a thumbnail sheet at
   `.cache/media/<query>.png`. **Look at the sheet with Read** and pick by eye; never pick blind.
2. **Videos: choose the second.** Commons videos are often long and have people talking to camera.
   ```bash
   npm run media -- samples "data center" --pick 2
   ```
   Gives 12 frames with their second. Choose a stretch of pure imagery (B-roll): no presenters, titles,
   credits or black frames. The clip lasts as long as the scene; black bars are cropped automatically.
3. **Put it in `list.json`** inside the item:
   ```json
   "media": { "search": "data center", "type": "video", "pick": 2, "from": 518 }
   "media": { "search": "Nokia mobile phone 1990s", "pick": 1, "focus": "50% 40%" }
   ```
   `focus` is the `object-position` (which part of the photo stays in the 780×470 crop).
   **More images:** `media` can be a list (up to 4): they share the card's time with a crossfade and a zoom in
   alternating directions, each with its credit. Two per card is a good pace.
   **Hook background:** `"hook": { …, "media": { "search": "galaxy", "type": "video", "pick": 1 } }` puts a
   full-screen photo or video behind the headline, under a veil in the theme's color.
   Your own file or one already chosen: `{ "url": "https://…", "author": "…", "license": "…", "page": "…" }`.
4. `npm run list -- <reel>` downloads everything to `assets/media/item<N>.jpg|mp4` (+ `item<N>.jpg` as the
   video's frame for the hook) and records `credits.json` and `CREDITS.md`. If nothing changed, it doesn't
   search or download again: **media is versioned in git** so the reel rebuilds identically even if search
   results change. Media the reel no longer uses is removed from the folder and the credits.
5. Check with `npm run check` and the render's sheet; open one full-size frame of every media item.

## What the design does with the media

- Card: a 780×470 panel at the top with a slow continuous zoom (Ken Burns; on video, a gentle zoom), the number
  on a badge, and at the foot of the panel "Source: …" and "Photo/Video: author · license". Below it the pill,
  headline and detail at 630 px wide (below y≈840 TikTok covers the right side from x 780).
- Hook: if every item has media, the icon tiles become thumbnails of the photos.
- The `<video>` is `muted` and times itself (`class="clip"`, `data-start`, `data-duration`); the animation
  goes on its container. Never `play()` or seek.

## Licenses (non-negotiable: these reels are advertising)

- Only: public domain, CC0, CC BY, CC BY-SA, the Pexels License, the Pixabay License. The script already
  discards NC and ND; don't force it with a manual `url` to sneak in something with another license.
- CC BY and CC BY-SA **require attribution**: the credit appears on screen and `assets/media/CREDITS.md`
  must also be pasted into the post description.
- Logos and brands (ChatGPT, WhatsApp, Instagram) in a photo can *illustrate news about that brand*, never
  suggest that the brand endorses the user's business.
- Recognizable people: avoid them as the main subject (image rights). Prefer hands, objects, places.
- Never press photos or screenshots of news sites: they are copyrighted even if they show up on Google.

## Providers and keys

| Provider | Key | Good for |
|---|---|---|
| Wikimedia Commons | no | history, science, NASA (public domain), museum objects, B-roll videos |
| Openverse | no | CC photos from Flickr; products, places, hands holding phones |
| Pexels | `PEXELS_API_KEY` | modern quality stock, **vertical videos**, people working |
| Pixabay | `PIXABAY_API_KEY` | same as Pexels |

It works without keys, but "lifestyle" stock (businesses, people with phones, modern video) is much better
with Pexels: free key at pexels.com/api. The user sets it as an environment variable, never in a repo file.
With a key, `--provider auto` tries it first.

## Pitfalls

- Commons answers **429** to bursts: the script waits and retries. Don't run searches or `samples` in
  parallel; a batch of ~10 searches can take several minutes: run it in the background. ffmpeg reading
  ranges straight from upload.wikimedia.org gets 429 constantly: that's why videos are downloaded **whole**
  to `.cache/media/` (with waits) and trimmed locally.
- A search that half-failed is not cached (`.cache/media/`); a successful one is, and the same query always
  gives the same list while the cache exists. Delete the `.json` to refresh it.
- Long author names are cut with "…" on screen; the full name stays in `CREDITS.md`.
