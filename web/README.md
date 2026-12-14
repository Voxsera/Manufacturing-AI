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

- **Start the backend first** (see `../backend/README.md`). Every `/api/...` request from the browser goes to this website, which passes it on to the backend at `http://127.0.0.1:8000` (set `SIGNAL_API_URL` to change that). The browser never sees AWS keys.
- When the website opens it loads all numbers from `GET /api/snapshot` (`src/lib/live-data.tsx`). If the backend cannot be reached it shows the saved copy, `src/data/snapshot.json`, and the header says "Saved copy · backend offline".
- Ask Signal sends each question to `POST /api/ask` (`src/lib/ask-api.ts`): SQL finds the facts, the AI explains them, and every number is checked. Each answer says how it was made ("Written by AI · N numbers checked"). If the backend is off, the built-in preview in `src/lib/ask-preview.ts` answers instead and says so.
- `AGENTS.md` is written by Next.js for coding assistants; leave it in place.
