from __future__ import annotations

from typing import Any

import httpx


class OpenClawGatewayClient:
    def __init__(
        self,
        *,
        base_url: str,
        token: str | None,
        timeout_seconds: float,
    ) -> None:
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        self._client = httpx.AsyncClient(
            base_url=base_url.rstrip("/"),
            timeout=httpx.Timeout(timeout_seconds),
            headers=headers,
        )

    async def __aenter__(self) -> OpenClawGatewayClient:
        return self

    async def __aexit__(self, exc_type: object, exc: object, tb: object) -> None:
        await self._client.aclose()

    async def send_normalized_payload(self, payload: dict[str, Any]) -> dict[str, Any]:
        # Minimal adapter contract: forward the normalized handoff payload to the local gateway.
        response = await self._client.post("/api/execute", json=payload)
        return _serialize_response(response)

    async def probe_endpoint(self, path: str) -> dict[str, Any]:
        response = await self._client.get(path)
        return _serialize_response(response)


def _serialize_response(response: httpx.Response) -> dict[str, Any]:
    parsed_body: Any
    try:
        parsed_body = response.json()
    except ValueError:
        parsed_body = response.text.strip()

    return {
        "request_url": str(response.request.url),
        "status_code": response.status_code,
        "ok": response.is_success,
        "body": parsed_body,
    }
