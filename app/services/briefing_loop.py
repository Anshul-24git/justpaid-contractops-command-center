from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from threading import Lock
from uuid import uuid4

from app.core.config import Settings
from app.schemas.agent import AgentPlanResponse
from app.schemas.analysis import (
    FounderSummaryResponse,
    PortfolioDecisionSummaryResponse,
    PortfolioRouteActionsResponse,
)
from app.schemas.briefing import (
    BriefingActionItem,
    BriefingFocus,
    BriefingGenerateRequest,
    BriefingGenerateResponse,
    BriefingHistoryItem,
    BriefingRiskItem,
    BriefingSourceSnapshot,
    BriefingType,
)
from app.schemas.timeline import TimelineOverviewResponse
from app.services.openai_enhancer import enhance_briefing_wording_with_openai


@dataclass
class _PreviousBriefingSnapshot:
    briefing_id: str
    generated_at: str
    source_snapshot: BriefingSourceSnapshot
    top_grouped_issue: str | None


@dataclass
class _BriefingDelta:
    what_changed: list[str]
    previous_briefing_id: str | None
    delta_summary: str | None
    changed_risks_count: int | None
    changed_runs_count: int | None


_PREVIOUS_BRIEFINGS: dict[tuple[BriefingType, BriefingFocus], _PreviousBriefingSnapshot] = {}
_BRIEFING_HISTORY: list[BriefingHistoryItem] = []
_BRIEFING_LOCK = Lock()


async def generate_briefing(
    *,
    request: BriefingGenerateRequest,
    founder_summary: FounderSummaryResponse,
    portfolio_summary: PortfolioDecisionSummaryResponse,
    route_actions: PortfolioRouteActionsResponse,
    timeline: TimelineOverviewResponse,
    agent_runs: list[AgentPlanResponse],
    settings: Settings,
) -> BriefingGenerateResponse:
    briefing_id = f"brief_{uuid4().hex[:12]}"
    generated_at = datetime.now(timezone.utc).isoformat()
    source_snapshot = _build_source_snapshot(
        portfolio_summary=portfolio_summary,
        timeline=timeline,
        agent_runs=agent_runs,
    )
    headline = _build_headline(
        briefing_type=request.briefing_type,
        focus=request.focus,
        founder_summary=founder_summary,
        source_snapshot=source_snapshot,
    )
    summary = _build_summary(
        briefing_type=request.briefing_type,
        focus=request.focus,
        founder_summary=founder_summary,
        source_snapshot=source_snapshot,
    )
    top_findings = _build_top_findings(
        founder_summary=founder_summary,
        portfolio_summary=portfolio_summary,
        timeline=timeline,
        source_snapshot=source_snapshot,
    )
    open_actions = _build_open_actions(
        route_actions=route_actions,
        agent_runs=agent_runs,
    )
    upcoming_risks = _build_upcoming_risks(timeline=timeline)
    delta = _build_delta(
        request=request,
        source_snapshot=source_snapshot,
        portfolio_summary=portfolio_summary,
    )
    recommended_moves = _build_recommended_moves(
        founder_summary=founder_summary,
        route_actions=route_actions,
        timeline=timeline,
        focus=request.focus,
    )

    llm_enhanced = False
    if request.llm_polish:
        headline, summary, top_findings, recommended_moves, llm_enhanced = await enhance_briefing_wording_with_openai(
            headline=headline,
            summary=summary,
            top_findings=top_findings,
            recommended_moves=recommended_moves,
            focus=request.focus,
            briefing_type=request.briefing_type,
            source_snapshot=source_snapshot.model_dump(),
            settings=settings,
        )

    response = BriefingGenerateResponse(
        briefing_id=briefing_id,
        generated_at=generated_at,
        briefing_type=request.briefing_type,
        focus=request.focus,
        compare_to_previous=request.compare_to_previous,
        previous_briefing_id=delta.previous_briefing_id,
        delta_summary=delta.delta_summary,
        changed_risks_count=delta.changed_risks_count,
        changed_runs_count=delta.changed_runs_count,
        llm_enhanced=llm_enhanced,
        headline=headline,
        summary=summary,
        top_findings=top_findings,
        open_actions=open_actions,
        upcoming_risks=upcoming_risks,
        what_changed=delta.what_changed,
        recommended_moves=recommended_moves,
        source_snapshot=source_snapshot,
    )

    _store_snapshot(
        briefing_id=briefing_id,
        briefing_type=request.briefing_type,
        focus=request.focus,
        generated_at=generated_at,
        headline=headline,
        summary=summary,
        source_snapshot=source_snapshot,
        portfolio_summary=portfolio_summary,
    )
    return response


def _build_source_snapshot(
    *,
    portfolio_summary: PortfolioDecisionSummaryResponse,
    timeline: TimelineOverviewResponse,
    agent_runs: list[AgentPlanResponse],
) -> BriefingSourceSnapshot:
    payments_at_risk_value = round(
        sum(item.amount or 0.0 for item in timeline.payments_at_risk),
        2,
    )
    open_runs_count = sum(1 for run in agent_runs if run.status != "resolved")
    return BriefingSourceSnapshot(
        contracts_total=portfolio_summary.portfolio.total_contracts,
        grouped_issues_count=len(portfolio_summary.grouped_issues),
        open_runs_count=open_runs_count,
        escalations_due_count=len(timeline.escalations_due),
        payments_at_risk_count=len(timeline.payments_at_risk),
        payments_at_risk_value=payments_at_risk_value,
    )


def _build_headline(
    *,
    briefing_type: BriefingType,
    focus: BriefingFocus,
    founder_summary: FounderSummaryResponse,
    source_snapshot: BriefingSourceSnapshot,
) -> str:
    prefix = {
        "daily": "Daily Briefing",
        "weekly": "Weekly Briefing",
        "monday": "Monday Kickoff",
        "delta": "Delta Briefing",
    }[briefing_type]
    focus_phrase = {
        "founder": "Founder/CEO",
        "cto": "CTO",
        "ops": "Ops Lead",
    }[focus]
    return (
        f"{prefix} for {focus_phrase}: "
        f"{founder_summary.portfolio_health.blocked} blocked contracts, "
        f"{source_snapshot.payments_at_risk_count} payment-risk events, "
        f"{source_snapshot.open_runs_count} open runs."
    )


def _build_summary(
    *,
    briefing_type: BriefingType,
    focus: BriefingFocus,
    founder_summary: FounderSummaryResponse,
    source_snapshot: BriefingSourceSnapshot,
) -> str:
    cadence_text = {
        "daily": "next 24 hours",
        "weekly": "next 7 days",
        "monday": "this week",
        "delta": "latest operating delta window",
    }[briefing_type]
    focus_text = {
        "founder": "cash confidence and execution risk",
        "cto": "implementation bottlenecks and owner-lane execution",
        "ops": "workflow throughput and follow-up completion",
    }[focus]
    return (
        f"This briefing focuses on {focus_text} for the {cadence_text}. "
        f"Estimated revenue at risk is USD {founder_summary.revenue_view.estimated_revenue_at_risk:,.2f} "
        f"with USD {source_snapshot.payments_at_risk_value:,.2f} currently flagged in timeline payment-risk events."
    )


def _build_top_findings(
    *,
    founder_summary: FounderSummaryResponse,
    portfolio_summary: PortfolioDecisionSummaryResponse,
    timeline: TimelineOverviewResponse,
    source_snapshot: BriefingSourceSnapshot,
) -> list[str]:
    findings = list(founder_summary.top_findings[:3])
    if portfolio_summary.grouped_issues:
        primary = portfolio_summary.grouped_issues[0]
        findings.append(
            f"Primary grouped issue: {primary.label} ({primary.count} contracts, ~USD {primary.estimated_value_at_risk:,.2f} at risk)."
        )
    findings.append(
        f"Timeline shows {len(timeline.follow_ups_scheduled)} follow-ups and {len(timeline.escalations_due)} escalations due in-range."
    )
    findings.append(
        f"Open run pressure: {source_snapshot.open_runs_count} run(s) not yet resolved."
    )
    return _dedupe(findings)[:6]


def _build_open_actions(
    *,
    route_actions: PortfolioRouteActionsResponse,
    agent_runs: list[AgentPlanResponse],
) -> list[BriefingActionItem]:
    actions: list[BriefingActionItem] = []

    for action in route_actions.actions[:4]:
        actions.append(
            BriefingActionItem(
                title=action.action_summary or action.type.replace("_", " ").title(),
                owner_lane=action.owner_hint,
                priority=action.priority,
                due_date=None,
                linked_run_id=None,
                related_contract_ids=action.contract_ids[:6],
                reason=action.reason,
            )
        )

    for run in agent_runs:
        if run.status == "resolved":
            continue
        if not run.follow_up:
            continue
        primary_follow_up = run.follow_up[0]
        actions.append(
            BriefingActionItem(
                title=f"Advance run {run.run_id} ({run.status})",
                owner_lane=primary_follow_up.owner_lane,
                priority="high" if run.status == "escalation_pending" else "medium",
                due_date=primary_follow_up.next_follow_up_date,
                linked_run_id=run.run_id,
                related_contract_ids=[item.contract_id for item in run.contracts_in_scope][:6],
                reason=run.status_reason,
            )
        )
    return actions[:8]


def _build_upcoming_risks(*, timeline: TimelineOverviewResponse) -> list[BriefingRiskItem]:
    risk_items: list[BriefingRiskItem] = []
    for item in timeline.payments_at_risk[:5]:
        risk_items.append(
            BriefingRiskItem(
                title=item.title,
                date=item.date,
                urgency=item.urgency,
                amount=item.amount,
                customer_name=item.customer_name,
                linked_run_id=item.linked_run_id,
                reason=item.notes[0] if item.notes else None,
            )
        )
    for item in timeline.escalations_due[:4]:
        risk_items.append(
            BriefingRiskItem(
                title=item.title,
                date=item.date,
                urgency=item.urgency,
                amount=item.amount,
                customer_name=item.customer_name,
                linked_run_id=item.linked_run_id,
                reason=item.notes[0] if item.notes else None,
            )
        )
    return risk_items[:8]


def _build_delta(
    *,
    request: BriefingGenerateRequest,
    source_snapshot: BriefingSourceSnapshot,
    portfolio_summary: PortfolioDecisionSummaryResponse,
) -> _BriefingDelta:
    if not request.compare_to_previous:
        return _BriefingDelta(
            what_changed=["Compare-to-previous disabled for this briefing request."],
            previous_briefing_id=None,
            delta_summary=None,
            changed_risks_count=None,
            changed_runs_count=None,
        )

    key = (request.briefing_type, request.focus)
    with _BRIEFING_LOCK:
        previous = _PREVIOUS_BRIEFINGS.get(key)
    if previous is None:
        return _BriefingDelta(
            what_changed=["No prior briefing snapshot available for comparison yet."],
            previous_briefing_id=None,
            delta_summary="No prior snapshot available for deterministic delta comparison yet.",
            changed_risks_count=None,
            changed_runs_count=None,
        )

    delta_payments = source_snapshot.payments_at_risk_count - previous.source_snapshot.payments_at_risk_count
    delta_payment_value = source_snapshot.payments_at_risk_value - previous.source_snapshot.payments_at_risk_value
    delta_escalations = source_snapshot.escalations_due_count - previous.source_snapshot.escalations_due_count
    delta_open_runs = source_snapshot.open_runs_count - previous.source_snapshot.open_runs_count
    current_risks = source_snapshot.payments_at_risk_count + source_snapshot.escalations_due_count
    previous_risks = previous.source_snapshot.payments_at_risk_count + previous.source_snapshot.escalations_due_count
    changed_risks_count = current_risks - previous_risks
    changed_runs_count = delta_open_runs
    current_top_issue = portfolio_summary.grouped_issues[0].issue_code if portfolio_summary.grouped_issues else None

    changed = [
        f"Payments-at-risk events changed by {delta_payments:+d} (value delta USD {delta_payment_value:,.2f}).",
        f"Escalations due changed by {delta_escalations:+d}.",
        f"Open run count changed by {delta_open_runs:+d}.",
    ]
    if previous.top_grouped_issue != current_top_issue:
        changed.append(
            f"Primary grouped issue shifted from {previous.top_grouped_issue or 'none'} to {current_top_issue or 'none'}."
        )
    changed.append(f"Previous snapshot generated at {previous.generated_at}.")

    delta_summary = (
        f"Net risk events changed by {changed_risks_count:+d}; "
        f"open runs changed by {changed_runs_count:+d} versus briefing {previous.briefing_id}."
    )
    return _BriefingDelta(
        what_changed=changed,
        previous_briefing_id=previous.briefing_id,
        delta_summary=delta_summary,
        changed_risks_count=changed_risks_count,
        changed_runs_count=changed_runs_count,
    )


def _build_recommended_moves(
    *,
    founder_summary: FounderSummaryResponse,
    route_actions: PortfolioRouteActionsResponse,
    timeline: TimelineOverviewResponse,
    focus: BriefingFocus,
) -> list[str]:
    moves = [f"{move.title}: {move.detail}" for move in founder_summary.recommended_moves]

    if route_actions.actions:
        action = route_actions.actions[0]
        moves.append(
            f"Prioritize route action '{action.type}' ({action.priority}) for {action.contracts_affected} contract(s)."
        )
    if timeline.escalations_due:
        moves.append(
            f"Clear {min(3, len(timeline.escalations_due))} nearest escalation deadlines before next briefing cycle."
        )
    if focus == "cto":
        moves.append("Assign explicit technical owner per blocked contract and track closure in the next run cycle.")
    if focus == "ops":
        moves.append("Use bulk remediation runs to collapse repeated grouped issues into one owner-lane sprint.")

    return _dedupe(moves)[:6]


def _store_snapshot(
    *,
    briefing_id: str,
    briefing_type: BriefingType,
    focus: BriefingFocus,
    generated_at: str,
    headline: str,
    summary: str,
    source_snapshot: BriefingSourceSnapshot,
    portfolio_summary: PortfolioDecisionSummaryResponse,
) -> None:
    key = (briefing_type, focus)
    with _BRIEFING_LOCK:
        _PREVIOUS_BRIEFINGS[key] = _PreviousBriefingSnapshot(
            briefing_id=briefing_id,
            generated_at=generated_at,
            source_snapshot=source_snapshot,
            top_grouped_issue=portfolio_summary.grouped_issues[0].issue_code if portfolio_summary.grouped_issues else None,
        )
        _BRIEFING_HISTORY.insert(
            0,
            BriefingHistoryItem(
                briefing_id=briefing_id,
                briefing_type=briefing_type,
                focus=focus,
                created_at=generated_at,
                generated_at=generated_at,
                headline=headline,
                summary=summary,
                source_snapshot=source_snapshot,
            ),
        )


def list_briefing_history(*, limit: int = 50) -> list[BriefingHistoryItem]:
    effective_limit = max(1, min(limit, 200))
    with _BRIEFING_LOCK:
        return [item.model_copy(deep=True) for item in _BRIEFING_HISTORY[:effective_limit]]


def reset_briefing_history() -> None:
    with _BRIEFING_LOCK:
        _PREVIOUS_BRIEFINGS.clear()
        _BRIEFING_HISTORY.clear()


def _dedupe(values: list[str]) -> list[str]:
    deduped: list[str] = []
    for value in values:
        if value not in deduped:
            deduped.append(value)
    return deduped
