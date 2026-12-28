/* ExoTransit - automated test suite.
 * Runs in the browser (tests/tests.html) and in Node (node tests/run_tests.js).
 * Each test is tagged with the SRS requirement it verifies (see docs/04_Test_Plan.md).
 */
(function (ET) {
  'use strict';
  const U = ET.util;
  const T = [];
  function test(id, req, name, fn) { T.push({ id, req, name, fn }); }
  function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
  function near(a, b, tol, msg) { assert(Math.abs(a - b) <= tol, (msg || '') + ' expected ' + b + ' ± ' + tol + ', got ' + a); }

  function boxLC(opts) {
    const R = U.rng(opts.seed || 3), t = [], f = [], e = [], q = [];
    for (let s = 0; s < (opts.span || 27); s += 10 / 1440) {
      let v = 1 + R.gauss() * opts.noise;
      const ph = U.phaseOf(s, opts.period, opts.t0) * opts.period;
      if (Math.abs(ph) < opts.dur / 2) v -= opts.depth;
      if (opts.oddExtra && Math.round((s - opts.t0) / opts.period) % 2) { if (Math.abs(ph) < opts.dur / 2) v -= opts.oddExtra; }
      t.push(s); f.push(v); e.push(opts.noise); q.push(0);
    }
    return { time: t, flux: f, flux_err: e, quality: q, meta: {} };
  }

  /* ---------- Unit tests ---------- */
  test('UT-01', 'FR-04', 'Robust statistics: median and MAD', function () {
    assert(U.median([5, 1, 3]) === 3, 'odd median');
    assert(U.median([4, 1, 3, 2]) === 2.5, 'even median');
    near(U.mad([1, 2, 3, 4, 100]), 1.4826, 1e-9, 'MAD ignores outlier');
    return 'median/MAD correct, outlier-insensitive';
  });

  test('UT-02', 'NFR-05', 'Seeded simulator is reproducible', function () {
    const a = ET.sim.loadTarget('sim-hotjupiter'), b = ET.sim.loadTarget('sim-hotjupiter');
    assert(a.flux.length === b.flux.length && a.flux.every(function (v, i) { return v === b.flux[i]; }), 'same seed → same data');
    return a.flux.length + ' identical cadences';
  });

  test('UT-03', 'FR-01', 'CSV parser: header aliases, comments, delimiters', function () {
    const txt = '# comment line\nTIME,PDCSAP_FLUX,PDCSAP_FLUX_ERR,QUALITY\n' +
      Array.from({ length: 20 }, function (_, i) { return (2000 + i * 0.01) + ',' + (100 + i) + ',0.5,' + (i === 3 ? 8 : 0); }).join('\n');
    const lc = ET.ingest.parseCSV(txt);
    assert(lc.time.length === 20, 'rows'); assert(lc.flux[1] === 101, 'flux column');
    assert(lc.quality[3] === 8, 'quality column');
    const ws = ET.ingest.parseCSV(Array.from({ length: 15 }, function (_, i) { return i + '   ' + (1 + i * 1e-4); }).join('\n'));
    assert(ws.time.length === 15 && ws.flux[2] === 1.0002, 'headerless whitespace');
    return 'comma + whitespace formats, aliases resolved';
  });

  test('UT-04', 'FR-03', 'CSV parser rejects files without time/flux columns', function () {
    let threw = false;
    try { ET.ingest.parseCSV('a,b\n' + '1,2\n'.repeat(20)); } catch (e) { threw = /time\/flux/.test(e.message); }
    assert(threw, 'should raise a helpful error');
    return 'clear error message raised';
  });

  test('UT-05', 'FR-02', 'FITS reader: TESS-style BINTABLE with header metadata', function () {
    const n = 500, t = [], f = [], e = [], q = [];
    for (let i = 0; i < n; i++) { t.push(1500 + i * 0.0014); f.push(i === 7 ? NaN : 2000 + i); e.push(3); q.push(i === 9 ? 1 : 0); }
    const buf = ET.fitswriter.writeLC([
      { name: 'TIME', form: 'D', data: t }, { name: 'SAP_FLUX', form: 'E', data: f.map(function (x) { return x * 1.1; }) },
      { name: 'PDCSAP_FLUX', form: 'E', data: f }, { name: 'PDCSAP_FLUX_ERR', form: 'E', data: e },
      { name: 'QUALITY', form: 'J', data: q }], { OBJECT: 'TIC 12345', TELESCOP: 'TESS', SECTOR: 14, RADIUS: 0.87 });
    const lc = ET.ingest.parseFITS(buf);
    assert(lc.time.length === n, 'row count');
    near(lc.time[10], 1500 + 10 * 0.0014, 1e-9, 'time (float64)');
    assert(lc.flux[3] === 2003, 'picked PDCSAP over SAP');
    assert(lc.quality[9] === 1, 'quality');
    assert(lc.meta.name === 'TIC 12345' && lc.meta.sector === 14 && lc.meta.stellarRadius === 0.87, 'header keywords');
    return 'columns, types and header keywords decoded';
  });

  test('UT-06', 'FR-03', 'Cleaning drops NaN and quality-flagged cadences, sorts by time', function () {
    const lc = { time: [], flux: [], flux_err: [], quality: [] };
    for (let i = 0; i < 200; i++) { lc.time.push(200 - i); lc.flux.push(i === 5 ? NaN : 1); lc.flux_err.push(0.001); lc.quality.push(i === 6 ? 4 : 0); }
    const c = ET.ingest.clean(lc);
    assert(c.report.nan === 1 && c.report.flagged === 1 && c.report.kept === 198, 'counts');
    assert(c.time[0] < c.time[1], 'sorted');
    return '1 NaN + 1 flagged removed, ascending time';
  });

  test('UT-07', 'FR-04', 'Detrending removes variability but preserves transit depth', function () {
    const t = [], f = [];
    for (let s = 0; s < 10; s += 10 / 1440) {
      let v = 1 + 0.01 * Math.sin(2 * Math.PI * s / 3);
      if (Math.abs(U.phaseOf(s, 2.5, 1.2) * 2.5) < 0.06) v -= 0.002;
      t.push(s); f.push(v);
    }
    const tr = ET.preprocess.biweightTrend(Float64Array.from(t), Float64Array.from(f), 0.75, { method: 'quadratic' });
    let oot = 0, n = 0, inn = 0, m = 0;
    for (let i = 0; i < t.length; i++) {
      const r = f[i] / tr[i] - 1;
      if (Math.abs(U.phaseOf(t[i], 2.5, 1.2) * 2.5) < 0.04) { inn += r; m++; }
      else if (Math.abs(U.phaseOf(t[i], 2.5, 1.2) * 2.5) > 0.15) { oot += r * r; n++; }
    }
    const rms = Math.sqrt(oot / n) * 1e6, depth = -inn / m;
    assert(rms < 100, 'residual variability ' + rms.toFixed(0) + ' ppm');
    assert(depth > 0.0017, 'depth preserved: ' + (depth * 1e6).toFixed(0) + ' ppm of 2000');
    return '1% variability → ' + rms.toFixed(0) + ' ppm residual; depth ' + (depth * 1e6).toFixed(0) + '/2000 ppm kept';
  });

  test('UT-08', 'FR-04', 'Gap detection splits segments', function () {
    const segs = ET.preprocess.segments([0, 0.1, 0.2, 5, 5.1, 9], 0.5);
    assert(segs.length === 3, 'segments ' + segs.length);
    return '3 segments found';
  });

  test('UT-09', 'FR-05', 'BLS recovers injected period on white noise', async function () {
    const lc = ET.ingest.clean(boxLC({ period: 4.2, t0: 1.3, dur: 0.1, depth: 0.001, noise: 0.0005 }));
    const r = await ET.bls.search(lc.time, lc.flux, lc.flux_err, { pMin: 0.5, pMax: 13, nPeriods: 6000 });
    near(r.best.period, 4.2, 0.004, 'period');
    near(r.best.depth, 0.001, 0.0002, 'depth');
    assert(r.SDE > 9, 'SDE ' + r.SDE);
    return 'P = ' + r.best.period.toFixed(4) + ' d (true 4.2), SDE ' + r.SDE.toFixed(1);
  });

  test('UT-10', 'FR-06', 'Trapezoid fit recovers depth and duration (noiseless)', function () {
    const t = [], f = [];
    for (let s = 0; s < 20; s += 0.002) {
      t.push(s); f.push(1 - ET.vetting.trapezoid(U.phaseOf(s, 3, 1) * 3, 0.004, 0.15, 0.02));
    }
    const fit = ET.vetting.fitTrapezoid(t, f, 3, 1, 0.14);
    near(fit.depth, 0.004, 0.0003, 'depth'); near(fit.T14, 0.15, 0.012, 'T14');
    return 'depth ' + (fit.depth * 1e6).toFixed(0) + ' ppm, T14 ' + (fit.T14 * 24).toFixed(2) + ' h';
  });

  test('UT-11', 'FR-07', 'Planet size classification boundaries', function () {
    const c = ET.vetting.classify;
    assert(c(1.0) === 'Earth-sized' && c(1.6) === 'Super-Earth' && c(3) === 'Sub-Neptune' && c(11) === 'Gas giant', 'classes');
    near(ET.vetting.expectedDuration(365.25, 1) * 24, 13, 0.01, 'Earth-Sun duration ~13 h');
    return 'classes and 13 h Earth-transit duration correct';
  });

  test('UT-12', 'FR-08', 'Vetting flags unequal odd/even depths', async function () {
    const lc = ET.ingest.clean(boxLC({ period: 3, t0: 0.7, dur: 0.12, depth: 0.004, oddExtra: 0.004, noise: 0.0004, seed: 9 }));
    const r = await ET.bls.search(lc.time, lc.flux, lc.flux_err, { pMin: 0.5, pMax: 10, nPeriods: 4000 });
    const v = ET.vetting.vet({ time: lc.time, flux: lc.flux, noise: 0.0004 }, r.best, { SDE: r.SDE, rStar: 1 });
    assert(v.verdictClass === 'fp', 'verdict ' + v.verdict);
    return 'odd/even ' + v.oddEven.sigma.toFixed(1) + 'σ → ' + v.verdict;
  });

  /* ---------- System tests: each demo target has a required outcome ---------- */
  const EXPECT = {
    'sim-hotjupiter': 'pc', 'sim-subneptune': 'pc', 'sim-multi': 'pc,pc', 'sim-eb': 'fp',
    'sim-quiet': 'none', 'sim-spotted': 'pc', 'sim-superearth': 'pc'
  };
  Object.keys(EXPECT).forEach(function (id, i) {
    test('ST-0' + (i + 1), 'FR-05..10', 'End-to-end: ' + id + ' → ' + EXPECT[id], async function () {
      const res = await ET.pipeline.run(ET.sim.loadTarget(id), {});
      const got = res.candidates.map(function (c) { return c.verdictClass; }).join(',');
      assert(got === EXPECT[id], 'verdicts ' + got);
      (res.truth || []).forEach(function (m) {
        if (!m.truth.isBinary) assert(m.kind === 'recovered' && m.periodErrPct < 0.1, 'period recovery ' + m.kind);
      });
      return res.candidates.map(function (c) { return 'P=' + c.period.toFixed(4) + ' ' + c.verdict; }).join('; ') +
        ' (' + (res.totalMs / 1000).toFixed(2) + ' s)';
    });
  });

  /* ---------- Performance (non-functional) ---------- */
  test('PT-01', 'NFR-01', 'Performance: 2-minute cadence sector (~19k points) in < 15 s', async function () {
    const cfg = Object.assign({}, ET.sim.CATALOGUE[0].cfg);
    const lc = ET.sim.generate(cfg);
    // upsample to 2-minute cadence by interpolation + fresh noise
    const R = U.rng(5), t = [], f = [];
    for (let i = 0; i < lc.time.length - 1; i++) {
      if (lc.time[i + 1] - lc.time[i] > 0.01) continue;
      for (let k = 0; k < 5; k++) { t.push(lc.time[i] + k * 2 / 1440); f.push(lc.flux[i] + R.gauss() * 0.0003); }
    }
    const big = { time: t, flux: f, flux_err: t.map(function () { return 0.0007; }), quality: t.map(function () { return 0; }), meta: {} };
    const t0 = U.now();
    const res = await ET.pipeline.run(big, { maxSignals: 1 });
    const sec = (U.now() - t0) / 1000;
    assert(sec < 15, 'took ' + sec.toFixed(1) + ' s');
    return t.length.toLocaleString() + ' points in ' + sec.toFixed(2) + ' s (P=' + res.candidates[0].period.toFixed(4) + ')';
  });

  /* ---------- Injection-recovery experiment (validation) ---------- */
  async function injectionRecovery(onCell, opts) {
    opts = opts || {};
    const periods = opts.periods || [1.5, 3, 6, 10];
    const depths = opts.depths || [150, 300, 600, 1200, 2400];
    const trials = opts.trials || 2;
    const cells = [];
    let seed = 1000;
    for (const P of periods) {
      for (const dppm of depths) {
        let ok = 0;
        for (let k = 0; k < trials; k++) {
          seed++;
          const R = U.rng(seed);
          const t0 = 2000 + R() * P;
          const k2 = Math.sqrt(dppm * 1e-6);
          const lc = ET.sim.generate({ seed, noise: 0.0005, variability: { amp: 0.002, prot: 4 + 8 * R() }, cosmics: 3,
            planets: [{ period: P, t0, k: k2, duration: 0.1, b: 0.2 }] });
          lc.meta = {};
          const res = await ET.pipeline.run(lc, { maxSignals: 1, nPeriods: opts.nPeriods || 5000 });
          const c = res.candidates[0];
          if (c && c.verdictClass === 'pc' && Math.abs(c.period / P - 1) < 0.01) ok++;
        }
        const cell = { period: P, depth: dppm, rate: ok / trials };
        cells.push(cell);
        if (onCell) onCell(cell);
      }
    }
    return { periods, depths, cells, noisePpm: 500 };
  }

  async function runAll(onResult, filter) {
    const out = [];
    for (const t of T) {
      if (filter && !filter(t)) continue;
      const t0 = U.now();
      let r;
      try { const d = await t.fn(); r = { id: t.id, req: t.req, name: t.name, pass: true, detail: d || '' }; }
      catch (e) { r = { id: t.id, req: t.req, name: t.name, pass: false, detail: e.message }; }
      r.ms = U.now() - t0;
      out.push(r);
      if (onResult) onResult(r);
      await U.tick();
    }
    return out;
  }

  ET.tests = { list: T, runAll, injectionRecovery };
})(typeof globalThis !== 'undefined' ? (globalThis.ET = globalThis.ET || {}) : (window.ET = window.ET || {}));
