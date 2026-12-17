/* Preview single moments of an animated page without rendering it all:
     node src/stills.js intro 0.5 1.2 3.9
   writes work/stills/intro-0.50.png and so on, at half size. */
const path = require('path');
const L = require('./lib');

(async () => {
  const [name, ...times] = process.argv.slice(2);
  const scale = +(process.env.SCALE || 0.5);
  const dir = L.ensureDir(path.join(L.WORK, 'stills'));
  const browser = await L.launch();
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
  page.on('console', (m) => console.log('[page]', m.text()));
  page.on('pageerror', (e) => console.log('[page error]', e.message));
  await page.goto(L.fileUrl(path.join(L.SRC, name + '.html')) + '#capture', { waitUntil: 'load' });
  await page.evaluate(() => window.ready);
  for (const t of times) {
    await page.evaluate((tt) => window.renderAt(tt), +t);
    const file = path.join(dir, `${name}-${(+t).toFixed(2)}.png`);
    await page.screenshot({ path: file, clip: { x: 0, y: 0, width: 1920, height: 1080, scale } });
    console.log(file);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
