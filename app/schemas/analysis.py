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
    type: str
    priority: RoutePriority
    reason: str
    action_summary: str | None = None
    owner_hint: str | None = None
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
    contracts_affected: int
    issue_code: str | None = None
    issue_label: str | None = None
    reason: str
    systems_touched: list[str] = Field(default_factory=list)
    justpaid_writeback_supported: bool
    orchestration_payload: dict[str, Any] = Field(default_factory=dict)
    execution_notes: list[str] = Field(default_factory=list)
