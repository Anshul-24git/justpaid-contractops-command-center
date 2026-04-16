from __future__ import annotations

from app.schemas.analysis import (
    ContractRevenueConfidence,
    FounderRecommendedMove,
    FounderRevenueView,
    FounderSummaryResponse,
    FounderTopContract,
    GroupedIssue,
    PriorityContract,
)
from app.schemas.contract import ContractDetailResponse
from app.schemas.invoice import InvoiceSummary
from app.services.portfolio_decision import compute_portfolio_contract_decisions
from app.services.revenue_confidence import build_revenue_confidence


def build_founder_summary(
    *,
    contracts: list[ContractDetailResponse],
    invoices: list[InvoiceSummary],
    mrr_payload: object,
) -> FounderSummaryResponse:
    portfolio = compute_portfolio_contract_decisions(contracts=contracts)
    revenue = build_revenue_confidence(
        contracts=contracts,
        invoices=invoices,
        mrr_payload=mrr_payload,
    )

    estimated_revenue_at_risk = _estimate_revenue_at_risk(revenue_rows=revenue.contracts)

    headline, subheadline = _build_headlines(
        total_contracts=portfolio.summary.total_contracts,
        ready=portfolio.summary.ready,
        review_required=portfolio.summary.review_required,
        blocked=portfolio.summary.blocked,
    )

    top_findings = _build_top_findings(
        ready=portfolio.summary.ready,
        review_required=portfolio.summary.review_required,
        blocked=portfolio.summary.blocked,
        grouped_issue_labels=[item.label for item in portfolio.grouped_issues[:2]],
        estimated_revenue_at_risk=estimated_revenue_at_risk,
    )

    recommended_moves = _build_recommended_moves(
        blocked=portfolio.summary.blocked,
        review_required=portfolio.summary.review_required,
        grouped_issues=portfolio.grouped_issues,
        estimated_revenue_at_risk=estimated_revenue_at_risk,
    )

    return FounderSummaryResponse(
        headline=headline,
        subheadline=subheadline,
        portfolio_health=portfolio.summary,
        revenue_view=FounderRevenueView(
            total_contracted_revenue=revenue.total_contracted_revenue,
            high_confidence_revenue=revenue.high_confidence_revenue,
            medium_confidence_revenue=revenue.medium_confidence_revenue,
            low_confidence_revenue=revenue.low_confidence_revenue,
            estimated_revenue_at_risk=estimated_revenue_at_risk,
        ),
        top_findings=top_findings,
        recommended_moves=recommended_moves,
        top_contracts=_build_top_contracts(portfolio.top_priority_contracts),
    )


def _estimate_revenue_at_risk(*, revenue_rows: list[ContractRevenueConfidence]) -> float:
    return round(
        sum(
            row.amount
            for row in revenue_rows
            if row.readiness_status != "ready" or row.confidence_bucket in {"medium", "low"}
        ),
        2,
    )


def _build_top_contracts(priority_contracts: list[PriorityContract]) -> list[FounderTopContract]:
    return [
        FounderTopContract(
            contract_id=item.contract_id,
            customer_name=item.customer_name,
            status=item.status,
            risk_level=item.risk_level,
            reason=item.reason,
        )
        for item in priority_contracts[:3]
    ]


def _build_headlines(*, total_contracts: int, ready: int, review_required: int, blocked: int) -> tuple[str, str]:
    if total_contracts == 0:
        return (
            "No contracts are currently available for portfolio review.",
            "Upload or sync contracts to generate a founder-level operating view.",
        )
    if blocked > 0:
        return (
            f"{blocked} contracts are currently blocking full billing automation.",
            f"{review_required} additional contracts are reviewable and can move forward with targeted cleanup.",
        )
    if review_required > 0:
        return (
            "Portfolio is operationally stable with targeted cleanup items.",
            f"{ready} contracts are ready now, while {review_required} need limited review before automation.",
        )
    return (
        "Portfolio is broadly bill-ready.",
        f"All {ready} contracts are positioned for automated billing execution.",
    )


def _build_top_findings(
    *,
    ready: int,
    review_required: int,
    blocked: int,
    grouped_issue_labels: list[str],
    estimated_revenue_at_risk: float,
) -> list[str]:
    findings = [
        f"Current mix: {ready} ready, {review_required} review required, {blocked} blocked.",
    ]
    for label in grouped_issue_labels:
        findings.append(f"Top operational theme: {label}.")
    if estimated_revenue_at_risk > 0:
        findings.append(f"Estimated revenue at risk is approximately USD {estimated_revenue_at_risk:,.2f}.")
    return findings[:3]


def _build_recommended_moves(
    *,
    blocked: int,
    review_required: int,
    grouped_issues: list[GroupedIssue],
    estimated_revenue_at_risk: float,
) -> list[FounderRecommendedMove]:
    moves: list[FounderRecommendedMove] = []

    if blocked > 0:
        moves.append(
            FounderRecommendedMove(
                title="Triage blocked contracts first",
                detail=f"Resolve blockers on {blocked} contracts to reduce immediate execution risk.",
                priority="high",
                owner_hint="finance",
                owner_lane="finance",
            )
        )

    if grouped_issues:
        primary_issue = grouped_issues[0]
        moves.append(
            FounderRecommendedMove(
                title="Run one focused ops remediation batch",
                detail=(
                    f"Address '{primary_issue.label.lower()}' across {primary_issue.count} contracts "
                    "in a single coordinated sprint."
                ),
                priority="medium",
                owner_hint="ops",
                owner_lane="ops",
            )
        )

    if review_required > 0 or estimated_revenue_at_risk > 0:
        moves.append(
            FounderRecommendedMove(
                title="Create a weekly leadership risk review",
                detail=(
                    "Review top at-risk contracts weekly until revenue-at-risk trend improves."
                ),
                priority="medium" if blocked > 0 else "low",
                owner_hint="leadership",
                owner_lane="leadership",
            )
        )

    return _dedupe_moves_by_title(moves)[:3]


def _dedupe_moves_by_title(moves: list[FounderRecommendedMove]) -> list[FounderRecommendedMove]:
    deduped: list[FounderRecommendedMove] = []
    seen_titles: set[str] = set()
    for move in moves:
        if move.title in seen_titles:
            continue
        seen_titles.add(move.title)
        deduped.append(move)
    return deduped
