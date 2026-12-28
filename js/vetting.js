/* ExoTransit - vetting.js
 * Turns a BLS peak into a characterised candidate and runs false-positive tests:
 * transit count, odd/even depth, secondary eclipse, single-event dominance,
 * duration plausibility and radius plausibility. Also fits a trapezoid model.
 */
(function (ET) {
  'use strict';
  const U = ET.util;
  const R_EARTH_PER_RSUN = 109.2;
  const R_JUP_PER_RSUN = 9.73;

  /** Points within `half` days of transit centres; returns per-epoch stats. */
  function epochs(time, flux, P, t0, dur) {
    const half = dur / 2;
    const map = new Map();
    for (let i = 0; i < time.length; i++) {
      const n = Math.round((time[i] - t0) / P);
      const dt = time[i] - (t0 + n * P);
      if (Math.abs(dt) <= half * 0.8) {             // central 80% avoids ingress/egress
        let e = map.get(n);
        if (!e) { e = { n, sum: 0, cnt: 0 }; map.set(n, e); }
        e.sum += 1 - flux[i]; e.cnt++;
      }
    }
    const list = Array.from(map.values()).sort(function (a, b) { return a.n - b.n; });
    list.forEach(function (e) { e.depth = e.sum / e.cnt; e.tc = t0 + e.n * P; });
    return list;
  }

  function depthAt(time, flux, P, tc, dur, noise) {
    let s = 0, c = 0;
    for (let i = 0; i < time.length; i++) {
      const ph = U.phaseOf(time[i], P, tc) * P;
      if (Math.abs(ph) <= dur * 0.4) { s += 1 - flux[i]; c++; }
    }
    if (c === 0) return { depth: 0, err: Infinity, n: 0 };
    return { depth: s / c, err: noise / Math.sqrt(c), n: c };
  }

  /** Compare mean depths of odd- and even-numbered transits. Uncertainty is the
   *  larger of the white-noise error and the red-noise (per-transit) error. */
  function oddEven(ep, noise, sigDur) {
    const acc = { odd: { s: 0, c: 0, n: 0 }, even: { s: 0, c: 0, n: 0 } };
    for (const e of ep) {
      if (e.cnt < 3) continue;
      const k = (Math.abs(e.n) % 2 === 0) ? 'even' : 'odd';
      acc[k].s += e.sum; acc[k].c += e.cnt; acc[k].n++;
    }
    if (!acc.odd.n || !acc.even.n) return { available: false };
    const dO = acc.odd.s / acc.odd.c, dE = acc.even.s / acc.even.c;
    const eO = Math.max(noise / Math.sqrt(acc.odd.c), sigDur / Math.sqrt(acc.odd.n));
    const eE = Math.max(noise / Math.sqrt(acc.even.c), sigDur / Math.sqrt(acc.even.n));
    return { available: true, odd: dO, even: dE, oddErr: eO, evenErr: eE,
             sigma: Math.abs(dO - dE) / Math.sqrt(eO * eO + eE * eE) };
  }

  /** Trapezoid model: flux deficit at offset dt from mid-transit. */
  function trapezoid(dt, depth, T14, tau) {
    const a = Math.abs(dt);
    if (a >= T14 / 2) return 0;
    if (tau <= 0 || a <= T14 / 2 - tau) return depth;
    return depth * (T14 / 2 - a) / tau;
  }

  /** Grid least-squares trapezoid fit on the folded light curve. */
  function fitTrapezoid(time, flux, P, t0, dur) {
    const xs = [], ys = [];
    const win = dur * 2;
    for (let i = 0; i < time.length; i++) {
      const dt = U.phaseOf(time[i], P, t0) * P;
      if (Math.abs(dt) < win) { xs.push(dt); ys.push(1 - flux[i]); }
    }
    let best = { chi: Infinity };
    for (let a = 0; a <= 20; a++) {
      const T14 = dur * (0.6 + 0.05 * a);
      for (let b = 0; b <= 10; b++) {
        const tau = T14 * 0.05 * b;           // ingress duration 0..50% of T14
        for (let c = -6; c <= 6; c++) {
          const sh = c * dur * 0.03;
          let smm = 0, smy = 0;
          for (let i = 0; i < xs.length; i++) {
            const m = trapezoid(xs[i] - sh, 1, T14, tau);
            smm += m * m; smy += m * ys[i];
          }
          if (smm === 0) continue;
          const depth = smy / smm;
          let chi = 0;
          for (let i = 0; i < xs.length; i++) {
            const r = ys[i] - depth * trapezoid(xs[i] - sh, 1, T14, tau);
            chi += r * r;
          }
          if (chi < best.chi) best = { chi, depth, T14, tau, shift: sh };
        }
      }
    }
    best.t0 = t0 + best.shift;
    best.shape = best.tau / best.T14 > 0.4 ? 'V-shaped' : (best.tau / best.T14 > 0.25 ? 'rounded' : 'flat-bottomed (U)');
    return best;
  }

  /** Fold & bin for plotting. Returns {phase days[], flux[], bins:{x,y,e}} */
  function fold(time, flux, P, t0, binWidth, span) {
    const px = [], py = [];
    for (let i = 0; i < time.length; i++) {
      const dt = U.phaseOf(time[i], P, t0) * P;
      if (span === undefined || Math.abs(dt) <= span) { px.push(dt); py.push(flux[i]); }
    }
    const lo = span !== undefined ? -span : -P / 2;
    const hi = span !== undefined ? span : P / 2;
    const nb = Math.max(10, Math.round((hi - lo) / binWidth));
    const s = new Float64Array(nb), s2 = new Float64Array(nb), c = new Int32Array(nb);
    for (let i = 0; i < px.length; i++) {
      const b = Math.min(nb - 1, Math.max(0, Math.floor((px[i] - lo) / (hi - lo) * nb)));
      s[b] += py[i]; s2[b] += py[i] * py[i]; c[b]++;
    }
    const bx = [], by = [], be = [];
    for (let b = 0; b < nb; b++) if (c[b] >= 2) {
      const m = s[b] / c[b];
      bx.push(lo + (b + 0.5) * (hi - lo) / nb); by.push(m);
      be.push(Math.sqrt(Math.max(0, s2[b] / c[b] - m * m) / c[b]));
    }
    return { x: px, y: py, bins: { x: bx, y: by, e: be } };
  }

  /** Robust std of out-of-transit flux averaged over consecutive `dur`-wide bins. */
  function noiseOnTimescale(time, flux, dur, P, t0) {
    const means = [];
    let start = time[0], s = 0, c = 0;
    const dt = (time[time.length - 1] - time[0]) / time.length;
    const need = Math.max(2, 0.5 * dur / dt);
    for (let i = 0; i < time.length; i++) {
      if (time[i] - start >= dur) {
        if (c >= need) means.push(s / c);
        start = time[i]; s = 0; c = 0;
      }
      if (Math.abs(U.phaseOf(time[i], P, t0) * P) < dur) continue;  // skip in-transit
      s += flux[i]; c++;
    }
    if (means.length < 8) return U.mad(flux, 1);
    return U.mad(Float64Array.from(means));
  }

  function classify(rEarth) {
    if (rEarth < 1.25) return 'Earth-sized';
    if (rEarth < 2.0) return 'Super-Earth';
    if (rEarth < 4.0) return 'Sub-Neptune';
    if (rEarth < 6.0) return 'Neptune-like';
    if (rEarth < 15) return 'Gas giant';
    if (rEarth < 25) return 'Inflated giant / brown dwarf';
    return 'Stellar-sized (not a planet)';
  }

  /** Max transit duration (days) for a central transit, main-sequence scaling. */
  function expectedDuration(P, rStar) {
    const rho = Math.pow(rStar, -2.2);                 // rho/rho_sun with M ~ R^0.8
    return (13 / 24) * Math.pow(P / 365.25, 1 / 3) * Math.pow(rho, -1 / 3);
  }

  /**
   * Characterise and vet one BLS detection.
   * data: preprocessed {time, flux, noise}; peak: bls best; ctx: {SDE, rStar, thresholds}
   */
  function vet(data, peak, ctx) {
    const P = peak.period;
    const noise = data.noise;
    const fit = fitTrapezoid(data.time, data.flux, P, peak.t0, peak.duration);
    const t0 = fit.t0;
    const dur = Math.max(fit.T14, peak.duration * 0.6);
    const ep = epochs(data.time, data.flux, P, t0, dur);
    const nTransits = ep.filter(function (e) { return e.cnt >= 3; }).length;
    const total = ep.reduce(function (a, e) { return a + Math.max(0, e.sum); }, 0);
    const maxSingle = ep.reduce(function (a, e) { return Math.max(a, e.sum); }, 0);
    const dominance = total > 0 ? maxSingle / total : 1;
    const sec = depthAt(data.time, data.flux, P, t0 + P / 2, dur, noise);
    const secSigma = sec.err > 0 && isFinite(sec.err) ? sec.depth / sec.err : 0;
    const depth = Math.max(fit.depth, 1e-7);
    const rStar = ctx.rStar || 1;
    const k = Math.sqrt(depth);
    const rEarth = k * rStar * R_EARTH_PER_RSUN;
    const rJup = k * rStar * R_JUP_PER_RSUN;
    const expDur = expectedDuration(P, rStar);
    const T = ctx.thresholds || { snr: 7.1, sde: 7 };
    // Red-noise-aware SNR: noise measured on the transit's own timescale
    // (std of flux averaged in duration-length bins, out of transit),
    // scaled by sqrt(number of transits). Similar in spirit to Kepler's MES.
    const sigDur = noiseOnTimescale(data.time, data.flux, dur, P, t0);
    const snrWhite = peak.snr;
    const snr = Math.min(snrWhite, depth / sigDur * Math.sqrt(Math.max(1, nTransits)));
    const oe = oddEven(ep, noise, sigDur);

    const checks = [];
    const add = function (name, pass, detail, severity) {
      checks.push({ name, pass, detail, severity: severity || (pass ? 'ok' : 'fail') });
    };
    add('Signal-to-noise ratio', snr >= T.snr, 'SNR = ' + snr.toFixed(1) + ' (threshold ' + T.snr + ')');
    add('Signal detection efficiency', ctx.SDE >= T.sde, 'SDE = ' + ctx.SDE.toFixed(1) + ' (threshold ' + T.sde + ')');
    add('Number of transits observed', nTransits >= 2, nTransits + ' transit(s) with data', nTransits >= 3 ? 'ok' : (nTransits === 2 ? 'warn' : 'fail'));
    add('Single-event dominance', dominance < 0.6, (dominance * 100).toFixed(0) + '% of signal from one transit');
    if (oe.available) {
      const rel = Math.abs(oe.odd - oe.even) / Math.max(1e-9, (oe.odd + oe.even) / 2);
      oe.relDiff = rel;
      add('Odd/even depth consistency', !(oe.sigma >= 4 && rel > 0.15),
        'odd ' + (oe.odd * 1e6).toFixed(0) + ' vs even ' + (oe.even * 1e6).toFixed(0) + ' ppm · ' + oe.sigma.toFixed(1) + 'σ difference');
    } else add('Odd/even depth consistency', true, 'not enough transits to compare', 'warn');
    // A small significant secondary can be a hot Jupiter's own thermal glow;
    // one deeper than ~10% of the primary means a self-luminous (stellar) companion.
    const secBig = secSigma >= 3 && sec.depth > 0.1 * depth;
    add('Secondary eclipse at phase 0.5', !secBig,
      (sec.depth * 1e6).toFixed(0) + ' ppm · ' + secSigma.toFixed(1) + 'σ' +
      (secSigma >= 3 && !secBig ? ' (small: possibly planet thermal emission)' : ''),
      secBig ? 'fail' : (secSigma >= 3 ? 'warn' : 'ok'));
    add('Duration plausible for this star', fit.T14 < 2.5 * expDur,
      (fit.T14 * 24).toFixed(2) + ' h vs ≤' + (expDur * 24).toFixed(1) + ' h expected', fit.T14 < 2.5 * expDur ? 'ok' : 'warn');
    add('Radius plausible for a planet', rJup < 2.2, rJup.toFixed(2) + ' R_Jup');

    const failed = function (n) { return checks.some(function (c) { return c.name === n && !c.pass; }); };
    let verdict, verdictClass, explanation;
    if (failed('Signal-to-noise ratio') || failed('Signal detection efficiency')) {
      verdict = 'No significant signal'; verdictClass = 'none';
      explanation = 'The strongest periodic dip is not distinguishable from noise at the chosen thresholds.';
    } else if (failed('Odd/even depth consistency') || failed('Secondary eclipse at phase 0.5') || failed('Radius plausible for a planet')) {
      verdict = 'Likely eclipsing binary (false positive)'; verdictClass = 'fp';
      explanation = failed('Odd/even depth consistency')
        ? 'Alternating eclipses have different depths: two stars of different brightness eclipsing each other. The true period is probably ' + (2 * P).toFixed(4) + ' d.'
        : (failed('Secondary eclipse at phase 0.5')
          ? 'A second dip appears half an orbit later: the companion emits its own light, so it is a star, not a planet.'
          : 'The implied companion is too large to be a planet.');
    } else if (failed('Number of transits observed') || failed('Single-event dominance')) {
      verdict = 'Inconclusive (single event)'; verdictClass = 'warn';
      explanation = 'The signal relies mostly on one dip; more data is needed to confirm periodicity.';
    } else {
      verdict = 'Planet candidate'; verdictClass = 'pc';
      explanation = 'Periodic, consistent, flat-ish transits with no secondary eclipse. Follow-up (radial velocity) would be needed to confirm a mass.';
    }

    return {
      period: P, t0, duration: fit.T14, depth, depthErr: peak.depthErr,
      snr, snrWhite, noiseOnDuration: sigDur, SDE: ctx.SDE, nTransits, epochs: ep, oddEven: oe, secondary: { depth: sec.depth, sigma: secSigma },
      fit, rpRs: k, rEarth, rJup, sizeClass: classify(rEarth), expectedDuration: expDur,
      checks, verdict, verdictClass, explanation
    };
  }

  ET.vetting = { vet, fold, fitTrapezoid, trapezoid, epochs, classify, expectedDuration };
})(typeof globalThis !== 'undefined' ? (globalThis.ET = globalThis.ET || {}) : (window.ET = window.ET || {}));
