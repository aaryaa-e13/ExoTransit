/* ExoTransit - plot.js
 * Tiny dependency-free interactive canvas plotter: scatter/line/error bars,
 * vertical markers, drag-to-zoom (x), wheel zoom, double-click reset, hover
 * readout and PNG export. HiDPI aware.
 */
(function (ET) {
  'use strict';

  function niceStep(range, target) {
    const raw = range / target;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
  }

  function quantile(sorted, q) {
    if (!sorted.length) return 0;
    const i = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
    return sorted[i];
  }

  function Plot(canvas, opts) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.o = Object.assign({ xlabel: '', ylabel: '', title: '', yFmt: null, xFmt: null,
                             robustY: true, logX: false, pad: { l: 70, r: 16, t: 26, b: 42 } }, opts || {});
    this.series = [];
    this.view = null;
    this.hover = null;
    this.drag = null;
    this._bind();
  }

  Plot.prototype.setData = function (series, opts) {
    this.series = series;
    if (opts) Object.assign(this.o, opts);
    this.full = this._extent();
    this.view = Object.assign({}, this.full);
    this.render();
  };

  Plot.prototype._extent = function () {
    let x0 = Infinity, x1 = -Infinity;
    const ys = [];
    for (const s of this.series) {
      if ((s.type !== 'points' && s.type !== 'line' && s.type !== 'errorbars') || s.noExtent) continue;
      for (let i = 0; i < s.x.length; i++) {
        const x = s.x[i], y = s.y[i];
        if (!isFinite(x) || !isFinite(y)) continue;
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        ys.push(y);
      }
    }
    ys.sort(function (a, b) { return a - b; });
    let y0, y1;
    if (this.o.robustY && ys.length > 50) { y0 = quantile(ys, 0.001); y1 = quantile(ys, 0.999); }
    else { y0 = ys[0]; y1 = ys[ys.length - 1]; }
    if (this.o.yMin !== undefined) y0 = this.o.yMin;
    if (this.o.yMax !== undefined) y1 = this.o.yMax;
    if (this.o.xMin !== undefined) x0 = this.o.xMin;
    if (this.o.xMax !== undefined) x1 = this.o.xMax;
    const py = (y1 - y0) * 0.08 || 1e-3;
    return { x0, x1, y0: y0 - py, y1: y1 + py };
  };

  Plot.prototype._size = function () {
    const dpr = window.devicePixelRatio || 1;
    const w = this.c.clientWidth, h = this.c.clientHeight;
    if (this.c.width !== Math.round(w * dpr) || this.c.height !== Math.round(h * dpr)) {
      this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr);
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  };

  Plot.prototype.render = function () {
    if (!this.view) return;
    const { w, h } = this._size();
    const ctx = this.ctx, o = this.o, P = o.pad, v = this.view;
    const css = getComputedStyle(document.documentElement);
    const fg = css.getPropertyValue('--plot-fg').trim() || '#cfd8ff';
    const grid = css.getPropertyValue('--plot-grid').trim() || 'rgba(255,255,255,0.07)';
    ctx.clearRect(0, 0, w, h);
    const pw = w - P.l - P.r, ph = h - P.t - P.b;
    const lx = o.logX;
    const tx = lx
      ? function (x) { return P.l + (Math.log10(x) - Math.log10(v.x0)) / (Math.log10(v.x1) - Math.log10(v.x0)) * pw; }
      : function (x) { return P.l + (x - v.x0) / (v.x1 - v.x0) * pw; };
    const ty = function (y) { return P.t + (1 - (y - v.y0) / (v.y1 - v.y0)) * ph; };
    this._tx = tx; this._ty = ty; this._pw = pw; this._ph = ph;

    // Grid + ticks
    ctx.font = '11px Inter, system-ui, sans-serif';
    ctx.fillStyle = fg; ctx.strokeStyle = grid; ctx.lineWidth = 1;
    const ys = niceStep(v.y1 - v.y0, 5);
    for (let y = Math.ceil(v.y0 / ys) * ys; y <= v.y1; y += ys) {
      const py = ty(y);
      ctx.beginPath(); ctx.moveTo(P.l, py); ctx.lineTo(P.l + pw, py); ctx.stroke();
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(o.yFmt ? o.yFmt(y) : +y.toPrecision(6), P.l - 6, py);
    }
    if (lx) {
      for (let e = Math.floor(Math.log10(v.x0)); e <= Math.ceil(Math.log10(v.x1)); e++) {
        for (const m of [1, 2, 5]) {
          const x = m * Math.pow(10, e);
          if (x < v.x0 || x > v.x1) continue;
          const px = tx(x);
          ctx.beginPath(); ctx.moveTo(px, P.t); ctx.lineTo(px, P.t + ph); ctx.stroke();
          ctx.textAlign = 'center'; ctx.textBaseline = 'top';
          ctx.fillText(String(x), px, P.t + ph + 6);
        }
      }
    } else {
      const xs = niceStep(v.x1 - v.x0, 8);
      for (let x = Math.ceil(v.x0 / xs) * xs; x <= v.x1; x += xs) {
        const px = tx(x);
        ctx.beginPath(); ctx.moveTo(px, P.t); ctx.lineTo(px, P.t + ph); ctx.stroke();
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText(o.xFmt ? o.xFmt(x) : +x.toPrecision(7), px, P.t + ph + 6);
      }
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(o.xlabel, P.l + pw / 2, h - 4);
    ctx.save(); ctx.translate(13, P.t + ph / 2); ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = 'middle'; ctx.fillText(o.ylabel, 0, 0); ctx.restore();

    // Data (clipped to the plot area)
    ctx.save();
    ctx.beginPath(); ctx.rect(P.l, P.t, pw, ph); ctx.clip();
    for (const s of this.series) {
      ctx.globalAlpha = s.alpha === undefined ? 1 : s.alpha;
      ctx.fillStyle = s.color; ctx.strokeStyle = s.color;
      if (s.type === 'points') {
        const r = s.size || 1.6;
        for (let i = 0; i < s.x.length; i++) {
          const x = s.x[i];
          if (x < v.x0 || x > v.x1) continue;
          ctx.fillRect(tx(x) - r / 2, ty(s.y[i]) - r / 2, r, r);
        }
      } else if (s.type === 'line') {
        ctx.lineWidth = s.width || 1.5;
        ctx.beginPath();
        let pen = false, prev = null;
        for (let i = 0; i < s.x.length; i++) {
          const x = s.x[i];
          if (!isFinite(s.y[i]) || (s.gap && prev !== null && x - prev > s.gap)) { pen = false; }
          prev = x;
          if (!isFinite(s.y[i])) continue;
          if (!pen) { ctx.moveTo(tx(x), ty(s.y[i])); pen = true; } else ctx.lineTo(tx(x), ty(s.y[i]));
        }
        ctx.stroke();
      } else if (s.type === 'errorbars') {
        ctx.lineWidth = 1.2;
        const r = s.size || 4;
        for (let i = 0; i < s.x.length; i++) {
          const px = tx(s.x[i]), py = ty(s.y[i]);
          ctx.beginPath(); ctx.moveTo(px, ty(s.y[i] - s.e[i])); ctx.lineTo(px, ty(s.y[i] + s.e[i])); ctx.stroke();
          ctx.beginPath(); ctx.arc(px, py, r / 2, 0, 6.283); ctx.fill();
        }
      } else if (s.type === 'vlines') {
        ctx.lineWidth = s.width || 1; ctx.setLineDash(s.dash || [4, 4]);
        for (const x of s.x) {
          if (x < v.x0 || x > v.x1) continue;
          ctx.beginPath(); ctx.moveTo(tx(x), P.t); ctx.lineTo(tx(x), P.t + ph); ctx.stroke();
        }
        ctx.setLineDash([]);
      } else if (s.type === 'hline') {
        ctx.lineWidth = s.width || 1; ctx.setLineDash(s.dash || [6, 4]);
        ctx.beginPath(); ctx.moveTo(P.l, ty(s.y)); ctx.lineTo(P.l + pw, ty(s.y)); ctx.stroke();
        ctx.setLineDash([]);
      } else if (s.type === 'label') {
        ctx.font = 'bold 11px Inter, system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        ctx.fillText(s.text, tx(s.x) + 5, ty(s.y) - 3);
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // Frame, title
    ctx.strokeStyle = 'rgba(160,180,255,0.35)';
    ctx.strokeRect(P.l + 0.5, P.t + 0.5, pw, ph);
    if (o.title) {
      ctx.fillStyle = fg; ctx.font = '600 12px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText(o.title, P.l, P.t - 6);
    }
    // Legend
    const leg = this.series.filter(function (s) { return s.label; });
    if (leg.length) {
      ctx.font = '11px Inter, system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      let x = P.l + pw;
      for (let i = leg.length - 1; i >= 0; i--) {
        const s = leg[i];
        const tw = ctx.measureText(s.label).width;
        ctx.fillStyle = fg; ctx.fillText(s.label, x, P.t - 6);
        ctx.fillStyle = s.color; ctx.fillRect(x - tw - 14, P.t - 14, 9, 9);
        x -= tw + 26;
      }
    }
    // Drag rectangle
    if (this.drag && this.drag.x1 !== undefined) {
      ctx.fillStyle = 'rgba(120,160,255,0.15)';
      ctx.fillRect(Math.min(this.drag.x0, this.drag.x1), P.t, Math.abs(this.drag.x1 - this.drag.x0), ph);
    }
    // Hover readout
    if (this.hover) {
      const hx = this.hover.px;
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(hx, P.t); ctx.lineTo(hx, P.t + ph); ctx.stroke(); ctx.setLineDash([]);
      const txt = (o.hoverFmt ? o.hoverFmt(this.hover.x, this.hover.y) :
        'x ' + this.hover.x.toPrecision(7) + '  y ' + this.hover.y.toPrecision(6));
      ctx.font = '11px ui-monospace, Consolas, monospace';
      const tw = ctx.measureText(txt).width;
      const bx = Math.min(hx + 8, P.l + pw - tw - 10);
      ctx.fillStyle = 'rgba(10,14,30,0.85)'; ctx.fillRect(bx, P.t + 6, tw + 10, 18);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, bx + 5, P.t + 15);
    }
  };

  Plot.prototype._invX = function (px) {
    const v = this.view, P = this.o.pad;
    const f = (px - P.l) / this._pw;
    if (this.o.logX) return Math.pow(10, Math.log10(v.x0) + f * (Math.log10(v.x1) - Math.log10(v.x0)));
    return v.x0 + f * (v.x1 - v.x0);
  };
  Plot.prototype._invY = function (py) {
    const v = this.view, P = this.o.pad;
    return v.y0 + (1 - (py - P.t) / this._ph) * (v.y1 - v.y0);
  };

  Plot.prototype._bind = function () {
    const self = this, c = this.c;
    const pos = function (e) { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    c.addEventListener('mousedown', function (e) { const p = pos(e); self.drag = { x0: p.x }; });
    c.addEventListener('mousemove', function (e) {
      if (!self.view || !self._pw) return;
      const p = pos(e);
      if (self.drag) self.drag.x1 = p.x;
      self.hover = { px: p.x, x: self._invX(p.x), y: self._invY(p.y) };
      self.render();
    });
    c.addEventListener('mouseleave', function () { self.hover = null; self.drag = null; self.render(); });
    window.addEventListener('mouseup', function () {
      if (!self.drag) return;
      const d = self.drag; self.drag = null;
      if (d.x1 !== undefined && Math.abs(d.x1 - d.x0) > 8) {
        const a = self._invX(Math.min(d.x0, d.x1)), b = self._invX(Math.max(d.x0, d.x1));
        self.zoomTo(a, b);
      } else self.render();
    });
    c.addEventListener('dblclick', function () { self.reset(); });
    c.addEventListener('wheel', function (e) {
      if (!self.view) return;
      e.preventDefault();
      const p = pos(e), xc = self._invX(p.x), k = e.deltaY > 0 ? 1.25 : 0.8;
      const v = self.view;
      if (self.o.logX) {
        const l0 = Math.log10(v.x0), l1 = Math.log10(v.x1), lc = Math.log10(xc);
        self.zoomTo(Math.pow(10, lc - (lc - l0) * k), Math.pow(10, lc + (l1 - lc) * k));
      } else self.zoomTo(xc - (xc - v.x0) * k, xc + (v.x1 - xc) * k);
    }, { passive: false });
    window.addEventListener('resize', function () { self.render(); });
  };

  /** Zoom x-range and re-fit y to the visible data. */
  Plot.prototype.zoomTo = function (a, b) {
    const f = this.full;
    a = Math.max(a, f.x0); b = Math.min(b, f.x1);
    if (b <= a) return;
    const ys = [];
    for (const s of this.series) {
      if (s.type !== 'points' && s.type !== 'line' && s.type !== 'errorbars') continue;
      if (s.noExtent) continue;
      for (let i = 0; i < s.x.length; i++) if (s.x[i] >= a && s.x[i] <= b && isFinite(s.y[i])) ys.push(s.y[i]);
    }
    ys.sort(function (p, q) { return p - q; });
    let y0 = ys.length > 50 && this.o.robustY ? quantile(ys, 0.002) : ys[0];
    let y1 = ys.length > 50 && this.o.robustY ? quantile(ys, 0.998) : ys[ys.length - 1];
    if (this.o.yMin !== undefined) y0 = this.o.yMin;
    if (ys.length === 0) { y0 = f.y0; y1 = f.y1; }
    const py = (y1 - y0) * 0.08 || 1e-4;
    this.view = { x0: a, x1: b, y0: y0 - py, y1: y1 + py };
    this.render();
  };

  Plot.prototype.reset = function () { this.view = Object.assign({}, this.full); this.render(); };
  Plot.prototype.toPNG = function () { return this.c.toDataURL('image/png'); };

  ET.Plot = Plot;
})(typeof globalThis !== 'undefined' ? (globalThis.ET = globalThis.ET || {}) : (window.ET = window.ET || {}));
