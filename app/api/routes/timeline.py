from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from app.api.dependencies import get_justpaid_client
from app.clients.justpaid import JustPaidAPIError, JustPaidClient
from app.core.config import Settings, get_settings
from app.schemas.contract import ContractDetailResponse
from app.schemas.invoice import normalize_invoice
from app.schemas.timeline import TimelineOverviewResponse
from app.services.agent_runs import list_agent_run_details
from app.services.contract_enrichment import enrich_contracts_with_details
from app.services.demo_scope import filter_contracts_for_demo_scope
from app.services.openai_enhancer import enhance_timeline_summaries_with_openai
from app.services.timeline_overview import build_timeline_overview

router = APIRouter(prefix="/timeline", tags=["timeline"])


@router.get("/overview", response_model=TimelineOverviewResponse)
async def get_timeline_overview(
    client: Annotated[JustPaidClient, Depends(get_justpaid_client)],
    llm_summary: bool = False,
) -> TimelineOverviewResponse:
    settings = get_settings()
    contracts, invoices_raw, mrr_payload = await _fetch_enriched_contracts_with_finance_context(
        client=client,
        settings=settings,
    )
    invoices = [normalize_invoice(item) for item in invoices_raw]
    agent_runs = list_agent_run_details()

    deterministic = build_timeline_overview(
        contracts=contracts,
        invoices=invoices,
        mrr_payload=mrr_payload,
        agent_runs=agent_runs,
    )

    if not llm_summary:
        return deterministic

    weekly_summary, monthly_summary = await enhance_timeline_summaries_with_openai(
        deterministic_weekly_summary=deterministic.weekly_summary,
        deterministic_monthly_summary=deterministic.monthly_summary,
        timeline_counts={
            "payments_expected": len(deterministic.payments_expected),
            "payments_at_risk": len(deterministic.payments_at_risk),
            "follow_ups_scheduled": len(deterministic.follow_ups_scheduled),
            "escalations_due": len(deterministic.escalations_due),
        },
        settings=settings,
    )
    return deterministic.model_copy(
        update={
            "weekly_summary": weekly_summary,
            "monthly_summary": monthly_summary,
        }
    )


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
