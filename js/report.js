/* ExoTransit - report.js
 * Builds a standalone, printable HTML analysis report (plots embedded as PNG).
 */
(function (ET) {
  'use strict';

  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmt(x, d) { return isFinite(x) ? Number(x).toFixed(d) : '-'; }

  function candidateSection(c, imgs) {
    const rows = [
      ['Orbital period', fmt(c.period, 5) + ' d'],
      ['Mid-transit time T₀', fmt(c.t0, 4)],
      ['Transit depth', fmt(c.depth * 1e6, 0) + ' ppm'],
      ['Transit duration', fmt(c.duration * 24, 2) + ' h'],
      ['Transit shape', c.fit.shape],
      ['Rp / R★', fmt(c.rpRs, 4)],
      ['Planet radius', fmt(c.rEarth, 2) + ' R⊕ (' + fmt(c.rJup, 2) + ' R_Jup)'],
      ['Size class', c.sizeClass],
      ['SNR (red-noise aware)', fmt(c.snr, 1)],
      ['SDE', fmt(c.SDE, 1)],
      ['Transits observed', c.nTransits]
    ];
    let h = '<section class="cand"><h2>Signal ' + c.index + ': <span class="' + c.verdictClass + '">' + esc(c.verdict) + '</span></h2>';
    h += '<p>' + esc(c.explanation) + '</p><div class="two"><table>';
    rows.forEach(function (r) { h += '<tr><th>' + r[0] + '</th><td>' + esc(r[1]) + '</td></tr>'; });
    h += '</table><table><tr><th colspan="3">Vetting checks</th></tr>';
    c.checks.forEach(function (k) {
      const ic = k.severity === 'ok' ? '✔' : (k.severity === 'warn' ? '!' : '✘');
      h += '<tr><td class="' + k.severity + '">' + ic + '</td><td>' + esc(k.name) + '</td><td class="d">' + esc(k.detail) + '</td></tr>';
    });
    h += '</table></div>';
    if (imgs) {
      h += '<div class="imgs">';
      ['bls', 'fold', 'oe', 'sec', 'ep'].forEach(function (k) { if (imgs[k]) h += '<img src="' + imgs[k] + '">'; });
      h += '</div>';
    }
    return h + '</section>';
  }

  function build(res, images, truthHtml) {
    const m = res.lc.meta || {};
    const p = res.params;
    const when = new Date().toLocaleString();
    let h = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>ExoTransit report - ' + esc(m.name || 'target') + '</title><style>' +
      'body{font:13px/1.45 "Segoe UI",system-ui,sans-serif;color:#111;max-width:1000px;margin:24px auto;padding:0 20px}' +
      'h1{margin:0}h2{border-bottom:2px solid #ffb03b;padding-bottom:4px;margin-top:28px}' +
      'table{border-collapse:collapse;width:100%;font-size:12.5px}th,td{text-align:left;padding:4px 6px;border-bottom:1px solid #e3e3e3;vertical-align:top}' +
      'th{width:42%;color:#444;font-weight:600}.two{display:grid;grid-template-columns:1fr 1.3fr;gap:18px}' +
      '.imgs{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}.imgs img,.wide img{width:100%;border:1px solid #ddd;border-radius:6px;background:#0b1020}' +
      '.pc{color:#0a9a5c}.fp{color:#d6283f}.warn{color:#c77700}.none{color:#666}.ok{color:#0a9a5c;width:18px}.fail{color:#d6283f;width:18px}' +
      '.d{color:#555}.meta{color:#555}.box{background:#f5f7ff;border:1px solid #dfe4ff;border-radius:8px;padding:10px 14px;margin-top:12px}' +
      '.cand{page-break-inside:avoid}@media print{.imgs img{max-height:230px;object-fit:contain}}' +
      '</style></head><body>';
    h += '<h1>ExoTransit analysis report</h1><p class="meta">Generated ' + esc(when) + ' · ExoTransit v1.0</p>';
    h += '<h2>Target &amp; data</h2><table>' +
      '<tr><th>Target</th><td>' + esc(m.name || 'Uploaded light curve') + '</td></tr>' +
      '<tr><th>Source</th><td>' + esc(m.source === 'simulated' ? 'Simulated TESS-like light curve (known ground truth)' : (m.source || '') + ' ' + (m.mission || '') + (m.sector ? ' sector/quarter ' + m.sector : '')) + '</td></tr>' +
      '<tr><th>Points</th><td>' + res.lc.report.kept + ' used of ' + res.lc.report.raw + ' (' + res.lc.report.nan + ' NaN, ' + res.lc.report.flagged + ' flagged, ' + res.pre.clipped + ' clipped)</td></tr>' +
      '<tr><th>Baseline</th><td>' + fmt(res.pre.baseline, 2) + ' days in ' + res.pre.segments + ' segment(s)</td></tr>' +
      '<tr><th>Noise after detrending</th><td>' + fmt(res.pre.noise * 1e6, 0) + ' ppm per cadence</td></tr>' +
      '<tr><th>Stellar radius used</th><td>' + fmt(res.rStar, 2) + ' R☉</td></tr></table>';
    h += '<h2>Settings</h2><table>' +
      '<tr><th>Detrending</th><td>' + esc(p.method) + ', window ' + p.window + ' d, upper clip ' + p.clipSigma + 'σ</td></tr>' +
      '<tr><th>Period search</th><td>' + p.pMin + ' to ' + fmt(Math.min(p.pMax, res.pre.baseline / 2), 2) + ' d, ' + p.nPeriods + ' trial periods + refinement</td></tr>' +
      '<tr><th>Detection thresholds</th><td>SNR ≥ ' + p.snr + ', SDE ≥ ' + p.sde + '</td></tr></table>';
    if (images && images.raw) h += '<div class="wide"><img src="' + images.raw + '"></div>';
    if (images && images.flat) h += '<div class="wide"><img src="' + images.flat + '"></div>';
    if (truthHtml) h += '<h2>Ground-truth comparison</h2><div class="box">' + truthHtml + '</div>';
    res.candidates.forEach(function (c, i) { h += candidateSection(c, images && images.cands ? images.cands[i] : null); });
    h += '<h2>Pipeline log</h2><table>';
    res.log.forEach(function (l) { h += '<tr><th>' + esc(l.name) + '</th><td>' + esc(l.detail) + ' <span class="d">(' + fmt(l.ms, 0) + ' ms)</span></td></tr>'; });
    h += '<tr><th>Total</th><td>' + fmt(res.totalMs / 1000, 2) + ' s</td></tr></table>';
    h += '<h2>Method</h2><p>Detrending: gap-aware sliding robust fit with Tukey-biweight re-weighting. Search: Box Least Squares ' +
      '(Kovács et al. 2002) on a uniform frequency grid, periodogram detrended to compute the Signal Detection Efficiency, then refined. ' +
      'Characterisation: least-squares trapezoid fit; R<sub>p</sub> = √depth × R★. Vetting: red-noise SNR on the transit timescale, ' +
      'transit count, single-event dominance, odd/even depth, secondary eclipse, duration and radius plausibility. ' +
      'A "planet candidate" is not a confirmed planet: confirmation needs follow-up (e.g. radial-velocity mass measurement).</p>';
    return h + '</body></html>';
  }

  ET.report = { build, esc };
})(typeof globalThis !== 'undefined' ? (globalThis.ET = globalThis.ET || {}) : (window.ET = window.ET || {}));
