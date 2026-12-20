/* Damora Games kit: the week seed. Pure code (UMD), no DOM, no clock of its own.
   DGSeed.rng(seed)      mulberry32: a function that returns a number from 0 to 1, the same series for the same seed.
   DGSeed.week(id, date) a whole number from the game id and the ISO week of `date` (UTC). Every player gets the
                         same round all week: that keeps the weekly board fair and the game pure skill.
   DGSeed.isoWeek(date)  "2026-W51", the key the board and the week best are stored under. */
(function (root) {
  'use strict';
  function rng(seed) {
    let a = (seed >>> 0) || 0x9e3779b9;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function isoWeek(date) {
    const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const day = d.getUTCDay() || 7;            // Monday 1 ... Sunday 7
    d.setUTCDate(d.getUTCDate() + 4 - day);    // the Thursday of this week decides the year
    const y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const wk = Math.ceil(((d - y0) / 86400000 + 1) / 7);
    return d.getUTCFullYear() + '-W' + String(wk).padStart(2, '0');
  }
  function hash(str) {            // FNV-1a, 32 bit
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }
  function week(id, date) {
    const n = hash(String(id) + '|' + isoWeek(date || new Date())) % 2147483647;
    return n || 1;
  }
  const api = { rng, week, isoWeek, hash };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DGSeed = api;
})(this);
