/* ExoTransit - preprocess.js
 * Normalisation, gap-aware robust detrending (Tukey biweight sliding window,
 * as in the "wotan" package) and one-sided sigma clipping.
 */
(function (ET) {
  'use strict';
  const U = ET.util;

  /** Split indices into continuous segments wherever the time gap exceeds maxGap days. */
  function segments(time, maxGap) {
    const segs = [];
    let start = 0;
    for (let i = 1; i < time.length; i++) {
      if (time[i] - time[i - 1] > maxGap) { segs.push([start, i]); start = i; }
    }
    segs.push([start, time.length]);
    return segs;
  }

  /** Tukey biweight location of an array (robust to transits and outliers). */
  function biweightLocation(vals, c, iters) {
    let loc = U.median(vals);
    for (let it = 0; it < iters; it++) {
      const m = U.mad(vals, loc) || 1e-12;
      let sw = 0, swx = 0;
      for (let i = 0; i < vals.length; i++) {
        const u = (vals[i] - loc) / (c * m);
        if (u * u < 1) {
          const w = (1 - u * u) * (1 - u * u);
          sw += w; swx += w * vals[i];
        }
      }
      if (sw === 0) break;
      const nl = swx / sw;
      if (Math.abs(nl - loc) < 1e-10) { loc = nl; break; }
      loc = nl;
    }
    return loc;
  }

  /**
   * Robust local quadratic: weighted least-squares fit of a + b*x + c*x^2 in the
   * window, re-weighted with Tukey biweight on the residuals so transits and
   * flares are ignored. Unlike a plain sliding location it follows curvature,
   * which matters for fast-rotating spotted stars.
   */
  function robustQuadAt(ts, fs, tc, c, iters) {
    const n = ts.length;
    const w = new Float64Array(n).fill(1);
    let a0 = U.median(fs), a1 = 0, a2 = 0;
    const res = new Float64Array(n);
    for (let it = 0; it < iters; it++) {
      // Solve 3x3 normal equations.
      let S0 = 0, S1 = 0, S2 = 0, S3 = 0, S4 = 0, T0 = 0, T1 = 0, T2 = 0;
      for (let i = 0; i < n; i++) {
        const x = ts[i] - tc, x2 = x * x, wi = w[i], y = fs[i];
        S0 += wi; S1 += wi * x; S2 += wi * x2; S3 += wi * x2 * x; S4 += wi * x2 * x2;
        T0 += wi * y; T1 += wi * x * y; T2 += wi * x2 * y;
      }
      const det = S0 * (S2 * S4 - S3 * S3) - S1 * (S1 * S4 - S3 * S2) + S2 * (S1 * S3 - S2 * S2);
      if (!isFinite(det) || Math.abs(det) < 1e-30 || S0 < 5) break;
      a0 = (T0 * (S2 * S4 - S3 * S3) - S1 * (T1 * S4 - S3 * T2) + S2 * (T1 * S3 - S2 * T2)) / det;
      a1 = (S0 * (T1 * S4 - S3 * T2) - T0 * (S1 * S4 - S3 * S2) + S2 * (S1 * T2 - T1 * S2)) / det;
      a2 = (S0 * (S2 * T2 - T1 * S3) - S1 * (S1 * T2 - T1 * S2) + T0 * (S1 * S3 - S2 * S2)) / det;
      for (let i = 0; i < n; i++) { const x = ts[i] - tc; res[i] = fs[i] - (a0 + a1 * x + a2 * x * x); }
      const m = U.mad(res, 0) || 1e-12;
      for (let i = 0; i < n; i++) {
        const u = res[i] / (c * m);
        w[i] = u * u < 1 ? (1 - u * u) * (1 - u * u) : 0;
      }
    }
    return a0;
  }

  /**
   * Gap-aware sliding robust trend ('biweight' location or 'quadratic' local fit).
   * window: full width in days. The trend is evaluated on a stride and linearly
   * interpolated, which keeps it fast for 2-minute cadence data (~20k points).
   */
  function biweightTrend(time, flux, window, opts) {
    opts = opts || {};
    const n = time.length;
    const trend = new Float64Array(n);
    const segs = segments(time, opts.maxGap || 0.5);
    const dt = U.median(Array.from(time.slice(1, Math.min(n, 2000))).map(function (t, i) { return t - time[i]; }));
    const ptsPerWin = Math.max(5, Math.round(window / dt));
    const stride = Math.max(1, Math.floor(ptsPerWin / 15));
    for (const [s, e] of segs) {
      const knots = [];
      for (let i = s; i < e; i += stride) knots.push(i);
      if (knots[knots.length - 1] !== e - 1) knots.push(e - 1);
      const kv = new Float64Array(knots.length);
      let lo = s, hi = s;
      const buf = [], tbuf = [];
      const quad = opts.method === 'quadratic';
      for (let k = 0; k < knots.length; k++) {
        const i = knots[k];
        const t0 = time[i] - window / 2, t1 = time[i] + window / 2;
        while (lo < e && time[lo] < t0) lo++;
        while (hi < e && time[hi] <= t1) hi++;
        buf.length = 0; tbuf.length = 0;
        for (let j = lo; j < hi; j++) { buf.push(flux[j]); tbuf.push(time[j]); }
        kv[k] = quad && buf.length > 12 ? robustQuadAt(tbuf, buf, time[i], 4, 6) : biweightLocation(buf, 5, 5);
      }
      // Linear interpolation between knots.
      let k = 0;
      for (let i = s; i < e; i++) {
        while (k < knots.length - 2 && knots[k + 1] < i) k++;
        const a = knots[k], b = knots[Math.min(k + 1, knots.length - 1)];
        if (a === b) { trend[i] = kv[k]; continue; }
        const w = (time[i] - time[a]) / (time[b] - time[a]);
        trend[i] = kv[k] * (1 - w) + kv[Math.min(k + 1, knots.length - 1)] * w;
      }
    }
    return trend;
  }

  /**
   * Full preprocessing stage.
   * Returns normalised raw flux, the trend, the detrended (flattened) flux, a
   * keep-mask after upper sigma clipping, and a noise estimate.
   */
  function run(lc, params) {
    const window = params.window || 0.5;
    const clipSigma = params.clipSigma || 3;
    const n = lc.time.length;
    const med = U.median(lc.flux);
    const norm = new Float64Array(n);
    for (let i = 0; i < n; i++) norm[i] = lc.flux[i] / med;
    const err = new Float64Array(n);
    for (let i = 0; i < n; i++) err[i] = isFinite(lc.flux_err[i]) && lc.flux_err[i] > 0 ? lc.flux_err[i] / med : NaN;

    const trend = biweightTrend(lc.time, norm, window, { method: params.method || 'quadratic' });
    const flat = new Float64Array(n);
    for (let i = 0; i < n; i++) flat[i] = norm[i] / trend[i];

    // One-sided clip: remove upward spikes only - downward dips are the signal.
    const sig = U.mad(flat, 1);
    const keep = new Uint8Array(n);
    let nClip = 0;
    for (let i = 0; i < n; i++) {
      if (flat[i] - 1 > clipSigma * sig) { keep[i] = 0; nClip++; } else keep[i] = 1;
    }
    const t = [], f = [], e = [];
    for (let i = 0; i < n; i++) if (keep[i]) { t.push(lc.time[i]); f.push(flat[i]); e.push(err[i]); }
    const cleanFlux = Float64Array.from(f);
    const noise = U.mad(cleanFlux, 1);
    for (let i = 0; i < e.length; i++) if (!isFinite(e[i])) e[i] = noise;

    return {
      rawTime: lc.time, normFlux: norm, trend, flat, keep, clipped: nClip,
      time: Float64Array.from(t), flux: cleanFlux, err: Float64Array.from(e),
      noise, cdpp: U.cdpp(cleanFlux), segments: segments(lc.time, 0.5).length,
      baseline: lc.time[n - 1] - lc.time[0]
    };
  }

  ET.preprocess = { run, biweightTrend, biweightLocation, segments };
})(typeof globalThis !== 'undefined' ? (globalThis.ET = globalThis.ET || {}) : (window.ET = window.ET || {}));
