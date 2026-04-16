from app.core.config import get_settings
from app.services import openclaw_status


def test_openclaw_status_route_reports_connected_runtime(client, monkeypatch):
    monkeypatch.setenv("OPENCLAW_GATEWAY_TOKEN", "test-token")
    monkeypatch.setenv("OPENCLAW_BASE_URL", "http://127.0.0.1:18789")
    get_settings.cache_clear()

    async def fake_probe_runtime(*, settings):
        return {
            "runtime_connected": True,
            "runtime_ready": True,
            "health_endpoint": "/health",
            "health_status_code": 200,
            "body": {"model": "gpt-4.1-mini"},
        }

    async def fake_probe_handoff(*, settings):
        return {"reachable": True, "status_code": 202}

    monkeypatch.setattr(openclaw_status, "_probe_openclaw_runtime", fake_probe_runtime)
    monkeypatch.setattr(openclaw_status, "_probe_handoff_endpoint", fake_probe_handoff)

    response = client.get("/openclaw/status")
    payload = response.json()

    assert response.status_code == 200
    assert isinstance(payload["checked_at"], str)
    assert payload["base_url"] == "http://127.0.0.1:18789"
    assert payload["runtime_connected"] is True
    assert payload["runtime_ready"] is True
    assert payload["auth_configured"] is True
    assert payload["configured_model"] == "gpt-4.1-mini"
    assert payload["health_endpoint"] == "/health"
    assert payload["health_status_code"] == 200
    assert payload["handoff_endpoint"] == "/api/execute"
    assert payload["handoff_endpoint_reachable"] is True
    assert payload["handoff_attempted"] is False
    assert payload["handoff_verified"] is False
    assert payload["simulation_only"] is False


def test_openclaw_status_route_reports_unreachable_runtime(client, monkeypatch):
    monkeypatch.setenv("OPENCLAW_GATEWAY_TOKEN", "")
    get_settings.cache_clear()

    async def fake_probe_runtime(*, settings):
        return {
            "runtime_connected": False,
            "runtime_ready": False,
            "health_endpoint": None,
            "health_status_code": None,
            "body": None,
        }

    async def fake_probe_handoff(*, settings):
        return {"reachable": False, "status_code": None}

    monkeypatch.setattr(openclaw_status, "_probe_openclaw_runtime", fake_probe_runtime)
    monkeypatch.setattr(openclaw_status, "_probe_handoff_endpoint", fake_probe_handoff)

    response = client.get("/openclaw/status")
    payload = response.json()

    assert response.status_code == 200
    assert payload["runtime_connected"] is False
    assert payload["runtime_ready"] is False
    assert payload["auth_configured"] is False
    assert payload["handoff_endpoint_reachable"] is False
    assert payload["handoff_attempted"] is False
    assert payload["handoff_verified"] is False
    assert payload["simulation_only"] is True
    assert any("not currently reachable" in note.lower() for note in payload["notes"])
    assert any("openclaw_gateway_token" in note.lower() for note in payload["notes"])
