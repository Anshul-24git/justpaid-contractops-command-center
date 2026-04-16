from app.services.agent_runs import reset_agent_runs
from app.services.briefing_loop import reset_briefing_history


def setup_function() -> None:
    reset_agent_runs()
    reset_briefing_history()


def teardown_function() -> None:
    reset_agent_runs()
    reset_briefing_history()


def test_demo_bootstrap_route_returns_created_state_shape(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=_sample_contracts(),
        payload_invoices=_sample_invoices(),
        payload_mrr=_sample_mrr(),
    )

    response = client.post(
        "/demo/bootstrap-state",
        json={"reset_existing": True, "include_timeline_preview": True},
    )
    payload = response.json()

    assert response.status_code == 200
    assert isinstance(payload["generated_at"], str)
    assert payload["reset_existing"] is True
    assert isinstance(payload["created_runs"], list)
    assert len(payload["created_runs"]) >= 3
    assert isinstance(payload["created_briefings"], list)
    assert len(payload["created_briefings"]) >= 2
    assert payload["created_bulk_run_id"] is not None
    assert any(item["source"] == "bulk" for item in payload["created_runs"])
    assert payload["post_state"]["runs_total"] >= len(payload["created_runs"])
    assert payload["post_state"]["briefing_history_total"] >= len(payload["created_briefings"])
    assert payload["post_state"]["timeline"]["follow_ups_scheduled"] >= 1
    assert any("Demo helper only" in note for note in payload["notes"])


def test_demo_bootstrap_populates_runs_and_briefing_history(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=_sample_contracts(),
        payload_invoices=_sample_invoices(),
        payload_mrr=_sample_mrr(),
    )

    bootstrap_response = client.post("/demo/bootstrap-state", json={"reset_existing": True})
    bootstrap_payload = bootstrap_response.json()
    assert bootstrap_response.status_code == 200

    runs_response = client.get("/agent/runs")
    runs_payload = runs_response.json()
    assert runs_response.status_code == 200
    assert runs_payload["count"] >= 3

    history_response = client.get("/briefings/history")
    history_payload = history_response.json()
    assert history_response.status_code == 200
    assert history_payload["count"] >= 2

    created_run_ids = {item["run_id"] for item in bootstrap_payload["created_runs"]}
    listed_run_ids = {item["run_id"] for item in runs_payload["items"]}
    assert created_run_ids <= listed_run_ids

    created_briefing_ids = {item["briefing_id"] for item in bootstrap_payload["created_briefings"]}
    listed_briefing_ids = {item["briefing_id"] for item in history_payload["items"]}
    assert created_briefing_ids <= listed_briefing_ids


def test_demo_bootstrap_makes_timeline_followups_and_escalations_non_empty(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=_sample_contracts(),
        payload_invoices=_sample_invoices(),
        payload_mrr=_sample_mrr(),
    )

    bootstrap_response = client.post("/demo/bootstrap-state", json={"reset_existing": True})
    assert bootstrap_response.status_code == 200

    timeline_response = client.get("/timeline/overview")
    timeline_payload = timeline_response.json()

    assert timeline_response.status_code == 200
    assert len(timeline_payload["follow_ups_scheduled"]) >= 1
    assert len(timeline_payload["escalations_due"]) >= 1
    assert len(timeline_payload["timeline_items"]) >= 1


def _sample_contracts() -> list[dict]:
    return [
        {
            "uuid": "contract-a",
            "title": "Implementation Order Form A",
            "customer": {"uuid": "cust-a", "name": "Acme Alpha"},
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
            "contract_summary": "Rollout blocked on setup.",
        },
        {
            "uuid": "contract-b",
            "title": "Implementation Order Form B",
            "customer": {"uuid": "cust-b", "name": "Beta Labs"},
            "contract_status": "Accepted",
            "contract_start_date": "2026-01-01",
            "contract_end_date": None,
            "contract_amount": "140000.00",
            "currency": "USD",
            "payment_terms": "net_60",
            "is_evergreen": False,
            "invoice_start_date": "2026-01-10",
            "preferred_invoice_day": 10,
            "plan_items": [{"name": "platform", "pricing_model": "fixed"}],
            "contract_summary": "Annual contracted services.",
        },
        {
            "uuid": "contract-c",
            "title": "Implementation Addendum C",
            "customer": {"uuid": "cust-c", "name": "Coda Systems"},
            "contract_status": "Draft",
            "contract_start_date": None,
            "contract_end_date": None,
            "contract_amount": "45000.00",
            "currency": "USD",
            "payment_terms": None,
            "is_evergreen": False,
            "invoice_start_date": None,
            "preferred_invoice_day": None,
            "plan_items": [],
            "contract_summary": "Pending launch details.",
        },
    ]


def _sample_invoices() -> list[dict]:
    return [
        {
            "uuid": "inv-open",
            "customer": {"uuid": "cust-b", "name": "Beta Labs"},
            "status": "open",
            "amount": "7200.00",
            "currency": "USD",
        },
        {
            "uuid": "inv-overdue",
            "customer": {"uuid": "cust-a", "name": "Acme Alpha"},
            "status": "overdue",
            "amount": "5100.00",
            "currency": "USD",
        },
    ]


def _sample_mrr() -> dict:
    return {
        "request_id": "req-demo-bootstrap",
        "data": [
            {"name": "MRR Change", "values": [{"year": 2026, "month": 4, "amount": -25}]},
            {"name": "NRR", "values": [{"year": 2026, "month": 4, "amount": 96}]},
        ],
    }
