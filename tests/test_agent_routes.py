import pytest

from app.core.config import get_settings
from app.services.agent_runs import reset_agent_runs


@pytest.fixture(autouse=True)
def reset_agent_runs_between_tests():
    reset_agent_runs()
    yield
    reset_agent_runs()


def test_agent_plan_returns_structured_phase_shape(client, override_justpaid_client):
    override_justpaid_client(payload_contracts=_sample_contracts())

    response = client.post(
        "/agent/plan",
        json={
            "instruction": "Create a follow-through plan for current at-risk implementations.",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["run_id"].startswith("arun_")
    assert isinstance(payload["created_at"], str)
    assert isinstance(payload["updated_at"], str)
    assert payload["status"] in {
        "planned",
        "communications_prepared",
        "follow_up_scheduled",
        "escalation_pending",
        "resolved",
    }
    assert isinstance(payload["status_reason"], str)
    assert isinstance(payload["next_status_options"], list)
    assert payload["goal"].startswith("Create a follow-through plan")
    assert payload["intent_type"] in {
        "portfolio_follow_through",
        "contract_follow_through",
        "issue_remediation",
        "execution_handoff",
        "implementation_coordination",
    }
    assert isinstance(payload["summary"], str)
    assert isinstance(payload["contracts_in_scope"], list)
    assert isinstance(payload["issues_in_scope"], list)
    assert isinstance(payload["tasks"], list)
    assert isinstance(payload["communication_actions"], list)
    assert isinstance(payload["follow_up"], list)
    assert isinstance(payload["openclaw_plan"], dict)
    assert payload["openclaw_plan"]["dry_run_default"] is True
    assert "selected_context" in payload
    channels = {item["channel"] for item in payload["communication_actions"]}
    assert "slack_internal" in channels
    assert "email_internal" in channels
    for action in payload["communication_actions"]:
        assert isinstance(action["purpose"], str)
        assert isinstance(action["draft"], str)
        assert isinstance(action["recommended_send_timing"], str)
        assert action["urgency"] in {"low", "medium", "high"}
    for follow_up in payload["follow_up"]:
        assert isinstance(follow_up["next_follow_up_date"], str)
        assert follow_up["cadence"] in {"daily", "weekly", "biweekly"}
        assert isinstance(follow_up["follow_up_channel"], str)
        assert isinstance(follow_up["escalation_if_unresolved_by"], str)
        assert isinstance(follow_up["escalation_reason"], str)


def test_agent_plan_propagates_selected_context_identifiers(client, override_justpaid_client):
    override_justpaid_client(payload_contracts=_sample_contracts())

    seed_response = client.post(
        "/agent/plan",
        json={"instruction": "Seed route action context."},
    )
    seed_payload = seed_response.json()
    route_action_id = seed_payload["openclaw_plan"]["route_action_id"]

    response = client.post(
        "/agent/plan",
        json={
            "instruction": "Use selected context and prepare issue remediation handoff.",
            "contract_id": "contract-a",
            "issue_code": "contract_not_bill_ready",
            "grouped_issue_label": "Contracts are not yet ready for billing automation",
            "route_action_id": route_action_id,
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["selected_context"]["contract_id"] == "contract-a"
    assert payload["selected_context"]["contract_ids"] == []
    assert payload["selected_context"]["issue_code"] == "contract_not_bill_ready"
    assert payload["selected_context"]["grouped_issue_label"] == "Contracts are not yet ready for billing automation"
    assert payload["selected_context"]["route_action_id"] == route_action_id
    assert any(item["contract_id"] == "contract-a" for item in payload["contracts_in_scope"])
    assert payload["openclaw_plan"]["issue_code"] == "contract_not_bill_ready"
    assert payload["openclaw_plan"]["route_action_id"] == route_action_id
    internal_email = next(item for item in payload["communication_actions"] if item["channel"] == "email_internal")
    assert "route_action_id=" in internal_email["draft"]
    assert "contract_not_bill_ready" in internal_email["draft"]
    assert any(item["channel"] == "email_customer" for item in payload["communication_actions"])


def test_agent_plan_falls_back_when_openai_key_missing(client, override_justpaid_client, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_sample_contracts())

    response = client.post(
        "/agent/plan",
        json={
            "instruction": "Draft implementation execution plan with concise summary.",
            "transcript_text": "Founder asked for tighter owner lanes and weekly follow-up.",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["llm_enhanced"] is False
    assert payload["summary"].startswith("Prepared an")
    assert len(payload["communication_actions"]) >= 2
    for action in payload["communication_actions"]:
        assert isinstance(action["draft"], str)
        assert action["draft"].strip()
        assert action["purpose"].strip()
    for follow_up in payload["follow_up"]:
        assert follow_up["next_follow_up_date"] >= payload["created_at"][:10]
        assert follow_up["escalation_if_unresolved_by"] >= follow_up["next_follow_up_date"]


def test_agent_runs_list_and_detail_retrieve_generated_plan(client, override_justpaid_client):
    override_justpaid_client(payload_contracts=_sample_contracts())

    first = client.post("/agent/plan", json={"instruction": "Plan execution for Contract A."}).json()
    second = client.post("/agent/plan", json={"instruction": "Plan execution for Contract B."}).json()

    runs_response = client.get("/agent/runs")
    runs_payload = runs_response.json()

    assert runs_response.status_code == 200
    assert runs_payload["count"] == 2
    run_ids = {item["run_id"] for item in runs_payload["items"]}
    assert first["run_id"] in run_ids
    assert second["run_id"] in run_ids
    for item in runs_payload["items"]:
        assert "instruction" in item
        assert "goal" in item
        assert "summary" in item
        assert item["status"] in {
            "planned",
            "communications_prepared",
            "follow_up_scheduled",
            "escalation_pending",
            "resolved",
        }
        assert isinstance(item["updated_at"], str)
        assert isinstance(item["status_reason"], str)

    detail_response = client.get(f"/agent/runs/{second['run_id']}")
    detail_payload = detail_response.json()

    assert detail_response.status_code == 200
    assert detail_payload["run_id"] == second["run_id"]
    assert detail_payload["instruction"] == "Plan execution for Contract B."
    assert isinstance(detail_payload["tasks"], list)
    assert isinstance(detail_payload["communication_actions"], list)
    assert isinstance(detail_payload["follow_up"], list)
    assert detail_payload["status"] in {
        "planned",
        "communications_prepared",
        "follow_up_scheduled",
        "escalation_pending",
        "resolved",
    }
    assert isinstance(detail_payload["status_reason"], str)
    assert isinstance(detail_payload["updated_at"], str)
    assert isinstance(detail_payload["next_status_options"], list)


def test_agent_run_activity_shape_and_context(client, override_justpaid_client):
    override_justpaid_client(payload_contracts=_sample_contracts())

    run_payload = client.post(
        "/agent/runs/bulk",
        json={
            "grouped_issue_label": "Contracts are not yet ready for billing automation",
            "issue_code": "contract_not_bill_ready",
            "owner_lane": "ops",
            "contract_ids": ["contract-a", "contract-b"],
        },
    ).json()

    response = client.get(f"/agent/runs/{run_payload['run_id']}/activity")
    payload = response.json()

    assert response.status_code == 200
    assert payload["run_id"] == run_payload["run_id"]
    assert payload["status"] in {
        "planned",
        "communications_prepared",
        "follow_up_scheduled",
        "escalation_pending",
        "resolved",
    }
    assert isinstance(payload["status_reason"], str)
    assert isinstance(payload["generated_at"], str)
    assert isinstance(payload["items"], list)
    assert payload["items"]
    activity_types = {item["activity_type"] for item in payload["items"]}
    assert "created" in activity_types
    assert "communications_prepared" in activity_types
    assert "follow_up_scheduled" in activity_types
    assert "status_changed" in activity_types
    for item in payload["items"]:
        assert isinstance(item["occurred_at"], str)
        assert isinstance(item["title"], str)


def test_agent_plan_status_progression_shape_is_present(client, override_justpaid_client):
    override_justpaid_client(payload_contracts=_sample_contracts())

    response = client.post(
        "/agent/plan",
        json={"instruction": "Prepare implementation follow-through run."},
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["status"] in {
        "planned",
        "communications_prepared",
        "follow_up_scheduled",
        "escalation_pending",
        "resolved",
    }
    assert isinstance(payload["status_reason"], str)
    assert payload["status_reason"].strip()
    assert isinstance(payload["next_status_options"], list)
    if payload["status"] != "resolved":
        assert payload["next_status_options"]


def test_agent_bulk_run_creation_from_grouped_issue_context(client, override_justpaid_client):
    override_justpaid_client(payload_contracts=_sample_contracts())

    response = client.post(
        "/agent/runs/bulk",
        json={
            "grouped_issue_label": "Contracts are not yet ready for billing automation",
            "issue_code": "contract_not_bill_ready",
            "owner_lane": "ops",
            "contract_ids": ["contract-a", "contract-b"],
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["run_id"].startswith("arun_")
    assert payload["status"] in {
        "planned",
        "communications_prepared",
        "follow_up_scheduled",
        "escalation_pending",
        "resolved",
    }
    assert payload["selected_context"]["issue_code"] == "contract_not_bill_ready"
    assert payload["selected_context"]["grouped_issue_label"] == "Contracts are not yet ready for billing automation"
    assert payload["selected_context"]["owner_lane"] == "ops"
    assert payload["selected_context"]["contract_ids"] == ["contract-a", "contract-b"]
    assert payload["openclaw_plan"]["owner_lane"] == "ops"
    assert payload["openclaw_plan"]["source_context"] == "grouped_issue"
    assert payload["openclaw_plan"]["contract_ids"] == ["contract-a", "contract-b"]
    assert any(issue["issue_code"] == "contract_not_bill_ready" for issue in payload["issues_in_scope"])
    assert isinstance(payload["communication_actions"], list)
    assert isinstance(payload["follow_up"], list)


def test_agent_plan_follow_up_fields_shift_with_urgency(client, override_justpaid_client):
    override_justpaid_client(payload_contracts=_sample_contracts())

    response = client.post(
        "/agent/plan",
        json={
            "instruction": "Urgently remediate blocker and execute follow-through.",
            "contract_id": "contract-a",
            "issue_code": "contract_not_bill_ready",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    first_follow_up = payload["follow_up"][0]
    assert first_follow_up["urgency"] == "high"
    assert first_follow_up["cadence"] == "daily"
    assert first_follow_up["follow_up_channel"] in {"slack_internal", "email_internal"}
    assert first_follow_up["escalation_reason"]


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
            "title": "Annual Services Agreement B",
            "customer": {"uuid": "cust-b", "name": "Beta Labs"},
            "contract_status": "Accepted",
            "contract_start_date": "2026-01-01",
            "contract_end_date": None,
            "contract_amount": "120000.00",
            "currency": "USD",
            "payment_terms": "net_30",
            "is_evergreen": False,
            "invoice_start_date": "2026-01-10",
            "preferred_invoice_day": 10,
            "plan_items": [{"name": "platform", "pricing_model": "fixed"}],
            "contract_summary": "Executed annual subscription.",
        },
    ]
