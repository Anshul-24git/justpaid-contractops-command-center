from __future__ import annotations

from collections import Counter
import logging
from dataclasses import dataclass
from typing import Any

from app.clients.slack import SlackWebClient
from app.core.config import Settings
from app.schemas.agent import AgentCommunicationAction, AgentPlanResponse
from app.schemas.communications import (
    SlackCommunicationResponse,
    SlackPreviewRequest,
    SlackSendRequest,
)
from app.services.agent_runs import get_agent_run

logger = logging.getLogger(__name__)
_UNCONFIGURED_CHANNEL = "<not_configured>"


class SlackCommunicationError(Exception):
    def __init__(self, *, status_code: int, detail: str) -> None:
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


@dataclass
class _ResolvedSlackMessage:
    audience: str
    message_text: str
    source_run_id: str | None
    source_communication_index: int | None


async def preview_slack_communication(
    *,
    request: SlackPreviewRequest,
    settings: Settings,
) -> SlackCommunicationResponse:
    resolved = _resolve_message(
        run_id=request.run_id,
        communication_index=request.communication_index,
        message_text=request.message_text,
        audience=request.audience,
        purpose=request.purpose,
    )
    target_channel, target_notes = _resolve_target(
        target_channel=request.target_channel,
        target_dm=request.target_dm,
        settings=settings,
    )
    delivery_stage = "staged_for_send" if request.stage_for_send else "draft_only"
    notes = [
        "Preview route is deterministic and does not call Slack.",
        *target_notes,
    ]
    if request.stage_for_send:
        notes.append("Message is staged for operator send confirmation.")

    return SlackCommunicationResponse(
        delivery_stage=delivery_stage,
        channel=target_channel or _UNCONFIGURED_CHANNEL,
        audience=resolved.audience,
        message_text=resolved.message_text,
        send_attempted=False,
        send_succeeded=False,
        provider_response_summary="Draft prepared; no Slack send attempted.",
        source_run_id=resolved.source_run_id,
        source_communication_index=resolved.source_communication_index,
        notes=notes,
    )


async def send_slack_communication(
    *,
    request: SlackSendRequest,
    settings: Settings,
) -> SlackCommunicationResponse:
    resolved = _resolve_message(
        run_id=request.run_id,
        communication_index=request.communication_index,
        message_text=request.message_text,
        audience=request.audience,
        purpose=request.purpose,
    )
    target_channel, target_notes = _resolve_target(
        target_channel=request.target_channel,
        target_dm=request.target_dm,
        settings=settings,
    )
    notes = ["Send route can attempt real Slack delivery when configuration is present.", *target_notes]

    if not settings.slack_bot_token:
        notes.append("SLACK_BOT_TOKEN is not configured; message remains staged.")
        return SlackCommunicationResponse(
            delivery_stage="staged_for_send",
            channel=target_channel or _UNCONFIGURED_CHANNEL,
            audience=resolved.audience,
            message_text=resolved.message_text,
            send_attempted=False,
            send_succeeded=False,
            provider_response_summary="SLACK_BOT_TOKEN missing; message staged without send attempt.",
            source_run_id=resolved.source_run_id,
            source_communication_index=resolved.source_communication_index,
            notes=notes,
        )

    if not target_channel:
        notes.append("No Slack target configured. Set target_channel, target_dm, or SLACK_DEFAULT_CHANNEL.")
        return SlackCommunicationResponse(
            delivery_stage="staged_for_send",
            channel=_UNCONFIGURED_CHANNEL,
            audience=resolved.audience,
            message_text=resolved.message_text,
            send_attempted=False,
            send_succeeded=False,
            provider_response_summary="Slack target missing; message staged without send attempt.",
            source_run_id=resolved.source_run_id,
            source_communication_index=resolved.source_communication_index,
            notes=notes,
        )

    try:
        logger.info(
            "Attempting Slack send target=%s source_run_id=%s payload=%s",
            target_channel,
            resolved.source_run_id,
            {"audience": resolved.audience, "message_text": resolved.message_text},
        )
        provider_response = await _send_to_slack(
            settings=settings,
            channel=target_channel,
            message_text=resolved.message_text,
        )
        logger.info(
            "Slack send response target=%s status_code=%s ok=%s body=%s",
            target_channel,
            provider_response.get("status_code"),
            provider_response.get("ok"),
            provider_response.get("body"),
        )
    except Exception as exc:
        logger.warning(
            "Slack send failed target=%s source_run_id=%s: %s",
            target_channel,
            resolved.source_run_id,
            exc,
            exc_info=True,
        )
        notes.append("slack_send_failed_fallback")
        return SlackCommunicationResponse(
            delivery_stage="staged_for_send",
            channel=target_channel,
            audience=resolved.audience,
            message_text=resolved.message_text,
            send_attempted=True,
            send_succeeded=False,
            provider_response_summary=f"Slack send failed ({type(exc).__name__}); message remains staged.",
            source_run_id=resolved.source_run_id,
            source_communication_index=resolved.source_communication_index,
            notes=notes,
        )

    if provider_response.get("ok"):
        notes.append("Slack API accepted the message delivery request.")
        return SlackCommunicationResponse(
            delivery_stage="send_attempted",
            channel=target_channel,
            audience=resolved.audience,
            message_text=resolved.message_text,
            send_attempted=True,
            send_succeeded=True,
            provider_response_summary="Slack API accepted message delivery request.",
            provider_response=provider_response,
            source_run_id=resolved.source_run_id,
            source_communication_index=resolved.source_communication_index,
            notes=notes,
        )

    notes.append("slack_send_failed_fallback")
    return SlackCommunicationResponse(
        delivery_stage="staged_for_send",
        channel=target_channel,
        audience=resolved.audience,
        message_text=resolved.message_text,
        send_attempted=True,
        send_succeeded=False,
        provider_response_summary=(
            f"Slack API returned non-success status ({provider_response.get('status_code')}); "
            "message remains staged."
        ),
        provider_response=provider_response,
        source_run_id=resolved.source_run_id,
        source_communication_index=resolved.source_communication_index,
        notes=notes,
    )


async def _send_to_slack(*, settings: Settings, channel: str, message_text: str) -> dict[str, Any]:
    async with SlackWebClient(
        token=settings.slack_bot_token,
        timeout_seconds=settings.slack_timeout_seconds,
    ) as client:
        return await client.post_message(channel=channel, text=message_text)


def _resolve_message(
    *,
    run_id: str | None,
    communication_index: int | None,
    message_text: str | None,
    audience: str | None,
    purpose: str | None,
) -> _ResolvedSlackMessage:
    _ = purpose

    selected_action: AgentCommunicationAction | None = None
    selected_index: int | None = None
    source_run_id: str | None = None
    run: AgentPlanResponse | None = None
    if run_id:
        run = get_agent_run(run_id.strip())
        if run is None:
            raise SlackCommunicationError(status_code=404, detail=f"Agent run '{run_id}' was not found.")
        source_run_id = run.run_id
        selected_action, selected_index = _select_slack_action(
            actions=run.communication_actions,
            communication_index=communication_index,
        )

    resolved_message = _clean_text(message_text)
    founder_digest_from_run = ""
    if selected_action and run is not None:
        founder_digest_from_run = _build_founder_readable_message(run=run, selected_action=selected_action)
        if _should_use_run_digest(
            provided_message=resolved_message,
            selected_action=selected_action,
        ):
            resolved_message = founder_digest_from_run
    if not resolved_message and founder_digest_from_run:
        resolved_message = founder_digest_from_run
    if not resolved_message and selected_action:
        resolved_message = selected_action.draft.strip()
    if not resolved_message:
        raise SlackCommunicationError(
            status_code=400,
            detail="No Slack message text available. Provide message_text or a run_id with a slack_internal draft.",
        )

    resolved_audience = _clean_text(audience) or (
        selected_action.audience if selected_action else "internal_implementation_team"
    )
    return _ResolvedSlackMessage(
        audience=resolved_audience,
        message_text=resolved_message,
        source_run_id=source_run_id,
        source_communication_index=selected_index,
    )


def _should_use_run_digest(
    *,
    provided_message: str,
    selected_action: AgentCommunicationAction,
) -> bool:
    if not provided_message:
        return True
    selected_draft = selected_action.draft.strip()
    if selected_draft and _normalize_text_for_compare(provided_message) == _normalize_text_for_compare(selected_draft):
        return True
    return _looks_like_legacy_implementationos_draft(provided_message)


def _looks_like_legacy_implementationos_draft(value: str) -> bool:
    normalized = _normalize_text_for_compare(value).lower()
    if not normalized:
        return False
    legacy_markers = (
        "[implementationos]",
        "follow-through plan for",
        "primary issue:",
        "owner lane:",
        "openclaw action proposal:",
    )
    return any(marker in normalized for marker in legacy_markers)


def _normalize_text_for_compare(value: str) -> str:
    return " ".join(value.split()).strip()


def _select_slack_action(
    *,
    actions: list[AgentCommunicationAction],
    communication_index: int | None,
) -> tuple[AgentCommunicationAction | None, int | None]:
    if not actions:
        return None, None

    if communication_index is not None:
        if communication_index >= len(actions):
            raise SlackCommunicationError(
                status_code=400,
                detail=(
                    f"communication_index {communication_index} is out of range for "
                    f"{len(actions)} communication action(s)."
                ),
            )
        selected = actions[communication_index]
        if selected.channel != "slack_internal":
            raise SlackCommunicationError(
                status_code=400,
                detail="Selected communication action is not 'slack_internal'.",
            )
        return selected, communication_index

    for idx, action in enumerate(actions):
        if action.channel == "slack_internal":
            return action, idx
    return None, None


def _build_founder_readable_message(
    *,
    run: AgentPlanResponse,
    selected_action: AgentCommunicationAction,
) -> str:
    customer_names = [item.customer_name.strip() for item in run.contracts_in_scope if item.customer_name]
    unique_customers = _dedupe_preserve_order(customer_names)
    customer_scope = ", ".join(unique_customers[:3]) if unique_customers else "selected portfolio customers"
    contract_count = max(1, len(run.contracts_in_scope))
    status_counter: Counter[str] = Counter()
    total_value = 0.0
    contract_labels: list[str] = []
    for contract in run.contracts_in_scope[:4]:
        status = (contract.readiness_status or "unknown").replace("_", " ").strip()
        status_counter[status] += 1
        amount = contract.contract_amount or 0.0
        if amount > 0:
            total_value += amount
        if contract.customer_name:
            contract_labels.append(f"{contract.customer_name} ({status})")
        else:
            contract_labels.append(f"Unnamed customer ({status})")

    blocked_names = [
        (contract.customer_name or "Unnamed customer")
        for contract in run.contracts_in_scope
        if contract.readiness_status == "blocked"
    ]
    review_names = [
        (contract.customer_name or "Unnamed customer")
        for contract in run.contracts_in_scope
        if contract.readiness_status == "review_required"
    ]
    ready_count = status_counter.get("ready", 0)
    value_line = _value_line_for_digest(total_value=total_value, blocked_count=len(blocked_names), review_count=len(review_names))
    contracts_affected = ", ".join(contract_labels) if contract_labels else customer_scope

    issue_label = (
        run.issues_in_scope[0].issue_label
        if run.issues_in_scope
        else (run.openclaw_plan.issue_label or "implementation readiness follow-through")
    )
    openclaw_step = f"{run.openclaw_plan.action_type} ({run.openclaw_plan.source_context})"
    immediate_task = run.tasks[0].title if run.tasks else "Confirm the next action for non-ready contracts."

    detail_segments: list[str] = []
    if run.follow_up:
        detail_segments.append(
            f"Next follow-up: {run.follow_up[0].next_follow_up_date} via {run.follow_up[0].follow_up_channel}."
        )
    if selected_action.recommended_send_timing:
        detail_segments.append(f"Send timing: {selected_action.recommended_send_timing}.")
    if selected_action.context_reference:
        detail_segments.append(f"Context: {selected_action.context_reference}.")
    detail_line = " ".join(detail_segments).strip()

    top_of_mind_bullets = _build_top_of_mind_bullets(
        blocked_names=blocked_names,
        review_names=review_names,
        ready_count=ready_count,
        contracts_affected=contracts_affected,
        value_line=value_line,
    )
    needs_attention_bullets = [
        _build_needs_attention_line(
            blocked_names=blocked_names,
            review_names=review_names,
            issue_label=issue_label,
            contract_count=contract_count,
        ),
    ]
    next_move_bullets = [
        _summarize_next_move(immediate_task=immediate_task),
        _summarize_openclaw_step(openclaw_step=openclaw_step),
    ]
    follow_up_line = detail_line or "Check back tomorrow and confirm owner progress on unresolved items."

    lines = [f"*ContractOps Brief* - {customer_scope}"]
    lines.extend(_render_section("Top of mind", top_of_mind_bullets))
    lines.extend(_render_section("Needs attention now", needs_attention_bullets))
    lines.extend(_render_section("Next move", next_move_bullets))
    lines.extend(_render_section("Follow-up", [follow_up_line]))
    return "\n".join(lines).strip()


def _build_top_of_mind_bullets(
    *,
    blocked_names: list[str],
    review_names: list[str],
    ready_count: int,
    contracts_affected: str,
    value_line: str,
) -> list[str]:
    bullets: list[str] = []
    if len(blocked_names) == 1:
        bullets.append(f"Blocked right now: {blocked_names[0]}.{value_line}")
    elif len(blocked_names) > 1:
        preview = ", ".join(blocked_names[:3])
        suffix = f" (+{len(blocked_names) - 3} more)" if len(blocked_names) > 3 else ""
        bullets.append(f"Blocked right now ({len(blocked_names)}): {preview}{suffix}.{value_line}")

    if len(review_names) > 1:
        preview = ", ".join(review_names[:3])
        suffix = f" (+{len(review_names) - 3} more)" if len(review_names) > 3 else ""
        bullets.append(f"Review needed ({len(review_names)}): {preview}{suffix}.")
    elif len(review_names) == 1 and not blocked_names:
        bullets.append(f"Review needed: {review_names[0]}.{value_line}")

    if not bullets:
        bullets.append(f"Scope is stable: {ready_count} ready contract(s).")
    if len(bullets) < 2 and contracts_affected and not blocked_names and not review_names:
        bullets.append(f"Contracts in scope: {contracts_affected}.")
    return bullets[:2]


def _value_line_for_digest(*, total_value: float, blocked_count: int, review_count: int) -> str:
    if total_value <= 0:
        return ""
    if blocked_count <= 0 and review_count <= 0:
        return ""
    if total_value < 50_000:
        return ""
    return f" Value at stake ~USD {total_value:,.0f}"


def _summarize_next_move(*, immediate_task: str) -> str:
    condensed = " ".join(immediate_task.split()).strip()
    condensed = condensed.replace("owner-lane", "owner").replace("owner lane", "owner")
    return condensed[:180]


def _summarize_openclaw_step(*, openclaw_step: str) -> str:
    return (
        "Keep OpenClaw handoff staged until approvals are clear"
        if openclaw_step
        else "Keep this staged until scope and timing are confirmed"
    )


def _build_needs_attention_line(
    *,
    blocked_names: list[str],
    review_names: list[str],
    issue_label: str,
    contract_count: int,
) -> str:
    if blocked_names:
        return f"Blocked now: {len(blocked_names)} contract(s) need immediate owner action."
    if review_names:
        return f"Review required: {len(review_names)} contract(s) need founder/ops alignment this cycle."
    return f"{issue_label} needs a same-cycle decision across {contract_count} contract(s)."


def _render_section(title: str, bullets: list[str]) -> list[str]:
    lines = [title]
    for bullet in [item.strip() for item in bullets if item and item.strip()][:2]:
        lines.append(f"- {bullet}")
    return lines


def _resolve_target(
    *,
    target_channel: str | None,
    target_dm: str | None,
    settings: Settings,
) -> tuple[str | None, list[str]]:
    notes: list[str] = []
    if _clean_text(target_channel):
        notes.append("Using request-provided target_channel.")
        return target_channel.strip(), notes
    if _clean_text(target_dm):
        notes.append("Using request-provided target_dm.")
        return target_dm.strip(), notes
    if _clean_text(settings.slack_default_channel):
        notes.append("Using SLACK_DEFAULT_CHANNEL from environment.")
        return settings.slack_default_channel.strip(), notes
    if _clean_text(settings.slack_default_dm):
        notes.append("Using SLACK_DEFAULT_DM from environment.")
        return settings.slack_default_dm.strip(), notes
    notes.append("No Slack target configured; supply target_channel/target_dm or set defaults.")
    return None, notes


def _clean_text(value: str | None) -> str:
    if value is None:
        return ""
    return value.strip()


def _dedupe_preserve_order(values: list[str]) -> list[str]:
    deduped: list[str] = []
    for value in values:
        if value and value not in deduped:
            deduped.append(value)
    return deduped
