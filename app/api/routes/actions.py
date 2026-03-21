from fastapi import APIRouter

from app.schemas.analysis import (
    ActionBatchPreviewRequest,
    ActionPreviewRequest,
    ActionPreviewResponse,
)
from app.services.action_preview import build_action_preview, build_batch_action_preview

router = APIRouter(prefix="/actions", tags=["actions"])


@router.post("/preview", response_model=ActionPreviewResponse)
async def preview_action(request: ActionPreviewRequest) -> ActionPreviewResponse:
    return build_action_preview(request)


@router.post("/batch-preview", response_model=ActionPreviewResponse)
async def batch_preview_action(request: ActionBatchPreviewRequest) -> ActionPreviewResponse:
    return build_batch_action_preview(request)
