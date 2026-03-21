# ContractOps Command Center

FastAPI backend that adds a deterministic portfolio-level decision layer on top of JustPaid contract data.

## Product scope

This service does not replace JustPaid upload/extraction/detail views.  
It adds portfolio intelligence for:

- Readiness classification (`ready`, `review_required`, `blocked`)
- Grouped issue detection across contracts
- Prioritization of risky contracts
- Finance/ops-ready contract briefing
- OpenClaw-ready routing payloads

## Endpoints

### Existing and enhanced

- `GET /health`
- `GET /contracts`
- `GET /contracts/{contract_id}`
- `POST /contracts/{contract_id}/analyze`
  - deterministic by default
  - optional LLM wording enhancement: `?llm_enhanced=true`
- `GET /portfolio/revenue-confidence`
  - deterministic confidence bucket logic aligned to readiness checks

### New

- `GET /portfolio/decision-summary`
  - deterministic portfolio rollup with grouped issues and top-priority contracts
  - optional LLM digest wording: `?llm_digest=true`
- `POST /portfolio/route-actions`
  - OpenClaw-oriented action routing payload derived from portfolio analysis

## Environment variables

Required:

- `JUSTPAID_API_KEY`
- `JUSTPAID_BASE_URL`

Optional (for LLM wording only):

- `OPENAI_API_KEY`
- `OPENAI_MODEL` (default: `gpt-4o-mini`)
- `OPENAI_TIMEOUT_SECONDS` (default: `20`)

If `OPENAI_API_KEY` is missing, the system automatically falls back to deterministic output.

## Local setup

1. Create and activate a virtual environment.
2. Install dependencies:

```bash
pip install -r requirements.txt
```

3. Copy env file and configure:

```bash
cp .env.example .env
```

4. Run:

```bash
uvicorn app.main:app --reload
```

Server: `http://127.0.0.1:8000`

## Example curls

```bash
curl -s http://127.0.0.1:8000/contracts/contract-123/analyze
```

```bash
curl -s "http://127.0.0.1:8000/contracts/contract-123/analyze?llm_enhanced=true"
```

```bash
curl -s http://127.0.0.1:8000/portfolio/decision-summary
```

```bash
curl -s -X POST http://127.0.0.1:8000/portfolio/route-actions
```

## Test

```bash
python -m pytest -q
```
