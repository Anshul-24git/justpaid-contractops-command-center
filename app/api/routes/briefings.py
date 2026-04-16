from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.dependencies import get_justpaid_client
from app.clients.justpaid import JustPaidAPIError, JustPaidClient
from app.core.config import Settings, get_settings
from app.schemas.briefing import BriefingGenerateRequest, BriefingGenerateResponse, BriefingHistoryResponse
from app.schemas.contract import ContractDetailResponse
from app.schemas.invoice import normalize_invoice
from app.services.agent_runs import list_agent_run_details
from app.services.briefing_loop import generate_briefing, list_briefing_history
from app.services.contract_enrichment import enrich_contracts_with_details
from app.services.demo_scope import filter_contracts_for_demo_scope
from app.services.founder_summary import build_founder_summary
from app.services.portfolio_decision import build_portfolio_decision_summary, build_portfolio_route_actions
from app.services.timeline_overview import build_timeline_overview

router = APIRouter(prefix="/briefings", tags=["briefings"])


@router.post("/generate", response_model=BriefingGenerateResponse)
async def generate_briefing_route(
    request: BriefingGenerateRequest,
    client: Annotated[JustPaidClient, Depends(get_justpaid_client)],
) -> BriefingGenerateResponse:
    settings = get_settings()
    contracts, invoices_raw, mrr_payload = await _fetch_enriched_contracts_with_finance_context(
        client=client,
        settings=settings,
    )
    invoices = [normalize_invoice(item) for item in invoices_raw]
    founder_summary = build_founder_summary(
        contracts=contracts,
        invoices=invoices,
        mrr_payload=mrr_payload,
    )
    portfolio_summary = build_portfolio_decision_summary(contracts=contracts)
    route_actions = build_portfolio_route_actions(contracts=contracts)
    agent_runs = list_agent_run_details()
    timeline = build_timeline_overview(
        contracts=contracts,
        invoices=invoices,
        mrr_payload=mrr_payload,
        agent_runs=agent_runs,
    )

    return await generate_briefing(
        request=request,
        founder_summary=founder_summary,
        portfolio_summary=portfolio_summary,
        route_actions=route_actions,
        timeline=timeline,
        agent_runs=agent_runs,
        settings=settings,
    )


@router.get("/history", response_model=BriefingHistoryResponse)
async def list_briefings_history_route(
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> BriefingHistoryResponse:
    items = list_briefing_history(limit=limit)
    return BriefingHistoryResponse(count=len(items), items=items)


async def _fetch_enriched_contracts_with_finance_context(
    *,
    client: JustPaidClient,
    settings: Settings,
) -> tuple[list[ContractDetailResponse], list[dict], object]:
    try:
        contracts_raw = await client.list_contracts()
        invoices_raw = await client.list_invoices()
        mrr_payload = await client.get_mrr_metrics()
    except JustPaidAPIError as exc:
        _raise_http_error(exc)

    contracts_raw = filter_contracts_for_demo_scope(contracts=contracts_raw, settings=settings)
    contracts = await enrich_contracts_with_details(
        client=client,
        contracts_raw=contracts_raw,
        concurrency_limit=settings.portfolio_detail_fetch_concurrency,
    )
    return contracts, invoices_raw, mrr_payload


def _raise_http_error(exc: JustPaidAPIError) -> None:
    raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
