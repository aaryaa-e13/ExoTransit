# 2. System Design

## 2.1 Architecture

ExoTransit uses a **layered pipeline architecture**. Each stage is a separate module with one job,
so each can be tested on its own and swapped out (for example, a different search algorithm).

```
┌──────────────────────────── Presentation layer ────────────────────────────┐
│  index.html + css/style.css   app.js (UI controller)   plot.js   report.js  │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │ calls
┌──────────────────────────── Application layer ─────────────────────────────┐
│                     pipeline.js  (orchestration, timing, truth check)       │
└───────┬──────────────┬───────────────┬──────────────┬───────────────────────┘
        │              │               │              │
┌───────▼──────┐ ┌─────▼───────┐ ┌─────▼──────┐ ┌─────▼───────┐   Domain layer
│  ingest.js   │ │preprocess.js│ │   bls.js   │ │ vetting.js  │
│ CSV, FITS,   │ │ normalise,  │ │ BLS search,│ │ fit, radius,│
│ cleaning     │ │ detrend,clip│ │ SDE, refine│ │ FP tests    │
└──────────────┘ └─────────────┘ └────────────┘ └─────────────┘
┌──────────────────────────── Support layer ─────────────────────────────────┐
│        util.js (stats, RNG)          simulate.js (synthetic light curves)   │
└────────────────────────────────────────────────────────────────────────────┘
```

| Module | Responsibility | Main functions |
|---|---|---|
| `util.js` | Robust statistics, seeded random numbers | `median`, `mad`, `cdpp`, `rng`, `phaseOf` |
| `simulate.js` | Realistic TESS-like data with known answers | `generate`, `loadTarget`, `CATALOGUE` |
| `ingest.js` | Read CSV and FITS, clean data | `parseCSV`, `parseFITS`, `clean`, `fromFile` |
| `preprocess.js` | Normalise, detrend, clip | `run`, `biweightTrend`, `segments` |
| `bls.js` | Period search | `search`, `evalPeriod` |
| `vetting.js` | Characterise and vet a signal | `vet`, `fitTrapezoid`, `fold`, `classify` |
| `pipeline.js` | Run all stages, multi-planet loop | `run`, `maskTransits`, `compareTruth` |
| `plot.js` | Interactive canvas charts | `Plot.setData`, `zoomTo`, `toPNG` |
| `report.js` | Standalone HTML report | `build` |
| `app.js` | UI events and rendering | `run`, `render`, `export*` |

## 2.2 Data flow diagram (Level 1)

```
 [User] --file/demo--> (1.0 Ingest & clean) --clean LC--> (2.0 Detrend & clip) --flat LC--> (3.0 BLS search)
                                 |                                                         |
                          error message                                         best peak + periodogram
                                 v                                                         v
                              [User] <--plots, verdict-- (5.0 Display & export) <--candidate-- (4.0 Vet & characterise)
                                                                  |                        ^
                                                       report / JSON / CSV           mask transits, repeat (3.0)
```

## 2.3 UML diagrams

Diagrams are written in Mermaid. Paste them into https://mermaid.live (or a Mermaid-enabled
Markdown viewer) to render and export them as images for the report.

### Use case diagram
```mermaid
flowchart LR
  student([Student / Amateur astronomer])
  dev([Developer / Reviewer])
  subgraph ExoTransit
    UC1((Load demo target))
    UC2((Upload CSV/FITS))
    UC3((Configure analysis))
    UC4((Run pipeline))
    UC5((Inspect candidate))
    UC6((Export report))
    UC7((Run test suite))
  end
  student --- UC1 & UC2 & UC3 & UC4 & UC5 & UC6
  dev --- UC7
  UC4 -. includes .-> V((Vet signal))
  UC2 -. extends .-> E((Show file error))
```

### Class diagram
```mermaid
classDiagram
  class LightCurve { +time[] +flux[] +flux_err[] +quality[] +meta }
  class CleanLightCurve { +report: kept, nan, flagged }
  class Preprocessed { +trend[] +flat[] +keep[] +noise +baseline +run(lc, params) }
  class BLSResult { +periods[] +power[] +sde[] +best +SDE +search(t, f, e, params) }
  class Candidate { +period +t0 +depth +duration +snr +SDE +rEarth +sizeClass +verdict +checks[] }
  class TrapezoidFit { +depth +T14 +tau +shape }
  class VettingCheck { +name +pass +severity +detail }
  class Pipeline { +run(lc, params, hooks) +maskTransits() +compareTruth() }
  class Plot { +setData(series) +zoomTo(a,b) +reset() +toPNG() }
  class App { +loadDemo() +loadFile() +run() +render() +exportReport() }
  LightCurve <|-- CleanLightCurve
  Pipeline ..> CleanLightCurve : creates
  Pipeline ..> Preprocessed : creates
  Pipeline ..> BLSResult : uses
  Pipeline "1" o-- "*" Candidate : produces
  Candidate *-- TrapezoidFit
  Candidate *-- "8" VettingCheck
  App --> Pipeline
  App --> "7" Plot
```

### Sequence diagram: Run pipeline
```mermaid
sequenceDiagram
  actor U as User
  participant A as App
  participant P as Pipeline
  participant I as Ingest
  participant D as Preprocess
  participant B as BLS
  participant V as Vetting
  U->>A: click "Run pipeline"
  A->>A: validate parameters
  A->>P: run(rawLC, params, hooks)
  P->>I: clean(rawLC)
  I-->>P: clean LC + report
  P->>D: run(cleanLC, params)
  D-->>P: detrended flux, noise
  loop for each signal (max N)
    P->>B: search(time, flux, err, grid)
    B-->>A: onProgress(%)
    B-->>P: best peak, periodogram, SDE
    P->>V: vet(data, peak)
    V-->>P: candidate + checks + verdict
    alt no significant signal or harmonic
      P-->>P: stop loop
    else
      P->>P: mask transits
    end
  end
  P-->>A: result (candidates, log, truth)
  A-->>U: verdict, metrics, plots
```

### Activity diagram: Vetting decision
```mermaid
flowchart TD
  S([BLS peak]) --> F[Fit trapezoid, count transits, red-noise SNR]
  F --> Q1{SNR ≥ 7.1 and SDE ≥ 7?}
  Q1 -- no --> N[No significant signal]
  Q1 -- yes --> Q2{Odd/even differ ≥4σ, or big secondary eclipse, or radius > 2.2 R_Jup?}
  Q2 -- yes --> EB[Likely eclipsing binary]
  Q2 -- no --> Q3{≥2 transits and no single event dominates?}
  Q3 -- no --> IN[Inconclusive: single event]
  Q3 -- yes --> PC[Planet candidate]
```

## 2.4 Key algorithms

**Detrending.** For points spaced along the light curve, fit a quadratic to the flux within ±window/2
days by weighted least squares, then re-weight with Tukey's biweight (points far below the fit, such as
transits, get zero weight) and refit 6 times. Evaluate on a stride and interpolate for speed. Data gaps
over 0.5 d split the curve into segments so the fit never bridges a gap.

**BLS.** For each trial period P on a grid uniform in frequency (default 8,000 periods), fold the data,
bin it in phase, and slide windows of several durations. With weights w = 1/σ², mean-subtracted flux y,
total weight W, in-window weight r and sum s = Σw·y: power Δχ² = s²·W / (r·(W−r)), depth = −s·W/(r·(W−r)).
The periodogram is detrended with a running median and converted to SDE; the best peak is refined on a
20× finer local grid.

**Vetting.** Red-noise-aware SNR = depth / σ(duration-binned flux) × √(transits). Odd/even test compares mean depths of
alternate transits. Secondary-eclipse test measures the depth at phase 0.5; a dip > 3σ and > 10% of the primary
depth means a self-luminous companion (star). Radius Rp = √depth × R★.

## 2.5 User interface design
Left panel follows the workflow (1 Load → 2 Settings → Run → Log). The main area shows the verdict first,
key numbers as cards, then plots from overview (whole light curve) to detail (folded transit, vetting plots),
then exports. Colour is consistent per signal across all plots. Verdicts use plain language with an explanation.
