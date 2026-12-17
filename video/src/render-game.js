/* Records the real game.
     node src/render-game.js                 every take in director.js
     node src/render-game.js meadow eat      just these
     STILLS=1 node src/render-game.js eat    a few PNGs instead of clips

   The game is loaded untouched apart from one line that lets the
   director reach its internals, and the sound button hidden. Each take
   runs on a virtual clock (capture-hooks.js), so a frame is always
   exactly two 60 Hz steps of the simulation no matter how long the
   screenshot takes. */
const fs = require('fs');
const path = require('path');
const L = require('./lib');

/* the mountain, the snow and the one at the top are left out on purpose:
   they are the game's to reveal, not the trailer's */
const ORDER = ['meadow', 'eat', 'plant', 'river'];
const STEP_MS = 1000 / 60 + 1e-6;   /* the hair over keeps the game's accumulator from ever skipping */
const SUB = 60 / L.FPS;

function buildGamePage() {
  let html = fs.readFileSync(L.GAME, 'utf8');
  const hook = 'updateHud();\nrequestAnimationFrame(frame);';
  const at = html.lastIndexOf(hook);
  if (at < 0) throw new Error('could not find the start of the loop in munyu.html');
  const exportsJs = `
window.__m = {
  cells: cells, player: player, sleeper: sleeper, flowers: flowers, cam: cam,
  GAME: GAME, IN: IN, AU: AU, rings: rings, wrings: wrings, sparks: sparks,
  makeFlower: makeFlower, moveBody: moveBody, nearWater: nearWater,
  nearestWater: nearestWater, biomeAt: biomeAt, placeAt: placeAt,
  mountH: mountH, mtR: mtR, wrapX: wrapX, wrapY: wrapY, relX: relX, relY: relY,
  rivPoint: rivPoint, rivSpine: rivSpine, rivHalf: rivHalf, coastVal: coastVal,
  MT: MT, LAKE: LAKE, START: START, BANK: BANK, COAST: COAST,
  R_MIN: R_MIN, R_MAX: R_MAX, FUEL_MAX: FUEL_MAX, STEP: STEP,
  get W() { return W; }, get H() { return H; }
};
`;
  html = html.slice(0, at) + exportsJs + html.slice(at);
  html = html.replace('<style>', '<style>\n#snd{display:none!important}\n');
  const file = path.join(L.ensureDir(L.WORK), 'game.html');
  fs.writeFileSync(file, html);
  return file;
}

async function takeShot(browser, gameFile, name, opts) {
  const page = await browser.newPage();
  /* a touch closer than a laptop screen - about what a phone shows */
  await page.setViewport({ width: 1024, height: 576, deviceScaleFactor: 1.875 });
  page.on('console', (m) => { if (m.type() === 'error') console.log(`[${name}]`, m.text()); });
  page.on('pageerror', (e) => console.log(`[${name} error]`, e.message));
  await page.evaluateOnNewDocument(fs.readFileSync(path.join(L.SRC, 'capture-hooks.js'), 'utf8'));
  await page.evaluateOnNewDocument(fs.readFileSync(path.join(L.SRC, 'director.js'), 'utf8'));
  await page.goto(L.fileUrl(gameFile), { waitUntil: 'load' });
  await page.evaluate(async () => {
    await document.fonts.load('15px "Kiwi Maru"', 'そうげんすなちかわらみずうみのほとりゆきのしゃめんいただきいわばふもと');
    await document.fonts.ready;
  });

  const warm = await page.evaluate((name) => {
    const m = window.__m;
    window.__sfx = [];
    m.AU.sfx = (n) => { window.__sfx.push({ t: window.__clock(), name: n }); };
    window.SHOTS[name].setup(m);
    return window.SHOTS[name].warm || 1;
  }, name);

  /* let it settle - membranes, the camera, the tiles about the view */
  await page.evaluate((name, n, dt) => {
    const s = window.SHOTS[name];
    for (let i = 0; i < n; i++) { s.act(window.__m, -(n - i) / 60); window.__step(dt); }
    window.__sfx.length = 0;
  }, name, Math.round(warm * 60), STEP_MS);

  const segs = [];
  let seg = null, frame = 0, stillN = 0;
  const maxFrames = 60 * L.FPS;
  while (frame < maxFrames) {
    const r = await page.evaluate((name, frame, sub, dt, fps) => {
      const s = window.SHOTS[name], m = window.__m;
      let res = null;
      const t0 = window.__clock();
      for (let k = 0; k < sub; k++) {
        const out = s.act(m, (frame * sub + k) / 60);
        if (k === 0) res = out;
        window.__step(dt);
      }
      const ev = window.__sfx.splice(0);
      const img = res.rec ? window.__grab(0.95).slice(23) : null;
      /* does any of the mountain show in this frame? */
      let mt = false;
      if (res.rec) {
        for (let gx = -0.55; gx <= 0.55 && !mt; gx += 0.1) {
          for (let gy = -0.55; gy <= 0.55 && !mt; gy += 0.1) {
            if (m.mountH(m.wrapX(m.cam.x + gx * m.W), m.wrapY(m.cam.y + gy * m.H)) > 0) mt = true;
          }
        }
      }
      return { rec: res.rec, done: res.done, t0, t1: window.__clock(), ev, alt: m.AU.alt, img, mt };
    }, name, frame, SUB, STEP_MS, L.FPS);
    frame++;

    if (r.rec) {
      if (!seg) {
        const idx = segs.length + 1;
        seg = { name: `${name}-${idx}`, file: path.join(L.WORK, 'clips', `${name}-${idx}.mp4`), frames: 0, alt: [], sfx: [] };
        if (!opts.stills) seg.sink = L.frameSink(seg.file, 'mjpeg');
        segs.push(seg);
      }
      for (const e of r.ev) seg.sfx.push({ t: seg.frames / L.FPS, name: e.name });
      if (r.mt) seg.mountain = (seg.mountain || 0) + 1;
      seg.alt.push(+r.alt.toFixed(4));
      if (opts.stills) {
        if (seg.frames % opts.stills === 0) {
          const f = path.join(L.ensureDir(path.join(L.WORK, 'stills')), `${seg.name}-${String(seg.frames).padStart(3, '0')}.jpg`);
          fs.writeFileSync(f, Buffer.from(r.img, 'base64'));
          stillN++;
        }
      } else {
        await seg.sink.write(Buffer.from(r.img, 'base64'));
      }
      seg.frames++;
    } else if (seg) {
      if (seg.sink) await seg.sink.end();
      seg = null;
    }
    if (r.done) break;
  }
  if (seg && seg.sink) await seg.sink.end();
  await page.close();
  for (const s of segs) {
    delete s.sink;
    if (s.mountain) console.log(`  WARNING: ${s.name} shows the mountain in ${s.mountain} frame(s)`);
  }
  console.log(`${name}: ${segs.map((s) => `${s.name} ${(s.frames / L.FPS).toFixed(2)}s`).join(', ')}${opts.stills ? ` (${stillN} stills)` : ''}`);
  return segs;
}

(async () => {
  const want = process.argv.slice(2);
  const shots = want.length ? want : ORDER;
  const stills = process.env.STILLS ? +process.env.STILLS || 15 : 0;
  const gameFile = buildGamePage();
  L.ensureDir(path.join(L.WORK, 'clips'));
  const browser = await L.launch();
  const metaFile = path.join(L.WORK, 'game.json');
  const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};
  try {
    for (const name of shots) {
      const t0 = Date.now();
      const segs = await takeShot(browser, gameFile, name, { stills });
      if (!stills) {
        meta[name] = segs;
        fs.writeFileSync(metaFile, JSON.stringify(meta, null, 1));
      }
      console.log(`  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    }
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
