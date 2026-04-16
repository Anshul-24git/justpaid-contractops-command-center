from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from app.api.dependencies import get_justpaid_client
from app.clients.justpaid import JustPaidAPIError, JustPaidClient
from app.core.config import Settings, get_settings
from app.schemas.analysis import ContractAnalysisResponse
from app.schemas.contract import ContractDetailResponse, ContractListResponse, normalize_contract
from app.services.brief_generator import generate_decision_brief
from app.services.decision_engine import evaluate_contract_decision
from app.services.demo_scope import filter_contracts_for_demo_scope
from app.services.openai_enhancer import enhance_finance_brief_with_openai
from app.services.workflow_payload import build_workflow_payload

router = APIRouter(prefix="/contracts", tags=["contracts"])


@router.get("", response_model=ContractListResponse)
async def list_contracts(
    client: Annotated[JustPaidClient, Depends(get_justpaid_client)],
) -> ContractListResponse:
    settings = get_settings()
    contracts = await _list_demo_scoped_contracts(client=client, settings=settings)
    normalized_items = [normalize_contract(item) for item in contracts]
    return ContractListResponse(count=len(normalized_items), items=normalized_items)


@router.get("/{contract_id}", response_model=ContractDetailResponse)
async def get_contract(
    contract_id: str,
    client: Annotated[JustPaidClient, Depends(get_justpaid_client)],
) -> ContractDetailResponse:
    raw_contract = await _get_contract_raw(client=client, contract_id=contract_id)
    return normalize_contract(raw_contract)


@router.post("/{contract_id}/analyze", response_model=ContractAnalysisResponse)
async def analyze_contract(
    contract_id: str,
    client: Annotated[JustPaidClient, Depends(get_justpaid_client)],
    llm_enhanced: bool = False,
) -> ContractAnalysisResponse:
    settings = get_settings()
    raw_contract = await _get_contract_raw(client=client, contract_id=contract_id)

    normalized_contract = normalize_contract(raw_contract)
    readiness = evaluate_contract_decision(normalized_contract)
    deterministic_brief = generate_decision_brief(normalized_contract, readiness)
    brief = deterministic_brief

    if llm_enhanced:
        brief = await enhance_finance_brief_with_openai(
            contract=normalized_contract,
            readiness=readiness,
            deterministic_brief=deterministic_brief,
            settings=settings,
        )

    workflow_payload = build_workflow_payload(normalized_contract, readiness, brief)

    return ContractAnalysisResponse(
        contract_id=normalized_contract.uuid or contract_id,
        readiness=readiness,
        readiness_rationale=readiness.readiness_rationale,
        confidence_drivers=readiness.confidence_drivers,
        risk_drivers=readiness.risk_drivers,
        brief=brief,
        workflow_payload=workflow_payload,
    )


async def _list_demo_scoped_contracts(*, client: JustPaidClient, settings: Settings) -> list[dict]:
    try:
        contracts = await client.list_contracts()
    except JustPaidAPIError as exc:
        _raise_http_error(exc)

    return filter_contracts_for_demo_scope(contracts=contracts, settings=settings)


async def _get_contract_raw(*, client: JustPaidClient, contract_id: str) -> dict:
    try:
        return await client.get_contract(contract_id)
    except JustPaidAPIError as exc:
        _raise_http_error(exc)


def _raise_http_error(exc: JustPaidAPIError) -> None:
    raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
