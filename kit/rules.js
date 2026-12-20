/* Damora Games kit: the contest rules page, filled from config.json beside it (textContent only).
   A DRAFT template: a Canadian lawyer reads it once before any game runs with real prizes. */
(function () {
  'use strict';
  const LOCAL = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
  const Q = new URLSearchParams(location.search);
  const cfgName = (LOCAL && /^[\w.-]+\.json$/.test(Q.get('config') || '')) ? Q.get('config') : 'config.json';
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, String(v)); }
    for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
    return e;
  }
  const money = (v) => '$' + Math.round(+v || 0);
  const isUrl = (s) => /^https?:\/\//.test(String(s || ''));
  const fam = (s) => String(s || '').replace(/["\\;{}<>]/g, '');
  async function run() {
    const main = document.getElementById('rules');
    let c;
    try { const r = await fetch(cfgName, { cache: 'no-store' }); c = await r.json(); } catch (e) { main.textContent = 'The rules could not load. Try again in a moment.'; return; }
    const B = c.brand, G = c.game, P = c.prizes || {}, R = c.rules || {}, preview = c.mode !== 'live';
    const col = B.colours || {}, rs = document.documentElement.style;
    for (const k of ['bg', 'panel', 'accent', 'ink', 'muted', 'bad']) if (col[k]) rs.setProperty('--' + k, col[k]);
    for (const role of ['display', 'body']) {
      const f = (B.fonts || {})[role]; if (!f) continue;
      rs.setProperty('--' + role, '"' + fam(f.family) + '", ' + (role === 'display' ? '"Arial Narrow", sans-serif' : 'system-ui, sans-serif'));
      for (const [w, file] of Object.entries(f.files || {})) { try { const ff = new FontFace(fam(f.family), 'url("' + encodeURI(file) + '")', { weight: w }); document.fonts.add(ff); ff.load().catch(() => {}); } catch (e) { /* system font */ } }
    }
    document.title = 'Contest rules | ' + G.title;
    const fav = document.querySelector('link[rel="icon"]'); if (fav && B.favicon) fav.setAttribute('href', B.favicon);
    const tiers = (P.tiers || []).slice().sort((a, b) => b.min - a.min);
    const nights = P.slowNight ? P.slowNight + 's' : '';
    const per = R.onePer || 'week';
    const contact = [B.email, B.phone].filter(Boolean).join(' or ');
    const back = './' + (cfgName !== 'config.json' ? '?config=' + encodeURIComponent(cfgName) : '');
    const rows = [];
    for (const t of tiers) rows.push(h('tr', {}, h('td', { text: t.min + ' or more' }), h('td', { text: t.name + (nights ? ' (' + nights + ')' : '') }), h('td', { text: money(t.value) }), h('td', { text: String(t.perWeek) + ' per week' })));
    if (P.weekly) rows.push(h('tr', {}, h('td', { text: 'Top score of the week' }), h('td', { text: P.weekly.name }), h('td', { text: money(P.weekly.value) }), h('td', { text: String(P.weekly.count || 1) + ' per week' })));
    if (P.everyone) rows.push(h('tr', {}, h('td', { text: 'Any score' }), h('td', { text: P.everyone.name }), h('td', { text: money(P.everyone.value) }), h('td', { text: 'Every player who claims' })));
    const privacy = isUrl(R.privacyUrl) ? h('a', { href: R.privacyUrl, rel: 'noopener', text: 'our privacy page' }) : h('span', { text: 'our privacy page ' + (R.privacyUrl || '') });
    main.textContent = '';
    main.append(
      h('h1', { text: G.title + ': contest rules' }),
      preview ? h('p', { class: 'draft', id: 'draft', text: 'Draft. Example prizes. Not a live contest.' }) : null,
      h('h2', { text: '1. Who runs it' }),
      h('p', { text: B.legal + ', ' + B.address + '. Questions: ' + contact + '. The game is built and run for ' + B.name + ' by Damora.' }),
      h('h2', { text: '2. Dates' }),
      h('p', { text: 'The contest runs from ' + R.start + ' to ' + R.end + ', Eastern Time. ' + B.name + ' can end or change it early with notice on this page. Prizes already won stay won.' }),
      h('h2', { text: '3. Who can enter' }),
      h('p', { text: 'Open to residents of ' + R.regions + '. Players under ' + R.adultAge + ' need a parent or guardian to claim a prize for them. Staff of ' + B.name + ' and their households can play for fun but cannot win prizes.' }),
      h('h2', { text: '4. No purchase needed' }),
      h('p', { text: 'Playing is free. You do not need to buy anything or book anything to play or to win.' }),
      h('h2', { text: '5. How to win' }),
      h('p', { text: 'It is a game of skill. Prizes go by score only, never by chance. Every player gets the same round all week, so every score is earned on the same round. If your checked score reaches a prize level, you can claim that prize.' }),
      h('div', { class: 'scroll' }, h('table', { id: 'prize-table' }, h('thead', {}, h('tr', {}, ['Score', 'Prize', 'Approx. value', 'How many'].map((t) => h('th', { text: t })))), h('tbody', {}, rows))),
      h('p', { text: 'You get the highest prize your score reaches. One prize per person per ' + per + '. The top score of the week (the weekly board resets every Monday) wins the weekly prize. Prizes are ' + (nights ? 'good on ' + nights + ', ' : '') + (P.terms || '') + ' They cannot be exchanged for cash and expire ' + R.expiryDays + ' days after they are confirmed. If a week\'s prizes run out, scores still count on the board.' }),
      h('h2', { text: '6. Checking scores' }),
      h('p', { text: 'Every claimed round is replayed from the moves you made. A prize goes out only if the replay gives the same score. Rounds that look automated or edited are refused, and staff check flagged rounds before a prize goes out.' }),
      h('h2', { text: '7. Claiming' }),
      h('p', { text: 'Claim from the score screen: your birth year (to know if a parent or guardian claims; the year is never kept), your first name and email, and your mobile number if you want texts. Then answer a short skill question with a number. ' + B.name + ' confirms the prize by email.' }),
      h('h2', { text: '8. Your information' }),
      h('p', {}, 'We collect your first name, email and, if you give it, your mobile number, to check and deliver your prize. ' + B.name + ' gets it; Damora runs the game for them and keeps nothing for itself. We only send you offers if you tick a box for email or text, and you can stop any time: unsubscribe in any email or reply STOP to a text. To have your information deleted, email ' + (B.email || B.name) + '. See ', privacy, '.'),
      h('h2', { text: '9. Platforms' }),
      h('p', { text: 'This contest is not sponsored, endorsed or administered by Meta, Instagram or TikTok.' }),
      h('h2', { text: '10. The fine print' }),
      h('p', { text: B.name + ' is not responsible for claims that do not arrive because of network or device problems. Decisions about scores and prizes are final. These rules follow the laws of ' + R.regions + ' and Canada.' }),
      h('a', { class: 'back', href: back, text: 'Back to the game' }));
  }
  run();
})();
