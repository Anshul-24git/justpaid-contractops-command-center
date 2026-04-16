from fastapi import APIRouter

from app.core.config import get_settings
from app.schemas.analysis import OpenClawStatusResponse
from app.services.openclaw_status import get_openclaw_status

router = APIRouter(prefix="/openclaw", tags=["openclaw"])


@router.get("/status", response_model=OpenClawStatusResponse)
async def openclaw_status_route() -> OpenClawStatusResponse:
    return await get_openclaw_status(settings=get_settings())
