#!/usr/bin/env node
/* Node test runner:  node tests/run_tests.js [--ir]   (--ir also runs injection-recovery) */
'use strict';
const path = require('path');
const root = path.join(__dirname, '..');
['util', 'simulate', 'ingest', 'preprocess', 'bls', 'vetting', 'pipeline'].forEach(function (m) {
  require(path.join(root, 'js', m + '.js'));
});
require(path.join(__dirname, 'fitswriter.js'));
require(path.join(__dirname, 'tests.js'));

(async function () {
  console.log('ExoTransit automated tests\n');
  const res = await ET.tests.runAll(function (r) {
    console.log((r.pass ? '  PASS ' : '  FAIL ') + r.id.padEnd(6) + ' [' + r.req + '] ' + r.name +
      '\n         ' + r.detail + '  (' + r.ms.toFixed(0) + ' ms)');
  });
  const pass = res.filter(function (r) { return r.pass; }).length;
  console.log('\n' + pass + '/' + res.length + ' tests passed');
  if (process.argv.includes('--ir')) {
    console.log('\nInjection-recovery (period x depth, 500 ppm noise):');
    const ir = await ET.tests.injectionRecovery(function (c) {
      console.log('  P=' + String(c.period).padEnd(4) + ' d  depth=' + String(c.depth).padEnd(5) + ' ppm  recovered ' + (c.rate * 100).toFixed(0) + '%');
    });
  }
  process.exit(pass === res.length ? 0 : 1);
})();
