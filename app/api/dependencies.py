from collections.abc import AsyncIterator

from fastapi import HTTPException

from app.clients.justpaid import JustPaidClient
from app.core.config import Settings, get_settings


async def get_justpaid_client() -> AsyncIterator[JustPaidClient]:
    settings: Settings = get_settings()

    missing = []
    if not settings.justpaid_api_key:
        missing.append("JUSTPAID_API_KEY")
    if not settings.justpaid_base_url:
        missing.append("JUSTPAID_BASE_URL")

    if missing:
        missing_csv = ", ".join(missing)
        raise HTTPException(
            status_code=500,
            detail=f"Missing required environment variables: {missing_csv}",
        )

    async with JustPaidClient(settings=settings) as client:
        yield client
