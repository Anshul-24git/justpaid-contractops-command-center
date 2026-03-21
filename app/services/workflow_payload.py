from app.schemas.analysis import ContractReadiness, DecisionBrief, WorkflowPayload
from app.schemas.contract import ContractDetailResponse


def build_workflow_payload(
    contract: ContractDetailResponse,
    readiness: ContractReadiness,
    brief: DecisionBrief,
) -> WorkflowPayload:
    return WorkflowPayload(
        contractId=contract.uuid,
        customerName=contract.customer_name,
        readinessStatus=readiness.status,
        riskLevel=readiness.risk_level,
        confidenceScore=readiness.confidence_score,
        contractAmount=contract.contract_amount or 0.0,
        paymentTerms=contract.payment_terms or "unspecified",
        blockers=readiness.blockers,
        warnings=readiness.warnings,
        recommendedActions=readiness.recommended_actions,
        executiveSummary=brief.executive_summary,
    )
