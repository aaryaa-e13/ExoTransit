/* ExoTransit - bls.js
 * Box Least Squares periodogram (Kovacs, Zucker & Mazeh 2002) with
 * phase-binning, a uniform-frequency period grid, periodogram detrending for a
 * fair Signal Detection Efficiency (SDE), and a fine refinement pass.
 */
(function (ET) {
  'use strict';
  const U = ET.util;

  const DEFAULT_DURATIONS = [0.03, 0.045, 0.06, 0.08, 0.1, 0.13, 0.17, 0.22, 0.3];

  /** Prepare weighted, mean-subtracted data once per search. */
  function prepare(time, flux, err) {
    const n = time.length;
    const w = new Float64Array(n), y = new Float64Array(n);
    let W = 0, Wy = 0;
    for (let i = 0; i < n; i++) {
      const e = err[i] > 0 ? err[i] : 1e-3;
      w[i] = 1 / (e * e);
      y[i] = flux[i] - 1;
      W += w[i]; Wy += w[i] * y[i];
    }
    const ybar = Wy / W;
    for (let i = 0; i < n; i++) y[i] -= ybar;
    return { time, w, y, W, n, tref: time[0] };
  }

  /**
   * Evaluate the best box for one trial period.
   * Returns { power (delta chi^2), depth, depthErr, snr, duration, t0, nIn }.
   */
  function evalPeriod(D, P, durations, binsOverride) {
    const dmin = durations[0];
    const nb = binsOverride || Math.min(4000, Math.max(200, Math.round(4 * P / dmin)));
    const bw = new Float64Array(nb), by = new Float64Array(nb), bn = new Int32Array(nb);
    const { time, w, y, n, tref, W } = D;
    const invP = 1 / P;
    for (let i = 0; i < n; i++) {
      let ph = (time[i] - tref) * invP;
      ph -= Math.floor(ph);
      const b = (ph * nb) | 0;
      bw[b] += w[i]; by[b] += w[i] * y[i]; bn[b]++;
    }
    let best = { power: 0 };
    for (const d of durations) {
      const q = d / P;
      if (q > 0.15) continue;
      const m = Math.max(1, Math.round(q * nb));
      let sw = 0, sy = 0, sn = 0;
      for (let k = 0; k < m; k++) { sw += bw[k]; sy += by[k]; sn += bn[k]; }
      for (let j = 0; j < nb; j++) {
        if (sy < 0 && sn >= 3 && sw < W) {
          const pow = sy * sy * W / (sw * (W - sw));
          if (pow > best.power) {
            best = { power: pow, sw, sy, j, m, nb, duration: m / nb * P, nIn: sn };
          }
        }
        const out = j, inn = (j + m) % nb;   // slide window by one bin (circular)
        sw += bw[inn] - bw[out]; sy += by[inn] - by[out]; sn += bn[inn] - bn[out];
      }
    }
    if (!best.sw) return { power: 0, depth: 0, snr: 0, duration: durations[0], t0: tref, nIn: 0 };
    const depth = -best.sy * W / (best.sw * (W - best.sw));
    const depthErr = Math.sqrt(1 / best.sw + 1 / (W - best.sw));
    let t0 = tref + ((best.j + best.m / 2) / best.nb) * P;
    while (t0 - P >= tref) t0 -= P;
    return { power: best.power, depth, depthErr, snr: depth / depthErr,
             duration: best.duration, t0, nIn: best.nIn, period: P };
  }

  function runningMedian(arr, half) {
    const n = arr.length, out = new Float64Array(n);
    const step = Math.max(1, Math.floor(half / 8));
    const knots = [], vals = [];
    for (let i = 0; i < n; i += step) {
      const a = Math.max(0, i - half), b = Math.min(n, i + half + 1);
      knots.push(i); vals.push(U.median(arr.subarray(a, b)));
    }
    let k = 0;
    for (let i = 0; i < n; i++) {
      while (k < knots.length - 2 && knots[k + 1] < i) k++;
      const a = knots[k], b = knots[Math.min(k + 1, knots.length - 1)];
      const w = b === a ? 0 : (i - a) / (b - a);
      out[i] = vals[k] * (1 - w) + vals[Math.min(k + 1, vals.length - 1)] * w;
    }
    return out;
  }

  /**
   * Full search. params: { pMin, pMax, nPeriods, durations }.
   * onProgress(fraction) is called between chunks; returns a Promise.
   */
  async function search(time, flux, err, params, onProgress) {
    const D = prepare(time, flux, err);
    const baseline = time[time.length - 1] - time[0];
    const pMin = Math.max(0.3, params.pMin || 0.5);
    const pMax = Math.min(params.pMax || baseline / 2, baseline / 2);
    const nP = params.nPeriods || 8000;
    const durations = (params.durations || DEFAULT_DURATIONS).slice().sort(function (a, b) { return a - b; });
    const fMin = 1 / pMax, fMax = 1 / pMin;
    const periods = new Float64Array(nP), power = new Float64Array(nP);
    const results = new Array(nP);
    const CHUNK = 250;
    for (let i = 0; i < nP; i++) {
      const f = fMax - (fMax - fMin) * i / (nP - 1);       // ascending period order
      periods[i] = 1 / f;
      const r = evalPeriod(D, periods[i], durations);
      power[i] = r.power; results[i] = r;
      if (i % CHUNK === CHUNK - 1) {
        if (onProgress) onProgress(0.9 * i / nP);
        await U.tick();
      }
    }
    // Detrend the periodogram (BLS power grows with period) and compute SDE.
    const trend = runningMedian(power, Math.max(25, Math.round(nP / 60)));
    const resid = new Float64Array(nP);
    for (let i = 0; i < nP; i++) resid[i] = power[i] - trend[i];
    let iBest = 0;
    for (let i = 1; i < nP; i++) if (resid[i] > resid[iBest]) iBest = i;
    const mu = U.mean(resid), sd = U.std(resid, mu) || 1;
    const sdeArr = new Float64Array(nP);
    for (let i = 0; i < nP; i++) sdeArr[i] = (resid[i] - mu) / sd;

    // Refinement: fine period grid and finer durations around the peak.
    const df = (fMax - fMin) / (nP - 1);
    const fBest = 1 / periods[iBest];
    const coarse = results[iBest];
    const dFine = [];
    for (let k = 0; k < 13; k++) dFine.push(Math.max(durations[0] * 0.6, coarse.duration * (0.55 + 0.075 * k)));
    let best = coarse;
    for (let k = -40; k <= 40; k++) {
      const P = 1 / (fBest + k * df / 20);
      const r = evalPeriod(D, P, dFine, Math.min(6000, Math.max(400, Math.round(12 * P / dFine[0]))));
      if (r.power > best.power) best = r;
    }
    if (onProgress) onProgress(1);
    return {
      periods, power, sde: sdeArr, best,
      SDE: sdeArr[iBest],
      grid: { pMin, pMax, nPeriods: nP, durations }
    };
  }

  ET.bls = { search, evalPeriod, prepare, DEFAULT_DURATIONS };
})(typeof globalThis !== 'undefined' ? (globalThis.ET = globalThis.ET || {}) : (window.ET = window.ET || {}));
