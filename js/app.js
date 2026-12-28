/* ExoTransit - app.js
 * UI controller: wires inputs to the pipeline and renders results/plots.
 */
(function () {
  'use strict';
  const ET = window.ET, U = ET.util, esc = ET.report.esc;
  const $ = function (id) { return document.getElementById(id); };
  const COLORS = ['#ffc24d', '#5ee7ff', '#ff6fb5', '#9d8cff'];
  const ppm = function (f) { return (f - 1) * 1e6; };
  const fmtPpm = function (y) { return (Math.round(y) || 0).toLocaleString(); };

  const state = { raw: null, result: null, sel: 0, fileName: null };
  const plots = {};

  /* ---------------- init ---------------- */
  function init() {
    const sel = $('demoSelect');
    ET.sim.CATALOGUE.forEach(function (c) {
      const o = document.createElement('option');
      o.value = c.id; o.textContent = c.name; sel.appendChild(o);
    });
    const up = document.createElement('option');
    up.value = '__file'; up.textContent = '(uploaded file)'; up.disabled = true; up.id = 'optFile';
    sel.appendChild(up);
    sel.addEventListener('change', function () { loadDemo(sel.value); });

    const dz = $('dropZone'), fi = $('fileInput');
    dz.addEventListener('click', function () { fi.click(); });
    dz.addEventListener('keydown', function (e) { if (e.key === 'Enter') fi.click(); });
    fi.addEventListener('change', function () { if (fi.files[0]) loadFile(fi.files[0]); fi.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('over'); });
    });
    dz.addEventListener('drop', function (e) { if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]); });

    $('btnRun').addEventListener('click', run);
    $('btnHelp').addEventListener('click', function () { $('help').showModal(); });
    $('btnReport').addEventListener('click', function () { exportReport(false); });
    $('btnPrint').addEventListener('click', function () { exportReport(true); });
    $('btnJson').addEventListener('click', exportJson);
    $('btnCsv').addEventListener('click', exportCsv);

    plots.raw = new ET.Plot($('cRaw'), { xlabel: 'Time (days)', ylabel: 'Relative flux (ppm)', yFmt: fmtPpm,
      hoverFmt: function (x, y) { return 't ' + x.toFixed(4) + '   ' + fmtPpm(y) + ' ppm'; } });
    plots.flat = new ET.Plot($('cFlat'), { xlabel: 'Time (days)', ylabel: 'Detrended flux (ppm)', yFmt: fmtPpm,
      hoverFmt: function (x, y) { return 't ' + x.toFixed(4) + '   ' + fmtPpm(y) + ' ppm'; } });
    plots.bls = new ET.Plot($('cBls'), { xlabel: 'Trial period (days)', ylabel: 'SDE', logX: true, robustY: false,
      hoverFmt: function (x, y) { return 'P ' + x.toFixed(4) + ' d   SDE ' + y.toFixed(1); } });
    plots.fold = new ET.Plot($('cFold'), { xlabel: 'Hours from mid-transit', ylabel: 'Flux (ppm)', yFmt: fmtPpm,
      hoverFmt: function (x, y) { return x.toFixed(2) + ' h   ' + fmtPpm(y) + ' ppm'; } });
    plots.oe = new ET.Plot($('cOE'), { xlabel: 'Hours from mid-transit', ylabel: 'Flux (ppm)', yFmt: fmtPpm, robustY: false });
    plots.sec = new ET.Plot($('cSec'), { xlabel: 'Hours from phase 0.5', ylabel: 'Flux (ppm)', yFmt: fmtPpm, robustY: false });
    plots.ep = new ET.Plot($('cEp'), { xlabel: 'Transit mid-time (days)', ylabel: 'Depth (ppm)', yFmt: fmtPpm, robustY: false });

    loadDemo(ET.sim.CATALOGUE[0].id);
  }

  /* ---------------- data loading ---------------- */
  function setRaw(lc, label) {
    state.raw = lc; state.result = null;
    $('summary').classList.add('hidden');
    $('welcome').classList.remove('hidden');
    if (lc.meta && lc.meta.stellarRadius) $('pRstar').value = lc.meta.stellarRadius;
    const n = lc.time.length;
    let t0 = Infinity, t1 = -Infinity;
    for (const t of lc.time) if (isFinite(t)) { if (t < t0) t0 = t; if (t > t1) t1 = t; }
    const m = lc.meta || {};
    $('dataInfo').innerHTML =
      '<b>' + esc(label) + '</b><br>' + n.toLocaleString() + ' cadences · ' + (t1 - t0).toFixed(2) + ' days' +
      (m.mission ? '<br>' + esc(m.mission) + (m.sector ? ' · sector ' + esc(m.sector) : '') : '') +
      (m.columns ? '<br>columns: ' + esc(m.columns) : '') +
      (m.stellarRadius ? '<br>R★ = ' + Number(m.stellarRadius).toFixed(2) + ' R☉' + (m.source === 'fits' ? ' (from header)' : '') : '');
    // Preview the raw data straight away.
    $('plots').classList.remove('hidden');
    const tt = [], ff = [];
    const med = U.median(lc.flux.filter(isFinite));
    for (let i = 0; i < n; i++) if (isFinite(lc.flux[i]) && isFinite(lc.time[i])) { tt.push(lc.time[i]); ff.push(ppm(lc.flux[i] / med)); }
    plots.raw.setData([{ type: 'points', x: tt, y: ff, color: '#aebcff', size: 1.6, alpha: 0.75 }]);
    plots.flat.setData([]);
    ['bls', 'fold', 'oe', 'sec', 'ep'].forEach(function (k) { plots[k].setData([]); });
    $('checks').innerHTML = '';
    $('log').innerHTML = '';
    $('progBar').style.width = '0';
    $('progText').textContent = 'Loaded. Press Run pipeline.';
    document.querySelectorAll('#plots .card').forEach(function (c, i) { c.style.display = i === 0 ? '' : 'none'; });
    document.querySelectorAll('#plots .row2').forEach(function (r) { r.style.display = 'none'; });
  }

  function loadDemo(id) {
    $('demoSelect').value = id;
    const c = ET.sim.CATALOGUE.find(function (x) { return x.id === id; });
    $('demoBlurb').textContent = c.blurb;
    state.fileName = null;
    setRaw(ET.sim.loadTarget(id), c.name);
  }

  function loadFile(file) {
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const lc = ET.ingest.fromFile(file.name, reader.result);
        state.fileName = file.name;
        $('optFile').textContent = '(uploaded) ' + file.name;
        $('demoSelect').value = '__file';
        $('demoBlurb').textContent = 'Uploaded data: no ground truth available.';
        setRaw(lc, (lc.meta && lc.meta.name) ? lc.meta.name + ' - ' + file.name : file.name);
      } catch (err) {
        $('dataInfo').innerHTML = '<span class="err">Could not read ' + esc(file.name) + ': ' + esc(err.message) + '</span>';
      }
    };
    reader.onerror = function () { $('dataInfo').innerHTML = '<span class="err">Failed to read file.</span>'; };
    reader.readAsArrayBuffer(file);
  }

  function params() {
    const num = function (id) { return Number($(id).value); };
    const p = {
      window: num('pWindow'), method: $('pMethod').value, pMin: num('pMin'), pMax: num('pMax'),
      nPeriods: num('pGrid'), maxSignals: num('pMaxSig'), snr: num('pSnr'), sde: num('pSde'),
      rStar: num('pRstar'), dropFlagged: $('pFlag').checked
    };
    const errs = [];
    if (!(p.window >= 0.2 && p.window <= 3)) errs.push('Detrend window must be 0.2 to 3 days.');
    if (!(p.pMin >= 0.3)) errs.push('Min period must be at least 0.3 days.');
    if (!(p.pMax > p.pMin)) errs.push('Max period must exceed min period.');
    if (!(p.rStar > 0.05 && p.rStar < 200)) errs.push('Star radius must be between 0.05 and 200 R☉.');
    return { p, errs };
  }

  /* ---------------- run ---------------- */
  async function run() {
    if (!state.raw) return;
    const { p, errs } = params();
    if (errs.length) { $('progText').innerHTML = '<span style="color:var(--fp)">' + errs.map(esc).join('<br>') + '</span>'; return; }
    const btn = $('btnRun');
    btn.disabled = true; btn.textContent = 'Running…';
    $('log').innerHTML = '';
    try {
      const res = await ET.pipeline.run(state.raw, p, {
        onProgress: function (f, msg) { $('progBar').style.width = (100 * f).toFixed(1) + '%'; $('progText').textContent = msg + '…'; },
        onStage: function (name, detail) {
          const li = document.createElement('li');
          li.innerHTML = '<b>' + esc(name) + '</b><br><span class="muted">' + esc(detail) + '</span>';
          $('log').appendChild(li);
        }
      });
      state.result = res; state.sel = 0;
      // add timings
      const items = $('log').querySelectorAll('li');
      res.log.forEach(function (l, i) {
        if (items[i]) items[i].querySelector('b').insertAdjacentHTML('afterend', ' <span class="ms">' + l.ms.toFixed(0) + ' ms</span>');
      });
      $('progText').textContent = 'Finished in ' + (res.totalMs / 1000).toFixed(2) + ' s · ' +
        res.candidates.filter(function (c) { return c.verdictClass !== 'none'; }).length + ' signal(s) found';
      render();
    } catch (err) {
      console.error(err);
      $('progText').innerHTML = '<span style="color:var(--fp)">Error: ' + esc(err.message) + '</span>';
    } finally {
      btn.disabled = false; btn.textContent = '▶ Run pipeline';
    }
  }

  /* ---------------- rendering ---------------- */
  function truthHtml(res) {
    const meta = res.lc.meta || {};
    if (meta.source !== 'simulated') return null;
    const real = res.candidates.filter(function (c) { return c.verdictClass !== 'none'; });
    if (!meta.truth.length) {
      const pcs = real.filter(function (c) { return c.verdictClass === 'pc'; });
      return { good: pcs.length === 0, html: '<b>Ground truth:</b> no planet was injected. ' +
        (pcs.length === 0 ? '✔ Pipeline correctly reported no planet candidate.' : '✘ Pipeline reported a false candidate.') };
    }
    let good = true;
    let h = '<b>Ground truth check</b> (this demo has known injected signals):<ul>';
    res.truth.forEach(function (m) {
      const tr = m.truth;
      const what = tr.isBinary ? 'Eclipsing binary' : 'Planet';
      h += '<li>' + what + ' P = ' + tr.period.toFixed(4) + ' d, depth ' + Math.round(tr.depth * 1e6) + ' ppm → ';
      if (tr.isBinary) {
        const ok = m.candidate && m.candidate.verdictClass === 'fp';
        good = good && ok;
        h += ok ? '✔ detected and correctly <b>rejected as a false positive</b>' + (m.kind === 'alias' ? ' (found at P/2 since both eclipses fold together; odd/even test exposed it)' : '')
                : '✘ not rejected';
      } else if (m.kind === 'recovered') {
        const ok = m.candidate.verdictClass === 'pc';
        good = good && ok;
        h += (ok ? '✔ recovered as planet candidate' : '! recovered but labelled ' + esc(m.candidate.verdict)) +
          ' · period error ' + m.periodErrPct.toFixed(3) + '% · depth error ' + (m.depthErrPct >= 0 ? '+' : '') + m.depthErrPct.toFixed(0) + '%';
      } else if (m.kind === 'alias') {
        good = false; h += '! found at an alias period (' + m.candidate.period.toFixed(4) + ' d)';
      } else { good = false; h += '✘ missed'; }
      h += '</li>';
    });
    return { good, html: h + '</ul>' };
  }

  function render() {
    const res = state.result;
    $('welcome').classList.add('hidden');
    $('summary').classList.remove('hidden');
    document.querySelectorAll('#plots .card').forEach(function (c) { c.style.display = ''; });
    document.querySelectorAll('#plots .row2').forEach(function (r) { r.style.display = ''; });

    const th = truthHtml(res);
    const tb = $('truthBanner');
    if (th) { tb.className = 'banner ' + (th.good ? 'good' : 'bad'); tb.innerHTML = th.html; }
    else tb.className = 'banner hidden';

    const tabs = $('tabs');
    tabs.innerHTML = '';
    res.candidates.forEach(function (c, i) {
      const b = document.createElement('button');
      b.className = 'tab' + (i === state.sel ? ' active' : '');
      b.style.color = COLORS[i % COLORS.length];
      b.innerHTML = '<span class="dot" style="background:' + COLORS[i % COLORS.length] + '"></span>Signal ' + (i + 1) +
        ' · P = ' + c.period.toFixed(3) + ' d';
      b.addEventListener('click', function () { state.sel = i; render(); });
      tabs.appendChild(b);
    });

    renderLightCurves(res);
    renderCandidate(res.candidates[state.sel], state.sel);
  }

  function transitTimes(c, t0, t1) {
    const out = [];
    for (let n = Math.ceil((t0 - c.t0) / c.period); c.t0 + n * c.period <= t1; n++) out.push(c.t0 + n * c.period);
    return out;
  }

  function renderLightCurves(res) {
    const pre = res.pre;
    const t = pre.rawTime, n = t.length;
    const rawY = new Array(n), trY = new Array(n);
    for (let i = 0; i < n; i++) { rawY[i] = ppm(pre.normFlux[i]); trY[i] = ppm(pre.trend[i]); }
    const real = res.candidates.filter(function (c) { return c.verdictClass !== 'none'; });
    const marks = real.map(function (c) {
      const i = res.candidates.indexOf(c);
      return { type: 'vlines', x: transitTimes(c, t[0], t[n - 1]), color: COLORS[i % COLORS.length], alpha: 0.55 };
    });
    plots.raw.setData([{ type: 'points', x: t, y: rawY, color: '#aebcff', size: 1.6, alpha: 0.7, label: 'data' },
      { type: 'line', x: t, y: trY, color: '#ff8a3d', width: 2, gap: 0.5, label: 'stellar trend' }].concat(marks));
    const cx = [], cy = [];
    for (let i = 0; i < n; i++) if (!pre.keep[i]) { cx.push(t[i]); cy.push(ppm(pre.flat[i])); }
    plots.flat.setData([{ type: 'points', x: pre.time, y: Array.from(pre.flux, ppm), color: '#d7defc', size: 1.6, alpha: 0.75 },
      { type: 'points', x: cx, y: cy, color: '#ff5d73', size: 3, noExtent: true, label: 'clipped' }].concat(marks));
  }

  function metric(k, v, u) {
    return '<div class="metric"><div class="k">' + k + '</div><div class="v">' + v + ' <span class="u">' + (u || '') + '</span></div></div>';
  }

  function renderCandidate(c, idx) {
    const col = COLORS[idx % COLORS.length];
    $('verdict').innerHTML = '<span class="v-' + c.verdictClass + '">' + esc(c.verdict) + '</span>' +
      '<span class="pill v-' + c.verdictClass + '">Signal ' + c.index + '</span>';
    $('verdictText').textContent = c.explanation;
    $('metrics').innerHTML =
      metric('Period', c.period.toFixed(4), 'days') +
      metric('Depth', Math.round(c.depth * 1e6).toLocaleString(), 'ppm') +
      metric('Duration', (c.duration * 24).toFixed(2), 'hours') +
      metric('Planet radius', c.rEarth.toFixed(2), 'R⊕') +
      metric('Size class', '<span style="font-size:14px">' + c.sizeClass + '</span>', '') +
      metric('SNR', c.snr.toFixed(1), '') +
      metric('SDE', c.SDE.toFixed(1), '') +
      metric('Transits', c.nTransits, 'seen');

    // Periodogram
    const pg = c.periodogram;
    plots.bls.setData([
      { type: 'line', x: Array.from(pg.periods), y: Array.from(pg.sde), color: '#8fb3ff', width: 1.1 },
      { type: 'vlines', x: [c.period], color: col, dash: [], width: 2 },
      { type: 'vlines', x: [c.period / 2, c.period * 2], color: col, alpha: 0.45 },
      { type: 'label', x: c.period, y: Math.max.apply(null, pg.sde) * 0.92, text: 'P = ' + c.period.toFixed(3) + ' d', color: col }
    ]);

    // Fold
    const d = c.searchData, dur = c.duration, span = Math.max(3 * dur, 0.25);
    const f = ET.vetting.fold(d.time, d.flux, c.period, c.t0, dur / 8, span);
    const mx = [], my = [];
    for (let i = 0; i <= 400; i++) {
      const x = -span + 2 * span * i / 400;
      mx.push(x * 24); my.push(-ET.vetting.trapezoid(x - 0, c.fit.depth, c.fit.T14, c.fit.tau) * 1e6);
    }
    plots.fold.setData([
      { type: 'points', x: f.x.map(function (x) { return x * 24; }), y: f.y.map(ppm), color: '#9aa6c9', size: 2, alpha: 0.35 },
      { type: 'errorbars', x: f.bins.x.map(function (x) { return x * 24; }), y: f.bins.y.map(ppm), e: f.bins.e.map(function (e) { return e * 1e6; }), color: col, size: 5 },
      { type: 'line', x: mx, y: my, color: '#ffffff', width: 1.8, label: 'trapezoid model' }
    ]);

    // Odd / even
    const odd = { t: [], f: [] }, even = { t: [], f: [] };
    for (let i = 0; i < d.time.length; i++) {
      const nEp = Math.round((d.time[i] - c.t0) / c.period);
      const g = nEp % 2 === 0 ? even : odd;
      g.t.push(d.time[i]); g.f.push(d.flux[i]);
    }
    const fo = ET.vetting.fold(odd.t, odd.f, c.period, c.t0, dur / 8, span);
    const fe = ET.vetting.fold(even.t, even.f, c.period, c.t0, dur / 8, span);
    const oeS = [
      { type: 'errorbars', x: fo.bins.x.map(function (x) { return x * 24 - 0.04; }), y: fo.bins.y.map(ppm), e: fo.bins.e.map(function (e) { return e * 1e6; }), color: '#5ee7ff', size: 5, label: 'odd transits' },
      { type: 'errorbars', x: fe.bins.x.map(function (x) { return x * 24 + 0.04; }), y: fe.bins.y.map(ppm), e: fe.bins.e.map(function (e) { return e * 1e6; }), color: '#ff9a3d', size: 5, label: 'even transits' }
    ];
    if (c.oddEven.available) {
      oeS.push({ type: 'hline', y: -c.oddEven.odd * 1e6, color: '#5ee7ff', alpha: 0.7 });
      oeS.push({ type: 'hline', y: -c.oddEven.even * 1e6, color: '#ff9a3d', alpha: 0.7 });
    }
    plots.oe.setData(oeS);

    // Secondary eclipse
    const fs = ET.vetting.fold(d.time, d.flux, c.period, c.t0 + c.period / 2, dur / 4, span);
    plots.sec.setData([
      { type: 'points', x: fs.x.map(function (x) { return x * 24; }), y: fs.y.map(ppm), color: '#9aa6c9', size: 2, alpha: 0.3, noExtent: true },
      { type: 'errorbars', x: fs.bins.x.map(function (x) { return x * 24; }), y: fs.bins.y.map(ppm), e: fs.bins.e.map(function (e) { return e * 1e6; }), color: col, size: 5 },
      { type: 'hline', y: 0, color: '#ffffff', alpha: 0.5 },
      { type: 'hline', y: -c.depth * 1e6, color: '#ff5d73', alpha: 0.6, label: 'primary depth' }
    ], { yMin: Math.min(-c.depth * 1.15e6, -5 * c.noiseOnDuration * 1e6) });

    // Epoch depths
    const ep = c.epochs.filter(function (e) { return e.cnt >= 3; });
    const noise = U.mad(d.flux, 1);
    plots.ep.setData([
      { type: 'errorbars', x: ep.map(function (e) { return e.tc; }), y: ep.map(function (e) { return e.depth * 1e6; }),
        e: ep.map(function (e) { return noise / Math.sqrt(e.cnt) * 1e6; }), color: col, size: 7 },
      { type: 'hline', y: c.depth * 1e6, color: '#ffffff', alpha: 0.6, label: 'mean depth' },
      { type: 'hline', y: 0, color: '#9aa6c9', alpha: 0.4 }
    ], { yMin: Math.min(0, Math.min.apply(null, ep.map(function (e) { return e.depth * 1e6; })) * 1.2) - 1 });

    // Checks
    const icon = { ok: '<span style="color:var(--pc)">✔</span>', warn: '<span style="color:var(--warn)">!</span>', fail: '<span style="color:var(--fp)">✘</span>' };
    $('checks').innerHTML = c.checks.map(function (k) {
      return '<tr><td class="ic">' + icon[k.severity] + '</td><td>' + esc(k.name) + '<div class="d">' + esc(k.detail) + '</div></td></tr>';
    }).join('');
  }

  /* ---------------- exports ---------------- */
  function download(name, mime, content) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function baseName() {
    const m = state.result.lc.meta || {};
    return String(m.name || state.fileName || 'target').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_|_$/g, '');
  }

  function exportReport(print) {
    const res = state.result;
    if (!res) return;
    const keep = state.sel;
    const images = { raw: plots.raw.toPNG(), flat: plots.flat.toPNG(), cands: [] };
    res.candidates.forEach(function (c, i) {
      renderCandidate(c, i);
      images.cands.push({ bls: plots.bls.toPNG(), fold: plots.fold.toPNG(), oe: plots.oe.toPNG(), sec: plots.sec.toPNG(), ep: plots.ep.toPNG() });
    });
    renderCandidate(res.candidates[keep], keep);
    const th = truthHtml(res);
    const html = ET.report.build(res, images, th ? th.html : null);
    if (print) {
      const w = window.open('', '_blank');
      if (!w) { download('ExoTransit_report_' + baseName() + '.html', 'text/html', html); return; }
      w.document.write(html.replace('</body>', '<script>setTimeout(function(){window.print()},400)<\/script></body>'));
      w.document.close();
    } else download('ExoTransit_report_' + baseName() + '.html', 'text/html', html);
  }

  function exportJson() {
    const res = state.result;
    if (!res) return;
    const out = {
      generator: 'ExoTransit 1.0', target: res.lc.meta && res.lc.meta.name, params: res.params, stellarRadius: res.rStar,
      data: { points: res.lc.report, baselineDays: res.pre.baseline, noisePpm: res.pre.noise * 1e6 },
      candidates: res.candidates.map(function (c) {
        return { signal: c.index, verdict: c.verdict, period_d: c.period, t0: c.t0, depth_ppm: c.depth * 1e6,
          duration_h: c.duration * 24, rp_rs: c.rpRs, radius_earth: c.rEarth, radius_jup: c.rJup, size_class: c.sizeClass,
          snr: c.snr, sde: c.SDE, transits: c.nTransits, shape: c.fit.shape,
          checks: c.checks.map(function (k) { return { check: k.name, result: k.severity, detail: k.detail }; }) };
      }),
      log: res.log
    };
    download('ExoTransit_results_' + baseName() + '.json', 'application/json', JSON.stringify(out, null, 2));
  }

  function exportCsv() {
    const res = state.result;
    if (!res) return;
    const pre = res.pre;
    let s = 'time,flux_normalised,trend,flux_detrended,used\n';
    for (let i = 0; i < pre.rawTime.length; i++) {
      s += pre.rawTime[i].toFixed(6) + ',' + pre.normFlux[i].toFixed(7) + ',' + pre.trend[i].toFixed(7) + ',' +
        pre.flat[i].toFixed(7) + ',' + pre.keep[i] + '\n';
    }
    download('ExoTransit_detrended_' + baseName() + '.csv', 'text/csv', s);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
