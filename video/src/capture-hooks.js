/* Injected into the game page before any of its own code runs.
   Time only moves when the renderer says so: performance.now, the
   animation frame and every timer run on a virtual clock, so each frame
   is simulated at exactly 60 Hz however slowly it is captured. Random
   numbers are seeded, so every take plays out the same way. */
(() => {
  'use strict';
  let now = 0;

  performance.now = () => now;
  window.__clock = () => now / 1000;

  /* the browser's own frame, kept so the renderer can wait for the
     picture to actually be composited before it takes a screenshot */
  const realRaf = window.requestAnimationFrame.bind(window);
  window.__present = () => new Promise((res) => realRaf(() => realRaf(() => res(true))));

  let rafQ = [];
  window.requestAnimationFrame = (cb) => { rafQ.push(cb); return rafQ.length; };
  window.cancelAnimationFrame = () => {};

  const timers = [];
  let tid = 1;
  window.setTimeout = (fn, ms) => {
    const id = tid++;
    timers.push({ id, at: now + (+ms || 0), fn: typeof fn === 'function' ? fn : () => {} });
    return id;
  };
  window.clearTimeout = (id) => {
    const i = timers.findIndex((t) => t.id === id);
    if (i >= 0) timers.splice(i, 1);
  };
  window.setInterval = (fn, ms) => {
    const id = tid++;
    const arm = () => timers.push({ id, at: now + Math.max(1, +ms || 0), fn: () => { arm(); fn(); } });
    arm();
    return id;
  };
  window.clearInterval = (id) => {
    for (let i = timers.length - 1; i >= 0; i--) if (timers[i].id === id) timers.splice(i, 1);
  };

  let idleQ = [];
  window.requestIdleCallback = (cb) => { idleQ.push(cb); return idleQ.length; };
  window.cancelIdleCallback = () => {};

  /* one display refresh: timers that came due, one frame, then the
     idle gap the browser would have had */
  window.__step = (ms) => {
    now += ms;
    timers.sort((a, b) => a.at - b.at);
    while (timers.length && timers[0].at <= now) {
      const t = timers.shift();
      try { t.fn(); } catch (e) { console.error(e && e.stack || e); }
    }
    const q = rafQ; rafQ = [];
    for (const cb of q) cb(now);
    for (let g = 0; g < 60 && idleQ.length; g++) {
      const q2 = idleQ; idleQ = [];
      for (const cb of q2) cb({ timeRemaining: () => 50, didTimeout: false });
    }
  };

  let s = 20260924 >>> 0;
  Math.random = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /* the soundtrack is rendered separately, from the events logged here */
  window.AudioContext = undefined;
  window.webkitAudioContext = undefined;

  Object.defineProperty(navigator, 'languages', { get: () => ['ja-JP', 'ja'] });
  Object.defineProperty(navigator, 'language', { get: () => 'ja-JP' });

  /* synthetic pointers have no live pointer to capture */
  Element.prototype.setPointerCapture = function () {};
  Element.prototype.releasePointerCapture = function () {};
})();
