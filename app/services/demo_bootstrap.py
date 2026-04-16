from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from app.clients.justpaid import JustPaidClient
from app.core.config import Settings
from app.schemas.agent import AgentPlanRequest
from app.schemas.briefing import BriefingGenerateRequest
from app.schemas.contract import ContractDetailResponse
from app.schemas.demo import (
    DemoBootstrapBriefingItem,
    DemoBootstrapPostState,
    DemoBootstrapRunItem,
    DemoBootstrapStateRequest,
    DemoBootstrapStateResponse,
    DemoBootstrapTimelineCounts,
)
from app.schemas.invoice import normalize_invoice
from app.services.agent_planner import build_agent_plan
from app.services.agent_runs import create_agent_run, list_agent_run_details, reset_agent_runs
from app.services.briefing_loop import generate_briefing, list_briefing_history, reset_briefing_history
from app.services.contract_enrichment import enrich_contracts_with_details
from app.services.demo_scope import filter_contracts_for_demo_scope
from app.services.founder_summary import build_founder_summary
from app.services.portfolio_decision import build_portfolio_decision_summary, build_portfolio_route_actions
from app.services.timeline_overview import build_timeline_overview


async def bootstrap_demo_state(
    *,
    client: JustPaidClient,
    settings: Settings,
    request: DemoBootstrapStateRequest,
) -> DemoBootstrapStateResponse:
    if request.reset_existing:
        reset_agent_runs()
        reset_briefing_history()

    contracts, invoices_raw, mrr_payload = await _fetch_enriched_contracts_with_finance_context(
        client=client,
        settings=settings,
    )
    invoices = [normalize_invoice(item) for item in invoices_raw]
    portfolio_summary = build_portfolio_decision_summary(contracts=contracts)
    grouped_issue = portfolio_summary.grouped_issues[0] if portfolio_summary.grouped_issues else None
    contract_ids = [contract.uuid for contract in contracts if contract.uuid][:3]
    bulk_contract_ids = contract_ids[:2]
    issue_code = grouped_issue.issue_code if grouped_issue else "contract_not_bill_ready"
    issue_label = grouped_issue.label if grouped_issue else "Contracts are not yet ready for billing automation"

    run_requests = [
        (
            "plan",
            AgentPlanRequest(
                instruction="Create a founder follow-through run for current implementation blockers and payment risk.",
                issue_code=issue_code,
                grouped_issue_label=issue_label,
                owner_lane="ops",
            ),
        ),
        (
            "plan",
            AgentPlanRequest(
                instruction="Prepare CTO execution alignment plan with owner-lane communications and escalation checkpoints.",
                contract_ids=contract_ids,
                owner_lane="leadership",
            ),
        ),
        (
            "bulk",
            AgentPlanRequest(
                instruction=(
                    f"Build a grouped-issue bulk remediation run for '{issue_label}' with coordinated follow-up."
                ),
                contract_ids=bulk_contract_ids,
                issue_code=issue_code,
                grouped_issue_label=issue_label,
                owner_lane="ops",
            ),
        ),
    ]

    created_runs: list[DemoBootstrapRunItem] = []
    created_bulk_run_id: str | None = None
    for source, plan_request in run_requests:
        run_id, created_at = _new_run_metadata()
        plan = await build_agent_plan(
            request=plan_request,
            client=client,
            settings=settings,
            run_id=run_id,
            created_at=created_at,
        )
        stored = create_agent_run(plan)
        if source == "bulk":
            created_bulk_run_id = stored.run_id
        created_runs.append(
            DemoBootstrapRunItem(
                run_id=stored.run_id,
                created_at=stored.created_at,
                status=stored.status,
                intent_type=stored.intent_type,
                instruction=stored.instruction,
                source=source,
            )
        )

    agent_runs = list_agent_run_details()
    founder_summary = build_founder_summary(
        contracts=contracts,
        invoices=invoices,
        mrr_payload=mrr_payload,
    )
    route_actions = build_portfolio_route_actions(contracts=contracts)
    timeline = build_timeline_overview(
        contracts=contracts,
        invoices=invoices,
        mrr_payload=mrr_payload,
        agent_runs=agent_runs,
    )

    briefing_requests = [
        BriefingGenerateRequest(
            briefing_type="weekly",
            focus="founder",
            compare_to_previous=False,
            llm_polish=False,
        ),
        BriefingGenerateRequest(
            briefing_type="weekly",
            focus="founder",
            compare_to_previous=True,
            llm_polish=False,
        ),
        BriefingGenerateRequest(
            briefing_type="monday",
            focus="ops",
            compare_to_previous=False,
            llm_polish=False,
        ),
    ]

    created_briefings: list[DemoBootstrapBriefingItem] = []
    for briefing_request in briefing_requests:
        generated = await generate_briefing(
            request=briefing_request,
            founder_summary=founder_summary,
            portfolio_summary=portfolio_summary,
            route_actions=route_actions,
            timeline=timeline,
            agent_runs=agent_runs,
            settings=settings,
        )
        created_briefings.append(
            DemoBootstrapBriefingItem(
                briefing_id=generated.briefing_id,
                briefing_type=generated.briefing_type,
                focus=generated.focus,
                created_at=generated.generated_at,
                headline=generated.headline,
            )
        )

    all_runs = list_agent_run_details()
    briefing_history_total = len(list_briefing_history(limit=200))
    timeline_counts = None
    if request.include_timeline_preview:
        timeline_after = build_timeline_overview(
            contracts=contracts,
            invoices=invoices,
            mrr_payload=mrr_payload,
            agent_runs=all_runs,
        )
        timeline_counts = DemoBootstrapTimelineCounts(
            payments_expected=len(timeline_after.payments_expected),
            payments_at_risk=len(timeline_after.payments_at_risk),
            follow_ups_scheduled=len(timeline_after.follow_ups_scheduled),
            escalations_due=len(timeline_after.escalations_due),
            timeline_items=len(timeline_after.timeline_items),
        )

    post_state = DemoBootstrapPostState(
        runs_total=len(all_runs),
        open_runs=sum(1 for run in all_runs if run.status != "resolved"),
        briefing_history_total=briefing_history_total,
        timeline=timeline_counts,
    )

    notes = [
        "Demo helper only: state is in-memory and will reset on backend restart.",
        "Runs and briefings were created using the existing deterministic planner/briefing logic.",
    ]
    if created_bulk_run_id:
        notes.append(f"Bulk remediation run created: {created_bulk_run_id}.")
    if timeline_counts is not None and timeline_counts.follow_ups_scheduled <= 0:
        notes.append("Follow-up timeline remains empty in current scope; verify contract and run inputs.")

    return DemoBootstrapStateResponse(
        generated_at=datetime.now(timezone.utc).isoformat(),
        reset_existing=request.reset_existing,
        created_runs=created_runs,
        created_briefings=created_briefings,
        created_bulk_run_id=created_bulk_run_id,
        post_state=post_state,
        notes=notes,
    )


async def _fetch_enriched_contracts_with_finance_context(
    *,
    client: JustPaidClient,
    settings: Settings,
) -> tuple[list[ContractDetailResponse], list[dict], object]:
    contracts_raw = await client.list_contracts()
    invoices_raw = await client.list_invoices()
    mrr_payload = await client.get_mrr_metrics()

    contracts_raw = filter_contracts_for_demo_scope(contracts=contracts_raw, settings=settings)
    contracts = await enrich_contracts_with_details(
        client=client,
        contracts_raw=contracts_raw,
        concurrency_limit=settings.portfolio_detail_fetch_concurrency,
    )
    return contracts, invoices_raw, mrr_payload


def _new_run_metadata() -> tuple[str, str]:
    return f"arun_{uuid4().hex[:12]}", datetime.now(timezone.utc).isoformat()
