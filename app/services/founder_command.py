from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import re
from typing import Literal
from uuid import uuid4

from app.clients.justpaid import JustPaidAPIError, JustPaidClient
from app.core.config import Settings
from app.schemas.agent import AgentPlanRequest, AgentPlanResponse
from app.schemas.analysis import (
    OpenClawTriggerRequest,
    OrchestrationSourceContext,
)
from app.schemas.contract import ContractDetailResponse
from app.schemas.founder_command import (
    FounderCommandContractInScope,
    FounderCommandExecBriefAction,
    FounderCommandIntent,
    FounderCommandOpenClawAction,
    FounderCommandReminderAction,
    FounderCommandRequest,
    FounderCommandResponsePackage,
    FounderCommandResponse,
    FounderCommandRunSelection,
    FounderCommandSlackAction,
)
from app.schemas.invoice import normalize_invoice
from app.services.agent_planner import build_agent_plan
from app.services.agent_runs import create_agent_run, get_agent_run
from app.services.contract_enrichment import enrich_contracts_with_details
from app.services.demo_scope import filter_contracts_for_demo_scope
from app.services.founder_summary import build_founder_summary
from app.services.openclaw_orchestration import execute_openclaw_trigger
from app.services.openclaw_reasoning import build_founder_command_reasoning
from app.services.portfolio_decision import (
    build_portfolio_decision_summary,
    build_portfolio_route_actions,
    compute_portfolio_contract_decisions,
)
from app.services.slack_communications import preview_slack_communication, send_slack_communication
from app.schemas.communications import SlackPreviewRequest, SlackSendRequest


class FounderCommandError(Exception):
    def __init__(self, *, status_code: int, detail: str) -> None:
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


@dataclass(frozen=True)
class _CommandScopeSelection:
    contract_ids: list[str]
    reason: str | None = None


_COMMAND_TOKEN_STOPWORDS = {
    "contract",
    "contracts",
    "customer",
    "customers",
    "implementation",
    "order",
    "form",
    "group",
    "inc",
    "llc",
    "co",
    "company",
    "portfolio",
    "summary",
    "update",
    "send",
    "slack",
    "review",
    "required",
    "blocked",
    "blocker",
    "risk",
    "risky",
    "needing",
    "needs",
    "need",
    "follow",
    "through",
    "later",
}


async def execute_founder_command(
    *,
    request: FounderCommandRequest,
    client: JustPaidClient,
    settings: Settings,
) -> FounderCommandResponse:
    contracts, invoices_raw, mrr_payload = await _fetch_context(client=client, settings=settings)
    invoices = [normalize_invoice(item) for item in invoices_raw]
    founder_summary = build_founder_summary(
        contracts=contracts,
        invoices=invoices,
        mrr_payload=mrr_payload,
    )
    portfolio_summary = build_portfolio_decision_summary(contracts=contracts)
    route_actions = build_portfolio_route_actions(contracts=contracts)
    computed = compute_portfolio_contract_decisions(contracts=contracts)

    normalized_command = _normalize_match_text(request.command_text)
    explicit_command_intent = _infer_explicit_intent_from_command(normalized_command)
    deterministic_intent = _interpret_intent(
        command_text=request.command_text,
        intent_hint=request.intent_hint or request.preset_intent,
    )
    selected_run = _resolve_selected_run(request.selected_run_id)
    contracts_in_scope, command_scope_note = _resolve_contracts_in_scope(
        request=request,
        selected_run=selected_run,
        contracts=contracts,
        computed=computed,
        portfolio_summary=portfolio_summary,
    )
    contracts_in_scope_payload = _build_contracts_in_scope_payload(
        contracts=contracts_in_scope,
        computed=computed,
    )
    reasoning = await build_founder_command_reasoning(
        command_text=request.command_text,
        deterministic_intent=deterministic_intent,
        contracts_in_scope=contracts_in_scope_payload,
        settings=settings,
    )
    intent = explicit_command_intent or reasoning.suggested_intent or deterministic_intent
    founder_summary_message_base = _build_founder_summary_message(
        founder_summary_headline=founder_summary.headline,
        founder_summary_subheadline=founder_summary.subheadline,
        intent=intent,
        contracts_count=len(contracts_in_scope),
        command_scope_note=command_scope_note,
    )
    slack_fallback_message = reasoning.suggested_slack_message or founder_summary_message_base

    run_selection = FounderCommandRunSelection()
    response_package = _response_package_for_intent(intent)
    active_run = selected_run
    if selected_run is not None:
        run_selection = FounderCommandRunSelection(
            run_id=selected_run.run_id,
            source="used",
            status=selected_run.status,
            summary=selected_run.summary,
        )

    if _requires_run(intent=intent) and active_run is None:
        created = await _create_run_from_command(
            request=request,
            client=client,
            settings=settings,
            contract_ids=[item.uuid for item in contracts_in_scope if item.uuid],
            intent=intent,
        )
        active_run = created
        run_selection = FounderCommandRunSelection(
            run_id=created.run_id,
            source="created",
            status=created.status,
            summary=created.summary,
        )

    reminder_action = FounderCommandReminderAction()
    slack_action = FounderCommandSlackAction()
    openclaw_action = FounderCommandOpenClawAction()
    exec_brief_action = FounderCommandExecBriefAction()

    if intent == "remind_me_later":
        reminder_action = _build_reminder_action(
            command_text=request.command_text,
            active_run=active_run,
            contracts=contracts_in_scope_payload,
            grouped_issues=portfolio_summary.grouped_issues,
        )
        reminder_action = await _execute_reminder_delivery(
            request=request,
            reminder_action=reminder_action,
            settings=settings,
        )
    elif intent == "send_slack_update":
        slack_action = await _execute_slack_action(
            request=request,
            run_id=active_run.run_id if active_run is not None else None,
            fallback_message=slack_fallback_message,
            settings=settings,
        )
    elif intent == "prepare_follow_through":
        openclaw_action = await _execute_openclaw_action(
            request=request,
            contract_ids=[item.uuid for item in contracts_in_scope if item.uuid],
            grouped_issues=portfolio_summary.grouped_issues,
            route_actions=route_actions.actions,
            default_owner_lane=(active_run.openclaw_plan.owner_lane if active_run is not None else "ops"),
            default_issue_code=(active_run.openclaw_plan.issue_code if active_run is not None else None),
            settings=settings,
        )
        if _command_explicitly_requests_slack_send(request.command_text):
            slack_action = await _execute_slack_action(
                request=request,
                run_id=active_run.run_id if active_run is not None else None,
                fallback_message=slack_fallback_message,
                settings=settings,
            )
    elif intent == "prepare_exec_brief":
        exec_brief_action = _build_exec_brief_action(
            active_run=active_run,
            contract_ids=[item.contract_id for item in contracts_in_scope_payload],
            grouped_issues=portfolio_summary.grouped_issues,
            route_actions=route_actions.actions,
        )
        if _command_explicitly_requests_slack_send(request.command_text):
            slack_action = await _execute_slack_action(
                request=request,
                run_id=active_run.run_id if active_run is not None else None,
                fallback_message=slack_fallback_message,
                settings=settings,
            )

    recommended_action = _recommended_action_text(
        intent=intent,
        action_mode=request.action_mode,
        has_run=active_run is not None,
        slack_action=slack_action,
    )
    if reasoning.suggested_recommended_action:
        recommended_action = reasoning.suggested_recommended_action
    founder_summary_message = reasoning.suggested_founder_summary_message or founder_summary_message_base
    next_operator_moves = _build_next_operator_moves(
        intent=intent,
        action_mode=request.action_mode,
        run_selection=run_selection,
        slack_action=slack_action,
        openclaw_action=openclaw_action,
        reminder_action=reminder_action,
        exec_brief_action=exec_brief_action,
    )
    if reasoning.suggested_next_step:
        next_operator_moves = _prepend_reasoning_next_step(
            next_operator_moves=next_operator_moves,
            suggested_next_step=reasoning.suggested_next_step,
        )
    truth_notes = _build_truth_notes(
        action_mode=request.action_mode,
        response_package=response_package,
        command_scope_note=command_scope_note,
        run_selection=run_selection,
        reminder_action=reminder_action,
        slack_action=slack_action,
        openclaw_action=openclaw_action,
        exec_brief_action=exec_brief_action,
    )
    truth_notes.append(reasoning.reasoning_summary)
    execution_status = _resolve_execution_status(
        action_mode=request.action_mode,
        reminder_action=reminder_action,
        slack_action=slack_action,
        openclaw_action=openclaw_action,
    )

    return FounderCommandResponse(
        intent_interpreted=intent,
        response_package=response_package,
        recommended_action=recommended_action,
        next_operator_moves=next_operator_moves,
        contracts_in_scope=contracts_in_scope_payload,
        run_created_or_used=run_selection,
        reminder_action=reminder_action,
        slack_action=slack_action,
        openclaw_action=openclaw_action,
        exec_brief_action=exec_brief_action,
        founder_summary_message=founder_summary_message,
        execution_status=execution_status,
        reasoning_mode_used=reasoning.reasoning_mode_used,
        reasoning_attempted=reasoning.reasoning_attempted,
        reasoning_succeeded=reasoning.reasoning_succeeded,
        reasoning_summary=reasoning.reasoning_summary,
        truth_notes=truth_notes,
    )


async def _fetch_context(
    *,
    client: JustPaidClient,
    settings: Settings,
) -> tuple[list[ContractDetailResponse], list[dict], object]:
    try:
        contracts_raw = await client.list_contracts()
        invoices_raw = await client.list_invoices()
        mrr_payload = await client.get_mrr_metrics()
    except JustPaidAPIError as exc:
        raise FounderCommandError(status_code=exc.status_code, detail=exc.detail) from exc

    contracts_raw = filter_contracts_for_demo_scope(contracts=contracts_raw, settings=settings)
    contracts = await enrich_contracts_with_details(
        client=client,
        contracts_raw=contracts_raw,
        concurrency_limit=settings.portfolio_detail_fetch_concurrency,
    )
    return contracts, invoices_raw, mrr_payload


def _interpret_intent(
    *,
    command_text: str,
    intent_hint: FounderCommandIntent | None,
) -> FounderCommandIntent:
    normalized = _normalize_match_text(command_text)
    explicit = _infer_explicit_intent_from_command(normalized)
    if explicit is not None:
        return explicit
    if intent_hint is not None:
        return intent_hint
    return "prepare_follow_through"


def _infer_explicit_intent_from_command(command_text: str) -> FounderCommandIntent | None:
    if not command_text:
        return None
    for literal in (
        "remind_me_later",
        "send_slack_update",
        "prepare_follow_through",
        "prepare_exec_brief",
    ):
        if command_text == literal:
            return literal  # type: ignore[return-value]

    if _contains_any_phrase(command_text, {"remind", "reminder", "remind me later", "circle back"}):
        return "remind_me_later"
    if _contains_any_phrase(command_text, {"prepare exec brief", "exec brief", "execution brief"}):
        return "prepare_exec_brief"
    if _contains_any_phrase(
        command_text,
        {"prepare follow through", "follow through", "follow-through", "next operator move"},
    ):
        return "prepare_follow_through"
    if _contains_any_phrase(
        command_text,
        {
            "send slack",
            "send me",
            "post to slack",
            "share on slack",
            "slack update",
            "send update",
            "send a digest",
            "notify in slack",
        },
    ):
        return "send_slack_update"
    return None


def _command_explicitly_requests_slack_send(command_text: str) -> bool:
    normalized = _normalize_match_text(command_text)
    return _contains_any_phrase(
        normalized,
        {
            "send slack",
            "post to slack",
            "share on slack",
            "notify in slack",
            "slack update",
        },
    )


def _resolve_selected_run(selected_run_id: str | None):
    if not selected_run_id:
        return None
    run = get_agent_run(selected_run_id.strip())
    if run is None:
        raise FounderCommandError(
            status_code=404,
            detail=f"Agent run '{selected_run_id}' was not found.",
        )
    return run


def _resolve_contracts_in_scope(
    *,
    request: FounderCommandRequest,
    selected_run,
    contracts: list[ContractDetailResponse],
    computed,
    portfolio_summary,
) -> tuple[list[ContractDetailResponse], str | None]:
    by_id = {item.uuid: item for item in contracts if item.uuid}
    ordered_ids: list[str] = []
    scope_reason: str | None = None

    if request.selected_contract_ids:
        ordered_ids.extend(
            contract_id.strip()
            for contract_id in request.selected_contract_ids
            if contract_id and contract_id.strip()
        )

    if not ordered_ids and selected_run is not None:
        ordered_ids.extend(
            contract.contract_id
            for contract in selected_run.contracts_in_scope
            if contract.contract_id
        )

    if not ordered_ids:
        inferred_scope = _infer_scope_from_command_text(
            command_text=request.command_text,
            contracts=contracts,
            computed=computed,
        )
        if inferred_scope.contract_ids:
            ordered_ids.extend(inferred_scope.contract_ids)
            scope_reason = inferred_scope.reason

    if not ordered_ids:
        ordered_ids.extend(item.contract_id for item in portfolio_summary.top_priority_contracts[:3])

    if not ordered_ids:
        ordered_ids.extend(item.uuid for item in contracts[:3] if item.uuid)

    deduped_ids = _dedupe_preserve_order(ordered_ids)
    resolved = [by_id[contract_id] for contract_id in deduped_ids if contract_id in by_id]
    if resolved:
        return resolved, scope_reason
    return contracts[:3], None


def _build_contracts_in_scope_payload(
    *,
    contracts: list[ContractDetailResponse],
    computed,
) -> list[FounderCommandContractInScope]:
    readiness_by_id = {
        row.contract.uuid: row.readiness
        for row in computed.evaluations
        if row.contract.uuid
    }
    return [
        FounderCommandContractInScope(
            contract_id=contract.uuid or "unknown",
            customer_name=contract.customer_name,
            readiness_status=(
                readiness_by_id[contract.uuid].status
                if contract.uuid in readiness_by_id
                else "unknown"
            ),
            risk_level=(
                readiness_by_id[contract.uuid].risk_level
                if contract.uuid in readiness_by_id
                else "unknown"
            ),
            contract_amount=contract.contract_amount,
        )
        for contract in contracts
    ]


def _infer_scope_from_command_text(
    *,
    command_text: str,
    contracts: list[ContractDetailResponse],
    computed,
) -> _CommandScopeSelection:
    normalized = _normalize_match_text(command_text)
    if not normalized:
        return _CommandScopeSelection(contract_ids=[], reason=None)

    readiness_by_id = {
        row.contract.uuid: row.readiness
        for row in computed.evaluations
        if row.contract.uuid
    }

    named_contract_ids = _match_named_contract_ids(
        command_text=normalized,
        contracts=contracts,
    )
    if named_contract_ids:
        sorted_named = _sort_contract_ids_by_scope_priority(
            contract_ids=named_contract_ids,
            contracts=contracts,
            readiness_by_id=readiness_by_id,
        )
        return _CommandScopeSelection(
            contract_ids=sorted_named[:8],
            reason="Command text matched named contract/customer scope.",
        )

    blocked_only_requested = _contains_any_phrase(
        normalized,
        {
            "blocked contract",
            "blocked contracts",
            "blocked only",
            "only blocked",
        },
    )
    blocked_requested = blocked_only_requested or _contains_any_phrase(
        normalized,
        {
            "blocked",
            "blocker",
            "blocked items",
        },
    )
    review_requested = _contains_any_phrase(
        normalized,
        {
            "contracts needing review",
            "contracts that need review",
            "need review",
            "needs review",
            "review required",
            "review required contracts",
            "contracts for review",
        },
    )
    at_risk_requested = _contains_any_phrase(
        normalized,
        {
            "at risk",
            "at-risk",
            "risky contracts",
            "high risk contracts",
            "all at risk",
            "all at-risk",
        },
    )
    urgency_requested = _contains_any_phrase(
        normalized,
        {
            "urgent",
            "urgently",
            "asap",
            "right away",
            "immediately",
            "today",
            "this afternoon",
            "now",
            "highest priority",
            "priority now",
        },
    )
    if not at_risk_requested and _contains_any_phrase(normalized, {"risk", "risky", "confidence drop"}):
        at_risk_requested = True
    portfolio_requested = _contains_any_phrase(
        normalized,
        {
            "portfolio summary",
            "portfolio overview",
            "overall summary",
            "overall portfolio",
            "general portfolio summary",
            "full portfolio",
        },
    )
    value_threshold = _extract_value_threshold(normalized)

    all_contract_ids = [contract.uuid for contract in contracts if contract.uuid]
    sorted_all = _sort_contract_ids_by_scope_priority(
        contract_ids=all_contract_ids,
        contracts=contracts,
        readiness_by_id=readiness_by_id,
    )

    scoped_ids = list(sorted_all)
    scope_reasons: list[str] = []

    if blocked_only_requested or (blocked_requested and not review_requested):
        scoped_ids = [
            contract_id
            for contract_id in scoped_ids
            if readiness_by_id.get(contract_id) is not None
            and readiness_by_id[contract_id].status == "blocked"
        ]
        if scoped_ids:
            scope_reasons.append("Command text narrowed scope to blocked contracts.")

    elif review_requested:
        scoped_ids = [
            contract_id
            for contract_id in scoped_ids
            if readiness_by_id.get(contract_id) is not None
            and readiness_by_id[contract_id].status in {"review_required", "blocked"}
        ]
        if scoped_ids:
            scope_reasons.append("Command text prioritized review_required + blocked contracts.")

    elif at_risk_requested:
        scoped_ids = [
            contract_id
            for contract_id in scoped_ids
            if readiness_by_id.get(contract_id) is not None
            and (
                readiness_by_id[contract_id].status != "ready"
                or readiness_by_id[contract_id].risk_level in {"high", "medium"}
            )
        ]
        if scoped_ids:
            scope_reasons.append("Command text narrowed scope to at-risk contracts.")

    if urgency_requested and not blocked_only_requested:
        urgent_scoped = [
            contract_id
            for contract_id in scoped_ids
            if readiness_by_id.get(contract_id) is not None
            and (
                readiness_by_id[contract_id].status in {"blocked", "review_required"}
                or readiness_by_id[contract_id].risk_level == "high"
            )
        ]
        if urgent_scoped:
            scoped_ids = urgent_scoped[: max(3, min(5, len(urgent_scoped)))]
            scope_reasons.append("Command text emphasized urgency; prioritized immediate non-ready contracts.")

    if value_threshold is not None:
        threshold_scoped = [
            contract_id
            for contract_id in scoped_ids
            if _contract_amount_by_id(contract_id=contract_id, contracts=contracts) >= value_threshold
        ]
        if threshold_scoped:
            scoped_ids = threshold_scoped
            scope_reasons.append(
                f"Command text applied value threshold >= USD {value_threshold:,.2f}."
            )

    if scoped_ids and scope_reasons:
        return _CommandScopeSelection(
            contract_ids=scoped_ids[:8],
            reason=" ".join(scope_reasons),
        )

    if portfolio_requested and sorted_all:
        return _CommandScopeSelection(
            contract_ids=sorted_all[: min(6, len(sorted_all))],
            reason="Command text requested a general portfolio summary scope.",
        )

    return _CommandScopeSelection(contract_ids=[], reason=None)


def _match_named_contract_ids(
    *,
    command_text: str,
    contracts: list[ContractDetailResponse],
) -> list[str]:
    command_tokens = set(_extract_significant_tokens(command_text))
    if not command_tokens and not command_text:
        return []

    token_frequency: Counter[str] = Counter()
    per_contract_tokens: dict[str, set[str]] = {}
    per_contract_phrases: dict[str, list[str]] = {}

    for contract in contracts:
        contract_id = contract.uuid or ""
        if not contract_id:
            continue
        phrases = [
            _normalize_match_text(contract.customer_name or ""),
            _normalize_match_text(contract.title or ""),
        ]
        phrases = [phrase for phrase in phrases if phrase]
        per_contract_phrases[contract_id] = phrases
        tokens = set()
        for phrase in phrases:
            phrase_tokens = _extract_significant_tokens(phrase)
            tokens.update(phrase_tokens)
            token_frequency.update(set(phrase_tokens))
        per_contract_tokens[contract_id] = tokens

    scored_matches: list[tuple[int, str]] = []
    for contract in contracts:
        contract_id = contract.uuid or ""
        if not contract_id:
            continue
        phrases = per_contract_phrases.get(contract_id, [])
        phrase_score = max(
            (
                100 + len(phrase)
                for phrase in phrases
                if len(phrase) >= 5 and phrase in command_text
            ),
            default=0,
        )
        if phrase_score > 0:
            scored_matches.append((phrase_score, contract_id))
            continue

        overlap = per_contract_tokens.get(contract_id, set()).intersection(command_tokens)
        if len(overlap) >= 2:
            scored_matches.append((50 + len(overlap), contract_id))
            continue
        if len(overlap) == 1:
            token = next(iter(overlap))
            if token_frequency[token] == 1:
                scored_matches.append((25, contract_id))

    scored_matches.sort(key=lambda row: (-row[0], row[1]))
    ordered_ids = [contract_id for _, contract_id in scored_matches]
    return _dedupe_preserve_order(ordered_ids)


def _sort_contract_ids_by_scope_priority(
    *,
    contract_ids: list[str],
    contracts: list[ContractDetailResponse],
    readiness_by_id: dict[str, object],
) -> list[str]:
    by_id = {contract.uuid: contract for contract in contracts if contract.uuid}

    def sort_key(contract_id: str) -> tuple[int, int, float, str]:
        contract = by_id.get(contract_id)
        readiness = readiness_by_id.get(contract_id)
        status = getattr(readiness, "status", "ready")
        risk_level = getattr(readiness, "risk_level", "low")
        amount = contract.contract_amount if contract is not None and contract.contract_amount else 0.0
        customer = (
            (contract.customer_name or contract.title or contract_id).strip().lower()
            if contract is not None
            else contract_id
        )
        return (
            {"blocked": 0, "review_required": 1, "ready": 2}.get(status, 2),
            {"high": 0, "medium": 1, "low": 2}.get(risk_level, 2),
            -amount,
            customer,
        )

    deduped = _dedupe_preserve_order([contract_id for contract_id in contract_ids if contract_id])
    return sorted(deduped, key=sort_key)


def _normalize_match_text(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()


def _extract_value_threshold(command_text: str) -> float | None:
    match = re.search(
        r"(?:over|above|greater than|at least|minimum|min|>=|>)\s*\$?\s*([0-9][0-9,]*(?:\.\d+)?)\s*([km])?\b",
        command_text,
    )
    if match is None:
        return None
    numeric_text = match.group(1).replace(",", "")
    scale = (match.group(2) or "").lower()
    try:
        value = float(numeric_text)
    except ValueError:
        return None
    if scale == "k":
        value *= 1_000
    elif scale == "m":
        value *= 1_000_000
    return value if value > 0 else None


def _contract_amount_by_id(*, contract_id: str, contracts: list[ContractDetailResponse]) -> float:
    for contract in contracts:
        if contract.uuid == contract_id:
            return contract.contract_amount or 0.0
    return 0.0


def _extract_significant_tokens(text: str) -> list[str]:
    tokens = [token for token in text.split() if len(token) >= 4 and token not in _COMMAND_TOKEN_STOPWORDS]
    return _dedupe_preserve_order(tokens)


def _contains_any_phrase(text: str, phrases: set[str]) -> bool:
    return any(phrase in text for phrase in phrases)


def _requires_run(intent: FounderCommandIntent) -> bool:
    return intent in {
        "remind_me_later",
        "send_slack_update",
        "prepare_follow_through",
        "prepare_exec_brief",
    }


async def _create_run_from_command(
    *,
    request: FounderCommandRequest,
    client: JustPaidClient,
    settings: Settings,
    contract_ids: list[str],
    intent: FounderCommandIntent,
):
    run_id = f"arun_{uuid4().hex[:12]}"
    created_at = datetime.now(timezone.utc).isoformat()
    plan_request = AgentPlanRequest(
        instruction=_run_instruction_for_intent(intent=intent, command_text=request.command_text),
        contract_ids=contract_ids,
    )
    try:
        plan = await build_agent_plan(
            request=plan_request,
            client=client,
            settings=settings,
            run_id=run_id,
            created_at=created_at,
        )
    except JustPaidAPIError as exc:
        raise FounderCommandError(status_code=exc.status_code, detail=exc.detail) from exc
    return create_agent_run(plan)


def _run_instruction_for_intent(*, intent: FounderCommandIntent, command_text: str) -> str:
    cleaned = command_text.strip()
    if intent == "send_slack_update":
        return f"Prepare and align owner-lane communications for this command: {cleaned}"
    if intent == "remind_me_later":
        return f"Prepare a follow-up reminder run for this command: {cleaned}"
    if intent == "prepare_exec_brief":
        return f"Prepare a concise execution brief package for this command: {cleaned}"
    return cleaned or "Prepare implementation follow-through execution plan."


async def _execute_slack_action(
    *,
    request: FounderCommandRequest,
    run_id: str | None,
    fallback_message: str,
    settings: Settings,
) -> FounderCommandSlackAction:
    if request.action_mode == "execute":
        response = await send_slack_communication(
            request=SlackSendRequest(
                run_id=run_id,
                message_text=(None if run_id else fallback_message),
            ),
            settings=settings,
        )
    else:
        response = await preview_slack_communication(
            request=SlackPreviewRequest(
                run_id=run_id,
                message_text=(None if run_id else fallback_message),
                stage_for_send=True,
            ),
            settings=settings,
        )

    send_outcome_status, send_outcome_reason = _resolve_slack_send_outcome(
        send_attempted=response.send_attempted,
        send_succeeded=response.send_succeeded,
        delivery_stage=response.delivery_stage,
        provider_response_summary=response.provider_response_summary,
    )

    return FounderCommandSlackAction(
        included=True,
        delivery_stage=response.delivery_stage,
        send_attempted=response.send_attempted,
        send_succeeded=response.send_succeeded,
        send_outcome_status=send_outcome_status,
        send_outcome_reason=send_outcome_reason,
        channel=response.channel,
        audience=response.audience,
        message_text=response.message_text,
        provider_response_summary=response.provider_response_summary,
        notes=response.notes,
    )


async def _execute_openclaw_action(
    *,
    request: FounderCommandRequest,
    contract_ids: list[str],
    grouped_issues: list,
    route_actions: list,
    default_owner_lane: str | None,
    default_issue_code: str | None,
    settings: Settings,
) -> FounderCommandOpenClawAction:
    issue_code = _choose_issue_code_for_contracts(contract_ids=contract_ids, grouped_issues=grouped_issues)
    owner_lane = _choose_owner_lane(route_actions=route_actions, issue_code=issue_code, fallback=default_owner_lane)
    action_type = _choose_openclaw_action_type(contract_ids=contract_ids, issue_code=issue_code)
    source_context: OrchestrationSourceContext = "manual_batch" if len(contract_ids) > 1 else "route_action"
    dry_run = request.action_mode != "execute"

    response = await execute_openclaw_trigger(
        request=OpenClawTriggerRequest(
            action_type=action_type,
            source_context=source_context,
            owner_lane=owner_lane,
            contract_ids=contract_ids,
            issue_code=issue_code or default_issue_code,
            dry_run=dry_run,
        ),
        settings=settings,
    )

    return FounderCommandOpenClawAction(
        included=True,
        action_type=action_type,
        orchestration_status=response.orchestration_status,
        execution_mode=response.execution_mode,
        execution_id=response.execution_id,
        summary=response.summary,
        simulation_only=response.simulation_only,
        handoff_attempted=response.handoff_attempted,
        handoff_verified=response.handoff_verified,
        runtime_connected=response.runtime_connected,
        notes=response.notes,
    )


async def _execute_reminder_delivery(
    *,
    request: FounderCommandRequest,
    reminder_action: FounderCommandReminderAction,
    settings: Settings,
) -> FounderCommandReminderAction:
    message_text = reminder_action.digest_text or reminder_action.reminder_message or "Reminder digest prepared."
    if request.action_mode == "execute":
        response = await send_slack_communication(
            request=SlackSendRequest(message_text=message_text),
            settings=settings,
        )
    else:
        response = await preview_slack_communication(
            request=SlackPreviewRequest(message_text=message_text, stage_for_send=True),
            settings=settings,
        )

    outcome_status, outcome_reason = _resolve_reminder_send_outcome(
        send_attempted=response.send_attempted,
        send_succeeded=response.send_succeeded,
        delivery_stage=response.delivery_stage,
        provider_response_summary=response.provider_response_summary,
    )
    return reminder_action.model_copy(
        update={
            "delivery_stage": response.delivery_stage,
            "send_attempted": response.send_attempted,
            "send_succeeded": response.send_succeeded,
            "send_outcome_status": outcome_status,
            "send_outcome_reason": outcome_reason,
            "delivery_channel": response.channel,
            "follow_up_channel": reminder_action.follow_up_channel or response.channel,
        }
    )


def _resolve_slack_send_outcome(
    *,
    send_attempted: bool,
    send_succeeded: bool,
    delivery_stage: str | None,
    provider_response_summary: str | None,
) -> tuple[str, str]:
    summary = (provider_response_summary or "").strip()
    if send_succeeded:
        return "sent", (summary or "Slack API accepted the send request.")
    if send_attempted:
        return "failed", (summary or "Slack send was attempted but not confirmed as sent.")
    if delivery_stage == "staged_for_send":
        return "staged", (summary or "Slack message is staged for send confirmation.")
    return "failed", (summary or "Slack send was not attempted.")


def _resolve_reminder_send_outcome(
    *,
    send_attempted: bool,
    send_succeeded: bool,
    delivery_stage: str | None,
    provider_response_summary: str | None,
) -> tuple[str, str]:
    summary = (provider_response_summary or "").strip()
    if send_succeeded:
        return "sent", (summary or "Reminder digest was accepted by Slack API.")
    if send_attempted:
        return "failed", (summary or "Reminder send attempt failed and needs retry.")
    if delivery_stage == "staged_for_send":
        return "staged", (summary or "Reminder digest is staged for send confirmation.")
    return "failed", (summary or "Reminder digest could not be sent.")


def _build_contract_status_mix(contracts: list[FounderCommandContractInScope]) -> str:
    if not contracts:
        return "unknown"
    counts: Counter[str] = Counter(contract.readiness_status for contract in contracts)
    parts = [
        f"{counts.get('blocked', 0)} blocked",
        f"{counts.get('review_required', 0)} review required",
        f"{counts.get('ready', 0)} ready",
    ]
    other_count = sum(
        count for status, count in counts.items() if status not in {"blocked", "review_required", "ready"}
    )
    if other_count > 0:
        parts.append(f"{other_count} other")
    return ", ".join(parts)


def _build_cc_digest(
    *,
    opening_line: str,
    remember_bullets: list[str],
    why_bullets: list[str],
    next_bullets: list[str],
    follow_up_bullets: list[str],
) -> str:
    lines = [opening_line]
    lines.extend(_render_digest_section("Top of mind", remember_bullets))
    lines.extend(_render_digest_section("Needs attention now", why_bullets))
    lines.extend(_render_digest_section("Next move", next_bullets))
    if follow_up_bullets:
        lines.extend(_render_digest_section("Follow-up", follow_up_bullets))
    return "\n".join(lines).strip()


def _render_digest_section(title: str, bullets: list[str]) -> list[str]:
    lines = [title]
    for bullet in [item.strip() for item in bullets if item and item.strip()][:2]:
        lines.append(f"- {bullet}")
    return lines


def _response_package_for_intent(intent: FounderCommandIntent) -> FounderCommandResponsePackage:
    mapping: dict[FounderCommandIntent, FounderCommandResponsePackage] = {
        "remind_me_later": "reminder_package",
        "send_slack_update": "slack_package",
        "prepare_follow_through": "follow_through_package",
        "prepare_exec_brief": "exec_brief_package",
    }
    return mapping[intent]


def _build_reminder_action(
    *,
    command_text: str,
    active_run: AgentPlanResponse | None,
    contracts: list[FounderCommandContractInScope],
    grouped_issues: list,
) -> FounderCommandReminderAction:
    scoped_count = max(1, len(contracts))
    customer_names = _dedupe_preserve_order(
        [contract.customer_name for contract in contracts if contract.customer_name]
    )
    scope_label = ", ".join(customer_names[:3]) if customer_names else f"{scoped_count} contract(s)"
    status_mix = _build_contract_status_mix(contracts)
    total_value = sum(contract.contract_amount or 0.0 for contract in contracts if contract.contract_amount)
    primary_issue_label = grouped_issues[0].label if grouped_issues else "implementation follow-through risk"
    blocked_names = [
        (contract.customer_name or "Unnamed customer")
        for contract in contracts
        if contract.readiness_status == "blocked"
    ]
    review_names = [
        (contract.customer_name or "Unnamed customer")
        for contract in contracts
        if contract.readiness_status == "review_required"
    ]
    value_note = (
        f"Value at stake ~USD {total_value:,.0f}"
        if total_value >= 50_000 and (blocked_names or review_names)
        else ""
    )
    command_timing = _infer_reminder_timing_from_command(command_text)

    if active_run and active_run.follow_up:
        follow_up = active_run.follow_up[0]
        next_follow_up_date = command_timing.next_follow_up_date or follow_up.next_follow_up_date
        escalation_if_unresolved_by = (
            command_timing.escalation_if_unresolved_by or follow_up.escalation_if_unresolved_by
        )
        suggested_revisit = command_timing.suggested_revisit_time or next_follow_up_date
        cadence = command_timing.cadence or follow_up.cadence
        top_of_mind = (
            f"Remember {scope_label} ({status_mix})."
            + (f" {value_note}." if value_note else "")
        )
        if len(blocked_names) == 1:
            top_of_mind = f"Blocked contract to remember: {blocked_names[0]}." + (
                f" {value_note}." if value_note else ""
            )
        elif len(blocked_names) > 1:
            top_of_mind = f"Blocked contracts to remember ({len(blocked_names)}): {', '.join(blocked_names[:3])}."
        needs_attention = (
            f"{primary_issue_label} can slow collection timing and owner accountability if left unattended."
        )
        next_move = "At revisit time, confirm one owner per unresolved contract and lock the next checkpoint."
        digest_text = _build_cc_digest(
            opening_line=f"*Reminder* - {scope_label}",
            remember_bullets=[
                top_of_mind,
                (
                    f"Review-needed contracts ({len(review_names)}): {', '.join(review_names[:3])}."
                    if len(review_names) > 1
                    else ""
                ),
            ],
            why_bullets=[f"Why it matters: {needs_attention}"],
            next_bullets=[next_move],
            follow_up_bullets=[
                f"Revisit on {suggested_revisit}.",
                (
                    f"If unresolved at revisit, escalate by {escalation_if_unresolved_by}."
                    if escalation_if_unresolved_by
                    else ""
                ),
            ],
        )
        return FounderCommandReminderAction(
            included=True,
            reminder_title=f"Reminder digest prepared for {scope_label}.",
            reminder_message=f"Check '{follow_up.trigger}' success criteria for {scoped_count} contract(s).",
            top_of_mind=top_of_mind,
            needs_attention_now=needs_attention,
            recommended_next_move=next_move,
            suggested_revisit_time=suggested_revisit,
            digest_text=digest_text,
            owner_lane=follow_up.owner_lane,
            follow_up_channel=follow_up.follow_up_channel,
            next_follow_up_date=next_follow_up_date,
            cadence=cadence,
            escalation_if_unresolved_by=escalation_if_unresolved_by,
        )

    top_of_mind = (
        f"Remember {scope_label} ({status_mix})."
        + (f" {value_note}." if value_note else "")
    )
    if len(blocked_names) == 1:
        top_of_mind = f"Blocked contract to remember: {blocked_names[0]}." + (
            f" {value_note}." if value_note else ""
        )
    elif len(blocked_names) > 1:
        top_of_mind = f"Blocked contracts to remember ({len(blocked_names)}): {', '.join(blocked_names[:3])}."
    needs_attention = (
        f"Primary issue cluster '{primary_issue_label}' can create avoidable execution drift if ignored."
    )
    next_move = "At revisit time, review non-ready contracts and assign one concrete next move per owner."
    suggested_revisit = command_timing.suggested_revisit_time or "within_48_hours"
    next_follow_up_date = command_timing.next_follow_up_date
    escalation_if_unresolved_by = command_timing.escalation_if_unresolved_by
    cadence = command_timing.cadence or "weekly"
    digest_text = _build_cc_digest(
        opening_line=f"*Reminder* - {scope_label}",
        remember_bullets=[
            top_of_mind,
            (
                f"Review-needed contracts ({len(review_names)}): {', '.join(review_names[:3])}."
                if len(review_names) > 1
                else ""
            ),
        ],
        why_bullets=[f"Why it matters: {needs_attention}"],
        next_bullets=[next_move],
        follow_up_bullets=[
            f"Revisit {suggested_revisit} and confirm status movement.",
            (
                f"If unresolved, escalate by {escalation_if_unresolved_by}."
                if escalation_if_unresolved_by
                else ""
            ),
        ],
    )

    return FounderCommandReminderAction(
        included=True,
        reminder_title=f"Reminder package prepared for {scoped_count} contract(s).",
        reminder_message=(
            "No precomputed follow-up cadence was found; keep this as an operator reminder-only checkpoint."
        ),
        top_of_mind=top_of_mind,
        needs_attention_now=needs_attention,
        recommended_next_move=next_move,
        suggested_revisit_time=suggested_revisit,
        digest_text=digest_text,
        owner_lane="ops",
        follow_up_channel="slack_internal",
        next_follow_up_date=next_follow_up_date,
        cadence=cadence,
        escalation_if_unresolved_by=escalation_if_unresolved_by,
    )


@dataclass(frozen=True)
class _ReminderTimingHint:
    suggested_revisit_time: str | None = None
    next_follow_up_date: str | None = None
    escalation_if_unresolved_by: str | None = None
    cadence: str | None = None


def _infer_reminder_timing_from_command(command_text: str) -> _ReminderTimingHint:
    normalized = _normalize_match_text(command_text)
    if not normalized:
        return _ReminderTimingHint()

    today = datetime.now(timezone.utc).date()
    if "tomorrow" in normalized:
        revisit = today + timedelta(days=1)
        return _ReminderTimingHint(
            suggested_revisit_time="tomorrow",
            next_follow_up_date=revisit.isoformat(),
            escalation_if_unresolved_by=(revisit + timedelta(days=2)).isoformat(),
            cadence="daily",
        )
    if "next week" in normalized:
        revisit = today + timedelta(days=7)
        return _ReminderTimingHint(
            suggested_revisit_time="next week",
            next_follow_up_date=revisit.isoformat(),
            escalation_if_unresolved_by=(revisit + timedelta(days=3)).isoformat(),
            cadence="weekly",
        )
    if "later today" in normalized or "this afternoon" in normalized:
        revisit = today
        return _ReminderTimingHint(
            suggested_revisit_time="later today",
            next_follow_up_date=revisit.isoformat(),
            escalation_if_unresolved_by=(revisit + timedelta(days=2)).isoformat(),
            cadence="daily",
        )

    in_days_match = re.search(r"\bin\s+(\d{1,2})\s+day(?:s)?\b", normalized)
    if in_days_match:
        days = max(1, min(30, int(in_days_match.group(1))))
        revisit = today + timedelta(days=days)
        cadence = "daily" if days <= 2 else "weekly"
        return _ReminderTimingHint(
            suggested_revisit_time=f"in {days} day(s)",
            next_follow_up_date=revisit.isoformat(),
            escalation_if_unresolved_by=(revisit + timedelta(days=2)).isoformat(),
            cadence=cadence,
        )
    return _ReminderTimingHint()


def _build_exec_brief_action(
    *,
    active_run: AgentPlanResponse | None,
    contract_ids: list[str],
    grouped_issues: list,
    route_actions: list,
) -> FounderCommandExecBriefAction:
    route_action_type = (
        active_run.openclaw_plan.action_type
        if active_run is not None
        else (route_actions[0].type if route_actions else "prioritize_contract_review")
    )
    owner_lane = (
        active_run.openclaw_plan.owner_lane
        if active_run is not None
        else (route_actions[0].owner_lane if route_actions and route_actions[0].owner_lane else "ops")
    )
    issue_label = (
        active_run.openclaw_plan.issue_label
        if active_run is not None
        else (grouped_issues[0].label if grouped_issues else "implementation readiness")
    )
    source_context = (
        active_run.openclaw_plan.source_context
        if active_run is not None
        else ("manual_batch" if len(contract_ids) > 1 else "route_action")
    )
    scoped_count = max(1, len(contract_ids))

    return FounderCommandExecBriefAction(
        included=True,
        brief_headline=(
            f"Execution brief ready for {scoped_count} contract(s) in '{owner_lane}' lane."
        ),
        brief_summary=(
            f"Primary route action is '{route_action_type}' for '{issue_label}'. "
            "This package is prepared for the Execution workbench and remains operator-controlled."
        ),
        workbench_path="/execution",
        route_action_type=route_action_type,
        route_issue_label=issue_label,
        route_owner_lane=owner_lane,
        openclaw_route_mode=source_context,
        next_operator_step=(
            "Open the Execution view, validate payload context, then trigger "
            "/orchestration/openclaw/trigger in dry-run before any execute attempt."
        ),
    )


def _build_next_operator_moves(
    *,
    intent: FounderCommandIntent,
    action_mode: Literal["auto", "preview_only", "execute"],
    run_selection: FounderCommandRunSelection,
    slack_action: FounderCommandSlackAction,
    openclaw_action: FounderCommandOpenClawAction,
    reminder_action: FounderCommandReminderAction,
    exec_brief_action: FounderCommandExecBriefAction,
) -> list[str]:
    moves: list[str] = []

    if intent == "remind_me_later":
        if reminder_action.send_outcome_status == "sent":
            moves.append("Reminder digest was sent to Slack; track acknowledgment and next checkpoint ownership.")
        elif reminder_action.send_outcome_status == "staged":
            moves.append("Reminder digest is staged; send when ready or after Slack config check.")
        elif reminder_action.send_outcome_status == "failed":
            moves.append("Reminder send failed; retry after Slack token/target verification.")
        if reminder_action.next_follow_up_date:
            moves.append(
                f"Schedule the reminder for {reminder_action.next_follow_up_date} via "
                f"{reminder_action.follow_up_channel or 'slack_internal'}."
            )
        if reminder_action.escalation_if_unresolved_by:
            moves.append(
                "Set an escalation checkpoint for "
                f"{reminder_action.escalation_if_unresolved_by} if unresolved."
            )
        moves.append("Re-open the run context at reminder time and confirm readiness movement.")
        return moves

    if intent == "send_slack_update":
        if slack_action.send_outcome_status == "sent":
            moves.append("Slack update was accepted; monitor replies and capture owner acknowledgements.")
        elif slack_action.send_outcome_status == "staged":
            moves.append("Slack update is staged; confirm token/target and send when ready.")
        elif slack_action.send_outcome_status == "not_sent":
            moves.append("Slack send did not complete; review send outcome reason and retry after checks.")
        else:
            send_mode = "execute" if action_mode == "execute" else "preview"
            moves.append(
                f"Review staged Slack draft and trigger a real send when ready ({send_mode} context)."
            )
        if run_selection.run_id:
            moves.append("Keep the linked run active for follow-through checkpoint tracking.")
        return moves

    if intent == "prepare_follow_through":
        if run_selection.run_id:
            moves.append(
                f"Use run '{run_selection.run_id}' as the follow-through anchor for owner-lane accountability."
            )
        if openclaw_action.orchestration_status == "simulated_pending_approval":
            moves.append("Obtain owner approval, then re-trigger handoff when approved.")
        elif openclaw_action.orchestration_status == "submitted_to_openclaw":
            moves.append("Handoff accepted by gateway; monitor OpenClaw runtime for downstream progress.")
        else:
            moves.append("Validate staged orchestration payload, then decide whether to execute handoff.")
        moves.append("Advance the next follow-up checkpoint in the assigned owner lane.")
        return moves

    if exec_brief_action.next_operator_step:
        moves.append(exec_brief_action.next_operator_step)
    moves.append("Use the workbench package to narrate real-vs-simulated boundaries before executing anything.")
    return moves


def _prepend_reasoning_next_step(*, next_operator_moves: list[str], suggested_next_step: str) -> list[str]:
    cleaned = suggested_next_step.strip()
    if not cleaned:
        return next_operator_moves
    if any(cleaned.lower() == move.strip().lower() for move in next_operator_moves):
        return next_operator_moves
    return [cleaned, *next_operator_moves]


def _choose_issue_code_for_contracts(*, contract_ids: list[str], grouped_issues: list) -> str | None:
    if not grouped_issues or not contract_ids:
        return None
    selected = set(contract_ids)
    candidates: list[tuple[int, int, str]] = []
    for item in grouped_issues:
        overlap = len(selected.intersection(set(item.contract_ids)))
        if overlap <= 0:
            continue
        candidates.append((overlap, item.severity_rank, item.issue_code))
    if not candidates:
        return None
    candidates.sort(key=lambda row: (-row[0], -row[1], row[2]))
    return candidates[0][2]


def _choose_owner_lane(*, route_actions: list, issue_code: str | None, fallback: str | None) -> str:
    if issue_code:
        for action in route_actions:
            if action.issue_code == issue_code and action.owner_lane:
                return action.owner_lane
    for action in route_actions:
        if action.owner_lane:
            return action.owner_lane
    if fallback and fallback.strip():
        return fallback
    return "ops"


def _choose_openclaw_action_type(*, contract_ids: list[str], issue_code: str | None) -> str:
    if issue_code == "collections_risk_long_terms":
        return "request_billing_review"
    if issue_code in {
        "contract_not_bill_ready",
        "billing_setup_incomplete",
        "commercial_terms_incomplete",
    }:
        return "create_review_batch" if len(contract_ids) > 1 else "request_billing_review"
    if len(contract_ids) > 1:
        return "create_review_batch"
    return "prioritize_contract_review"


def _recommended_action_text(
    *,
    intent: FounderCommandIntent,
    action_mode: Literal["auto", "preview_only", "execute"],
    has_run: bool,
    slack_action: FounderCommandSlackAction | None = None,
) -> str:
    mode_text = {
        "auto": "auto mode",
        "preview_only": "preview mode",
        "execute": "execute mode",
    }[action_mode]
    if intent == "send_slack_update":
        if action_mode == "execute" and slack_action is not None:
            if slack_action.send_outcome_status == "sent":
                return "Founder-facing Slack update was sent successfully and accepted by Slack API."
            if slack_action.send_outcome_status == "staged":
                return "Slack update is staged because execution prerequisites are incomplete."
            if slack_action.send_outcome_status in {"failed", "not_sent"}:
                return "Slack send was requested but not completed; review send outcome and retry."
        return f"Prepare and route internal Slack alignment update in {mode_text}."
    if intent == "prepare_exec_brief":
        return f"Deliver one founder execution brief package in {mode_text}."
    if intent == "remind_me_later":
        run_text = "using existing run context" if has_run else "by creating a follow-up run"
        return f"Stage reminder-oriented follow-through {run_text} in {mode_text}."
    run_text = "using existing run context" if has_run else "by creating a fresh run"
    return f"Prepare follow-through execution package {run_text} in {mode_text}."


def _build_founder_summary_message(
    *,
    founder_summary_headline: str,
    founder_summary_subheadline: str,
    intent: FounderCommandIntent,
    contracts_count: int,
    command_scope_note: str | None,
) -> str:
    intent_text = {
        "remind_me_later": "Reminder cadence prepared",
        "send_slack_update": "Slack update package prepared",
        "prepare_follow_through": "Follow-through package prepared",
        "prepare_exec_brief": "Execution brief package prepared",
    }[intent]
    message = (
        f"{founder_summary_headline} {founder_summary_subheadline} "
        f"{intent_text} for {contracts_count} contract(s)."
    )
    if command_scope_note:
        return f"{message} Scope note: {command_scope_note}"
    return message


def _build_truth_notes(
    *,
    action_mode: Literal["auto", "preview_only", "execute"],
    response_package: FounderCommandResponsePackage,
    command_scope_note: str | None,
    run_selection: FounderCommandRunSelection,
    reminder_action: FounderCommandReminderAction,
    slack_action: FounderCommandSlackAction,
    openclaw_action: FounderCommandOpenClawAction,
    exec_brief_action: FounderCommandExecBriefAction,
) -> list[str]:
    notes = [
        "No external JustPaid mutation is executed by /actions/founder-command.",
        "Deterministic contract intelligence remains the source of truth for readiness/risk signals.",
    ]
    if run_selection.source == "created":
        notes.append("A new in-memory agent run was created for this command.")
    elif run_selection.source == "used":
        notes.append("An existing in-memory agent run was reused for this command.")
    if command_scope_note:
        notes.append(command_scope_note)

    if slack_action.included:
        if slack_action.send_succeeded:
            notes.append("Slack delivery reflects API acceptance only; human read/response is external.")
        elif slack_action.send_attempted:
            notes.append("Slack send was attempted but not confirmed successful; output remains staged.")
        else:
            notes.append("Slack action is staged/preview only and did not send externally.")

    if openclaw_action.included:
        if openclaw_action.simulation_only:
            notes.append("OpenClaw action is simulated/staged only.")
        elif openclaw_action.handoff_verified:
            notes.append(
                "OpenClaw handoff was verified at gateway acceptance; downstream autonomous completion is external."
            )
        elif openclaw_action.handoff_attempted:
            notes.append("OpenClaw handoff was attempted but not verified as accepted.")

    if reminder_action.included:
        if reminder_action.send_succeeded:
            notes.append("Reminder digest was sent to Slack and accepted by the Slack API.")
        elif reminder_action.send_attempted:
            notes.append("Reminder digest send was attempted but not confirmed successful.")
        else:
            notes.append("Reminder digest is prepared/staged only and has not been sent externally.")

    if exec_brief_action.included:
        notes.append(
            "Execution brief package is operator-facing guidance only; it does not trigger OpenClaw by itself."
        )

    if action_mode == "preview_only":
        notes.append("preview_only mode blocks external send/handoff attempts.")
    if response_package == "slack_package":
        notes.append("Slack output reflects draft/send state only; channel delivery is never implied without API acceptance.")
    if response_package == "exec_brief_package":
        notes.append("Workbench path guidance is informational and remains operator-driven.")
    return notes


def _resolve_execution_status(
    *,
    action_mode: Literal["auto", "preview_only", "execute"],
    reminder_action: FounderCommandReminderAction,
    slack_action: FounderCommandSlackAction,
    openclaw_action: FounderCommandOpenClawAction,
) -> Literal[
    "preview_prepared",
    "staged_for_execution",
    "execution_attempted",
    "execution_verified_partial",
]:
    if action_mode == "preview_only":
        return "preview_prepared"

    verified = reminder_action.send_succeeded or slack_action.send_succeeded or openclaw_action.handoff_verified
    attempted = reminder_action.send_attempted or slack_action.send_attempted or openclaw_action.handoff_attempted
    included_actions = reminder_action.included or slack_action.included or openclaw_action.included

    if verified:
        return "execution_verified_partial"
    if attempted:
        return "execution_attempted"
    if included_actions:
        return "staged_for_execution"
    return "preview_prepared"


def _dedupe_preserve_order(items: list[str]) -> list[str]:
    counts = Counter()
    deduped: list[str] = []
    for item in items:
        if counts[item] > 0:
            continue
        counts[item] += 1
        deduped.append(item)
    return deduped
