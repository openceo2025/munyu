/* Renders the hand-animated parts (intro.html, outro.html) frame by
   frame into clips, and notes their length and sound cues.
     node src/render-anim.js [intro] [outro] */
const fs = require('fs');
const path = require('path');
const L = require('./lib');

async function renderPage(browser, name) {
  const page = await browser.newPage();
  await page.setViewport({ width: L.OUT_W, height: L.OUT_H, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log(`[${name} error]`, e.message));
  await page.goto(L.fileUrl(path.join(L.SRC, name + '.html')) + '#capture', { waitUntil: 'load' });
  await page.evaluate(() => window.ready);
  const info = await page.evaluate(() => ({ dur: window.DUR, sfx: window.SFX }));
  const frames = Math.round(info.dur * L.FPS);
  const file = path.join(L.ensureDir(path.join(L.WORK, 'clips')), name + '.mp4');
  const sink = L.frameSink(file, 'png');
  for (let f = 0; f < frames; f++) {
    await page.evaluate((t) => window.renderAt(t), f / L.FPS);
    await sink.write(await page.screenshot({ type: 'png', optimizeForSpeed: true }));
  }
  await sink.end();
  await page.close();
  console.log(`${name}: ${frames} frames, ${(frames / L.FPS).toFixed(2)}s`);
  return { file, frames, dur: frames / L.FPS, sfx: info.sfx };
}

(async () => {
  const want = process.argv.slice(2);
  const names = want.length ? want : ['intro', 'outro'];
  const metaFile = path.join(L.WORK, 'anim.json');
  const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};
  const browser = await L.launch();
  try {
    for (const n of names) {
      meta[n] = await renderPage(browser, n);
      fs.writeFileSync(metaFile, JSON.stringify(meta, null, 1));
    }
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
