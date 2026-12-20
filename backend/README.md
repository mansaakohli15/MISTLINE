# MISTLINE Python Backend (Local & Lambda-Ready)

This backend mirrors the TypeScript confidence engine in pure Python 3.12+ and is structured to run behind an **AWS Lambda Function URL**.

**Nothing is deployed or connected to AWS yet.** Local runs use an in-memory store that resets when the server stops.

## Structure
- `confidence.py` — Pure Haversine distance and conservative confidence engine (`assess_area_confidence`).
- `validation.py` — Input validation for `POST /observations` and `GET /assess`.
- `storage.py` — `ObservationStore` protocol, `InMemoryObservationStore` (default), and a `DynamoDBObservationStore` adapter for later AWS use (imports `boto3` lazily; no hardcoded credentials).
- `handler.py` — Lambda handler (`backend.handler.lambda_handler`) handling HTTP API v2 / Function URL events and CORS.
- `local_server.py` — Lightweight standard-library HTTP server forwarding local requests to `lambda_handler`.
- `tests/test_backend.py` — Deterministic unit tests for confidence rules, validation, storage, and HTTP API behavior.

## Dependencies
No third-party packages are required for local development or testing (Python 3.12+ standard library only).

For a future AWS Lambda deployment using DynamoDB, install `boto3` in the deployment environment (the Lambda runtime already provides `boto3`) and set `OBSERVATIONS_TABLE` (and optionally `ALLOWED_ORIGINS`).

## Run unit tests
From the repository root:
```powershell
python -m unittest discover -s backend/tests -v
```

## Run locally
From the repository root:
```powershell
python -m backend.local_server
```
Default address: `http://127.0.0.1:8000` (override with `HOST` and `PORT` env vars).

## Endpoints
- `GET /health`
- `GET /observations`
- `POST /observations`
- `GET /assess?lat=<lat>&lng=<lng>` (optional `radiusKm`, `maxAgeMinutes`)
- `OPTIONS *` (CORS preflight)
