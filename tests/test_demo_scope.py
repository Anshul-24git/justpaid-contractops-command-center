import json

from app.core.config import get_settings

CURATED_UUIDS = list(get_settings().demo_curated_contract_uuids)


def _build_contract(*, uuid: str, title: str, amount: str, status: str) -> dict[str, object]:
    return {
        "uuid": uuid,
        "title": title,
        "customer": {"uuid": f"cust-{uuid}", "name": f"Customer {uuid}"},
        "contract_status": status,
        "contract_start_date": "2026-01-01",
        "contract_amount": amount,
        "currency": "USD",
        "payment_terms": "net_30",
        "is_evergreen": False,
        "invoice_start_date": "2026-01-15",
        "preferred_invoice_day": 15,
        "plan_items": [{"name": "fixed", "pricing_model": "fixed"}],
    }


def _demo_scope_payload_contracts() -> list[dict[str, object]]:
    titles = [
        "CONTRACT_2_BLOCKED",
        "ABC Company Referral Marketing Services Agreement",
        "Contract_3_HIGH",
        "Contract_1_READY",
    ]
    statuses = ["Draft", "Accepted", "Draft", "Accepted"]

    curated_contracts = [
        _build_contract(
            uuid=uuid,
            title=titles[index % len(titles)],
            amount=str((index + 1) * 10000),
            status=statuses[index % len(statuses)],
        )
        for index, uuid in enumerate(CURATED_UUIDS)
    ]
    extra_contracts = [
        _build_contract(
            uuid="00000000-0000-0000-0000-000000000001",
            title="ABC Company Referral Marketing Services Agreement",
            amount="90000",
            status="Accepted",
        ),
        _build_contract(
            uuid="00000000-0000-0000-0000-000000000002",
            title="Contract_3_HIGH",
            amount="120000",
            status="Draft",
        ),
    ]
    return curated_contracts + extra_contracts


def test_demo_mode_contract_list_returns_only_allowlisted_uuids(client, override_justpaid_client, monkeypatch):
    monkeypatch.setenv("DEMO_MODE", "true")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_demo_scope_payload_contracts())

    response = client.get("/contracts")
    payload = response.json()

    assert response.status_code == 200
    assert payload["count"] == len(CURATED_UUIDS)
    returned_uuids = {item["uuid"] for item in payload["items"]}
    assert returned_uuids == set(CURATED_UUIDS)
    assert "00000000-0000-0000-0000-000000000001" not in returned_uuids
    assert "00000000-0000-0000-0000-000000000002" not in returned_uuids


def test_demo_mode_decision_summary_uses_filtered_scope(client, override_justpaid_client, monkeypatch):
    monkeypatch.setenv("DEMO_MODE", "true")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_demo_scope_payload_contracts())

    response = client.get("/portfolio/decision-summary")
    payload = response.json()

    assert response.status_code == 200
    assert payload["portfolio"]["total_contracts"] == len(CURATED_UUIDS)
    rendered = json.dumps(payload)
    assert "00000000-0000-0000-0000-000000000001" not in rendered
    assert "00000000-0000-0000-0000-000000000002" not in rendered


def test_demo_mode_revenue_confidence_uses_filtered_scope(client, override_justpaid_client, monkeypatch):
    monkeypatch.setenv("DEMO_MODE", "true")
    get_settings.cache_clear()
    override_justpaid_client(
        payload_contracts=_demo_scope_payload_contracts(),
        payload_invoices=[
            {"uuid": "inv-1", "customer": {"name": f"Customer {CURATED_UUIDS[0]}"}, "status": "paid", "amount": "100.00"},
        ],
    )

    response = client.get("/portfolio/revenue-confidence")
    payload = response.json()

    assert response.status_code == 200
    assert len(payload["contracts"]) == len(CURATED_UUIDS)
    expected_total_revenue = float(sum((index + 1) * 10000 for index, _ in enumerate(CURATED_UUIDS)))
    assert payload["total_contracted_revenue"] == expected_total_revenue
    returned_ids = {item["contract_id"] for item in payload["contracts"]}
    assert returned_ids == set(CURATED_UUIDS)


def test_demo_mode_founder_summary_uses_filtered_scope(client, override_justpaid_client, monkeypatch):
    monkeypatch.setenv("DEMO_MODE", "true")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_demo_scope_payload_contracts())

    response = client.get("/portfolio/founder-summary")
    payload = response.json()

    assert response.status_code == 200
    assert payload["portfolio_health"]["total_contracts"] == len(CURATED_UUIDS)
    top_contract_ids = {item["contract_id"] for item in payload["top_contracts"]}
    assert top_contract_ids.issubset(set(CURATED_UUIDS))
    rendered = json.dumps(payload)
    assert "00000000-0000-0000-0000-000000000001" not in rendered
    assert "00000000-0000-0000-0000-000000000002" not in rendered


def test_demo_mode_route_actions_uses_filtered_scope(client, override_justpaid_client, monkeypatch):
    monkeypatch.setenv("DEMO_MODE", "true")
    get_settings.cache_clear()
    override_justpaid_client(payload_contracts=_demo_scope_payload_contracts())

    response = client.post("/portfolio/route-actions")
    payload = response.json()

    assert response.status_code == 200
    assert payload["summary"]["total_contracts"] == len(CURATED_UUIDS)
    rendered = json.dumps(payload)
    assert "00000000-0000-0000-0000-000000000001" not in rendered
    assert "00000000-0000-0000-0000-000000000002" not in rendered
