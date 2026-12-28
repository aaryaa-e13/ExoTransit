/* ExoTransit - util.js
 * Shared numeric helpers: seeded RNG, robust statistics.
 * Every module attaches to the global ET namespace so the app runs
 * straight from file:// in a browser and also under Node for tests.
 */
(function (ET) {
  'use strict';

  // Mulberry32: small, fast, seedable PRNG so simulated targets are reproducible.
  function rng(seed) {
    let a = seed >>> 0;
    const next = function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let spare = null;
    next.gauss = function () { // Box-Muller
      if (spare !== null) { const s = spare; spare = null; return s; }
      let u = 0, v = 0;
      while (u === 0) u = next();
      v = next();
      const r = Math.sqrt(-2 * Math.log(u));
      spare = r * Math.sin(2 * Math.PI * v);
      return r * Math.cos(2 * Math.PI * v);
    };
    return next;
  }

  function median(arr) {
    const n = arr.length;
    if (n === 0) return NaN;
    const a = Float64Array.from(arr).sort();
    const m = n >> 1;
    return n % 2 ? a[m] : 0.5 * (a[m - 1] + a[m]);
  }

  // Median absolute deviation scaled to a Gaussian sigma.
  function mad(arr, med) {
    if (med === undefined) med = median(arr);
    const d = new Float64Array(arr.length);
    for (let i = 0; i < arr.length; i++) d[i] = Math.abs(arr[i] - med);
    return 1.4826 * median(d);
  }

  function mean(arr) {
    let s = 0;
    for (let i = 0; i < arr.length; i++) s += arr[i];
    return s / arr.length;
  }

  function std(arr, m) {
    if (m === undefined) m = mean(arr);
    let s = 0;
    for (let i = 0; i < arr.length; i++) s += (arr[i] - m) * (arr[i] - m);
    return Math.sqrt(s / Math.max(1, arr.length - 1));
  }

  // Point-to-point scatter: robust noise estimate that ignores slow trends.
  function cdpp(flux) {
    const d = new Float64Array(flux.length - 1);
    for (let i = 1; i < flux.length; i++) d[i - 1] = flux[i] - flux[i - 1];
    return mad(d, 0) / Math.SQRT2;
  }

  function linspace(a, b, n) {
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = a + (b - a) * i / (n - 1);
    return out;
  }

  // Phase in [-0.5, 0.5) with transit centre at 0.
  function phaseOf(t, period, t0) {
    let p = ((t - t0) / period) % 1;
    if (p < -0.5) p += 1;
    if (p >= 0.5) p -= 1;
    return p;
  }

  function now() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }

  // Yield to the event loop so the UI can repaint during long jobs.
  function tick() { return new Promise(function (r) { setTimeout(r, 0); }); }

  ET.util = { rng, median, mad, mean, std, cdpp, linspace, phaseOf, now, tick };
})(typeof globalThis !== 'undefined' ? (globalThis.ET = globalThis.ET || {}) : (window.ET = window.ET || {}));
