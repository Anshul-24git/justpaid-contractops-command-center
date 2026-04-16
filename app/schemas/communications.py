from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

SlackDeliveryStage = Literal["draft_only", "staged_for_send", "send_attempted"]


class SlackCommunicationRequestBase(BaseModel):
    run_id: str | None = None
    communication_index: int | None = Field(default=None, ge=0)
    message_text: str | None = None
    audience: str | None = None
    purpose: str | None = None
    target_channel: str | None = None
    target_dm: str | None = None

    @model_validator(mode="after")
    def validate_request_source(self) -> "SlackCommunicationRequestBase":
        has_run = bool(self.run_id and self.run_id.strip())
        has_message = bool(self.message_text and self.message_text.strip())
        if not has_run and not has_message:
            raise ValueError("Either run_id or message_text must be provided.")
        if self.target_channel and self.target_dm:
            raise ValueError("Provide either target_channel or target_dm, not both.")
        return self


class SlackPreviewRequest(SlackCommunicationRequestBase):
    stage_for_send: bool = False


class SlackSendRequest(SlackCommunicationRequestBase):
    pass


class SlackCommunicationResponse(BaseModel):
    delivery_stage: SlackDeliveryStage
    channel: str
    audience: str
    message_text: str
    send_attempted: bool
    send_succeeded: bool
    provider_response_summary: str
    provider_response: dict[str, Any] | None = None
    source_run_id: str | None = None
    source_communication_index: int | None = None
    notes: list[str] = Field(default_factory=list)
