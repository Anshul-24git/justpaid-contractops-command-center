def test_analyze_contract_happy_path(client, override_justpaid_client):
    override_justpaid_client(
        payload_detail={
            "uuid": "contract-400",
            "title": "Referral Marketing Services Agreement",
            "customer": {"uuid": "cust-400", "name": "Baseline"},
            "contract_status": "Accepted",
            "contract_start_date": "2026-01-01",
            "contract_end_date": None,
            "contract_amount": "120000.00",
            "currency": "USD",
            "payment_terms": "net_60",
            "is_evergreen": True,
            "invoice_start_date": "2026-01-15",
            "preferred_invoice_day": 15,
            "plan_items": [{"name": "Platform", "pricing_model": "fixed"}],
            "contract_summary": "Annual services contract.",
        }
    )

    response = client.post("/contracts/contract-400/analyze")
    payload = response.json()

    assert response.status_code == 200
    assert payload["contract_id"] == "contract-400"
    assert payload["readiness"]["risk_level"] in {"low", "medium", "high"}
    assert payload["readiness"]["status"] in {"ready", "review_required", "blocked"}
    assert isinstance(payload["readiness"]["blockers"], list)
    assert isinstance(payload["readiness"]["warnings"], list)
    assert isinstance(payload["readiness"]["readiness_rationale"], str)
    assert isinstance(payload["readiness"]["confidence_drivers"], list)
    assert isinstance(payload["readiness"]["risk_drivers"], list)
    assert payload["readiness_rationale"] == payload["readiness"]["readiness_rationale"]
    assert payload["confidence_drivers"] == payload["readiness"]["confidence_drivers"]
    assert payload["risk_drivers"] == payload["readiness"]["risk_drivers"]
    assert len(payload["confidence_drivers"]) >= 2
    assert len(payload["risk_drivers"]) >= 2
    assert isinstance(payload["brief"]["executive_summary"], str)
    assert payload["workflow_payload"]["contractId"] == "contract-400"
    assert payload["workflow_payload"]["readinessStatus"] == payload["readiness"]["status"]


def test_revenue_confidence_endpoint_returns_portfolio_breakdown(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=[
            {
                "uuid": "contract-h",
                "title": "MSA",
                "customer": {"uuid": "cust-1", "name": "Acme"},
                "contract_status": "Executed",
                "contract_start_date": "2026-01-01",
                "contract_amount": "100000.00",
                "currency": "USD",
                "payment_terms": "net_30",
                "is_evergreen": False,
                "invoice_start_date": "2026-01-15",
                "preferred_invoice_day": 15,
                "plan_items": [{"name": "fixed", "pricing_model": "fixed"}],
                "contract_summary": "Annual agreement",
            },
            {
                "uuid": "contract-m",
                "title": "Order Form",
                "customer": {"uuid": "cust-2", "name": "Beta"},
                "contract_status": "Draft",
                "contract_start_date": "2026-02-01",
                "contract_amount": "30000.00",
                "currency": "USD",
                "payment_terms": "net_60",
                "is_evergreen": True,
                "invoice_start_date": None,
                "preferred_invoice_day": None,
                "plan_items": [{"name": "usage overage", "pricing_model": "usage-based"}],
                "contract_summary": None,
            },
        ],
        payload_invoices=[
            {"uuid": "inv-1", "customer": {"name": "Acme"}, "status": "paid", "amount": "5000.00"},
            {"uuid": "inv-2", "customer": {"name": "Beta"}, "status": "open", "amount": "2000.00"},
        ],
        payload_mrr={
            "request_id": "req-1",
            "data": [
                {"name": "MRR Change", "values": [{"year": 2026, "month": 2, "amount": 100}]},
                {"name": "NRR", "values": [{"year": 2026, "month": 2, "amount": 102}]},
            ],
        },
    )

    response = client.get("/portfolio/revenue-confidence")
    payload = response.json()

    assert response.status_code == 200
    assert payload["total_contracted_revenue"] == 130000.0
    assert len(payload["contracts"]) == 2
    assert all(item["confidence_bucket"] in {"high", "medium", "low"} for item in payload["contracts"])
    assert all(item["readiness_status"] in {"ready", "review_required", "blocked"} for item in payload["contracts"])
    assert isinstance(payload["summary"], list)


def test_portfolio_decision_summary_endpoint_returns_grouped_issues(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=[
            {
                "uuid": "contract-r1",
                "title": "MSA",
                "customer": {"uuid": "cust-1", "name": "Acme"},
                "contract_status": "Executed",
                "contract_start_date": "2026-01-01",
                "contract_amount": "100000.00",
                "currency": "USD",
                "payment_terms": "net_30",
                "is_evergreen": False,
                "invoice_start_date": "2026-01-15",
                "preferred_invoice_day": 15,
                "plan_items": [{"name": "fixed", "pricing_model": "fixed"}],
                "contract_summary": "Annual agreement",
            },
            {
                "uuid": "contract-b1",
                "title": "Order Form",
                "customer": {"uuid": "cust-2", "name": "Beta"},
                "contract_status": "Draft",
                "contract_start_date": "2026-02-01",
                "contract_amount": "30000.00",
                "currency": "USD",
                "payment_terms": "net_60",
                "is_evergreen": True,
                "invoice_start_date": None,
                "preferred_invoice_day": None,
                "plan_items": [{"name": "usage overage", "pricing_model": "usage-based"}],
                "contract_summary": None,
            },
            {
                "uuid": "contract-b2",
                "title": "Implementation Phase Contract",
                "customer": {"uuid": "cust-3", "name": "Gamma"},
                "contract_status": "Draft",
                "contract_start_date": "2026-02-01",
                "contract_amount": "90000.00",
                "currency": "USD",
                "payment_terms": "net_90",
                "is_evergreen": False,
                "invoice_start_date": None,
                "preferred_invoice_day": None,
                "plan_items": [],
                "contract_summary": "Milestone-based rollout service",
            },
        ]
    )

    response = client.get("/portfolio/decision-summary")
    payload = response.json()

    assert response.status_code == 200
    assert payload["portfolio"]["total_contracts"] == 3
    assert payload["portfolio"]["blocked"] >= 1
    assert isinstance(payload["grouped_issues"], list)
    assert isinstance(payload["top_priority_contracts"], list)
    assert isinstance(payload["summary"], list)


def test_portfolio_route_actions_endpoint_returns_openclaw_payload(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=[
            {
                "uuid": "contract-b1",
                "title": "Order Form",
                "customer": {"uuid": "cust-2", "name": "Beta"},
                "contract_status": "Draft",
                "contract_start_date": "2026-02-01",
                "contract_amount": "30000.00",
                "currency": "USD",
                "payment_terms": "net_60",
                "is_evergreen": True,
                "invoice_start_date": None,
                "preferred_invoice_day": None,
                "plan_items": [{"name": "usage overage", "pricing_model": "usage-based"}],
                "contract_summary": None,
            },
            {
                "uuid": "contract-b2",
                "title": "Implementation Phase Contract",
                "customer": {"uuid": "cust-3", "name": "Gamma"},
                "contract_status": "Draft",
                "contract_start_date": "2026-02-01",
                "contract_amount": "90000.00",
                "currency": "USD",
                "payment_terms": "net_90",
                "is_evergreen": False,
                "invoice_start_date": None,
                "preferred_invoice_day": None,
                "plan_items": [],
                "contract_summary": "Milestone-based rollout service",
            },
        ]
    )

    response = client.post("/portfolio/route-actions")
    payload = response.json()

    assert response.status_code == 200
    assert payload["summary"]["total_contracts"] == 2
    assert isinstance(payload["grouped_issues"], list)
    assert isinstance(payload["actions"], list)
    assert any(action["type"] == "notify_slack" for action in payload["actions"])


def test_portfolio_decision_summary_uses_detail_enrichment_and_does_not_auto_block_accepted_contracts(
    client,
    override_justpaid_client,
):
    override_justpaid_client(
        payload_contracts=[
            {
                "uuid": "contract-accepted",
                "title": "MSA",
                "customer": {"uuid": "cust-a", "name": "Acme"},
                "contract_status": "Accepted",
                "contract_amount": "250000.00",
                "payment_terms": None,
                "invoice_start_date": None,
                "preferred_invoice_day": None,
                "plan_items": [],
            },
            {
                "uuid": "contract-draft",
                "title": "Order Form",
                "customer": {"uuid": "cust-d", "name": "DraftCo"},
                "contract_status": "Draft",
                "contract_amount": "12000.00",
                "payment_terms": None,
                "invoice_start_date": None,
                "preferred_invoice_day": None,
                "plan_items": [],
            },
        ],
        payload_details_by_id={
            "contract-accepted": {
                "uuid": "contract-accepted",
                "title": "MSA",
                "customer": {"uuid": "cust-a", "name": "Acme"},
                "contract_status": "Accepted",
                "contract_start_date": "2026-01-01",
                "contract_amount": "250000.00",
                "currency": "USD",
                "payment_terms": "net_30",
                "is_evergreen": False,
                "invoice_start_date": "2026-01-15",
                "preferred_invoice_day": 15,
                "plan_items": [{"name": "platform", "pricing_model": "fixed"}],
                "contract_summary": "Annual subscription agreement.",
            },
            "contract-draft": {
                "uuid": "contract-draft",
                "title": "Order Form",
                "customer": {"uuid": "cust-d", "name": "DraftCo"},
                "contract_status": "Draft",
                "contract_start_date": None,
                "contract_amount": "12000.00",
                "currency": "USD",
                "payment_terms": None,
                "is_evergreen": True,
                "invoice_start_date": None,
                "preferred_invoice_day": None,
                "plan_items": [],
                "contract_summary": None,
            },
        },
    )

    response = client.get("/portfolio/decision-summary")
    payload = response.json()

    assert response.status_code == 200
    assert payload["portfolio"]["total_contracts"] == 2
    assert payload["portfolio"]["ready"] + payload["portfolio"]["review_required"] >= 1
    grouped_issue_codes = {item["issue_code"] for item in payload["grouped_issues"]}
    assert "billing_setup_incomplete" in grouped_issue_codes
    assert "missing_invoice_day" not in grouped_issue_codes
    accepted_row = next(item for item in payload["top_priority_contracts"] if item["contract_id"] == "contract-accepted")
    assert accepted_row["status"] in {"ready", "review_required"}


def test_revenue_confidence_uses_detail_enrichment_and_avoids_all_low_confidence(
    client,
    override_justpaid_client,
):
    override_justpaid_client(
        payload_contracts=[
            {
                "uuid": "contract-accepted",
                "title": "MSA",
                "customer": {"uuid": "cust-a", "name": "Acme"},
                "contract_status": "Accepted",
                "contract_amount": "250000.00",
                "payment_terms": None,
                "invoice_start_date": None,
                "preferred_invoice_day": None,
                "plan_items": [],
            },
            {
                "uuid": "contract-draft",
                "title": "Order Form",
                "customer": {"uuid": "cust-d", "name": "DraftCo"},
                "contract_status": "Draft",
                "contract_amount": "12000.00",
                "payment_terms": None,
                "invoice_start_date": None,
                "preferred_invoice_day": None,
                "plan_items": [],
            },
        ],
        payload_details_by_id={
            "contract-accepted": {
                "uuid": "contract-accepted",
                "title": "MSA",
                "customer": {"uuid": "cust-a", "name": "Acme"},
                "contract_status": "Accepted",
                "contract_start_date": "2026-01-01",
                "contract_amount": "250000.00",
                "currency": "USD",
                "payment_terms": "net_30",
                "is_evergreen": False,
                "invoice_start_date": "2026-01-15",
                "preferred_invoice_day": 15,
                "plan_items": [{"name": "platform", "pricing_model": "fixed"}],
                "contract_summary": "Annual subscription agreement.",
            },
            "contract-draft": {
                "uuid": "contract-draft",
                "title": "Order Form",
                "customer": {"uuid": "cust-d", "name": "DraftCo"},
                "contract_status": "Draft",
                "contract_start_date": None,
                "contract_amount": "12000.00",
                "currency": "USD",
                "payment_terms": None,
                "is_evergreen": True,
                "invoice_start_date": None,
                "preferred_invoice_day": None,
                "plan_items": [],
                "contract_summary": None,
            },
        },
        payload_invoices=[
            {"uuid": "inv-1", "customer": {"name": "Acme"}, "status": "paid", "amount": "4000.00"},
            {"uuid": "inv-2", "customer": {"name": "DraftCo"}, "status": "open", "amount": "900.00"},
        ],
        payload_mrr={
            "request_id": "req-2",
            "data": [
                {"name": "MRR Change", "values": [{"year": 2026, "month": 2, "amount": 100}]},
                {"name": "NRR", "values": [{"year": 2026, "month": 2, "amount": 103}]},
            ],
        },
    )

    response = client.get("/portfolio/revenue-confidence")
    payload = response.json()

    assert response.status_code == 200
    accepted_row = next(item for item in payload["contracts"] if item["contract_id"] == "contract-accepted")
    assert accepted_row["confidence_bucket"] in {"high", "medium"}
    assert all(len(item["reasons"]) <= 4 for item in payload["contracts"])


def test_route_actions_are_compressed_and_include_context(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=[
            {
                "uuid": f"contract-{idx}",
                "title": "Order Form",
                "customer": {"uuid": f"cust-{idx}", "name": f"Customer {idx}"},
                "contract_status": "Draft",
                "contract_start_date": "2026-02-01",
                "contract_amount": "25000.00",
                "currency": "USD",
                "payment_terms": None,
                "is_evergreen": True,
                "invoice_start_date": None,
                "preferred_invoice_day": None,
                "plan_items": [],
                "contract_summary": None,
            }
            for idx in range(1, 8)
        ]
    )

    response = client.post("/portfolio/route-actions")
    payload = response.json()

    assert response.status_code == 200
    assert len(payload["actions"]) <= 5
    for action in payload["actions"]:
        assert "route_action_id" in action
        assert "owner_hint" in action
        assert action["owner_lane"] == action["owner_hint"]
        assert "contracts_affected" in action
        assert "estimated_value_at_risk" in action
    dedupe_key = {(action["type"], action.get("issue_code"), action.get("owner_hint")) for action in payload["actions"]}
    assert len(dedupe_key) == len(payload["actions"])


def test_openai_fallback_still_works_when_key_missing(client, override_justpaid_client, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    get_settings.cache_clear()

    override_justpaid_client(
        payload_detail={
            "uuid": "contract-openai-fallback",
            "title": "MSA",
            "customer": {"uuid": "cust-f", "name": "Fallback Co"},
            "contract_status": "Accepted",
            "contract_start_date": "2026-01-01",
            "contract_amount": "120000.00",
            "currency": "USD",
            "payment_terms": "net_30",
            "is_evergreen": False,
            "invoice_start_date": "2026-01-15",
            "preferred_invoice_day": 15,
            "plan_items": [{"name": "fixed", "pricing_model": "fixed"}],
            "contract_summary": "Annual agreement",
        }
    )

    response = client.post("/contracts/contract-openai-fallback/analyze?llm_enhanced=true")
    payload = response.json()

    assert response.status_code == 200
    assert payload["contract_id"] == "contract-openai-fallback"
    assert isinstance(payload["brief"]["executive_summary"], str)


def test_founder_summary_endpoint_returns_boardroom_shape(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=[
            {
                "uuid": "contract-1",
                "title": "MSA",
                "customer": {"uuid": "cust-1", "name": "Acme"},
                "contract_status": "Accepted",
                "contract_start_date": "2026-01-01",
                "contract_amount": "200000.00",
                "currency": "USD",
                "payment_terms": "net_30",
                "is_evergreen": False,
                "invoice_start_date": "2026-01-15",
                "preferred_invoice_day": 15,
                "plan_items": [{"name": "fixed", "pricing_model": "fixed"}],
            },
            {
                "uuid": "contract-2",
                "title": "Order Form",
                "customer": {"uuid": "cust-2", "name": "Beta"},
                "contract_status": "Draft",
                "contract_start_date": "2026-02-01",
                "contract_amount": "120000.00",
                "currency": "USD",
                "payment_terms": "net_60",
                "is_evergreen": True,
                "invoice_start_date": None,
                "preferred_invoice_day": None,
                "plan_items": [],
            },
            {
                "uuid": "contract-3",
                "title": "Implementation Agreement",
                "customer": {"uuid": "cust-3", "name": "Gamma"},
                "contract_status": "Executed",
                "contract_start_date": "2026-01-10",
                "contract_amount": "75000.00",
                "currency": "USD",
                "payment_terms": "net_30",
                "is_evergreen": False,
                "invoice_start_date": "2026-01-20",
                "preferred_invoice_day": 20,
                "plan_items": [{"name": "phase one", "pricing_model": "fixed"}],
            },
        ],
        payload_invoices=[
            {"uuid": "inv-1", "customer": {"name": "Acme"}, "status": "paid", "amount": "5000.00"},
            {"uuid": "inv-2", "customer": {"name": "Beta"}, "status": "open", "amount": "2200.00"},
        ],
        payload_mrr={
            "request_id": "req-founder",
            "data": [
                {"name": "MRR Change", "values": [{"year": 2026, "month": 3, "amount": 80}]},
                {"name": "NRR", "values": [{"year": 2026, "month": 3, "amount": 101}]},
            ],
        },
    )

    response = client.get("/portfolio/founder-summary")
    payload = response.json()

    assert response.status_code == 200
    assert isinstance(payload["headline"], str)
    assert isinstance(payload["subheadline"], str)
    assert payload["portfolio_health"]["total_contracts"] == 3
    assert "estimated_revenue_at_risk" in payload["revenue_view"]
    assert isinstance(payload["top_findings"], list)
    assert isinstance(payload["recommended_moves"], list)
    assert isinstance(payload["top_contracts"], list)
    joined_findings = " ".join(payload["top_findings"])
    assert "billing_setup_incomplete" not in joined_findings
    assert all(move["owner_hint"] in {"finance", "ops", "leadership"} for move in payload["recommended_moves"])
    assert all(move["owner_lane"] == move["owner_hint"] for move in payload["recommended_moves"])


def test_analyze_contract_primary_actions_are_human_readable_and_capped(client, override_justpaid_client):
    override_justpaid_client(
        payload_detail={
            "uuid": "contract-primary-actions",
            "title": "Complex Billing Contract",
            "customer": {"uuid": "cust-pa", "name": "ActionCo"},
            "contract_status": "Draft",
            "contract_start_date": None,
            "contract_end_date": None,
            "contract_amount": "0.00",
            "currency": "USD",
            "payment_terms": None,
            "is_evergreen": True,
            "invoice_start_date": None,
            "preferred_invoice_day": None,
            "plan_items": [],
            "contract_summary": "Phase-based recurring implementation service.",
        }
    )

    response = client.post("/contracts/contract-primary-actions/analyze")
    payload = response.json()

    assert response.status_code == 200
    primary_actions = payload["readiness"]["primary_actions"]
    assert 1 <= len(primary_actions) <= 5
    assert len(primary_actions) <= len(payload["readiness"]["recommended_actions"])
    assert all(action["priority"] in {"high", "medium", "low"} for action in primary_actions)
    assert all("_" not in action["title"] for action in primary_actions)
    assert all(len(action["title"].split()) >= 2 for action in primary_actions)
