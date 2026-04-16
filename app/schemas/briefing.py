from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.timeline import TimelineUrgency

BriefingType = Literal["daily", "weekly", "monday", "delta"]
BriefingFocus = Literal["founder", "cto", "ops"]
BriefingActionPriority = Literal["low", "medium", "high"]


class BriefingGenerateRequest(BaseModel):
    briefing_type: BriefingType
    focus: BriefingFocus = "founder"
    compare_to_previous: bool = False
    llm_polish: bool = False


class BriefingActionItem(BaseModel):
    title: str
    owner_lane: str | None = None
    priority: BriefingActionPriority = "medium"
    due_date: str | None = None
    linked_run_id: str | None = None
    related_contract_ids: list[str] = Field(default_factory=list)
    reason: str | None = None


class BriefingRiskItem(BaseModel):
    title: str
    date: str | None = None
    urgency: TimelineUrgency = "medium"
    amount: float | None = None
    customer_name: str | None = None
    linked_run_id: str | None = None
    reason: str | None = None


class BriefingSourceSnapshot(BaseModel):
    contracts_total: int = 0
    grouped_issues_count: int = 0
    open_runs_count: int = 0
    escalations_due_count: int = 0
    payments_at_risk_count: int = 0
    payments_at_risk_value: float = 0.0


class BriefingGenerateResponse(BaseModel):
    briefing_id: str
    generated_at: str
    briefing_type: BriefingType
    focus: BriefingFocus
    compare_to_previous: bool
    previous_briefing_id: str | None = None
    delta_summary: str | None = None
    changed_risks_count: int | None = None
    changed_runs_count: int | None = None
    llm_enhanced: bool = False
    headline: str
    summary: str
    top_findings: list[str] = Field(default_factory=list)
    open_actions: list[BriefingActionItem] = Field(default_factory=list)
    upcoming_risks: list[BriefingRiskItem] = Field(default_factory=list)
    what_changed: list[str] = Field(default_factory=list)
    recommended_moves: list[str] = Field(default_factory=list)
    source_snapshot: BriefingSourceSnapshot


class BriefingHistoryItem(BaseModel):
    briefing_id: str
    briefing_type: BriefingType
    focus: BriefingFocus
    created_at: str
    generated_at: str | None = None
    headline: str
    summary: str
    source_snapshot: BriefingSourceSnapshot


class BriefingHistoryResponse(BaseModel):
    count: int
    items: list[BriefingHistoryItem] = Field(default_factory=list)
