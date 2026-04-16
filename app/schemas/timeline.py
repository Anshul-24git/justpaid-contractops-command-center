from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.analysis import ConfidenceBucket

TimelineUrgency = Literal["low", "medium", "high"]
TimelineItemType = Literal["payment_expected", "payment_at_risk", "follow_up", "escalation"]


class TimelineItem(BaseModel):
    date: str
    type: TimelineItemType
    title: str
    customer_name: str | None = None
    contract_id: str | None = None
    contract_ids: list[str] = Field(default_factory=list)
    issue_code: str | None = None
    issue_label: str | None = None
    owner_lane: str | None = None
    linked_run_id: str | None = None
    amount: float | None = None
    currency: str | None = None
    confidence_bucket: ConfidenceBucket | None = None
    urgency: TimelineUrgency = "medium"
    notes: list[str] = Field(default_factory=list)


class TimelineOverviewResponse(BaseModel):
    generated_at: str
    range_start: str
    range_end: str
    payments_expected: list[TimelineItem] = Field(default_factory=list)
    payments_at_risk: list[TimelineItem] = Field(default_factory=list)
    follow_ups_scheduled: list[TimelineItem] = Field(default_factory=list)
    escalations_due: list[TimelineItem] = Field(default_factory=list)
    timeline_items: list[TimelineItem] = Field(default_factory=list)
    calendar_items_by_date: dict[str, list[TimelineItem]] = Field(default_factory=dict)
    weekly_summary: list[str] = Field(default_factory=list)
    monthly_summary: list[str] = Field(default_factory=list)
