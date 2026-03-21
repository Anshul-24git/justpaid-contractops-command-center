from app.schemas.contract import ContractDetailResponse
from app.services.brief_generator import generate_decision_brief
from app.services.decision_engine import evaluate_contract_decision
from app.services.workflow_payload import build_workflow_payload


def test_workflow_payload_maps_core_fields_for_future_automation():
    contract = ContractDetailResponse(
        uuid="contract-300",
        title="Referral Agreement",
        customer_name="Delta Co",
        contract_status="Signed",
        contract_start_date="2026-02-01",
        contract_end_date=None,
        contract_amount=120000.0,
        currency="USD",
        payment_terms="net_30",
        is_evergreen=False,
        invoice_start_date="2026-02-15",
        preferred_invoice_day=15,
        plan_items=[{"name": "fixed retainer", "pricing_model": "fixed"}],
        contract_summary="Signed annual contract.",
    )

    readiness = evaluate_contract_decision(contract)
    brief = generate_decision_brief(contract, readiness)
    payload = build_workflow_payload(contract, readiness, brief)

    assert payload.contractId == "contract-300"
    assert payload.customerName == "Delta Co"
    assert payload.riskLevel == readiness.risk_level
    assert payload.readinessStatus == readiness.status
    assert payload.contractAmount == 120000.0
    assert payload.paymentTerms == "net_30"
    assert payload.recommendedActions == readiness.recommended_actions
    assert payload.executiveSummary == brief.executive_summary
