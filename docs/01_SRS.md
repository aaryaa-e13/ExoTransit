# 1. Software Requirements Specification (SRS)

**Project:** ExoTransit – Exoplanet Transit Detection & Vetting Pipeline  
**Version:** 1.0 (IEEE 830-style)

## 1.1 Introduction

### Purpose
This document specifies the requirements for ExoTransit, a tool that analyses a star's
brightness over time (a *light curve*) to detect periodic dips caused by orbiting planets,
estimate the planet's size, and reject common false alarms.

### Scope
ExoTransit runs entirely in a web browser with no installation or internet connection. It reads
light curves from NASA TESS/Kepler FITS files or CSV text files, removes stellar variability,
searches for periodic transits with the Box Least Squares (BLS) algorithm, vets each signal, and
produces an exportable report. It includes a simulator with known answers for demonstration and
testing.

Out of scope: confirming planets (needs radial-velocity follow-up), downloading data from online
archives inside the app, and target pixel file (image) analysis.

### Definitions
| Term | Meaning |
|---|---|
| Light curve | Brightness of a star versus time |
| Transit | Dip in brightness as a planet passes in front of its star |
| Depth | Fractional drop in brightness during transit (ppm = parts per million) |
| BLS | Box Least Squares periodogram: tests many trial periods for box-shaped dips |
| SDE | Signal Detection Efficiency: how far the best BLS peak stands out from the rest |
| SNR | Signal-to-noise ratio of the transit |
| Eclipsing binary (EB) | Two stars eclipsing each other; the main false positive |
| FITS | Flexible Image Transport System, the standard astronomy file format |
| PDCSAP flux | TESS/Kepler flux with spacecraft systematics already corrected |

## 1.2 Overall description

### Stakeholders and user classes
| Stakeholder | Interest | Priority |
|---|---|---|
| Astronomy / physics students | Learn how planets are found; analyse public data | Primary user |
| Amateur astronomers & citizen scientists | Check TESS targets for planet signals | Primary user |
| Faculty / astronomy club coordinators | Teaching tool, demonstrations | Secondary user |

### Operating environment
Any modern browser (Chrome, Edge, Firefox) on Windows, macOS or Linux. No server, no installation,
works offline. Optional: Node.js 18+ to run the automated tests from the command line.

### Constraints

- No third-party libraries (portable, auditable, nothing to install).
- Must handle a full TESS sector at 2-minute cadence (~20,000 points) on a student laptop.
- Data stays on the user's machine (files are read locally, never uploaded).

### Assumptions

- Input flux is already corrected for spacecraft systematics (PDCSAP) or is a reasonably clean light curve.
- Host star is a main-sequence star unless the user enters another radius.

## 1.3 Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-01 | The system shall load light curves from CSV/TXT files with time and flux columns, recognising common column names (time, btjd, flux, pdcsap_flux, flux_err, quality) and headerless files. | Must |
| FR-02 | The system shall load NASA TESS/Kepler FITS light-curve files (binary table extension), preferring PDCSAP flux, and read target name, mission, sector and stellar radius from the header. | Must |
| FR-03 | The system shall remove invalid (NaN) and quality-flagged cadences, sort data by time, and show a clear error message for unusable files. | Must |
| FR-04 | The system shall detrend stellar variability with a gap-aware robust sliding filter (user-selectable window and method) and clip upward outliers. | Must |
| FR-05 | The system shall search for periodic transits with BLS over a user-defined period range and report period, mid-transit time, depth, duration, SNR and SDE. | Must |
| FR-06 | The system shall fit a trapezoid transit model to estimate depth, duration and transit shape. | Should |
| FR-07 | The system shall estimate planet radius (Earth and Jupiter radii) from depth and stellar radius, and classify the planet size. | Must |
| FR-08 | The system shall vet each signal: SNR, SDE, number of transits, single-event dominance, odd/even depth, secondary eclipse, duration and radius plausibility, and give a verdict (planet candidate / eclipsing binary / inconclusive / no signal). | Must |
| FR-09 | The system shall search for additional planets by masking found transits and repeating the search, stopping at harmonics of earlier signals. | Should |
| FR-10 | The system shall display interactive plots (raw + trend, detrended, periodogram, folded transit, odd/even, secondary eclipse, per-transit depths) with zoom and hover read-outs. | Must |
| FR-11 | The system shall export a report (HTML / printable PDF), results (JSON) and detrended data (CSV). | Must |
| FR-12 | The system shall provide simulated demo targets with known answers and show whether each injected signal was recovered. | Should |

## 1.4 Non-functional requirements

| ID | Category | Requirement | Verified by |
|---|---|---|---|
| NFR-01 | Performance | A 20,000-point light curve shall be fully analysed in under 15 s on a typical laptop; a 10-minute-cadence sector in under 3 s. | PT-01, ST-01..07 timings |
| NFR-02 | Responsiveness | The interface shall stay responsive and show progress during analysis. | Manual test MT-03 |
| NFR-03 | Accuracy | Recovered periods shall be within 0.1% of the true period for detected planets in the demo set. | ST-01..07 |
| NFR-04 | Reliability | Transits ≥1200 ppm in 500 ppm-noise data shall be recovered ≥90% of the time; no planet candidate shall be reported for the no-planet control. | Injection-recovery, ST-05 |
| NFR-05 | Reproducibility | Identical input and settings shall give identical results; the report records all settings. | UT-02 |
| NFR-06 | Portability | Runs offline in Chrome/Edge/Firefox with no installation. | Manual test MT-01 |
| NFR-07 | Usability | A first-time user can analyse a demo target in under 1 minute, with plain-language verdicts. | Usability test MT-04 |
| NFR-08 | Maintainability | Code is split into single-responsibility modules with documented functions and ≥ 1 automated test per functional requirement. | Code review, traceability matrix |
| NFR-09 | Security & privacy | User files are processed locally only; untrusted file text is escaped before display. | Code review |

## 1.5 Use cases

| UC | Actor | Description |
|---|---|---|
| UC-1 Load demo target | Student | Selects a simulated star; raw light curve is previewed. |
| UC-2 Upload light curve | Student / amateur | Drops a CSV or FITS file; system validates and previews it, or explains the error. |
| UC-3 Configure analysis | Student | Adjusts detrend window, period range, thresholds, star radius. |
| UC-4 Run pipeline | Student | Starts analysis; sees progress and per-stage log. |
| UC-5 Inspect candidate | Student | Switches between signals, zooms plots, reads vetting checklist. |
| UC-6 Export report | Student / faculty | Downloads HTML/PDF report, JSON results or detrended CSV. |
| UC-7 Run test suite | Developer / reviewer | Opens the test page or runs `node tests/run_tests.js`. |

**UC-4 Run pipeline – main flow**

1. User presses *Run pipeline*.
2. System validates settings (FR-03); if invalid, shows the problem and stops.
3. System cleans the data, detrends it and logs the noise level (FR-03, FR-04).
4. System runs BLS, refines the peak and vets the signal (FR-05 to FR-08).
5. System masks the found transits and repeats until no significant signal or the maximum count (FR-09).
6. System displays the verdict, metrics, plots and checklist (FR-10).

**Alternative flows:** 2a invalid parameters → message, no run. 3a fewer than 100 valid points → error.
5a next peak is a harmonic of an earlier signal → search stops and the log says why.
