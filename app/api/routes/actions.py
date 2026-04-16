from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from app.api.dependencies import get_justpaid_client
from app.clients.justpaid import JustPaidClient
from app.core.config import get_settings
from app.schemas.analysis import (
    ActionBatchPreviewRequest,
    ActionPreviewRequest,
    ActionPreviewResponse,
)
from app.schemas.founder_command import FounderCommandRequest, FounderCommandResponse
from app.services.action_preview import build_action_preview, build_batch_action_preview
from app.services.founder_command import FounderCommandError, execute_founder_command

router = APIRouter(prefix="/actions", tags=["actions"])


@router.post("/preview", response_model=ActionPreviewResponse)
async def preview_action(request: ActionPreviewRequest) -> ActionPreviewResponse:
    return build_action_preview(request)


@router.post("/batch-preview", response_model=ActionPreviewResponse)
async def batch_preview_action(request: ActionBatchPreviewRequest) -> ActionPreviewResponse:
    return build_batch_action_preview(request)


@router.post("/founder-command", response_model=FounderCommandResponse)
async def founder_command_action(
    request: FounderCommandRequest,
    client: Annotated[JustPaidClient, Depends(get_justpaid_client)],
) -> FounderCommandResponse:
    try:
        return await execute_founder_command(
            request=request,
            client=client,
            settings=get_settings(),
        )
    except FounderCommandError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
