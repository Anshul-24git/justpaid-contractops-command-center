from __future__ import annotations

from app.schemas.analysis import (
    ActionBatchPreviewRequest,
    ActionPreviewRequest,
    ActionPreviewResponse,
    ExecutionMode,
)
from app.services.portfolio_decision import resolve_issue_label, resolve_issue_owner_hint

EXECUTION_MODE_BY_ACTION: dict[str, ExecutionMode] = {
    "notify_slack": "auto",
    "request_billing_review": "approval_required",
    "create_review_batch": "approval_required",
    "prioritize_contract_review": "manual_review",
    "confirm_contract_status": "manual_review",
    "set_preferred_invoice_day": "approval_required",
    "strengthen_recurring_invoice_setup": "approval_required",
    "set_renewal_monitoring": "approval_required",
    "create_finance_review_task": "approval_required",
}

OWNER_HINT_BY_ACTION: dict[str, str] = {
    "notify_slack": "finance",
    "request_billing_review": "finance",
    "create_review_batch": "ops",
    "prioritize_contract_review": "finance",
    "confirm_contract_status": "ops",
    "set_preferred_invoice_day": "billing_admin",
    "strengthen_recurring_invoice_setup": "billing_admin",
    "set_renewal_monitoring": "ops",
    "create_finance_review_task": "finance",
}

SYSTEMS_TOUCHED_BY_ACTION: dict[str, list[str]] = {
    "notify_slack": ["OpenClaw", "Slack"],
    "request_billing_review": ["JustPaid", "Finance Review Queue", "OpenClaw"],
    "create_review_batch": ["JustPaid", "OpenClaw"],
    "prioritize_contract_review": ["JustPaid", "OpenClaw"],
    "confirm_contract_status": ["JustPaid", "OpenClaw"],
    "set_preferred_invoice_day": ["JustPaid", "OpenClaw"],
    "strengthen_recurring_invoice_setup": ["JustPaid", "OpenClaw"],
    "set_renewal_monitoring": ["JustPaid", "OpenClaw"],
    "create_finance_review_task": ["Finance Review Queue", "OpenClaw"],
}

REMEDIATION_STYLE_ACTIONS = {
    "confirm_contract_status",
    "set_preferred_invoice_day",
    "strengthen_recurring_invoice_setup",
    "set_renewal_monitoring",
    "request_billing_review",
    "create_review_batch",
    "prioritize_contract_review",
}


def build_action_preview(request: ActionPreviewRequest) -> ActionPreviewResponse:
    contract_ids = [request.contract_id] if request.contract_id else []
    return _build_preview_response(
        action_type=request.action_type,
        contract_ids=contract_ids,
        issue_code=request.issue_code,
    )


def build_batch_action_preview(request: ActionBatchPreviewRequest) -> ActionPreviewResponse:
    contract_ids = [contract_id for contract_id in request.contract_ids if contract_id]
    return _build_preview_response(
        action_type=request.action_type,
        contract_ids=contract_ids,
        issue_code=request.issue_code,
    )


def _build_preview_response(
    *,
    action_type: str,
    contract_ids: list[str],
    issue_code: str | None,
) -> ActionPreviewResponse:
    execution_mode = EXECUTION_MODE_BY_ACTION.get(action_type, "manual_review")
    issue_label = resolve_issue_label(issue_code)
    contracts_affected = len(contract_ids) if contract_ids else 1
    owner_hint = _owner_hint(action_type=action_type, issue_code=issue_code)
    owner_lane = owner_hint
    reason = _build_reason(
        action_type=action_type,
        issue_label=issue_label,
        contracts_affected=contracts_affected,
    )

    justpaid_writeback_supported = False

    orchestration_payload = {
        "action_type": action_type,
        "execution_mode": execution_mode,
        "owner_hint": owner_hint,
        "owner_lane": owner_lane,
        "contract_ids": contract_ids,
        "issue_code": issue_code,
        "issue_label": issue_label,
        "approval_required": execution_mode != "auto",
        "systems_touched": _systems_touched(action_type),
    }

    execution_notes = [
        "This action is workflow-ready for OpenClaw routing.",
    ]
    if action_type in REMEDIATION_STYLE_ACTIONS:
        execution_notes.append(
            "Direct JustPaid write-back is not enabled for this action because reviewed API coverage is "
            "stronger for create flows than contract remediation mutations."
        )
    if execution_mode == "manual_review":
        execution_notes.append("Human triage is required before orchestration should proceed.")
    elif execution_mode == "approval_required":
        execution_notes.append("Route through approval before execution.")
    else:
        execution_notes.append("This action can be routed automatically.")

    return ActionPreviewResponse(
        action_type=action_type,
        execution_mode=execution_mode,
        owner_hint=owner_hint,
        owner_lane=owner_lane,
        contracts_affected=contracts_affected,
        issue_code=issue_code,
        issue_label=issue_label,
        reason=reason,
        systems_touched=_systems_touched(action_type),
        justpaid_writeback_supported=justpaid_writeback_supported,
        orchestration_payload=orchestration_payload,
        execution_notes=execution_notes,
    )


def _owner_hint(*, action_type: str, issue_code: str | None) -> str:
    if issue_code:
        return resolve_issue_owner_hint(issue_code)
    return OWNER_HINT_BY_ACTION.get(action_type, "ops")


def _systems_touched(action_type: str) -> list[str]:
    return SYSTEMS_TOUCHED_BY_ACTION.get(action_type, ["OpenClaw"])


def _build_reason(*, action_type: str, issue_label: str | None, contracts_affected: int) -> str:
    if action_type == "create_review_batch":
        if issue_label:
            return (
                f"These contracts share '{issue_label.lower()}' and should be remediated together."
            )
        return "These contracts share a common issue cluster and should be remediated together."
    if action_type == "request_billing_review":
        if issue_label:
            return f"Billing review is recommended to resolve '{issue_label.lower()}'."
        return "Billing review is recommended before automation routing."
    if action_type == "notify_slack":
        return "This alert should be broadcast immediately to the contract ops channel."
    if action_type == "prioritize_contract_review":
        return "This contract needs manual priority triage before automated execution."
    if contracts_affected > 1:
        return "This action should run as a coordinated batch."
    return "This action can be prepared as a single-contract workflow step."
