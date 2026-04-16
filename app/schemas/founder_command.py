from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

FounderCommandIntent = Literal[
    "remind_me_later",
    "send_slack_update",
    "prepare_follow_through",
    "prepare_exec_brief",
]
FounderCommandMode = Literal["auto", "preview_only", "execute"]
FounderExecutionStatus = Literal[
    "preview_prepared",
    "staged_for_execution",
    "execution_attempted",
    "execution_verified_partial",
]
FounderCommandResponsePackage = Literal[
    "reminder_package",
    "slack_package",
    "follow_through_package",
    "exec_brief_package",
]
FounderCommandReasoningMode = Literal["deterministic", "openclaw_assisted"]


class FounderCommandRequest(BaseModel):
    command_text: str = Field(min_length=1)
    intent_hint: FounderCommandIntent | None = None
    preset_intent: FounderCommandIntent | None = None
    selected_contract_ids: list[str] = Field(default_factory=list)
    selected_run_id: str | None = None
    action_mode: FounderCommandMode = "auto"


class FounderCommandContractInScope(BaseModel):
    contract_id: str
    customer_name: str | None = None
    readiness_status: str = "unknown"
    risk_level: str = "unknown"
    contract_amount: float | None = None


class FounderCommandRunSelection(BaseModel):
    run_id: str | None = None
    source: Literal["created", "used", "none"] = "none"
    status: str | None = None
    summary: str | None = None


class FounderCommandSlackAction(BaseModel):
    included: bool = False
    delivery_stage: str | None = None
    send_attempted: bool = False
    send_succeeded: bool = False
    send_outcome_status: Literal["sent", "staged", "failed", "not_sent"] | None = None
    send_outcome_reason: str | None = None
    channel: str | None = None
    audience: str | None = None
    message_text: str | None = None
    provider_response_summary: str | None = None
    notes: list[str] = Field(default_factory=list)


class FounderCommandOpenClawAction(BaseModel):
    included: bool = False
    action_type: str | None = None
    orchestration_status: str | None = None
    execution_mode: str | None = None
    execution_id: str | None = None
    summary: str | None = None
    simulation_only: bool = True
    handoff_attempted: bool = False
    handoff_verified: bool = False
    runtime_connected: bool | None = None
    notes: list[str] = Field(default_factory=list)


class FounderCommandReminderAction(BaseModel):
    included: bool = False
    reminder_title: str | None = None
    reminder_message: str | None = None
    top_of_mind: str | None = None
    needs_attention_now: str | None = None
    recommended_next_move: str | None = None
    suggested_revisit_time: str | None = None
    digest_text: str | None = None
    delivery_stage: str | None = None
    send_attempted: bool = False
    send_succeeded: bool = False
    send_outcome_status: Literal["sent", "staged", "failed"] | None = None
    send_outcome_reason: str | None = None
    delivery_channel: str | None = None
    owner_lane: str | None = None
    follow_up_channel: str | None = None
    next_follow_up_date: str | None = None
    cadence: str | None = None
    escalation_if_unresolved_by: str | None = None


class FounderCommandExecBriefAction(BaseModel):
    included: bool = False
    brief_headline: str | None = None
    brief_summary: str | None = None
    workbench_path: str | None = None
    route_action_type: str | None = None
    route_issue_label: str | None = None
    route_owner_lane: str | None = None
    openclaw_route_mode: str | None = None
    next_operator_step: str | None = None


class FounderCommandResponse(BaseModel):
    intent_interpreted: FounderCommandIntent
    response_package: FounderCommandResponsePackage
    recommended_action: str
    next_operator_moves: list[str] = Field(default_factory=list)
    contracts_in_scope: list[FounderCommandContractInScope] = Field(default_factory=list)
    run_created_or_used: FounderCommandRunSelection = Field(default_factory=FounderCommandRunSelection)
    reminder_action: FounderCommandReminderAction = Field(default_factory=FounderCommandReminderAction)
    slack_action: FounderCommandSlackAction = Field(default_factory=FounderCommandSlackAction)
    openclaw_action: FounderCommandOpenClawAction = Field(default_factory=FounderCommandOpenClawAction)
    exec_brief_action: FounderCommandExecBriefAction = Field(default_factory=FounderCommandExecBriefAction)
    founder_summary_message: str
    execution_status: FounderExecutionStatus
    reasoning_mode_used: FounderCommandReasoningMode = "deterministic"
    reasoning_attempted: bool = False
    reasoning_succeeded: bool = False
    reasoning_summary: str = "Deterministic reasoning used."
    truth_notes: list[str] = Field(default_factory=list)
