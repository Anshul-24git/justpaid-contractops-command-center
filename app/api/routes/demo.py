from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from app.api.dependencies import get_justpaid_client
from app.clients.justpaid import JustPaidAPIError, JustPaidClient
from app.core.config import get_settings
from app.schemas.demo import DemoBootstrapStateRequest, DemoBootstrapStateResponse
from app.services.demo_bootstrap import bootstrap_demo_state

router = APIRouter(prefix="/demo", tags=["demo"])


@router.post("/bootstrap-state", response_model=DemoBootstrapStateResponse)
async def bootstrap_demo_state_route(
    client: Annotated[JustPaidClient, Depends(get_justpaid_client)],
    request: DemoBootstrapStateRequest | None = None,
) -> DemoBootstrapStateResponse:
    try:
        return await bootstrap_demo_state(
            client=client,
            settings=get_settings(),
            request=request or DemoBootstrapStateRequest(),
        )
    except JustPaidAPIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
