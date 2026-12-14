# Signal — manufacturing AI platform (MVP)

Ask plant data in plain words; get exact, traceable answers.

```
signal/
├── web/     Next.js 16 + Tailwind CSS 4 frontend (this stage)
├── data/    Script that turns the BIW workbook into the data the frontend shows
├── brand/   Logo files and brand basics
├── backend/ FastAPI + DuckDB backend: loads and validates the data, KPI engine, Bedrock (see backend/README.md)
└── infra/   Terraform for AWS (next stage)
```

## Stage status

| Stage | Status |
|---|---|
| Brand + design system | Done |
| Frontend: login, dashboard, cells, early warnings, Ask (preview), documents, admin | Done, running on real BIW numbers |
| Backend: data load + 19 checks, DuckDB KPI engine, early warnings, API, Bedrock connection | Done (tested) |
| Ask Signal: AI answers with sources, fact check, SC01–SC04 tests | Done (tested) |
| Frontend switched from snapshot.json to the API | Done: live data and real Ask Signal; saved copy if the backend is off |
| Real sign-in (Amazon Cognito), Admin / Manager / Operator roles | Done: pool in Sydney (demo account), admin signed in |
| Dashboard drill-downs (Power BI style, opening in place) | Done |
| S3 as the data source: uploads, checks, error report, change log | Done: bucket in Sydney (demo account) |
| Hosting on AWS (website + backend online) | Next |
| Terraform: the same setup in the client's own AWS account (US region) | After the demo |

## Run it (two windows)

Open two terminals in VS Code (**Terminal → New Terminal**, then the **+** button for the second).

**Window 1: the backend** (the engine: data, checks, KPIs, AI)

```powershell
cd backend
$env:PYTHONIOENCODING="utf-8"; uv run python -m uvicorn signal_api.main:app --port 8000
```

Ready when it prints `Application startup complete`. Leave it running.

**Window 2: the website**

```powershell
cd web
npm run dev
```

Ready when it prints `Ready`. Open http://localhost:3000.

The header shows **Live data** when the website is talking to the backend, or **Saved copy · backend offline** if window 1 is not running. To stop either one, click in its window and press `Ctrl+C`.

## Where the numbers come from

`data/build_snapshot.py` reads `BIW_One_Week_Data.xlsx` and computes every KPI with the plant's counting rules, writing `web/src/data/snapshot.json`. The backend computes the same KPIs itself and the website shows the backend's numbers; `snapshot.json` is now only the saved copy shown when the backend is off.

To rebuild the snapshot (only needed if the workbook changes):

```bash
pip install -r data/requirements.txt
python data/build_snapshot.py BIW_One_Week_Data.xlsx web/src/data/snapshot.json
```
