/* Shared plumbing for the render scripts: where things live, how Chrome
   is started, and how frames are handed to ffmpeg. */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const WORK = path.join(ROOT, 'work');
const OUT = path.join(ROOT, 'out');
const GAME = path.resolve(ROOT, '..', 'munyu.html');
const FFMPEG = require('ffmpeg-static');

const FPS = 30;
const OUT_W = 1920, OUT_H = 1080;

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium'
].filter(Boolean);

function chromePath() {
  for (const p of CHROME_CANDIDATES) if (fs.existsSync(p)) return p;
  throw new Error('Chrome not found - set CHROME_PATH');
}

function ensureDir(d) { fs.mkdirSync(d, { recursive: true }); return d; }

async function launch() {
  return puppeteer.launch({
    executablePath: chromePath(),
    headless: process.env.HEADLESS === 'shell' ? 'shell' : true,
    args: [
      '--lang=ja-JP',
      '--allow-file-access-from-files',
      '--autoplay-policy=no-user-gesture-required',
      '--force-color-profile=srgb',
      '--hide-scrollbars',
      ...(process.env.CHROME_FLAGS ? process.env.CHROME_FLAGS.split(' ') : []),
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows'
    ]
  });
}

function fileUrl(p) { return 'file:///' + p.replace(/\\/g, '/'); }

/* An ffmpeg process that turns a stream of PNG frames into a clip. The
   clip is kept at very high quality - it is only an intermediate. */
function frameSink(outFile, codec) {
  ensureDir(path.dirname(outFile));
  const ff = spawn(FFMPEG, [
    '-y', '-loglevel', 'error',
    '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', codec || 'png', '-i', '-',
    '-vf', `scale=${OUT_W}:${OUT_H}:flags=lanczos,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '10',
    '-r', String(FPS), outFile
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res, rej) => {
    ff.on('error', rej);
    ff.on('close', (code) => (code === 0 ? res() : rej(new Error('ffmpeg exited ' + code))));
  });
  return {
    async write(buf) {
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    },
    async end() { ff.stdin.end(); await done; }
  };
}

function run(bin, args) {
  return new Promise((res, rej) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'inherit', 'inherit'] });
    p.on('error', rej);
    p.on('close', (code) => (code === 0 ? res() : rej(new Error(path.basename(bin) + ' exited ' + code))));
  });
}

function probeDuration(file) {
  return new Promise((res, rej) => {
    const p = spawn(FFMPEG, ['-i', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', () => {
      const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(err);
      if (!m) return rej(new Error('no duration for ' + file));
      res(+m[1] * 3600 + +m[2] * 60 + +m[3]);
    });
  });
}

module.exports = {
  ROOT, SRC, WORK, OUT, GAME, FFMPEG, FPS, OUT_W, OUT_H,
  launch, fileUrl, frameSink, run, ensureDir, probeDuration
};
