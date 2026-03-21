# ContractOps Command Center UI

Thin demo frontend for the ContractOps backend, designed for founder walkthroughs.

## Stack

- React
- TypeScript
- Vite
- Tailwind CSS

## What This UI Includes

- Single-page dashboard shell
- Dark-first polished UI with dark/light toggle
- Header with refresh action
- Top summary cards (portfolio counts + high-confidence revenue snapshot)
- Portfolio summary lines and grouped issues
- Top-priority contracts list with click-to-analyze
- Contract analysis panel with:
  - readiness status
  - risk level
  - confidence score
  - blockers/warnings/recommended actions
  - executive summary, key points, risks, why-it-matters
  - OpenClaw-ready payload preview
- Route actions section from portfolio routing endpoint with payload preview
- Section-level loading and basic error states

## Backend Connection

The app expects the backend to be available at:

`http://127.0.0.1:8023`

In development, Vite proxies `/api/*` to that backend (`vite.config.ts`), which avoids browser CORS issues.

## Run Instructions

From this folder:

```bash
cd "/Users/anshuljoshi/UT Drive/Projects/JustPaid/ContractOpsCommandCenter/ui"
npm install
npm run dev
```

Open:

- http://127.0.0.1:5173

## Optional Environment Override

If you want to bypass the Vite proxy and point to another backend URL directly:

```bash
VITE_API_BASE_URL="http://127.0.0.1:8023" npm run dev
```

Default is `/api`.

## Build

```bash
npm run build
npm run preview
```
