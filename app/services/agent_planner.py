from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any, Literal

import httpx

from app.clients.justpaid import JustPaidClient
from app.core.config import Settings
from app.schemas.agent import (
    AgentCommunicationAction,
    AgentContractInScope,
    AgentFollowUp,
    AgentIssueInScope,
    AgentOpenClawPlan,
    AgentPlanRequest,
    AgentPlanResponse,
    AgentTask,
    IntentType,
)
from app.schemas.analysis import (
    ActionBatchPreviewRequest,
    ActionPreviewRequest,
    ActionPreviewResponse,
    GroupedIssue,
    OrchestrationSourceContext,
    RouteAction,
)
from app.schemas.contract import ContractDetailResponse
from app.services.action_preview import build_action_preview, build_batch_action_preview
from app.services.contract_enrichment import enrich_contracts_with_details
from app.services.demo_scope import filter_contracts_for_demo_scope
from app.services.portfolio_decision import (
    PortfolioContractEvaluation,
    build_portfolio_route_actions,
    compute_portfolio_contract_decisions,
    resolve_issue_label,
    resolve_issue_owner_hint,
)

MAX_TRANSCRIPT_CONTEXT = 3000


@dataclass
class _RouteActionOption:
    route_action_id: str
    action: RouteAction


async def build_agent_plan(
    *,
    request: AgentPlanRequest,
    client: JustPaidClient,
    settings: Settings,
    run_id: str,
    created_at: str,
) -> AgentPlanResponse:
    instruction = request.instruction.strip()
    contracts = await _fetch_enriched_contracts(client=client, settings=settings)
    computed = compute_portfolio_contract_decisions(contracts=contracts)
    route_action_options = _build_route_action_options(
        route_actions=build_portfolio_route_actions(contracts=contracts).actions
    )
    selected_route_action = _resolve_route_action(
        requested_route_action_id=request.route_action_id,
        requested_issue_code=request.issue_code,
        options=route_action_options,
    )
    issues_in_scope = _resolve_issues_in_scope(
        request=request,
        grouped_issues=computed.grouped_issues,
        selected_route_action=selected_route_action,
    )
    contracts_in_scope = _resolve_contracts_in_scope(
        request=request,
        issues_in_scope=issues_in_scope,
        evaluations=computed.evaluations,
        fallback_contract_ids=[item.contract_id for item in computed.top_priority_contracts],
    )
    intent_type = _infer_intent_type(request=request, instruction=instruction)
    goal = _build_goal(instruction)
    openclaw_plan = _build_openclaw_plan(
        request=request,
        contracts_in_scope=contracts_in_scope,
        issues_in_scope=issues_in_scope,
        selected_route_action=selected_route_action,
    )
    urgency = _determine_urgency(
        contracts_in_scope=contracts_in_scope,
        openclaw_plan=openclaw_plan,
    )
    communication_actions = _build_communication_actions(
        request=request,
        intent_type=intent_type,
        contracts_in_scope=contracts_in_scope,
        issues_in_scope=issues_in_scope,
        openclaw_plan=openclaw_plan,
        selected_route_action=selected_route_action,
        urgency=urgency,
    )
    deterministic_summary = _build_deterministic_summary(
        intent_type=intent_type,
        contracts_in_scope=contracts_in_scope,
        issues_in_scope=issues_in_scope,
        openclaw_plan=openclaw_plan,
    )
    summary, communication_actions, llm_enhanced = await _maybe_enhance_plan_copy(
        deterministic_summary=deterministic_summary,
        deterministic_communication_actions=communication_actions,
        request=request,
        contracts_in_scope=contracts_in_scope,
        issues_in_scope=issues_in_scope,
        openclaw_plan=openclaw_plan,
        settings=settings,
    )

    tasks = _build_tasks(
        intent_type=intent_type,
        contracts_in_scope=contracts_in_scope,
        issues_in_scope=issues_in_scope,
        openclaw_plan=openclaw_plan,
    )
    follow_up = _build_follow_up(
        created_at=created_at,
        intent_type=intent_type,
        contracts_in_scope=contracts_in_scope,
        issues_in_scope=issues_in_scope,
        openclaw_plan=openclaw_plan,
        urgency=urgency,
    )

    return AgentPlanResponse(
        run_id=run_id,
        created_at=created_at,
        updated_at=created_at,
        instruction=instruction,
        transcript_text=request.transcript_text,
        selected_context=request.selected_context(),
        goal=goal,
        intent_type=intent_type,
        summary=summary,
        contracts_in_scope=contracts_in_scope,
        issues_in_scope=issues_in_scope,
        tasks=tasks,
        communication_actions=communication_actions,
        follow_up=follow_up,
        openclaw_plan=openclaw_plan,
        llm_enhanced=llm_enhanced,
    )


async def _fetch_enriched_contracts(
    *,
    client: JustPaidClient,
    settings: Settings,
) -> list[ContractDetailResponse]:
    contracts_raw = await client.list_contracts()
    scoped = filter_contracts_for_demo_scope(contracts=contracts_raw, settings=settings)
    return await enrich_contracts_with_details(
        client=client,
        contracts_raw=scoped,
        concurrency_limit=settings.portfolio_detail_fetch_concurrency,
    )


def _build_route_action_options(*, route_actions: list[RouteAction]) -> list[_RouteActionOption]:
    return [
        _RouteActionOption(
            route_action_id=action.route_action_id or _build_route_action_id(idx, action),
            action=action,
        )
        for idx, action in enumerate(route_actions)
    ]


def _build_route_action_id(index: int, action: RouteAction) -> str:
    issue_key = action.issue_code or "general"
    normalized = f"route_action_{index + 1}_{action.type}_{issue_key}"
    return normalized.replace("-", "_")


def _resolve_route_action(
    *,
    requested_route_action_id: str | None,
    requested_issue_code: str | None,
    options: list[_RouteActionOption],
) -> _RouteActionOption | None:
    if requested_route_action_id:
        for option in options:
            if option.route_action_id == requested_route_action_id:
                return option
    if requested_issue_code:
        for option in options:
            if option.action.issue_code == requested_issue_code:
                return option
    return options[0] if options else None


def _resolve_issues_in_scope(
    *,
    request: AgentPlanRequest,
    grouped_issues: list[GroupedIssue],
    selected_route_action: _RouteActionOption | None,
) -> list[AgentIssueInScope]:
    selected: list[GroupedIssue] = []

    if request.issue_code:
        selected.extend([item for item in grouped_issues if item.issue_code == request.issue_code])

    if request.grouped_issue_label:
        normalized_label = request.grouped_issue_label.strip().lower()
        selected.extend(
            [item for item in grouped_issues if item.label.strip().lower() == normalized_label]
        )

    if not selected and selected_route_action and selected_route_action.action.issue_code:
        selected.extend(
            [
                item
                for item in grouped_issues
                if item.issue_code == selected_route_action.action.issue_code
            ]
        )

    if not selected and request.issue_code:
        selected.append(
            GroupedIssue(
                issue_code=request.issue_code,
                label=resolve_issue_label(request.issue_code)
                or request.issue_code.replace("_", " ").strip().title(),
                count=0,
                estimated_value_at_risk=0.0,
                severity_rank=1,
                contract_ids=[],
            )
        )
    elif not selected and request.grouped_issue_label:
        selected.append(
            GroupedIssue(
                issue_code=request.issue_code or "manual_issue_scope",
                label=request.grouped_issue_label,
                count=0,
                estimated_value_at_risk=0.0,
                severity_rank=1,
                contract_ids=[],
            )
        )
    elif not selected and grouped_issues:
        selected.append(grouped_issues[0])

    deduped: list[AgentIssueInScope] = []
    seen: set[tuple[str | None, str]] = set()
    for issue in selected[:3]:
        key = (issue.issue_code, issue.label)
        if key in seen:
            continue
        seen.add(key)
        deduped.append(
            AgentIssueInScope(
                issue_code=issue.issue_code,
                issue_label=issue.label,
                contracts_affected=issue.count,
                contract_ids=issue.contract_ids,
            )
        )
    return deduped


def _resolve_contracts_in_scope(
    *,
    request: AgentPlanRequest,
    issues_in_scope: list[AgentIssueInScope],
    evaluations: list[PortfolioContractEvaluation],
    fallback_contract_ids: list[str],
) -> list[AgentContractInScope]:
    by_contract_id = {
        row.contract.uuid: row
        for row in evaluations
        if getattr(row.contract, "uuid", None)
    }

    candidate_ids: list[str] = []
    if request.contract_ids:
        candidate_ids = request.contract_ids[:8]
        if request.contract_id:
            candidate_ids = [request.contract_id, *candidate_ids]
    elif request.contract_id:
        candidate_ids = [request.contract_id]
    elif issues_in_scope and issues_in_scope[0].contract_ids:
        candidate_ids = issues_in_scope[0].contract_ids[:5]
    elif fallback_contract_ids:
        candidate_ids = fallback_contract_ids[:3]
    elif by_contract_id:
        candidate_ids = list(by_contract_id.keys())[:3]

    candidate_ids = _dedupe_non_empty(candidate_ids)
    contracts: list[AgentContractInScope] = []

    for contract_id in candidate_ids:
        row = by_contract_id.get(contract_id)
        if row is None:
            contracts.append(AgentContractInScope(contract_id=contract_id))
            continue
        contracts.append(
            AgentContractInScope(
                contract_id=contract_id,
                customer_name=row.contract.customer_name,
                readiness_status=row.readiness.status,
                risk_level=row.readiness.risk_level,
                contract_amount=row.contract.contract_amount,
            )
        )

    return contracts


def _infer_intent_type(*, request: AgentPlanRequest, instruction: str) -> IntentType:
    lowered = instruction.lower()
    if request.route_action_id or any(keyword in lowered for keyword in {"execute", "trigger", "handoff", "orchestrate"}):
        return "execution_handoff"
    if request.issue_code or request.grouped_issue_label or any(
        keyword in lowered for keyword in {"issue", "risk", "blocker", "remediate", "triage"}
    ):
        return "issue_remediation"
    if request.contract_id:
        return "contract_follow_through"
    if any(keyword in lowered for keyword in {"implementation", "customer", "follow-up", "follow up"}):
        return "implementation_coordination"
    return "portfolio_follow_through"


def _build_goal(instruction: str) -> str:
    compact = " ".join(instruction.split()).strip()
    if len(compact) <= 200:
        return compact
    return f"{compact[:197]}..."


def _build_openclaw_plan(
    *,
    request: AgentPlanRequest,
    contracts_in_scope: list[AgentContractInScope],
    issues_in_scope: list[AgentIssueInScope],
    selected_route_action: _RouteActionOption | None,
) -> AgentOpenClawPlan:
    contract_ids = _dedupe_non_empty([item.contract_id for item in contracts_in_scope])
    issue = issues_in_scope[0] if issues_in_scope else None
    issue_code = issue.issue_code if issue is not None else request.issue_code
    issue_label = issue.issue_label if issue is not None else request.grouped_issue_label

    action_type = selected_route_action.action.type if selected_route_action else _default_action_type(
        contract_ids=contract_ids,
        issue_code=issue_code,
    )
    owner_lane = (
        request.owner_lane
        or (
            selected_route_action.action.owner_hint
            if selected_route_action and selected_route_action.action.owner_hint
            else resolve_issue_owner_hint(issue_code)
        )
    )
    source_context = _resolve_source_context(
        request=request,
        selected_route_action=selected_route_action,
        contract_ids=contract_ids,
    )
    preview = _build_preview_for_openclaw(
        action_type=action_type,
        contract_ids=contract_ids,
        issue_code=issue_code,
    )
    approval_required = bool(
        preview.orchestration_payload.get("approval_required", preview.execution_mode != "auto")
    )

    return AgentOpenClawPlan(
        action_type=action_type,
        source_context=source_context,
        owner_lane=owner_lane,
        contract_ids=contract_ids,
        issue_code=issue_code,
        issue_label=issue_label or resolve_issue_label(issue_code),
        approval_required=approval_required,
        systems_touched=preview.systems_touched,
        dry_run_default=True,
        route_action_id=selected_route_action.route_action_id if selected_route_action else None,
    )


def _default_action_type(*, contract_ids: list[str], issue_code: str | None) -> str:
    if issue_code:
        return "request_billing_review"
    if len(contract_ids) > 1:
        return "create_review_batch"
    if len(contract_ids) == 1:
        return "prioritize_contract_review"
    return "notify_slack"


def _resolve_source_context(
    *,
    request: AgentPlanRequest,
    selected_route_action: _RouteActionOption | None,
    contract_ids: list[str],
) -> OrchestrationSourceContext:
    if request.route_action_id and selected_route_action:
        return "route_action"
    if request.issue_code or request.grouped_issue_label:
        return "grouped_issue"
    if len(contract_ids) > 1:
        return "manual_batch"
    return "contract_analysis"


def _build_preview_for_openclaw(
    *,
    action_type: str,
    contract_ids: list[str],
    issue_code: str | None,
) -> ActionPreviewResponse:
    if len(contract_ids) > 1:
        return build_batch_action_preview(
            ActionBatchPreviewRequest(
                action_type=action_type,
                contract_ids=contract_ids,
                issue_code=issue_code,
            )
        )
    return build_action_preview(
        ActionPreviewRequest(
            action_type=action_type,
            contract_id=contract_ids[0] if contract_ids else None,
            issue_code=issue_code,
        )
    )


def _build_deterministic_summary(
    *,
    intent_type: IntentType,
    contracts_in_scope: list[AgentContractInScope],
    issues_in_scope: list[AgentIssueInScope],
    openclaw_plan: AgentOpenClawPlan,
) -> str:
    contract_count = len(contracts_in_scope)
    issue_snippet = issues_in_scope[0].issue_label if issues_in_scope else "no clustered issue selected"
    return (
        f"Prepared an {intent_type.replace('_', ' ')} plan across {contract_count} contract(s). "
        f"Primary issue context: {issue_snippet}. "
        f"Recommended orchestration handoff uses '{openclaw_plan.action_type}' "
        f"({openclaw_plan.source_context}) in dry-run mode by default."
    )


def _build_tasks(
    *,
    intent_type: IntentType,
    contracts_in_scope: list[AgentContractInScope],
    issues_in_scope: list[AgentIssueInScope],
    openclaw_plan: AgentOpenClawPlan,
) -> list[AgentTask]:
    contract_count = max(1, len(contracts_in_scope))
    primary_issue = issues_in_scope[0].issue_label if issues_in_scope else "portfolio execution drift"

    return [
        AgentTask(
            task_id="task_1_scope_alignment",
            title=f"Confirm owner-lane coverage for {contract_count} contract(s) in scope",
            owner_lane="ops",
            rationale="Ensures deterministic context alignment before orchestration handoff.",
        ),
        AgentTask(
            task_id="task_2_remediation_plan",
            title=f"Prepare remediation sequence for '{primary_issue.lower()}'",
            owner_lane=openclaw_plan.owner_lane,
            rationale=(
                "Translates existing grouped-issue and route-action context into an execution-ready plan."
            ),
        ),
        AgentTask(
            task_id="task_3_handoff_packet",
            title=f"Assemble OpenClaw handoff packet ({openclaw_plan.action_type})",
            owner_lane=openclaw_plan.owner_lane,
            rationale=(
                "Keeps dry-run and optional real handoff paths aligned with the same normalized payload contract."
            ),
        ),
        AgentTask(
            task_id="task_4_operating_loop",
            title="Define weekly follow-through loop for founder/CTO review",
            owner_lane="leadership",
            rationale=(
                f"Supports {intent_type.replace('_', ' ')} by tracking execution outcomes and unresolved dependencies."
            ),
        ),
    ]


def _build_communication_actions(
    *,
    request: AgentPlanRequest,
    intent_type: IntentType,
    contracts_in_scope: list[AgentContractInScope],
    issues_in_scope: list[AgentIssueInScope],
    openclaw_plan: AgentOpenClawPlan,
    selected_route_action: _RouteActionOption | None,
    urgency: str,
) -> list[AgentCommunicationAction]:
    primary_issue = issues_in_scope[0].issue_label if issues_in_scope else "execution readiness"
    contract_count = max(1, len(contracts_in_scope))
    contract_ids = ", ".join(item.contract_id for item in contracts_in_scope[:3]) or "selected contracts"
    customer_names = _dedupe_non_empty(
        [item.customer_name or "" for item in contracts_in_scope if item.customer_name]
    )
    customer_scope = ", ".join(customer_names[:3]) if customer_names else "customers in scope"
    send_timing = _recommended_send_timing(urgency)
    route_context = selected_route_action.route_action_id if selected_route_action else None
    context_reference = route_context or openclaw_plan.source_context
    communication_actions: list[AgentCommunicationAction] = []

    slack_purpose = "Align implementation owners on immediate execution and follow-through."
    communication_actions.append(
        AgentCommunicationAction(
            channel="slack_internal",
            audience="#implementation-ops",
            purpose=slack_purpose,
            message_goal=slack_purpose,
            subject=None,
            draft=(
                f"[ImplementationOS] {urgency.upper()} follow-through plan for {contract_count} contract(s) "
                f"({contract_ids}). Primary issue: {primary_issue}. Owner lane: {openclaw_plan.owner_lane}. "
                f"OpenClaw action proposal: {openclaw_plan.action_type} ({openclaw_plan.source_context}, "
                f"dry_run_default={openclaw_plan.dry_run_default})."
            ),
            recommended_send_timing=send_timing,
            urgency=urgency,
            owner_lane=openclaw_plan.owner_lane,
            context_reference=context_reference,
        )
    )

    email_purpose = "Keep founder/CTO synced on execution scope, risk, and next operator action."
    communication_actions.append(
        AgentCommunicationAction(
            channel="email_internal",
            audience="founder_cto",
            purpose=email_purpose,
            message_goal=email_purpose,
            subject=f"ImplementationOS plan update: {primary_issue}",
            draft=(
                f"ImplementationOS prepared a {intent_type.replace('_', ' ')} plan for {contract_count} contract(s) "
                f"covering {customer_scope}. Primary issue cluster: {primary_issue}. "
                f"Proposed owner lane: {openclaw_plan.owner_lane}. Next orchestration step: "
                f"{openclaw_plan.action_type} (approval_required={openclaw_plan.approval_required}). "
                f"Selected context route_action_id={route_context or 'n/a'}; issue_code={openclaw_plan.issue_code or 'n/a'}."
            ),
            recommended_send_timing=send_timing,
            urgency=urgency,
            owner_lane="leadership",
            context_reference=context_reference,
        ),
    )

    if _should_include_customer_update(
        request=request,
        intent_type=intent_type,
        customer_names=customer_names,
        issues_in_scope=issues_in_scope,
    ):
        customer_purpose = (
            "Provide a cautious customer-facing progress touchpoint without overcommitting on execution timing."
        )
        communication_actions.append(
            AgentCommunicationAction(
                channel="email_customer",
                audience=", ".join(customer_names[:2]) if customer_names else "customer_contact",
                purpose=customer_purpose,
                message_goal=customer_purpose,
                subject=f"Implementation follow-up on {primary_issue.lower()}",
                draft=(
                    f"Hi team, quick update from our implementation operations review: "
                    f"we are actively tracking {primary_issue.lower()} for your account and aligning the next steps. "
                    f"Our ops lane owner is {openclaw_plan.owner_lane}, and we will share a concrete implementation "
                    "checkpoint in the next update window after internal validation."
                ),
                recommended_send_timing="after_internal_alignment",
                urgency="medium" if urgency == "high" else urgency,
                owner_lane=openclaw_plan.owner_lane,
                context_reference=context_reference,
            )
        )

    return communication_actions


def _determine_urgency(
    *,
    contracts_in_scope: list[AgentContractInScope],
    openclaw_plan: AgentOpenClawPlan,
) -> Literal["low", "medium", "high"]:
    has_blocked = any(item.readiness_status == "blocked" for item in contracts_in_scope)
    has_high_risk = any(item.risk_level == "high" for item in contracts_in_scope)
    has_review_required = any(item.readiness_status == "review_required" for item in contracts_in_scope)
    has_medium_risk = any(item.risk_level == "medium" for item in contracts_in_scope)

    if has_blocked or has_high_risk:
        return "high"
    if openclaw_plan.approval_required or has_review_required or has_medium_risk:
        return "medium"
    return "low"


def _recommended_send_timing(urgency: str) -> str:
    if urgency == "high":
        return "immediately"
    if urgency == "medium":
        return "within_4_hours"
    return "today"


def _should_include_customer_update(
    *,
    request: AgentPlanRequest,
    intent_type: IntentType,
    customer_names: list[str],
    issues_in_scope: list[AgentIssueInScope],
) -> bool:
    if not customer_names:
        return False
    if request.contract_id:
        return True
    if intent_type in {"contract_follow_through", "implementation_coordination"}:
        return True
    return intent_type == "issue_remediation" and bool(issues_in_scope)


def _extract_plan_date(created_at: str) -> date:
    try:
        normalized = created_at.replace("Z", "+00:00")
        parsed = datetime.fromisoformat(normalized)
        return parsed.date()
    except ValueError:
        return datetime.utcnow().date()


def _build_follow_up(
    *,
    created_at: str,
    intent_type: IntentType,
    contracts_in_scope: list[AgentContractInScope],
    issues_in_scope: list[AgentIssueInScope],
    openclaw_plan: AgentOpenClawPlan,
    urgency: str,
) -> list[AgentFollowUp]:
    plan_date = _extract_plan_date(created_at)
    primary_issue = issues_in_scope[0].issue_label if issues_in_scope else "execution flow quality"
    contract_count = max(1, len(contracts_in_scope))

    if urgency == "high":
        next_days = 1
        cadence = "daily"
        escalation_days = 3
        follow_up_channel = "slack_internal"
    elif urgency == "medium":
        next_days = 2
        cadence = "weekly"
        escalation_days = 6
        follow_up_channel = "email_internal"
    else:
        next_days = 4
        cadence = "biweekly"
        escalation_days = 10
        follow_up_channel = "email_internal"

    first_next_date = (plan_date + timedelta(days=next_days)).isoformat()
    first_escalation = (plan_date + timedelta(days=escalation_days)).isoformat()
    leadership_next_date = (plan_date + timedelta(days=max(next_days, 7))).isoformat()
    leadership_escalation = (plan_date + timedelta(days=max(escalation_days, 14))).isoformat()

    return [
        AgentFollowUp(
            timing=f"{next_days * 24}_hours",
            owner_lane=openclaw_plan.owner_lane,
            trigger="after_plan_publish",
            success_criteria=(
                f"Owner lane confirms task ownership and status movement for {contract_count} contract(s)."
            ),
            next_follow_up_date=first_next_date,
            cadence=cadence,
            follow_up_channel=follow_up_channel,
            escalation_if_unresolved_by=first_escalation,
            escalation_reason=(
                f"{primary_issue} remains unresolved and blocks confident execution handoff."
            ),
            urgency=urgency,
        ),
        AgentFollowUp(
            timing="7_days",
            owner_lane="leadership",
            trigger="weekly_operating_review",
            success_criteria=(
                f"Leadership confirms execution trend improvement for {intent_type.replace('_', ' ')} outcomes."
            ),
            next_follow_up_date=leadership_next_date,
            cadence="weekly",
            follow_up_channel="email_internal",
            escalation_if_unresolved_by=leadership_escalation,
            escalation_reason=(
                f"No meaningful progress across {contract_count} contract(s) tied to '{primary_issue.lower()}'."
            ),
            urgency="high" if urgency == "high" else "medium",
        ),
    ]


async def _maybe_enhance_plan_copy(
    *,
    deterministic_summary: str,
    deterministic_communication_actions: list[AgentCommunicationAction],
    request: AgentPlanRequest,
    contracts_in_scope: list[AgentContractInScope],
    issues_in_scope: list[AgentIssueInScope],
    openclaw_plan: AgentOpenClawPlan,
    settings: Settings,
) -> tuple[str, list[AgentCommunicationAction], bool]:
    if not settings.openai_api_key:
        return deterministic_summary, deterministic_communication_actions, False

    payload = {
        "model": settings.openai_model,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {
                "role": "system",
                "content": (
                    "You are an implementation chief-of-staff planner. Return concise, factual planning copy "
                    "that stays fully faithful to deterministic context. Do not invent actions, outcomes, or data."
                ),
            },
            {
                "role": "user",
                "content": json.dumps(
                    {
                        "instruction": request.instruction.strip(),
                        "transcript_excerpt": (request.transcript_text or "").strip()[:MAX_TRANSCRIPT_CONTEXT],
                        "deterministic_summary": deterministic_summary,
                        "contracts_in_scope": [row.model_dump() for row in contracts_in_scope],
                        "issues_in_scope": [row.model_dump() for row in issues_in_scope],
                        "openclaw_plan": openclaw_plan.model_dump(),
                        "deterministic_communication_actions": [
                            action.model_dump() for action in deterministic_communication_actions
                        ],
                        "output_contract": {
                            "summary": "string",
                            "communication_actions": [
                                {
                                    "channel": "string",
                                    "audience": "string",
                                    "subject": "string|null",
                                    "draft": "string",
                                    "recommended_send_timing": "string",
                                }
                            ],
                        },
                        "constraints": [
                            "Keep summary to 1-2 sentences.",
                            "Keep communication actions in same order as provided.",
                            "Do not change channels or audiences.",
                            "No fabricated commitments.",
                            "Do not alter factual scope.",
                        ],
                    }
                ),
            },
        ],
    }

    completion = await _call_openai_chat(payload=payload, settings=settings)
    if completion is None:
        return deterministic_summary, deterministic_communication_actions, False

    parsed = _parse_json_object(completion)
    if parsed is None:
        return deterministic_summary, deterministic_communication_actions, False

    summary = _extract_summary_from_value(parsed.get("summary"), deterministic_summary)
    communication_actions = _merge_communication_overrides(
        baseline=deterministic_communication_actions,
        overrides=parsed.get("communication_actions"),
    )

    llm_enhanced = (
        summary != deterministic_summary
        or any(
            updated.draft != baseline.draft or updated.subject != baseline.subject
            for baseline, updated in zip(deterministic_communication_actions, communication_actions)
        )
    )
    return summary, communication_actions, llm_enhanced


async def _call_openai_chat(*, payload: dict[str, Any], settings: Settings) -> str | None:
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(settings.openai_timeout_seconds)) as http_client:
            response = await http_client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.openai_api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            response.raise_for_status()
            data = response.json()
    except (httpx.HTTPError, ValueError):
        return None

    try:
        return str(data["choices"][0]["message"]["content"]).strip()
    except (KeyError, IndexError, TypeError):
        return None


def _extract_summary_from_value(value: Any, fallback: str) -> str:
    if isinstance(value, str):
        compact = " ".join(value.split()).strip()
        if compact:
            return compact[:500]
    return fallback


def _merge_communication_overrides(
    *,
    baseline: list[AgentCommunicationAction],
    overrides: Any,
) -> list[AgentCommunicationAction]:
    if not isinstance(overrides, list):
        return baseline

    merged: list[AgentCommunicationAction] = []
    for index, action in enumerate(baseline):
        raw_override = overrides[index] if index < len(overrides) else None
        if not isinstance(raw_override, dict):
            merged.append(action)
            continue

        if raw_override.get("channel") and str(raw_override.get("channel")) != action.channel:
            merged.append(action)
            continue
        if raw_override.get("audience") and str(raw_override.get("audience")) != action.audience:
            merged.append(action)
            continue

        draft = _coerce_optional_text(raw_override.get("draft")) or action.draft
        subject = _coerce_optional_text(raw_override.get("subject"))
        recommended_send_timing = (
            _coerce_optional_text(raw_override.get("recommended_send_timing"))
            or action.recommended_send_timing
        )

        merged.append(
            action.model_copy(
                update={
                    "draft": draft,
                    "subject": subject if subject is not None else action.subject,
                    "recommended_send_timing": recommended_send_timing,
                }
            )
        )
    return merged


def _coerce_optional_text(value: Any) -> str | None:
    if isinstance(value, str):
        compact = " ".join(value.split()).strip()
        if compact:
            return compact
    return None


def _parse_json_object(content: str) -> dict[str, Any] | None:
    text = content.strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text.startswith("json"):
            text = text[4:].strip()
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        return None
    if isinstance(parsed, dict):
        return parsed
    return None


def _dedupe_non_empty(values: list[str]) -> list[str]:
    deduped: list[str] = []
    for value in values:
        if not value:
            continue
        if value not in deduped:
            deduped.append(value)
    return deduped
