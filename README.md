# MISTLINE — Localized Fog Intelligence & Visibility Monitoring Network

> **Know where the fog is. Know what you don't know.**

MISTLINE is a localized visibility monitoring dashboard built around honest uncertainty. Instead of treating empty maps as clear weather or displaying fabricated confidence scores, it accepts local visibility observations, evaluates whether enough recent independent installations agree within a 1 km radius, and explicitly reports **`insufficient_information`** whenever evidence is sparse, stale, simulated, or conflicting.

---

## Live Demo

- **Web App:** [https://mistline-rho.vercel.app/](https://mistline-rho.vercel.app/)
- **Source Code:** [https://github.com/mansaakohli15/MISTLINE](https://github.com/mansaakohli15/MISTLINE)
- **Demo Video (YouTube):** [https://youtu.be/HmnY0PU_W2I?si=Ol7HeeaMHlwIgMJF](https://youtu.be/HmnY0PU_W2I?si=Ol7HeeaMHlwIgMJF)

---


<img width="1917" height="1017" alt="image" src="https://github.com/user-attachments/assets/1af35b78-007a-492a-9fb5-93ec45098319" />

## The Problem

Broad regional weather forecasts often smooth over micro-climates where dense fog forms along rivers, valleys, highways, or low-lying urban pockets. At the same time, crowdsourced dashboards frequently create false reassurance by leaving unobserved areas visually identical to clear areas or allowing one person's repeated posts to skew a warning.

MISTLINE addresses both issues:

1. **Locality over averages:** Observations are evaluated inside a 1 km great-circle radius around the selected point.
2. **Honest gaps:** Missing, expired, or uncorroborated reports never imply clear conditions.

---

## How MISTLINE Works

1. **Report submission:** A user selects a point on the interactive map (or enters latitude and longitude manually), chooses a visibility category (`low_visibility`, `moderate_visibility`, or `apparently_clear`), selects an estimated visibility range, and optionally adds a short note (up to 280 characters).
2. **Unverified by default:** Every submitted report is stored with `sourceType: "user_submission"` and `verificationStatus: "unverified"`. In API mode, `id`, `createdAt`, and `verificationStatus` are assigned server-side so clients cannot spoof timestamps or self-verify reports.
3. **Geographic grouping:** Eligible observations are grouped within a **1 km** radius of the target coordinate using the **Haversine** great-circle distance formula (`R = 6371 km`).
4. **Freshness filtering:** Only reports up to **30 minutes old** (`now - createdAt <= 30m`) can contribute. Invalid, timezone-naive (on the backend), future-dated, simulated, and out-of-radius reports are excluded and counted separately.
5. **Deduplication per installation:** Each browser installation generates a random persistent `reporterId` in `localStorage`. Multiple eligible reports from the same `reporterId` collapse to that installation's **latest** eligible report so repeat posts never increase voting weight. Legacy reports missing a `reporterId` remain visible in evidence counts but do not count toward independent corroboration.
6. **Conservative corroboration:** Confirming either `low_visibility_confirmed` or `apparently_clear` requires both:
   - At least **3 distinct reporter installation IDs**, and
   - At least **two-thirds (2/3) agreement**, evaluated with exact integer arithmetic (`agreeing * 3 >= total * 2`).
7. **Moderate evidence & uncertainty:** `moderate_visibility` reports remain visible in the denominator and evidence breakdown and cannot automatically confirm either clear or low visibility. Any sparse, stale, tied, conflicting, or moderate-only result returns **`insufficient_information`**.

---

## Key Features

- **Interactive Cartographic Map:** Built with Leaflet, React Leaflet, and OpenStreetMap raster tiles, opening near Jabalpur, India (`23.1815° N, 79.9864° E`, zoom `5`). Supports click-to-select coordinates, distinct shape/color markers per visibility category, detail popups, a live viewport readout, a reset-view button, and a 1 km assessment radius overlay.
- **Observation Reporting & Feed:** Guided submission form with decimal coordinate validation (`-90..90`, `-180..180`), inline error/loading/success feedback, unverified-report disclosures, and a newest-first report list with map-focus controls.
- **Explainable Confidence Engine:** Displays exact outcome, plain-English reasoning, eligible/stale/future/invalid/out-of-radius/simulated counts, distinct installation counts, collapsed duplicate counts, and per-category votes. No invented confidence percentages are shown.
- **Dual-Mode Frontend Persistence:** Uses the Python backend via `VITE_MISTLINE_API_BASE_URL` when configured, and falls back to browser `localStorage` with the matching TypeScript confidence engine when unset.
- **AWS-Backed Persistence (API Mode):** Python 3.12-compatible Lambda handler backed by Amazon DynamoDB, with explicit fail-fast startup if `OBSERVATIONS_TABLE` is missing inside AWS Lambda.
- **Isolated Deterministic Simulator:** Built-in sandbox scenarios demonstrating corroboration, sparse coverage, and stale decay without touching live data or APIs.

---

<img width="1915" height="1016" alt="image" src="https://github.com/user-attachments/assets/b926a0ee-a950-4296-a256-24c646f8a39c" />


## Simulator

The **Fog Event Simulator** runs locally in memory using a fixed reference clock (`2026-01-15T07:30:00.000Z`) and anchor coordinate (`51.5074, -0.1278`). It reuses the same 1 km, 30-minute, 3-installation, and 2/3 agreement rules through an isolated evaluation path (`assessSimulatedObservations`).

| Scenario | Generated Reports | Key Setup | Outcome |
| --- | --- | --- | --- |
| **Dense fog band** (`dense_fog_band`) | 4 | 3 distinct simulated installations reporting low visibility within 1 km + 1 repeat from `sim-inst-alpha` | `low_visibility_confirmed` (`4` eligible, `3` distinct, `1` collapsed) |
| **Sparse coverage gap** (`sparse_coverage_gap`) | 2 | 2 distinct simulated installations within 1 km and 30 minutes | `insufficient_information` (`2 / 3` installations) |
| **Stale report decay** (`stale_report_decay`) | 3 | 3 distinct simulated installations aged 38m, 47m, and 62m | `insufficient_information` (`0` eligible, `3` stale excluded) |

Every generated item is tagged `sourceType: "simulated"`, prefixed with `[SIMULATED]`, and clearly badged in the UI. Simulated observations are **never** written to `localStorage`, **never** submitted to the production API, **never** stored in DynamoDB, and **never** mixed into production `assessAreaConfidence` results. A **Reset** button clears the displayed scenario state.

---

## Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend — React + Vite + TypeScript (Vercel)"]
        UI["Map, Reporting Form & Confidence Panel"]
        API["API Client (src/services/api.ts)"]
        LocalFallback["localStorage + TS Confidence Engine (when API URL unset)"]
        Sim["Fog Event Simulator (src/utils/simulation.ts)"]
        SimEngine["assessSimulatedObservations (simulated-only)"]

        UI --> API
        UI -. "offline / no env var" .-> LocalFallback
        Sim --> SimEngine
    end

    subgraph AWS["Backend — AWS Lambda (Python 3.12 Function URL)"]
        Handler["Lambda Handler (backend/handler.py)"]
        Validation["Input Validation (backend/validation.py)"]
        PyEngine["Confidence Engine (backend/confidence.py)"]
        Store["ObservationStore Interface (backend/storage.py)"]

        Handler --> Validation
        Handler --> PyEngine
        Handler --> Store
    end

    DDB[("Amazon DynamoDB (OBSERVATIONS_TABLE)")]

    API -- "HTTPS (GET/POST /observations, GET /assess)" --> Handler
    Store -- "PutItem / Scan" --> DDB
```

The simulator has no path to `api.ts`, `localStorage`, AWS Lambda, or DynamoDB. When `VITE_MISTLINE_API_BASE_URL` is configured, all live observations and area assessments flow through the Python Lambda backend and DynamoDB.

---

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), React Leaflet 5, Leaflet 1.9, OpenStreetMap tiles, Lucide React
- **Backend:** Python 3.12+ standard library (AWS Lambda Function URL HTTP API v2 format), `boto3` (lazy import; provided by the managed Lambda runtime)
- **Cloud Services:** Vercel (frontend hosting), AWS Lambda, Amazon DynamoDB
- **Testing:** Node.js built-in test runner (`node:test` + `node:assert/strict`), Python `unittest`

---

## Project Structure

```text
MISTLINE/
├── backend/
│   ├── __init__.py
│   ├── confidence.py          # Pure Haversine + conservative confidence engine
│   ├── handler.py             # AWS Lambda Function URL handler + CORS
│   ├── local_server.py        # Stdlib HTTP server bridge for local development
│   ├── storage.py             # ObservationStore protocol, in-memory, and DynamoDB adapters
│   ├── validation.py          # Payload and query-parameter validation
│   ├── README.md              # Backend quick reference
│   └── tests/
│       └── test_backend.py    # 26 deterministic unit tests (engine, validation, API, DynamoDB mocks)
├── src/
│   ├── components/
│   │   ├── ConfidencePanel.tsx    # Visibility outcome, corroboration, freshness, and coverage
│   │   ├── FogMap.tsx             # Interactive Leaflet map, markers, popups, and 1 km ring
│   │   ├── Header.tsx             # Navigation bar and storage/API mode indicator
│   │   ├── ObservationForm.tsx    # Map-synced submission form with validation
│   │   ├── ObservationList.tsx    # Report feed with focus/empty/error states
│   │   ├── ObservationsPanel.tsx  # Wrapper combining counts, form, and list
│   │   ├── SectionCard.tsx        # Shared card frame
│   │   └── SimulatorPanel.tsx     # Isolated deterministic simulator UI
│   ├── pages/
│   │   └── DashboardPage.tsx      # Dual-mode state orchestration (API or localStorage)
│   ├── services/
│   │   ├── api.ts                 # Validated backend API client
│   │   ├── api.test.ts            # API validation and guard tests
│   │   └── observationStorage.ts  # localStorage persistence and reporter installation ID
│   ├── types/
│   │   └── mistline.ts            # Shared TypeScript interfaces and union types
│   ├── utils/
│   │   ├── confidenceEngine.ts       # Pure TS engine + isolated simulation evaluator
│   │   ├── confidenceEngine.test.ts  # 14 deterministic engine tests
│   │   ├── freshness.ts              # Freshness window helper (30 min cutoff)
│   │   ├── simulation.ts             # Three fixed-clock simulation scenarios
│   │   ├── simulation.test.ts        # Scenario and isolation tests
│   │   └── visibility.ts             # Shared category, range, and formatting helpers
│   ├── App.tsx
│   ├── index.css                  # Tailwind v4 theme tokens and Leaflet styling
│   ├── main.tsx
│   └── vite-env.d.ts
├── .env.example
├── index.html
├── package.json
├── tsconfig*.json
└── vite.config.ts
```

---

## Local Setup

### Prerequisites

- Node.js 24+ (used for Vite and Node's built-in `node --test` runner)
- npm
- Python 3.12+ (for the local backend and Python unit tests; no third-party pip packages required for local mode)

### 1. Install frontend dependencies

```bash
npm install
```

### 2. Choose a mode

**Option A — Integrated with local Python backend**

Create `.env.local` in the repository root (already ignored by Git):

```env
VITE_MISTLINE_API_BASE_URL=http://127.0.0.1:8000
```

Start the backend in one terminal:

```bash
python -m backend.local_server
```

*(Uses `InMemoryObservationStore`, listens on `http://127.0.0.1:8000` by default, and resets when stopped. Override with `HOST`, `PORT`, and `ALLOWED_ORIGINS`.)*

Start the frontend in a second terminal:

```bash
npm run dev
```

**Option B — Browser `localStorage` mode (no backend required)**

Leave `VITE_MISTLINE_API_BASE_URL` unset (omit `.env.local`) and run:

```bash
npm run dev
```

---

## API Overview

All endpoints are served by `backend.handler.lambda_handler` (HTTP API v2 / Lambda Function URL payload format, with API Gateway v1 fallback). Responses use `Content-Type: application/json`.

| Method | Path | Purpose | Status Codes |
| --- | --- | --- | --- |
| `GET` | `/health` | Service status, active storage kind (`in_memory` or `dynamodb`), UTC timestamp | `200` |
| `GET` | `/observations` | Lists stored observations newest-first (`{ observations, count, storage }`) | `200` |
| `POST` | `/observations` | Validates and stores a new `user_submission` observation | `201`, `400` |
| `GET` | `/assess` | Evaluates area visibility around `?lat=<lat>&lng=<lng>` (optional `radiusKm`, `maxAgeMinutes`) | `200`, `400` |
| `OPTIONS` | `*` | CORS preflight response | `204` |

### `POST /observations` request body

```json
{
  "latitude": 23.1815,
  "longitude": 79.9864,
  "visibilityCategory": "low_visibility",
  "visibilityRange": "50_to_200m",
  "description": "Optional note (max 280 chars)",
  "reporterId": "inst-example-id",
  "sourceType": "user_submission"
}
```

- `visibilityCategory`: `low_visibility` | `moderate_visibility` | `apparently_clear`
- `visibilityRange`: `under_50m` | `50_to_200m` | `200_to_500m` | `500_to_1000m` | `1_to_5km` | `over_5km`
- `sourceType`: omitted (defaults to `user_submission`) or `user_submission`. `simulated` and `station` are rejected with HTTP `400`.
- `reporterId`: optional string (max 128 chars). Always sent by the frontend using the browser installation ID.
- Server always assigns `id` (UUID), `createdAt` (UTC ISO-8601), and `verificationStatus: "unverified"`.

### `GET /assess` query parameters

- `lat` (required): finite number in `[-90, 90]`
- `lng` (required): finite number in `[-180, 180]`
- `radiusKm` (optional, default `1`): `(0, 50]`
- `maxAgeMinutes` (optional, default `30`): `(0, 1440]`

Returns an `AreaAssessment` object containing `outcome` (`low_visibility_confirmed`, `apparently_clear`, or `insufficient_information`), `corroborationReached`, `eligibleReportsCount`, `distinctInstallationsCount`, `duplicateReportsCollapsed`, `unattributedReportsCount`, `staleExcludedCount`, `futureExcludedCount`, `invalidTimestampExcludedCount`, `outsideRadiusExcludedCount`, `simulatedExcludedCount`, `conflictingInstallationsCount`, `categoryCounts`, `eligibleCategoryCounts`, `latestEligibleAt`, `reason`, and `notes`.

### Error handling & CORS

- Invalid JSON, invalid base64 body, missing/invalid parameters, or rejected `sourceType` return `400` with `{ "error": "...", "details": [...] }` (details included for validation failures).
- Unknown paths return `404`; unsupported HTTP methods on known paths return `405` with `allowedMethods`.
- `Access-Control-Allow-Origin` is echoed only when the incoming `Origin` matches `ALLOWED_ORIGINS` (or `*` if explicitly configured) and is omitted otherwise. Defaults allow `http://localhost:5173` and `http://127.0.0.1:5173`.

---

## Testing

### Commands

```bash
# Frontend tests (confidence engine, API client/validators, simulator & isolation)
npm test

# Backend tests (confidence engine, validation, API handler, CORS, mocked DynamoDB)
python -m unittest discover -s backend/tests -v

# TypeScript check and frontend production build
npm run build
```

### Latest verified results

These are the latest verified local test/build results (not live monitoring statistics):

- **Frontend (`npm test`):** `29 / 29` passed (`14` confidence engine + `8` API service + `7` simulator/isolation tests)
- **Backend (`python -m unittest discover -s backend/tests -v`):** `26 / 26` passed in the last verified run
- **Production build (`npm run build`):** Passed (`tsc -b && vite build`, 0 errors)

---

## Responsible Design and Limitations

- **Unverified user estimates:** Submitted observations represent personal estimates, not certified meteorological measurements or official advisories.
- **Installation IDs are not human identity:** `reporterId` is a random identifier stored in browser `localStorage`. It reduces accidental double-counting from the same browser, but without authentication it cannot prevent determined spoofing or sybil submissions.
- **Not a safety-critical warning service:** MISTLINE is a hackathon prototype and must not be relied upon as a primary navigation, aviation, maritime, or emergency warning system.
- **Absence of evidence is not clear weather:** Sparse, stale, or missing reports always yield `insufficient_information`.
- **Rule-based, not AI:** Assessments are deterministic and explainable; no AI/ML prediction models or fabricated confidence percentages are used.
- **No delete endpoint in API mode:** Observation deletion and clear-all controls are available only in local `localStorage` mode.

---

## AWS Deployment

The deployed architecture uses minimal serverless services:

- **Frontend (Vercel):** Built with `npm run build` and configured with `VITE_MISTLINE_API_BASE_URL` pointing to the Lambda Function URL.
- **Backend (AWS Lambda):** Python 3.12 runtime, handler `backend.handler.lambda_handler`, packaged with `backend/` at the ZIP root (`__init__.py`, `handler.py`, `confidence.py`, `storage.py`, `validation.py`). Uses only the Python standard library plus the runtime-provided `boto3`.
- **Storage (Amazon DynamoDB):** Table configured with partition key `id` (`String`), accessed via IAM execution role permissions. No hardcoded AWS credentials or account IDs are stored in the repository.
- **Lambda environment variables:**
  - `OBSERVATIONS_TABLE` *(required — startup raises a `RuntimeError` if missing inside AWS Lambda)*
  - `ALLOWED_ORIGINS` *(comma-separated deployed frontend origins; keep built-in Function URL CORS disabled to avoid duplicate headers)*

Because `DynamoDBObservationStore.list_observations()` currently performs a full-table `scan()` on each `GET /observations` and `GET /assess` request, production usage should remain paired with appropriate DynamoDB lifecycle/cost controls (e.g., short retention, low Lambda concurrency, and budget alerts).

---

## Future Scope

The following items are **not implemented** yet and represent planned directions beyond the hackathon prototype:

- Stronger reporter verification and rate limiting / abuse prevention (e.g., authenticated contributors or edge throttling).
- Geospatial indexing and time-based querying (plus DynamoDB TTL) to replace full-table scans.
- Integration with external certified weather-station feeds alongside clearly separated community observations.
- Server-side moderation or dispute workflows for conflicting reports.
- Optional map visualization layer for simulated scenarios with strict visual separation and toggle controls.

---

## License

No `LICENSE` file is currently present in this repository. All rights remain with the repository author(s) unless a license is added later.
