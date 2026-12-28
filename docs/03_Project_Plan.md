# 3. Project Management Plan

## 3.1 Process model: Scrum (Agile)

**Why Scrum and not Waterfall?** The science side has real uncertainty: we could not know in advance which
detrending method keeps shallow transits, or which vetting thresholds avoid rejecting real planets. Short
sprints let us build a working slice, test it on known answers, and adjust. Waterfall would have frozen
those choices before we had evidence.

| Scrum element | How we used it |
|---|---|
| Roles | One developer held all three Scrum roles: product owner (keeps the backlog in priority order), Scrum master and developer |
| Sprint length | 2 weeks, 3 sprints |
| Ceremonies | Sprint planning, short progress check every few days, review + demo, retrospective |
| Definition of done | Works in the browser, the whole automated test suite passes, documented |

## 3.2 Product backlog and sprints

| Sprint | Goal | User stories (story points) | Outcome |
|---|---|---|---|
| 1 (wk 1–2) | "See the data" | Load CSV (3), load FITS (5), clean data (2), plot raw curve with zoom (5), simulator with demo targets (5) | 20 pts: demo targets and real files load and plot |
| 2 (wk 3–4) | "Find the planet" | Detrending (5), BLS search + progress bar (8), folded plot (3), radius + size class (2), periodogram plot (3) | 21 pts: hot Jupiter and sub-Neptune recovered |
| 3 (wk 5–6) | "Trust the answer" | Vetting checks (8), multi-planet search (5), reports/exports (5), test suite + injection-recovery (5), docs (3) | 26 pts: all 20 automated tests pass |

**Example user stories (with acceptance criteria)**

- *As a student, I want to drop a TESS FITS file so that I can analyse a real star.* AC: PDCSAP flux and target name read; NaNs and flagged points removed; error shown for wrong files.
- *As a student, I want to know if a dip could be two stars eclipsing so that I don't claim a fake planet.* AC: the EB demo is labelled "Likely eclipsing binary" with the reason shown.
- *As a developer, I want to run all tests with one command so that I can check the software works.* AC: `node tests/run_tests.js` prints PASS/FAIL per test and a total.

**Sprint 2 retrospective (example):** the spotted-star demo failed because the plain biweight filter could not follow fast
variability (noise rose to 1,700 ppm). Action: added a robust local-quadratic detrender as the default. Noise dropped to
~550 ppm and the planet was recovered. This is documented in the risk register (R2).

## 3.3 Work breakdown structure (WBS)

```
1 ExoTransit
├── 1.1 Project management: planning, sprint ceremonies, status reports
├── 1.2 Requirements: stakeholder analysis, SRS, use cases
├── 1.3 Design: architecture, UML, UI wireframes
├── 1.4 Implementation
│   ├── 1.4.1 Data ingest (CSV, FITS, cleaning)
│   ├── 1.4.2 Simulator and demo catalogue
│   ├── 1.4.3 Detrending
│   ├── 1.4.4 BLS search
│   ├── 1.4.5 Vetting and characterisation
│   ├── 1.4.6 Pipeline orchestration and multi-planet loop
│   ├── 1.4.7 UI, interactive plots
│   └── 1.4.8 Reports and exports
├── 1.5 Testing: unit, system, performance, injection-recovery, usability
└── 1.6 Deployment & closure: documentation, demo, final report
```

## 3.4 Schedule: PERT / CPM

Durations in working days; te = (o + 4m + p) / 6.

| ID | Activity | Depends on | o | m | p | te | ES | EF | LS | LF | Slack |
|---|---|---|---|---|---|---|---|---|---|---|---|
| A | Requirements & research | – | 3 | 5 | 8 | 5.2 | 0 | 5.2 | 0 | 5.2 | **0** |
| B | Data ingest | A | 2 | 3 | 5 | 3.2 | 5.2 | 8.3 | 5.2 | 8.3 | **0** |
| C | UI shell & plotting | A | 3 | 5 | 8 | 5.2 | 5.2 | 10.3 | 19.0 | 24.2 | 13.8 |
| D | Detrending | B | 3 | 4 | 7 | 4.3 | 8.3 | 12.7 | 8.3 | 12.7 | **0** |
| E | BLS search | D | 4 | 6 | 10 | 6.3 | 12.7 | 19.0 | 12.7 | 19.0 | **0** |
| F | Vetting & characterisation | E | 3 | 5 | 8 | 5.2 | 19.0 | 24.2 | 19.0 | 24.2 | **0** |
| G | Integration & reports | C, F | 2 | 3 | 5 | 3.2 | 24.2 | 27.3 | 24.2 | 27.3 | **0** |
| H | Testing & injection-recovery | G | 3 | 4 | 6 | 4.2 | 27.3 | 31.5 | 27.3 | 31.5 | **0** |
| I | Documentation | A | 4 | 6 | 9 | 6.2 | 5.2 | 11.3 | 25.3 | 31.5 | 20.2 |
| J | Final review & demo | H, I | 1 | 2 | 3 | 2.0 | 31.5 | 33.5 | 31.5 | 33.5 | **0** |

**Critical path: A → B → D → E → F → G → H → J = 33.5 working days (≈ 6.7 weeks).**
Any delay in detrending, BLS or vetting delays the whole project, so these were scheduled first and given the most time.
UI (C) and documentation (I) have slack and were run in parallel.

Variance on the critical path = Σ((p−o)/6)² ≈ 3.69 days², σ ≈ 1.92 days. Probability of finishing within 36 days:
z = (36 − 33.5)/1.92 ≈ 1.30 → about **90%**.

![PERT network: the critical path is shown in red](img/pert.png)

### Gantt chart (weeks)
| Activity | W1 | W2 | W3 | W4 | W5 | W6 | W7 |
|---|---|---|---|---|---|---|---|
| A Requirements | ███ | █ | | | | | |
| B Ingest | | ███ | | | | | |
| C UI & plots | | ███ | ██ | | | | |
| D Detrending | | | ████ | | | | |
| E BLS search | | | █ | ████ | | | |
| F Vetting | | | | █ | ████ | | |
| G Integration | | | | | ███ | | |
| H Testing | | | | | | ████ | |
| I Documentation | | ██ | █ | | ██ | ██ | |
| J Review & demo | | | | | | █ | █ |

## 3.5 Effort and cost estimation (COCOMO)

Measured size of delivered code (non-blank lines): application 2,075 LOC + tests 384 LOC = **2.46 KLOC**.

**Basic COCOMO, organic mode** (small team, familiar environment):

- Effort E = 2.4 × (2.459)^1.05 = **6.17 person-months**
- Development time D = 2.5 × (6.17)^0.38 = **4.99 months**
- Average staff = E / D ≈ **1.24 people**

**Intermediate COCOMO** (organic: E = 3.2 × KLOC^1.05 × EAF). Cost drivers rated away from nominal: product complexity high (1.15) and use of modern tools high (0.91), so EAF = 1.15 × 0.91 = 1.0465:

- Effort E = 3.2 × (2.459)^1.05 × 1.0465 = **8.61 person-months**
- Development time D = 2.5 × (8.61)^0.38 = **5.67 months**

**Discussion.** COCOMO was calibrated on large 1970s projects and over-estimates the effort of a small modern program built by one developer with high-level tools and well-known algorithms, so these figures are an upper bound for planning rather than a prediction.

**Cost (indicative):** at ₹35,000 per person-month (junior developer), about **₹2.16 lakh** (basic) to **₹3.01 lakh** (intermediate). Infrastructure cost: ₹0 (runs in the browser, no server, open data).

## 3.6 Risk register

| ID | Risk | Prob. | Impact | Score | Mitigation | Status |
|---|---|---|---|---|---|---|
| R1 | Lack of astrophysics background | H | M | 6 | Literature study in sprint 1; simulator with known answers to check our understanding | Closed |
| R2 | Detrending erases or distorts transits | M | H | 6 | Window ≥ 3× transit duration; robust weights; unit test UT-07 checks depth is kept | Mitigated (local-quadratic method added in sprint 2) |
| R3 | False positives from eclipsing binaries | H | H | 9 | Odd/even and secondary-eclipse tests; EB demo target as regression test ST-04 | Mitigated |
| R4 | Over-strict vetting rejects real planets | M | H | 6 | Injection-recovery runs; odd/even threshold raised from 3σ to 4σ after false rejections | Mitigated |
| R5 | Analysis too slow on 2-min cadence data | M | M | 4 | Phase-binned BLS, strided detrending, async chunks with progress bar; PT-01 | Mitigated (~1 s) |
| R6 | Real FITS files differ from test files | M | M | 4 | Generic BINTABLE reader using header column definitions; CSV fallback | Open: test on more MAST files |
| R7 | No internet in lab / dependency breakage | L | H | 3 | Zero external libraries, works from file:// offline | Closed |
| R8 | Developer unavailable (illness, exams) | M | M | 4 | Slack on non-critical work; modular, documented code; everything in Git | Monitored |

Probability/Impact: L=1, M=2, H=3; Score = P × I.

## 3.7 Configuration management

- Git repository; `main` is always runnable; features developed on branches and merged only when all tests pass.
- Every merge must keep `node tests/run_tests.js` at 100% passing.
- Version tags at each sprint review (v0.1, v0.2, v1.0).
