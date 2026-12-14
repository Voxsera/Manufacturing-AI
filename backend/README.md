# Signal backend (FastAPI + DuckDB + Amazon Bedrock)

The backend reads the plant's records, checks them, calculates every KPI with SQL,
and serves the numbers to the website. The AI only explains numbers the database
has already calculated: it never does the maths itself.

## What happens when it starts
1. It reads `BIW_One_Week_Data.xlsx` (188 data tables) into a DuckDB database file, `backend/signal.duckdb`.
2. It runs **19 validation checks** (unique IDs, links between tables, production totals, stops, gauges,
   inventory, staffing, timing and more). **If any check fails, the load is rejected** and the last good
   data stays live.
3. It calculates the KPIs (OEE, availability, performance, quality, plan attainment, scrap, downtime, MTTR)
   and the early warnings, and serves them at `http://localhost:8000/api/...`.

The database file is reused on the next start and rebuilt only when the workbook changes.

## One-time setup (Windows, PowerShell)
You need [uv](https://docs.astral.sh/uv/) (already installed on Khaleel's laptop) and the AWS profile `signal`.

```powershell
cd backend
uv sync
copy .env.example .env
```

## Run it
```powershell
cd backend
uv run python -m uvicorn signal_api.main:app --reload --port 8000
```
Open **http://localhost:8000/docs** to see every endpoint and try them in the browser.

## Test it
```powershell
cd backend
uv run python -m pytest -q
```
The tests check that all 19 checks pass, that damaged data is rejected, that every KPI matches the
numbers the website shows today, and that the early warning flags robot C01-R01 at 08:01, 127 minutes
before its 10:08 stop.

## Check the AI connection
```powershell
cd backend
uv run python scripts/bedrock_check.py
```
Sends one tiny question to each candidate model (well under 1 US cent in total).

## Ask Signal (the AI chat)
`POST /api/ask` with `{"question": "Why did C04 stop on Wednesday morning?"}`.

1. **Route.** Clear wording is matched by rules; if they find nothing, the AI picks one query from a fixed list
   (it never writes SQL). Its choice is checked against the database.
2. **Facts.** SQL calculates every number and collects the source records (table names and record IDs).
3. **Explain.** The AI writes 1–3 short paragraphs using only those facts.
4. **Fact check.** Every number, time and date in the reply must appear in the facts. If not, the AI gets one
   more try; if it fails again, Signal shows a plain answer written from templates (`mode: "fallback"`).
5. **Guard rails.** If the records can't answer the question, Signal says so (`mode: "no_data"`) instead of guessing.
   The scenario labels (07_Scenario_Notes) are never used, as the dataset guide requires.

The answer always lists its sources. To test without any AI cost, send `"use_ai": false`.

Live AI tests (a fraction of a cent): `$env:SIGNAL_LIVE_TESTS = "1"; uv run python -m pytest tests/test_ask_live.py -q`

Model comparison (a few cents): `uv run python scripts/compare_models.py`. Writes `reports/model_comparison.md`.

## Sign-in (Amazon Cognito)

Every endpoint except `/api/health` and `/api/auth/config` needs a signed-in person. The website
signs people in with Cognito (email + password) and sends their ID token with each request;
`signal_api/auth.py` checks it against Cognito's public keys (no AWS keys needed for that).

- **Switch it on:** put `COGNITO_USER_POOL_ID` and `COGNITO_CLIENT_ID` in `backend/.env`, then restart the backend.
  Leave them empty for laptop preview mode (role picker, no passwords).
- **Roles** come from Cognito groups: `admin`, `manager`, `operator`. Someone in no group cannot see any data.
- **Admin only:** `POST /api/admin/reload`, `POST /api/admin/upload`, `GET /api/admin/uploads`.
- The app client must allow **ALLOW_USER_PASSWORD_AUTH** and have **no client secret**.

## Plant data in Amazon S3

With `SIGNAL_S3_BUCKET` set in `backend/.env`, the live plant file is `live/plant-data.xlsx` in that bucket
instead of the workbook on this computer. The backend keeps a local copy in `backend/data_cache/` and downloads
again only when S3 has a newer version. If S3 cannot be reached it carries on with that copy.

- **One-time setup:** `uv run python scripts/s3_setup.py --upload` creates the bucket (public access blocked,
  encrypted, versioning on) and uploads the laptop workbook as version 1. Safe to run again.
- **Uploads:** an admin uploads a new .xlsx on the Admin page (Plant data tab). Signal first checks it has every
  sheet, then loads it and runs all 19 checks. Only if every check passes is it stored as the new live version and
  switched on. Otherwise the current data stays live, the admin sees which checks failed, and the file is kept under
  `rejected/` for the record.
- **Change log:** every upload (accepted or rejected) with who, when and the check result. Versioning keeps every
  accepted file, and `signal-dev` has no delete permission, so the history cannot be erased.
- **Demo account:** the bucket `voxsera-signal-profexel-data` is in ap-southeast-2 (Sydney) because the demo account's
  organization blocks creating buckets in us-west-2. The client's own account will use a US region.

## Switch the AI model
Change one line in `backend/.env`:
```
SIGNAL_MODEL_ID=google.gemma-3-27b-it
```
Then restart the server.

## Main endpoints
| Endpoint | What it returns |
|---|---|
| `GET /api/health` | Status, load time, checks passed, active model |
| `GET /api/snapshot` | Everything the website shows, in one response (same shape as `web/src/data/snapshot.json`) |
| `GET /api/plant`, `/api/daily`, `/api/cells`, `/api/cells/{id}` | KPI blocks for the plant, each day, each cell |
| `GET /api/kpis?cell=C01&date=2026-09-01&shift=1` | KPIs for any slice |
| `GET /api/pareto`, `/api/events` | Downtime by cause, stops and other events |
| `GET /api/early-warning` | Flagged robot readings and their lead time |
| `GET /api/tables`, `/api/checks`, `/api/kpi-definitions` | Data vault, validation results, KPI formulas and targets |
| `GET /api/scenarios`, `/api/evidence/{SC01..SC04}` | The four documented events and their linked records |
| `POST /api/ask` | Ask Signal: answer, key figures, sources, fact-check result |
| `GET /api/auth/config` | Public: tells the website whether sign-in is on and which Cognito pool to use |
| `GET /api/me` | Who is signed in and their role |
| `POST /api/admin/reload` | Re-read the data and re-run all checks |
| `POST /api/admin/upload` | Upload a new workbook; it goes live only if every check passes |
| `GET /api/admin/uploads` | The change log: every upload, accepted or rejected |

## Files
| File | Purpose |
|---|---|
| `signal_api/config.py` | All settings (from `.env`) |
| `signal_api/loader.py` | Workbook → DuckDB, refuses bad loads |
| `signal_api/storage.py` | Plant data in S3: live file, rejected uploads, change log |
| `scripts/s3_setup.py` | One-time bucket setup |
| `signal_api/checks.py` | The 19 validation checks |
| `signal_api/kpis.py` | KPI formulas (SQL) and targets |
| `signal_api/early_warning.py` | z-score early warnings |
| `signal_api/snapshot.py` | Builds the data sets the website shows |
| `signal_api/bedrock.py` | Calls the AI model on Amazon Bedrock |
| `signal_api/ask/` | Ask Signal: router, fact queries, fact check, engine |
| `scripts/compare_models.py` | Runs the same questions on every candidate model |
| `signal_api/main.py` | The web API |
