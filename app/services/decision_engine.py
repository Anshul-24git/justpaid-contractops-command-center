from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from typing import Any

from app.schemas.analysis import ContractReadiness, PrimaryAction, ReadinessIssue, RiskLevel
from app.schemas.contract import ContractDetailResponse

ACTIVE_CONTRACT_STATUSES = {"active", "accepted", "executed", "signed", "live"}
NOT_READY_STATUSES = {
    "draft",
    "pending",
    "in_review",
    "expired",
    "terminated",
    "cancelled",
    "inactive",
}
STRUCTURED_BILLING_HINTS = {"milestone", "phase", "deliverable", "implementation"}
RECURRING_HINTS = {"recurring", "monthly", "annual", "subscription", "retainer"}
PRICED_SERVICE_HINTS = {"service", "subscription", "license", "retainer", "platform", "support"}


@dataclass(frozen=True)
class _Issue:
    code: str
    label: str
    severity: str
    reason: str
    action: str | None
    weight: float


@dataclass(frozen=True)
class _PrimaryActionRule:
    title: str
    detail: str
    priority: str
    merge_key: str | None = None


@dataclass(frozen=True)
class _DecisionContext:
    contract: ContractDetailResponse
    contract_text: str
    status: str
    payment_terms_text: str
    payment_term_days: int | None
    amount: float | None
    recurring_like: bool
    status_known: bool
    amount_known: bool
    contract_start_known: bool
    invoice_start_known: bool
    invoice_day_known: bool
    payment_terms_known: bool
    plan_items_known: bool
    evergreen_known: bool


IssueAdder = Callable[[_Issue], None]


PRIMARY_ACTION_RULES: dict[str, _PrimaryActionRule] = {
    "confirm_contract_status": _PrimaryActionRule(
        title="Confirm contract status",
        detail="Validate the agreement lifecycle state before enabling automated billing.",
        priority="high",
    ),
    "confirm_contract_amount": _PrimaryActionRule(
        title="Confirm contract amount",
        detail="Ensure contract value is captured so forecasting and billing controls stay accurate.",
        priority="high",
    ),
    "confirm_contract_start_date": _PrimaryActionRule(
        title="Confirm contract start date",
        detail="Anchor activation timing so billing runs against the correct service window.",
        priority="medium",
    ),
    "correct_contract_dates": _PrimaryActionRule(
        title="Correct contract dates",
        detail="Resolve date conflicts to prevent invalid billing windows and lifecycle drift.",
        priority="high",
    ),
    "set_invoice_start_date": _PrimaryActionRule(
        title="Finalize billing schedule setup",
        detail="Set invoice start and cadence metadata so billing can run predictably.",
        priority="high",
        merge_key="billing_schedule_setup",
    ),
    "set_preferred_invoice_day": _PrimaryActionRule(
        title="Finalize billing schedule setup",
        detail="Set invoice start and cadence metadata so billing can run predictably.",
        priority="medium",
        merge_key="billing_schedule_setup",
    ),
    "strengthen_recurring_invoice_setup": _PrimaryActionRule(
        title="Finalize billing schedule setup",
        detail="Set invoice start and cadence metadata so billing can run predictably.",
        priority="medium",
        merge_key="billing_schedule_setup",
    ),
    "define_payment_terms": _PrimaryActionRule(
        title="Define payment terms",
        detail="Clarify payment terms to reduce disputes and improve collections predictability.",
        priority="medium",
    ),
    "review_long_payment_terms": _PrimaryActionRule(
        title="Review long payment terms",
        detail="Assess DSO impact and decide whether terms need commercial escalation.",
        priority="medium",
    ),
    "configure_billing_phases": _PrimaryActionRule(
        title="Complete billing structure setup",
        detail="Align phases and milestones with invoicing logic before automation.",
        priority="high",
        merge_key="billing_structure_setup",
    ),
    "add_structured_plan_items": _PrimaryActionRule(
        title="Complete billing structure setup",
        detail="Align phases and milestones with invoicing logic before automation.",
        priority="medium",
        merge_key="billing_structure_setup",
    ),
    "set_renewal_monitoring": _PrimaryActionRule(
        title="Set renewal monitoring",
        detail="Add renewal oversight to avoid unmanaged evergreen rollover risk.",
        priority="low",
    ),
    "prioritize_high_value_review": _PrimaryActionRule(
        title="Prioritize high-value contract review",
        detail="Escalate this contract in the queue because value concentration raises operational exposure.",
        priority="medium",
    ),
    "queue_ops_review": _PrimaryActionRule(
        title="Run operations readiness review",
        detail="Route remaining setup issues through an ops review checkpoint.",
        priority="medium",
    ),
    "create_finance_review_task": _PrimaryActionRule(
        title="Open finance review gate",
        detail="Require finance sign-off before the contract proceeds to billing automation.",
        priority="high",
    ),
}


def evaluate_contract_decision(contract: ContractDetailResponse) -> ContractReadiness:
    issues: list[_Issue] = []
    seen_codes: set[str] = set()

    def add_issue(issue: _Issue) -> None:
        if issue.code in seen_codes:
            return
        seen_codes.add(issue.code)
        issues.append(issue)

    context = _build_decision_context(contract)

    _evaluate_status_issues(context=context, add_issue=add_issue)
    _evaluate_amount_issues(context=context, add_issue=add_issue)
    _evaluate_contract_start_issues(context=context, add_issue=add_issue)
    _evaluate_date_range_issues(context=context, add_issue=add_issue)
    _evaluate_invoice_start_issues(context=context, add_issue=add_issue)
    _evaluate_invoice_day_issues(context=context, add_issue=add_issue)
    _evaluate_payment_terms_issues(context=context, add_issue=add_issue)
    _evaluate_structured_billing_issues(context=context, add_issue=add_issue)
    _evaluate_recurring_invoice_config_issues(context=context, add_issue=add_issue)
    _evaluate_evergreen_monitoring_issues(context=context, add_issue=add_issue)
    _evaluate_plan_structure_issues(context=context, add_issue=add_issue)
    _evaluate_high_value_priority_issue(context=context, add_issue=add_issue)

    return _build_readiness_response(issues=issues)


def _build_decision_context(contract: ContractDetailResponse) -> _DecisionContext:
    contract_text = _contract_text(contract)
    status = _normalize(contract.contract_status)
    payment_terms_text = _normalize(contract.payment_terms)
    return _DecisionContext(
        contract=contract,
        contract_text=contract_text,
        status=status,
        payment_terms_text=payment_terms_text,
        payment_term_days=_extract_payment_term_days(payment_terms_text),
        amount=contract.contract_amount,
        recurring_like=bool(contract.is_evergreen) or _contains_any(contract_text, RECURRING_HINTS),
        status_known=_field_known(contract, "contract_status"),
        amount_known=_field_known(contract, "contract_amount"),
        contract_start_known=_field_known(contract, "contract_start_date"),
        invoice_start_known=_field_known(contract, "invoice_start_date"),
        invoice_day_known=_field_known(contract, "preferred_invoice_day"),
        payment_terms_known=_field_known(contract, "payment_terms"),
        plan_items_known=_field_known(contract, "plan_items"),
        evergreen_known=_field_known(contract, "is_evergreen"),
    )


def _evaluate_status_issues(*, context: _DecisionContext, add_issue: IssueAdder) -> None:
    contract = context.contract
    if context.status:
        if context.status in NOT_READY_STATUSES:
            add_issue(
                _Issue(
                    code="draft_contract_not_bill_ready",
                    label="Contract status is not bill-ready",
                    severity="blocker",
                    reason=(
                        f"Contract status is '{contract.contract_status}', which should be activated "
                        "before billing orchestration."
                    ),
                    action="confirm_contract_status",
                    weight=3.0,
                )
            )
        elif context.status not in ACTIVE_CONTRACT_STATUSES:
            add_issue(
                _Issue(
                    code="draft_contract_not_bill_ready",
                    label="Contract status is not bill-ready",
                    severity="review",
                    reason=(
                        f"Contract status is '{contract.contract_status}', which should be activated "
                        "before billing orchestration."
                    ),
                    action="confirm_contract_status",
                    weight=2.0,
                )
            )
    elif context.status_known:
        add_issue(
            _Issue(
                code="missing_contract_status",
                label="Contract status is missing",
                severity="review",
                reason="Contract status is missing, so bill-readiness cannot be validated confidently.",
                action="confirm_contract_status",
                weight=1.5,
            )
        )


def _evaluate_amount_issues(*, context: _DecisionContext, add_issue: IssueAdder) -> None:
    if context.amount_known and (context.amount is None or context.amount <= 0):
        priced_signal = _implies_priced_service(
            contract_text=context.contract_text,
            plan_items=context.contract.plan_items,
        )
        add_issue(
            _Issue(
                code="missing_or_zero_contract_amount",
                label="Contract amount is missing or zero",
                severity="blocker" if context.status in NOT_READY_STATUSES and priced_signal else "review",
                reason=(
                    "Contract fields indicate priced services, but amount is missing or zero."
                    if priced_signal
                    else "Contract amount is missing or zero; finance impact needs confirmation."
                ),
                action="confirm_contract_amount",
                weight=2.5 if priced_signal else 1.5,
            )
        )


def _evaluate_contract_start_issues(*, context: _DecisionContext, add_issue: IssueAdder) -> None:
    if context.contract_start_known and not context.contract.contract_start_date:
        add_issue(
            _Issue(
                code="missing_contract_start_date",
                label="Contract start date is missing",
                severity="review",
                reason="Contract start date is missing, so activation timing remains ambiguous.",
                action="confirm_contract_start_date",
                weight=1.5,
            )
        )


def _evaluate_date_range_issues(*, context: _DecisionContext, add_issue: IssueAdder) -> None:
    start_date = _parse_iso_date(context.contract.contract_start_date)
    end_date = _parse_iso_date(context.contract.contract_end_date)
    if start_date and end_date and start_date > end_date:
        add_issue(
            _Issue(
                code="start_date_after_end_date",
                label="Contract date range is invalid",
                severity="blocker",
                reason="Contract start date is after contract end date.",
                action="correct_contract_dates",
                weight=3.0,
            )
        )


def _evaluate_invoice_start_issues(*, context: _DecisionContext, add_issue: IssueAdder) -> None:
    if context.invoice_start_known and not context.contract.invoice_start_date:
        add_issue(
            _Issue(
                code="missing_billing_start_date",
                label="Billing start date is missing",
                severity="blocker" if context.status in NOT_READY_STATUSES and context.recurring_like else "review",
                reason="Invoice start date is missing, so recurring billing cannot be scheduled reliably.",
                action="set_invoice_start_date",
                weight=2.0 if context.status in NOT_READY_STATUSES and context.recurring_like else 1.5,
            )
        )


def _evaluate_invoice_day_issues(*, context: _DecisionContext, add_issue: IssueAdder) -> None:
    if context.invoice_day_known and context.contract.preferred_invoice_day is None:
        add_issue(
            _Issue(
                code="missing_invoice_day",
                label="Preferred invoice day is missing",
                severity="warning",
                reason="Preferred invoice day is missing, which can cause manual billing cadence work.",
                action="set_preferred_invoice_day",
                weight=0.75,
            )
        )


def _evaluate_payment_terms_issues(*, context: _DecisionContext, add_issue: IssueAdder) -> None:
    if context.payment_terms_known and not context.payment_terms_text:
        add_issue(
            _Issue(
                code="missing_payment_terms",
                label="Payment terms are missing",
                severity="review",
                reason="Payment terms are missing, increasing dispute and collections ambiguity.",
                action="define_payment_terms",
                weight=1.25,
            )
        )
        return

    if context.payment_terms_known and context.payment_term_days is not None and context.payment_term_days >= 60:
        add_issue(
            _Issue(
                code="long_payment_terms",
                label="Payment terms are long",
                severity="review" if context.payment_term_days >= 90 else "warning",
                reason=f"Payment terms are net {context.payment_term_days}, which can delay cash collection.",
                action="review_long_payment_terms",
                weight=2.0 if context.payment_term_days >= 90 else 1.0,
            )
        )


def _evaluate_structured_billing_issues(*, context: _DecisionContext, add_issue: IssueAdder) -> None:
    structured_billing_hint = _contains_any(context.contract_text, STRUCTURED_BILLING_HINTS)
    if structured_billing_hint and context.plan_items_known and not context.contract.plan_items:
        add_issue(
            _Issue(
                code="missing_structured_plan_items",
                label="Structured billing has no configured phases",
                severity="blocker" if context.status in NOT_READY_STATUSES else "review",
                reason="Contract implies milestone or phase billing, but plan items are not configured.",
                action="configure_billing_phases",
                weight=2.0 if context.status in NOT_READY_STATUSES else 1.5,
            )
        )
        return

    if (
        structured_billing_hint
        and context.plan_items_known
        and not _plan_items_contain_keywords(context.contract.plan_items, STRUCTURED_BILLING_HINTS)
    ):
        add_issue(
            _Issue(
                code="phase_billing_needs_configuration",
                label="Milestone or phase billing needs stronger setup",
                severity="review",
                reason="Billing appears phase-based, but plan item metadata lacks phase structure.",
                action="configure_billing_phases",
                weight=1.75,
            )
        )


def _evaluate_recurring_invoice_config_issues(*, context: _DecisionContext, add_issue: IssueAdder) -> None:
    missing_invoice_start = context.invoice_start_known and not context.contract.invoice_start_date
    missing_invoice_day = context.invoice_day_known and context.contract.preferred_invoice_day is None
    recurring_config_gap = missing_invoice_start or missing_invoice_day
    if not (context.recurring_like and recurring_config_gap):
        return

    severity = "review" if (missing_invoice_start or context.status in NOT_READY_STATUSES) else "warning"
    reason = (
        "Recurring contract signal detected, but invoice scheduling metadata is incomplete."
        if severity == "review"
        else "Recurring billing setup can be tightened with invoice cadence metadata."
    )
    add_issue(
        _Issue(
            code="recurring_contract_weak_invoice_config",
            label="Recurring contract has weak invoice configuration",
            severity=severity,
            reason=reason,
            action="strengthen_recurring_invoice_setup",
            weight=1.5 if severity == "review" else 0.75,
        )
    )


def _evaluate_evergreen_monitoring_issues(*, context: _DecisionContext, add_issue: IssueAdder) -> None:
    if context.evergreen_known and context.contract.is_evergreen and not _mentions_renewal_monitoring(context.contract_text):
        add_issue(
            _Issue(
                code="evergreen_without_monitoring_note",
                label="Evergreen contract lacks renewal monitoring note",
                severity="warning",
                reason="Evergreen contract detected without explicit renewal monitoring context.",
                action="set_renewal_monitoring",
                weight=0.75,
            )
        )


def _evaluate_plan_structure_issues(*, context: _DecisionContext, add_issue: IssueAdder) -> None:
    if (
        context.plan_items_known
        and context.contract.plan_items == []
        and (_contains_any(context.contract_text, STRUCTURED_BILLING_HINTS) or context.recurring_like)
    ):
        add_issue(
            _Issue(
                code="billing_suggests_structure_but_plan_missing",
                label="Billing type suggests structured plan items",
                severity="review",
                reason="Billing signals suggest structured plan configuration, but plan items are empty.",
                action="add_structured_plan_items",
                weight=1.5,
            )
        )


def _evaluate_high_value_priority_issue(*, context: _DecisionContext, add_issue: IssueAdder) -> None:
    if context.amount_known and context.amount is not None and context.amount >= 250000:
        add_issue(
            _Issue(
                code="high_value_contract_priority",
                label="High-value contract should be prioritized",
                severity="warning",
                reason="High contract value increases downstream finance and ops impact if setup issues persist.",
                action="prioritize_high_value_review",
                weight=1.0,
            )
        )


def _build_readiness_response(*, issues: list[_Issue]) -> ContractReadiness:
    blockers = [issue.reason for issue in issues if issue.severity == "blocker"]
    review_warnings = [issue.reason for issue in issues if issue.severity in {"review", "warning"}]

    blocker_count = len([issue for issue in issues if issue.severity == "blocker"])
    review_count = len([issue for issue in issues if issue.severity == "review"])
    warning_count = len([issue for issue in issues if issue.severity == "warning"])

    status_out = _determine_readiness_status(
        blocker_count=blocker_count,
        review_count=review_count,
        warning_count=warning_count,
    )
    weighted_score = sum(issue.weight for issue in issues)
    risk_level = _determine_risk_level(
        weighted_score=weighted_score,
        blocker_count=blocker_count,
        review_count=review_count,
    )
    confidence_score = _compute_confidence_score(
        status=status_out,
        blocker_count=blocker_count,
        review_count=review_count,
        warning_count=warning_count,
    )

    recommended_actions = _dedupe(
        [issue.action for issue in issues if issue.action]
        + (["create_finance_review_task"] if status_out == "blocked" else [])
        + (["queue_ops_review"] if status_out == "review_required" else [])
    )
    primary_actions = _build_primary_actions(recommended_actions)
    readiness_rationale = _build_readiness_rationale(
        status=status_out,
        blocker_count=blocker_count,
        review_count=review_count,
        warning_count=warning_count,
        issues=issues,
    )
    confidence_drivers = _build_confidence_drivers(
        status=status_out,
        blocker_count=blocker_count,
        review_count=review_count,
        warning_count=warning_count,
        confidence_score=confidence_score,
    )
    risk_drivers = _build_risk_drivers(
        risk_level=risk_level,
        weighted_score=weighted_score,
        blocker_count=blocker_count,
        review_count=review_count,
        issues=issues,
    )

    return ContractReadiness(
        status=status_out,
        risk_level=risk_level,
        confidence_score=confidence_score,
        blockers=_dedupe(blockers),
        warnings=_dedupe(review_warnings),
        recommended_actions=recommended_actions,
        primary_actions=primary_actions,
        issue_codes=[issue.code for issue in issues],
        issues=[
            ReadinessIssue(
                issue_code=issue.code,
                label=issue.label,
                severity=issue.severity,
                reason=issue.reason,
            )
            for issue in issues
        ],
        readiness_rationale=readiness_rationale,
        confidence_drivers=confidence_drivers,
        risk_drivers=risk_drivers,
    )


def _determine_readiness_status(*, blocker_count: int, review_count: int, warning_count: int) -> str:
    if blocker_count >= 2:
        return "blocked"
    if blocker_count == 1 and review_count >= 2:
        return "blocked"
    if blocker_count == 1:
        return "review_required"
    if review_count >= 1:
        return "review_required"
    if warning_count >= 4:
        return "review_required"
    return "ready"


def _determine_risk_level(*, weighted_score: float, blocker_count: int, review_count: int) -> RiskLevel:
    if blocker_count >= 2 or weighted_score >= 9:
        return "high"
    if blocker_count >= 1 or review_count >= 2 or weighted_score >= 5:
        return "medium"
    return "low"


def _compute_confidence_score(
    *,
    status: str,
    blocker_count: int,
    review_count: int,
    warning_count: int,
) -> float:
    baseline, floor, ceiling = _confidence_baseline_bounds(status)

    penalty = (blocker_count * 0.1) + (review_count * 0.06) + (warning_count * 0.02)
    score = baseline - penalty
    if blocker_count == 0 and review_count == 0 and warning_count == 0:
        score += 0.04

    return round(min(max(score, floor), ceiling), 2)


def _build_readiness_rationale(
    *,
    status: str,
    blocker_count: int,
    review_count: int,
    warning_count: int,
    issues: list[_Issue],
) -> str:
    primary_issue = issues[0].label if issues else None

    if status == "blocked":
        if blocker_count >= 2:
            rationale = f"Blocked because {blocker_count} blocker issues were detected."
        elif blocker_count == 1 and review_count >= 2:
            rationale = (
                "Blocked because one blocker plus multiple review issues crossed the readiness threshold."
            )
        else:
            rationale = "Blocked because critical setup issues still need remediation."
    elif status == "review_required":
        if blocker_count == 1:
            rationale = "Review required because one blocker issue needs remediation before automation."
        elif review_count >= 1:
            rationale = f"Review required because {review_count} review-level issues remain unresolved."
        else:
            rationale = f"Review required because warning volume is elevated ({warning_count} warnings)."
    else:
        if warning_count:
            rationale = (
                f"Ready because no blocker or review issues were found; only {warning_count} warning-level items remain."
            )
        else:
            rationale = "Ready because no blocker, review, or warning issues were detected."

    if primary_issue:
        return f"{rationale} Primary driver: {primary_issue}."
    return rationale


def _build_confidence_drivers(
    *,
    status: str,
    blocker_count: int,
    review_count: int,
    warning_count: int,
    confidence_score: float,
) -> list[str]:
    baseline, floor, ceiling = _confidence_baseline_bounds(status)
    blocker_penalty = blocker_count * 0.1
    review_penalty = review_count * 0.06
    warning_penalty = warning_count * 0.02
    no_issue_bonus = 0.04 if blocker_count == 0 and review_count == 0 and warning_count == 0 else 0.0
    raw_score = baseline - blocker_penalty - review_penalty - warning_penalty + no_issue_bonus
    bounded_score = min(max(raw_score, floor), ceiling)

    drivers = [
        f"Status baseline ({status.replace('_', ' ')}) starts confidence at {baseline:.2f}.",
    ]
    if blocker_count:
        drivers.append(
            f"{blocker_count} blocker issues reduce confidence by {blocker_penalty:.2f}."
        )
    if review_count:
        drivers.append(
            f"{review_count} review issues reduce confidence by {review_penalty:.2f}."
        )
    if warning_count:
        drivers.append(
            f"{warning_count} warning issues reduce confidence by {warning_penalty:.2f}."
        )
    if no_issue_bonus:
        drivers.append("No issues triggered a +0.04 confidence bonus.")
    if bounded_score != raw_score:
        bound_label = "floor" if raw_score < floor else "ceiling"
        drivers.append(f"Score was bounded by the {bound_label} for this status ({bounded_score:.2f}).")
    drivers.append(f"Final confidence score: {confidence_score:.2f}.")
    return drivers


def _build_risk_drivers(
    *,
    risk_level: str,
    weighted_score: float,
    blocker_count: int,
    review_count: int,
    issues: list[_Issue],
) -> list[str]:
    drivers: list[str] = []

    if blocker_count >= 2:
        drivers.append(f"{blocker_count} blocker issues trigger the high-risk threshold.")
    elif blocker_count == 1:
        drivers.append("A blocker issue is present, which elevates risk to at least medium.")

    if review_count >= 2:
        drivers.append(f"{review_count} review issues add meaningful operational risk concentration.")
    elif review_count == 1:
        drivers.append("One review issue contributes moderate operational risk.")

    drivers.append(f"Weighted issue score is {weighted_score:.2f}.")
    if weighted_score >= 9:
        drivers.append("Weighted score exceeds the high-risk cutoff (9.00).")
    elif weighted_score >= 5:
        drivers.append("Weighted score exceeds the medium-risk cutoff (5.00).")

    top_weighted = sorted(issues, key=lambda issue: issue.weight, reverse=True)[:2]
    for issue in top_weighted:
        drivers.append(f"{issue.label}: {issue.reason}")

    if risk_level == "low":
        drivers.append("No blocker issues and limited review pressure keep business risk low.")
    return _dedupe(drivers)


def _confidence_baseline_bounds(status: str) -> tuple[float, float, float]:
    if status == "ready":
        return 0.9, 0.7, 0.99
    if status == "review_required":
        return 0.76, 0.45, 0.85
    return 0.58, 0.2, 0.7


def _parse_iso_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def _normalize(value: str | None) -> str:
    return (value or "").strip().lower()


def _extract_payment_term_days(payment_terms: str) -> int | None:
    if not payment_terms:
        return None
    clean = payment_terms.replace("_", " ").replace("-", " ")
    tokens = clean.split()
    for index, token in enumerate(tokens):
        if token != "net":
            continue
        if index + 1 >= len(tokens):
            continue
        try:
            return int(tokens[index + 1])
        except ValueError:
            continue
    return None


def _contains_any(text: str, keywords: set[str]) -> bool:
    return any(keyword in text for keyword in keywords)


def _contract_text(contract: ContractDetailResponse) -> str:
    chunks: list[str] = [
        contract.title or "",
        contract.contract_summary or "",
        contract.payment_terms or "",
        contract.contract_status or "",
    ]
    for item in contract.plan_items:
        if isinstance(item, dict):
            chunks.extend(str(value) for value in item.values())
    return " ".join(chunks).lower()


def _plan_items_contain_keywords(plan_items: list[dict[str, Any]], keywords: set[str]) -> bool:
    for item in plan_items:
        if not isinstance(item, dict):
            continue
        candidate = " ".join(str(value) for value in item.values()).lower()
        if _contains_any(candidate, keywords):
            return True
    return False


def _implies_priced_service(*, contract_text: str, plan_items: list[dict[str, Any]]) -> bool:
    if _contains_any(contract_text, PRICED_SERVICE_HINTS):
        return True
    return bool(plan_items)


def _mentions_renewal_monitoring(contract_text: str) -> bool:
    return any(keyword in contract_text for keyword in ("renewal monitor", "renewal tracking", "renewal watch"))


def _build_primary_actions(recommended_actions: list[str]) -> list[PrimaryAction]:
    action_codes = [code for code in recommended_actions if code]
    if len(action_codes) > 1:
        action_codes = [code for code in action_codes if code != "queue_ops_review"]

    grouped: dict[str, dict[str, Any]] = {}
    for index, action_code in enumerate(action_codes):
        rule = PRIMARY_ACTION_RULES.get(
            action_code,
            _PrimaryActionRule(
                title=action_code.replace("_", " ").capitalize(),
                detail="Execute this readiness step before billing automation.",
                priority="medium",
            ),
        )
        group_key = rule.merge_key or action_code
        existing = grouped.get(group_key)
        candidate = {
            "action_code": action_code,
            "title": rule.title,
            "detail": rule.detail,
            "priority": rule.priority,
            "order": index,
        }
        if existing is None:
            grouped[group_key] = candidate
            continue
        if _priority_rank(rule.priority) > _priority_rank(str(existing["priority"])):
            existing["action_code"] = action_code
            existing["priority"] = rule.priority
        existing["order"] = min(int(existing["order"]), index)

    ranked = sorted(
        grouped.values(),
        key=lambda item: (-_priority_rank(str(item["priority"])), int(item["order"])),
    )
    return [
        PrimaryAction(
            action_code=str(item["action_code"]),
            title=str(item["title"]),
            detail=str(item["detail"]),
            priority=str(item["priority"]),
        )
        for item in ranked[:5]
    ]


def _priority_rank(priority: str) -> int:
    return {"low": 1, "medium": 2, "high": 3}.get(priority, 1)


def _dedupe(values: list[str | None]) -> list[str]:
    deduped: list[str] = []
    for value in values:
        if not value:
            continue
        if value not in deduped:
            deduped.append(value)
    return deduped


def _field_known(contract: ContractDetailResponse, field_name: str) -> bool:
    if contract.field_presence:
        return contract.field_presence.get(field_name, True)
    return True
