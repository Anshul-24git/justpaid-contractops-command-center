from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException

from app.api.dependencies import get_justpaid_client
from app.clients.justpaid import JustPaidAPIError, JustPaidClient
from app.core.config import get_settings
from app.schemas.agent import (
    AgentBulkRunRequest,
    AgentPlanRequest,
    AgentPlanResponse,
    AgentRunActivityResponse,
    AgentRunsResponse,
)
from app.services.agent_planner import build_agent_plan
from app.services.agent_runs import create_agent_run, get_agent_run, get_agent_run_activity, list_agent_runs

router = APIRouter(prefix="/agent", tags=["agent"])


@router.post("/plan", response_model=AgentPlanResponse)
async def create_agent_plan_route(
    request: AgentPlanRequest,
    client: Annotated[JustPaidClient, Depends(get_justpaid_client)],
) -> AgentPlanResponse:
    run_id, created_at = _new_run_metadata()

    try:
        plan = await build_agent_plan(
            request=request,
            client=client,
            settings=get_settings(),
            run_id=run_id,
            created_at=created_at,
        )
    except JustPaidAPIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    return create_agent_run(plan)


@router.post("/runs/bulk", response_model=AgentPlanResponse)
async def create_bulk_agent_run_route(
    request: AgentBulkRunRequest,
    client: Annotated[JustPaidClient, Depends(get_justpaid_client)],
) -> AgentPlanResponse:
    run_id, created_at = _new_run_metadata()
    bulk_plan_request = AgentPlanRequest(
        instruction=request.instruction or _build_bulk_instruction(request),
        transcript_text=request.transcript_text,
        contract_ids=request.contract_ids,
        issue_code=request.issue_code,
        grouped_issue_label=request.grouped_issue_label,
        owner_lane=request.owner_lane,
    )

    try:
        plan = await build_agent_plan(
            request=bulk_plan_request,
            client=client,
            settings=get_settings(),
            run_id=run_id,
            created_at=created_at,
        )
    except JustPaidAPIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    return create_agent_run(plan)


@router.get("/runs", response_model=AgentRunsResponse)
async def list_agent_runs_route() -> AgentRunsResponse:
    items = list_agent_runs()
    return AgentRunsResponse(count=len(items), items=items)


@router.get("/runs/{run_id}", response_model=AgentPlanResponse)
async def get_agent_run_route(run_id: str) -> AgentPlanResponse:
    run = get_agent_run(run_id)
    if run is None:
        raise HTTPException(status_code=404, detail=f"Agent run '{run_id}' was not found.")
    return run


@router.get("/runs/{run_id}/activity", response_model=AgentRunActivityResponse)
async def get_agent_run_activity_route(run_id: str) -> AgentRunActivityResponse:
    activity = get_agent_run_activity(run_id)
    if activity is None:
        raise HTTPException(status_code=404, detail=f"Agent run '{run_id}' was not found.")
    return activity


def _new_run_metadata() -> tuple[str, str]:
    return f"arun_{uuid4().hex[:12]}", datetime.now(timezone.utc).isoformat()


def _build_bulk_instruction(request: AgentBulkRunRequest) -> str:
    issue_label = request.grouped_issue_label or request.issue_code or "grouped issue cluster"
    contract_scope = (
        f"{len(request.contract_ids)} selected contracts"
        if request.contract_ids
        else "all impacted contracts in the current portfolio scope"
    )
    return (
        f"Build a bulk remediation execution run for '{issue_label}' across {contract_scope}, "
        "including owner-lane communication drafts and follow-up escalation checkpoints."
    )
