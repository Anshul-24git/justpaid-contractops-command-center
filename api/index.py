from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

from app.main import app as fastapi_app


class StripApiPrefix:
    def __init__(self, app: Callable[..., Awaitable[Any]]) -> None:
        self._app = app

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope.get("type") == "http":
            path = scope.get("path", "")
            if path == "/api":
                scope = {**scope, "path": "/"}
            elif path.startswith("/api/"):
                scope = {**scope, "path": path[4:]}
        await self._app(scope, receive, send)


app = StripApiPrefix(fastapi_app)
