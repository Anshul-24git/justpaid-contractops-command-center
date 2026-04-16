from app.core.config import get_settings
from app.services.agent_runs import reset_agent_runs
from app.services.briefing_loop import reset_briefing_history


def setup_function() -> None:
    reset_agent_runs()
    reset_briefing_history()


def teardown_function() -> None:
    reset_agent_runs()
    reset_briefing_history()


def test_api_watchdog_overview_response_shape(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=_sample_contracts(),
        payload_invoices=_sample_invoices(),
        payload_mrr=_sample_mrr(),
    )

    response = client.get("/api-watchdog/overview")
    payload = response.json()

    assert response.status_code == 200
    assert isinstance(payload["generated_at"], str)
    assert isinstance(payload["integration_endpoints"], list)
    assert isinstance(payload["object_families"], list)
    assert isinstance(payload["api_coverage_observations"], list)
    assert isinstance(payload["data_shape_observations"], list)
    assert isinstance(payload["pagination_webhook_error_awareness"], list)
    assert isinstance(payload["automation_confidence_areas"], list)
    assert isinstance(payload["automation_caution_areas"], list)

    endpoint_paths = {item["path"] for item in payload["integration_endpoints"]}
    assert "/api/v1/contract/" in endpoint_paths
    assert "/timeline/overview" in endpoint_paths
    assert "/agent/runs/bulk" in endpoint_paths
    assert "/openclaw/status" in endpoint_paths
    endpoint_types = {item["path"]: item["endpoint_type"] for item in payload["integration_endpoints"]}
    assert endpoint_types["/agent/plan"] == "write"
    assert endpoint_types["/agent/runs/bulk"] == "write"

    families = {item["family"] for item in payload["object_families"]}
    assert {"contracts", "invoices", "customers", "payments", "metrics", "runs", "timeline"} <= families

    shape_fields = {(item["object_family"], item["field"]) for item in payload["data_shape_observations"]}
    assert ("contracts", "payment_terms") in shape_fields
    assert ("invoices", "due_date") in shape_fields


def test_briefing_generate_response_shape_and_context_inclusion(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=_sample_contracts(),
        payload_invoices=_sample_invoices(),
        payload_mrr=_sample_mrr(),
    )

    run_response = client.post(
        "/agent/runs/bulk",
        json={
            "issue_code": "contract_not_bill_ready",
            "grouped_issue_label": "Contracts are not yet ready for billing automation",
            "owner_lane": "ops",
            "contract_ids": ["contract-a", "contract-b"],
        },
    )
    run_payload = run_response.json()
    assert run_response.status_code == 200

    briefing_response = client.post(
        "/briefings/generate",
        json={
            "briefing_type": "weekly",
            "focus": "founder",
            "compare_to_previous": True,
            "llm_polish": False,
        },
    )
    payload = briefing_response.json()

    assert briefing_response.status_code == 200
    assert payload["briefing_type"] == "weekly"
    assert payload["focus"] == "founder"
    assert isinstance(payload["headline"], str)
    assert isinstance(payload["summary"], str)
    assert isinstance(payload["top_findings"], list)
    assert isinstance(payload["open_actions"], list)
    assert isinstance(payload["upcoming_risks"], list)
    assert isinstance(payload["what_changed"], list)
    assert isinstance(payload["recommended_moves"], list)
    assert isinstance(payload["source_snapshot"], dict)
    assert payload["source_snapshot"]["grouped_issues_count"] >= 1
    assert payload["source_snapshot"]["payments_at_risk_count"] >= 1

    open_action_run_ids = {item.get("linked_run_id") for item in payload["open_actions"]}
    assert run_payload["run_id"] in open_action_run_ids
    risk_types = {item["title"] for item in payload["upcoming_risks"]}
    assert any("Escalation deadline" in title or "Payment at risk" in title for title in risk_types)
    assert any("Primary grouped issue" in finding for finding in payload["top_findings"])


def test_briefing_generate_deterministic_fallback_without_llm(client, override_justpaid_client, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "")
    get_settings.cache_clear()
    override_justpaid_client(
        payload_contracts=_sample_contracts(),
        payload_invoices=_sample_invoices(),
        payload_mrr=_sample_mrr(),
    )

    response = client.post(
        "/briefings/generate",
        json={
            "briefing_type": "daily",
            "focus": "ops",
            "compare_to_previous": False,
            "llm_polish": True,
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["llm_enhanced"] is False
    assert isinstance(payload["headline"], str)
    assert isinstance(payload["summary"], str)
    assert payload["what_changed"] == ["Compare-to-previous disabled for this briefing request."]


def test_briefing_history_returns_prior_snapshots(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=_sample_contracts(),
        payload_invoices=_sample_invoices(),
        payload_mrr=_sample_mrr(),
    )

    first = client.post(
        "/briefings/generate",
        json={
            "briefing_type": "daily",
            "focus": "founder",
            "compare_to_previous": False,
            "llm_polish": False,
        },
    ).json()
    second = client.post(
        "/briefings/generate",
        json={
            "briefing_type": "weekly",
            "focus": "ops",
            "compare_to_previous": False,
            "llm_polish": False,
        },
    ).json()

    history_response = client.get("/briefings/history?limit=10")
    payload = history_response.json()

    assert history_response.status_code == 200
    assert payload["count"] == 2
    assert payload["items"][0]["briefing_id"] == second["briefing_id"]
    assert payload["items"][1]["briefing_id"] == first["briefing_id"]
    for item in payload["items"]:
        assert isinstance(item["briefing_id"], str)
        assert item["briefing_type"] in {"daily", "weekly", "monday", "delta"}
        assert item["focus"] in {"founder", "cto", "ops"}
        assert isinstance(item["created_at"], str)
        assert item["generated_at"] == item["created_at"]
        assert isinstance(item["headline"], str)
        assert isinstance(item["summary"], str)
        assert isinstance(item["source_snapshot"], dict)


def test_briefing_delta_fields_are_stable_with_compare_to_previous(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=_sample_contracts(),
        payload_invoices=_sample_invoices(),
        payload_mrr=_sample_mrr(),
    )

    first = client.post(
        "/briefings/generate",
        json={
            "briefing_type": "weekly",
            "focus": "founder",
            "compare_to_previous": True,
            "llm_polish": False,
        },
    ).json()
    assert first["previous_briefing_id"] is None
    assert first["changed_risks_count"] is None
    assert first["changed_runs_count"] is None
    assert isinstance(first["delta_summary"], str)

    run_response = client.post(
        "/agent/runs/bulk",
        json={
            "issue_code": "contract_not_bill_ready",
            "grouped_issue_label": "Contracts are not yet ready for billing automation",
            "owner_lane": "ops",
            "contract_ids": ["contract-a", "contract-b"],
        },
    )
    assert run_response.status_code == 200

    second_response = client.post(
        "/briefings/generate",
        json={
            "briefing_type": "weekly",
            "focus": "founder",
            "compare_to_previous": True,
            "llm_polish": False,
        },
    )
    second = second_response.json()

    assert second_response.status_code == 200
    assert second["previous_briefing_id"] == first["briefing_id"]
    assert isinstance(second["delta_summary"], str)
    assert isinstance(second["changed_risks_count"], int)
    assert isinstance(second["changed_runs_count"], int)
    assert any("Previous snapshot generated at" in item for item in second["what_changed"])


def _sample_contracts() -> list[dict]:
    return [
        {
            "uuid": "contract-a",
            "title": "Implementation Order Form A",
            "customer": {"uuid": "cust-a", "name": "Acme Alpha"},
            "contract_status": "Accepted",
            "contract_start_date": "2026-01-01",
            "contract_end_date": None,
            "contract_amount": "120000.00",
            "currency": "USD",
            "payment_terms": "net_30",
            "is_evergreen": False,
            "invoice_start_date": "2026-01-15",
            "preferred_invoice_day": 15,
            "plan_items": [{"name": "platform", "pricing_model": "fixed"}],
            "contract_summary": "Annual agreement.",
        },
        {
            "uuid": "contract-b",
            "title": "Implementation Order Form B",
            "customer": {"uuid": "cust-b", "name": "Beta Labs"},
            "contract_status": "Draft",
            "contract_start_date": None,
            "contract_end_date": None,
            "contract_amount": "90000.00",
            "currency": "USD",
            "payment_terms": None,
            "is_evergreen": True,
            "invoice_start_date": None,
            "preferred_invoice_day": None,
            "plan_items": [],
            "contract_summary": "Rollout pending details.",
        },
    ]


def _sample_invoices() -> list[dict]:
    return [
        {
            "uuid": "inv-open",
            "customer": {"uuid": "cust-a", "name": "Acme Alpha"},
            "status": "open",
            "amount": "6500.00",
            "currency": "USD",
        },
        {
            "uuid": "inv-overdue",
            "customer": {"uuid": "cust-b", "name": "Beta Labs"},
            "status": "overdue",
            "amount": "8100.00",
            "currency": "USD",
        },
    ]


def _sample_mrr() -> dict:
    return {
        "request_id": "req-watchdog-briefing",
        "data": [
            {"name": "MRR Change", "values": [{"year": 2026, "month": 4, "amount": -40}]},
            {"name": "NRR", "values": [{"year": 2026, "month": 4, "amount": 98}]},
        ],
    }
