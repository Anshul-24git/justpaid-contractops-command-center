from __future__ import annotations

from pydantic import BaseModel, Field

from app.schemas.agent import AgentRunStatus, IntentType
from app.schemas.briefing import BriefingFocus, BriefingType


class DemoBootstrapStateRequest(BaseModel):
    reset_existing: bool = False
    include_timeline_preview: bool = True


class DemoBootstrapRunItem(BaseModel):
    run_id: str
    created_at: str
    status: AgentRunStatus
    intent_type: IntentType
    instruction: str
    source: str


class DemoBootstrapBriefingItem(BaseModel):
    briefing_id: str
    briefing_type: BriefingType
    focus: BriefingFocus
    created_at: str
    headline: str


class DemoBootstrapTimelineCounts(BaseModel):
    payments_expected: int = 0
    payments_at_risk: int = 0
    follow_ups_scheduled: int = 0
    escalations_due: int = 0
    timeline_items: int = 0


class DemoBootstrapPostState(BaseModel):
    runs_total: int = 0
    open_runs: int = 0
    briefing_history_total: int = 0
    timeline: DemoBootstrapTimelineCounts | None = None


class DemoBootstrapStateResponse(BaseModel):
    generated_at: str
    reset_existing: bool
    created_runs: list[DemoBootstrapRunItem] = Field(default_factory=list)
    created_briefings: list[DemoBootstrapBriefingItem] = Field(default_factory=list)
    created_bulk_run_id: str | None = None
    post_state: DemoBootstrapPostState
    notes: list[str] = Field(default_factory=list)
