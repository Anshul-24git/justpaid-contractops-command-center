from __future__ import annotations

from app.schemas.analysis import ContractReadiness, DecisionBrief
from app.schemas.contract import ContractDetailResponse


def generate_decision_brief(contract: ContractDetailResponse, readiness: ContractReadiness) -> DecisionBrief:
    customer_name = contract.customer_name or "Unknown customer"
    title = contract.title or "Untitled contract"
    status_text = readiness.status.replace("_", " ")

    executive_summary = f"{title} for {customer_name} is {status_text} with {readiness.risk_level} risk."
    if readiness.blockers:
        executive_summary += f" Top issue: {readiness.blockers[0]}"
    elif readiness.warnings:
        executive_summary += f" Top issue: {readiness.warnings[0]}"
    else:
        executive_summary += " Top issue: none detected from available contract metadata."

    if readiness.status == "blocked":
        executive_summary += " Operational implication: hold billing automation until blockers are closed."
    elif readiness.status == "review_required":
        executive_summary += " Operational implication: route through targeted finance/ops cleanup before full automation."
    else:
        executive_summary += " Operational implication: billing can proceed while low-severity cleanup is tracked."

    key_points = _build_key_points(contract=contract, readiness=readiness)
    issues = _dedupe(readiness.blockers + readiness.warnings)[:5]
    risks = _build_risks(contract=contract, readiness=readiness)
    recommended_actions = _dedupe([_humanize_action(action) for action in readiness.recommended_actions])[:5]
    why_this_matters = _build_why_this_matters(contract=contract, readiness=readiness)

    return DecisionBrief(
        executive_summary=executive_summary,
        key_points=key_points,
        issues=issues,
        risks=risks,
        recommended_actions=recommended_actions,
        why_this_matters=why_this_matters,
    )


def _build_key_points(contract: ContractDetailResponse, readiness: ContractReadiness) -> list[str]:
    points = [
        (
            f"Readiness: {readiness.status.replace('_', ' ')} "
            f"(confidence {readiness.confidence_score:.2f}, risk {readiness.risk_level})."
        ),
        (
            f"Commercial baseline: {_format_amount(contract.contract_amount, contract.currency)}; "
            f"Payment terms: {contract.payment_terms or 'missing'}."
        ),
        (
            f"Lifecycle status: {contract.contract_status or 'missing'}; "
            f"start {contract.contract_start_date or 'missing'}."
        ),
        (
            f"Billing setup: invoice start {contract.invoice_start_date or 'missing'}, "
            f"invoice day {contract.preferred_invoice_day if contract.preferred_invoice_day is not None else 'missing'}."
        ),
        f"Renewal profile: {'evergreen' if contract.is_evergreen else 'fixed term'}.",
    ]
    if contract.contract_end_date:
        points.append(f"Current contract end date: {contract.contract_end_date}.")
    return points[:6]


def _build_risks(contract: ContractDetailResponse, readiness: ContractReadiness) -> list[str]:
    risks: list[str] = []
    payment_terms = (contract.payment_terms or "").lower().replace("_", " ")

    if "net 90" in payment_terms:
        risks.append("Long payment terms (net 90) increase cash-collection lag risk.")
    elif "net 60" in payment_terms:
        risks.append("Long payment terms (net 60) may delay expected cash realization.")

    if contract.contract_amount is None or contract.contract_amount <= 0:
        risks.append("Missing or zero contract amount weakens billing and forecasting certainty.")
    elif contract.contract_amount >= 250000:
        risks.append("High contract value increases impact of any readiness gaps.")

    if contract.is_evergreen:
        risks.append("Evergreen term requires active renewal monitoring to avoid silent rollovers.")

    if readiness.status == "blocked":
        risks.append("Billing should remain gated until blockers are resolved.")
    elif readiness.status == "review_required":
        risks.append("Finance and ops should close review items before automation routing.")

    if not risks:
        risks.append("No major commercial or operational risk signals detected in available fields.")
    return _dedupe(risks)[:5]


def _build_why_this_matters(contract: ContractDetailResponse, readiness: ContractReadiness) -> list[str]:
    statements = [
        "Aligns contract setup with billing execution before revenue is recognized.",
        "Reduces month-end billing exceptions and manual intervention load.",
    ]

    if readiness.status != "ready":
        statements.append("Resolving readiness gaps early improves predictability of invoice generation and collections.")
    if contract.payment_terms is None:
        statements.append("Explicit payment terms reduce dispute risk and improve DSO management.")
    if contract.contract_amount is None or contract.contract_amount <= 0:
        statements.append("Confirming contract value improves revenue planning accuracy.")

    return _dedupe(statements)[:5]


def _humanize_action(action: str) -> str:
    mapping = {
        "confirm_contract_status": "Confirm execution status before treating the contract as bill-ready.",
        "confirm_contract_amount": "Confirm and record contract amount for finance and billing workflows.",
        "confirm_contract_start_date": "Confirm contract start date to anchor activation and invoicing timelines.",
        "correct_contract_dates": "Correct contract start and end dates so lifecycle milestones are valid.",
        "set_invoice_start_date": "Set invoice start date before enabling scheduled billing.",
        "set_preferred_invoice_day": "Set preferred invoice day to stabilize invoice scheduling.",
        "define_payment_terms": "Define payment terms and align collections expectations.",
        "review_long_payment_terms": "Review long payment terms with finance for cash-flow impact.",
        "configure_billing_phases": "Configure billing phases or milestones to match contract structure.",
        "add_structured_plan_items": "Add plan items that reflect the contract billing model.",
        "strengthen_recurring_invoice_setup": "Complete recurring invoice configuration and cadence controls.",
        "set_renewal_monitoring": "Add renewal monitoring controls for evergreen governance.",
        "prioritize_high_value_review": "Prioritize this high-value contract in finance and ops review queues.",
        "queue_ops_review": "Run targeted ops cleanup before automation routing.",
        "create_finance_review_task": "Open a finance review task and clear blockers before billing.",
    }
    return mapping.get(action, action.replace("_", " ").capitalize())


def _format_amount(amount: float | None, currency: str | None) -> str:
    if amount is None:
        return "Missing"
    return f"{currency or 'USD'} {amount:,.2f}"


def _dedupe(values: list[str]) -> list[str]:
    deduped: list[str] = []
    for value in values:
        if value not in deduped:
            deduped.append(value)
    return deduped
