from app.schemas.contract import ContractDetailResponse
from app.services.brief_generator import generate_decision_brief
from app.services.decision_engine import evaluate_contract_decision


def test_brief_generator_produces_executive_friendly_sections():
    contract = ContractDetailResponse(
        uuid="contract-200",
        title="Order Form",
        customer_name="Gamma Inc",
        contract_status="Draft",
        contract_start_date="2026-03-01",
        contract_end_date=None,
        contract_amount=45000.0,
        currency="USD",
        payment_terms="net_60",
        is_evergreen=True,
        invoice_start_date=None,
        preferred_invoice_day=None,
        plan_items=[{"name": "Usage overage package", "pricing_model": "usage-based"}],
        contract_summary=None,
    )

    readiness = evaluate_contract_decision(contract)
    brief = generate_decision_brief(contract, readiness)

    assert "Order Form for Gamma Inc" in brief.executive_summary
    assert any("Payment terms:" in term for term in brief.key_points)
    assert any("net 60" in item.lower() for item in brief.risks)
    assert any("billing" in item.lower() or "invoice" in item.lower() for item in brief.issues + brief.risks)
    assert len(brief.recommended_actions) >= 1
    assert len(brief.why_this_matters) >= 1
