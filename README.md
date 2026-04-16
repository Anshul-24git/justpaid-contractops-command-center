# ContractOps Command Center

ContractOps Command Center is an implementation and execution intelligence layer on top of JustPaid.
It is designed for founder/CTO operators who need clearer prioritization, follow-through, and outward action across a portfolio.
It does not replace JustPaid as system of record.

## What This System Is

ContractOps converts contract/account context into deterministic readiness/risk decisions, grouped issue signals, and execution-oriented action packages.
It adds operational intelligence, not another generic dashboard.

## What It Does Today

- Deterministic contract analysis (`ready`, `review_required`, `blocked`) with explainability.
- Grouped issue detection and portfolio-level route actions.
- Founder summary/report surfaces and timeline overview.
- Founder-command action packaging for reminders, Slack updates, follow-through, and execution brief prep.
- Slack preview/send path with truthful delivery semantics.
- OpenClaw status and orchestration handoff path with simulation-first truth boundaries.

## Architecture At A Glance

- **Backend:** FastAPI service in `app/`
- **Frontend:** Vite/React app in `ui/`
- **Primary context:** JustPaid contracts/invoices/metrics
- **Decision engine:** deterministic, explainable logic
- **Optional assist layers:** OpenAI/OpenClaw wording/reasoning assist with deterministic fallback
- **Demo state:** in-memory run/briefing state for local demos

## Core Product Surfaces

- **Snapshot:** portfolio status, grouped issues, confidence signals
- **Ask the Agent:** founder-command driven action package generation
- **Execution:** Slack + OpenClaw-oriented workbench and trigger flows

## Tech Stack

- Python 3.11+, FastAPI, Pydantic, pytest
- TypeScript, React, Vite, npm
- JustPaid API (source context)
- Slack Web API (outbound operational messaging)
- OpenClaw local gateway/runtime (status + handoff path)

## Local Setup

### Prerequisites

- Python 3.11+
- Node.js 18+

### Install

```bash
cd /path/to/ContractOpsCommandCenter
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

## Required Environment Variables (Names Only)

JustPaid connectivity:

- `JUSTPAID_API_KEY`
- `JUSTPAID_BASE_URL`

Optional OpenAI wording polish:

- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- `OPENAI_TIMEOUT_SECONDS`

Optional OpenClaw handoff/reasoning assist:

- `OPENCLAW_BASE_URL`
- `OPENCLAW_GATEWAY_TOKEN`
- `OPENCLAW_TIMEOUT_SECONDS`
- `OPENCLAW_REASONING_ENABLED`
- `OPENCLAW_REASONING_TIMEOUT_SECONDS`

Optional Slack delivery:

- `SLACK_BOT_TOKEN`
- `SLACK_DEFAULT_CHANNEL`
- `SLACK_DEFAULT_DM`
- `SLACK_TIMEOUT_SECONDS`

Demo scoping:

- `DEMO_MODE`
- `DEMO_CURATED_CONTRACT_UUIDS`

## Run Locally

Backend:

```bash
cd /path/to/ContractOpsCommandCenter
source .venv/bin/activate
uvicorn app.main:app --host 127.0.0.1 --port 8023 --reload
```

Frontend:

```bash
cd /path/to/ContractOpsCommandCenter/ui
npm install
npm run dev
```

## Testing

Backend tests:

```bash
./.venv/bin/python -m pytest -q
```

## Slack/OpenClaw Truth Boundary

- Slack `send_succeeded=true` means Slack API accepted the request; it does not imply human acknowledgment.
- OpenClaw `handoff_verified=true` means gateway acceptance only; downstream autonomous completion is external.
- `dry_run=true` orchestration is simulation-only.
- Founder-command and orchestration flows do not mutate JustPaid.

## Forward-Looking Surfaces

- Durable persistence for runs/briefings beyond demo in-memory state.
- Stronger operator audit timeline for outbound actions and status transitions.
- Expanded audience-aware communication packaging while preserving truth boundaries.
- More robust OpenClaw reasoning contract normalization as runtime contracts stabilize.
