from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from app.api.dependencies import get_justpaid_client
from app.clients.justpaid import JustPaidAPIError, JustPaidClient
from app.core.config import Settings, get_settings
from app.schemas.analysis import (
    FounderSummaryResponse,
    PortfolioDecisionSummaryResponse,
    PortfolioRouteActionsResponse,
    RevenueConfidenceResponse,
)
from app.schemas.contract import ContractDetailResponse
from app.schemas.invoice import normalize_invoice
from app.services.contract_enrichment import enrich_contracts_with_details
from app.services.demo_scope import filter_contracts_for_demo_scope
from app.services.founder_summary import build_founder_summary
from app.services.openai_enhancer import enhance_portfolio_digest_with_openai
from app.services.portfolio_decision import (
    build_portfolio_decision_summary,
    build_portfolio_route_actions,
)
from app.services.revenue_confidence import build_revenue_confidence

router = APIRouter(prefix="/portfolio", tags=["portfolio"])


@router.get("/revenue-confidence", response_model=RevenueConfidenceResponse)
async def get_revenue_confidence(
    client: Annotated[JustPaidClient, Depends(get_justpaid_client)],
) -> RevenueConfidenceResponse:
    settings = get_settings()
    contracts, invoices_raw, mrr_payload = await _fetch_enriched_contracts_with_finance_context(
        client=client,
        settings=settings,
    )
    invoices = [normalize_invoice(item) for item in invoices_raw]

    return build_revenue_confidence(
        contracts=contracts,
        invoices=invoices,
        mrr_payload=mrr_payload,
    )


@router.get("/decision-summary", response_model=PortfolioDecisionSummaryResponse)
async def get_portfolio_decision_summary(
    client: Annotated[JustPaidClient, Depends(get_justpaid_client)],
    llm_digest: bool = False,
) -> PortfolioDecisionSummaryResponse:
    settings = get_settings()
    contracts = await _fetch_enriched_contracts(client=client, settings=settings)
    deterministic = build_portfolio_decision_summary(contracts=contracts)

    if not llm_digest:
        return deterministic

    enhanced_summary = await enhance_portfolio_digest_with_openai(
        deterministic_summary=deterministic.summary,
        grouped_issues=[issue.model_dump() for issue in deterministic.grouped_issues],
        portfolio_counts=deterministic.portfolio.model_dump(),
        settings=settings,
    )
    return deterministic.model_copy(update={"summary": enhanced_summary})


@router.post("/route-actions", response_model=PortfolioRouteActionsResponse)
async def route_portfolio_actions(
    client: Annotated[JustPaidClient, Depends(get_justpaid_client)],
) -> PortfolioRouteActionsResponse:
    contracts = await _fetch_enriched_contracts(client=client, settings=get_settings())
    return build_portfolio_route_actions(contracts=contracts)


@router.get("/founder-summary", response_model=FounderSummaryResponse)
async def get_founder_summary(
    client: Annotated[JustPaidClient, Depends(get_justpaid_client)],
) -> FounderSummaryResponse:
    settings = get_settings()
    contracts, invoices_raw, mrr_payload = await _fetch_enriched_contracts_with_finance_context(
        client=client,
        settings=settings,
    )
    invoices = [normalize_invoice(item) for item in invoices_raw]

    return build_founder_summary(
        contracts=contracts,
        invoices=invoices,
        mrr_payload=mrr_payload,
    )


async def _fetch_enriched_contracts(
    *,
    client: JustPaidClient,
    settings: Settings,
) -> list[ContractDetailResponse]:
    contracts_raw = await _list_contracts_demo_scoped(client=client, settings=settings)
    return await enrich_contracts_with_details(
        client=client,
        contracts_raw=contracts_raw,
        concurrency_limit=settings.portfolio_detail_fetch_concurrency,
    )


async def _list_contracts_demo_scoped(
    *,
    client: JustPaidClient,
    settings: Settings,
) -> list[dict]:
    try:
        contracts_raw = await client.list_contracts()
    except JustPaidAPIError as exc:
        _raise_http_error(exc)

    return filter_contracts_for_demo_scope(contracts=contracts_raw, settings=settings)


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
