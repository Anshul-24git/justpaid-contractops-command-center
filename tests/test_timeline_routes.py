from app.services.agent_runs import reset_agent_runs


def setup_function() -> None:
    reset_agent_runs()


def teardown_function() -> None:
    reset_agent_runs()


def test_timeline_overview_response_shape_and_payment_sections(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=_timeline_contracts(),
        payload_invoices=_timeline_invoices(),
        payload_mrr=_timeline_mrr(),
    )

    response = client.get("/timeline/overview")
    payload = response.json()

    assert response.status_code == 200
    assert isinstance(payload["generated_at"], str)
    assert isinstance(payload["range_start"], str)
    assert isinstance(payload["range_end"], str)
    assert isinstance(payload["payments_expected"], list)
    assert isinstance(payload["payments_at_risk"], list)
    assert isinstance(payload["follow_ups_scheduled"], list)
    assert isinstance(payload["escalations_due"], list)
    assert isinstance(payload["timeline_items"], list)
    assert isinstance(payload["calendar_items_by_date"], dict)
    assert isinstance(payload["weekly_summary"], list)
    assert isinstance(payload["monthly_summary"], list)
    assert len(payload["weekly_summary"]) == 3
    assert len(payload["monthly_summary"]) == 3

    expected = next(item for item in payload["payments_expected"] if item["customer_name"] == "Acme Alpha")
    assert expected["type"] == "payment_expected"
    assert expected["amount"] == 6500.0
    assert expected["confidence_bucket"] in {"high", "medium", "low"}
    assert expected["urgency"] in {"low", "medium", "high"}

    at_risk = next(item for item in payload["payments_at_risk"] if item["customer_name"] == "Beta Labs")
    assert at_risk["type"] == "payment_at_risk"
    assert at_risk["amount"] == 8100.0
    assert at_risk["urgency"] == "high"


def test_timeline_overview_includes_follow_ups_and_escalations_from_runs(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=_timeline_contracts(),
        payload_invoices=_timeline_invoices(),
        payload_mrr=_timeline_mrr(),
    )

    bulk_response = client.post(
        "/agent/runs/bulk",
        json={
            "issue_code": "contract_not_bill_ready",
            "grouped_issue_label": "Contracts are not yet ready for billing automation",
            "owner_lane": "ops",
            "contract_ids": ["contract-a", "contract-b"],
        },
    )
    bulk_payload = bulk_response.json()
    assert bulk_response.status_code == 200

    timeline_response = client.get("/timeline/overview")
    timeline_payload = timeline_response.json()
    assert timeline_response.status_code == 200

    follow_up = next(
        item
        for item in timeline_payload["follow_ups_scheduled"]
        if item["linked_run_id"] == bulk_payload["run_id"]
    )
    assert follow_up["type"] == "follow_up"
    assert follow_up["issue_code"] == "contract_not_bill_ready"
    assert follow_up["owner_lane"] in {"ops", "finance", "leadership"}
    assert isinstance(follow_up["contract_ids"], list)

    escalation = next(
        item
        for item in timeline_payload["escalations_due"]
        if item["linked_run_id"] == bulk_payload["run_id"]
    )
    assert escalation["type"] == "escalation"
    assert escalation["urgency"] == "high"
    assert escalation["notes"]


def test_timeline_overview_summary_is_stable_without_llm(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=_timeline_contracts(),
        payload_invoices=_timeline_invoices(),
        payload_mrr=_timeline_mrr(),
    )

    first_response = client.get("/timeline/overview")
    second_response = client.get("/timeline/overview")

    first = first_response.json()
    second = second_response.json()

    assert first_response.status_code == 200
    assert second_response.status_code == 200
    assert first["weekly_summary"] == second["weekly_summary"]
    assert first["monthly_summary"] == second["monthly_summary"]


def _timeline_contracts() -> list[dict]:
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
            "payment_terms": "net_90",
            "is_evergreen": True,
            "invoice_start_date": None,
            "preferred_invoice_day": None,
            "plan_items": [],
            "contract_summary": "Rollout pending details.",
        },
    ]


def _timeline_invoices() -> list[dict]:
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


def _timeline_mrr() -> dict:
    return {
        "request_id": "req-timeline",
        "data": [
            {"name": "MRR Change", "values": [{"year": 2026, "month": 4, "amount": -50}]},
            {"name": "NRR", "values": [{"year": 2026, "month": 4, "amount": 97}]},
        ],
    }
