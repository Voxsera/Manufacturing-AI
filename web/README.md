# Signal web

Next.js 16 (App Router, TypeScript) + Tailwind CSS 4, Recharts for charts, Lucide icons, Geist font.

## Requirements

- **Node.js 20.9 or newer** (22 LTS recommended). Check with `node -v`.
- npm (comes with Node).

## Run it

```bash
cd web
npm install        # first time only
npm run dev        # http://localhost:3000
```

Production check:

```bash
npm run build
npm start          # http://localhost:3000
```

## Sign in

The login screen is a preview: pick Plant Manager, Cell Operator or Data Admin and press Continue. Each role sees its own menu:

| Role | Screens |
|---|---|
| Manager | Dashboard, Ask Signal, Cells, Early warnings, Documents |
| Operator | Ask Signal, Cells, Documents |
| Admin | Everything, plus Admin (data vault, validation, KPI definitions, users) |

## Notes

- All numbers come from `src/data/snapshot.json` (built by `../data/build_snapshot.py` from the BIW workbook).
- Ask Signal answers KPI, downtime, scrap, output and repair-time questions and the four documented events from real records. Other questions show a clear "AI engine connects in the next stage" reply. The Bedrock-backed engine replaces `src/lib/ask-preview.ts` in the backend stage.
- `AGENTS.md` is written by Next.js for coding assistants; leave it in place.
