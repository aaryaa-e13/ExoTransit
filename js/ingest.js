/* ExoTransit - ingest.js
 * Reads light curves from CSV/TXT or NASA TESS/Kepler FITS light-curve files
 * (BINTABLE extension with TIME / PDCSAP_FLUX / QUALITY columns) and cleans them.
 * The FITS reader is a minimal pure-JS implementation (no libraries).
 */
(function (ET) {
  'use strict';

  const TIME_KEYS = ['time', 'btjd', 'bjd', 'bjd_tdb', 'jd', 'hjd', 'mjd', 't', 'times'];
  const FLUX_KEYS = ['pdcsap_flux', 'flux', 'sap_flux', 'kspsap_flux', 'det_flux', 'norm_flux', 'relflux', 'f'];
  const ERR_KEYS = ['pdcsap_flux_err', 'flux_err', 'sap_flux_err', 'kspsap_flux_err', 'err', 'error', 'e', 'sigma'];
  const QUAL_KEYS = ['quality', 'sap_quality', 'flag', 'flags', 'q'];

  function pick(names, keys) {
    for (const k of keys) {
      const i = names.indexOf(k);
      if (i >= 0) return i;
    }
    return -1;
  }

  /* ---------------- CSV / whitespace text ---------------- */
  function parseCSV(text) {
    const lines = text.split(/\r?\n/).filter(function (l) {
      const s = l.trim();
      return s.length && s[0] !== '#' && s[0] !== '\\' && s[0] !== '|';
    });
    if (lines.length < 10) throw new Error('File has fewer than 10 data rows.');
    const delim = lines[0].indexOf(',') >= 0 ? ',' : (lines[0].indexOf('\t') >= 0 ? '\t' : /\s+/);
    const split = function (l) { return l.trim().split(delim).map(function (s) { return s.trim().replace(/^"|"$/g, ''); }); };
    let first = split(lines[0]);
    let header = null;
    if (first.some(function (v) { return v !== '' && isNaN(Number(v)); })) {
      header = first.map(function (h) { return h.toLowerCase(); });
      lines.shift();
    }
    let ti = 0, fi = 1, ei = 2, qi = -1;
    if (header) {
      ti = pick(header, TIME_KEYS); fi = pick(header, FLUX_KEYS);
      ei = pick(header, ERR_KEYS); qi = pick(header, QUAL_KEYS);
      if (ti < 0 || fi < 0) {
        throw new Error('Could not find time/flux columns. Found: ' + header.join(', ') +
          '. Expected e.g. "time" and "flux" (or "pdcsap_flux").');
      }
    }
    const out = { time: [], flux: [], flux_err: [], quality: [] };
    for (const l of lines) {
      const c = split(l);
      out.time.push(Number(c[ti]));
      out.flux.push(Number(c[fi]));
      out.flux_err.push(ei >= 0 && c[ei] !== undefined ? Number(c[ei]) : NaN);
      out.quality.push(qi >= 0 ? Number(c[qi]) || 0 : 0);
    }
    out.meta = { source: 'csv', columns: header ? header.join(', ') : '(no header: time, flux[, err])' };
    return out;
  }

  /* ---------------- FITS ---------------- */
  const BLOCK = 2880;

  function readHeader(bytes, offset) {
    const cards = {};
    const order = [];
    let pos = offset;
    for (;;) {
      if (pos + BLOCK > bytes.length) throw new Error('Truncated FITS header.');
      let ended = false;
      for (let c = 0; c < 36; c++) {
        let card = '';
        for (let i = 0; i < 80; i++) card += String.fromCharCode(bytes[pos + c * 80 + i]);
        const key = card.slice(0, 8).trim();
        if (key === 'END') { ended = true; break; }
        if (card.slice(8, 10) === '= ') {
          let raw = card.slice(10);
          let val;
          const q = raw.indexOf("'");
          if (q >= 0 && raw.slice(0, q).trim() === '') {
            const end = raw.indexOf("'", q + 1);
            val = raw.slice(q + 1, end).trim();
          } else {
            raw = raw.split('/')[0].trim();
            if (raw === 'T') val = true;
            else if (raw === 'F') val = false;
            else val = Number(raw.replace('D', 'E'));
          }
          cards[key] = val; order.push(key);
        }
      }
      pos += BLOCK;
      if (ended) break;
    }
    return { cards, next: pos };
  }

  function dataSize(h) {
    const naxis = h.NAXIS || 0;
    if (naxis === 0) return 0;
    let n = Math.abs(h.BITPIX) / 8;
    for (let i = 1; i <= naxis; i++) n *= h['NAXIS' + i];
    n = (n + (h.PCOUNT || 0)) * (h.GCOUNT || 1);
    return Math.ceil(n / BLOCK) * BLOCK;
  }

  const TSIZE = { L: 1, X: 1, B: 1, I: 2, J: 4, K: 8, A: 1, E: 4, D: 8, C: 8, M: 16, P: 8, Q: 16 };

  function parseFITS(buffer) {
    const bytes = new Uint8Array(buffer);
    const sig = String.fromCharCode.apply(null, bytes.slice(0, 6));
    if (sig !== 'SIMPLE') throw new Error('Not a FITS file (missing SIMPLE keyword).');
    const view = new DataView(buffer);
    let pos = 0;
    let primary = null;
    for (let hdu = 0; hdu < 20 && pos < bytes.length; hdu++) {
      const hd = readHeader(bytes, pos);
      const h = hd.cards;
      if (hdu === 0) primary = h;
      const dataStart = hd.next;
      if (h.XTENSION === 'BINTABLE') {
        const nf = h.TFIELDS, rowLen = h.NAXIS1, nrows = h.NAXIS2;
        const cols = [];
        let off = 0;
        for (let i = 1; i <= nf; i++) {
          const form = String(h['TFORM' + i]);
          const m = form.match(/^(\d*)([A-Z])/);
          const rep = m[1] === '' ? 1 : Number(m[1]);
          const type = m[2];
          const name = String(h['TTYPE' + i] || ('COL' + i)).toLowerCase();
          cols.push({ name, type, rep, off });
          off += type === 'X' ? Math.ceil(rep / 8) : rep * TSIZE[type];
        }
        const names = cols.map(function (c) { return c.name; });
        const ti = pick(names, TIME_KEYS), fi = pick(names, FLUX_KEYS);
        if (ti >= 0 && fi >= 0) {
          const ei = pick(names, ERR_KEYS), qi = pick(names, QUAL_KEYS);
          const read = function (col, row) {
            const p = dataStart + row * rowLen + col.off;
            switch (col.type) {
              case 'D': return view.getFloat64(p, false);
              case 'E': return view.getFloat32(p, false);
              case 'J': return view.getInt32(p, false);
              case 'I': return view.getInt16(p, false);
              case 'K': return Number(view.getBigInt64(p, false));
              case 'B': return view.getUint8(p);
              default: return NaN;
            }
          };
          const out = { time: [], flux: [], flux_err: [], quality: [] };
          for (let r = 0; r < nrows; r++) {
            out.time.push(read(cols[ti], r));
            out.flux.push(read(cols[fi], r));
            out.flux_err.push(ei >= 0 ? read(cols[ei], r) : NaN);
            out.quality.push(qi >= 0 ? read(cols[qi], r) : 0);
          }
          const P = primary || {};
          out.meta = {
            source: 'fits',
            name: P.OBJECT || (P.TICID ? 'TIC ' + P.TICID : (P.KEPLERID ? 'KIC ' + P.KEPLERID : 'FITS target')),
            mission: P.TELESCOP || P.MISSION || '',
            sector: P.SECTOR || P.QUARTER || P.CAMPAIGN || '',
            stellarRadius: (typeof P.RADIUS === 'number' && P.RADIUS > 0) ? P.RADIUS : null,
            teff: (typeof P.TEFF === 'number') ? P.TEFF : null,
            columns: names[ti] + ', ' + names[fi] + (ei >= 0 ? ', ' + names[ei] : '') + (qi >= 0 ? ', ' + names[qi] : '')
          };
          return out;
        }
      }
      pos = dataStart + dataSize(h);
    }
    throw new Error('No binary table with TIME and FLUX columns found in this FITS file.');
  }

  /** Remove NaNs, flagged cadences, sort by time. Returns cleaned LC + a report. */
  function clean(lc, opts) {
    opts = opts || {};
    const dropFlagged = opts.dropFlagged !== false;
    const n0 = lc.time.length;
    let nNaN = 0, nFlag = 0;
    const idx = [];
    for (let i = 0; i < n0; i++) {
      if (!isFinite(lc.time[i]) || !isFinite(lc.flux[i])) { nNaN++; continue; }
      if (dropFlagged && lc.quality[i]) { nFlag++; continue; }
      idx.push(i);
    }
    idx.sort(function (a, b) { return lc.time[a] - lc.time[b]; });
    const t = new Float64Array(idx.length), f = new Float64Array(idx.length), e = new Float64Array(idx.length);
    for (let j = 0; j < idx.length; j++) {
      t[j] = lc.time[idx[j]]; f[j] = lc.flux[idx[j]]; e[j] = lc.flux_err[idx[j]];
    }
    if (idx.length < 100) throw new Error('Only ' + idx.length + ' valid points after cleaning; need at least 100.');
    return { time: t, flux: f, flux_err: e, meta: lc.meta || {},
             report: { raw: n0, nan: nNaN, flagged: nFlag, kept: idx.length } };
  }

  function fromFile(name, buffer) {
    const lower = name.toLowerCase();
    if (/\.(fits|fit|fts)$/.test(lower)) return parseFITS(buffer);
    const text = new TextDecoder().decode(buffer);
    return parseCSV(text);
  }

  ET.ingest = { parseCSV, parseFITS, clean, fromFile };
})(typeof globalThis !== 'undefined' ? (globalThis.ET = globalThis.ET || {}) : (window.ET = window.ET || {}));
