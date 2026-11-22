# Signal — manufacturing AI platform (MVP)

Ask plant data in plain words; get exact, traceable answers.

```
signal/
├── web/     Next.js 16 + Tailwind CSS 4 frontend (this stage)
├── data/    Script that turns the BIW workbook into the data the frontend shows
├── brand/   Logo files and brand basics
├── api/     FastAPI backend: KPI engine, Ask pipeline, Bedrock (next stage)
└── infra/   Terraform for AWS (next stage)
```

## Stage status

| Stage | Status |
|---|---|
| Brand + design system | Done |
| Frontend: login, dashboard, cells, early warnings, Ask (preview), documents, admin | Done, running on real BIW numbers |
| Backend: DuckDB KPI engine, Ask pipeline with guard rails, Bedrock, auth | Next |
| AWS: EC2, S3, Bedrock, HTTPS, Terraform | After backend |

## Run the frontend

See [`web/README.md`](web/README.md).

## Where the numbers come from

`data/build_snapshot.py` reads `BIW_One_Week_Data.xlsx` and computes every KPI with the plant's counting rules, writing `web/src/data/snapshot.json`. The frontend only displays that file. In the backend stage the same formulas move into the API, and the screens switch to live endpoints without changing.

To rebuild the snapshot (only needed if the workbook changes):

```bash
pip install -r data/requirements.txt
python data/build_snapshot.py BIW_One_Week_Data.xlsx web/src/data/snapshot.json
```
