from fastapi import APIRouter

from app.core.config import get_settings
from app.schemas.analysis import OpenClawTriggerRequest, OpenClawTriggerResponse
from app.services.openclaw_orchestration import execute_openclaw_trigger

router = APIRouter(prefix="/orchestration", tags=["orchestration"])


@router.post("/openclaw/trigger", response_model=OpenClawTriggerResponse)
async def trigger_openclaw_orchestration(request: OpenClawTriggerRequest) -> OpenClawTriggerResponse:
    return await execute_openclaw_trigger(request=request, settings=get_settings())
