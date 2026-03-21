from app.schemas.contract import ContractDetailResponse
from app.services.decision_engine import evaluate_contract_decision


def test_decision_engine_marks_blocked_when_critical_fields_missing():
    contract = ContractDetailResponse(
        uuid="contract-100",
        title="Referral Services Agreement",
        customer_name="Acme Corp",
        contract_status="Draft",
        contract_start_date=None,
        contract_end_date=None,
        contract_amount=None,
        currency="USD",
        payment_terms=None,
        is_evergreen=True,
        invoice_start_date=None,
        preferred_invoice_day=None,
        plan_items=[],
        contract_summary=None,
    )

    readiness = evaluate_contract_decision(contract)

    assert readiness.status == "blocked"
    assert readiness.risk_level == "high"
    assert readiness.confidence_score <= 0.65
    assert len(readiness.blockers) >= 1
    assert "define_payment_terms" in readiness.recommended_actions
    assert "create_finance_review_task" in readiness.recommended_actions


def test_decision_engine_marks_ready_when_contract_is_clean():
    contract = ContractDetailResponse(
        uuid="contract-101",
        title="MSA",
        customer_name="Beta LLC",
        contract_status="Executed",
        contract_start_date="2026-01-01",
        contract_end_date="2026-12-31",
        contract_amount=120000.0,
        currency="USD",
        payment_terms="net_30",
        is_evergreen=False,
        invoice_start_date="2026-01-15",
        preferred_invoice_day=15,
        plan_items=[{"name": "Platform seat", "pricing_model": "fixed"}],
        contract_summary="Annual fixed-fee contract for software services.",
    )

    readiness = evaluate_contract_decision(contract)

    assert readiness.status == "ready"
    assert readiness.risk_level == "low"
    assert 0.75 <= readiness.confidence_score <= 0.99
    assert readiness.blockers == []
