from app.services import openclaw_orchestration
from app.core.config import get_settings


def test_openclaw_trigger_dry_run_happy_path(client):
    response = client.post(
        "/orchestration/openclaw/trigger",
        json={
            "action_type": "notify_slack",
            "source_context": "route_action",
            "owner_lane": "finance",
            "contract_ids": ["contract-1"],
            "dry_run": True,
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["orchestration_status"] == "simulated_ready"
    assert payload["execution_mode"] == "auto"
    assert payload["normalized_payload"]["action_type"] == "notify_slack"
    assert payload["normalized_payload"]["source_context"] == "route_action"
    assert payload["normalized_payload"]["approval_required"] is False
    assert payload["normalized_payload"]["dry_run"] is True
    assert payload["staged_action_summary"].startswith("Staged 'notify_slack' package")
    assert payload["next_operator_step"]
    assert payload["slack_notification_status"] == "included"
    assert "included" in payload["slack_notification_note"].lower()
    assert payload["runtime_connected"] is None
    assert payload["handoff_attempted"] is False
    assert payload["handoff_verified"] is False
    assert payload["simulation_only"] is True
    assert payload["approvals"] == []
    assert any("Simulation only" in note for note in payload["notes"])


def test_openclaw_trigger_models_approval_required_flow(client):
    response = client.post(
        "/orchestration/openclaw/trigger",
        json={
            "action_type": "request_billing_review",
            "source_context": "contract_analysis",
            "contract_ids": ["contract-22"],
            "issue_code": "contract_not_bill_ready",
            "dry_run": True,
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["orchestration_status"] == "simulated_pending_approval"
    assert payload["execution_mode"] == "approval_required"
    assert payload["normalized_payload"]["approval_required"] is True
    assert payload["normalized_payload"]["owner_lane"] == "ops"
    assert payload["staged_action_summary"].startswith("Staged 'request_billing_review' package")
    assert payload["next_operator_step"].lower().startswith("collect ops approval")
    assert payload["slack_notification_status"] == "staged"
    assert payload["approvals"][0]["required"] is True
    assert payload["approvals"][0]["status"] == "pending"
    assert any(step["step"] == "approval_gate" and step["status"] == "pending" for step in payload["execution_steps"])


def test_openclaw_trigger_supports_grouped_issue_batch_context(client):
    response = client.post(
        "/orchestration/openclaw/trigger",
        json={
            "action_type": "create_review_batch",
            "source_context": "grouped_issue",
            "contract_ids": ["contract-a", "contract-b", "contract-a"],
            "issue_code": "billing_setup_incomplete",
            "dry_run": True,
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["execution_mode"] == "approval_required"
    assert payload["normalized_payload"]["source_context"] == "grouped_issue"
    assert payload["normalized_payload"]["contract_ids"] == ["contract-a", "contract-b"]
    assert payload["normalized_payload"]["issue_label"] == "Billing configuration needs refinement"
    assert payload["normalized_payload"]["approval_required"] is True
    assert payload["summary"].startswith("Simulated OpenClaw handoff prepared")
    assert payload["slack_notification_status"] == "staged"


def test_openclaw_trigger_attempts_gateway_when_not_dry_run(client, monkeypatch):
    monkeypatch.setenv("OPENCLAW_GATEWAY_TOKEN", "test-token")

    async def fake_send_to_openclaw_gateway(*, settings, normalized_payload, execution_id):
        assert normalized_payload["action_type"] == "notify_slack"
        assert execution_id.startswith("ocrun_")
        return (
            {
                "request_url": "http://127.0.0.1:18789/api/execute",
                "status_code": 202,
                "ok": True,
                "body": {"run_id": "gw-run-1", "accepted": True},
            },
            None,
        )

    monkeypatch.setattr(openclaw_orchestration, "_send_to_openclaw_gateway", fake_send_to_openclaw_gateway)

    response = client.post(
        "/orchestration/openclaw/trigger",
        json={
            "action_type": "notify_slack",
            "source_context": "route_action",
            "owner_lane": "finance",
            "contract_ids": ["contract-1"],
            "dry_run": False,
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["orchestration_status"] == "submitted_to_openclaw"
    assert payload["normalized_payload"]["dry_run"] is False
    assert payload["runtime_connected"] is True
    assert payload["handoff_attempted"] is True
    assert payload["handoff_verified"] is True
    assert payload["simulation_only"] is False
    assert payload["staged_action_summary"].startswith("Staged 'notify_slack' package")
    assert "gateway acceptance only" in payload["next_operator_step"].lower()
    assert payload["slack_notification_status"] == "included"
    assert payload["openclaw_response"]["status_code"] == 202
    assert payload["openclaw_response"]["ok"] is True
    assert payload["openclaw_gateway_response"]["status_code"] == 202
    assert any("gateway accepted the request" in note.lower() for note in payload["notes"])


def test_openclaw_trigger_keeps_simulation_when_gateway_fails(client, monkeypatch):
    monkeypatch.setenv("OPENCLAW_GATEWAY_TOKEN", "test-token")

    async def fake_send_to_openclaw_gateway(*, settings, normalized_payload, execution_id):
        return None, "OpenClaw gateway handoff failed (ConnectError); keeping deterministic simulation response."

    monkeypatch.setattr(openclaw_orchestration, "_send_to_openclaw_gateway", fake_send_to_openclaw_gateway)

    response = client.post(
        "/orchestration/openclaw/trigger",
        json={
            "action_type": "notify_slack",
            "source_context": "route_action",
            "contract_ids": ["contract-2"],
            "dry_run": False,
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["orchestration_status"] == "simulated_ready"
    assert payload["runtime_connected"] is False
    assert payload["handoff_attempted"] is True
    assert payload["handoff_verified"] is False
    assert payload["simulation_only"] is True
    assert "not verified" in payload["next_operator_step"].lower()
    assert payload["slack_notification_status"] == "included"
    assert payload["openclaw_response"] is None
    assert payload["openclaw_gateway_response"] is None
    assert "openclaw_unreachable_fallback" in payload["notes"]


def test_openclaw_trigger_without_gateway_token_marks_handoff_not_attempted(client, monkeypatch):
    monkeypatch.setenv("OPENCLAW_GATEWAY_TOKEN", "")
    get_settings.cache_clear()
    response = client.post(
        "/orchestration/openclaw/trigger",
        json={
            "action_type": "notify_slack",
            "source_context": "route_action",
            "contract_ids": ["contract-3"],
            "dry_run": False,
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["orchestration_status"] == "simulated_ready"
    assert payload["runtime_connected"] is None
    assert payload["handoff_attempted"] is False
    assert payload["handoff_verified"] is False
    assert payload["simulation_only"] is True
    assert "not attempted" in payload["next_operator_step"].lower()
    assert payload["slack_notification_status"] == "included"
    assert "openclaw_handoff_not_attempted" in payload["notes"]
    assert any("OPENCLAW_GATEWAY_TOKEN" in note for note in payload["notes"])
