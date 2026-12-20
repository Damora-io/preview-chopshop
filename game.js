/* Chop Shop: drawing, input and game sounds. The rules live in round.js (Round); every screen around the game lives
   in kit/kit.js (DGKit). Nothing about one restaurant lives here: names, colours, the menu and the icons all come
   from config.json and assets/. Our own game: a prep counter seen from above, the restaurant's own savoury prep,
   clean halves and a few dice, a thin knife line, burnt ingredients, a fixed 60 s round, prep tickets. Damora, 2026-12-20. */
(() => {
  'use strict';
  const Rd = window.Round, cv = document.getElementById('stage'), cx = cv.getContext('2d');
  const TAU = Math.PI * 2, KNIFE_LIFE = 0.12, HALF_SPLIT = 1.8;
  const LOCAL = /^(127\.0\.0\.1|localhost)$/.test(location.hostname), TEST = LOCAL && new URLSearchParams(location.search).get('test') === '1';

  let kit = null, C = null, G = null, R = null, acc = 0, last = 0, bot = null, wantBot = null, reduce = false;
  const P = { down: false, x: 4.5, y: 8, seq: 0, id: null };      // the finger right now, in field units
  const S = { t: 0, halves: [], dice: [], pops: [], trail: [], puff: 0, puffXY: null, ticket: null, flash: 0, flashTxt: '', chopped: false };
  let W = 0, H = 0, DPR = 1, U = 40, OX = 0, OY = 0;              // U = CSS px per field unit; OX, OY = the field's top left
  let bg = null, DISPLAY = 'sans-serif';
  const imgs = {}, spr = {};

  // ---------- colour helpers ----------
  const rgb = (hx) => { const n = parseInt(String(hx).slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const rgba = (hx, a) => { const [r, g, b] = rgb(hx); return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'; };
  const mix = (hx, to, k) => { const a = rgb(hx), b = rgb(to); return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',') + ')'; };

  // ---------- layout: the field is 9 x 16 units, fitted to the column and anchored to the bottom centre ----------
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(1, cv.clientWidth); H = Math.max(1, cv.clientHeight);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    U = Math.min(W / Rd.FIELD_W, H / Rd.FIELD_H);
    OX = (W - U * Rd.FIELD_W) / 2; OY = H - U * Rd.FIELD_H;
    if (C) { buildCounter(); buildSprites(); }
  }
  const sx = (fx) => OX + fx * U, sy = (fy) => OY + fy * U;
  const ticketTop = () => Math.max(OY + 0.3 * U, 104);

  // the counter: the brand's panel colour with a soft brushed sheen, one pale cutting board, a thin accent rule
  function buildCounter() {
    const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
    const g = c.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.fillStyle = C.panel; g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 2) {
      const a = 0.012 + 0.03 * Math.abs(Math.sin(y * 0.37) * Math.sin(y * 0.071 + 1.3));
      g.fillStyle = rgba(C.ink, a.toFixed(3)); g.fillRect(0, y, W, 1);
    }
    const sheen = g.createLinearGradient(0, 0, W, H);
    sheen.addColorStop(0, rgba(C.ink, 0.08)); sheen.addColorStop(0.45, rgba(C.ink, 0)); sheen.addColorStop(1, 'rgba(0,0,0,.22)');
    g.fillStyle = sheen; g.fillRect(0, 0, W, H);
    // the cutting board
    const bx = sx(0.3), bw = U * (Rd.FIELD_W - 0.6), by = Math.max(sy(0.3), 96), bh = H - by - 0.3 * U, r = 0.45 * U;
    g.fillStyle = rgba(C.ink, 0.075); g.beginPath(); g.roundRect ? g.roundRect(bx, by, bw, bh, r) : g.rect(bx, by, bw, bh); g.fill();
    g.strokeStyle = rgba(C.ink, 0.10); g.lineWidth = 1; g.stroke();
    // faint knife marks on the board
    g.strokeStyle = rgba(C.ink, 0.035); g.lineWidth = 1;
    for (let i = 0; i < 26; i++) {
      const x = bx + bw * ((i * 0.618) % 1), y = by + bh * ((i * 0.377 + 0.1) % 1), a = -0.5 + ((i * 0.29) % 1);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * U * 0.9, y + Math.sin(a) * U * 0.9); g.stroke();
    }
    // the thin accent rule along the board's top
    g.fillStyle = C.accent; g.globalAlpha = 0.8; g.fillRect(bx + r, by + 0.18 * U, bw - 2 * r, 1.5); g.globalAlpha = 1;
    const v = g.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.3, W / 2, H * 0.55, Math.max(W, H) * 0.8);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
    bg = c;
  }

  // ---------- sprites: each icon drawn once to an offscreen canvas, fresh and burnt ----------
  function buildSprites() {
    const d = Math.max(8, Math.round(2 * Rd.RADIUS * U * DPR)), pad = Math.ceil(d * 0.3), size = d + 2 * pad;
    for (const [id, im] of Object.entries(imgs)) {
      if (!im) continue;
      const mk = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; };
      // fresh: the icon with a soft drop shadow
      const f = mk(), fg = f.getContext('2d');
      fg.shadowColor = 'rgba(0,0,0,.38)'; fg.shadowBlur = d * 0.12; fg.shadowOffsetY = d * 0.07;
      fg.drawImage(im, pad, pad, d, d);
      // burnt: the same icon charred, an ember rim, a dark drop shadow
      const ch = document.createElement('canvas'); ch.width = ch.height = d; const cg = ch.getContext('2d');
      cg.drawImage(im, 0, 0, d, d); cg.globalCompositeOperation = 'source-atop';
      cg.fillStyle = 'rgba(34,29,27,.9)'; cg.fillRect(0, 0, d, d);
      const hot = cg.createRadialGradient(d * 0.35, d * 0.3, 0, d * 0.35, d * 0.3, d * 0.7); hot.addColorStop(0, 'rgba(120,70,40,.35)'); hot.addColorStop(1, 'rgba(0,0,0,0)');
      cg.fillStyle = hot; cg.fillRect(0, 0, d, d);
      // glowing cracks in the char (short jagged lines, never dots, so nothing reads as a face)
      cg.strokeStyle = 'rgba(255,122,40,.8)'; cg.lineWidth = Math.max(1, d * 0.025); cg.lineCap = 'round';
      for (const [x0, y0, a, l] of [[0.30, 0.42, 0.5, 0.22], [0.58, 0.62, -0.9, 0.18], [0.44, 0.74, 0.15, 0.16], [0.66, 0.36, 2.2, 0.14]]) {
        cg.beginPath(); cg.moveTo(d * x0, d * y0);
        cg.lineTo(d * (x0 + Math.cos(a) * l * 0.5), d * (y0 + Math.sin(a) * l * 0.5 + 0.03));
        cg.lineTo(d * (x0 + Math.cos(a) * l), d * (y0 + Math.sin(a) * l)); cg.stroke();
      }
      const rim = document.createElement('canvas'); rim.width = rim.height = d; const rg = rim.getContext('2d');
      rg.drawImage(im, 0, 0, d, d); rg.globalCompositeOperation = 'source-in'; rg.fillStyle = '#FF7A1E'; rg.fillRect(0, 0, d, d);
      const b = mk(), bgc = b.getContext('2d'), e = d * 0.07;
      bgc.shadowColor = 'rgba(0,0,0,.5)'; bgc.shadowBlur = d * 0.12; bgc.shadowOffsetY = d * 0.07;
      bgc.drawImage(rim, pad - e, pad - e, d + 2 * e, d + 2 * e);
      bgc.shadowColor = 'rgba(255,110,20,.9)'; bgc.shadowBlur = d * 0.16; bgc.shadowOffsetY = 0;
      bgc.drawImage(ch, pad, pad, d, d);
      spr[id] = { fresh: f, burnt: b, css: size / DPR };
    }
  }

  // ---------- sound: synthesised kitchen sounds (a knife on a board, a bell), through the kit ----------
  const later = (ms, fn) => setTimeout(fn, ms);
  const snd = {
    chop: () => { kit.sfx.noise(0.05, 3600, 0.16, 0.9); kit.sfx.tone(120, 0.09, 'sine', 0.24, 70); },
    multi: (c) => { for (let k = 0; k < Math.min(3, c - 1); k++) later(k * 45, () => kit.sfx.tone(820 + 180 * (c + k), 0.045, 'triangle', 0.07)); },
    burnt: () => { kit.sfx.noise(0.5, 520, 0.2, 0.6); kit.sfx.tone(72, 0.32, 'sine', 0.16, 48); },
    prep: () => { kit.sfx.tone(1046, 0.5, 'sine', 0.12); later(150, () => kit.sfx.tone(1568, 0.7, 'sine', 0.1)); },
    sharp: () => { kit.sfx.noise(0.12, 6000, 0.06, 2); later(90, () => kit.sfx.noise(0.12, 6800, 0.06, 2)); },
    toss: () => kit.sfx.noise(0.14, 700, 0.05, 0.8)
  };

  // ---------- input: one finger (or the mouse button), pointer capture ----------
  const toField = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - OX) / U, y: (e.clientY - r.top - OY) / U, px: e.clientX - r.left, py: e.clientY - r.top }; };
  const live = () => R && kit && kit.mode === 'play' && !R.over;
  function addTrail(px, py) { S.trail.push({ x: px, y: py, t: S.t }); if (S.trail.length > 40) S.trail.shift(); }
  cv.addEventListener('pointerdown', (e) => {
    if (!live() || bot) return;
    if (P.id !== null) return;                        // a second finger is ignored while the first is down
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* capture is a nicety */ }
    kit.sfx.unlock && kit.sfx.unlock();
    const f = toField(e); P.id = e.pointerId; P.down = true; P.seq++; P.x = f.x; P.y = f.y;
    S.trail = []; addTrail(f.px, f.py);
    e.preventDefault();
  });
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerId !== P.id) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const c of (list.length ? list : [e])) { const f = toField(c); addTrail(f.px, f.py); }
    const f = toField(e); P.x = f.x; P.y = f.y;
  });
  const lift = (e) => {
    if (e.pointerId !== P.id) return;
    if (e.type === 'pointerup') { const f = toField(e); P.x = f.x; P.y = f.y; }
    P.down = false; P.id = null;
  };
  cv.addEventListener('pointerup', lift);
  cv.addEventListener('pointercancel', lift);               // an iPhone notification or the home bar took the touch
  cv.addEventListener('lostpointercapture', lift);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- effects from round events ----------
  function onEvents(evs) {
    for (const ev of evs) {
      if (ev.type === 'wave') { S.ticket = { wave: R.waves[ev.wave], doneAt: -1 }; snd.toss(); }
      else if (ev.type === 'chop') chopFx(ev);
      else if (ev.type === 'sharp') { kit.tag('sharp', true); snd.sharp(); S.pops.push({ x: 4.5, y: 9, txt: 'Sharp x2', big: true, t: 0 }); }
      else if (ev.type === 'burnt') {
        kit.tag('sharp', false); kit.tag('dull', true); snd.burnt();
        S.puff = 1; S.puffXY = { x: ev.x, y: ev.y };
        S.pops.push({ x: ev.x, y: ev.y - 0.6, txt: "Knife's dull", big: false, t: 0, dim: true });
      } else if (ev.type === 'sharpen') kit.tag('dull', false);
      else if (ev.type === 'prep') {
        snd.prep();
        if (S.ticket && S.ticket.wave.i === ev.wave) { S.ticket.doneAt = S.t; S.ticket.pts = ev.pts; }
        S.pops.push({ x: ev.x, y: ev.y - 1.1, txt: 'Prep done +' + ev.pts, big: true, t: 0 });
      } else if (ev.type === 'end') { const run = { seed: R.seed, log: R.log.slice() }; kit.finish(run); }
    }
  }
  function chopFx(ev) {
    const it = R.items[ev.id], s = (R.n - it.t0) / Rd.TPS, vy0 = -it.vy + Rd.GRAV * s, rot0 = reduce ? 0 : it.spin * s;
    const nx = -Math.sin(ev.ang), ny = Math.cos(ev.ang);
    for (const side of [1, -1]) {
      S.halves.push({ ing: it.ing, x: ev.x + side * nx * 0.06, y: ev.y + side * ny * 0.06, vx: it.vx + side * nx * HALF_SPLIT, vy: vy0 + side * ny * HALF_SPLIT - 1.2,
        rot: rot0, vr: reduce ? 0 : side * (2.2 + Math.random() * 1.6), cut: ev.ang - rot0, side, t: 0 });
    }
    const n = reduce ? 3 : 6 + Math.floor(Math.random() * 5), col = (G.ingredients[it.ing] || {}).colour || C.accent;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = 1.5 + Math.random() * 3.5;
      S.dice.push({ x: ev.x, y: ev.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2.5, s: 0.09 + Math.random() * 0.09, r: Math.random() * TAU, col, t: 0 });
    }
    let txt = '+' + ev.pts;
    if (ev.c === 3) txt = 'Triple chop +' + ev.pts; else if (ev.c > 3) txt = ev.c + ' chops +' + ev.pts;
    S.pops.push({ x: ev.x, y: ev.y - 0.4, txt, big: ev.c >= 3, t: 0 });
    snd.chop(); if (ev.c >= 2) snd.multi(ev.c);
    if (!S.chopped) { S.chopped = true; kit.hint(false); }
  }

  // ---------- update ----------
  function update(dt) {
    S.t += dt;
    if (live()) {
      acc += dt;
      while (acc >= Rd.DT && live()) {
        acc -= Rd.DT;
        if (bot) { bot.step(R, P); if (P.down) addTrail(sx(P.x), sy(P.y)); }
        Rd.pointer(R, P);
        onEvents(Rd.tick(R));
      }
      if (R) { kit.hud('score', R.score); kit.hud('time', Math.ceil(R.left)); kit.tag('last', Rd.inLast(R) && !R.over); }
    }
    const g = Rd.GRAV;
    for (const h of S.halves) { h.t += dt; h.vy += g * dt; h.x += h.vx * dt; h.y += h.vy * dt; h.rot += h.vr * dt; }
    S.halves = S.halves.filter((h) => h.t < 2 && h.y < Rd.FIELD_H + 1.5);
    for (const d of S.dice) { d.t += dt; d.vy += g * dt; d.x += d.vx * dt; d.y += d.vy * dt; }
    S.dice = S.dice.filter((d) => d.t < 0.5);
    for (const p of S.pops) p.t += dt;
    S.pops = S.pops.filter((p) => p.t < 0.9);
    S.puff = Math.max(0, S.puff - dt);
    while (S.trail.length && S.t - S.trail[0].t > KNIFE_LIFE) S.trail.shift();
  }

  // ---------- draw ----------
  function drawSprite(id, burnt, x, y, rot) {
    const sp = spr[id]; if (!sp) return;
    const im = burnt ? sp.burnt : sp.fresh, s = sp.css;
    if (!rot) { cx.drawImage(im, x - s / 2, y - s / 2, s, s); return; }
    cx.save(); cx.translate(x, y); cx.rotate(rot); cx.drawImage(im, -s / 2, -s / 2, s, s); cx.restore();
  }
  function drawSmoke(x, y, k0) {
    cx.strokeStyle = 'rgba(205,205,205,.38)'; cx.lineWidth = 1.5; cx.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const x0 = x + (k - 1) * 0.22 * U, y0 = y - 0.55 * U, sw = reduce ? 0 : Math.sin(S.t * 3.2 + k * 2.1 + k0) * 0.16 * U;
      cx.beginPath(); cx.moveTo(x0, y0); cx.bezierCurveTo(x0 + sw, y0 - 0.4 * U, x0 - sw, y0 - 0.75 * U, x0 + sw * 0.6, y0 - 1.1 * U); cx.stroke();
    }
  }
  function drawItems() {
    if (!R) return;
    for (const id of R.air) {
      const it = R.items[id], p = Rd.pos(it, R.n + acc / Rd.DT), x = sx(p.x), y = sy(p.y);
      if (y > H + U) continue;
      const rot = reduce ? 0 : it.spin * p.s;
      if (it.burnt) drawSmoke(x, y, id);
      drawSprite(it.ing, it.burnt, x, y, rot);
    }
  }
  function drawHalves() {
    for (const h of S.halves) {
      const sp = spr[h.ing]; if (!sp) continue;
      const s = sp.css, r = Rd.RADIUS * U * 1.3;
      cx.save(); cx.translate(sx(h.x), sy(h.y)); cx.rotate(h.rot);
      cx.rotate(h.cut); cx.beginPath(); cx.rect(-r, h.side > 0 ? 0 : -r, 2 * r, r); cx.clip(); cx.rotate(-h.cut);
      cx.globalAlpha = Math.max(0, Math.min(1, (2 - h.t) / 0.4));
      cx.drawImage(sp.fresh, -s / 2, -s / 2, s, s);
      cx.restore();
    }
    cx.globalAlpha = 1;
  }
  function drawDice() {
    for (const d of S.dice) {
      const a = 1 - d.t / 0.5, z = d.s * U;
      cx.globalAlpha = Math.max(0, a); cx.fillStyle = d.col;
      cx.save(); cx.translate(sx(d.x), sy(d.y)); cx.rotate(d.r + d.t * 6); cx.fillRect(-z / 2, -z / 2, z, z); cx.restore();
    }
    cx.globalAlpha = 1;
  }
  function drawKnife() {
    if (S.trail.length < 2) return;
    const dull = R && Rd.locked(R), col = dull ? '#8E8E8E' : C.accent;
    cx.lineCap = 'round'; cx.lineJoin = 'round';
    for (let i = 1; i < S.trail.length; i++) {
      const a = S.trail[i - 1], b = S.trail[i], k = 1 - (S.t - b.t) / KNIFE_LIFE;
      if (k <= 0) continue;
      cx.globalAlpha = k;
      cx.strokeStyle = col; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke();
      cx.strokeStyle = dull ? '#D0D0D0' : '#FFFFFF'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke();
    }
    cx.globalAlpha = 1;
  }
  function drawPuff() {
    if (S.puff <= 0) return;
    const k = S.puff;
    cx.fillStyle = 'rgba(128,128,128,' + (0.25 * Math.min(1, k * 1.6)).toFixed(3) + ')';
    cx.fillRect(sx(0), Math.max(0, sy(0)), U * Rd.FIELD_W, H);
    if (reduce || !S.puffXY) return;
    const x = sx(S.puffXY.x), y = sy(S.puffXY.y), r = (1 - k) * 1.6 * U + 0.4 * U;
    cx.fillStyle = 'rgba(150,150,150,' + (0.25 * k).toFixed(3) + ')';
    for (let i = 0; i < 4; i++) { cx.beginPath(); cx.arc(x + Math.cos(i * 1.7) * r * 0.5, y - (1 - k) * 0.8 * U + Math.sin(i * 2.3) * r * 0.3, r * 0.55, 0, TAU); cx.fill(); }
  }
  function drawPops() {
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    for (const p of S.pops) {
      const k = p.t / 0.9, a = k < 0.12 ? k / 0.12 : 1 - Math.max(0, (k - 0.55) / 0.45), y = sy(p.y) - k * 0.9 * U;
      cx.globalAlpha = Math.max(0, a);
      cx.font = '700 ' + Math.round((p.big ? 0.62 : 0.5) * U) + 'px ' + DISPLAY;
      cx.lineWidth = 4; cx.strokeStyle = rgba(C.bg, 0.75); cx.strokeText(p.txt.toUpperCase(), sx(p.x), y);
      cx.fillStyle = p.dim ? '#C9C9C9' : (p.big ? C.accent : C.ink); cx.fillText(p.txt.toUpperCase(), sx(p.x), y);
    }
    cx.globalAlpha = 1;
  }
  // the prep ticket: "Prep: <dish>" and one small icon per good item of the wave, ticked off as it is chopped
  function drawTicket() {
    const tk = S.ticket; if (!tk || !R) return;
    const w = tk.wave, ids = w.items.filter((i) => !R.items[i].burnt), done = tk.doneAt >= 0;
    const fs = Math.round(Math.max(13, Math.min(20, 0.38 * U))), ic = Math.round(fs * 1.25), gap = Math.round(ic * 0.3);
    const title = done ? 'Prep done +' + tk.pts : 'Prep: ' + w.name;
    cx.font = '700 ' + fs + 'px ' + DISPLAY;
    const tw = cx.measureText(title.toUpperCase()).width, iw = ids.length * ic + (ids.length - 1) * gap;
    const bw = Math.min(W - 16, Math.max(tw, iw) + 28), bh = fs + ic + 22, x = W / 2 - bw / 2, y = ticketTop();
    const pulse = done ? Math.max(0, 1 - (S.t - tk.doneAt) / 0.6) : 0;
    cx.fillStyle = rgba(C.bg, 0.82); cx.strokeStyle = rgba(C.accent, 0.55 + 0.45 * pulse); cx.lineWidth = 1 + pulse * 1.5;
    cx.beginPath(); cx.roundRect ? cx.roundRect(x, y, bw, bh, 10) : cx.rect(x, y, bw, bh); cx.fill(); cx.stroke();
    cx.textAlign = 'center'; cx.textBaseline = 'top'; cx.fillStyle = done ? C.accent : C.ink;
    cx.fillText(title.toUpperCase(), W / 2, y + 7, bw - 16);
    let ix = W / 2 - iw / 2; const iy = y + fs + 13;
    for (const id of ids) {
      const it = R.items[id], im = imgs[it.ing];
      cx.globalAlpha = it.state === 2 ? 1 : it.state === 3 ? 0.25 : 0.55;
      if (im) cx.drawImage(im, ix, iy, ic, ic);
      cx.globalAlpha = 1;
      if (it.state === 2) { cx.strokeStyle = C.accent; cx.lineWidth = 2.2; cx.beginPath(); cx.moveTo(ix + ic * 0.55, iy + ic * 0.72); cx.lineTo(ix + ic * 0.75, iy + ic * 0.92); cx.lineTo(ix + ic * 1.08, iy + ic * 0.5); cx.stroke(); }
      ix += ic + gap;
    }
  }
  function draw() {
    cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (bg) cx.drawImage(bg, 0, 0, W, H); else { cx.fillStyle = C ? C.panel : '#000'; cx.fillRect(0, 0, W, H); }
    if (!C) return;
    drawTicket(); drawItems(); drawHalves(); drawDice(); drawPuff(); drawKnife(); drawPops();
  }

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    if (kit) { update(dt); draw(); }
    requestAnimationFrame(frame);
  }

  // ---------- a stand-in finger for checks: plays the round through the same sampler as a real finger ----------
  // (ChopBot from botplay.js when a check loads it; otherwise a plain sweep through the item nearest its top)
  function simpleBot() {
    let st = null, free = 0;
    return { step(Rr, Pp) {
      const n = Rr.n;
      if (st) { if (n <= st.te) { const u = (n - st.ts) / (st.te - st.ts); if (!Pp.down) Pp.seq++; Pp.down = true; Pp.x = st.x0 + (st.x1 - st.x0) * u; Pp.y = st.y; return; } Pp.down = false; st = null; free = n + 16; return; }
      Pp.down = false; if (n < free || Rd.locked(Rr)) return;
      let best = null;
      for (const id of Rr.air) { const it = Rr.items[id]; if (it.burnt) continue; const p = Rd.pos(it, n + 6); if (p.y > 3 && p.y < 13 && (!best || p.y < best.y)) best = { x: p.x, y: p.y }; }
      if (best) st = { ts: n, te: n + 10, x0: Math.max(0.1, best.x - 1.5), x1: Math.min(8.9, best.x + 1.5), y: best.y };
    } };
  }
  function attachBot(name) {
    if (R && bot) return true;                        // one bot per round; asking again is a no-op
    wantBot = name || 'good';
    if (R) bot = window.ChopBot ? window.ChopBot.make(wantBot, (R.seed ^ 0x51ed) >>> 0) : simpleBot();
    return true;
  }

  DGKit.mount({
    round: Rd,
    stats: (v) => [{ label: 'Chopped', value: v.chopped || 0 }, { label: 'Preps done', value: v.preps || 0 }, { label: 'Best swipe', value: v.bestSwipe || 0 }, { label: 'Burnt touched', value: v.burnt || 0 }],
    tags: [{ id: 'sharp', text: 'Sharp x2' }, { id: 'last', text: 'Last call x2' }, { id: 'dull', text: "Knife's dull" }],
    hint: 'Swipe to chop. Skip the burnt ones.',
    onStart(seed) {
      R = Rd.create(seed, G); acc = 0;
      Object.assign(S, { halves: [], dice: [], pops: [], trail: [], puff: 0, ticket: null });
      P.down = false; P.id = null;
      bot = null; if (wantBot) attachBot(wantBot);
    },
    onStop() { R = null; bot = null; P.down = false; P.id = null; S.trail = []; }
  }).then((k) => {
    kit = k; C = k.colours; G = k.config.game; reduce = !!k.reduce;
    DISPLAY = getComputedStyle(document.documentElement).getPropertyValue('--display').trim() || 'sans-serif';
    resize();
    const ids = Object.keys(G.ingredients);
    Promise.all(ids.map((id) => k.icon(id).then((im) => { imgs[id] = im; }))).then(() => buildSprites());
    k.fontsReady.then(() => { DISPLAY = getComputedStyle(document.documentElement).getPropertyValue('--display').trim() || DISPLAY; });
    window.addEventListener('resize', resize);
    window.__dgBot = (name) => attachBot(typeof name === 'string' ? name : undefined);
    if (TEST) window.__chop = { get R() { return R; }, P, S, get bot() { return bot; }, layout: () => ({ W, H, U, OX, OY, ticketTop: ticketTop() }), toScreen: (fx, fy) => { const r = cv.getBoundingClientRect(); return { x: r.left + sx(fx), y: r.top + sy(fy) }; }, stopBot() { bot = null; wantBot = null; } };
    requestAnimationFrame((t) => { last = t; frame(t); });
  });
})();
