from __future__ import annotations

from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from app.schemas.analysis import (
    ConfidenceBucket,
    ContractRevenueConfidence,
    RevenueConfidenceResponse,
)
from app.schemas.contract import ContractDetailResponse
from app.schemas.invoice import InvoiceSummary
from app.services.decision_engine import evaluate_contract_decision

LATE_INVOICE_STATUSES = {"overdue", "past_due", "uncollectible", "failed", "void"}
PAID_INVOICE_STATUSES = {"paid", "settled"}
OPEN_INVOICE_STATUSES = {"open", "sent", "draft"}
ACTIVE_CONTRACT_STATUSES = {"active", "accepted", "executed", "signed", "live"}


@dataclass
class _RevenueTotals:
    high: float = 0.0
    medium: float = 0.0
    low: float = 0.0

    def add(self, *, bucket: ConfidenceBucket, amount: float) -> None:
        if bucket == "high":
            self.high += amount
        elif bucket == "medium":
            self.medium += amount
        else:
            self.low += amount

    @property
    def total(self) -> float:
        return self.high + self.medium + self.low


@dataclass
class _ScoreAccumulator:
    score: int
    weighted_reasons: list[tuple[int, str]] = field(default_factory=list)

    def penalize(self, points: int) -> None:
        self.score -= points

    def add_reason(self, weight: int, message: str) -> None:
        self.weighted_reasons.append((weight, message))


def build_revenue_confidence(
    contracts: Sequence[ContractDetailResponse],
    invoices: Sequence[InvoiceSummary],
    mrr_payload: Any,
) -> RevenueConfidenceResponse:
    invoices_by_customer = _index_invoices_by_customer(invoices)
    mrr_context = _extract_mrr_context(mrr_payload)
    totals = _RevenueTotals()

    contract_rows: list[ContractRevenueConfidence] = []

    for contract in contracts:
        readiness = evaluate_contract_decision(contract)
        score, reasons = _score_contract_confidence(
            contract=contract,
            readiness_status=readiness.status,
            risk_level=readiness.risk_level,
            readiness_issues=readiness.issues,
            invoices=invoices_by_customer.get((contract.customer_name or "").lower(), []),
            mrr_context=mrr_context,
        )

        confidence_bucket = _score_to_bucket(score)
        amount = contract.contract_amount or 0.0
        totals.add(bucket=confidence_bucket, amount=amount)

        if not reasons:
            reasons.append("Contract metadata and invoicing signals indicate stable billability.")

        contract_rows.append(
            ContractRevenueConfidence(
                contract_id=contract.uuid or "unknown",
                customer_name=contract.customer_name,
                readiness_status=readiness.status,
                risk_level=readiness.risk_level,
                amount=round(amount, 2),
                confidence_bucket=confidence_bucket,
                reasons=reasons,
            )
        )

    summary = _build_summary(
        contracts=contract_rows,
        mrr_context=mrr_context,
        total_revenue=totals.total,
    )

    return RevenueConfidenceResponse(
        total_contracted_revenue=round(totals.total, 2),
        high_confidence_revenue=round(totals.high, 2),
        medium_confidence_revenue=round(totals.medium, 2),
        low_confidence_revenue=round(totals.low, 2),
        contracts=contract_rows,
        summary=summary,
    )


def _score_contract_confidence(
    *,
    contract: ContractDetailResponse,
    readiness_status: str,
    risk_level: str,
    readiness_issues: list[Any],
    invoices: Sequence[InvoiceSummary],
    mrr_context: dict[str, Any],
) -> tuple[int, list[str]]:
    accumulator = _ScoreAccumulator(score={"ready": 86, "review_required": 71, "blocked": 58}.get(readiness_status, 64))
    accumulator.score += {"low": 6, "medium": 0, "high": -6}.get(risk_level, 0)

    _apply_payment_terms_adjustments(accumulator=accumulator, contract=contract)
    _apply_amount_adjustments(
        accumulator=accumulator,
        contract=contract,
        readiness_status=readiness_status,
    )
    _apply_contract_status_adjustments(accumulator=accumulator, contract=contract)
    _apply_invoice_adjustments(accumulator=accumulator, invoices=invoices)
    _apply_mrr_adjustments(accumulator=accumulator, mrr_context=mrr_context)
    _apply_readiness_issue_adjustments(
        accumulator=accumulator,
        readiness_issues=readiness_issues,
        readiness_status=readiness_status,
    )

    accumulator.score = max(0, min(accumulator.score, 100))
    return accumulator.score, _top_reasons(accumulator.weighted_reasons)


def _apply_payment_terms_adjustments(*, accumulator: _ScoreAccumulator, contract: ContractDetailResponse) -> None:
    payment_terms_known = _field_known(contract, "payment_terms")
    payment_terms = (contract.payment_terms or "").lower().replace("_", " ")
    payment_term_days = _extract_net_days(payment_terms)
    if payment_terms_known and payment_term_days is None:
        accumulator.penalize(4)
        accumulator.add_reason(2, "Payment terms are incomplete.")
    elif payment_terms_known and payment_term_days >= 90:
        accumulator.penalize(10)
        accumulator.add_reason(4, "Long payment terms (net 90+) increase collections lag risk.")
    elif payment_terms_known and payment_term_days >= 60:
        accumulator.penalize(6)
        accumulator.add_reason(3, "Long payment terms (net 60+) may delay expected cash realization.")


def _apply_amount_adjustments(
    *,
    accumulator: _ScoreAccumulator,
    contract: ContractDetailResponse,
    readiness_status: str,
) -> None:
    amount_known = _field_known(contract, "contract_amount")
    if amount_known and (contract.contract_amount is None or contract.contract_amount <= 0):
        accumulator.penalize(10)
        accumulator.add_reason(4, "Contract amount is missing or zero.")
    elif contract.contract_amount is not None and contract.contract_amount >= 250000 and readiness_status != "ready":
        accumulator.penalize(5)
        accumulator.add_reason(3, "High-value contract with open readiness items should be prioritized.")


def _apply_contract_status_adjustments(*, accumulator: _ScoreAccumulator, contract: ContractDetailResponse) -> None:
    status_known = _field_known(contract, "contract_status")
    status = (contract.contract_status or "").strip().lower()
    if status_known and status and status not in ACTIVE_CONTRACT_STATUSES:
        accumulator.penalize(6)
        accumulator.add_reason(3, f"Contract status '{contract.contract_status}' is not clearly active.")


def _apply_invoice_adjustments(*, accumulator: _ScoreAccumulator, invoices: Sequence[InvoiceSummary]) -> None:
    if invoices:
        statuses = {(invoice.status or "").lower() for invoice in invoices if invoice.status}
        if statuses & LATE_INVOICE_STATUSES:
            accumulator.penalize(12)
            accumulator.add_reason(4, "Customer has overdue or late-risk invoices.")
        elif statuses & OPEN_INVOICE_STATUSES and not statuses & PAID_INVOICE_STATUSES:
            accumulator.penalize(4)
            accumulator.add_reason(2, "Customer invoice history is mostly open and unsettled.")
    else:
        accumulator.penalize(2)
        accumulator.add_reason(1, "No recent invoice history was found for this customer.")


def _apply_mrr_adjustments(*, accumulator: _ScoreAccumulator, mrr_context: dict[str, Any]) -> None:
    if mrr_context.get("negative_mrr_change"):
        accumulator.penalize(3)
        accumulator.add_reason(2, "Recent MRR trend is negative.")
    if mrr_context.get("nrr_below_100"):
        accumulator.penalize(2)
        accumulator.add_reason(2, "NRR is below 100, indicating contraction pressure.")


def _apply_readiness_issue_adjustments(
    *,
    accumulator: _ScoreAccumulator,
    readiness_issues: list[Any],
    readiness_status: str,
) -> None:
    blocker_issue_count = sum(
        1 for issue in readiness_issues if getattr(issue, "severity", "") == "blocker"
    )
    if blocker_issue_count >= 1:
        accumulator.penalize(min(8, blocker_issue_count * 4))
        if readiness_status == "blocked" or blocker_issue_count >= 2:
            accumulator.add_reason(5, "Contract still has billing blockers.")
        else:
            accumulator.add_reason(3, "Open readiness items should be resolved before automated billing.")


def _score_to_bucket(score: int) -> ConfidenceBucket:
    if score >= 78:
        return "high"
    if score >= 55:
        return "medium"
    return "low"


def _index_invoices_by_customer(invoices: Sequence[InvoiceSummary]) -> dict[str, list[InvoiceSummary]]:
    grouped: dict[str, list[InvoiceSummary]] = defaultdict(list)
    for invoice in invoices:
        if invoice.customer_name:
            grouped[invoice.customer_name.lower()].append(invoice)
    return grouped


def _extract_mrr_context(mrr_payload: Any) -> dict[str, Any]:
    context = {
        "negative_mrr_change": False,
        "nrr_below_100": False,
    }

    metrics = _extract_metric_list(mrr_payload)
    if not metrics:
        return context

    mrr_change_value = _latest_metric_value(metrics=metrics, metric_name="MRR Change")
    nrr_value = _latest_metric_value(metrics=metrics, metric_name="NRR")

    if isinstance(mrr_change_value, (int, float)) and mrr_change_value < 0:
        context["negative_mrr_change"] = True

    if isinstance(nrr_value, (int, float)) and nrr_value < 100:
        context["nrr_below_100"] = True

    return context


def _extract_metric_list(mrr_payload: Any) -> list[dict[str, Any]]:
    if not isinstance(mrr_payload, Mapping):
        return []

    data = mrr_payload.get("data")
    if isinstance(data, list):
        return [item for item in data if isinstance(item, dict)]

    if isinstance(data, Mapping):
        nested = data.get("metrics")
        if isinstance(nested, list):
            return [item for item in nested if isinstance(item, dict)]

    if isinstance(mrr_payload.get("metrics"), list):
        return [item for item in mrr_payload["metrics"] if isinstance(item, dict)]

    return []


def _latest_metric_value(metrics: list[dict[str, Any]], metric_name: str) -> float | None:
    for metric in metrics:
        if str(metric.get("name", "")).strip().lower() != metric_name.lower():
            continue

        values = metric.get("values")
        if not isinstance(values, list):
            continue

        tuples: list[tuple[int, int, float]] = []
        for value in values:
            if not isinstance(value, Mapping):
                continue
            try:
                year = int(value.get("year"))
                month = int(value.get("month"))
                amount = float(value.get("amount"))
            except (TypeError, ValueError):
                continue
            tuples.append((year, month, amount))

        if not tuples:
            return None

        tuples.sort(key=lambda item: (item[0], item[1]))
        return tuples[-1][2]
    return None


def _extract_net_days(payment_terms: str) -> int | None:
    tokens = payment_terms.split()
    for index, token in enumerate(tokens):
        if token != "net":
            continue
        if index + 1 >= len(tokens):
            continue
        try:
            return int(tokens[index + 1])
        except ValueError:
            continue
    return None


def _build_summary(
    *,
    contracts: Sequence[ContractRevenueConfidence],
    mrr_context: dict[str, Any],
    total_revenue: float,
) -> list[str]:
    high_count = sum(1 for contract in contracts if contract.confidence_bucket == "high")
    medium_count = sum(1 for contract in contracts if contract.confidence_bucket == "medium")
    low_count = sum(1 for contract in contracts if contract.confidence_bucket == "low")
    blocked_count = sum(1 for contract in contracts if contract.readiness_status == "blocked")

    summary: list[str] = []
    if total_revenue == 0:
        summary.append("No contracted revenue amounts were available for confidence scoring.")
    elif high_count >= max(medium_count, low_count):
        summary.append("Most contracted revenue currently scores as high confidence.")
    elif medium_count >= max(high_count, low_count):
        summary.append(
            "Revenue confidence is mostly medium, with a limited low-confidence segment that needs intervention."
        )
    elif low_count >= max(high_count, medium_count):
        summary.append("A meaningful share of revenue remains low confidence and needs intervention.")
    else:
        summary.append("Revenue confidence is mixed across the portfolio.")

    if blocked_count > 0:
        if blocked_count <= 5:
            summary.append(
                f"{blocked_count} blocked contracts are driving the largest near-term confidence drag."
            )
        else:
            summary.append(
                f"{blocked_count} blocked contracts are materially reducing near-term confidence."
            )

    if mrr_context.get("negative_mrr_change"):
        summary.append("Recent MRR trend is negative, adding caution to portfolio cash expectations.")
    if mrr_context.get("nrr_below_100"):
        summary.append("NRR below 100 suggests contraction pressure in current revenue quality.")

    return _dedupe(summary)


def _dedupe(values: list[str]) -> list[str]:
    deduped: list[str] = []
    for value in values:
        if value not in deduped:
            deduped.append(value)
    return deduped


def _top_reasons(weighted_reasons: list[tuple[int, str]]) -> list[str]:
    strongest: dict[str, int] = {}
    for weight, reason in weighted_reasons:
        strongest[reason] = max(strongest.get(reason, 0), weight)
    ordered = sorted(strongest.items(), key=lambda item: (-item[1], item[0]))
    return [reason for reason, _ in ordered[:4]]


def _field_known(contract: ContractDetailResponse, field_name: str) -> bool:
    if contract.field_presence:
        return contract.field_presence.get(field_name, True)
    return True
