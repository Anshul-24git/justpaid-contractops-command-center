from __future__ import annotations

from collections import defaultdict
from collections.abc import Sequence
from datetime import date, datetime, timedelta, timezone
from typing import Any

from app.schemas.agent import AgentPlanResponse
from app.schemas.analysis import ConfidenceBucket
from app.schemas.contract import ContractDetailResponse
from app.schemas.invoice import InvoiceSummary
from app.schemas.timeline import TimelineItem, TimelineOverviewResponse, TimelineUrgency
from app.services.revenue_confidence import (
    LATE_INVOICE_STATUSES,
    OPEN_INVOICE_STATUSES,
    PAID_INVOICE_STATUSES,
    build_revenue_confidence,
)

_TYPE_ORDER = {
    "payment_expected": 1,
    "payment_at_risk": 2,
    "follow_up": 3,
    "escalation": 4,
}
_URGENCY_ORDER = {"high": 1, "medium": 2, "low": 3}
_CONFIDENCE_RANK: dict[ConfidenceBucket, int] = {
    "low": 1,
    "medium": 2,
    "high": 3,
}


def build_timeline_overview(
    *,
    contracts: Sequence[ContractDetailResponse],
    invoices: Sequence[InvoiceSummary],
    mrr_payload: Any,
    agent_runs: Sequence[AgentPlanResponse],
    as_of_date: date | None = None,
) -> TimelineOverviewResponse:
    today = as_of_date or date.today()
    range_end = today + timedelta(days=45)
    generated_at = datetime.now(timezone.utc).isoformat()

    revenue = build_revenue_confidence(contracts=contracts, invoices=invoices, mrr_payload=mrr_payload)
    confidence_by_contract = {row.contract_id: row for row in revenue.contracts}
    confidence_by_customer = _build_confidence_by_customer(revenue.contracts)
    contracts_by_customer = _index_contracts_by_customer(contracts)
    contract_by_id = {contract.uuid: contract for contract in contracts if contract.uuid}

    payments_expected = _build_payments_expected(
        invoices=invoices,
        today=today,
        confidence_by_customer=confidence_by_customer,
        contracts_by_customer=contracts_by_customer,
    )
    payments_at_risk = _build_payments_at_risk(
        invoices=invoices,
        today=today,
        confidence_by_customer=confidence_by_customer,
        confidence_by_contract=confidence_by_contract,
        contracts_by_customer=contracts_by_customer,
        contract_by_id=contract_by_id,
    )
    follow_ups_scheduled, escalations_due = _build_run_timeline_items(agent_runs=agent_runs, today=today)

    payments_expected = _sort_items(_filter_by_range(payments_expected, start=today, end=range_end))
    payments_at_risk = _sort_items(_filter_by_range(payments_at_risk, start=today, end=range_end))
    follow_ups_scheduled = _sort_items(_filter_by_range(follow_ups_scheduled, start=today, end=range_end))
    escalations_due = _sort_items(_filter_by_range(escalations_due, start=today, end=range_end))

    timeline_items = _sort_items(
        [
            *payments_expected,
            *payments_at_risk,
            *follow_ups_scheduled,
            *escalations_due,
        ]
    )
    calendar_items_by_date = _build_calendar_index(timeline_items)
    weekly_summary = _build_weekly_summary(
        payments_expected=payments_expected,
        payments_at_risk=payments_at_risk,
        follow_ups=follow_ups_scheduled,
        escalations=escalations_due,
        today=today,
    )
    monthly_summary = _build_monthly_summary(
        payments_expected=payments_expected,
        payments_at_risk=payments_at_risk,
        follow_ups=follow_ups_scheduled,
        escalations=escalations_due,
        revenue=revenue,
        agent_runs=agent_runs,
        today=today,
    )

    return TimelineOverviewResponse(
        generated_at=generated_at,
        range_start=today.isoformat(),
        range_end=range_end.isoformat(),
        payments_expected=payments_expected,
        payments_at_risk=payments_at_risk,
        follow_ups_scheduled=follow_ups_scheduled,
        escalations_due=escalations_due,
        timeline_items=timeline_items,
        calendar_items_by_date=calendar_items_by_date,
        weekly_summary=weekly_summary,
        monthly_summary=monthly_summary,
    )


def _build_payments_expected(
    *,
    invoices: Sequence[InvoiceSummary],
    today: date,
    confidence_by_customer: dict[str, ConfidenceBucket],
    contracts_by_customer: dict[str, list[ContractDetailResponse]],
) -> list[TimelineItem]:
    items: list[TimelineItem] = []

    for invoice in invoices:
        status = (invoice.status or "").strip().lower()
        if not status or status in PAID_INVOICE_STATUSES or status in LATE_INVOICE_STATUSES:
            continue
        if status not in OPEN_INVOICE_STATUSES and status not in {"pending"}:
            continue

        customer_key = (invoice.customer_name or "").strip().lower()
        due_date = _resolve_invoice_date(invoice=invoice, fallback=today + timedelta(days=7))
        confidence_bucket = confidence_by_customer.get(customer_key)
        urgency = _expected_payment_urgency(due_date=due_date, today=today, confidence_bucket=confidence_bucket)
        matching_contracts = contracts_by_customer.get(customer_key, [])
        primary_contract = matching_contracts[0].uuid if matching_contracts and matching_contracts[0].uuid else None
        linked_contract_ids = [contract.uuid for contract in matching_contracts if contract.uuid][:4]

        notes = [f"Invoice status: {invoice.status or 'unknown'}."]
        if confidence_bucket:
            notes.append(f"Customer payment confidence: {confidence_bucket}.")

        items.append(
            TimelineItem(
                date=due_date.isoformat(),
                type="payment_expected",
                title=f"Expected payment from {invoice.customer_name or 'Unknown customer'}",
                customer_name=invoice.customer_name,
                contract_id=primary_contract,
                contract_ids=linked_contract_ids,
                amount=round(invoice.amount or 0.0, 2),
                currency=invoice.currency or "USD",
                confidence_bucket=confidence_bucket,
                urgency=urgency,
                notes=notes,
            )
        )

    return _dedupe_items(items)


def _build_payments_at_risk(
    *,
    invoices: Sequence[InvoiceSummary],
    today: date,
    confidence_by_customer: dict[str, ConfidenceBucket],
    confidence_by_contract: dict[str, Any],
    contracts_by_customer: dict[str, list[ContractDetailResponse]],
    contract_by_id: dict[str, ContractDetailResponse],
) -> list[TimelineItem]:
    items: list[TimelineItem] = []
    contracts_with_invoice_risk: set[str] = set()

    for invoice in invoices:
        status = (invoice.status or "").strip().lower()
        if status not in LATE_INVOICE_STATUSES:
            continue

        customer_key = (invoice.customer_name or "").strip().lower()
        due_date = _resolve_invoice_date(invoice=invoice, fallback=today)
        matching_contracts = contracts_by_customer.get(customer_key, [])
        linked_contract_ids = [contract.uuid for contract in matching_contracts if contract.uuid][:4]
        contracts_with_invoice_risk.update(linked_contract_ids)

        confidence_bucket = confidence_by_customer.get(customer_key)
        notes = [
            f"Invoice status indicates collections risk ({invoice.status or 'unknown'}).",
        ]
        if confidence_bucket:
            notes.append(f"Customer confidence bucket is {confidence_bucket}.")

        items.append(
            TimelineItem(
                date=due_date.isoformat(),
                type="payment_at_risk",
                title=f"Payment at risk for {invoice.customer_name or 'Unknown customer'}",
                customer_name=invoice.customer_name,
                contract_id=linked_contract_ids[0] if linked_contract_ids else None,
                contract_ids=linked_contract_ids,
                amount=round(invoice.amount or 0.0, 2),
                currency=invoice.currency or "USD",
                confidence_bucket=confidence_bucket,
                urgency="high",
                notes=notes,
            )
        )

    for contract_id, confidence_row in confidence_by_contract.items():
        if contract_id in contracts_with_invoice_risk:
            continue
        if confidence_row.confidence_bucket == "high" and confidence_row.readiness_status == "ready":
            continue

        contract = contract_by_id.get(contract_id)
        projected_date = _resolve_contract_projection_date(contract=contract, fallback=today + timedelta(days=14))
        urgency = _risk_urgency(confidence_bucket=confidence_row.confidence_bucket, readiness_status=confidence_row.readiness_status)

        items.append(
            TimelineItem(
                date=projected_date.isoformat(),
                type="payment_at_risk",
                title=f"Projected payment confidence risk for {confidence_row.customer_name or contract_id}",
                customer_name=confidence_row.customer_name,
                contract_id=contract_id,
                contract_ids=[contract_id],
                amount=round(confidence_row.amount or 0.0, 2),
                currency=getattr(contract, "currency", None) or "USD",
                confidence_bucket=confidence_row.confidence_bucket,
                urgency=urgency,
                notes=list(confidence_row.reasons[:3]),
            )
        )

    return _dedupe_items(items)


def _build_run_timeline_items(
    *,
    agent_runs: Sequence[AgentPlanResponse],
    today: date,
) -> tuple[list[TimelineItem], list[TimelineItem]]:
    follow_up_items: list[TimelineItem] = []
    escalation_items: list[TimelineItem] = []

    for run in agent_runs:
        contract_ids = [contract.contract_id for contract in run.contracts_in_scope]
        primary_contract = contract_ids[0] if contract_ids else None
        issue = run.issues_in_scope[0] if run.issues_in_scope else None
        customer = run.contracts_in_scope[0].customer_name if run.contracts_in_scope else None

        for follow_up in run.follow_up:
            follow_up_date = _safe_date(follow_up.next_follow_up_date) or (today + timedelta(days=2))
            escalation_date = _safe_date(follow_up.escalation_if_unresolved_by) or (follow_up_date + timedelta(days=4))

            follow_up_items.append(
                TimelineItem(
                    date=follow_up_date.isoformat(),
                    type="follow_up",
                    title=f"Follow-up checkpoint for run {run.run_id}",
                    customer_name=customer,
                    contract_id=primary_contract,
                    contract_ids=contract_ids[:6],
                    issue_code=issue.issue_code if issue else None,
                    issue_label=issue.issue_label if issue else None,
                    owner_lane=follow_up.owner_lane,
                    linked_run_id=run.run_id,
                    urgency=follow_up.urgency,
                    notes=[
                        follow_up.trigger,
                        follow_up.success_criteria,
                        f"Cadence: {follow_up.cadence}; channel: {follow_up.follow_up_channel}.",
                    ],
                )
            )
            escalation_items.append(
                TimelineItem(
                    date=escalation_date.isoformat(),
                    type="escalation",
                    title=f"Escalation deadline for run {run.run_id}",
                    customer_name=customer,
                    contract_id=primary_contract,
                    contract_ids=contract_ids[:6],
                    issue_code=issue.issue_code if issue else None,
                    issue_label=issue.issue_label if issue else None,
                    owner_lane=follow_up.owner_lane,
                    linked_run_id=run.run_id,
                    urgency="high",
                    notes=[follow_up.escalation_reason],
                )
            )

    return _dedupe_items(follow_up_items), _dedupe_items(escalation_items)


def _build_weekly_summary(
    *,
    payments_expected: Sequence[TimelineItem],
    payments_at_risk: Sequence[TimelineItem],
    follow_ups: Sequence[TimelineItem],
    escalations: Sequence[TimelineItem],
    today: date,
) -> list[str]:
    weekly_end = today + timedelta(days=7)
    expected_week = [item for item in payments_expected if _item_in_range(item=item, start=today, end=weekly_end)]
    risk_week = [item for item in payments_at_risk if _item_in_range(item=item, start=today, end=weekly_end)]
    follow_up_week = [item for item in follow_ups if _item_in_range(item=item, start=today, end=weekly_end)]
    escalation_week = [item for item in escalations if _item_in_range(item=item, start=today, end=weekly_end)]

    expected_amount = sum(item.amount or 0.0 for item in expected_week)
    risk_amount = sum(item.amount or 0.0 for item in risk_week)

    return [
        (
            f"Next 7 days: {len(expected_week)} expected payment events "
            f"(~USD {expected_amount:,.2f})."
        ),
        (
            f"At-risk in 7 days: {len(risk_week)} events "
            f"(~USD {risk_amount:,.2f}) requiring operator attention."
        ),
        (
            f"Operational checkpoints this week: {len(follow_up_week)} follow-ups "
            f"and {len(escalation_week)} escalations due."
        ),
    ]


def _build_monthly_summary(
    *,
    payments_expected: Sequence[TimelineItem],
    payments_at_risk: Sequence[TimelineItem],
    follow_ups: Sequence[TimelineItem],
    escalations: Sequence[TimelineItem],
    revenue: Any,
    agent_runs: Sequence[AgentPlanResponse],
    today: date,
) -> list[str]:
    monthly_end = today + timedelta(days=30)
    expected_month = [item for item in payments_expected if _item_in_range(item=item, start=today, end=monthly_end)]
    risk_month = [item for item in payments_at_risk if _item_in_range(item=item, start=today, end=monthly_end)]
    follow_up_month = [item for item in follow_ups if _item_in_range(item=item, start=today, end=monthly_end)]
    escalation_month = [item for item in escalations if _item_in_range(item=item, start=today, end=monthly_end)]

    expected_amount = sum(item.amount or 0.0 for item in expected_month)
    risk_amount = sum(item.amount or 0.0 for item in risk_month)
    open_runs = [run for run in agent_runs if run.status != "resolved"]

    return [
        (
            f"30-day projection: {len(expected_month)} expected payment events "
            f"(~USD {expected_amount:,.2f}) and {len(risk_month)} at-risk events "
            f"(~USD {risk_amount:,.2f})."
        ),
        (
            "Confidence mix across contracted revenue: "
            f"high USD {revenue.high_confidence_revenue:,.2f}, "
            f"medium USD {revenue.medium_confidence_revenue:,.2f}, "
            f"low USD {revenue.low_confidence_revenue:,.2f}."
        ),
        (
            f"Execution pressure: {len(follow_up_month)} follow-up checkpoints, "
            f"{len(escalation_month)} escalation deadlines, and {len(open_runs)} open agent runs."
        ),
    ]


def _build_calendar_index(items: Sequence[TimelineItem]) -> dict[str, list[TimelineItem]]:
    by_date: dict[str, list[TimelineItem]] = defaultdict(list)
    for item in items:
        by_date[item.date].append(item)
    return {date_key: _sort_items(rows) for date_key, rows in sorted(by_date.items(), key=lambda item: item[0])}


def _build_confidence_by_customer(rows: Sequence[Any]) -> dict[str, ConfidenceBucket]:
    by_customer: dict[str, ConfidenceBucket] = {}
    for row in rows:
        customer_key = (row.customer_name or "").strip().lower()
        if not customer_key:
            continue
        bucket: ConfidenceBucket = row.confidence_bucket
        current = by_customer.get(customer_key)
        if current is None or _CONFIDENCE_RANK[bucket] < _CONFIDENCE_RANK[current]:
            by_customer[customer_key] = bucket
    return by_customer


def _index_contracts_by_customer(contracts: Sequence[ContractDetailResponse]) -> dict[str, list[ContractDetailResponse]]:
    grouped: dict[str, list[ContractDetailResponse]] = defaultdict(list)
    for contract in contracts:
        customer_key = (contract.customer_name or "").strip().lower()
        if customer_key:
            grouped[customer_key].append(contract)
    return grouped


def _resolve_invoice_date(*, invoice: InvoiceSummary, fallback: date) -> date:
    for value in (invoice.due_date, invoice.invoice_date, invoice.created_at):
        parsed = _safe_date(value)
        if parsed is not None:
            return parsed
    return fallback


def _resolve_contract_projection_date(*, contract: ContractDetailResponse | None, fallback: date) -> date:
    if contract is None:
        return fallback
    for value in (contract.invoice_start_date, contract.contract_start_date):
        parsed = _safe_date(value)
        if parsed is not None:
            return parsed
    return fallback


def _expected_payment_urgency(
    *,
    due_date: date,
    today: date,
    confidence_bucket: ConfidenceBucket | None,
) -> TimelineUrgency:
    days_out = (due_date - today).days
    if days_out <= 2 or confidence_bucket == "low":
        return "high"
    if days_out <= 7 or confidence_bucket == "medium":
        return "medium"
    return "low"


def _risk_urgency(*, confidence_bucket: ConfidenceBucket, readiness_status: str) -> TimelineUrgency:
    if confidence_bucket == "low" or readiness_status == "blocked":
        return "high"
    if confidence_bucket == "medium" or readiness_status == "review_required":
        return "medium"
    return "low"


def _filter_by_range(
    items: Sequence[TimelineItem],
    *,
    start: date,
    end: date,
) -> list[TimelineItem]:
    return [item for item in items if _item_in_range(item=item, start=start, end=end)]


def _item_in_range(*, item: TimelineItem, start: date, end: date) -> bool:
    item_date = _safe_date(item.date)
    if item_date is None:
        return False
    return start <= item_date <= end


def _sort_items(items: Sequence[TimelineItem]) -> list[TimelineItem]:
    return sorted(
        items,
        key=lambda item: (
            item.date,
            _TYPE_ORDER.get(item.type, 99),
            _URGENCY_ORDER.get(item.urgency, 99),
            item.title,
        ),
    )


def _dedupe_items(items: Sequence[TimelineItem]) -> list[TimelineItem]:
    deduped: list[TimelineItem] = []
    seen: set[tuple[str, str, str | None, str | None, str | None]] = set()

    for item in items:
        key = (
            item.date,
            item.type,
            item.linked_run_id,
            item.contract_id,
            item.title,
        )
        if key in seen:
            continue
        seen.add(key)
        deduped.append(item)
    return deduped


def _safe_date(value: str | None) -> date | None:
    if not value:
        return None
    raw = value.strip()
    if not raw:
        return None
    for candidate in (raw, raw[:10]):
        try:
            return date.fromisoformat(candidate)
        except ValueError:
            continue
    try:
        normalized = raw.replace("Z", "+00:00")
        return datetime.fromisoformat(normalized).date()
    except ValueError:
        return None
