/* ==================================================================
   Shared drawing for the animated parts of the promo.
   Everything here copies the game's own look - the cel-shaded jelly
   body, dot eyes, cheeks and highlight - so the hand-animated opening
   and the real gameplay read as one world.
   All motion is a pure function of time, so any frame can be drawn
   on its own and the render is exactly repeatable.
   ================================================================== */
(function (root) {
  'use strict';

  var TAU = Math.PI * 2;
  var W = 1920, H = 1080;

  var C = {
    cream: '#fdf7ea',
    skyTop: '#fffaf0',
    skyLow: '#eef5dc',
    grass: '#a6d275',
    grassLit: '#c6e59a',
    grassDim: '#86bd60',
    tuft: 'rgba(96,158,66,.55)',
    sand: '#f2e0b4',
    water: '#6fcbd6',
    shallow: '#a6e4dd',
    deep: '#4b9fbe',
    ink: '#46603a',
    inkSoft: 'rgba(74,93,63,.62)',
    pill: 'rgba(255,253,246,.9)',
    flowers: ['#ffffff', '#ffe6f0', '#fff3b8', '#ffd9e6', '#e9f1ff'],
    cores: ['#ffcb54', '#ffb648', '#ffdd7c']
  };

  /* ---------- small maths ----------------------------------------- */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function inv(a, b, v) { return clamp((v - a) / (b - a), 0, 1); }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function easeOutBack(t, k) {
    t = clamp(t, 0, 1); k = k == null ? 1.7 : k;
    var u = t - 1; return 1 + (k + 1) * u * u * u + k * u * u;
  }
  function easeInCubic(t) { t = clamp(t, 0, 1); return t * t * t; }
  function easeOutCubic(t) { t = clamp(t, 0, 1); var u = 1 - t; return 1 - u * u * u; }
  /* a damped spring that has been kicked at t=0: 0 -> 0 with wobbles */
  function spring(t, freq, damp) {
    if (t <= 0) return 0;
    return Math.sin(t * freq * TAU) * Math.exp(-t * damp);
  }
  function hsla(h, s, l, a) { return 'hsla(' + h + ',' + s + '%,' + l + '%,' + a + ')'; }

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- the ground everything stands on --------------------- */
  function groundY(x, lift) {
    return 772 - (lift || 0) + 24 * Math.sin(x * 0.0036 + 0.6) + 12 * Math.sin(x * 0.0105 + 2.1);
  }

  var TUFTS = (function () {
    var r = rng(4242), out = [];
    for (var i = 0; i < 150; i++) {
      out.push({ x: r() * W, h: 12 + r() * 20, ph: r() * TAU, lean: r() * 2 - 1, dx: r() * 60 });
    }
    return out;
  })();
  var MOTES = (function () {
    var r = rng(777), out = [];
    for (var i = 0; i < 46; i++) {
      out.push({ x: r() * W, y: r() * H * 0.8, r: 2 + r() * 4, a: 0.35 + r() * 0.5,
                 vx: -8 + r() * 16, f: 0.2 + r() * 0.5, ph: r() * TAU });
    }
    return out;
  })();
  var BOKEH = (function () {
    var r = rng(99), out = [];
    for (var i = 0; i < 9; i++) out.push({ x: r() * W, y: r() * H * 0.6, r: 90 + r() * 170, a: 0.5 + r() * 0.5 });
    return out;
  })();

  var CLOUDS = (function () {
    var r = rng(2024), out = [];
    for (var i = 0; i < 5; i++) {
      var puffs = [], n = 4 + ((r() * 3) | 0);
      for (var k = 0; k < n; k++) puffs.push({ dx: (k - (n - 1) / 2) * 46 + r() * 16, dy: -r() * 38 * Math.sin(Math.PI * (k + 0.5) / n), r: 34 + r() * 26 });
      out.push({ x: r() * (W + 500), y: 90 + r() * 260, s: 0.7 + r() * 0.7, v: 6 + r() * 10, puffs: puffs });
    }
    return out;
  })();

  function drawCloud(ctx, c, x, y, cool) {
    var i, p;
    ctx.fillStyle = cool ? 'rgba(206,220,232,.9)' : 'rgba(232,236,222,.95)';
    for (i = 0; i < c.puffs.length; i++) {
      p = c.puffs[i];
      ctx.beginPath(); ctx.arc(x + p.dx * c.s, y + p.dy * c.s + 7, p.r * c.s, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = cool ? 'rgba(246,250,252,.96)' : 'rgba(255,255,252,.97)';
    for (i = 0; i < c.puffs.length; i++) {
      p = c.puffs[i];
      ctx.beginPath(); ctx.arc(x + p.dx * c.s, y + p.dy * c.s, p.r * c.s, 0, TAU); ctx.fill();
    }
  }

  function drawSky(ctx, t, cool, noHills) {
    cool = cool || 0;
    var g = ctx.createLinearGradient(0, 0, 0, 800);
    g.addColorStop(0, mix('#d9eef2', '#d6e4ee', cool));
    g.addColorStop(0.55, mix('#f3f6e8', '#e8eff4', cool));
    g.addColorStop(1, mix('#fbf6e2', '#eef3f5', cool));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    /* the afternoon sun, upper left, like the game's own light */
    var sg = ctx.createRadialGradient(W * 0.16, -80, 0, W * 0.16, -80, 900);
    sg.addColorStop(0, cool ? 'rgba(255,255,255,.5)' : 'rgba(255,248,214,.75)');
    sg.addColorStop(1, 'rgba(255,248,214,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, W, H);
    for (var ci = 0; ci < CLOUDS.length; ci++) {
      var c = CLOUDS[ci];
      var cx = ((c.x + t * c.v) % (W + 500)) - 250;
      drawCloud(ctx, c, cx, c.y + Math.sin(t * 0.3 + ci) * 4, cool);
    }
    if (!noHills) {
      /* a far line of hills, paler for the distance */
      ctx.fillStyle = cool ? '#d3e3dc' : '#cfe4ae';
      ctx.beginPath();
      ctx.moveTo(-20, H);
      for (var x = -20; x <= W + 20; x += 16) {
        ctx.lineTo(x, 640 + 36 * Math.sin(x * 0.0024 + 2.2) + 22 * Math.sin(x * 0.0071 + 0.4));
      }
      ctx.lineTo(W + 20, H);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = cool ? 'rgba(236,244,246,.35)' : 'rgba(255,255,240,.35)';
      ctx.fillRect(0, 560, W, 260);
    }
    for (var i = 0; i < BOKEH.length; i++) {
      var b = BOKEH[i];
      var x = b.x + Math.sin(t * 0.2 + i) * 20, y = b.y + Math.cos(t * 0.17 + i) * 14;
      var rg = ctx.createRadialGradient(x, y, 0, x, y, b.r);
      rg.addColorStop(0, 'rgba(255,253,236,' + 0.34 * b.a + ')');
      rg.addColorStop(1, 'rgba(255,253,236,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(x, y, b.r, 0, TAU); ctx.fill();
    }
  }

  function drawGround(ctx, t, lift, pal) {
    pal = pal || C;
    var p = new Path2D();
    p.moveTo(-20, H + 20);
    for (var x = -20; x <= W + 20; x += 12) p.lineTo(x, groundY(x, lift));
    p.lineTo(W + 20, H + 20);
    p.closePath();
    var g = ctx.createLinearGradient(0, 700 - (lift || 0), 0, H);
    g.addColorStop(0, pal.grassLit);
    g.addColorStop(0.35, pal.grass);
    g.addColorStop(1, pal.grassDim);
    ctx.fillStyle = g;
    ctx.fill(p);
    /* the lip of the hill catches the light */
    ctx.save();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,.32)';
    ctx.beginPath();
    for (x = -20; x <= W + 20; x += 12) {
      if (x === -20) ctx.moveTo(x, groundY(x, lift) + 2); else ctx.lineTo(x, groundY(x, lift) + 2);
    }
    ctx.stroke();
    ctx.restore();
    /* swaying tufts along the top */
    ctx.lineCap = 'round';
    ctx.strokeStyle = pal.tuft;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    for (var i = 0; i < TUFTS.length; i++) {
      var tf = TUFTS[i], gx = tf.x, gy = groundY(gx, lift) + 6 + (i % 3) * 7;
      var sw = Math.sin(t * 1.3 + tf.ph + gx * 0.004) * 5 + tf.lean * 3;
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx + sw * 0.3, gy - tf.h * 0.55, gx + sw, gy - tf.h);
    }
    ctx.stroke();
  }

  function drawMotes(ctx, t, alpha) {
    alpha = alpha == null ? 1 : alpha;
    for (var i = 0; i < MOTES.length; i++) {
      var m = MOTES[i];
      var x = ((m.x + t * m.vx) % W + W) % W;
      var y = ((m.y - t * 14 + Math.sin(t * m.f + m.ph) * 16) % (H * 0.85) + H * 0.85) % (H * 0.85);
      var g = ctx.createRadialGradient(x, y, 0, x, y, m.r * 3);
      g.addColorStop(0, 'rgba(255,250,214,' + m.a * 0.9 * alpha + ')');
      g.addColorStop(0.4, 'rgba(255,246,196,' + m.a * 0.3 * alpha + ')');
      g.addColorStop(1, 'rgba(255,246,196,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, m.r * 3, 0, TAU); ctx.fill();
    }
  }

  /* ---------- the creature ---------------------------------------- */
  /* A wobbly closed curve, flattened a little where it sits. */
  function bodyPath(cx, cy, R, sx, sy, t, ph, lead, dir) {
    var n = 72, pts = [], i;
    for (i = 0; i < n; i++) {
      var a = i / n * TAU;
      var r = R * (1 + 0.046 * Math.sin(3 * a + t * 0.9 + ph)
                     + 0.030 * Math.sin(5 * a - t * 1.3 + ph * 1.7)
                     + 0.036 * Math.sin(2 * a + t * 0.5 + ph * 0.6));
      var down = Math.sin(a);
      if (down > 0) r *= 1 - 0.1 * down * down * down;
      /* a pseudopod thrown out ahead, the back drawn in after it */
      if (lead) {
        var c = Math.cos(a - dir);
        r *= 1 + lead * (c > 0 ? c * c * c : -0.22 * c * c);
      }
      pts.push(cx + Math.cos(a) * r * sx, cy + Math.sin(a) * r * sy);
    }
    var p = new Path2D();
    p.moveTo(pts[0], pts[1]);
    for (i = 0; i < n; i++) {
      var i0 = ((i - 1 + n) % n) * 2, i1 = i * 2, i2 = ((i + 1) % n) * 2, i3 = ((i + 2) % n) * 2;
      p.bezierCurveTo(
        pts[i1] + (pts[i2] - pts[i0]) / 6, pts[i1 + 1] + (pts[i2 + 1] - pts[i0 + 1]) / 6,
        pts[i2] - (pts[i3] - pts[i1]) / 6, pts[i2 + 1] - (pts[i3 + 1] - pts[i1 + 1]) / 6,
        pts[i2], pts[i2 + 1]);
    }
    p.closePath();
    return p;
  }

  /*  o: x, y (centre), R, sx, sy, t, ph, hue,
        eyes: 'open' | 'happy' | 'sleep',  blink 0..1,
        look: [lx, ly] in -1..1,  blush 0..1,  grey 0..1,  shadow bool, alpha */
  function drawBlob(ctx, o) {
    var R = o.R, cx = o.x, cy = o.y, sx = o.sx || 1, sy = o.sy || 1;
    var t = o.t || 0, ph = o.ph || 0;
    var frost = 1 - (o.grey || 0);
    var h = lerp(212, o.hue == null ? 168 : o.hue, frost);
    var sk = 0.05 + 0.95 * frost, lk = lerp(0.84, 1, frost);
    var path = bodyPath(cx, cy, R, sx, sy, t, ph, o.lead || 0, o.dir || 0);

    ctx.save();
    if (o.alpha != null) ctx.globalAlpha = o.alpha;

    if (o.shadow !== false) {
      var sg = ctx.createRadialGradient(cx, cy + R * sy * 0.9, R * 0.1, cx, cy + R * sy * 0.9, R * 1.2 * sx);
      sg.addColorStop(0, 'rgba(70,104,52,.26)');
      sg.addColorStop(1, 'rgba(70,104,52,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(cx, cy + R * sy * 0.92, R * 1.15 * sx, R * 0.3, 0, 0, TAU);
      ctx.fill();
    }

    var bg = ctx.createLinearGradient(cx, cy - R * 1.1 * sy, cx, cy + R * 1.1 * sy);
    bg.addColorStop(0, hsla(h + 10, 74 * sk, 85 * lk, 0.98));
    bg.addColorStop(0.46, hsla(h, 68 * sk, 76 * lk, 0.98));
    bg.addColorStop(1, hsla(h - 6, 63 * sk, 68 * lk, 0.98));
    ctx.fillStyle = bg;
    ctx.fill(path);

    ctx.save();
    ctx.clip(path);
    /* one cel shadow, soft-edged but definite */
    var cg = ctx.createLinearGradient(cx - R, cy - R, cx + R * 1.05, cy + R * 1.05);
    cg.addColorStop(0, hsla(h - 14, 56 * sk, 63 * lk, 0));
    cg.addColorStop(0.56, hsla(h - 14, 56 * sk, 63 * lk, 0));
    cg.addColorStop(0.66, hsla(h - 14, 56 * sk, 63 * lk, 0.52));
    cg.addColorStop(1, hsla(h - 18, 58 * sk, 58 * lk, 0.6));
    ctx.fillStyle = cg;
    ctx.fillRect(cx - R * 2, cy - R * 2, R * 4, R * 4);
    /* the inner light that swings a beat behind */
    var nx = cx + Math.cos(t * 0.7 + ph) * R * 0.14, ny = cy + Math.sin(t * 0.9 + ph) * R * 0.12;
    var ng = ctx.createRadialGradient(nx, ny, 0, nx, ny, R * 0.72);
    ng.addColorStop(0, hsla(h + 14, 82 * sk, 92 * lk, 0.55));
    ng.addColorStop(1, hsla(h + 14, 82 * sk, 92 * lk, 0));
    ctx.fillStyle = ng;
    ctx.beginPath(); ctx.arc(nx, ny, R * 0.72, 0, TAU); ctx.fill();
    /* rim light, top left */
    var rg = ctx.createLinearGradient(cx + R, cy + R, cx - R * 1.05, cy - R * 1.05);
    rg.addColorStop(0, 'rgba(255,255,255,0)');
    rg.addColorStop(0.84, 'rgba(255,255,255,0)');
    rg.addColorStop(1, 'rgba(255,255,255,.62)');
    ctx.fillStyle = rg;
    ctx.fillRect(cx - R * 2, cy - R * 2, R * 4, R * 4);
    /* the jelly shine: one soft pool, one hard bead */
    var hx = cx - R * 0.4 * sx, hy = cy - R * 0.5 * sy;
    var hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, R * 0.62);
    hg.addColorStop(0, 'rgba(255,255,255,.52)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(hx, hy, R * 0.62, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.86)';
    ctx.beginPath();
    ctx.ellipse(hx - R * 0.06, hy - R * 0.04, R * 0.19, R * 0.115, -0.55 + Math.sin(t * 0.6 + ph) * 0.1, 0, TAU);
    ctx.fill();
    ctx.beginPath(); ctx.arc(hx + R * 0.26, hy + R * 0.19, R * 0.055, 0, TAU); ctx.fill();
    ctx.restore();

    ctx.lineWidth = Math.max(2, R * 0.048);
    ctx.strokeStyle = hsla(h - 16, 48 * sk, 42 * lk, 0.62);
    ctx.stroke(path);

    drawFace(ctx, o, cx, cy, R, sx, sy, h, frost);
    ctx.restore();
  }

  function drawFace(ctx, o, cx, cy, R, sx, sy, h, frost) {
    if (o.face === false) return;
    var look = o.look || [0, 0];
    var ox = look[0] * R * 0.1, oy = look[1] * R * 0.08;
    var ey = cy - R * 0.1 * sy + oy, sep = R * 0.27 * sx;
    var er = R * 0.1 * (o.eyeScale || 1);
    var blush = o.blush == null ? 1 : o.blush;
    var i, s;

    if (blush > 0.01) {
      for (s = -1; s <= 1; s += 2) {
        var bx = cx + ox * 0.6 + s * sep * 1.72, by = ey + R * 0.2 * sy;
        var bgr = ctx.createRadialGradient(bx, by, 0, bx, by, R * 0.18);
        bgr.addColorStop(0, 'rgba(246,142,175,' + 0.62 * blush * (0.32 + 0.68 * frost) + ')');
        bgr.addColorStop(1, 'rgba(246,142,175,0)');
        ctx.fillStyle = bgr;
        ctx.beginPath(); ctx.arc(bx, by, R * 0.18, 0, TAU); ctx.fill();
      }
    }

    var ink = hsla(h - 8, 36 * frost + 4, 24, 0.92);
    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;
    ctx.lineCap = 'round';
    ctx.lineWidth = er * 0.66;
    var mode = o.eyes || 'open';
    for (s = -1; s <= 1; s += 2) {
      var ex = cx + ox + s * sep, eyy = ey;
      if (mode === 'happy') {
        ctx.beginPath();
        ctx.moveTo(ex - er * 0.95, eyy + er * 0.35);
        ctx.quadraticCurveTo(ex, eyy - er * 0.9, ex + er * 0.95, eyy + er * 0.35);
        ctx.stroke();
      } else if (mode === 'sleep') {
        ctx.beginPath();
        ctx.moveTo(ex - er * 1.0, eyy - er * 0.25);
        ctx.quadraticCurveTo(ex, eyy + er * 1.0, ex + er * 1.0, eyy - er * 0.25);
        ctx.stroke();
      } else {
        var open = clamp(1 - (o.blink || 0), 0.06, 1);
        ctx.beginPath();
        ctx.ellipse(ex, eyy, er * (1 + (1 - open) * 0.25), er * 1.06 * open, 0, 0, TAU);
        ctx.fill();
        if (open > 0.5) {
          ctx.fillStyle = 'rgba(255,255,255,.94)';
          ctx.beginPath();
          ctx.ellipse(ex + er * 0.32, eyy - er * 0.36, er * 0.3, er * 0.27 * open, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = ink;
        }
      }
    }
  }

  /* ---------- blossoms, rings, sparkles --------------------------- */
  function drawFlower(ctx, x, y, r, k, t, c, core) {
    if (k <= 0.01) return;
    var rr = r * k;
    var sway = Math.sin(t * 1.4 + x * 0.01) * 2;
    x += sway;
    ctx.save();
    ctx.strokeStyle = 'rgba(96,150,70,.8)';
    ctx.lineWidth = Math.max(2, rr * 0.18);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - sway, y + rr * 1.8); ctx.quadraticCurveTo(x - sway * 0.5, y + rr * 0.9, x, y); ctx.stroke();
    var hg = ctx.createRadialGradient(x, y, 0, x, y, rr * 2.3);
    hg.addColorStop(0, 'rgba(255,255,255,.45)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(x, y, rr * 2.3, 0, TAU); ctx.fill();
    ctx.fillStyle = c || '#ffffff';
    for (var i = 0; i < 5; i++) {
      var a = i / 5 * TAU + t * 0.2 + x * 0.003;
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * rr * 0.58, y + Math.sin(a) * rr * 0.58, rr * 0.47, rr * 0.39, a, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = core || '#ffcb54';
    ctx.beginPath(); ctx.arc(x, y, rr * 0.34, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawRingProgress(ctx, x, y, R, k) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.95)';
    ctx.beginPath(); ctx.arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(k, 0, 1)); ctx.stroke();
    ctx.restore();
  }

  /* expanding pulse ring, like the game's "pon" */
  function drawPulse(ctx, x, y, t0, t, hue, reach) {
    var tau = t - t0;
    if (tau < 0 || tau > 1.6) return;
    var k = tau / 1.6, r = 40 + k * (reach || 420), a = (1 - k) * (1 - k);
    ctx.save();
    ctx.strokeStyle = hsla(hue == null ? 168 : hue, 70, 72, a * 0.8);
    ctx.lineWidth = 3 + 12 * (1 - k);
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + a * 0.4 + ')';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, y, r * 0.87, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  function drawBurst(ctx, x, y, t0, t, n, seed, colors, speed) {
    var tau = t - t0;
    if (tau < 0 || tau > 1.3) return;
    var r = rng(seed);
    ctx.save();
    for (var i = 0; i < n; i++) {
      var a = r() * TAU, v = (140 + r() * 260) * (speed || 1), life = 0.6 + r() * 0.7, sz = 3 + r() * 6;
      if (tau > life) { r(); continue; }
      var d = v * (1 - Math.exp(-tau * 3.2)) / 3.2;
      var k = 1 - tau / life;
      ctx.globalAlpha = k * 0.9;
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d - tau * 30, sz * (0.35 + 0.65 * k), 0, TAU);
      ctx.fill();
      r();
    }
    ctx.restore();
  }

  /* ---------- words ---------------------------------------------- */
  function drawPill(ctx, text, x, y, k, size) {
    if (k <= 0.001) return;
    size = size || 52;
    ctx.save();
    var s = lerp(0.82, 1, easeOutBack(k, 2.2));
    ctx.globalAlpha = clamp(k * 1.4, 0, 1);
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.font = '800 ' + size + 'px "M PLUS Rounded 1c", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var w = measureSpaced(ctx, text, size * 0.14) + size * 1.8, h = size * 1.9;
    ctx.shadowColor = 'rgba(112,140,86,.22)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = C.pill;
    roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = C.ink;
    fillSpaced(ctx, text, 0, size * 0.04, size * 0.14);
    ctx.restore();
  }

  function measureSpaced(ctx, text, sp) {
    var w = 0;
    for (var i = 0; i < text.length; i++) w += ctx.measureText(text[i]).width + (i ? sp : 0);
    return w;
  }
  function fillSpaced(ctx, text, x, y, sp) {
    var w = measureSpaced(ctx, text, sp), cx = x - w / 2;
    ctx.textAlign = 'left';
    for (var i = 0; i < text.length; i++) {
      ctx.fillText(text[i], cx, y);
      cx += ctx.measureText(text[i]).width + sp;
    }
    ctx.textAlign = 'center';
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* the game's logotype: one bouncy glyph at a time */
  function drawTitle(ctx, text, cx, cy, size, t, start, gap) {
    ctx.save();
    ctx.font = '500 ' + size + 'px "Kiwi Maru", serif';
    ctx.textBaseline = 'alphabetic';
    var widths = [], total = 0, sp = size * 0.08, i;
    for (i = 0; i < text.length; i++) { widths.push(ctx.measureText(text[i]).width); total += widths[i] + (i ? sp : 0); }
    var x = cx - total / 2;
    for (i = 0; i < text.length; i++) {
      var t0 = start + i * gap, tau = t - t0;
      if (tau > 0) {
        var drop = easeOutCubic(tau / 0.32);
        var yy = cy - (1 - drop) * 260;
        var land = tau - 0.32;
        var sq = land > 0 ? spring(land, 2.4, 5.5) * 0.22 : 0;
        ctx.save();
        ctx.translate(x + widths[i] / 2, yy);
        ctx.scale(1 + sq, 1 - sq);
        ctx.globalAlpha = clamp(tau / 0.12, 0, 1);
        ctx.lineJoin = 'round';
        ctx.shadowColor = 'rgba(96,128,78,.28)';
        ctx.shadowBlur = size * 0.12;
        ctx.shadowOffsetY = size * 0.05;
        ctx.strokeStyle = '#fffdf6';
        ctx.lineWidth = size * 0.13;
        ctx.strokeText(text[i], -widths[i] / 2, 0);
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = C.ink;
        ctx.fillText(text[i], -widths[i] / 2, 0);
        ctx.restore();
      }
      x += widths[i] + sp;
    }
    ctx.restore();
  }

  /* a four-pointed glint */
  function drawTwinkle(ctx, x, y, s, a, rot) {
    if (a <= 0.01 || s <= 0.01) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.quadraticCurveTo(s * 0.12, -s * 0.12, s, 0);
    ctx.quadraticCurveTo(s * 0.12, s * 0.12, 0, s);
    ctx.quadraticCurveTo(-s * 0.12, s * 0.12, -s, 0);
    ctx.quadraticCurveTo(-s * 0.12, -s * 0.12, 0, -s);
    ctx.fill();
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 1.3);
    g.addColorStop(0, 'rgba(255,250,220,.55)');
    g.addColorStop(1, 'rgba(255,250,220,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, s * 1.3, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function mix(a, b, t) {
    var pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    var r = Math.round(lerp(pa >> 16, pb >> 16, t));
    var g = Math.round(lerp((pa >> 8) & 255, (pb >> 8) & 255, t));
    var bl = Math.round(lerp(pa & 255, pb & 255, t));
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  }

  root.M = {
    TAU: TAU, W: W, H: H, C: C, clamp: clamp, lerp: lerp, inv: inv, smooth: smooth,
    easeOutBack: easeOutBack, easeInCubic: easeInCubic, easeOutCubic: easeOutCubic,
    spring: spring, hsla: hsla, rng: rng, mix: mix, groundY: groundY,
    drawSky: drawSky, drawGround: drawGround, drawMotes: drawMotes, drawBlob: drawBlob,
    drawFlower: drawFlower, drawRingProgress: drawRingProgress, drawPulse: drawPulse,
    drawBurst: drawBurst, drawPill: drawPill, drawTitle: drawTitle, roundRect: roundRect,
    fillSpaced: fillSpaced, drawTwinkle: drawTwinkle
  };
})(window);
