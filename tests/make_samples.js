#!/usr/bin/env node
/* Regenerates the sample files in data/ (CSV + TESS-style FITS) from the simulator. */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
['util', 'simulate'].forEach(function (m) { require(path.join(root, 'js', m + '.js')); });
require(path.join(__dirname, 'fitswriter.js'));

const a = ET.sim.loadTarget('sim-hotjupiter');
let csv = '# ExoTransit sample: simulated hot Jupiter (P = 3.4731 d). Flux in electrons/s.\ntime,flux,flux_err,quality\n';
for (let i = 0; i < a.time.length; i++) {
  csv += a.time[i].toFixed(6) + ',' + (a.flux[i] * 52000).toFixed(2) + ',' + (a.flux_err[i] * 52000).toFixed(2) + ',' + a.quality[i] + '\n';
}
fs.writeFileSync(path.join(root, 'data', 'sample_hot_jupiter.csv'), csv);

const b = ET.sim.loadTarget('sim-multi');
const f = b.flux.map(function (x, i) { return i % 997 === 13 ? NaN : x * 18000; });
const buf = ET.fitswriter.writeLC([
  { name: 'TIME', form: 'D', data: b.time },
  { name: 'SAP_FLUX', form: 'E', data: f.map(function (x) { return x * 1.02; }) },
  { name: 'PDCSAP_FLUX', form: 'E', data: f },
  { name: 'PDCSAP_FLUX_ERR', form: 'E', data: b.flux_err.map(function (e) { return e * 18000; }) },
  { name: 'QUALITY', form: 'J', data: b.quality }
], { OBJECT: 'SIM-0003 (FITS demo)', TELESCOP: 'TESS', SECTOR: 1, RADIUS: 0.85, TEFF: 5200 });
fs.writeFileSync(path.join(root, 'data', 'sample_two_planets_lc.fits'), Buffer.from(buf));
console.log('wrote data/sample_hot_jupiter.csv and data/sample_two_planets_lc.fits');
