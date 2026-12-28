/* ExoTransit - pipeline.js
 * Orchestrates the stages: clean -> detrend -> BLS search -> vet, repeated with
 * previous transits masked to find additional planets. Records per-stage timing
 * (used for the non-functional performance requirement) and compares results to
 * ground truth when the input is simulated.
 */
(function (ET) {
  'use strict';
  const U = ET.util;

  const DEFAULTS = {
    window: 0.75, method: 'quadratic', clipSigma: 3, pMin: 0.5, pMax: 13, nPeriods: 8000,
    maxSignals: 3, snr: 7.1, sde: 7, rStar: null, dropFlagged: true
  };

  function maskTransits(t, f, e, P, t0, dur) {
    const keep = [];
    for (let i = 0; i < t.length; i++) {
      if (Math.abs(U.phaseOf(t[i], P, t0) * P) > dur) keep.push(i);
    }
    return {
      time: Float64Array.from(keep, function (i) { return t[i]; }),
      flux: Float64Array.from(keep, function (i) { return f[i]; }),
      err: Float64Array.from(keep, function (i) { return e[i]; })
    };
  }

  function compareTruth(cands, truth) {
    if (!truth) return null;
    return truth.map(function (tr) {
      let match = null, kind = 'missed';
      for (const c of cands) {
        if (c.verdictClass === 'none') continue;
        const r = c.period / tr.period;
        if (Math.abs(r - 1) < 0.01) { match = c; kind = 'recovered'; break; }
        if (Math.abs(r - 0.5) < 0.01 || Math.abs(r - 2) < 0.02) { match = c; kind = 'alias'; }
      }
      return {
        truth: tr, kind, candidate: match,
        periodErrPct: match && kind === 'recovered' ? 100 * Math.abs(match.period - tr.period) / tr.period : null,
        depthErrPct: match && kind === 'recovered' ? 100 * (match.depth - tr.depth) / tr.depth : null,
        correctlyRejected: tr.isBinary && match && match.verdictClass === 'fp'
      };
    });
  }

  async function run(rawLc, userParams, hooks) {
    const p = Object.assign({}, DEFAULTS, userParams || {});
    hooks = hooks || {};
    const log = [];
    const stage = function (name, ms, detail) {
      log.push({ name, ms, detail });
      if (hooks.onStage) hooks.onStage(name, detail);
    };
    const progress = hooks.onProgress || function () {};

    let t = U.now();
    const lc = ET.ingest.clean(rawLc, { dropFlagged: p.dropFlagged });
    stage('Ingest & clean', U.now() - t, lc.report.kept + ' of ' + lc.report.raw + ' points kept (' +
      lc.report.nan + ' NaN, ' + lc.report.flagged + ' quality-flagged)');
    progress(0.03, 'Detrending');
    await U.tick();

    t = U.now();
    const pre = ET.preprocess.run(lc, p);
    stage('Detrend & clip', U.now() - t, p.method + ' detrend, window ' + p.window + ' d · ' + pre.clipped +
      ' outliers clipped · noise ' + (pre.noise * 1e6).toFixed(0) + ' ppm');
    await U.tick();

    const rStar = p.rStar || (lc.meta && lc.meta.stellarRadius) || 1;
    const pMax = Math.min(p.pMax, pre.baseline / 2);
    let cur = { time: pre.time, flux: pre.flux, err: pre.err };
    const candidates = [];
    for (let s = 0; s < p.maxSignals; s++) {
      t = U.now();
      const base = 0.08 + 0.9 * s / p.maxSignals, span = 0.9 / p.maxSignals;
      progress(base, 'BLS search for signal ' + (s + 1));
      const res = await ET.bls.search(cur.time, cur.flux, cur.err,
        { pMin: p.pMin, pMax, nPeriods: p.nPeriods },
        function (fr) { progress(base + span * fr, 'BLS search for signal ' + (s + 1)); });
      const tBls = U.now() - t;
      t = U.now();
      const data = { time: cur.time, flux: cur.flux, noise: U.mad(cur.flux, 1) };
      const v = ET.vetting.vet(data, res.best, { SDE: res.SDE, rStar, thresholds: { snr: p.snr, sde: p.sde } });
      v.periodogram = { periods: res.periods, sde: res.sde };
      v.index = s + 1;
      v.searchData = { time: cur.time, flux: cur.flux };
      stage('Signal ' + (s + 1) + ': BLS + vetting', tBls + (U.now() - t),
        'P = ' + v.period.toFixed(4) + ' d · SNR ' + v.snr.toFixed(1) + ' · SDE ' + v.SDE.toFixed(1) + ' → ' + v.verdict);
      if (v.verdictClass === 'none') {
        if (s === 0) candidates.push(v);
        break;
      }
      // A later "signal" at a simple ratio of an earlier period is usually a residual
      // of the earlier one (imperfect masking), not a new planet: stop searching.
      const harmonicOf = candidates.find(function (c) {
        const r = v.period / c.period;
        return [0.5, 1, 1.5, 2, 3, 1 / 3, 2 / 3].some(function (h) { return Math.abs(r - h) < 0.01 * h; });
      });
      if (harmonicOf) {
        stage('Stop: residual detected', 0, 'next peak P = ' + v.period.toFixed(4) +
          ' d is a harmonic of signal ' + harmonicOf.index + ' - search ended');
        break;
      }
      candidates.push(v);
      cur = maskTransits(cur.time, cur.flux, cur.err, v.period, v.t0, v.duration * 1.5);
      if (cur.time.length < 200) break;
    }
    progress(1, 'Done');
    const truth = lc.meta && lc.meta.truth ? compareTruth(candidates, lc.meta.truth) : null;
    return { params: p, rStar, lc, pre, candidates, truth, log,
             totalMs: log.reduce(function (a, l) { return a + l.ms; }, 0) };
  }

  ET.pipeline = { run, DEFAULTS, maskTransits, compareTruth };
})(typeof globalThis !== 'undefined' ? (globalThis.ET = globalThis.ET || {}) : (window.ET = window.ET || {}));
