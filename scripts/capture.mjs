#!/usr/bin/env node
/**
 * Real screenshots of a website at phone size (390×820 at 2x → 780 px wide).
 *   npm run capture -- captures/<file>.json [--base http://localhost:3000] [--dest reels/<name>/assets/screenshots]
 *
 * The JSON is a list of steps run in order on a single tab:
 *   { "go": "/templates/birthday" }                      navigate (relative to --base)
 *   { "wait": 2500 }                                    ms
 *   { "click": { "role": "button", "name": "Get started" } }    or  { "click": "css selector" }
 *   { "text": { "in": ".card *", "find": "Real customer name", "put": "Alex Example" } }
 *   { "hide": ".note, .something-else" }                display:none on those elements
 *   { "shot": "screen-2" }                              screenshot of the visible screen
 *   { "shot": "screen-1", "full": true }               the whole page (to scroll through it)
 *
 * Always hides the site's floating buttons (chat widgets) and pauses <audio>.
 * Uses the local site by default: that way the screenshots come from the code you are about to publish.
 */
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ROOT } from './env.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const opt = (k, d) => { const i = args.indexOf(k); return i === -1 ? d : args[i + 1]; };
if (!file) { console.error('Usage: npm run capture -- captures/<file>.json [--base URL] [--dest folder] [--locale en-US]'); process.exit(1); }

const steps = JSON.parse(readFileSync(resolve(file), 'utf8'));
const BASE = opt('--base', 'http://localhost:3000');
const DEST = resolve(opt('--dest', join(ROOT, 'captures', 'output')));
mkdirSync(DEST, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: opt('--locale', 'en-US') });
const page = await ctx.newPage();

async function tidy() {
  await page.addStyleTag({ content: `[class*="whatsapp" i], [aria-label*="WhatsApp" i] { display: none !important; }` });
  await page.evaluate(() => {
    document.querySelectorAll('audio').forEach((a) => a.pause());
    for (const el of document.querySelectorAll('body *')) {
      const s = getComputedStyle(el);
      if (s.position !== 'fixed') continue;
      const r = el.getBoundingClientRect();
      // Floating buttons: fixed and small. Dialogs (large) stay.
      if (r.width < 200 && r.height < 200 && !el.closest('[role="dialog"]')) el.style.display = 'none';
    }
  });
}

for (const p of steps) {
  if (p.go) { await page.goto(new URL(p.go, BASE).href, { waitUntil: 'networkidle' }); await page.waitForTimeout(1500); }
  else if (p.wait) await page.waitForTimeout(p.wait);
  else if (p.click) {
    if (typeof p.click === 'string') await page.click(p.click);
    else await page.getByRole(p.click.role, { name: p.click.name }).click();
  } else if (p.hide) await page.addStyleTag({ content: `${p.hide} { display: none !important; }` });
  else if (p.text) {
    await page.evaluate(({ in: sel, find, put }) => {
      for (const el of document.querySelectorAll(sel)) {
        if (el.children.length === 0 && (el.textContent ?? '').includes(find)) el.textContent = put;
      }
    }, p.text);
  } else if (p.shot) {
    await tidy();
    const path = join(DEST, `${p.shot}.png`);
    await page.screenshot({ path, fullPage: !!p.full });
    console.log('📸', path);
  }
}
await browser.close();
