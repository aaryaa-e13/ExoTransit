# ExoTransit – Exoplanet Transit Detection & Vetting Pipeline

**Live demo:** https://aaryaa-e13.github.io/ExoTransit/

A browser-based tool that finds exoplanet transits in TESS and Kepler light curves: detrending, Box Least Squares period search, transit fitting and false-positive vetting, with no installation and no external libraries.

ExoTransit finds planets around other stars from their light curves (brightness over time). It reads NASA
TESS/Kepler FITS files or CSV files, removes stellar variability, searches for periodic transits with the
Box Least Squares algorithm, estimates the planet's size, runs eight false-positive checks, and exports a report.

## How to run
**Double-click `index.html`.** It opens in your browser. No installation, no internet, no libraries.

1. Pick a demo star on the left (each has a known answer) or drop a CSV/FITS file.
2. Press **Run pipeline**.
3. Read the verdict, explore the plots (drag to zoom, double-click to reset), and export the report.

**Tests:** open `tests/tests.html` and press *Run all tests*, or, with Node.js installed:
```
node tests/run_tests.js          # 20 unit/system/performance tests
node tests/run_tests.js --ir     # + injection-recovery experiment
```

## Using real NASA data

1. Go to https://mast.stsci.edu (or https://exofop.ipac.caltech.edu/tess/), search a TESS target, e.g. `TOI-270` or `WASP-18`.
2. Download a light curve file ending in `_lc.fits` (2-minute cadence "SPOC" product).
3. Drop it on the app. The target name, sector and star radius are read from the file header.

## Features

- CSV and FITS input (pure-JavaScript FITS reader), NaN / quality-flag cleaning
- Gap-aware robust detrending (local quadratic or biweight), one-sided outlier clipping
- Box Least Squares search (~8,000 periods, uniform in frequency) with SDE and peak refinement
- Trapezoid transit fit, planet radius and size class
- Vetting: red-noise SNR, SDE, transit count, single-event, odd/even, secondary eclipse, duration, radius
- Multi-planet search (mask and repeat, stops at harmonics)
- 7 interactive plots, HTML/PDF report, JSON and CSV export
- 7 simulated demo stars with known answers, including a fake planet (eclipsing binary) and a no-planet control

## Project structure
```
index.html            the app
css/style.css         styling
js/util.js            statistics, random numbers
js/simulate.js        synthetic TESS-like light curves + demo catalogue
js/ingest.js          CSV / FITS reading and cleaning
js/preprocess.js      normalising, detrending, clipping
js/bls.js             Box Least Squares period search
js/vetting.js         transit fit, radius, false-positive tests, verdict
js/pipeline.js        runs all stages, multi-planet loop, timing
js/plot.js            interactive canvas plots
js/report.js          exportable HTML report
js/app.js             user interface controller
tests/                automated tests (browser + Node), FITS writer, sample generator
data/                 sample CSV and FITS files
docs/                 SRS, design + UML, project plan (Scrum, WBS, PERT/CPM, Gantt, COCOMO, risks), test plan
```

## Documentation
Open `docs/README.html` for all project documents in one page, or read the Markdown files in `docs/`.
