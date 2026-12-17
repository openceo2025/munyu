/* Cuts the film together and scores it.
     node src/assemble.js
   Needs the clips from render-anim.js and render-game.js. Writes
   out/munyu-promo.mp4 (1920x1080, 30 fps, H.264 + AAC) and a poster. */
const fs = require('fs');
const path = require('path');
const L = require('./lib');

/* the edit: each clip, and how it arrives */
const EDIT = [
  { clip: 'intro' },
  { clip: 'meadow-1', tr: 'circleopen', d: 0.6 },
  { clip: 'eat-1', tr: 'fade', d: 0.45 },
  { clip: 'plant-1', tr: 'fade', d: 0.45 },
  { clip: 'plant-2', tr: 'fade', d: 0.5 },
  { clip: 'plant-3', tr: 'fade', d: 0.5 },
  { clip: 'river-1', tr: 'fade', d: 0.45 },
  { clip: 'outro', tr: 'fadewhite', d: 0.9 }
];

function loadClips() {
  const anim = JSON.parse(fs.readFileSync(path.join(L.WORK, 'anim.json'), 'utf8'));
  const game = JSON.parse(fs.readFileSync(path.join(L.WORK, 'game.json'), 'utf8'));
  const byName = {};
  for (const k of Object.keys(anim)) byName[k] = { ...anim[k], kind: 'anim', alt: null };
  for (const k of Object.keys(game)) {
    for (const s of game[k]) byName[s.name] = { file: s.file, frames: s.frames, dur: s.frames / L.FPS, sfx: s.sfx, alt: s.alt, kind: 'game' };
  }
  return byName;
}

async function renderAudio(spec, file) {
  const browser = await L.launch();
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.log('[music error]', e.message));
    await page.goto(L.fileUrl(path.join(L.SRC, 'music.html')), { waitUntil: 'load' });
    const r = await page.evaluate((s) => window.renderMusic(s), spec);
    fs.writeFileSync(file, Buffer.from(r.wav, 'base64'));
    console.log(`audio: peak ${r.peak.toFixed(3)}, gain ${r.gain.toFixed(2)}`);
  } finally {
    await browser.close();
  }
}

(async () => {
  const clips = loadClips();
  L.ensureDir(L.OUT);

  /* ---- where everything lands on the finished timeline ---- */
  let len = 0;
  const placed = EDIT.map((e, i) => {
    const c = clips[e.clip];
    if (!c) throw new Error('missing clip ' + e.clip + ' - render it first');
    const at = i === 0 ? 0 : len - e.d;
    len = at + c.dur;
    return { ...e, ...c, at };
  });
  const total = len;
  console.log(placed.map((p) => `${p.clip.padEnd(9)} at ${p.at.toFixed(2)}s  (${p.dur.toFixed(2)}s)`).join('\n'));
  console.log(`total ${total.toFixed(2)}s`);

  /* ---- picture ---- */
  const args = ['-y', '-loglevel', 'error'];
  for (const p of placed) args.push('-i', p.file);
  const f = [];
  placed.forEach((p, i) => f.push(`[${i}:v]settb=AVTB,fps=${L.FPS},format=yuv420p,setsar=1[v${i}]`));
  let prev = 'v0';
  for (let i = 1; i < placed.length; i++) {
    const p = placed[i], outLbl = i === placed.length - 1 ? 'vout' : `x${i}`;
    f.push(`[${prev}][v${i}]xfade=transition=${p.tr}:duration=${p.d}:offset=${p.at.toFixed(4)}[${outLbl}]`);
    prev = outLbl;
  }
  const video = path.join(L.WORK, 'video.mp4');
  args.push('-filter_complex', f.join(';'), '-map', '[vout]',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(L.FPS), video);
  console.log('encoding picture...');
  await L.run(L.FFMPEG, args);

  /* ---- sound ---- */
  const events = [];
  const alt = [[0, 0]];
  placed.forEach((p, i) => {
    const next = placed[i + 1];
    const until = next ? next.at : Infinity;
    for (const e of p.sfx || []) {
      const t = p.at + e.t;
      if (p.kind === 'game' && t > until + 0.2) continue;       /* already faded out */
      events.push({ t, name: e.name, arg: e.arg });
    }
    if (p.alt) {
      const from = i > 0 ? p.at : 0;
      p.alt.forEach((v, k) => {
        const t = p.at + k / L.FPS;
        if (t >= from && t < until) alt.push([t, v]);
      });
    } else {
      alt.push([p.at + (i ? p.d : 0), 0], [Math.min(until, p.at + p.dur), 0]);
    }
  });
  alt.sort((a, b) => a[0] - b[0]);
  events.sort((a, b) => a.t - b.t);
  const introEnd = placed[1].at, outroAt = placed[placed.length - 1].at;
  const density = [[0, 1], [introEnd, 1], [introEnd + 1.2, 0.72], [outroAt, 0.72], [outroAt + 0.8, 1]];
  const spec = { dur: total, bpm: 84, seed: 20260924, events, alt, density, fadeIn: 0.2, fadeOut: 1.6 };
  fs.writeFileSync(path.join(L.WORK, 'audio-spec.json'), JSON.stringify(spec, null, 1));
  const wav = path.join(L.WORK, 'audio.wav');
  console.log(`scoring ${events.length} cues...`);
  await renderAudio(spec, wav);

  /* ---- together ---- */
  const outFile = path.join(L.OUT, 'munyu-promo.mp4');
  await L.run(L.FFMPEG, ['-y', '-loglevel', 'error', '-i', video, '-i', wav,
    '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
    '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k',
    '-shortest', '-movflags', '+faststart', outFile]);

  /* a poster: the end card with the name on it */
  const poster = path.join(L.OUT, 'munyu-promo-poster.jpg');
  await L.run(L.FFMPEG, ['-y', '-loglevel', 'error', '-ss', (outroAt + 4.6).toFixed(2), '-i', outFile,
    '-frames:v', '1', '-q:v', '2', poster]);

  console.log(`\n${outFile}\n${poster}\nduration ${(await L.probeDuration(outFile)).toFixed(2)}s`);
})().catch((e) => { console.error(e); process.exit(1); });
