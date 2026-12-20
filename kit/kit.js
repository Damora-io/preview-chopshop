/* Damora Games kit runtime (v1). Lifted from The Commons Shootout; everything a player or an owner reads comes from
   config.json beside the page, put on the page with textContent only. The game draws and plays; the kit does the
   screens around it: start, countdown, top bar, end, weekly board, claim, share card, and the rules link.
   Contract: D:\Projects\Damora\Games\kit\BUILD-BRIEF.md section 3. Never edit this file inside a game folder. */
(function () {
  'use strict';
  const VERSION = '1.0.0';
  // The one shape the kit posts to a parent page on the same origin (games.damora.ca later). Keep it in step with that checker.
  const EMBED_SHAPE = Object.freeze({ source: 'damora-game', id: '', type: '', score: 0, seconds: 0 });
  const LOCAL = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
  const Q = new URLSearchParams(location.search);
  const TEST = LOCAL && Q.get('test') === '1';
  const FOOD = ['Spicy', 'Crispy', 'Saucy', 'Smoky', 'Golden', 'Zesty', 'Toasty', 'Cheesy', 'Salty', 'Sweet', 'Tangy', 'Herby', 'Peppery', 'Fresh', 'Crunchy', 'Sizzling'];
  const TOOLS = ['Whisk', 'Ladle', 'Skillet', 'Spatula', 'Tongs', 'Apron', 'Oven', 'Grill', 'Pan', 'Pot', 'Peeler', 'Mixer', 'Griddle', 'Kettle', 'Wok', 'Tray'];

  // ---------- small helpers ----------
  const mem = {};
  const store = {
    get(k) { try { const v = localStorage.getItem(k); if (v !== null) return v; } catch (e) { /* blocked */ } return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
    set(k, v) { mem[k] = String(v); try { localStorage.setItem(k, String(v)); } catch (e) { /* blocked: kept for this visit only */ } },
    del(k) { delete mem[k]; try { localStorage.removeItem(k); } catch (e) { /* blocked */ } },
    keys() { const out = Object.keys(mem); try { for (let i = 0; i < localStorage.length; i++) out.push(localStorage.key(i)); } catch (e) { /* blocked */ } return [...new Set(out)]; }
  };
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k === 'hidden') e.hidden = !!v;
      else e.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
    return e;
  }
  const SVGNS = 'http://www.w3.org/2000/svg';
  function svg(paths, extra) {
    const s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.8'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    for (const p of paths) { const el = document.createElementNS(SVGNS, p.rect ? 'rect' : 'path'); for (const [k, v] of Object.entries(p)) if (k !== 'rect') el.setAttribute(k, v); s.appendChild(el); }
    if (extra) extra(s);
    return s;
  }
  const hexRgb = (hx) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hx || '')); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const rgba = (hx, a) => { const [r, g, b] = hexRgb(hx); return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'; };
  const fam = (s) => String(s || '').replace(/["\\;{}<>]/g, '');
  const num = (v) => (typeof v === 'number' && isFinite(v)) ? v : (typeof v === 'string' && v.trim() !== '' ? v : 0);
  const lowerFirst = (s) => String(s).charAt(0).toLowerCase() + String(s).slice(1);
  function deepFreeze(o) { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; }
  function fail(root, msg) { root.textContent = ''; root.appendChild(h('div', { class: 'dg-fail', role: 'alert', text: msg })); }

  // ---------- mount ----------
  async function mount(opts) {
    opts = opts || {};
    const root = document.getElementById('game') || document.body;
    const R = opts.round || window.Round;
    const cfgName = (LOCAL && /^[\w.-]+\.json$/.test(Q.get('config') || '')) ? Q.get('config') : 'config.json';
    let cfg;
    try { const r = await fetch(cfgName, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); cfg = await r.json(); }
    catch (e) { fail(root, 'This game could not load. Try again in a moment.'); throw new Error('config.json did not load: ' + e.message); }
    if (cfg.mode === 'live') { fail(root, 'Live mode is not built yet.'); throw new Error('live mode is not built yet'); }
    deepFreeze(cfg);
    const B = cfg.brand, G = cfg.game, P = cfg.prizes || {}, RU = cfg.rules || {}, preview = cfg.mode !== 'live';
    const tiers = (P.tiers || []).slice().sort((a, b) => b.min - a.min);
    const tierFor = (s) => tiers.find((t) => s >= t.min) || null;
    const nights = P.slowNight ? P.slowNight + 's' : '';
    const id = cfg.id;
    const K = { best: 'dg:' + id + ':best', wk: 'dg:' + id + ':wk:', name: 'dg:' + id + ':name', snd: 'dg:' + id + ':snd' };
    const weekNow = () => DGSeed.isoWeek(new Date());
    // last week's board entries go; the best score stays
    for (const k of store.keys()) if (k && k.startsWith(K.wk) && k !== K.wk + weekNow()) store.del(k);

    // colours and fonts
    const C = Object.assign({ bg: '#07113A', panel: '#122056', accent: '#DBA900', ink: '#FFFFFF', muted: '#B9C0DA', good: '#7CF08F', bad: '#FF7A6B' }, B.colours || {});
    const rs = document.documentElement.style;
    for (const k of ['bg', 'panel', 'accent', 'ink', 'muted', 'good', 'bad']) rs.setProperty('--' + k, C[k]);
    rs.setProperty('--plate', rgba(C.panel, 0.94)); rs.setProperty('--line', rgba(C.ink, 0.16)); rs.setProperty('--soft', rgba(C.ink, 0.06)); rs.setProperty('--glow', rgba(C.accent, 0.38));
    const F = B.fonts || {}, loads = [];
    for (const role of ['display', 'body']) {
      const f = F[role]; if (!f || !f.family) continue;
      rs.setProperty('--' + role, '"' + fam(f.family) + '", ' + (role === 'display' ? '"Arial Narrow", Impact, sans-serif' : 'system-ui, -apple-system, "Segoe UI", sans-serif'));
      for (const [w, file] of Object.entries(f.files || {})) {
        try { const ff = new FontFace(fam(f.family), 'url("' + encodeURI(file) + '")', { weight: w, display: 'swap' }); document.fonts.add(ff); loads.push(ff.load().catch(() => null)); } catch (e) { /* bad font entry: system font stands in */ }
      }
    }
    const fontsReady = Promise.race([Promise.all(loads), new Promise((ok) => setTimeout(ok, 3000))]).then(() => undefined);
    document.title = G.title + ' | ' + B.name;
    const meta = document.querySelector('meta[name="theme-color"]') || document.head.appendChild(h('meta', { name: 'theme-color' })); meta.setAttribute('content', C.bg);
    let fav = document.querySelector('link[rel="icon"]'); if (!fav) fav = document.head.appendChild(h('link', { rel: 'icon' })); fav.setAttribute('href', B.favicon);

    // ---------- sound (synthesised, no files). Silent when muted or when audio is not there. Never throws. ----------
    let AC = null, soundOn = store.get(K.snd) !== '0';
    function unlock() { try { if (!AC) { const A = window.AudioContext || window.webkitAudioContext; AC = A ? new A() : null; } if (AC && AC.state === 'suspended') AC.resume().catch(() => {}); } catch (e) { AC = null; } }
    function tone(f, dur, type, vol, f2) {
      try {
        if (!soundOn || !AC) return; const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
        o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
        g.gain.setValueAtTime(vol == null ? 0.2 : vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
      } catch (e) { /* no sound */ }
    }
    function noise(dur, freq, vol, q) {
      try {
        if (!soundOn || !AC) return; const t = AC.currentTime, n = Math.max(1, Math.floor(AC.sampleRate * dur)), buf = AC.createBuffer(1, n, AC.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
        const s = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = buf; fl.type = 'bandpass'; fl.frequency.value = freq; fl.Q.value = q == null ? 1.2 : q;
        g.gain.setValueAtTime(vol == null ? 0.25 : vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(fl).connect(g).connect(AC.destination); s.start(t);
      } catch (e) { /* no sound */ }
    }
    const later = (ms, fn) => setTimeout(() => { try { fn(); } catch (e) { /* no sound */ } }, ms);
    const SOUNDS = {
      tick: () => tone(880, 0.09, 'sine', 0.16),
      go: () => tone(1320, 0.18, 'square', 0.08),
      buzzer: () => { tone(185, 0.75, 'sawtooth', 0.12); tone(190, 0.75, 'square', 0.05); },
      prize: () => [523, 659, 784, 1047].forEach((f, i) => later(i * 110, () => tone(f, 0.22, 'triangle', 0.12)))
    };
    const sfx = { tone, noise, play(name) { try { if (SOUNDS[name]) SOUNDS[name](); } catch (e) { /* no sound */ } }, unlock };

    // ---------- tracking and embed ----------
    function track(event, params) { try { (window.dataLayer = window.dataLayer || []).push(Object.assign({ event: 'dg_' + event, dg_game: id }, params || {})); } catch (e) { /* ignore */ } }
    function embed(type, score, seconds) {
      try { if (window.parent === window || window.parent.location.origin !== location.origin) return; window.parent.postMessage(Object.assign({}, EMBED_SHAPE, { id, type, score: score || 0, seconds: seconds || 0 }), location.origin); } catch (e) { /* not same origin */ }
    }

    // ---------- the DOM ----------
    const stage = root.querySelector('#stage');
    const turn = h('div', { class: 'dg-turn', 'aria-live': 'polite' }, svg([{ rect: 1, x: '7', y: '2.5', width: '10', height: '19', rx: '2.2' }, { d: 'M11 18.5h2' }]), h('p', { text: 'Turn your phone upright to play' }));
    const logo = h('img', { src: B.logo, alt: B.name });
    const home = h('a', { class: 'dg-home', href: B.site, target: '_blank', rel: 'noopener', 'aria-label': B.name + ' home' }, logo);
    const hudEl = h('div', { class: 'dg-hud', id: 'dg-hud', hidden: true });
    const cells = {};
    const addCell = (cid, label) => { const b = h('b', { text: '0' }); const c = h('div', { class: 'cell', 'data-cell': cid }, h('span', { class: 'lbl', text: label }), b); hudEl.appendChild(c); cells[cid] = b; return b; };
    addCell('score', 'Score'); addCell('time', 'Time');
    const sndBtn = h('button', { class: 'dg-snd', id: 'dg-snd', type: 'button' }, svg([{ d: 'M4 9v6h4l5 4V5L8 9H4z' }, { class: 'on', d: 'M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12' }, { class: 'off', d: 'M16 9l5 6M21 9l-5 6' }]));
    const setSnd = () => { sndBtn.setAttribute('aria-pressed', String(soundOn)); sndBtn.setAttribute('aria-label', soundOn ? 'Sound on' : 'Sound off'); };
    setSnd();
    sndBtn.addEventListener('click', () => { soundOn = !soundOn; store.set(K.snd, soundOn ? '1' : '0'); setSnd(); if (soundOn) unlock(); });
    const top = h('header', { class: 'dg-top' }, home, hudEl, sndBtn);
    const tagsEl = h('div', { class: 'dg-tags', 'aria-live': 'polite' });
    const tagEls = {};
    for (const t of opts.tags || []) { tagEls[t.id] = h('span', { class: 'dg-tag', 'data-tag': t.id, hidden: true, text: t.text }); tagsEl.appendChild(tagEls[t.id]); }
    const hintEl = h('p', { class: 'dg-hint', hidden: true, text: opts.hint || '' });
    const countEl = h('div', { class: 'dg-count', 'aria-live': 'assertive', hidden: true });
    const toastEl = h('p', { class: 'dg-toast', role: 'status', hidden: true });

    // start
    const ladder = (score, compact) => h('ol', { class: 'dg-ladder', 'aria-label': 'Prizes' }, tiers.map((t) => h('li', { class: 'dg-tier' + (score != null && score >= t.min ? ' won' : '') },
      h('b', { text: String(t.min) }), h('span', { text: t.name }, compact ? null : h('small', { text: nights })))));
    const stoppedEl = h('p', { class: 'dg-stopped', hidden: true, text: 'Round stopped. You left the game.' });
    const ledeStart = h('p', { class: 'dg-lede', id: 'dg-lede', text: G.tagline });
    const bestNum = h('b'); const bestStart = h('p', { class: 'dg-best', hidden: true }, 'Your best: ', bestNum);
    const goBtn = h('button', { class: 'dg-btn main', id: 'dg-go', type: 'button', text: 'Start' });
    const rulesLink = (txt, tab) => h('a', { href: 'rules.html' + (cfgName !== 'config.json' ? '?config=' + encodeURIComponent(cfgName) : ''), class: 'dg-rules-link', target: tab ? '_blank' : null, rel: tab ? 'noopener' : null, text: txt, onclick: () => track('rules_open') });
    const startPl = h('section', { class: 'dg-plate', id: 'dg-start', 'aria-labelledby': 'dg-start-h' },
      h('p', { class: 'dg-kicker', text: B.name + ' \u00b7 ' + B.city }),
      preview ? h('p', { class: 'dg-preview', id: 'dg-preview', text: 'Preview. Example prizes, nothing is sent.' }) : null,
      stoppedEl,
      h('h1', { class: 'dg-display', id: 'dg-start-h', text: G.title }),
      ledeStart,
      tiers.length ? ladder(null) : null,
      P.weekly ? h('p', { class: 'dg-line' }, 'Top score this week: ', h('b', { text: P.weekly.name }), '.') : null,
      P.everyone ? h('p', { class: 'dg-line' }, 'Every player: ', h('b', { text: P.everyone.short }), '. Win or not.') : null,
      h('ul', { class: 'dg-how' }, (G.how || []).map((t) => h('li', { text: t }))),
      bestStart, goBtn,
      h('p', { class: 'dg-fine' }, 'Free to play. No purchase needed. ', rulesLink('Contest rules')));
    // a challenge link: ?beat=N, a whole number from 1 to 99999
    const beatRaw = Q.get('beat'); const beat = /^\d{1,5}$/.test(beatRaw || '') ? parseInt(beatRaw, 10) : 0;
    if (beat >= 1 && beat <= 99999) { ledeStart.textContent = 'Your friend scored '; ledeStart.append(h('span', { class: 'dg-beat', text: String(beat) }), '. Beat it.'); }
    const showBest = () => { const b = +(store.get(K.best) || 0); bestStart.hidden = !(b > 0); bestNum.textContent = String(b); };
    showBest();

    // end
    const shareBtn = h('button', { class: 'dg-share', id: 'dg-share', type: 'button', 'aria-label': 'Share your score' },
      svg([{ d: 'M12 15V3M7.5 7.5 12 3l4.5 4.5' }, { d: 'M5 12v6.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V12' }]), h('span', { text: 'Share' }));
    const endK = h('p', { class: 'dg-kicker', id: 'dg-end-k', text: 'Final score' });
    const endScore = h('span', { id: 'dg-end-score', text: '0' });
    const newBest = h('p', { class: 'dg-newbest', hidden: true, text: 'New best' });
    const wonName = h('b'), wonNote = h('small');
    const wonEl = h('div', { class: 'dg-won', id: 'dg-won', hidden: true }, h('span', { text: 'You won' }), wonName, wonNote);
    const gapEl = h('p', { class: 'dg-gap', id: 'dg-gap', hidden: true });
    const reviewEl = h('p', { class: 'dg-review', hidden: true, text: 'Staff check this round before a prize goes out.' });
    const statsEl = h('dl', { class: 'dg-stats', id: 'dg-stats' });
    const stripList = h('ol'); const stripYou = h('b'); const stripEl = h('button', { class: 'dg-strip', id: 'dg-strip', type: 'button', 'aria-label': 'See this week\'s board' }, stripList, h('p', {}, h('span', {}, stripYou), h('span', { text: 'See the board' })));
    const claimBtn = h('button', { class: 'dg-btn main full', id: 'dg-claim-btn', type: 'button', text: 'Claim my prize' });
    const againBtn = h('button', { class: 'dg-btn ghost', id: 'dg-again', type: 'button', text: 'Play again' });
    const ctaBtn = h('a', { class: 'dg-btn ghost', id: 'dg-cta', href: cfg.cta.url, target: '_blank', rel: 'noopener', text: cfg.cta.label, onclick: () => track('cta_click', { score: lastScore }) });
    const endPl = h('section', { class: 'dg-plate', id: 'dg-end', 'aria-labelledby': 'dg-end-h', hidden: true },
      shareBtn, endK, h('h2', { class: 'dg-display big', id: 'dg-end-h' }, endScore), newBest, wonEl, gapEl, reviewEl, statsEl, stripEl,
      h('div', { class: 'dg-row' }, claimBtn, againBtn, ctaBtn));

    // board
    const boardList = h('ol'); const meName = h('b');
    const boardPl = h('section', { class: 'dg-plate dg-board', id: 'dg-board', 'aria-labelledby': 'dg-board-h', hidden: true },
      h('p', { class: 'dg-kicker', text: 'This week' }), h('h2', { class: 'dg-display mid', id: 'dg-board-h', text: 'The board' }),
      preview ? h('p', { class: 'dg-note', id: 'dg-board-note', text: 'Example board. A live board resets every Monday.' }) : null,
      boardList,
      h('p', { class: 'dg-me' }, h('span', {}, 'Your board name: ', meName), h('button', { class: 'dg-btn ghost', id: 'dg-reroll', type: 'button', text: 'New name', onclick: () => { setName(randomName(Math.random)); renderBoard(); } })),
      h('button', { class: 'dg-back', id: 'dg-board-back', type: 'button', text: 'Back to my score', onclick: () => { boardPl.hidden = true; endPl.hidden = false; } }));

    // claim
    const claimK = h('p', { class: 'dg-kicker', id: 'dg-claim-k' });
    const claimPrize = h('span', { id: 'dg-claim-prize' });
    const claimLede = h('p', { class: 'dg-lede', id: 'dg-claim-lede' });
    const thisYear = new Date().getFullYear();
    const yearSel = h('select', { name: 'year', id: 'dg-year', required: true }, h('option', { value: '', text: 'Year' }), Array.from({ length: 101 }, (_, i) => h('option', { value: String(thisYear - i), text: String(thisYear - i) })));
    const yearOut = h('p', { class: 'dg-out', role: 'status', hidden: true });
    const step1 = h('form', { class: 'dg-form', id: 'dg-step1', novalidate: true },
      h('label', {}, h('span', { text: 'What year were you born?' }), yearSel), h('button', { class: 'dg-btn main', type: 'submit', id: 'dg-next', text: 'Next' }), yearOut);
    const guardHead = h('p', { class: 'dg-guard', id: 'dg-guard', hidden: true, text: 'A parent or guardian claims for you. Hand them the phone.' });
    const guardBox = h('input', { type: 'checkbox', name: 'guardian' });
    const guardLbl = h('label', { class: 'dg-check', id: 'dg-guard-box', hidden: true }, guardBox, h('span', { text: 'I am this player\'s parent or guardian' }));
    const qEl = h('span', { class: 'dg-q', id: 'dg-q' });
    const fromLine = () => h('small', { class: 'dg-from', text: 'From ' + B.legal + ', ' + B.address + '. Powered by Damora.' });
    const rulesBox = h('input', { type: 'checkbox', name: 'rules', required: true });
    const mailBox = h('input', { type: 'checkbox', name: 'email_ok', id: 'dg-consent-email' });
    const textBox = h('input', { type: 'checkbox', name: 'text_ok', id: 'dg-consent-text' });
    const outEl = h('p', { class: 'dg-out', id: 'dg-out', role: 'status', hidden: true });
    const step2 = h('form', { class: 'dg-form', id: 'dg-step2', novalidate: true, hidden: true },
      guardHead, guardLbl,
      h('label', { class: 'dg-hp', 'aria-hidden': 'true' }, h('span', { text: 'Website' }), h('input', { name: 'website', tabindex: '-1', autocomplete: 'off' })),
      h('label', {}, h('span', { text: 'First name' }), h('input', { name: 'name', autocomplete: 'given-name', maxlength: '60', required: true })),
      h('label', {}, h('span', { text: 'Email' }), h('input', { name: 'email', type: 'email', autocomplete: 'email', maxlength: '120', required: true })),
      h('label', {}, h('span', {}, 'Mobile number ', h('span', { class: 'opt', text: '(optional)' })), h('input', { name: 'phone', type: 'tel', autocomplete: 'tel', inputmode: 'tel', maxlength: '20' })),
      h('label', {}, h('span', {}, 'Skill question: ', qEl), h('input', { name: 'skill', inputmode: 'numeric', autocomplete: 'off', maxlength: '6', required: true, id: 'dg-skill' })),
      h('label', { class: 'dg-check' }, rulesBox, h('span', {}, 'I live in ' + (RU.regions || 'Canada') + ' and I agree to the ', rulesLink('contest rules', true), '.')),
      h('label', { class: 'dg-check' }, mailBox, h('span', {}, cfg.consent.email, fromLine())),
      h('label', { class: 'dg-check' }, textBox, h('span', {}, cfg.consent.text, fromLine())),
      h('button', { class: 'dg-btn main', type: 'submit', id: 'dg-claim-send', text: 'Claim' }), outEl);
    const cardDl = h('dl');
    const step3 = h('div', { id: 'dg-step3', hidden: true },
      h('p', { class: 'dg-sent', id: 'dg-sent', text: 'Preview. Nothing was sent.' }),
      h('div', { class: 'dg-card' }, h('h3', { text: 'What ' + B.name + ' would get' }), cardDl),
      h('button', { class: 'dg-btn ghost', type: 'button', id: 'dg-done', text: 'Done', onclick: () => { claimPl.hidden = true; endPl.hidden = false; } }));
    const claimPl = h('section', { class: 'dg-plate', id: 'dg-claim', 'aria-labelledby': 'dg-claim-h', hidden: true },
      claimK, h('h2', { class: 'dg-display mid', id: 'dg-claim-h' }, claimPrize), claimLede, step1, step2, step3,
      h('button', { class: 'dg-back', id: 'dg-claim-back', type: 'button', text: 'Back to my score', onclick: () => { claimPl.hidden = true; endPl.hidden = false; } }));

    root.append(turn, top, tagsEl, hintEl, countEl, startPl, endPl, boardPl, claimPl, toastEl);
    const plates = [startPl, endPl, boardPl, claimPl];
    const only = (pl) => { for (const p of plates) p.hidden = p !== pl; if (pl) pl.scrollTop = 0; };

    // ---------- board (preview: sample rows from the tiers and the week seed) ----------
    const randomName = (r) => FOOD[Math.floor(r() * FOOD.length)] + ' ' + TOOLS[Math.floor(r() * TOOLS.length)] + ' ' + (10 + Math.floor(r() * 90));
    const NAME_RE = /^[A-Z][a-z]+ [A-Z][a-z]+ \d{2}$/;
    let myName = store.get(K.name); if (!NAME_RE.test(myName || '')) { myName = randomName(Math.random); store.set(K.name, myName); }
    const setName = (n) => { myName = n; store.set(K.name, n); };
    const size = Math.max(3, Math.min(50, (cfg.board && cfg.board.size) || 10));
    function boardRows() {
      const r = DGSeed.rng(DGSeed.week(id + ':board', new Date())), topMin = tiers.length ? tiers[0].min : 60, rows = [];
      for (let i = 0; i < size; i++) rows.push({ name: randomName(r), score: Math.max(1, Math.round(topMin * (1.22 - i * (0.85 / size) - r() * 0.05))) });
      rows.sort((a, b) => b.score - a.score);
      const mine = +(store.get(K.wk + weekNow()) || 0);
      if (mine > 0) { rows.push({ name: myName, score: mine, you: true }); rows.sort((a, b) => b.score - a.score || (a.you ? -1 : 1)); }
      const rank = mine > 0 ? rows.findIndex((x) => x.you) + 1 : 0;
      return { rows, rank, mine };
    }
    const rowEl = (x, i) => h('li', { class: x.you ? 'you' : '' }, h('i', { text: '#' + (i + 1) }), h('span', { text: x.name + (x.you ? ' (you)' : '') }), h('b', { text: String(x.score) }));
    function renderBoard() {
      const { rows, rank } = boardRows();
      meName.textContent = myName;
      boardList.textContent = '';
      const shown = rows.slice(0, size); if (rank > size) shown[size - 1] = rows[rank - 1];
      shown.forEach((x) => boardList.appendChild(rowEl(x, rows.indexOf(x))));
      stripList.textContent = ''; rows.slice(0, 3).forEach((x, i) => stripList.appendChild(rowEl(x, i)));
      stripYou.textContent = rank ? 'You: #' + rank + ' this week' : 'Play to get on the board';
    }
    stripEl.addEventListener('click', () => { renderBoard(); only(boardPl); });

    // ---------- the round flow ----------
    let mode = 'idle', timers = [], hintDone = false, lastScore = 0, lastResult = null, lastTier = null, goAt = 0, firstScored = false, roundSeed = 0;
    const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
    const seedNow = () => (TEST && /^\d{1,9}$/.test(Q.get('seed') || '')) ? parseInt(Q.get('seed'), 10) : DGSeed.week(id, new Date());
    function playChrome(on) { hudEl.hidden = !on; tagsEl.hidden = !on; if (!on) { hintEl.hidden = true; countEl.hidden = true; for (const t of Object.values(tagEls)) t.hidden = true; } }
    function start() {
      unlock(); clearTimers();
      mode = 'count'; kit.mode = mode; stoppedEl.hidden = true; firstScored = false;
      only(null); playChrome(true);
      hud('score', 0); hud('time', R.SECONDS);
      cells.time.classList.remove('low');
      roundSeed = seedNow();
      countEl.hidden = false;
      const step = (kit.reduce ? 450 : 750);
      ['3', '2', '1', 'Go'].forEach((txt, i) => timers.push(setTimeout(() => {
        countEl.textContent = ''; countEl.appendChild(h('span', { text: txt }));
        if (i < 3) sfx.play('tick');
        else {
          sfx.play('go'); mode = 'play'; kit.mode = mode; goAt = performance.now();
          if (!hintDone && opts.hint) hintEl.hidden = false;
          timers.push(setTimeout(() => { countEl.hidden = true; }, 700));
          track('start'); embed('start', 0, 0);
          try { opts.onStart && opts.onStart(roundSeed); } catch (e) { console.error(e); }
        }
      }, i * step)));
    }
    function stop() { try { opts.onStop && opts.onStop(); } catch (e) { console.error(e); } }
    function drop() {
      if (mode !== 'count' && mode !== 'play') return;
      clearTimers(); mode = 'idle'; kit.mode = mode; playChrome(false); stop();
      stoppedEl.hidden = false; showBest(); only(startPl);
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) drop(); });
    window.addEventListener('pagehide', drop);
    goBtn.addEventListener('click', start);
    againBtn.addEventListener('click', start);

    function safeReplay(seed, log) { try { const v = R.replay(seed, log, G); return v && typeof v === 'object' ? v : { ok: false, why: 'no result' }; } catch (e) { return { ok: false, why: String(e && e.message || e) }; } }
    function finish(run) { if (mode !== 'play') return null; return showEnd(safeReplay(run.seed, run.log), {}); }
    function showEnd(v, o) {
      clearTimers(); mode = 'end'; kit.mode = mode; playChrome(false); stop();
      const sc = v.ok ? Math.max(0, Math.round(+v.score || 0)) : 0;
      lastScore = sc; lastResult = v; lastTier = v.ok ? tierFor(sc) : null;
      const old = +(store.get(K.best) || 0), isBest = sc > old;
      if (!o.noSave) {
        if (isBest) store.set(K.best, sc);
        const wk = K.wk + weekNow(); if (sc > +(store.get(wk) || 0)) store.set(wk, sc);
      }
      endScore.textContent = String(sc); newBest.hidden = !(isBest && sc > 0 && !o.noSave);
      endK.textContent = !v.ok ? 'Round not checked' : 'Final score';
      wonEl.hidden = !lastTier;
      if (lastTier) { wonName.textContent = lastTier.name; wonNote.textContent = [nights, P.terms].filter(Boolean).join('. ').replace(/\.\./g, '.'); sfx.play('prize'); }
      const next = v.ok ? tiers.slice().reverse().find((t) => sc < t.min) : null;
      gapEl.hidden = !(next || !v.ok);
      gapEl.textContent = '';
      if (!v.ok) gapEl.textContent = 'This round could not be checked, so it scores 0.';
      else if (next) gapEl.append(h('b', { text: String(next.min - sc) }), ' more points for ' + lowerFirst(next.name) + '.');
      reviewEl.hidden = !(v.ok && v.review);
      statsEl.textContent = '';
      let rows = []; try { rows = (opts.stats ? opts.stats(v.ok ? v : {}) : []) || []; } catch (e) { rows = []; }
      for (const s of rows.slice(0, 4)) statsEl.appendChild(h('div', {}, h('dt', { text: String(s.label) }), h('dd', { text: String(num(s.value)) })));
      statsEl.style.gridTemplateColumns = 'repeat(' + Math.max(1, Math.min(4, rows.length)) + ', 1fr)';
      statsEl.hidden = !rows.length;
      const canClaim = v.ok && (lastTier || P.everyone);
      claimBtn.hidden = !canClaim;
      claimBtn.textContent = lastTier ? 'Claim my prize' : (P.everyone ? 'Claim: ' + P.everyone.short : 'Claim');
      renderBoard(); showBest(); only(endPl);
      track('end', { score: sc, tier: lastTier ? lastTier.id : 'none' }); embed('end', sc, R.SECONDS);
      setTimeout(() => { try { (canClaim ? claimBtn : againBtn).focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 400);
      return v;
    }

    // ---------- claim ----------
    let ask = null, who = 'adult';
    function newQuestion() { const a = 3 + Math.floor(Math.random() * 7), b = 3 + Math.floor(Math.random() * 7), c = 5 + Math.floor(Math.random() * 16), d = 2 + Math.floor(Math.random() * 8); ask = { text: '(' + a + ' x ' + b + ') + ' + c + ' - ' + d + ' =', ans: a * b + c - d }; qEl.textContent = ask.text; }
    const say = (el, t) => { el.textContent = t || ''; el.hidden = !t; };
    function openClaim() {
      if (!lastResult || !lastResult.ok) return;
      claimK.textContent = (lastTier ? 'Your prize' : 'Every player') + ' \u00b7 score ' + lastScore;
      claimPrize.textContent = lastTier ? lastTier.name : (P.everyone ? P.everyone.name : '');
      claimLede.textContent = lastTier && P.everyone ? 'Plus every player\'s offer: ' + P.everyone.short + '.' : (nights ? 'Good on ' + nights + '. ' + (P.terms || '') : (P.terms || ''));
      step1.reset(); step2.reset(); step1.hidden = false; step2.hidden = true; step3.hidden = true; say(yearOut, ''); say(outEl, '');
      only(claimPl); track('claim_open', { tier: lastTier ? lastTier.id : 'everyone' });
      setTimeout(() => { try { yearSel.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 50);
    }
    claimBtn.addEventListener('click', openClaim);
    step1.addEventListener('submit', (e) => {
      e.preventDefault();
      const y = parseInt(yearSel.value, 10); if (!y) { say(yearOut, 'Pick the year you were born.'); return; }
      // the year is never stored or sent: only adult or guardian. Lowest possible age, so a birthday later this year counts as under.
      who = (thisYear - y - 1) >= (RU.adultAge || 18) ? 'adult' : 'guardian';
      guardHead.hidden = who !== 'guardian'; guardLbl.hidden = who !== 'guardian'; guardBox.required = who === 'guardian';
      newQuestion(); step1.hidden = true; step2.hidden = false; claimPl.scrollTop = 0;
      setTimeout(() => { try { step2.elements.name.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }, 50);
    });
    step2.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = step2.elements, name = f.name.value.trim(), email = f.email.value.trim(), phone = f.phone.value.trim();
      if (who === 'guardian' && !guardBox.checked) return say(outEl, 'Tick the box to say you are the parent or guardian.');
      if (!name) return say(outEl, 'Add your first name.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return say(outEl, 'Add an email we could reach you at.');
      if (phone && !/^[0-9 ()+.-]{10,20}$/.test(phone)) return say(outEl, 'Check the mobile number, or leave it empty.');
      if (parseInt(f.skill.value.replace(/[^\d-]/g, ''), 10) !== ask.ans) return say(outEl, 'Not quite. Try again.');
      if (!rulesBox.checked) return say(outEl, 'Tick the box to agree to the contest rules.');
      say(outEl, '');
      const bot = !!f.website.value;
      cardDl.textContent = '';
      const prize = [lastTier ? lastTier.name : null, P.everyone ? P.everyone.short : null].filter(Boolean).join(' + ');
      const rowsC = [['Name', name], ['Email', email], ['Mobile', phone || 'Not given'], ['Email offers', mailBox.checked ? 'Yes' : 'No'], ['Text offers', textBox.checked ? 'Yes' : 'No'],
        ['Claimed by', who === 'adult' ? 'The player (adult)' : 'A parent or guardian'], ['Score', String(lastScore)], ['Prize', prize], ['Week', weekNow()], ['Check', 'Checked by replaying the round']];
      if (bot) rowsC.push(['Note', 'Hidden field filled: held for staff']);
      for (const [k, v] of rowsC) cardDl.append(h('dt', { text: k }), h('dd', { text: v }));
      step2.hidden = true; step3.hidden = false; claimPl.scrollTop = 0;
      // preview: no network request at all for a claim
      track('claim_done', { preview: true });
    });

    // ---------- share card (made on this device; nothing is uploaded by us) ----------
    const loadImg = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
    const shareURL = (score) => { const u = new URL('.', document.baseURI); u.searchParams.set('beat', String(score)); u.searchParams.set('utm_source', 'share'); u.searchParams.set('utm_medium', 'social'); u.searchParams.set('utm_campaign', id); return u.href; };
    async function makeCard(score, tier) {
      const c = document.createElement('canvas'); c.width = 1080; c.height = 1920; const g = c.getContext('2d');
      await fontsReady;
      const D = getComputedStyle(document.documentElement).getPropertyValue('--display').trim() || 'sans-serif', T = getComputedStyle(document.documentElement).getPropertyValue('--body').trim() || 'sans-serif';
      const S = cfg.share || {};
      g.fillStyle = /^#[0-9a-f]{6}$/i.test(S.bg || '') ? S.bg : C.bg; g.fillRect(0, 0, 1080, 1920);
      const glow = g.createRadialGradient(540, 760, 60, 540, 760, 900); glow.addColorStop(0, rgba(C.panel, 0.95)); glow.addColorStop(1, rgba(C.panel, 0)); g.fillStyle = glow; g.fillRect(0, 0, 1080, 1920);
      g.fillStyle = C.accent; g.fillRect(140, 470, 800, 4);
      const lg = await loadImg(B.logo);
      if (lg) { const w = Math.min(440, lg.width * (190 / lg.height)), hh = w * lg.height / lg.width; g.drawImage(lg, (1080 - w) / 2, 220 - hh / 2 + 40, w, hh); }
      g.textAlign = 'center'; g.fillStyle = C.ink;
      g.font = '700 84px ' + D; g.fillText(String(G.title).toUpperCase(), 540, 580, 960);
      g.font = '700 46px ' + T; g.fillStyle = C.muted; g.fillText('I scored', 540, 720);
      g.font = '700 380px ' + D; g.fillStyle = C.ink; g.shadowColor = rgba(C.accent, 0.8); g.shadowBlur = 60; g.fillText(String(score), 540, 1080, 1000); g.shadowBlur = 0;
      g.font = '700 46px ' + T; g.fillStyle = C.muted; g.fillText('in ' + R.SECONDS + ' seconds', 540, 1160);
      if (tier) {
        g.fillStyle = C.accent; g.beginPath(); if (g.roundRect) g.roundRect(110, 1230, 860, 150, 28); else g.rect(110, 1230, 860, 150); g.fill();
        g.fillStyle = C.bg; g.font = '800 30px ' + T; g.fillText('I WON', 540, 1282); g.font = '700 58px ' + D; g.fillText(String(tier.name).toUpperCase(), 540, 1348, 800);
      }
      g.fillStyle = C.ink; g.font = '700 96px ' + D; g.fillText(String(S.line || '').toUpperCase(), 540, 1560, 960);
      g.fillStyle = C.accent; g.font = '700 48px ' + T; g.fillText(String(S.url || ''), 540, 1670, 960);
      g.fillStyle = C.muted; g.font = '400 36px ' + T; g.fillText(B.handle + '  \u00b7  ' + B.city, 540, 1750, 960);
      return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
    }
    let toastT = 0;
    function toast(msg) { toastEl.textContent = msg; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 2600); }
    shareBtn.addEventListener('click', async () => {
      if (!lastResult) return;
      const score = lastScore, tier = lastTier, url = shareURL(score);
      const text = 'I scored ' + score + ' in ' + G.title + (tier ? ' and won ' + lowerFirst(tier.name) : '') + '. ' + (cfg.share.line || '') + ' ' + B.handle;
      track('share_click', { score });
      const copy = async () => { await navigator.clipboard.writeText(text + ' ' + url); toast('Copied. Paste it anywhere to challenge a friend.'); track('share', { method: 'copy' }); };
      try {
        const blob = await makeCard(score, tier);
        const file = blob && new File([blob], String(id) + '-' + score + '.jpg', { type: 'image/jpeg' });
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: text + ' ' + url }); track('share', { method: 'card' }); return; }
        if (navigator.share) { await navigator.share({ text, url }); track('share', { method: 'link' }); return; }
        await copy();
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        try { await copy(); } catch (e2) { toast('Sharing did not work on this device.'); }
      }
    });

    // ---------- the kit object the game gets ----------
    function hud(cid, value) {
      const b = cells[cid] || addCell(cid, String(cid).charAt(0).toUpperCase() + String(cid).slice(1));
      const txt = String(num(value));
      if (b.textContent !== txt) {
        b.textContent = txt;
        if (cid === 'score') { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); if (mode === 'play' && !firstScored && +value > 0) { firstScored = true; embed('first_score', +value, Math.round((performance.now() - goAt) / 100) / 10); } }
        if (cid === 'time' && mode === 'play') { const n = +value; if (n <= R.LAST) { b.classList.add('low'); if (n > 0) sfx.play('tick'); } }
      }
    }
    const iconCache = {};
    function icon(iid) {
      if (iconCache[iid]) return iconCache[iid];
      iconCache[iid] = new Promise((ok) => {
        const safe = String(iid).replace(/[^\w-]/g, '');
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = () => {   // a missing drawing never blocks a rebrand: a disc in the accent colour with the first two letters
          const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
          g.fillStyle = C.accent; g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
          g.fillStyle = C.bg; g.font = '700 54px ' + (getComputedStyle(document.documentElement).getPropertyValue('--display').trim() || 'sans-serif'); g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(safe.replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase() || '?', 64, 68);
          const j = new Image(); j.onload = () => ok(j); j.onerror = () => ok(null); j.src = c.toDataURL('image/png');
        };
        i.src = 'assets/icons/' + safe + '.svg';
      });
      return iconCache[iid];
    }
    const kit = {
      VERSION, config: cfg, colours: Object.freeze(Object.assign({}, C)), fontsReady, mode,
      reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
      hud, tag(tid, on) { if (tagEls[tid]) tagEls[tid].hidden = !on; }, hint(on) { hintEl.hidden = !on; if (!on && mode === 'play') hintDone = true; },
      sfx, icon, finish, track, toast, embedShape: EMBED_SHAPE, start
    };
    kit.mode = mode;

    // ---------- test hooks: localhost with ?test=1 only ----------
    if (TEST) {
      const fake = (kind) => ({ ok: true, score: kind === 'prize' ? (tiers.length ? tiers[0].min + 7 : 42) : (tiers.length ? Math.max(0, tiers[tiers.length - 1].min - 12) : 0), review: false });
      const fillClaim = () => {
        openClaim(); yearSel.value = String(thisYear - 30); step1.requestSubmit();
        const f = step2.elements; f.name.value = 'Sam'; f.email.value = 'sam@example.com'; f.phone.value = '905 555 0142'; f.skill.value = String(ask.ans); rulesBox.checked = true; mailBox.checked = true;
        step2.requestSubmit();
      };
      const show = (state) => {
        clearTimers();
        if (state === 'start') { mode = 'idle'; kit.mode = mode; playChrome(false); stop(); showBest(); only(startPl); }
        else if (state === 'end-prize') showEnd(fake('prize'), { noSave: true });
        else if (state === 'end-none') showEnd(fake('none'), { noSave: true });
        else if (state === 'claim') { showEnd(fake('prize'), { noSave: true }); openClaim(); }
        else if (state === 'claim-form') { showEnd(fake('prize'), { noSave: true }); openClaim(); yearSel.value = String(thisYear - 30); step1.requestSubmit(); }
        else if (state === 'claim-done') { showEnd(fake('prize'), { noSave: true }); fillClaim(); }
        else if (state === 'board') { showEnd(fake('prize'), { noSave: true }); renderBoard(); only(boardPl); }
        return state;
      };
      const endWith = (run) => { const keep = store.get(K.best), keepW = store.get(K.wk + weekNow()); const v = showEnd(safeReplay(run.seed, run.log), {}); if (keep === null) store.del(K.best); else store.set(K.best, keep); if (keepW === null) store.del(K.wk + weekNow()); else store.set(K.wk + weekNow(), keepW); showBest(); return v; };
      window.__dg = { kit, show, endWith, makeCard: (s, t) => makeCard(s, t), seed: seedNow, store: { keys: K, get: store.get, set: store.set }, ask: () => ask, week: weekNow, get mode() { return mode; } };
      const sc = Q.get('screen');
      if (sc && /^(start|end-prize|end-none|claim|claim-form|claim-done|board)$/.test(sc)) setTimeout(() => show(sc), 30);
    }
    return kit;
  }

  window.DGKit = { VERSION, mount };
})();
