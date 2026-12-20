/* Chop Shop: the rules of one round, in fixed ticks. Pure code: no DOM, no clock, no Math.random.
   Everything that varies comes from the seed (DGSeed.rng), so the game, the self-test page and a server
   run the very same round from the same knife samples. A round is decided by its log of samples:
   [tick, x, y, phase], x and y in hundredths of a field unit (whole numbers), phase 0 down, 1 move, 2 up.
   The field is 9 units wide and 16 tall, y down. Damora, 2026-12-20. */
(function (root) {
  'use strict';
  const SD = (typeof module !== 'undefined') ? require('./kit/seed.js') : root.DGSeed;
  const Seed = SD && SD.rng ? SD : (SD && SD.DGSeed);

  // ---------- frozen numbers (set 2026-12-20; the bot table in README.md was made with these) ----------
  const TPS = 120, DT = 1 / TPS, SECONDS = 60, LAST = 10;
  const ROUND_TICKS = SECONDS * TPS, LAST_TICKS = LAST * TPS;
  const FIELD_W = 9, FIELD_H = 16, UNIT = 100;           // samples are in hundredths of a unit
  const GRAV = 15;                                       // units/s^2, y down
  const LAUNCH_Y = 16.8, X_MIN = 1.5, X_MAX = 7.5;       // launch from just under the bottom edge
  const VY_MIN = 17.0, VY_MAX = 19.5, DRIFT = 2.0;       // up speed; sideways drift toward the middle
  const VY_JIT = 0.35;                                   // items of one wave differ in up speed by at most this
  const BURNT_APART = 1.7;                               // a burnt item's up speed sits this far from its wave's
  const RADIUS = 0.8;                                    // item radius (drawing)
  const REACH_GOOD = 0.8, REACH_BURNT = 0.7;             // a cut chops a good item within 0.8, touches a burnt one within 0.7
  const STAGGER = 14;                                    // ticks between the items of one wave (0.12 s)
  const FIRST_WAVE = 72;                                 // the first wave leaves 0.6 s after Go
  const NO_WAVE_LAST = 180;                              // no wave starts in the last 1.5 s
  const BANDS = [                                        // [until tick, a wave every (ticks), good min, good max, burnt rule]
    { to: 10 * TPS, every: 312, min: 2, max: 3, burnt: 'none' },
    { to: 30 * TPS, every: 276, min: 3, max: 4, burnt: 'alt' },
    { to: 50 * TPS, every: 240, min: 4, max: 5, burnt: 'one' },
    { to: 60 * TPS, every: 204, min: 5, max: 6, burnt: 'oneTwo' }
  ];
  const GAP = 2;                                         // at most one sample every 2 ticks (60 a second)
  const MIN_SPEED = 8;                                   // units/s: a slower piece chops nothing
  const MAX_PIECE = 6;                                   // units: a longer piece is ignored
  const LOCK = 120;                                      // ticks the knife is dull after a burnt touch (1.0 s)
  const SHARP_RUN = 10;                                  // clean chops in a row for Sharp x2
  const PREP_BONUS = 5;
  const MAX_SAMPLES = 3700;
  const swipeBonus = (c) => c === 3 ? 2 : c === 4 ? 3 : c >= 5 ? 5 : 0;
  const REVIEW_BURNT = 15, REVIEW_SAME = 20;

  // ---------- the menu check and the tuning hash ----------
  function hash(g) {
    const ids = Object.keys((g && g.ingredients) || {}).sort();
    const ds = ((g && g.dishes) || []).map((d) => [d && d.name, d && d.prep]);
    const s = JSON.stringify({ i: ids, d: ds });
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
  }
  function validate(g) {
    const p = [];
    if (!g || typeof g !== 'object') return ['game is missing.'];
    const ing = g.ingredients;
    const ids = ing && typeof ing === 'object' && !Array.isArray(ing) ? Object.keys(ing) : null;
    if (!ids) p.push('game.ingredients is missing (a list of ingredients by id).');
    else {
      if (ids.length < 4 || ids.length > 10) p.push('game.ingredients needs 4 to 10 ingredients (it has ' + ids.length + ').');
      for (const id of ids) {
        const v = ing[id];
        if (!/^[a-z0-9-]{1,24}$/.test(id)) p.push('Ingredient id "' + id + '" must be lowercase letters, digits or dashes.');
        if (!v || typeof v.label !== 'string' || !v.label.trim()) p.push('Ingredient "' + id + '" needs a label.');
        else if (v.label.length > 12) p.push('Ingredient "' + id + '" label is over 12 characters.');
        if (!v || typeof v.colour !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v.colour)) p.push('Ingredient "' + id + '" needs a 6-digit hex colour like #D8402B.');
      }
    }
    const ds = g.dishes;
    if (!Array.isArray(ds)) p.push('game.dishes is missing (a list of dishes).');
    else {
      if (ds.length < 3 || ds.length > 8) p.push('game.dishes needs 3 to 8 dishes (it has ' + ds.length + ').');
      ds.forEach((d, i) => {
        const nm = d && typeof d.name === 'string' ? d.name : '';
        if (!nm.trim()) p.push('Dish ' + (i + 1) + ' needs a name.');
        else if (nm.length > 28) p.push('Dish "' + nm + '" name is over 28 characters.');
        if (!d || !Array.isArray(d.prep) || d.prep.length < 2 || d.prep.length > 4) p.push('Dish "' + (nm || i + 1) + '" prep needs 2 to 4 ingredient ids.');
        else for (const id of d.prep) if (!ids || !ids.includes(id)) p.push('Dish "' + (nm || i + 1) + '" uses "' + id + '", which is not in game.ingredients.');
      });
    }
    if (!p.length && g.tuned !== hash(g)) p.push('The prize scores were set for a different menu. Run node bot.mjs --write.');
    return p;
  }

  // ---------- the round ----------
  const bandAt = (t) => BANDS.find((b) => t < b.to) || BANDS[BANDS.length - 1];
  const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };

  // Every wave, item, launch point and speed is fixed here from the seed, before any input.
  function create(seed, g) {
    const rnd = Seed.rng(seed >>> 0), bagR = Seed.rng((seed ^ 0x5bd1e995) >>> 0);
    const dishes = g.dishes, order = dishes.map((d, i) => i);
    let bag = [], lastD = -1;
    const nextDish = () => {
      if (!bag.length) {
        bag = order.slice();
        for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(bagR() * (i + 1)); const t = bag[i]; bag[i] = bag[j]; bag[j] = t; }
        if (bag[0] === lastD && bag.length > 1) { const t = bag[0]; bag[0] = bag[1]; bag[1] = t; }
      }
      lastD = bag.shift(); return lastD;
    };
    // the wave times are fixed; the seed shuffles a balanced list of sizes per band, so every week has the same
    // number of good and burnt items (the same difficulty all year), only their order and places change
    const times = [];
    for (let t = FIRST_WAVE; t < ROUND_TICKS - NO_WAVE_LAST; t += bandAt(t).every) times.push(t);
    const plan = new Map();
    for (const b of BANDS) {
      const ts = times.filter((t) => bandAt(t) === b), m = ts.length, sizes = [], burnts = [];
      for (let k = 0; k < m; k++) {
        sizes.push(k % 2 ? b.max : b.min);
        burnts.push(b.burnt === 'none' ? 0 : b.burnt === 'alt' ? (k % 2) : b.burnt === 'one' ? 1 : 1 + (k % 2));
      }
      shuffle(sizes, rnd); shuffle(burnts, rnd);
      ts.forEach((t, k) => plan.set(t, [sizes[k], burnts[k]]));
    }
    const items = [], waves = [];
    for (const t of times) {
      const [nGood, nBurnt] = plan.get(t);
      const d = nextDish(), prep = dishes[d].prep, wi = waves.length;
      const kinds = [];
      for (let i = 0; i < nGood; i++) kinds.push({ ing: prep[i % prep.length], burnt: false });
      for (let i = 0; i < nBurnt; i++) {
        const ingB = prep[Math.floor(rnd() * prep.length)], at = Math.floor(rnd() * (kinds.length + 1));
        kinds.splice(at, 0, { ing: ingB, burnt: true });
      }
      // launch places spread across the counter: one slot each, slots shuffled, a little jitter inside the slot
      const n = kinds.length, slot = (X_MAX - X_MIN) / n, slots = kinds.map((k, j) => j);
      shuffle(slots, rnd);
      // one toss: the wave shares an up speed (a little apart per item), so a prep ticket rises as one loose row
      const ids = [], vyW = VY_MIN + VY_JIT + rnd() * (VY_MAX - VY_MIN - 2 * VY_JIT);
      kinds.forEach((kd, j) => {
        // a burnt item flies on its own arc, above or below the row, so a clean line along the row is there to find
        const jit = (rnd() * 2 - 1) * VY_JIT, vyB = vyW > (VY_MIN + VY_MAX) / 2 ? vyW - BURNT_APART : vyW + BURNT_APART;
        const x = X_MIN + slot * (slots[j] + 0.15 + 0.7 * rnd()), vy = kd.burnt ? Math.max(VY_MIN, Math.min(VY_MAX, vyB + jit)) : vyW + jit;
        const toward = x < FIELD_W / 2 ? 1 : -1, vx = toward * rnd() * DRIFT * Math.min(1, Math.abs(FIELD_W / 2 - x) / 3);
        const it = { id: items.length, wave: wi, ing: kd.ing, burnt: kd.burnt, t0: t + j * STAGGER, x0: x, vx, vy, state: 0, spin: (rnd() - 0.5) * 6 };
        items.push(it); ids.push(it.id);
      });
      waves.push({ i: wi, dish: d, name: dishes[d].name, t0: t, good: nGood, burnt: nBurnt, items: ids, chopped: 0, missed: 0, done: false });
    }
    return {
      seed: seed >>> 0, n: 0, left: SECONDS, over: false, score: 0, log: [],
      items, waves, air: [], next: 0,
      down: false, sw: null, lastS: -GAP, lockUntil: 0, clean: 0, sharp: false,
      chopped: 0, preps: 0, bestSwipe: 0, burntTouches: 0, swipes: 0, same: 0,
      goodTotal: items.filter((i) => !i.burnt).length, burntTotal: items.filter((i) => i.burnt).length,
      ev: [], pseq: -1
    };
  }

  // where an item is at tick n (field units)
  function pos(it, n) {
    const s = (n - it.t0) / TPS;
    return { x: it.x0 + it.vx * s, y: LAUNCH_Y - it.vy * s + 0.5 * GRAV * s * s, s };
  }
  const inLast = (R) => R.n >= ROUND_TICKS - LAST_TICKS;
  const locked = (R) => R.n < R.lockUntil;

  // why a sample cannot be taken now ('' = it can)
  function check(R, x, y, ph) {
    if (R.over) return 'after the buzzer';
    if (R.log.length >= MAX_SAMPLES) return 'more than ' + MAX_SAMPLES + ' samples';
    if (!Number.isInteger(x) || !Number.isInteger(y)) return 'x and y must be whole numbers';
    if (x < 0 || x > FIELD_W * UNIT || y < 0 || y > FIELD_H * UNIT) return 'x or y off the field';
    if (R.n - R.lastS < GAP) return 'out of order (samples come at most one every ' + GAP + ' ticks)';
    if (locked(R)) return 'during a knife lock';
    if (ph === 0) return R.down ? 'a finger down while one is already down' : '';
    if (ph === 1) return R.down ? '' : 'a move with no finger down';
    if (ph === 2) return R.down ? '' : 'an up with no finger down';
    return 'phase must be 0, 1 or 2';
  }

  function endSwipe(R) {
    const sw = R.sw; R.down = false; R.sw = null;
    if (!sw) return;
    // a swipe whose 3+ pieces all move at exactly the same speed is a script, not a hand (review flag)
    if (sw.pieces.length >= 3) {
      const [d0, l0] = sw.pieces[0];
      if (sw.pieces.every(([d, l]) => l * d0 * d0 === l0 * d * d)) R.same++;
    }
  }

  // distance from point (px,py) to segment a-b, and where along it (0..1)
  function segDist(ax, ay, bx, by, px, py) {
    const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy;
    let u = L2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / L2 : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const dx = ax + vx * u - px, dy = ay + vy * u - py;
    return { d: Math.sqrt(dx * dx + dy * dy), u };
  }

  // the piece of the swipe from the previous sample to this one
  function cut(R, x, y) {
    const sw = R.sw, dxi = x - sw.x, dyi = y - sw.y, dn = R.n - sw.n, L2 = dxi * dxi + dyi * dyi;
    if (L2 > 0) sw.pieces.push([dn, L2]);
    const len = Math.sqrt(L2) / UNIT, speed = len / (dn / TPS);
    const ax = sw.x / UNIT, ay = sw.y / UNIT, bx = x / UNIT, by = y / UNIT;
    sw.x = x; sw.y = y; sw.n = R.n;
    if (len > MAX_PIECE || speed < MIN_SPEED) return;
    let burnt = null; const hits = [];
    for (const id of R.air) {
      const it = R.items[id], p = pos(it, R.n), h = segDist(ax, ay, bx, by, p.x, p.y);
      if (it.burnt) { if (h.d <= REACH_BURNT && (!burnt || h.d < burnt.d)) burnt = { it, d: h.d, p }; }
      else if (h.d <= REACH_GOOD) hits.push({ it, u: h.u, p });
    }
    const ang = Math.atan2(by - ay, bx - ax);
    if (burnt) {
      // the burnt touch wins: nothing on this cut is chopped
      R.burntTouches++; R.clean = 0; R.sharp = false; R.lockUntil = R.n + LOCK;
      R.ev.push({ type: 'burnt', id: burnt.it.id, ing: burnt.it.ing, x: burnt.p.x, y: burnt.p.y, until: R.lockUntil });
      endSwipe(R);
      return;
    }
    hits.sort((a, b) => a.u - b.u || a.it.id - b.it.id);
    const mult2 = inLast(R) ? 2 : 1;
    for (const h of hits) {
      const it = h.it; it.state = 2; R.air.splice(R.air.indexOf(it.id), 1);
      sw.chops++; R.chopped++; R.clean++;
      const c = sw.chops, sharpNow = R.sharp;
      const pts = (1 + swipeBonus(c)) * (sharpNow ? 2 : 1) * mult2;
      R.score += pts;
      if (c > R.bestSwipe) R.bestSwipe = c;
      R.ev.push({ type: 'chop', id: it.id, ing: it.ing, x: h.p.x, y: h.p.y, ang, pts, c, sharp: sharpNow, last: mult2 > 1 });
      if (!R.sharp && R.clean >= SHARP_RUN) { R.sharp = true; R.ev.push({ type: 'sharp' }); }
      const w = R.waves[it.wave]; w.chopped++;
      if (w.chopped === w.good && !w.done) {
        w.done = true; R.preps++; const pp = PREP_BONUS * mult2; R.score += pp;
        R.ev.push({ type: 'prep', wave: w.i, name: w.name, pts: pp, x: h.p.x, y: h.p.y });
      }
    }
  }

  // one knife sample at the current tick. Returns true when it was taken (and logged).
  function input(R, x, y, ph) {
    if (check(R, x, y, ph)) return false;
    if (ph === 0) { R.down = true; R.swipes++; R.sw = { x, y, n: R.n, chops: 0, pieces: [] }; }
    else { cut(R, x, y); if (ph === 2 && R.down) endSwipe(R); }
    R.log.push([R.n, x, y, ph]); R.lastS = R.n;
    return true;
  }

  // The live sampler: P = { down, x, y, seq } is the finger right now, in field units. Called once per tick
  // before tick(); it takes a sample only on even ticks, so a 120 Hz screen and a 60 Hz one give the same log.
  function pointer(R, P) {
    if (R.over || (R.n % GAP) !== 0 || R.n - R.lastS < GAP || locked(R)) return false;
    const cl = (v, hi) => Math.max(0, Math.min(hi, Math.round(v * UNIT)));
    const x = cl(P.x, FIELD_W * UNIT), y = cl(P.y, FIELD_H * UNIT);
    if (R.down) {
      if (!P.down || P.seq !== R.pseq) return P.seq !== R.pseq ? input(R, R.sw.x, R.sw.y, 2) : input(R, x, y, 2);
      if (x !== R.sw.x || y !== R.sw.y) return input(R, x, y, 1);
      return false;
    }
    if (P.down) { R.pseq = P.seq; return input(R, x, y, 0); }
    return false;
  }

  // advance one tick. Returns the events of this tick (for sound and effects; the rules never read them back).
  function tick(R) {
    const out = R.ev; R.ev = [];
    if (R.over) return out;
    R.n++;
    R.left = Math.max(0, (ROUND_TICKS - R.n) / TPS);
    if (R.lockUntil && R.n === R.lockUntil) out.push({ type: 'sharpen' });
    while (R.next < R.items.length && R.items[R.next].t0 <= R.n) {
      const it = R.items[R.next++]; it.state = 1; R.air.push(it.id);
      if (it === R.items[R.waves[it.wave].items[0]]) out.push({ type: 'wave', wave: it.wave, name: R.waves[it.wave].name });
      out.push({ type: 'launch', id: it.id });
    }
    for (let k = R.air.length - 1; k >= 0; k--) {
      const it = R.items[R.air[k]], p = pos(it, R.n);
      if (p.s > it.vy / GRAV && p.y > LAUNCH_Y) {
        R.air.splice(k, 1); it.state = 3;
        if (!it.burnt) R.waves[it.wave].missed++;
        out.push({ type: 'drop', id: it.id });
      }
    }
    if (R.n >= ROUND_TICKS) {
      R.over = true; R.left = 0;
      if (R.down) endSwipe(R);
      out.push({ type: 'buzzer' }, { type: 'end' });
    }
    return out;
  }

  const result = (R) => ({
    ok: true, score: R.score, chopped: R.chopped, preps: R.preps, bestSwipe: R.bestSwipe, burnt: R.burntTouches,
    swipes: R.swipes, samples: R.log.length, waves: R.waves.length, goodItems: R.goodTotal, burntItems: R.burntTotal,
    review: (R.burntTotal >= REVIEW_BURNT && R.chopped === R.goodTotal && R.burntTouches === 0) || R.same >= REVIEW_SAME
  });

  // Replay a log from scratch. Returns the verified result, or { ok: false, why } if the log breaks a rule.
  function replay(seed, log, g) {
    if (!Array.isArray(log)) return { ok: false, why: 'the log is not a list' };
    if (log.length > MAX_SAMPLES) return { ok: false, why: 'more than ' + MAX_SAMPLES + ' samples' };
    if (!Number.isInteger(seed) && !(typeof seed === 'number' && seed >>> 0 === seed)) return { ok: false, why: 'bad seed' };
    let R;
    try { R = create(seed, g); } catch (e) { return { ok: false, why: 'bad menu' }; }
    let i = 0;
    while (!R.over) {
      while (i < log.length && Array.isArray(log[i]) && log[i][0] === R.n) {
        const e = log[i];
        if (e.length !== 4) return { ok: false, why: 'sample ' + i + ': not [tick, x, y, phase]' };
        const why = check(R, e[1], e[2], e[3]);
        if (why) return { ok: false, why: 'sample ' + i + ': ' + why };
        input(R, e[1], e[2], e[3]); i++;
      }
      if (i < log.length) {
        const e = log[i];
        if (!Array.isArray(e) || !Number.isInteger(e[0])) return { ok: false, why: 'sample ' + i + ': not [tick, x, y, phase]' };
        if (e[0] < R.n) return { ok: false, why: 'sample ' + i + ': out of order' };
      }
      tick(R);
    }
    if (i < log.length) return { ok: false, why: 'sample ' + i + ': after the buzzer' };
    return result(R);
  }

  const api = {
    TPS, DT, SECONDS, LAST, ROUND_TICKS, LAST_TICKS, FIELD_W, FIELD_H, UNIT, GRAV, LAUNCH_Y, RADIUS, REACH_GOOD, REACH_BURNT,
    GAP, MIN_SPEED, MAX_PIECE, LOCK, SHARP_RUN, PREP_BONUS, MAX_SAMPLES, BANDS, STAGGER,
    validate, hash, create, pos, check, input, pointer, tick, replay, result, locked, inLast, swipeBonus
  };
  if (typeof module !== 'undefined') module.exports = api; else root.Round = api;
})(this);
