from __future__ import annotations

from typing import Any

import httpx


class SlackWebClient:
    def __init__(
        self,
        *,
        token: str,
        timeout_seconds: float,
        base_url: str = "https://slack.com/api",
    ) -> None:
        self._client = httpx.AsyncClient(
            base_url=base_url.rstrip("/"),
            timeout=httpx.Timeout(timeout_seconds),
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json; charset=utf-8",
            },
        )

    async def __aenter__(self) -> SlackWebClient:
        return self

    async def __aexit__(self, exc_type: object, exc: object, tb: object) -> None:
        await self._client.aclose()

    async def post_message(self, *, channel: str, text: str) -> dict[str, Any]:
        response = await self._client.post(
            "/chat.postMessage",
            json={"channel": channel, "text": text},
        )
        return _serialize_response(response)


def _serialize_response(response: httpx.Response) -> dict[str, Any]:
    parsed_body: Any
    try:
        parsed_body = response.json()
    except ValueError:
        parsed_body = response.text.strip()

    api_ok = response.is_success
    if isinstance(parsed_body, dict) and "ok" in parsed_body:
        api_ok = bool(parsed_body.get("ok"))

    return {
        "request_url": str(response.request.url),
        "status_code": response.status_code,
        "ok": api_ok,
        "body": parsed_body,
    }
