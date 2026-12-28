/* ExoTransit - simulate.js
 * Generates realistic TESS-like light curves with known "ground truth" so the
 * pipeline can be demonstrated and tested (injection-recovery) offline.
 *
 * Model features: limb-darkened transits (quadratic law, small-planet approx.),
 * impact parameter, stellar rotation/spot variability, white noise, a mid-sector
 * data gap, post-gap thermal ramps and occasional cosmic-ray spikes.
 */
(function (ET) {
  'use strict';
  const U = ET.util;

  const CADENCE = 10 / 1440;        // 10-minute cadence (TESS FFI-like), in days
  const SECTOR_START = 2000.0;      // BTJD-like timestamps
  const SECTOR_LENGTH = 27.4;       // days
  const GAP = [13.2, 14.3];         // mid-sector downlink gap (days since start)
  const U1 = 0.40, U2 = 0.25;       // quadratic limb-darkening coefficients
  const IBAR = 1 - U1 / 3 - U2 / 6; // disc-averaged intensity

  function intensity(r) {
    const mu = Math.sqrt(Math.max(0, 1 - r * r));
    return 1 - U1 * (1 - mu) - U2 * (1 - mu) * (1 - mu);
  }

  /** Fractional flux deficit of one transit at time t.
   *  k = Rp/Rs, dur = T14 in days, b = impact parameter. */
  function transitDeficit(t, tc, k, dur, b) {
    const x = 2 * (t - tc) / dur;                  // -1..1 across first-to-last contact
    const chord2 = (1 + k) * (1 + k) - b * b;
    const z = Math.sqrt(b * b + chord2 * x * x);   // projected separation in stellar radii
    if (z >= 1 + k) return 0;
    let area = 1;
    if (z > 1 - k) {                               // ingress / egress
      const s = (1 + k - z) / (2 * k);             // 0..1
      area = s * s * (3 - 2 * s);                  // smoothstep approximation of overlap
    }
    return k * k * area * intensity(Math.min(z, 0.999)) / IBAR;
  }

  /** Box-free periodic transit model (sum over all epochs). */
  function planetModel(t, p) {
    const n = Math.round((t - p.t0) / p.period);
    const tc = p.t0 + n * p.period;
    let d = transitDeficit(t, tc, p.k, p.duration, p.b || 0);
    if (p.secondary) {                              // eclipsing binary secondary eclipse
      const tc2 = p.t0 + (Math.round((t - p.t0 - p.period / 2) / p.period) + 0.5) * p.period;
      d += transitDeficit(t, tc2, p.k2, p.duration, p.b || 0);
    }
    return d;
  }

  /**
   * Build a light curve.
   * cfg: { seed, noise (fractional), variability:{amp, prot}, planets:[{period,t0,k,duration,b}],
   *        cosmics (count), ramp (bool) }
   */
  function generate(cfg) {
    const R = U.rng(cfg.seed || 1);
    const time = [], flux = [], err = [], quality = [];
    const amp = cfg.variability ? cfg.variability.amp : 0;
    const prot = cfg.variability ? cfg.variability.prot : 10;
    const ph1 = R() * 6.283, ph2 = R() * 6.283, ph3 = R() * 6.283;
    let walk = 0;
    for (let s = 0; s < SECTOR_LENGTH; s += CADENCE) {
      if (s > GAP[0] && s < GAP[1]) continue;
      const t = SECTOR_START + s;
      // Spot modulation: fundamental + harmonic with slowly evolving amplitude.
      const env = 1 + 0.35 * Math.sin(2 * Math.PI * s / (3.1 * prot) + ph3);
      let f = 1 + amp * env * (Math.sin(2 * Math.PI * s / prot + ph1) +
              0.35 * Math.sin(4 * Math.PI * s / prot + ph2));
      walk += R.gauss() * (cfg.redNoise || 0);         // low-level correlated noise
      f += walk * 0.02;
      walk *= 0.995;
      if (cfg.ramp !== false) {                        // thermal settling after each orbit start
        const since = s < GAP[0] ? s : s - GAP[1];
        f -= 0.0015 * Math.exp(-since / 0.35);
      }
      for (const p of (cfg.planets || [])) f -= planetModel(t, p);
      f += R.gauss() * cfg.noise;
      let q = 0;
      if (R() < (cfg.cosmics || 0) / 3900) {          // cosmic-ray / scattered light spikes
        f += cfg.noise * (6 + 10 * R());
        if (R() < 0.5) q = 128;                        // half are flagged by the "spacecraft"
      }
      time.push(t); flux.push(f); err.push(cfg.noise); quality.push(q);
    }
    return { time, flux, flux_err: err, quality };
  }

  /* Demo catalogue. Names are fictional; every target has a known answer. */
  const CATALOGUE = [
    { id: 'sim-hotjupiter', name: 'SIM-0001 · Hot Jupiter',
      blurb: 'Deep 1.1% transit, 3.47-day orbit, mild star-spots. The easy textbook case.',
      stellarRadius: 1.05,
      cfg: { seed: 11, noise: 0.0006, variability: { amp: 0.002, prot: 7.3 }, cosmics: 6,
        planets: [{ period: 3.4731, t0: 2001.215, k: 0.105, duration: 0.125, b: 0.30 }] } },
    { id: 'sim-subneptune', name: 'SIM-0002 · Sub-Neptune',
      blurb: '~1000 ppm transit hidden under variability; needs detrending to see by eye.',
      stellarRadius: 0.92,
      cfg: { seed: 22, noise: 0.00035, variability: { amp: 0.0015, prot: 11 }, cosmics: 5,
        planets: [{ period: 6.2195, t0: 2002.71, k: 0.032, duration: 0.142, b: 0.20 }] } },
    { id: 'sim-multi', name: 'SIM-0003 · Two-planet system',
      blurb: 'Two transiting planets. Tests iterative (mask-and-repeat) multi-planet search.',
      stellarRadius: 0.85,
      cfg: { seed: 33, noise: 0.0003, variability: { amp: 0.001, prot: 9.4 }, cosmics: 4,
        planets: [{ period: 8.1132, t0: 2003.40, k: 0.040, duration: 0.150, b: 0.25 },
                  { period: 2.8463, t0: 2000.93, k: 0.024, duration: 0.090, b: 0.10 }] } },
    { id: 'sim-eb', name: 'SIM-0004 · Eclipsing binary (false positive)',
      blurb: 'Two stars eclipsing each other. Vetting must reject it via odd/even & secondary tests.',
      stellarRadius: 1.2,
      cfg: { seed: 44, noise: 0.0005, variability: { amp: 0.0006, prot: 5 }, cosmics: 3,
        planets: [{ period: 4.3618, t0: 2001.80, k: 0.135, duration: 0.160, b: 0.10,
                    secondary: true, k2: 0.095 }] } },
    { id: 'sim-quiet', name: 'SIM-0005 · No planet (control)',
      blurb: 'Variable star with noise only. The correct answer is "no significant signal".',
      stellarRadius: 1.0,
      cfg: { seed: 55, noise: 0.0005, variability: { amp: 0.003, prot: 5.2 }, cosmics: 5, planets: [] } },
    { id: 'sim-spotted', name: 'SIM-0006 · Planet around a fast-spinning spotted star',
      blurb: '1.5% spot modulation every 1.9 days swamps a 2500 ppm transit. Stress-tests detrending.',
      stellarRadius: 0.78,
      cfg: { seed: 66, noise: 0.0004, variability: { amp: 0.015, prot: 1.9 }, cosmics: 4,
        planets: [{ period: 5.0810, t0: 2001.47, k: 0.050, duration: 0.110, b: 0.40 }] } },
    { id: 'sim-superearth', name: 'SIM-0007 · Super-Earth',
      blurb: 'Only ~330 ppm deep on a quiet star. Near the detection limit.',
      stellarRadius: 0.82,
      cfg: { seed: 77, noise: 0.00015, variability: { amp: 0.0004, prot: 21 }, cosmics: 4,
        planets: [{ period: 3.9204, t0: 2000.66, k: 0.018, duration: 0.085, b: 0.15 }] } }
  ];

  function meanDepth(p) {
    let s = 0;
    for (let i = 0; i <= 40; i++) s += transitDeficit(p.t0 + p.duration * (-0.4 + 0.8 * i / 40), p.t0, p.k, p.duration, p.b || 0);
    return s / 41;
  }

  function loadTarget(id) {
    const c = CATALOGUE.find(function (x) { return x.id === id; });
    if (!c) throw new Error('Unknown demo target ' + id);
    const lc = generate(c.cfg);
    lc.meta = {
      source: 'simulated', name: c.name, blurb: c.blurb, stellarRadius: c.stellarRadius,
      truth: c.cfg.planets.map(function (p) {
        return { period: p.period, t0: p.t0, k: p.k,
                 depth: meanDepth(p),   // mean depth over the central 80% of the transit
                 duration: p.duration, isBinary: !!p.secondary };
      })
    };
    return lc;
  }

  ET.sim = { generate, loadTarget, planetModel, transitDeficit, CATALOGUE, CADENCE };
})(typeof globalThis !== 'undefined' ? (globalThis.ET = globalThis.ET || {}) : (window.ET = window.ET || {}));
