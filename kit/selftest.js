/* Damora Games kit: the replay self-test page script (works under the preview CSP: no inline script).
   selftest.html (in the game) loads kit/seed.js, round.js, then this. It replays the rounds recorded in node
   (selftest.json: { made, rounds: [{ seed, log, score }] }) with this browser's own maths and compares the scores.
   All matching on an iPhone means Safari and node agree, so a server replay is fair. */
(async () => {
  'use strict';
  const out = document.getElementById('out'), verdict = document.getElementById('verdict');
  try {
    const [cfg, data] = await Promise.all([
      fetch('config.json', { cache: 'no-store' }).then((r) => r.json()),
      fetch('selftest.json', { cache: 'no-store' }).then((r) => r.json())
    ]);
    let match = 0; const lines = [];
    for (const [i, r] of data.rounds.entries()) {
      const v = window.Round.replay(r.seed, r.log, cfg.game), same = v.ok && v.score === r.score;
      if (same) match++;
      lines.push(String(i + 1).padStart(2) + '  expected ' + String(r.score).padStart(4) + '  this browser ' + String(v.ok ? v.score : v.why).padStart(4) + '  ' + (same ? 'ok' : 'DIFFERENT'));
    }
    verdict.textContent = match + ' / ' + data.rounds.length + ' match';
    verdict.className = match === data.rounds.length ? 'ok' : 'bad';
    out.textContent = lines.join('\n') + '\n\nRecorded with ' + data.made + '\nThis browser: ' + navigator.userAgent;
  } catch (e) { verdict.textContent = 'Error'; verdict.className = 'bad'; out.textContent = String(e); }
})();
