from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

from app.clients.openclaw import OpenClawGatewayClient
from app.core.config import Settings
from app.schemas.founder_command import FounderCommandContractInScope, FounderCommandIntent


@dataclass(frozen=True)
class FounderCommandReasoningResult:
    reasoning_mode_used: Literal["deterministic", "openclaw_assisted"]
    reasoning_attempted: bool
    reasoning_succeeded: bool
    reasoning_summary: str
    suggested_intent: FounderCommandIntent | None = None
    suggested_recommended_action: str | None = None
    suggested_founder_summary_message: str | None = None
    suggested_next_step: str | None = None
    suggested_slack_message: str | None = None


async def build_founder_command_reasoning(
    *,
    command_text: str,
    deterministic_intent: FounderCommandIntent,
    contracts_in_scope: list[FounderCommandContractInScope],
    settings: Settings,
) -> FounderCommandReasoningResult:
    if not settings.openclaw_reasoning_enabled:
        return FounderCommandReasoningResult(
            reasoning_mode_used="deterministic",
            reasoning_attempted=False,
            reasoning_succeeded=False,
            reasoning_summary="Deterministic reasoning used; OpenClaw-assisted reasoning is disabled by configuration.",
        )
    if not settings.openclaw_gateway_token:
        return FounderCommandReasoningResult(
            reasoning_mode_used="deterministic",
            reasoning_attempted=False,
            reasoning_succeeded=False,
            reasoning_summary="Deterministic reasoning used; OpenClaw-assisted reasoning is unavailable without gateway auth.",
        )

    payload = _build_reasoning_payload(
        command_text=command_text,
        deterministic_intent=deterministic_intent,
        contracts_in_scope=contracts_in_scope,
    )
    try:
        async with OpenClawGatewayClient(
            base_url=settings.openclaw_base_url,
            token=settings.openclaw_gateway_token,
            timeout_seconds=max(0.1, min(settings.openclaw_reasoning_timeout_seconds, settings.openclaw_timeout_seconds)),
        ) as client:
            response = await client.send_normalized_payload(payload)
    except Exception as exc:
        return FounderCommandReasoningResult(
            reasoning_mode_used="deterministic",
            reasoning_attempted=True,
            reasoning_succeeded=False,
            reasoning_summary=(
                f"Deterministic reasoning kept; OpenClaw-assisted reasoning was unavailable ({type(exc).__name__})."
            ),
        )

    parsed = _parse_reasoning_response(response)
    if parsed is None:
        return FounderCommandReasoningResult(
            reasoning_mode_used="deterministic",
            reasoning_attempted=True,
            reasoning_succeeded=False,
            reasoning_summary=(
                "Deterministic reasoning kept; OpenClaw-assisted reasoning returned no usable recommendation."
            ),
        )

    summary = (
        parsed.get("reasoning_summary")
        or "OpenClaw-assisted reasoning improved command framing while deterministic context remained source-of-truth."
    )
    return FounderCommandReasoningResult(
        reasoning_mode_used="openclaw_assisted",
        reasoning_attempted=True,
        reasoning_succeeded=True,
        reasoning_summary=summary,
        suggested_intent=parsed.get("suggested_intent"),
        suggested_recommended_action=parsed.get("suggested_recommended_action"),
        suggested_founder_summary_message=parsed.get("suggested_founder_summary_message"),
        suggested_next_step=parsed.get("suggested_next_step"),
        suggested_slack_message=parsed.get("suggested_slack_message"),
    )


def _build_reasoning_payload(
    *,
    command_text: str,
    deterministic_intent: FounderCommandIntent,
    contracts_in_scope: list[FounderCommandContractInScope],
) -> dict[str, Any]:
    scoped_contracts = [
        {
            "contract_id": item.contract_id,
            "customer_name": item.customer_name,
            "readiness_status": item.readiness_status,
            "risk_level": item.risk_level,
            "contract_amount": item.contract_amount,
        }
        for item in contracts_in_scope[:8]
    ]
    return {
        "action_type": "contractops_reasoning_assist",
        "source_context": "founder_command",
        "reasoning_only": True,
        "dry_run": True,
        "command_text": command_text,
        "deterministic_intent": deterministic_intent,
        "contracts_in_scope": scoped_contracts,
        "requested_outputs": [
            "intent",
            "reasoning_summary",
            "recommended_action",
            "founder_summary_message",
            "next_step",
            "slack_message",
        ],
    }


def _parse_reasoning_response(response: dict[str, Any]) -> dict[str, Any] | None:
    if not bool(response.get("ok")):
        return None
    body = response.get("body")
    if not isinstance(body, dict):
        return None

    candidate = _select_candidate_map(body)
    suggested_intent = _parse_intent(
        _first_text(candidate, body, keys=("intent", "intent_type", "interpreted_intent"))
    )
    reasoning_summary = _first_text(candidate, body, keys=("reasoning_summary", "summary", "message"))
    suggested_recommended_action = _first_text(
        candidate,
        body,
        keys=("recommended_action", "action_framing", "action_summary"),
    )
    suggested_founder_summary_message = _first_text(
        candidate,
        body,
        keys=("founder_summary_message", "founder_message", "summary_message"),
    )
    suggested_next_step = _first_text(
        candidate,
        body,
        keys=("next_step", "next_operator_step", "suggested_next_step"),
    )
    suggested_slack_message = _first_text(
        candidate,
        body,
        keys=("slack_message", "slack_draft", "message_text"),
    )

    if not any(
        (
            suggested_intent,
            reasoning_summary,
            suggested_recommended_action,
            suggested_founder_summary_message,
            suggested_next_step,
            suggested_slack_message,
        )
    ):
        return None

    return {
        "suggested_intent": suggested_intent,
        "reasoning_summary": reasoning_summary,
        "suggested_recommended_action": suggested_recommended_action,
        "suggested_founder_summary_message": suggested_founder_summary_message,
        "suggested_next_step": suggested_next_step,
        "suggested_slack_message": suggested_slack_message,
    }


def _select_candidate_map(body: dict[str, Any]) -> dict[str, Any]:
    for key in ("reasoning", "result", "output", "data", "assistant"):
        value = body.get(key)
        if isinstance(value, dict):
            return value
    return body


def _first_text(*sources: dict[str, Any], keys: tuple[str, ...]) -> str | None:
    for source in sources:
        for key in keys:
            value = source.get(key)
            if isinstance(value, str):
                cleaned = value.strip()
                if cleaned:
                    return cleaned
    return None


def _parse_intent(value: str | None) -> FounderCommandIntent | None:
    if value is None:
        return None
    lowered = value.strip().lower()
    direct: dict[str, FounderCommandIntent] = {
        "remind_me_later": "remind_me_later",
        "send_slack_update": "send_slack_update",
        "prepare_follow_through": "prepare_follow_through",
        "prepare_exec_brief": "prepare_exec_brief",
    }
    if lowered in direct:
        return direct[lowered]
    if "remind" in lowered:
        return "remind_me_later"
    if "slack" in lowered or "send" in lowered:
        return "send_slack_update"
    if "exec brief" in lowered or "execution brief" in lowered:
        return "prepare_exec_brief"
    if "follow" in lowered:
        return "prepare_follow_through"
    return None
