/* The gameplay takes. Each one sets a scene up with the game's own
   pieces, then plays it with one virtual finger: real pointer events
   on the real stage, so the joystick, the carrying, the planting and
   the pulses all go through exactly the code a player's hand would.

   act(m, t) is called once per 60 Hz step. It returns
     { rec: this moment belongs in the clip, done: the take is over }. */
(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  /* ---------------- the finger ------------------------------------ */
  const F = { down: false, x: 0, y: 0 };
  function fire(type, x, y) {
    const st = document.getElementById('stage');
    st.dispatchEvent(new PointerEvent(type, {
      clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true,
      bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1
    }));
  }
  const hand = {
    press(x, y) { F.down = true; F.x = x; F.y = y; fire('pointerdown', x, y); },
    to(x, y) {
      if (Math.abs(x - F.x) < 0.01 && Math.abs(y - F.y) < 0.01) return;
      F.x = x; F.y = y; fire('pointermove', x, y);
    },
    lift() { if (!F.down) return; F.down = false; fire('pointerup', F.x, F.y); },
    get down() { return F.down; },
    get x() { return F.x; },
    get y() { return F.y; }
  };

  /* ---------------- helpers --------------------------------------- */
  function screen(m, wx, wy) {
    return { x: m.relX(wx, m.cam.x) + m.W / 2, y: m.relY(wy, m.cam.y) + m.H / 2 };
  }
  function setFuel(m, b, f) {
    b.fuel = f;
    b.r0 = lerp(m.R_MIN, m.R_MAX, f / m.FUEL_MAX) * b.scale;
  }
  function put(m, b, x, y) {
    m.moveBody(b, m.wrapX(x), m.wrapY(y));
  }
  function putPlayer(m, x, y) {
    put(m, m.player, x, y);
    m.cam.x = m.player.x; m.cam.y = m.player.y;
  }
  /* send every other creature a long way off, so a take has only the
     cast it asks for */
  function clearStage(m, keep) {
    for (let i = 1; i < m.cells.length; i++) {
      const c = m.cells[i];
      if (c === m.sleeper || (keep && keep.indexOf(c) >= 0)) continue;
      put(m, c, m.player.x + 6000 + i * 300, m.player.y + 4000);
      c.timer = 1e6; c.wm = 0; c.food = null;
    }
    m.GAME.tutorCool = 1e9;
  }
  function clearFlowers(m, x, y, rad) {
    for (let i = m.flowers.length - 1; i >= 0; i--) {
      const f = m.flowers[i];
      const dx = m.relX(f.x, x), dy = m.relY(f.y, y);
      if (dx * dx + dy * dy < rad * rad) m.flowers.splice(i, 1);
    }
  }
  function bloom(m, x, y) {
    const f = m.makeFlower(m.wrapX(x), m.wrapY(y));
    m.flowers.push(f);
    return f;
  }
  function grassRun(m, x, y, a, len, side) {
    const c = Math.cos(a), s = Math.sin(a);
    for (let d = 0; d <= len; d += 50) {
      for (let l = -side; l <= side; l += side || 1) {
        const px = m.wrapX(x + c * d - s * l), py = m.wrapY(y + s * d + c * l);
        if (m.biomeAt(px, py) !== 0) return false;
        if (!side) break;
      }
    }
    return true;
  }
  function pickHeading(m, x, y, len, side, prefer) {
    for (const a of prefer) if (grassRun(m, x, y, a, len, side)) return a;
    for (let a = 0; a < TAU; a += 0.05) if (grassRun(m, x, y, a, len, side)) return a;
    return prefer[0];
  }
  /* the mountain is the game's to reveal, so no take goes near it */
  function farFromMountain(m, x, y, pad) {
    return Math.hypot(m.relX(x, m.MT.x), m.relY(y, m.MT.y)) > m.MT.rMax + pad;
  }
  /* the joystick: press at o, then hold the finger r px out along a */
  function steer(o, a, r) { hand.to(o.x + Math.cos(a) * r, o.y + Math.sin(a) * r); }

  const SHOTS = {};

  /* ============ 1. a walk across the meadow, and a hello ========== */
  SHOTS.meadow = {
    warm: 1.6,
    setup(m) {
      const p = m.player;
      setFuel(m, p, 0.95);
      this.npc = m.cells[2];        /* the purple one - playful */
      this.npc2 = m.cells[3];       /* the orange one - drifts about */
      clearStage(m, [this.npc, this.npc2]);
      this.th = pickHeading(m, p.x, p.y, 1500, 160, [0, Math.PI, 0.25, -0.25, Math.PI - 0.25, Math.PI + 0.25]);
      put(m, this.npc, p.x + 7000, p.y);
      put(m, this.npc2, p.x + 7400, p.y);
      this.npc.timer = 1e6; this.npc.wm = 0; this.npc.mood = 'playful';
      const c = Math.cos(this.th), s = Math.sin(this.th);
      for (const [d, l] of [[260, 150], [520, -170], [700, 210], [1180, -120]]) {
        bloom(m, p.x + c * d - s * l, p.y + s * d + c * l);
      }
      this.o = { x: m.W * 0.66, y: m.H * 0.72 };
      hand.to(this.o.x, this.o.y);
    },
    act(m, t) {
      const p = m.player;
      if (t >= 0.9 && !this.placed) {
        this.placed = true;
        const h = Math.atan2(p.vy, p.vx), c = Math.cos(h), s = Math.sin(h);
        put(m, this.npc, p.x + c * 1000 - s * 70, p.y + s * 1000 + c * 70);
        put(m, this.npc2, p.x + c * 820 + s * 250, p.y + s * 820 - c * 250);
        this.npc2.timer = 0.2;
      }
      if (t >= 0.25 && t < 3.25) {
        if (!hand.down) hand.press(this.o.x, this.o.y);
        const a = this.th + 0.3 * Math.sin((t - 0.25) * 1.5);
        steer(this.o, a, 98 * smooth((t - 0.25) / 0.35));
      } else if (t >= 3.25 && t < 3.3) {
        hand.lift();
      } else if (t >= 3.4 && t < 3.75) {
        const q = screen(m, p.x, p.y);
        hand.to(lerp(this.o.x, q.x + 60, smooth((t - 3.4) / 0.35)), lerp(this.o.y, q.y + 40, smooth((t - 3.4) / 0.35)));
      } else if (t >= 3.8 && !this.tapped) {
        this.tapped = true;
        hand.press(hand.x, hand.y);
      } else if (t >= 3.9 && hand.down) {
        hand.lift();
      }
      if (t >= 4.55 && !this.replied) {
        this.replied = true;
        if (!m.rings.some((r) => r.src === this.npc)) this.npc.pulse(0.8);
      }
      return { rec: t >= 0 && t < 5.6, done: t >= 5.6 };
    }
  };

  /* ============ 2. a patch of blossoms, eaten on the move ========= */
  SHOTS.eat = {
    warm: 1.3,
    setup(m) {
      const p = m.player;
      /* somewhere new: out along the river's grassy bank */
      let spot = null;
      for (let v = 6200; v < 15000 && !spot; v += 400) {
        const q = m.rivPoint(v, m.rivSpine(v) - (m.rivHalf(v) + m.BANK + 900));
        const x = m.wrapX(q.x), y = m.wrapY(q.y);
        if (!farFromMountain(m, x, y, 1400) || m.biomeAt(x, y) !== 0) continue;
        for (const a of [0, Math.PI, 0.3, -0.3, Math.PI + 0.3, Math.PI - 0.3]) {
          if (!farFromMountain(m, x + Math.cos(a) * 1100, y + Math.sin(a) * 1100, 1400)) continue;
          if (grassRun(m, x, y, a, 1100, 190)) { spot = { x, y, a }; break; }
        }
      }
      if (!spot) spot = { x: p.x, y: p.y, a: pickHeading(m, p.x, p.y, 1100, 190, [0, Math.PI]) };
      putPlayer(m, spot.x, spot.y);
      setFuel(m, p, 0.26);
      clearStage(m);
      clearFlowers(m, p.x, p.y, 2400);
      this.th = spot.a;
      const c = Math.cos(this.th), s = Math.sin(this.th);
      let seed = 11;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      this.path = [];
      for (let i = 0; i < 16; i++) {
        const d = 150 + i * 44 + (rnd() - 0.5) * 16;
        const l = (rnd() - 0.5) * 50 + 22 * Math.sin(i * 0.7);
        this.path.push(bloom(m, p.x + c * d - s * l, p.y + s * d + c * l));
      }
      for (let i = 0; i < 9; i++) {
        const d = 180 + rnd() * 700, l = (rnd() < 0.5 ? -1 : 1) * (110 + rnd() * 90);
        bloom(m, p.x + c * d - s * l, p.y + s * d + c * l);
      }
      this.o = { x: m.W * 0.67, y: m.H * 0.75 };
      hand.to(this.o.x, this.o.y);
    },
    act(m, t) {
      const p = m.player;
      const left = this.path.filter((f) => m.flowers.indexOf(f) >= 0);
      if (t >= 0.2 && this.end == null) {
        if (!hand.down) hand.press(this.o.x, this.o.y);
        let a = this.th;
        if (left.length) {
          /* chase whichever of the patch is next along the way */
          let best = null, bd = 1e9;
          for (const f of left) {
            const dx = m.relX(f.x, p.x), dy = m.relY(f.y, p.y);
            const along = dx * Math.cos(this.th) + dy * Math.sin(this.th);
            if (along < -20) continue;
            const d = Math.hypot(dx, dy);
            if (d < bd) { bd = d; best = f; }
          }
          if (best) a = Math.atan2(m.relY(best.y, p.y), m.relX(best.x, p.x));
        }
        steer(this.o, a, 96 * smooth((t - 0.2) / 0.3));
        const behind = left.every((f) => {
          const dx = m.relX(f.x, p.x), dy = m.relY(f.y, p.y);
          return dx * Math.cos(this.th) + dy * Math.sin(this.th) < -20;
        });
        if (!left.length || behind || t > 5.2) { this.end = t; hand.lift(); }
      }
      if (this.end != null) {
        const k = t - this.end;
        if (k > 0.3 && k < 0.6) {
          const q = screen(m, p.x, p.y);
          hand.to(lerp(hand.x, q.x + 70, 0.2), lerp(hand.y, q.y + 50, 0.2));
        }
        if (k >= 0.62 && !this.tapped) { this.tapped = true; hand.press(hand.x, hand.y); }
        if (k >= 0.72 && hand.down) hand.lift();
        return { rec: true, done: k >= 1.7 };
      }
      return { rec: t >= 0, done: false };
    }
  };

  /* ============ 3. carry one to the water and watch it spread ===== */
  SHOTS.plant = {
    warm: 1.4,
    setup(m) {
      const p = m.player;
      /* a stretch of lake shore with the water off to one side, so the
         patch has the width of the screen to spread across */
      const P = Math.PI;
      const tries = [0, P, 0.2, -0.2, P + 0.2, P - 0.2, 0.4, -0.4, P + 0.4, P - 0.4];
      for (let a = 0; a < TAU; a += 0.15) tries.push(a);
      let shore = null, dir = null;
      for (const a of tries) {
        if (shore) break;
        {
          const c = Math.cos(a), s = Math.sin(a);
          let r = 200;
          while (r < 2600 && m.biomeAt(m.wrapX(m.LAKE.x + c * r), m.wrapY(m.LAKE.y + s * r)) >= 3) r += 10;
          const gx = m.LAKE.x + c * r, gy = m.LAKE.y + s * r;
          if (grassRun(m, gx + c * 260, gy + s * 260, a, 900, 160) && m.mountH(gx + c * 900, gy + s * 900) === 0) {
            shore = { x: gx, y: gy }; dir = a; break;
          }
        }
      }
      if (!shore) { shore = { x: m.LAKE.x + m.LAKE.r, y: m.LAKE.y }; dir = 0; }
      this.dir = dir;           /* pointing inland, away from the water */
      const c = Math.cos(dir), s = Math.sin(dir);
      putPlayer(m, shore.x + c * 640 + s * 40, shore.y + s * 640 - c * 40);
      setFuel(m, p, 0.9);
      clearStage(m);
      clearFlowers(m, shore.x, shore.y, 1500);
      this.fl = bloom(m, shore.x + c * 480, shore.y + s * 480);
      this.shore = shore;
      hand.to(m.W * 0.7, m.H * 0.72);
    },
    act(m, t) {
      const p = m.player;
      const toWater = this.dir + Math.PI;
      if (t >= 0.35 && !this.grabbed) {
        this.grabbed = true;
        const q = screen(m, this.fl.x, this.fl.y);
        this.from = q;
        hand.press(q.x, q.y);
      }
      if (this.grabbed && this.tr == null) {
        const keep = p.r0 * p.area + 34;
        const k = smooth((t - 0.35) / 0.8);
        const tx = m.W / 2 + Math.cos(toWater) * (keep + 95), ty = m.H / 2 + Math.sin(toWater) * (keep + 95);
        hand.to(lerp(this.from.x, tx, k), lerp(this.from.y, ty, k));
        const f = m.IN.holding;
        if (f && t > 0.9 && m.nearWater(f.x, f.y, 120) && m.biomeAt(f.x, f.y) < 3) {
          hand.lift();
          this.tr = t;
        } else if (t > 7) { hand.lift(); this.tr = t; }
      }
      if (this.tr != null) {
        const k = t - this.tr;
        /* step back to watch, well clear of where the patch will come up */
        if (k >= 0.7 && k < 1.1) {
          const o = { x: m.W * 0.56, y: m.H * 0.65 };
          if (!hand.down) hand.press(o.x, o.y);
          steer(o, this.dir, 92 * smooth((k - 0.7) / 0.2));
        } else if (k >= 1.1 && hand.down) {
          hand.lift();
        }
        if (k >= 1.4 && k < 2.2) hand.to(lerp(hand.x, m.W * 0.76, 0.05), lerp(hand.y, m.H * 0.8, 0.05));
        const rec = k < 2.9 || (k > 9.3 && k < 11.7) || (k > 19.3 && k < 21.8);
        return { rec, done: k >= 21.8, cut: k >= 2.9 };
      }
      return { rec: t >= 0, done: false };
    }
  };

  /* ============ 4. straight across the river ====================== */
  SHOTS.river = {
    warm: 1.2,
    setup(m) {
      const p = m.player;
      let v0 = 9000;
      for (let v = 5400; v < 30000; v += 200) {
        const h = m.rivHalf(v), sp = m.rivSpine(v);
        if (h > 330) continue;
        const a = m.rivPoint(v, sp + h + m.BANK + 300), b = m.rivPoint(v, sp - h - m.BANK - 300);
        const ok = [a, b].every((q) => {
          const x = m.wrapX(q.x), y = m.wrapY(q.y);
          return m.biomeAt(x, y) === 0 && farFromMountain(m, x, y, 1400) && m.coastVal(x, y) < m.COAST - 3000;
        });
        if (ok) { v0 = v; break; }
      }
      const sp = m.rivSpine(v0), h = m.rivHalf(v0);
      const a = m.rivPoint(v0, sp + h + m.BANK * 0.35);
      const b = m.rivPoint(v0, sp - h - m.BANK - 400);
      this.th = Math.atan2(b.y - a.y, b.x - a.x);
      this.far = { x: m.wrapX(b.x), y: m.wrapY(b.y) };
      putPlayer(m, a.x - Math.cos(this.th) * 60, a.y - Math.sin(this.th) * 60);
      setFuel(m, p, 1.0);
      clearStage(m);
      clearFlowers(m, p.x, p.y, 1600);
      const c = Math.cos(this.th), s = Math.sin(this.th);
      for (const [d, l] of [[-200, 260], [-120, -300], [1150, 200], [1250, -240], [1330, 60]]) {
        const x = p.x + c * d - s * l, y = p.y + s * d + c * l;
        if (m.biomeAt(m.wrapX(x), m.wrapY(y)) <= 1) bloom(m, x, y);
      }
      this.o = { x: m.W * 0.62, y: m.H * 0.7 };
      hand.to(this.o.x, this.o.y);
    },
    act(m, t) {
      const p = m.player;
      if (t >= 0.2 && this.end == null) {
        if (!hand.down) hand.press(this.o.x, this.o.y);
        steer(this.o, this.th + 0.12 * Math.sin(t * 1.7), 100 * smooth((t - 0.2) / 0.3));
        const left = Math.hypot(m.relX(this.far.x, p.x), m.relY(this.far.y, p.y));
        if (left < 330 || t > 5) { hand.lift(); this.end = t; }
      }
      if (this.end != null) return { rec: true, done: t - this.end > 0.7 };
      return { rec: t >= 0, done: false };
    }
  };

  window.SHOTS = SHOTS;

  /* ---------------- the frame grab -------------------------------- */
  /* Headless Chrome will not present a canvas the page only ever draws
     between its own animation frames, so the picture is taken straight
     from the game's canvas instead, and the one piece of HTML on top of
     it - the little label saying where you are - is drawn over it to
     match the stylesheet exactly. */
  let cap = null;
  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function drawPlace(g, k) {
    const el = document.getElementById('place');
    const dot = document.getElementById('placeDot');
    const txt = document.getElementById('placeTxt');
    if (!el) return;
    const op = +getComputedStyle(el).opacity;
    if (op <= 0.01) return;
    const r = el.getBoundingClientRect(), rd = dot.getBoundingClientRect(), rt = txt.getBoundingClientRect();
    g.save();
    g.scale(k, k);
    g.globalAlpha = op;
    g.shadowColor = 'rgba(112,140,86,.16)';
    g.shadowBlur = 18 * k;
    g.shadowOffsetY = 5 * k;
    g.fillStyle = 'rgba(255,253,246,.78)';
    roundRect(g, r.left, r.top, r.width, r.height, r.height / 2);
    g.fill();
    g.shadowColor = 'transparent';
    const cx = rd.left + rd.width / 2, cy = rd.top + rd.height / 2;
    g.fillStyle = 'rgba(255,255,255,.7)';
    g.beginPath(); g.arc(cx, cy, rd.width / 2 + 3, 0, TAU); g.fill();
    g.fillStyle = getComputedStyle(dot).backgroundColor;
    g.beginPath(); g.arc(cx, cy, rd.width / 2, 0, TAU); g.fill();
    const cs = getComputedStyle(txt);
    g.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    g.fillStyle = cs.color;
    g.textBaseline = 'middle';
    g.fillText(txt.textContent, rt.left, rt.top + rt.height / 2 + 0.5);
    g.restore();
  }
  window.__grab = (q) => {
    const cv = document.getElementById('c');
    if (!cap) { cap = document.createElement('canvas'); cap.width = cv.width; cap.height = cv.height; }
    const g = cap.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(cv, 0, 0);
    drawPlace(g, cv.width / cv.clientWidth);
    return cap.toDataURL('image/jpeg', q || 0.95);
  };
})();
