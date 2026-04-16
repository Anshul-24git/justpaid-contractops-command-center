from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.analysis import OrchestrationSourceContext

IntentType = Literal[
    "portfolio_follow_through",
    "contract_follow_through",
    "issue_remediation",
    "execution_handoff",
    "implementation_coordination",
]
AgentRunStatus = Literal[
    "planned",
    "communications_prepared",
    "follow_up_scheduled",
    "escalation_pending",
    "resolved",
]
AgentRunActivityType = Literal[
    "created",
    "communications_prepared",
    "follow_up_scheduled",
    "status_changed",
    "escalation_pending",
    "resolved",
]


class AgentPlanContextSelection(BaseModel):
    contract_id: str | None = None
    contract_ids: list[str] = Field(default_factory=list)
    issue_code: str | None = None
    grouped_issue_label: str | None = None
    route_action_id: str | None = None
    owner_lane: str | None = None


class AgentPlanRequest(BaseModel):
    instruction: str = Field(min_length=1)
    transcript_text: str | None = None
    contract_id: str | None = None
    contract_ids: list[str] = Field(default_factory=list)
    issue_code: str | None = None
    grouped_issue_label: str | None = None
    route_action_id: str | None = None
    owner_lane: str | None = None

    def selected_context(self) -> AgentPlanContextSelection:
        return AgentPlanContextSelection(
            contract_id=self.contract_id,
            contract_ids=self.contract_ids,
            issue_code=self.issue_code,
            grouped_issue_label=self.grouped_issue_label,
            route_action_id=self.route_action_id,
            owner_lane=self.owner_lane,
        )


class AgentBulkRunRequest(BaseModel):
    grouped_issue_label: str | None = None
    issue_code: str | None = None
    owner_lane: str | None = None
    contract_ids: list[str] = Field(default_factory=list)
    instruction: str | None = None
    transcript_text: str | None = None

    @model_validator(mode="after")
    def validate_grouped_issue_context(self) -> "AgentBulkRunRequest":
        if not self.grouped_issue_label and not self.issue_code:
            raise ValueError("Either grouped_issue_label or issue_code must be provided.")
        return self


class AgentContractInScope(BaseModel):
    contract_id: str
    customer_name: str | None = None
    readiness_status: str = "unknown"
    risk_level: str = "unknown"
    contract_amount: float | None = None


class AgentIssueInScope(BaseModel):
    issue_code: str | None = None
    issue_label: str
    contracts_affected: int = 0
    contract_ids: list[str] = Field(default_factory=list)


class AgentTask(BaseModel):
    task_id: str
    title: str
    owner_lane: str
    status: Literal["planned"] = "planned"
    rationale: str


class AgentCommunicationAction(BaseModel):
    channel: str
    audience: str
    purpose: str
    subject: str | None = None
    draft: str
    recommended_send_timing: str
    urgency: Literal["low", "medium", "high"] = "medium"
    owner_lane: str | None = None
    context_reference: str | None = None
    message_goal: str | None = None


class AgentFollowUp(BaseModel):
    timing: str
    owner_lane: str
    trigger: str
    success_criteria: str
    next_follow_up_date: str
    cadence: Literal["daily", "weekly", "biweekly"]
    follow_up_channel: str
    escalation_if_unresolved_by: str
    escalation_reason: str
    urgency: Literal["low", "medium", "high"] = "medium"


class AgentOpenClawPlan(BaseModel):
    action_type: str
    source_context: OrchestrationSourceContext
    owner_lane: str
    contract_ids: list[str] = Field(default_factory=list)
    issue_code: str | None = None
    issue_label: str | None = None
    approval_required: bool
    systems_touched: list[str] = Field(default_factory=list)
    dry_run_default: bool = True
    route_action_id: str | None = None


class AgentPlanResponse(BaseModel):
    run_id: str
    created_at: str
    updated_at: str
    instruction: str
    transcript_text: str | None = None
    selected_context: AgentPlanContextSelection
    status: AgentRunStatus = "planned"
    status_reason: str = ""
    next_status_options: list[AgentRunStatus] = Field(default_factory=list)
    goal: str
    intent_type: IntentType
    summary: str
    contracts_in_scope: list[AgentContractInScope] = Field(default_factory=list)
    issues_in_scope: list[AgentIssueInScope] = Field(default_factory=list)
    tasks: list[AgentTask] = Field(default_factory=list)
    communication_actions: list[AgentCommunicationAction] = Field(default_factory=list)
    follow_up: list[AgentFollowUp] = Field(default_factory=list)
    openclaw_plan: AgentOpenClawPlan
    llm_enhanced: bool = False


class AgentRunListItem(BaseModel):
    run_id: str
    created_at: str
    updated_at: str
    instruction: str
    status: AgentRunStatus
    status_reason: str = ""
    intent_type: IntentType
    goal: str
    summary: str


class AgentRunsResponse(BaseModel):
    count: int
    items: list[AgentRunListItem] = Field(default_factory=list)


class AgentRunActivityItem(BaseModel):
    activity_type: AgentRunActivityType
    occurred_at: str
    title: str
    detail: str | None = None
    status: AgentRunStatus | None = None


class AgentRunActivityResponse(BaseModel):
    run_id: str
    generated_at: str
    status: AgentRunStatus
    status_reason: str
    items: list[AgentRunActivityItem] = Field(default_factory=list)
