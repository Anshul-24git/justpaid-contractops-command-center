from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from app.clients.openclaw import OpenClawGatewayClient
from app.core.config import Settings
from app.schemas.analysis import OpenClawStatusResponse

_HEALTH_PATHS = ("/health", "/api/health")


async def get_openclaw_status(*, settings: Settings) -> OpenClawStatusResponse:
    auth_configured = bool(settings.openclaw_gateway_token)
    runtime_probe = await _probe_openclaw_runtime(settings=settings)
    handoff_probe = await _probe_handoff_endpoint(settings=settings)

    configured_model = _extract_configured_model(runtime_probe.get("body"))
    handoff_endpoint_reachable = handoff_probe["reachable"] if handoff_probe is not None else None
    simulation_only = not (
        runtime_probe["runtime_connected"]
        and auth_configured
        and bool(handoff_endpoint_reachable)
    )

    notes = [
        "Status check is read-only and does not submit execution payloads.",
        "handoff_verified remains false until a non-dry-run orchestration trigger is accepted.",
    ]
    if not runtime_probe["runtime_connected"]:
        notes.append("OpenClaw runtime is not currently reachable from this backend process.")
    elif not runtime_probe["runtime_ready"]:
        notes.append(
            "OpenClaw runtime is reachable, but no health endpoint returned success; treat runtime readiness as degraded."
        )
    if not auth_configured:
        notes.append("OPENCLAW_GATEWAY_TOKEN is not configured; only simulation-mode orchestration is available.")
    if handoff_endpoint_reachable is False:
        notes.append("Handoff endpoint '/api/execute' did not respond successfully to probe requests.")
    if not simulation_only:
        notes.append("Runtime and auth are present; dry_run=false can attempt a real gateway handoff.")

    return OpenClawStatusResponse(
        checked_at=datetime.now(timezone.utc).isoformat(),
        base_url=settings.openclaw_base_url,
        runtime_connected=runtime_probe["runtime_connected"],
        runtime_ready=runtime_probe["runtime_ready"],
        auth_configured=auth_configured,
        configured_model=configured_model,
        health_endpoint=runtime_probe.get("health_endpoint"),
        health_status_code=runtime_probe.get("health_status_code"),
        handoff_endpoint="/api/execute",
        handoff_endpoint_reachable=handoff_endpoint_reachable,
        handoff_attempted=False,
        handoff_verified=False,
        simulation_only=simulation_only,
        notes=notes,
    )


async def _probe_openclaw_runtime(*, settings: Settings) -> dict[str, Any]:
    first_response: tuple[str, dict[str, Any]] | None = None
    for path in (*_HEALTH_PATHS, "/"):
        response = await _probe_endpoint(settings=settings, path=path)
        if response is None:
            continue
        if first_response is None:
            first_response = (path, response)
        if path in _HEALTH_PATHS and response.get("ok"):
            return {
                "runtime_connected": True,
                "runtime_ready": True,
                "health_endpoint": path,
                "health_status_code": response.get("status_code"),
                "body": response.get("body"),
            }

    if first_response is None:
        return {
            "runtime_connected": False,
            "runtime_ready": False,
            "health_endpoint": None,
            "health_status_code": None,
            "body": None,
        }

    path, response = first_response
    return {
        "runtime_connected": True,
        "runtime_ready": False,
        "health_endpoint": path if path in _HEALTH_PATHS else None,
        "health_status_code": response.get("status_code"),
        "body": response.get("body"),
    }


async def _probe_handoff_endpoint(*, settings: Settings) -> dict[str, Any] | None:
    response = await _probe_endpoint(settings=settings, path="/api/execute")
    if response is None:
        return {"reachable": False, "status_code": None}
    return {"reachable": True, "status_code": response.get("status_code")}


async def _probe_endpoint(*, settings: Settings, path: str) -> dict[str, Any] | None:
    try:
        async with OpenClawGatewayClient(
            base_url=settings.openclaw_base_url,
            token=settings.openclaw_gateway_token or None,
            timeout_seconds=min(settings.openclaw_timeout_seconds, 2.0),
        ) as client:
            return await client.probe_endpoint(path)
    except Exception:
        return None


def _extract_configured_model(body: Any) -> str | None:
    if not isinstance(body, dict):
        return None
    for key in ("configured_model", "default_model", "runtime_model", "model", "llm_model"):
        value = body.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    nested = body.get("config")
    if isinstance(nested, dict):
        for key in ("model", "default_model", "llm_model"):
            value = nested.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
    return None
