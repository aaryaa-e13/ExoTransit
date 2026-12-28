# 3. Project Management Plan

> Replace "Member A–D" with your team's names. Dates assume a 6-week project; shift them to your calendar.

## 3.1 Process model: Scrum (Agile)

**Why Scrum and not Waterfall?** The science side has real uncertainty: we could not know in advance which
detrending method keeps shallow transits, or which vetting thresholds avoid rejecting real planets. Short
sprints let us build a working slice, test it on known answers, and adjust. Waterfall would have frozen
those choices before we had evidence.

| Scrum element | How we used it |
|---|---|
| Product owner | Member A (keeps the backlog in priority order) |
| Scrum master | Member B (runs stand-ups, removes blockers) |
| Sprint length | 2 weeks, 3 sprints |
| Ceremonies | Planning (start), 10-min stand-up (3×/week), review + demo, retrospective |
| Definition of done | Code reviewed, automated test added and passing, works in Chrome and Edge, documented |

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
├── 1.2 Requirements: stakeholder interviews, SRS, use cases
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
Any delay in detrending, BLS or vetting delays the whole project, so the strongest programmers were put on those.
UI (C) and documentation (I) have slack and were run in parallel.

Variance on the critical path = Σ((p−o)/6)² ≈ 3.69 days², σ ≈ 1.92 days. Probability of finishing within 36 days:
z = (36 − 33.5)/1.92 ≈ 1.30 → about **90%**.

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
- Effort E = 2.4 × (2.46)^1.05 = **6.2 person-months**
- Development time D = 2.5 × (6.2)^0.38 = **5.0 months**
- Average staff = E / D ≈ **1.2 people**

**Discussion.** The real project took a 4-person team about 6 weeks part-time (≈ 4 × 1.5 months × 0.35 FTE ≈ 2.1
person-months). COCOMO's 1981 calibration over-estimates for small modern projects because we used high-level
tooling, no third-party integration and heavy code reuse of well-known algorithms. Intermediate COCOMO with
effort multipliers for high analyst capability (0.86), use of modern tools (0.91) and high product complexity (1.15)
gives E ≈ 6.2 × 0.86 × 0.91 × 1.15 ≈ 5.6 PM, still above the actual effort, which is normal for student-scale projects.

**Cost (indicative):** 2.1 actual person-months × ₹35,000 (junior developer month) ≈ **₹73,500**. Infrastructure cost: ₹0
(runs in the browser, no server, open data).

## 3.6 Risk register

| ID | Risk | Prob. | Impact | Score | Mitigation | Status |
|---|---|---|---|---|---|---|
| R1 | Team lacks astrophysics background | H | M | 6 | Literature study in sprint 1; simulator with known answers to check our understanding | Closed |
| R2 | Detrending erases or distorts transits | M | H | 6 | Window ≥ 3× transit duration; robust weights; unit test UT-07 checks depth is kept | Mitigated (local-quadratic method added in sprint 2) |
| R3 | False positives from eclipsing binaries | H | H | 9 | Odd/even and secondary-eclipse tests; EB demo target as regression test ST-04 | Mitigated |
| R4 | Over-strict vetting rejects real planets | M | H | 6 | Injection-recovery runs; odd/even threshold raised from 3σ to 4σ after false rejections | Mitigated |
| R5 | Analysis too slow on 2-min cadence data | M | M | 4 | Phase-binned BLS, strided detrending, async chunks with progress bar; PT-01 | Mitigated (~1 s) |
| R6 | Real FITS files differ from test files | M | M | 4 | Generic BINTABLE reader using header column definitions; CSV fallback | Open: test on more MAST files |
| R7 | No internet in lab / dependency breakage | L | H | 3 | Zero external libraries, works from file:// offline | Closed |
| R8 | Team member unavailable | M | M | 4 | Pair programming on critical-path modules; documented code; shared repository | Monitored |

Probability/Impact: L=1, M=2, H=3; Score = P × I.

## 3.7 Team roles (RACI)

| Activity | Member A | Member B | Member C | Member D |
|---|---|---|---|---|
| Requirements & SRS | A | R | C | C |
| Ingest & simulator | C | R | I | A |
| Detrending & BLS | R | C | A | I |
| Vetting | A | I | R | C |
| UI & plots | I | C | C | R/A |
| Testing | C | A | R | R |
| Documentation & report | R | C | C | A |

R = Responsible, A = Accountable, C = Consulted, I = Informed.

## 3.8 Configuration management
- Git repository; `main` is always runnable; features developed on branches and merged after review.
- Every merge must keep `node tests/run_tests.js` at 100% passing.
- Version tags at each sprint review (v0.1, v0.2, v1.0).
