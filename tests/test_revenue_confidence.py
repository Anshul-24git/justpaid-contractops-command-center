from app.schemas.contract import ContractDetailResponse
from app.schemas.invoice import InvoiceSummary
from app.services.revenue_confidence import build_revenue_confidence


def test_revenue_confidence_buckets_revenue_and_returns_summary():
    contracts = [
        ContractDetailResponse(
            uuid="c-high",
            title="MSA",
            customer_name="Acme",
            contract_status="Executed",
            contract_start_date="2026-01-01",
            contract_amount=100000.0,
            currency="USD",
            payment_terms="net_30",
            is_evergreen=False,
            invoice_start_date="2026-01-15",
            preferred_invoice_day=15,
            plan_items=[{"name": "fixed subscription", "pricing_model": "fixed"}],
            contract_summary="Clear annual subscription.",
        ),
        ContractDetailResponse(
            uuid="c-low",
            title="Order Form",
            customer_name="RiskyCo",
            contract_status="Draft",
            contract_start_date=None,
            contract_amount=None,
            currency="USD",
            payment_terms=None,
            is_evergreen=True,
            invoice_start_date=None,
            preferred_invoice_day=None,
            plan_items=[{"name": "usage overage", "pricing_model": "usage-based"}],
            contract_summary=None,
        ),
    ]

    invoices = [
        InvoiceSummary(uuid="i1", customer_name="Acme", status="paid", amount=10000.0),
        InvoiceSummary(uuid="i2", customer_name="RiskyCo", status="overdue", amount=5000.0),
    ]

    mrr_payload = {
        "request_id": "abc123",
        "data": [
            {
                "name": "MRR Change",
                "values": [{"year": 2026, "month": 2, "amount": -1500}],
            },
            {
                "name": "NRR",
                "values": [{"year": 2026, "month": 2, "amount": 96}],
            },
        ],
    }

    response = build_revenue_confidence(contracts=contracts, invoices=invoices, mrr_payload=mrr_payload)

    assert response.total_contracted_revenue == 100000.0
    assert response.high_confidence_revenue == 100000.0
    assert response.low_confidence_revenue == 0.0
    assert response.medium_confidence_revenue == 0.0
    assert len(response.contracts) == 2

    buckets = {item.contract_id: item.confidence_bucket for item in response.contracts}
    assert buckets["c-high"] == "high"
    assert buckets["c-low"] == "low"
    assert len(response.summary) >= 1
