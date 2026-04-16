from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

WatchdogSystem = Literal["justpaid", "contractops", "openclaw"]
WatchdogEndpointType = Literal["read", "write", "simulation", "optional"]


class WatchdogEndpointUsage(BaseModel):
    system: WatchdogSystem
    method: str
    path: str
    endpoint_type: WatchdogEndpointType
    purpose: str
    notes: str | None = None


class WatchdogObjectFamily(BaseModel):
    family: str
    in_use: bool
    usage_scope: str
    key_fields: list[str] = Field(default_factory=list)


class WatchdogDataShapeObservation(BaseModel):
    object_family: str
    field: str
    missing_count: int
    total_count: int
    missing_ratio: float
    observation: str


class APIWatchdogOverviewResponse(BaseModel):
    generated_at: str
    integration_endpoints: list[WatchdogEndpointUsage] = Field(default_factory=list)
    object_families: list[WatchdogObjectFamily] = Field(default_factory=list)
    api_coverage_observations: list[str] = Field(default_factory=list)
    data_shape_observations: list[WatchdogDataShapeObservation] = Field(default_factory=list)
    pagination_webhook_error_awareness: list[str] = Field(default_factory=list)
    automation_confidence_areas: list[str] = Field(default_factory=list)
    automation_caution_areas: list[str] = Field(default_factory=list)
