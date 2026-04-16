from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field

from app.schemas.analysis import (
    ContractReadiness,
    GroupedIssue,
    PortfolioDecisionSummaryResponse,
    PortfolioRouteActionsResponse,
    PortfolioSummary,
    PriorityContract,
    RouteAction,
)
from app.schemas.contract import ContractDetailResponse
from app.services.decision_engine import evaluate_contract_decision

MAX_GROUPED_ISSUES = 6
MAX_GROUP_CONTRACT_IDS = 12
MAX_ROUTE_ACTIONS = 4

ISSUE_CLUSTER_DEFINITIONS = {
    "billing_setup_incomplete": {
        "label": "Billing configuration needs refinement",
        "owner_hint": "ops",
        "codes": {
            "missing_billing_start_date",
            "missing_invoice_day",
            "recurring_contract_weak_invoice_config",
            "missing_structured_plan_items",
            "phase_billing_needs_configuration",
            "billing_suggests_structure_but_plan_missing",
        },
    },
    "contract_not_bill_ready": {
        "label": "Contracts are not yet ready for billing automation",
        "owner_hint": "ops",
        "codes": {
            "draft_contract_not_bill_ready",
            "missing_contract_status",
            "missing_contract_start_date",
            "start_date_after_end_date",
        },
    },
    "commercial_terms_incomplete": {
        "label": "Commercial terms require validation",
        "owner_hint": "finance",
        "codes": {
            "missing_payment_terms",
            "missing_or_zero_contract_amount",
        },
    },
    "collections_risk_long_terms": {
        "label": "Payment terms increase collection risk",
        "owner_hint": "finance",
        "codes": {"long_payment_terms"},
    },
    "renewal_oversight_needed": {
        "label": "Evergreen contracts need renewal oversight",
        "owner_hint": "ops",
        "codes": {"evergreen_without_monitoring_note"},
    },
    "high_value_contract_attention": {
        "label": "High-value contracts require priority review",
        "owner_hint": "finance",
        "codes": {"high_value_contract_priority"},
    },
}

ISSUE_TO_CLUSTER: dict[str, str] = {}
for cluster_code, definition in ISSUE_CLUSTER_DEFINITIONS.items():
    for issue_code in definition["codes"]:
        ISSUE_TO_CLUSTER[issue_code] = cluster_code


@dataclass
class _IssueClusterAccumulator:
    label: str = ""
    owner_hint: str = "ops"
    contract_ids: set[str] = field(default_factory=set)
    severity_rank: int = 1
    issue_codes: set[str] = field(default_factory=set)


@dataclass
class PortfolioContractEvaluation:
    contract: ContractDetailResponse
    readiness: ContractReadiness


@dataclass
class PortfolioComputation:
    summary: PortfolioSummary
    grouped_issues: list[GroupedIssue]
    top_priority_contracts: list[PriorityContract]
    summary_lines: list[str]
    evaluations: list[PortfolioContractEvaluation]


def compute_portfolio_contract_decisions(contracts: list[ContractDetailResponse]) -> PortfolioComputation:
    evaluations: list[PortfolioContractEvaluation] = []
    counts = PortfolioSummary(total_contracts=len(contracts))
    issue_clusters: dict[str, _IssueClusterAccumulator] = defaultdict(_IssueClusterAccumulator)

    for contract in contracts:
        readiness = evaluate_contract_decision(contract)
        evaluations.append(PortfolioContractEvaluation(contract=contract, readiness=readiness))
        _increment_status_counter(summary=counts, readiness_status=readiness.status)
        _accumulate_contract_issues(
            contract=contract,
            readiness=readiness,
            issue_clusters=issue_clusters,
        )

    evaluation_by_contract_id = {
        row.contract.uuid or "unknown": row
        for row in evaluations
    }
    grouped_issues = _build_grouped_issues(
        clusters=issue_clusters,
        evaluation_by_contract_id=evaluation_by_contract_id,
    )
    top_priority_contracts = _build_top_priority_contracts(evaluations=evaluations)
    summary_lines = _build_portfolio_summary_lines(
        summary=counts,
        grouped_issues=grouped_issues,
        evaluations=evaluations,
    )

    return PortfolioComputation(
        summary=counts,
        grouped_issues=grouped_issues[:MAX_GROUPED_ISSUES],
        top_priority_contracts=top_priority_contracts,
        summary_lines=summary_lines,
        evaluations=evaluations,
    )


def build_portfolio_decision_summary(contracts: list[ContractDetailResponse]) -> PortfolioDecisionSummaryResponse:
    computed = compute_portfolio_contract_decisions(contracts=contracts)
    return PortfolioDecisionSummaryResponse(
        portfolio=computed.summary,
        grouped_issues=computed.grouped_issues,
        top_priority_contracts=computed.top_priority_contracts,
        summary=computed.summary_lines,
    )


def build_portfolio_route_actions(contracts: list[ContractDetailResponse]) -> PortfolioRouteActionsResponse:
    computed = compute_portfolio_contract_decisions(contracts=contracts)
    actions: list[RouteAction] = []

    blocked_action = _build_blocked_contracts_action(computed)
    if blocked_action is not None:
        actions.append(blocked_action)

    actions.extend(_build_grouped_issue_actions(computed.grouped_issues))

    priority_action = _build_top_priority_contract_action(computed)
    if priority_action is not None:
        actions.append(priority_action)

    deduped_actions = _dedupe_actions(actions)[:MAX_ROUTE_ACTIONS]
    deduped_actions.sort(
        key=lambda action: (
            -_priority_rank(action.priority),
            -action.estimated_value_at_risk,
            -action.contracts_affected,
            action.type,
        )
    )
    normalized_actions = [
        action.model_copy(
            update={
                "route_action_id": _build_route_action_id(index, action),
                "owner_lane": action.owner_hint,
            }
        )
        for index, action in enumerate(deduped_actions)
    ]

    return PortfolioRouteActionsResponse(
        summary=computed.summary,
        grouped_issues=computed.grouped_issues,
        actions=normalized_actions,
    )


def _increment_status_counter(*, summary: PortfolioSummary, readiness_status: str) -> None:
    if readiness_status == "ready":
        summary.ready += 1
    elif readiness_status == "review_required":
        summary.review_required += 1
    else:
        summary.blocked += 1


def _accumulate_contract_issues(
    *,
    contract: ContractDetailResponse,
    readiness: ContractReadiness,
    issue_clusters: dict[str, _IssueClusterAccumulator],
) -> None:
    contract_id = contract.uuid or "unknown"
    for issue in readiness.issues:
        cluster_code = ISSUE_TO_CLUSTER.get(issue.issue_code, issue.issue_code)
        cluster = issue_clusters[cluster_code]
        if not cluster.label:
            cluster.label = _cluster_label(cluster_code=cluster_code, fallback_label=issue.label)
        cluster.owner_hint = _owner_hint_for_issue(cluster_code)
        cluster.contract_ids.add(contract_id)
        cluster.severity_rank = max(cluster.severity_rank, _severity_rank(issue.severity))
        cluster.issue_codes.add(issue.issue_code)


def _build_blocked_contracts_action(computed: PortfolioComputation) -> RouteAction | None:
    if computed.summary.blocked <= 0:
        return None

    blocked_value = sum(
        (row.contract.contract_amount or 0.0)
        for row in computed.evaluations
        if row.readiness.status == "blocked"
    )
    return RouteAction(
        type="notify_slack",
        priority="high",
        action_summary="Escalate blocked contracts for same-day finance and ops follow-up.",
        owner_hint="finance",
        contracts_affected=computed.summary.blocked,
        estimated_value_at_risk=round(blocked_value, 2),
        reason=f"{computed.summary.blocked} contracts are blocked due to bill-readiness issues.",
        issue_label="Blocked contracts",
        payload={"channel": "#contract-ops"},
    )


def _build_grouped_issue_actions(grouped_issues: list[GroupedIssue]) -> list[RouteAction]:
    actions: list[RouteAction] = []
    for grouped_issue in grouped_issues[:2]:
        if grouped_issue.count < 2:
            continue
        action_type = _action_type_for_grouped_issue(grouped_issue.issue_code)
        actions.append(
            RouteAction(
                type=action_type,
                priority="high" if grouped_issue.severity_rank >= 3 else "medium",
                action_summary=f"Run a batched remediation workflow for {grouped_issue.label.lower()}.",
                owner_hint=_owner_hint_for_issue(grouped_issue.issue_code),
                contracts_affected=grouped_issue.count,
                estimated_value_at_risk=grouped_issue.estimated_value_at_risk,
                reason=f"{grouped_issue.count} contracts are concentrated in '{grouped_issue.label.lower()}'.",
                issue_code=grouped_issue.issue_code,
                issue_label=grouped_issue.label,
                contract_ids=grouped_issue.contract_ids[:8],
                payload={"issue_label": grouped_issue.label},
            )
        )
    return actions


def _build_top_priority_contract_action(computed: PortfolioComputation) -> RouteAction | None:
    high_value_priority = next(
        (
            contract
            for contract in computed.top_priority_contracts
            if contract.status != "ready"
        ),
        None,
    )
    if high_value_priority is None:
        return None

    priority_value = _contract_value_by_id(computed.evaluations, high_value_priority.contract_id)
    return RouteAction(
        type="prioritize_contract_review",
        priority="high" if high_value_priority.status == "blocked" else "medium",
        action_summary="Assign immediate owner and close the top-risk contract gap.",
        owner_hint=_owner_hint_for_priority_review(
            risk_level=high_value_priority.risk_level,
            value=priority_value,
            status=high_value_priority.status,
        ),
        contracts_affected=1,
        estimated_value_at_risk=round(priority_value, 2),
        reason=f"Prioritize {high_value_priority.contract_id}: {high_value_priority.reason}",
        issue_label="Top priority contract",
        contract_ids=[high_value_priority.contract_id],
        payload={
            "contract_id": high_value_priority.contract_id,
            "customer_name": high_value_priority.customer_name,
            "status": high_value_priority.status,
            "risk_level": high_value_priority.risk_level,
        },
    )


def _build_grouped_issues(
    *,
    clusters: dict[str, _IssueClusterAccumulator],
    evaluation_by_contract_id: dict[str, PortfolioContractEvaluation],
) -> list[GroupedIssue]:
    grouped: list[GroupedIssue] = []
    for cluster_code, cluster in clusters.items():
        contract_ids = sorted(cluster.contract_ids)
        value_at_risk = sum(
            (evaluation_by_contract_id[contract_id].contract.contract_amount or 0.0)
            for contract_id in contract_ids
            if contract_id in evaluation_by_contract_id
            and evaluation_by_contract_id[contract_id].readiness.status != "ready"
        )
        grouped.append(
            GroupedIssue(
                issue_code=cluster_code,
                label=cluster.label or cluster_code.replace("_", " ").title(),
                count=len(contract_ids),
                estimated_value_at_risk=round(value_at_risk, 2),
                severity_rank=cluster.severity_rank,
                contract_ids=contract_ids[:MAX_GROUP_CONTRACT_IDS],
            )
        )

    grouped.sort(
        key=lambda item: (
            -_group_rank_score(item),
            -item.count,
            -item.estimated_value_at_risk,
            item.issue_code,
        )
    )
    return grouped


def _build_top_priority_contracts(
    *,
    evaluations: list[PortfolioContractEvaluation],
) -> list[PriorityContract]:
    sortable: list[tuple[int, int, float, float, PriorityContract]] = []
    for row in evaluations:
        contract = row.contract
        readiness = row.readiness
        reason = readiness.blockers[0] if readiness.blockers else (
            readiness.warnings[0] if readiness.warnings else "No immediate blocker."
        )
        priority_model = PriorityContract(
            contract_id=contract.uuid or "unknown",
            customer_name=contract.customer_name,
            status=readiness.status,
            risk_level=readiness.risk_level,
            reason=reason,
        )
        sortable.append(
            (
                _status_rank(readiness.status),
                _risk_rank(readiness.risk_level),
                contract.contract_amount or 0.0,
                1 - readiness.confidence_score,
                priority_model,
            )
        )

    sortable.sort(key=lambda item: (-item[0], -item[1], -item[2], -item[3], item[4].contract_id))
    return [item[4] for item in sortable[:5]]


def _build_portfolio_summary_lines(
    *,
    summary: PortfolioSummary,
    grouped_issues: list[GroupedIssue],
    evaluations: list[PortfolioContractEvaluation],
) -> list[str]:
    lines: list[str] = []
    if summary.total_contracts == 0:
        lines.append("No contracts were returned for portfolio readiness analysis.")
    elif summary.ready == 0:
        lines.append(
            "Most contracts are reviewable but not yet fully bill-ready "
            f"({summary.review_required} review required, {summary.blocked} blocked)."
        )
    else:
        lines.append(
            f"Portfolio readiness: {summary.ready} ready, {summary.review_required} review required, "
            f"and {summary.blocked} blocked out of {summary.total_contracts} contracts."
        )

    for grouped_issue in grouped_issues[:2]:
        lines.append(
            f"Primary theme: {grouped_issue.label} affects {grouped_issue.count} contracts "
            f"(~USD {grouped_issue.estimated_value_at_risk:,.2f} at risk)."
        )

    risky_value_by_customer: dict[str, float] = defaultdict(float)
    for row in evaluations:
        if row.readiness.status == "ready" and row.readiness.risk_level == "low":
            continue
        risky_value_by_customer[row.contract.customer_name or "Unknown customer"] += row.contract.contract_amount or 0.0

    if risky_value_by_customer:
        customer, value = max(risky_value_by_customer.items(), key=lambda item: item[1])
        if value > 0:
            lines.append(
                f"Largest concentration of at-risk value is tied to {customer} (~USD {value:,.2f})."
            )

    if summary.blocked == 0 and summary.review_required == 0:
        lines.append("No major readiness concentration detected; portfolio is largely bill-ready.")
    elif 0 < summary.blocked <= 5:
        lines.append("A small set of blocked contracts is driving the highest operational risk.")
    elif summary.blocked > 5:
        lines.append("Blocked contracts represent a material operational bottleneck that needs escalation.")
    if summary.review_required > summary.blocked:
        lines.append(
            "Most contracts are reviewable rather than blocked, so onboarding can continue with targeted cleanup."
        )

    return _dedupe(lines)


def _action_type_for_grouped_issue(issue_code: str) -> str:
    if issue_code in {"contract_not_bill_ready", "commercial_terms_incomplete"}:
        return "request_billing_review"
    return "create_review_batch"


def _build_route_action_id(index: int, action: RouteAction) -> str:
    issue_key = action.issue_code or "general"
    normalized = f"route_action_{index + 1}_{action.type}_{issue_key}"
    return normalized.replace("-", "_")


def _group_rank_score(issue: GroupedIssue) -> float:
    return (issue.count * 2.5) + (issue.severity_rank * 2.0) + min(issue.estimated_value_at_risk / 100000, 10)


def _cluster_label(*, cluster_code: str, fallback_label: str) -> str:
    definition = ISSUE_CLUSTER_DEFINITIONS.get(cluster_code)
    if definition:
        return str(definition["label"])
    return fallback_label


def resolve_issue_label(issue_code: str | None) -> str | None:
    if not issue_code:
        return None
    if issue_code in ISSUE_CLUSTER_DEFINITIONS:
        return str(ISSUE_CLUSTER_DEFINITIONS[issue_code]["label"])
    cluster_code = ISSUE_TO_CLUSTER.get(issue_code)
    if cluster_code:
        return str(ISSUE_CLUSTER_DEFINITIONS[cluster_code]["label"])
    return issue_code.replace("_", " ")


def resolve_issue_owner_hint(issue_code: str | None) -> str:
    if not issue_code:
        return "ops"
    if issue_code in ISSUE_CLUSTER_DEFINITIONS:
        return str(ISSUE_CLUSTER_DEFINITIONS[issue_code]["owner_hint"])
    cluster_code = ISSUE_TO_CLUSTER.get(issue_code)
    if cluster_code:
        return str(ISSUE_CLUSTER_DEFINITIONS[cluster_code]["owner_hint"])
    return "ops"


def _owner_hint_for_issue(issue_code: str) -> str:
    return resolve_issue_owner_hint(issue_code)


def _contract_value_by_id(
    evaluations: list[PortfolioContractEvaluation],
    contract_id: str,
) -> float:
    for row in evaluations:
        if (row.contract.uuid or "unknown") == contract_id:
            return row.contract.contract_amount or 0.0
    return 0.0


def _owner_hint_for_priority_review(*, risk_level: str, value: float, status: str) -> str:
    if risk_level == "high" and value >= 250000:
        return "founder"
    if status == "blocked" or value >= 100000:
        return "finance"
    return "ops"


def _dedupe_actions(actions: list[RouteAction]) -> list[RouteAction]:
    deduped: list[RouteAction] = []
    seen: set[tuple[str, str | None, str | None]] = set()
    for action in actions:
        key = (action.type, action.issue_code, action.owner_hint)
        if key in seen:
            continue
        seen.add(key)
        deduped.append(action)
    return deduped


def _status_rank(status: str) -> int:
    return {"ready": 1, "review_required": 2, "blocked": 3}.get(status, 1)


def _risk_rank(risk: str) -> int:
    return {"low": 1, "medium": 2, "high": 3}.get(risk, 1)


def _severity_rank(severity: str) -> int:
    return {"warning": 1, "review": 2, "blocker": 3}.get(severity, 1)


def _priority_rank(priority: str) -> int:
    return {"low": 1, "medium": 2, "high": 3}.get(priority, 1)


def _dedupe(values: list[str]) -> list[str]:
    deduped: list[str] = []
    for value in values:
        if value not in deduped:
            deduped.append(value)
    return deduped
