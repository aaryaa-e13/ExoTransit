/* Minimal FITS BINTABLE writer used by the tests and to build the sample file.
 * Produces a TESS-like layout: primary HDU (header only) + LIGHTCURVE extension. */
(function (ET) {
  'use strict';
  function card(key, value, comment) {
    let v;
    if (typeof value === 'string') v = ("'" + value + "'").padEnd(20, ' ');
    else if (typeof value === 'boolean') v = (value ? 'T' : 'F').padStart(20, ' ');
    else v = String(value).padStart(20, ' ');
    let s = key.padEnd(8, ' ') + '= ' + v + (comment ? ' / ' + comment : '');
    return s.slice(0, 80).padEnd(80, ' ');
  }
  function block(cards) {
    let s = cards.join('') + 'END'.padEnd(80, ' ');
    while (s.length % 2880) s += ' ';
    return s;
  }
  /** cols: [{name, form:'D'|'E'|'J', data:[]}] */
  function writeLC(cols, primaryKeys) {
    const prim = [card('SIMPLE', true), card('BITPIX', 8), card('NAXIS', 0), card('EXTEND', true)];
    for (const k in primaryKeys) prim.push(card(k, primaryKeys[k]));
    const size = { D: 8, E: 4, J: 4 };
    const rowLen = cols.reduce(function (a, c) { return a + size[c.form]; }, 0);
    const n = cols[0].data.length;
    const ext = [card('XTENSION', 'BINTABLE'), card('BITPIX', 8), card('NAXIS', 2), card('NAXIS1', rowLen),
      card('NAXIS2', n), card('PCOUNT', 0), card('GCOUNT', 1), card('TFIELDS', cols.length)];
    cols.forEach(function (c, i) { ext.push(card('TTYPE' + (i + 1), c.name)); ext.push(card('TFORM' + (i + 1), c.form)); });
    ext.push(card('EXTNAME', 'LIGHTCURVE'));
    const h1 = block(prim), h2 = block(ext);
    let dataLen = rowLen * n;
    const padded = Math.ceil(dataLen / 2880) * 2880;
    const buf = new ArrayBuffer(h1.length + h2.length + padded);
    const u8 = new Uint8Array(buf), dv = new DataView(buf);
    let p = 0;
    for (const s of [h1, h2]) for (let i = 0; i < s.length; i++) u8[p++] = s.charCodeAt(i);
    for (let r = 0; r < n; r++) {
      for (const c of cols) {
        const v = c.data[r];
        if (c.form === 'D') { dv.setFloat64(p, v, false); p += 8; }
        else if (c.form === 'E') { dv.setFloat32(p, v, false); p += 4; }
        else { dv.setInt32(p, v, false); p += 4; }
      }
    }
    return buf;
  }
  ET.fitswriter = { writeLC };
})(typeof globalThis !== 'undefined' ? (globalThis.ET = globalThis.ET || {}) : (window.ET = window.ET || {}));
