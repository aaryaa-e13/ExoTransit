# 4. Test Plan and Results

## 4.1 Strategy

| Level | What | How | Tool |
|---|---|---|---|
| Unit (UT) | Single functions: statistics, parsers, detrending, BLS, fit, vetting | Automated, known inputs → expected outputs | `tests/tests.js` |
| System (ST) | Whole pipeline on each demo star with a known answer | Automated end-to-end | `tests/tests.js` |
| Performance (PT) | Speed on a full 2-minute-cadence sector | Automated timing | `tests/tests.js` |
| Validation | Detection completeness (injection-recovery) | Automated experiment | `tests/tests.html`, `--ir` |
| Manual (MT) | Browsers, offline use, usability, error handling | Checklist | People |

Run automated tests either by opening `tests/tests.html` and pressing **Run all tests**, or from a terminal:
```
node tests/run_tests.js        # unit + system + performance
node tests/run_tests.js --ir   # also the injection-recovery experiment
```

**Test data.** The simulator (`js/simulate.js`) creates TESS-like light curves with limb-darkened transits, star-spot
variability, white and correlated noise, a mid-sector data gap, thermal ramps and cosmic-ray spikes. Every
simulated star has a recorded true answer, so results can be checked objectively. This is the same "injection-recovery"
method NASA's Kepler and TESS teams use to measure pipeline completeness.

**Entry criteria:** module builds, code reviewed. **Exit criteria:** 100% of automated tests pass; no open
high-severity defect; manual checklist complete.

## 4.2 Test cases and results

| ID | Requirement | Test | Expected | Result |
|---|---|---|---|---|
| UT-01 | FR-04 | Median and MAD | Correct values, MAD ignores outlier | PASS |
| UT-02 | NFR-05 | Simulator reproducibility | Same seed gives identical data | PASS |
| UT-03 | FR-01 | CSV with comments, aliases (`PDCSAP_FLUX`), whitespace format | All parsed correctly | PASS |
| UT-04 | FR-03 | CSV without time/flux columns | Helpful error message | PASS |
| UT-05 | FR-02 | TESS-style FITS (float64 time, float32 flux, int32 quality, header keywords) | Columns and metadata decoded, PDCSAP chosen over SAP | PASS |
| UT-06 | FR-03 | Cleaning | NaN and flagged rows removed, time sorted | PASS |
| UT-07 | FR-04 | 1% sinusoidal variability + 2000 ppm transit | Residual < 100 ppm (got ~21), depth ≥ 1700 ppm kept (got ~1984) | PASS |
| UT-08 | FR-04 | Gap detection | 3 segments | PASS |
| UT-09 | FR-05 | BLS on 1000 ppm box transit, P = 4.2 d | Period within 0.004 d, SDE > 9 | PASS (P = 4.2007, SDE 21) |
| UT-10 | FR-06 | Trapezoid fit, noiseless | Depth ±300 ppm, duration ±0.3 h | PASS |
| UT-11 | FR-07 | Size classes; Earth–Sun transit duration | Correct classes; 13 h | PASS |
| UT-12 | FR-08 | Alternating-depth eclipses | Verdict "eclipsing binary" | PASS |
| ST-01 | FR-05..10 | Hot Jupiter | 1 planet candidate, P error < 0.1% | PASS |
| ST-02 | FR-05..10 | Sub-Neptune (~1000 ppm) | 1 planet candidate | PASS |
| ST-03 | FR-09 | Two-planet system | 2 planet candidates, both periods correct | PASS |
| ST-04 | FR-08 | Eclipsing binary | Rejected as false positive | PASS (odd/even 136σ) |
| ST-05 | NFR-04 | No-planet control star | No significant signal | PASS |
| ST-06 | FR-04 | Fast-rotating spotted star (1.5% spots) | Planet recovered after detrending | PASS |
| ST-07 | FR-05 | Super-Earth (~330 ppm) | 1 planet candidate | PASS |
| PT-01 | NFR-01 | 18,925-point (2-min cadence) light curve | < 15 s | PASS (~1 s) |

**Summary: 20 / 20 automated tests passed.**

### Manual tests
| ID | Requirement | Procedure | Expected |
|---|---|---|---|
| MT-01 | NFR-06 | Open `index.html` by double-click in Chrome, Edge and Firefox with Wi-Fi off | App loads and runs |
| MT-02 | FR-01/02 | Drop `data/sample_hot_jupiter.csv` and `data/sample_two_planets_lc.fits` | Data info shown, pipeline finds 1 and 2 planets |
| MT-03 | NFR-02 | Run with "Fine (16k)" grid | Progress bar moves; page stays responsive |
| MT-04 | NFR-07 | Give the app to a classmate with no instructions | Runs a demo and explains the verdict in < 1 minute |
| MT-05 | FR-03 | Drop an image or an empty CSV | Red error message, app keeps working |
| MT-06 | FR-11 | Click every export button | HTML report, PDF print view, JSON and CSV download and open |
| MT-07 | FR-10 | Drag-zoom, wheel-zoom, double-click reset, hover on each plot | Behaves as described |

## 4.3 Requirements traceability matrix

| Requirement | Design element | Code | Tests |
|---|---|---|---|
| FR-01 CSV input | Ingest module | `ingest.parseCSV` | UT-03, MT-02 |
| FR-02 FITS input | Ingest module | `ingest.parseFITS` | UT-05, MT-02 |
| FR-03 Cleaning & errors | Ingest module | `ingest.clean` | UT-04, UT-06, MT-05 |
| FR-04 Detrending | Preprocess module | `preprocess.run`, `biweightTrend` | UT-01, UT-07, UT-08, ST-06 |
| FR-05 BLS search | BLS module | `bls.search` | UT-09, ST-01..07 |
| FR-06 Transit fit | Vetting module | `vetting.fitTrapezoid` | UT-10 |
| FR-07 Radius & class | Vetting module | `vetting.classify`, `vet` | UT-11 |
| FR-08 Vetting | Vetting module | `vetting.vet` | UT-12, ST-04, ST-05 |
| FR-09 Multi-planet | Pipeline module | `pipeline.run`, `maskTransits` | ST-03 |
| FR-10 Plots | Plot + App | `Plot`, `app.render` | MT-07 |
| FR-11 Exports | Report + App | `report.build`, `export*` | MT-06 |
| FR-12 Demo targets | Simulator | `sim.CATALOGUE` | UT-02, ST-01..07 |
| NFR-01 Performance | Binned BLS, strided detrend | `bls.evalPeriod` | PT-01 |
| NFR-04 Reliability | Vetting thresholds | `vetting.vet` | Injection-recovery, ST-05 |

## 4.4 Injection-recovery results (validation)

Transits of known period and depth injected into simulated variable stars with 500 ppm noise per 10-minute
cadence (2 trials per cell). "Recovered" = correct period (±1%) **and** labelled planet candidate.

| Period \ Depth | 150 ppm | 300 ppm | 600 ppm | 1200 ppm | 2400 ppm |
|---|---|---|---|---|---|
| 1.5 d | 0% | 100% | 100% | 100% | 100% |
| 3 d | 0% | 0% | 100% | 100% | 100% |
| 6 d | 0% | 0% | 50% | 100% | 100% |
| 10 d | 0% | 0% | 0% | 100% | 100% |

**Interpretation.** Sensitivity falls for shallow, long-period planets because fewer transits fit in one 27-day sector,
so there is less signal to add up. That matches theory (SNR ∝ depth × √(number of transits)). Transits ≥ 1200 ppm
were recovered every time, meeting NFR-04.

## 4.5 Defects found and fixed (examples)

| ID | Found by | Description | Fix |
|---|---|---|---|
| D-01 | ST-06 | Spotted star: noise 1,700 ppm after detrending, planet missed | Added robust local-quadratic detrender (default) |
| D-02 | Injection-recovery | Real planets rejected as binaries (odd/even 3σ from leftover red noise) | Odd/even error includes red noise; threshold 4σ and >15% depth difference |
| D-03 | ST-04 | After an EB, residual wiggles reported as extra "planets" | Mask 1.5× duration; stop search at harmonics of earlier signals |
| D-04 | ST-01 | Hot Jupiter labelled a binary: odd/even differed by 3.7σ but only 5% (8,835 vs 8,398 ppm) | Odd/even test now also needs a >15% depth difference; secondary test likewise needs >10% of primary depth |
