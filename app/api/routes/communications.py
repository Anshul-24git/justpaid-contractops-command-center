from fastapi import APIRouter, HTTPException

from app.core.config import get_settings
from app.schemas.communications import (
    SlackCommunicationResponse,
    SlackPreviewRequest,
    SlackSendRequest,
)
from app.services.slack_communications import (
    SlackCommunicationError,
    preview_slack_communication,
    send_slack_communication,
)

router = APIRouter(prefix="/communications", tags=["communications"])


@router.post("/slack/preview", response_model=SlackCommunicationResponse)
async def preview_slack_route(request: SlackPreviewRequest) -> SlackCommunicationResponse:
    try:
        return await preview_slack_communication(request=request, settings=get_settings())
    except SlackCommunicationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@router.post("/slack/send", response_model=SlackCommunicationResponse)
async def send_slack_route(request: SlackSendRequest) -> SlackCommunicationResponse:
    try:
        return await send_slack_communication(request=request, settings=get_settings())
    except SlackCommunicationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
