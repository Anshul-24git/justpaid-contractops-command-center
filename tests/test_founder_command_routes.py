from app.core.config import get_settings
from app.services import founder_command, openclaw_orchestration, slack_communications
from app.services.agent_runs import reset_agent_runs
from app.services.openclaw_reasoning import FounderCommandReasoningResult


def setup_function() -> None:
    reset_agent_runs()


def teardown_function() -> None:
    reset_agent_runs()


def test_founder_command_prepare_follow_through_returns_consolidated_preview(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_sample_contracts(), payload_invoices=[])

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "prepare_follow_through",
            "selected_contract_ids": ["contract-a", "contract-b"],
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["intent_interpreted"] == "prepare_follow_through"
    assert payload["response_package"] == "follow_through_package"
    assert isinstance(payload["recommended_action"], str)
    assert len(payload["contracts_in_scope"]) == 2
    assert payload["run_created_or_used"]["source"] == "created"
    assert payload["run_created_or_used"]["run_id"].startswith("arun_")
    assert payload["next_operator_moves"]
    assert payload["reminder_action"]["included"] is False
    assert payload["openclaw_action"]["included"] is True
    assert payload["openclaw_action"]["simulation_only"] is True
    assert payload["openclaw_action"]["handoff_attempted"] is False
    assert payload["slack_action"]["included"] is False
    assert payload["exec_brief_action"]["included"] is False
    assert payload["execution_status"] in {"staged_for_execution", "preview_prepared"}
    assert any("No external JustPaid mutation" in note for note in payload["truth_notes"])
    assert payload["reasoning_mode_used"] in {"deterministic", "openclaw_assisted"}
    assert isinstance(payload["reasoning_attempted"], bool)
    assert isinstance(payload["reasoning_succeeded"], bool)


def test_founder_command_reasoning_falls_back_when_openclaw_unavailable(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_sample_contracts(), payload_invoices=[])

    async def fake_reasoning(**kwargs):
        del kwargs
        return FounderCommandReasoningResult(
            reasoning_mode_used="deterministic",
            reasoning_attempted=True,
            reasoning_succeeded=False,
            reasoning_summary="Deterministic reasoning kept; OpenClaw-assisted reasoning was unavailable (ConnectError).",
        )

    monkeypatch.setattr(founder_command, "build_founder_command_reasoning", fake_reasoning)

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "send slack update for contracts needing review",
            "action_mode": "preview_only",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["reasoning_mode_used"] == "deterministic"
    assert payload["reasoning_attempted"] is True
    assert payload["reasoning_succeeded"] is False
    assert "unavailable" in payload["reasoning_summary"].lower()


def test_founder_command_uses_openclaw_assisted_reasoning_when_available(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_sample_contracts(), payload_invoices=[])

    async def fake_reasoning(**kwargs):
        del kwargs
        return FounderCommandReasoningResult(
            reasoning_mode_used="openclaw_assisted",
            reasoning_attempted=True,
            reasoning_succeeded=True,
            reasoning_summary="OpenClaw-assisted reasoning prioritized an immediate founder Slack update.",
            suggested_intent="send_slack_update",
            suggested_recommended_action="Send a concise founder Slack update focused on review-required contracts.",
            suggested_founder_summary_message="OpenClaw-assisted framing: send a founder Slack update now.",
            suggested_next_step="Post the founder digest to Slack and confirm owner acknowledgement.",
        )

    monkeypatch.setattr(founder_command, "build_founder_command_reasoning", fake_reasoning)

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "what should I do first for this portfolio",
            "action_mode": "preview_only",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["intent_interpreted"] == "send_slack_update"
    assert payload["reasoning_mode_used"] == "openclaw_assisted"
    assert payload["reasoning_attempted"] is True
    assert payload["reasoning_succeeded"] is True
    assert "OpenClaw-assisted" in payload["reasoning_summary"]
    assert payload["founder_summary_message"].startswith("OpenClaw-assisted framing")
    assert payload["next_operator_moves"][0].startswith("Post the founder digest")


def test_founder_command_keeps_existing_behavior_when_reasoning_is_skipped(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("OPENCLAW_GATEWAY_TOKEN", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_sample_contracts(), payload_invoices=[])

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "send slack update for blocked contracts",
            "action_mode": "preview_only",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["intent_interpreted"] == "send_slack_update"
    assert payload["response_package"] == "slack_package"
    assert payload["slack_action"]["included"] is True
    assert payload["reasoning_mode_used"] == "deterministic"
    assert payload["reasoning_attempted"] is False
    assert payload["reasoning_succeeded"] is False


def test_founder_command_send_slack_update_preview_reuses_existing_run(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_sample_contracts(), payload_invoices=[])

    run_payload = client.post(
        "/agent/plan",
        json={"instruction": "Create owner-lane follow-through run for Slack alignment."},
    ).json()

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "send_slack_update",
            "selected_run_id": run_payload["run_id"],
            "action_mode": "preview_only",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["intent_interpreted"] == "send_slack_update"
    assert payload["response_package"] == "slack_package"
    assert payload["run_created_or_used"]["source"] == "used"
    assert payload["run_created_or_used"]["run_id"] == run_payload["run_id"]
    assert payload["next_operator_moves"]
    assert payload["reminder_action"]["included"] is False
    assert payload["slack_action"]["included"] is True
    assert payload["slack_action"]["send_attempted"] is False
    assert payload["slack_action"]["send_succeeded"] is False
    assert payload["slack_action"]["send_outcome_status"] == "staged"
    assert payload["slack_action"]["send_outcome_reason"]
    assert payload["slack_action"]["delivery_stage"] == "staged_for_send"
    assert "Needs attention now" in (payload["slack_action"]["message_text"] or "")
    assert "Blocked now:" in (payload["slack_action"]["message_text"] or "")
    assert payload["openclaw_action"]["included"] is False
    assert payload["exec_brief_action"]["included"] is False
    assert payload["execution_status"] == "preview_prepared"


def test_founder_command_send_slack_update_execute_attempts_send(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-test")
    monkeypatch.setenv("SLACK_DEFAULT_CHANNEL", "C_DEMO_INTERNAL")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_sample_contracts(), payload_invoices=[])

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
        "/actions/founder-command",
        json={
            "command_text": "send slack update now",
            "selected_contract_ids": ["contract-a"],
            "action_mode": "execute",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["intent_interpreted"] == "send_slack_update"
    assert payload["response_package"] == "slack_package"
    assert payload["slack_action"]["included"] is True
    assert payload["slack_action"]["send_attempted"] is True
    assert payload["slack_action"]["send_succeeded"] is True
    assert payload["slack_action"]["send_outcome_status"] == "sent"
    assert "accepted" in payload["slack_action"]["send_outcome_reason"].lower()
    assert payload["execution_status"] == "execution_verified_partial"
    assert any("api acceptance only" in note.lower() for note in payload["truth_notes"])


def test_founder_command_prepare_follow_through_execute_handles_verified_openclaw_handoff(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("OPENCLAW_GATEWAY_TOKEN", "test-token")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_sample_contracts(), payload_invoices=[])

    async def fake_send_to_openclaw_gateway(*, settings, normalized_payload, execution_id):
        assert settings.openclaw_gateway_token == "test-token"
        assert execution_id.startswith("ocrun_")
        return (
            {
                "request_url": "http://127.0.0.1:18789/api/execute",
                "status_code": 202,
                "ok": True,
                "body": {"accepted": True, "run_id": "gw-run-1"},
            },
            None,
        )

    monkeypatch.setattr(openclaw_orchestration, "_send_to_openclaw_gateway", fake_send_to_openclaw_gateway)

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "prepare_follow_through",
            "selected_contract_ids": ["contract-a", "contract-b"],
            "action_mode": "execute",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["intent_interpreted"] == "prepare_follow_through"
    assert payload["response_package"] == "follow_through_package"
    assert payload["openclaw_action"]["included"] is True
    assert payload["openclaw_action"]["handoff_attempted"] is True
    assert payload["openclaw_action"]["handoff_verified"] is True
    assert payload["openclaw_action"]["simulation_only"] is False
    assert payload["openclaw_action"]["orchestration_status"] == "submitted_to_openclaw"
    assert payload["execution_status"] == "execution_verified_partial"


def test_founder_command_returns_404_for_unknown_selected_run(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_sample_contracts(), payload_invoices=[])

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "send_slack_update",
            "selected_run_id": "arun_missing123",
        },
    )
    payload = response.json()

    assert response.status_code == 404
    assert "was not found" in payload["detail"]


def test_founder_command_remind_me_later_returns_reminder_package(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_sample_contracts(), payload_invoices=[])

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "remind_me_later",
            "selected_contract_ids": ["contract-a"],
            "action_mode": "preview_only",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["intent_interpreted"] == "remind_me_later"
    assert payload["response_package"] == "reminder_package"
    assert payload["run_created_or_used"]["source"] == "created"
    assert payload["reminder_action"]["included"] is True
    assert payload["reminder_action"]["digest_text"]
    assert payload["reminder_action"]["digest_text"].startswith("*Reminder*")
    assert "Top of mind" in payload["reminder_action"]["digest_text"]
    assert "Needs attention now" in payload["reminder_action"]["digest_text"]
    assert "Next move" in payload["reminder_action"]["digest_text"]
    assert "Follow-up" in payload["reminder_action"]["digest_text"]
    assert "owner lane" not in payload["reminder_action"]["digest_text"].lower()
    assert payload["reminder_action"]["digest_text"].count("\n- ") <= 8
    assert payload["reminder_action"]["next_follow_up_date"]
    assert payload["reminder_action"]["send_outcome_status"] == "staged"
    assert payload["slack_action"]["included"] is False
    assert payload["openclaw_action"]["included"] is False
    assert payload["exec_brief_action"]["included"] is False
    assert payload["next_operator_moves"]


def test_founder_command_prepare_exec_brief_returns_exec_package(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_sample_contracts(), payload_invoices=[])

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "prepare_exec_brief",
            "selected_contract_ids": ["contract-a", "contract-b"],
            "action_mode": "preview_only",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["intent_interpreted"] == "prepare_exec_brief"
    assert payload["response_package"] == "exec_brief_package"
    assert payload["run_created_or_used"]["source"] == "created"
    assert payload["exec_brief_action"]["included"] is True
    assert payload["exec_brief_action"]["workbench_path"] == "/execution"
    assert payload["exec_brief_action"]["next_operator_step"]
    assert payload["slack_action"]["included"] is False
    assert payload["openclaw_action"]["included"] is False
    assert payload["next_operator_moves"]


def test_founder_command_prepare_follow_through_includes_slack_only_when_explicitly_requested(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_sample_contracts(), payload_invoices=[])

    response = client.post(
        "/actions/founder-command",
        json={
            "intent_hint": "prepare_follow_through",
            "command_text": "prepare follow-through for blocked contracts and send slack update",
            "action_mode": "preview_only",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["intent_interpreted"] == "prepare_follow_through"
    assert payload["response_package"] == "follow_through_package"
    assert payload["openclaw_action"]["included"] is True
    assert payload["slack_action"]["included"] is True


def test_founder_command_remind_me_later_execute_sends_digest_when_slack_configured(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-test")
    monkeypatch.setenv("SLACK_DEFAULT_CHANNEL", "C_DEMO_INTERNAL")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_sample_contracts(), payload_invoices=[])

    async def fake_send_to_slack(*, settings, channel, message_text):
        assert settings.slack_bot_token == "xoxb-test"
        assert channel == "C_DEMO_INTERNAL"
        assert message_text.startswith("*Reminder*")
        assert "Needs attention now" in message_text
        return {
            "request_url": "https://slack.com/api/chat.postMessage",
            "status_code": 200,
            "ok": True,
            "body": {"ok": True, "channel": "C_DEMO_INTERNAL", "ts": "1712618000.1200"},
        }

    monkeypatch.setattr(slack_communications, "_send_to_slack", fake_send_to_slack)

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "remind me later about blocked contracts",
            "action_mode": "execute",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["intent_interpreted"] == "remind_me_later"
    assert payload["response_package"] == "reminder_package"
    assert payload["reminder_action"]["send_attempted"] is True
    assert payload["reminder_action"]["send_succeeded"] is True
    assert payload["reminder_action"]["send_outcome_status"] == "sent"
    assert payload["execution_status"] == "execution_verified_partial"


def test_founder_command_remind_me_later_tomorrow_uses_reminder_timing_hint(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("OPENCLAW_GATEWAY_TOKEN", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_scope_sample_contracts(), payload_invoices=[])

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "remind me tomorrow about blocked contracts",
            "action_mode": "preview_only",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["intent_interpreted"] == "remind_me_later"
    in_scope_ids = [item["contract_id"] for item in payload["contracts_in_scope"]]
    assert in_scope_ids == ["contract-blocked"]
    assert payload["reminder_action"]["suggested_revisit_time"] == "tomorrow"
    assert payload["reminder_action"]["next_follow_up_date"]
    assert payload["reminder_action"]["escalation_if_unresolved_by"]
    assert "Why it matters:" in (payload["reminder_action"]["digest_text"] or "")
    assert any("blocked contracts" in note.lower() for note in payload["truth_notes"])


def test_founder_command_command_text_overrides_hint_for_intent_selection(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_scope_sample_contracts(), payload_invoices=[])

    response = client.post(
        "/actions/founder-command",
        json={
            "intent_hint": "prepare_follow_through",
            "command_text": "send slack update for blocked contracts",
            "action_mode": "preview_only",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["intent_interpreted"] == "send_slack_update"
    assert payload["response_package"] == "slack_package"
    assert payload["slack_action"]["included"] is True


def test_founder_command_narrows_scope_for_contracts_needing_review(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_scope_sample_contracts(), payload_invoices=[])

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "send slack update for contracts needing review",
            "action_mode": "preview_only",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    in_scope_ids = [item["contract_id"] for item in payload["contracts_in_scope"]]
    in_scope_statuses = {item["readiness_status"] for item in payload["contracts_in_scope"]}
    assert "contract-blocked" in in_scope_ids
    assert "contract-review" in in_scope_ids
    assert "contract-ready" not in in_scope_ids
    assert in_scope_statuses.issubset({"blocked", "review_required"})
    assert any("review_required + blocked" in note for note in payload["truth_notes"])


def test_founder_command_narrows_scope_for_blocked_contract_only(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_scope_sample_contracts(), payload_invoices=[])

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "prepare follow-through for blocked contracts",
            "action_mode": "preview_only",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    in_scope_ids = [item["contract_id"] for item in payload["contracts_in_scope"]]
    in_scope_statuses = {item["readiness_status"] for item in payload["contracts_in_scope"]}
    assert in_scope_ids == ["contract-blocked"]
    assert in_scope_statuses == {"blocked"}
    assert any("blocked contracts" in note for note in payload["truth_notes"])


def test_founder_command_matches_named_customer_scope_from_command_text(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_scope_sample_contracts(), payload_invoices=[])

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "send slack update for Beacon Bravo this afternoon",
            "action_mode": "preview_only",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    in_scope_ids = [item["contract_id"] for item in payload["contracts_in_scope"]]
    assert in_scope_ids == ["contract-review"]
    assert any("named contract/customer scope" in note for note in payload["truth_notes"])


def test_founder_command_narrows_scope_for_value_threshold(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_scope_sample_contracts(), payload_invoices=[])

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "send slack update for contracts over $50000",
            "action_mode": "preview_only",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    in_scope_ids = [item["contract_id"] for item in payload["contracts_in_scope"]]
    assert "contract-blocked" in in_scope_ids
    assert "contract-ready" in in_scope_ids
    assert "contract-review" not in in_scope_ids
    assert any("value threshold" in note for note in payload["truth_notes"])


def test_founder_command_narrows_scope_for_only_contracts_over_100k(
    client,
    override_justpaid_client,
    monkeypatch,
):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("OPENCLAW_GATEWAY_TOKEN", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_scope_sample_contracts(), payload_invoices=[])

    response = client.post(
        "/actions/founder-command",
        json={
            "command_text": "send me only contracts over $100k",
            "action_mode": "preview_only",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["intent_interpreted"] == "send_slack_update"
    in_scope_ids = [item["contract_id"] for item in payload["contracts_in_scope"]]
    assert in_scope_ids == ["contract-ready"]
    assert any("value threshold" in note for note in payload["truth_notes"])


def _sample_contracts():
    return [
        {
            "uuid": "contract-a",
            "title": "Implementation Order Form A",
            "customer": {"uuid": "cust-a", "name": "Acme Alpha"},
            "contract_status": "Draft",
            "contract_start_date": "2026-01-01",
            "contract_end_date": None,
            "contract_amount": "80000.00",
            "currency": "USD",
            "payment_terms": "net 30",
            "is_evergreen": True,
            "invoice_start_date": "2026-01-15",
            "preferred_invoice_day": None,
            "plan_items": [
                {"name": "Pilot Period", "pricing_model": "fixed"},
                {"name": "Continuation Period", "pricing_model": "fixed"},
            ],
            "contract_summary": "Phase rollout pending setup details.",
        },
        {
            "uuid": "contract-b",
            "title": "Implementation Order Form B",
            "customer": {"uuid": "cust-b", "name": "Beacon Bravo"},
            "contract_status": "Accepted",
            "contract_start_date": "2026-01-05",
            "contract_end_date": None,
            "contract_amount": "42500.00",
            "currency": "USD",
            "payment_terms": "net 90",
            "is_evergreen": True,
            "invoice_start_date": "2026-01-15",
            "preferred_invoice_day": None,
            "plan_items": [{"name": "Continuation Period", "pricing_model": "fixed"}],
            "contract_summary": "Billing config pending handoff.",
        },
        {
            "uuid": "contract-c",
            "title": "Implementation Order Form C",
            "customer": {"uuid": "cust-c", "name": "Caliber Charlie"},
            "contract_status": "Accepted",
            "contract_start_date": "2026-02-01",
            "contract_end_date": None,
            "contract_amount": "120000.00",
            "currency": "USD",
            "payment_terms": "net 30",
            "is_evergreen": True,
            "invoice_start_date": "2026-02-01",
            "preferred_invoice_day": 1,
            "plan_items": [{"name": "Managed Plan", "pricing_model": "fixed"}],
            "contract_summary": "Stable managed contract.",
        },
    ]


def _scope_sample_contracts():
    return [
        {
            "uuid": "contract-blocked",
            "title": "Blocked Implementation Order",
            "customer": {"uuid": "cust-blocked", "name": "Acme Delta"},
            "contract_status": "Draft",
            "contract_start_date": "2026-01-01",
            "contract_end_date": None,
            "contract_amount": "90000.00",
            "currency": "USD",
            "payment_terms": "net 30",
            "is_evergreen": True,
            "invoice_start_date": None,
            "preferred_invoice_day": None,
            "plan_items": [],
            "contract_summary": "Implementation still blocked on billing setup.",
        },
        {
            "uuid": "contract-review",
            "title": "Review Required Services Agreement",
            "customer": {"uuid": "cust-review", "name": "Beacon Bravo"},
            "contract_status": "Accepted",
            "contract_start_date": "2026-01-05",
            "contract_end_date": None,
            "contract_amount": "42000.00",
            "currency": "USD",
            "payment_terms": "net 90",
            "is_evergreen": False,
            "invoice_start_date": "2026-01-15",
            "preferred_invoice_day": 15,
            "plan_items": [{"name": "Continuation Period", "pricing_model": "fixed"}],
            "contract_summary": "Long payment terms require finance review.",
        },
        {
            "uuid": "contract-ready",
            "title": "Ready Managed Services Agreement",
            "customer": {"uuid": "cust-ready", "name": "Caliber Charlie"},
            "contract_status": "Accepted",
            "contract_start_date": "2026-02-01",
            "contract_end_date": None,
            "contract_amount": "120000.00",
            "currency": "USD",
            "payment_terms": "net 30",
            "is_evergreen": False,
            "invoice_start_date": "2026-02-01",
            "preferred_invoice_day": 1,
            "plan_items": [{"name": "Managed Plan", "pricing_model": "fixed"}],
            "contract_summary": "Stable managed contract with complete billing setup.",
        },
    ]
