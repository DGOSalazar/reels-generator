#!/usr/bin/env node
/**
 * A reel's voiceover from reels/<reel>/voiceover.json.
 *   npm run voice -- <reel> [--provider edge|elevenlabs|azure] [--voice <id>] [--force]
 *
 * voiceover.json:
 *   { "provider": "edge", "voice": "en-US-GuyNeural", "speed": "+6%", "lang": "en-US",
 *     "lines": [ { "id": "v1", "start": 0.3, "text": "Does your business live on WhatsApp?" }, … ] }
 *
 * Providers (most natural to cheapest):
 *   elevenlabs  ELEVENLABS_API_KEY; "voice" = voice_id; model eleven_multilingual_v2 (or "model" in the file).
 *   azure       AZURE_SPEECH_KEY + AZURE_SPEECH_REGION; "voice" = en-US-AriaNeural, es-MX-JorgeNeural…
 *               The official (commercially licensed) route to the same voices as edge.
 *   edge        Free, no account (edge-tts package in .venv). Unofficial Microsoft endpoint:
 *               fine for drafts; for paid ads, generate the final version with azure or elevenlabs.
 *
 * Writes assets/voice/<id>.mp3 (silence trimmed, -16 LUFS), warns if a line overlaps the next one or
 * runs past the reel, and prints the <audio> tags to paste into index.html. Lines whose text, voice,
 * speed and provider didn't change are not generated again (--force to redo them all).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, env } from './env.mjs';

const args = process.argv.slice(2);
const reel = args.find((a) => !a.startsWith('--'));
const opt = (k) => { const i = args.indexOf(k); return i === -1 ? undefined : args[i + 1]; };
if (!reel) { console.error('Usage: npm run voice -- <reel> [--provider edge|elevenlabs|azure] [--voice <id>] [--force]'); process.exit(1); }

const dir = join(ROOT, 'reels', reel);
const vo = JSON.parse(readFileSync(join(dir, 'voiceover.json'), 'utf8'));
const provider = opt('--provider') ?? vo.provider ?? 'edge';
const voice = opt('--voice') ?? vo.voice;
const lang = vo.lang ?? (voice.match(/^[a-z]{2}-[A-Z]{2}/)?.[0] ?? 'en-US');
const outDir = join(dir, 'assets', 'voice');
mkdirSync(outDir, { recursive: true });

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function generate(text, file) {
  if (provider === 'edge') {
    const py = join(ROOT, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
    if (!existsSync(py)) throw new Error('Missing the Python environment: python -m venv .venv, then install edge-tts numpy with its pip (see README)');
    const r = spawnSync(py, ['-m', 'edge_tts', '--voice', voice, `--rate=${vo.speed ?? '+0%'}`, `--pitch=${vo.pitch ?? '+0Hz'}`,
      '--text', text, '--write-media', file], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr);
    return;
  }
  let res;
  if (provider === 'elevenlabs') {
    if (!process.env.ELEVENLABS_API_KEY) throw new Error('ELEVENLABS_API_KEY is not set in the environment');
    res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, model_id: vo.model ?? 'eleven_multilingual_v2', language_code: lang.slice(0, 2),
        voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.35, speed: vo.elevenlabsSpeed ?? 1.05 } }),
    });
  } else if (provider === 'azure') {
    const { AZURE_SPEECH_KEY: key, AZURE_SPEECH_REGION: region } = process.env;
    if (!key || !region) throw new Error('AZURE_SPEECH_KEY and AZURE_SPEECH_REGION are not set in the environment');
    const ssml = `<speak version='1.0' xml:lang='${lang}' xmlns='http://www.w3.org/2001/10/synthesis' xmlns:mstts='https://www.w3.org/2001/mstts'>` +
      `<voice name='${voice}'><prosody rate='${vo.speed ?? '+0%'}'>${xml(text)}</prosody></voice></speak>`;
    res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: { 'Ocp-Apim-Subscription-Key': key, 'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-48khz-192kbitrate-mono-mp3', 'User-Agent': 'reels-generator' },
      body: ssml,
    });
  } else throw new Error(`Unknown provider: ${provider}`);
  if (!res.ok) throw new Error(`${provider} answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

const probeDur = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { env }).toString());
const reelDur = !existsSync(join(dir, 'index.html')) ? Infinity : Number((readFileSync(join(dir, 'index.html'), 'utf8').match(/data-composition-id="main"[^>]*data-duration="([\d.]+)"/) ?? [])[1] ?? Infinity);

// Cache: what was generated last time (same text and settings → reuse the file).
const tracksPath = join(outDir, 'tracks.json');
const prev = existsSync(tracksPath) ? JSON.parse(readFileSync(tracksPath, 'utf8')) : null;
const sameSettings = prev && prev.provider === provider && prev.voice === voice && (prev.speed ?? null) === (vo.speed ?? null) && (prev.pitch ?? null) === (vo.pitch ?? null);
const force = args.includes('--force');

const tracks = [];
for (const l of vo.lines) {
  const file = join(outDir, `${l.id}.mp3`);
  const old = sameSettings && prev.tracks.find((p) => p.id === l.id && p.text === l.text);
  if (old && !force && existsSync(file)) { tracks.push({ ...l, duration: old.duration }); continue; }
  const raw = file.replace(/\.mp3$/, '.raw.mp3');
  await generate(l.text, raw);
  // No silence at the start or end: that way "start" is when the voice really begins.
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-af',
    'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-16:TP=-1.5:LRA=7,apad=pad_dur=0.08',
    '-ar', '44100', '-b:a', '192k', file], { env });
  rmSync(raw);
  tracks.push({ ...l, duration: Math.round(probeDur(file) * 100) / 100 });
}
let ok = true;
tracks.forEach((p, i) => {
  const end = p.start + p.duration, next = tracks[i + 1];
  const note = next && end > next.start - 0.1 ? `  ⚠ overlaps ${next.id} (${next.start}s)` : end > reelDur ? '  ⚠ runs past the end of the reel' : '';
  if (note) ok = false;
  console.log(`🗣  ${p.id}  ${p.start.toFixed(2)}–${end.toFixed(2)} s  "${p.text}"${note}`);
});
writeFileSync(tracksPath, JSON.stringify({ provider, voice, speed: vo.speed ?? null, pitch: vo.pitch ?? null, tracks }, null, 2) + '\n');
console.log(`\n<!-- Voice (${provider} · ${voice}) — npm run voice -- ${reel} -->`);
tracks.forEach((p, i) => console.log(`<audio id="voice-${p.id}" class="clip" src="assets/voice/${p.id}.mp3" data-start="${p.start}" data-duration="${p.duration}" data-volume="1" data-track-index="${6 + (i % 2)}"></audio>`));
if (!ok) process.exitCode = 2;
