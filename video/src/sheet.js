/* Lay several stills out on one contact sheet for a quick look:
     node src/sheet.js out.png a.png b.png ... */
const path = require('path');
const L = require('./lib');

(async () => {
  const [out, ...files] = process.argv.slice(2);
  const cols = +(process.env.COLS || 4), cw = 480, ch = 270;
  const rows = Math.ceil(files.length / cols);
  const cells = files.map((f) => `
    <figure><img src="${L.fileUrl(path.resolve(f))}"><figcaption>${path.basename(f)}</figcaption></figure>`).join('');
  const html = `<!doctype html><style>
    body{margin:0;background:#222;display:grid;grid-template-columns:repeat(${cols},${cw}px);gap:0}
    figure{margin:0;position:relative;width:${cw}px;height:${ch}px}
    img{width:100%;height:100%;display:block}
    figcaption{position:absolute;left:4px;top:4px;font:12px sans-serif;color:#fff;background:rgba(0,0,0,.55);padding:1px 5px}
  </style>${cells}`;
  const browser = await L.launch();
  const page = await browser.newPage();
  await page.setViewport({ width: cols * cw, height: rows * ch, deviceScaleFactor: 1 });
  const tmp = path.join(L.ensureDir(L.WORK), '_sheet.html');
  require('fs').writeFileSync(tmp, html);
  await page.goto(L.fileUrl(tmp), { waitUntil: 'load' });
  await page.screenshot({ path: out });
  await browser.close();
  console.log(out);
})().catch((e) => { console.error(e); process.exit(1); });
