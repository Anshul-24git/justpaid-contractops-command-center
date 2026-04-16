from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

RiskLevel = Literal["low", "medium", "high"]
ReadinessStatus = Literal["ready", "review_required", "blocked"]
ConfidenceBucket = Literal["high", "medium", "low"]
IssueSeverity = Literal["blocker", "review", "warning"]
RoutePriority = Literal["low", "medium", "high"]
ExecutionMode = Literal["auto", "approval_required", "manual_review"]
ActionPriority = Literal["low", "medium", "high"]
OrchestrationSourceContext = Literal["contract_analysis", "grouped_issue", "manual_batch", "route_action"]
OrchestrationStatus = Literal[
    "simulated_ready",
    "simulated_pending_approval",
    "simulated_manual_review",
    "submitted_to_openclaw",
]
OrchestrationStepStatus = Literal["completed", "pending", "skipped"]
ApprovalStatus = Literal["pending", "not_required"]
OpenClawSlackNotificationStatus = Literal["staged", "included", "not_included"]


class ReadinessIssue(BaseModel):
    issue_code: str
    label: str
    severity: IssueSeverity
    reason: str


class PrimaryAction(BaseModel):
    action_code: str
    title: str
    detail: str
    priority: ActionPriority


class ContractReadiness(BaseModel):
    status: ReadinessStatus
    risk_level: RiskLevel
    confidence_score: float = Field(ge=0.0, le=1.0)
    blockers: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    recommended_actions: list[str] = Field(default_factory=list)
    primary_actions: list[PrimaryAction] = Field(default_factory=list)
    issue_codes: list[str] = Field(default_factory=list)
    issues: list[ReadinessIssue] = Field(default_factory=list)
    readiness_rationale: str = ""
    confidence_drivers: list[str] = Field(default_factory=list)
    risk_drivers: list[str] = Field(default_factory=list)


class DecisionBrief(BaseModel):
    executive_summary: str
    key_points: list[str] = Field(default_factory=list)
    issues: list[str] = Field(default_factory=list)
    risks: list[str] = Field(default_factory=list)
    recommended_actions: list[str] = Field(default_factory=list)
    why_this_matters: list[str] = Field(default_factory=list)


class WorkflowPayload(BaseModel):
    contractId: str | None = None
    customerName: str | None = None
    readinessStatus: ReadinessStatus
    riskLevel: RiskLevel
    confidenceScore: float = Field(ge=0.0, le=1.0)
    contractAmount: float = 0.0
    paymentTerms: str | None = None
    blockers: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    recommendedActions: list[str] = Field(default_factory=list)
    executiveSummary: str


class ContractAnalysisResponse(BaseModel):
    contract_id: str
    readiness: ContractReadiness
    readiness_rationale: str
    confidence_drivers: list[str] = Field(default_factory=list)
    risk_drivers: list[str] = Field(default_factory=list)
    brief: DecisionBrief
    workflow_payload: WorkflowPayload


class ContractRevenueConfidence(BaseModel):
    contract_id: str
    customer_name: str | None = None
    readiness_status: ReadinessStatus
    risk_level: RiskLevel
    amount: float = 0.0
    confidence_bucket: ConfidenceBucket
    reasons: list[str] = Field(default_factory=list)


class RevenueConfidenceResponse(BaseModel):
    total_contracted_revenue: float
    high_confidence_revenue: float
    medium_confidence_revenue: float
    low_confidence_revenue: float
    contracts: list[ContractRevenueConfidence] = Field(default_factory=list)
    summary: list[str] = Field(default_factory=list)


class PortfolioSummary(BaseModel):
    total_contracts: int = 0
    ready: int = 0
    review_required: int = 0
    blocked: int = 0


class GroupedIssue(BaseModel):
    issue_code: str
    label: str
    count: int
    estimated_value_at_risk: float = 0.0
    severity_rank: int = 1
    contract_ids: list[str] = Field(default_factory=list)


class PriorityContract(BaseModel):
    contract_id: str
    customer_name: str | None = None
    status: ReadinessStatus
    risk_level: RiskLevel
    reason: str


class PortfolioDecisionSummaryResponse(BaseModel):
    portfolio: PortfolioSummary
    grouped_issues: list[GroupedIssue] = Field(default_factory=list)
    top_priority_contracts: list[PriorityContract] = Field(default_factory=list)
    summary: list[str] = Field(default_factory=list)


class RouteAction(BaseModel):
    route_action_id: str | None = None
    type: str
    priority: RoutePriority
    reason: str
    action_summary: str | None = None
    owner_hint: str | None = None
    owner_lane: str | None = None
    contracts_affected: int = 0
    estimated_value_at_risk: float = 0.0
    issue_code: str | None = None
    issue_label: str | None = None
    contract_ids: list[str] = Field(default_factory=list)
    payload: dict[str, Any] = Field(default_factory=dict)


class PortfolioRouteActionsResponse(BaseModel):
    summary: PortfolioSummary
    grouped_issues: list[GroupedIssue] = Field(default_factory=list)
    actions: list[RouteAction] = Field(default_factory=list)


class FounderRevenueView(BaseModel):
    total_contracted_revenue: float = 0.0
    high_confidence_revenue: float = 0.0
    medium_confidence_revenue: float = 0.0
    low_confidence_revenue: float = 0.0
    estimated_revenue_at_risk: float = 0.0


class FounderRecommendedMove(BaseModel):
    title: str
    detail: str
    priority: ActionPriority
    owner_hint: Literal["finance", "ops", "leadership"]
    owner_lane: Literal["finance", "ops", "leadership"] | None = None


class FounderTopContract(BaseModel):
    contract_id: str
    customer_name: str | None = None
    status: ReadinessStatus
    risk_level: RiskLevel
    reason: str


class FounderSummaryResponse(BaseModel):
    headline: str
    subheadline: str
    portfolio_health: PortfolioSummary
    revenue_view: FounderRevenueView
    top_findings: list[str] = Field(default_factory=list)
    recommended_moves: list[FounderRecommendedMove] = Field(default_factory=list)
    top_contracts: list[FounderTopContract] = Field(default_factory=list)


class ActionPreviewRequest(BaseModel):
    action_type: str
    contract_id: str | None = None
    issue_code: str | None = None


class ActionBatchPreviewRequest(BaseModel):
    action_type: str
    contract_ids: list[str] = Field(default_factory=list)
    issue_code: str | None = None


class ActionPreviewResponse(BaseModel):
    action_type: str
    execution_mode: ExecutionMode
    owner_hint: str
    owner_lane: str | None = None
    contracts_affected: int
    issue_code: str | None = None
    issue_label: str | None = None
    reason: str
    systems_touched: list[str] = Field(default_factory=list)
    justpaid_writeback_supported: bool
    orchestration_payload: dict[str, Any] = Field(default_factory=dict)
    execution_notes: list[str] = Field(default_factory=list)


class OpenClawTriggerRequest(BaseModel):
    action_type: str
    source_context: OrchestrationSourceContext
    owner_lane: str | None = None
    contract_ids: list[str] = Field(default_factory=list)
    issue_code: str | None = None
    issue_label: str | None = None
    approval_required: bool | None = None
    systems_touched: list[str] = Field(default_factory=list)
    dry_run: bool = True


class OpenClawExecutionStep(BaseModel):
    step: str
    status: OrchestrationStepStatus
    detail: str


class OpenClawApproval(BaseModel):
    owner_lane: str
    required: bool
    status: ApprovalStatus
    reason: str


class OpenClawTriggerResponse(BaseModel):
    orchestration_status: OrchestrationStatus
    execution_mode: ExecutionMode
    execution_id: str
    summary: str
    staged_action_summary: str = ""
    next_operator_step: str = ""
    slack_notification_status: OpenClawSlackNotificationStatus = "not_included"
    slack_notification_note: str = ""
    runtime_connected: bool | None = None
    handoff_attempted: bool = False
    handoff_verified: bool = False
    simulation_only: bool = True
    execution_steps: list[OpenClawExecutionStep] = Field(default_factory=list)
    approvals: list[OpenClawApproval] = Field(default_factory=list)
    systems_touched: list[str] = Field(default_factory=list)
    payload_echo: dict[str, Any] = Field(default_factory=dict)
    normalized_payload: dict[str, Any] = Field(default_factory=dict)
    openclaw_response: dict[str, Any] | None = None
    openclaw_gateway_response: dict[str, Any] | None = None
    notes: list[str] = Field(default_factory=list)


class OpenClawStatusResponse(BaseModel):
    checked_at: str
    base_url: str
    runtime_connected: bool
    runtime_ready: bool
    auth_configured: bool
    configured_model: str | None = None
    health_endpoint: str | None = None
    health_status_code: int | None = None
    handoff_endpoint: str = "/api/execute"
    handoff_endpoint_reachable: bool | None = None
    handoff_attempted: bool = False
    handoff_verified: bool = False
    simulation_only: bool = True
    notes: list[str] = Field(default_factory=list)
