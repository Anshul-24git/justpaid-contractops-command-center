from app.core.config import get_settings
from app.services import slack_communications
from app.services.agent_runs import reset_agent_runs


def setup_function() -> None:
    reset_agent_runs()


def teardown_function() -> None:
    reset_agent_runs()


def test_slack_preview_uses_agent_run_draft(client, override_justpaid_client):
    run_payload = _seed_agent_run(client, override_justpaid_client)

    response = client.post(
        "/communications/slack/preview",
        json={
            "run_id": run_payload["run_id"],
            "target_channel": "C_DEMO_INTERNAL",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["delivery_stage"] == "draft_only"
    assert payload["channel"] == "C_DEMO_INTERNAL"
    assert payload["source_run_id"] == run_payload["run_id"]
    assert payload["source_communication_index"] == 0
    assert isinstance(payload["audience"], str)
    assert payload["message_text"].strip()
    assert payload["message_text"].startswith("*ContractOps Brief*")
    assert "Top of mind" in payload["message_text"]
    assert "Needs attention now" in payload["message_text"]
    assert "Next move" in payload["message_text"]
    assert "Follow-up" in payload["message_text"]
    assert "dominant pressure point" not in payload["message_text"].lower()
    assert "owner lane" not in payload["message_text"].lower()
    assert "planned orchestration path" not in payload["message_text"].lower()
    assert "Blocked right now" in payload["message_text"]
    assert payload["message_text"].count("\n- ") <= 8
    assert "contract-a" not in payload["message_text"]
    assert payload["send_attempted"] is False
    assert payload["send_succeeded"] is False
    assert payload["provider_response_summary"].startswith("Draft prepared")


def test_slack_preview_normalizes_legacy_run_message_text(client, override_justpaid_client):
    run_payload = _seed_agent_run(client, override_justpaid_client)
    legacy_message = run_payload["communication_actions"][0]["draft"]

    response = client.post(
        "/communications/slack/preview",
        json={
            "run_id": run_payload["run_id"],
            "target_channel": "C_DEMO_INTERNAL",
            "message_text": legacy_message,
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["message_text"].startswith("*ContractOps Brief*")
    assert "[ImplementationOS]" not in payload["message_text"]
    assert "openclaw action proposal" not in payload["message_text"].lower()


def test_slack_preview_keeps_custom_message_text_with_run(client, override_justpaid_client):
    run_payload = _seed_agent_run(client, override_justpaid_client)
    custom_message = "Quick founder update: hold sends until legal confirms timing."

    response = client.post(
        "/communications/slack/preview",
        json={
            "run_id": run_payload["run_id"],
            "target_channel": "C_DEMO_INTERNAL",
            "message_text": custom_message,
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["message_text"] == custom_message


def test_slack_preview_supports_stage_for_send(client, override_justpaid_client):
    run_payload = _seed_agent_run(client, override_justpaid_client)

    response = client.post(
        "/communications/slack/preview",
        json={
            "run_id": run_payload["run_id"],
            "target_channel": "C_DEMO_INTERNAL",
            "stage_for_send": True,
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["delivery_stage"] == "staged_for_send"
    assert payload["send_attempted"] is False
    assert payload["send_succeeded"] is False
    assert any("staged for operator send confirmation" in note.lower() for note in payload["notes"])


def test_slack_send_falls_back_when_token_missing(client, override_justpaid_client, monkeypatch):
    run_payload = _seed_agent_run(client, override_justpaid_client)
    monkeypatch.setenv("SLACK_BOT_TOKEN", "")
    monkeypatch.setenv("SLACK_DEFAULT_CHANNEL", "")
    get_settings.cache_clear()

    response = client.post(
        "/communications/slack/send",
        json={
            "run_id": run_payload["run_id"],
            "target_channel": "C_DEMO_INTERNAL",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["delivery_stage"] == "staged_for_send"
    assert payload["send_attempted"] is False
    assert payload["send_succeeded"] is False
    assert "SLACK_BOT_TOKEN" in payload["provider_response_summary"]
    assert any("message remains staged" in note.lower() for note in payload["notes"])


def test_slack_send_attempt_success_returns_provider_summary(
    client,
    override_justpaid_client,
    monkeypatch,
):
    run_payload = _seed_agent_run(client, override_justpaid_client)
    monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-test")
    get_settings.cache_clear()

    async def fake_send_to_slack(*, settings, channel, message_text):
        assert settings.slack_bot_token == "xoxb-test"
        assert channel == "C_DEMO_INTERNAL"
        assert message_text.strip()
        return {
            "request_url": "https://slack.com/api/chat.postMessage",
            "status_code": 200,
            "ok": True,
            "body": {"ok": True, "channel": "C_DEMO_INTERNAL", "ts": "1712618000.1200"},
        }

    monkeypatch.setattr(slack_communications, "_send_to_slack", fake_send_to_slack)

    response = client.post(
        "/communications/slack/send",
        json={
            "run_id": run_payload["run_id"],
            "target_channel": "C_DEMO_INTERNAL",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["delivery_stage"] == "send_attempted"
    assert payload["send_attempted"] is True
    assert payload["send_succeeded"] is True
    assert payload["message_text"].startswith("*ContractOps Brief*")
    assert "Next move" in payload["message_text"]
    assert "accepted message delivery request" in payload["provider_response_summary"].lower()
    assert payload["provider_response"]["status_code"] == 200


def test_slack_send_normalizes_legacy_execution_message_before_delivery(
    client,
    override_justpaid_client,
    monkeypatch,
):
    run_payload = _seed_agent_run(client, override_justpaid_client)
    legacy_message = run_payload["communication_actions"][0]["draft"]
    monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-test")
    get_settings.cache_clear()

    async def fake_send_to_slack(*, settings, channel, message_text):
        assert settings.slack_bot_token == "xoxb-test"
        assert channel == "C_DEMO_INTERNAL"
        assert message_text.startswith("*ContractOps Brief*")
        assert "[ImplementationOS]" not in message_text
        assert "openclaw action proposal" not in message_text.lower()
        return {
            "request_url": "https://slack.com/api/chat.postMessage",
            "status_code": 200,
            "ok": True,
            "body": {"ok": True, "channel": "C_DEMO_INTERNAL", "ts": "1712618000.1299"},
        }

    monkeypatch.setattr(slack_communications, "_send_to_slack", fake_send_to_slack)

    response = client.post(
        "/communications/slack/send",
        json={
            "run_id": run_payload["run_id"],
            "target_channel": "C_DEMO_INTERNAL",
            "message_text": legacy_message,
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["send_attempted"] is True
    assert payload["send_succeeded"] is True
    assert payload["message_text"].startswith("*ContractOps Brief*")
    assert "[ImplementationOS]" not in payload["message_text"]


def test_slack_digest_summarizes_multiple_review_required_contracts(client, override_justpaid_client):
    run_payload = _seed_agent_run(client, override_justpaid_client, payload_contracts=_sample_contracts_many_review())

    response = client.post(
        "/communications/slack/preview",
        json={
            "run_id": run_payload["run_id"],
            "target_channel": "C_DEMO_INTERNAL",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert "Review needed (2):" in payload["message_text"]


def test_slack_preview_returns_404_for_missing_run(client):
    response = client.post(
        "/communications/slack/preview",
        json={
            "run_id": "arun_missing123",
            "target_channel": "C_DEMO_INTERNAL",
        },
    )
    payload = response.json()

    assert response.status_code == 404
    assert "was not found" in payload["detail"]


def _seed_agent_run(client, override_justpaid_client, payload_contracts=None):
    override_justpaid_client(payload_contracts=payload_contracts or _sample_contracts())
    response = client.post(
        "/agent/plan",
        json={"instruction": "Prepare owner-lane communication drafts for this implementation cohort."},
    )
    payload = response.json()
    assert response.status_code == 200
    assert payload["run_id"].startswith("arun_")
    return payload


def _sample_contracts():
    return [
        {
            "uuid": "contract-a",
            "title": "Implementation Order Form A",
            "customer": {"uuid": "cust-a", "name": "Acme Alpha"},
            "contract_status": "Draft",
            "contract_start_date": None,
            "contract_end_date": None,
            "contract_amount": "80000.00",
            "currency": "USD",
            "payment_terms": None,
            "is_evergreen": True,
            "invoice_start_date": None,
            "preferred_invoice_day": None,
            "plan_items": [],
            "contract_summary": "Phase rollout pending setup details.",
        },
        {
            "uuid": "contract-b",
            "title": "Implementation Order Form B",
            "customer": {"uuid": "cust-b", "name": "Beacon Bravo"},
            "contract_status": "Active",
            "contract_start_date": "2025-01-01",
            "contract_end_date": "2025-12-31",
            "contract_amount": "42500.00",
            "currency": "USD",
            "payment_terms": "Net 30",
            "is_evergreen": False,
            "invoice_start_date": "2025-01-15",
            "preferred_invoice_day": 15,
            "plan_items": [],
            "contract_summary": "Billing config pending handoff.",
        },
    ]


def _sample_contracts_many_review():
    return [
        {
            "uuid": "contract-r1",
            "title": "Review Services Agreement One",
            "customer": {"uuid": "cust-r1", "name": "Beacon Bravo"},
            "contract_status": "Accepted",
            "contract_start_date": "2026-01-01",
            "contract_end_date": None,
            "contract_amount": "51000.00",
            "currency": "USD",
            "payment_terms": "Net 90",
            "is_evergreen": False,
            "invoice_start_date": "2026-01-15",
            "preferred_invoice_day": 15,
            "plan_items": [],
            "contract_summary": "Needs payment-term review.",
        },
        {
            "uuid": "contract-r2",
            "title": "Review Services Agreement Two",
            "customer": {"uuid": "cust-r2", "name": "Caliber Charlie"},
            "contract_status": "Accepted",
            "contract_start_date": "2026-01-02",
            "contract_end_date": None,
            "contract_amount": "63000.00",
            "currency": "USD",
            "payment_terms": "Net 90",
            "is_evergreen": False,
            "invoice_start_date": "2026-01-16",
            "preferred_invoice_day": 16,
            "plan_items": [],
            "contract_summary": "Needs payment-term review.",
        },
    ]
