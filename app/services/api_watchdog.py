from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime, timezone
from typing import Any

from app.schemas.agent import AgentPlanResponse
from app.schemas.contract import ContractDetailResponse
from app.schemas.invoice import InvoiceSummary
from app.schemas.timeline import TimelineOverviewResponse
from app.schemas.watchdog import (
    APIWatchdogOverviewResponse,
    WatchdogDataShapeObservation,
    WatchdogEndpointUsage,
    WatchdogObjectFamily,
)


def build_api_watchdog_overview(
    *,
    contracts: Sequence[ContractDetailResponse],
    invoices: Sequence[InvoiceSummary],
    mrr_payload: Any,
    agent_runs: Sequence[AgentPlanResponse],
    timeline_overview: TimelineOverviewResponse,
) -> APIWatchdogOverviewResponse:
    generated_at = datetime.now(timezone.utc).isoformat()
    mrr_in_use = _mrr_data_available(mrr_payload)
    data_shape_observations = _build_data_shape_observations(contracts=contracts, invoices=invoices)
    object_families = _build_object_families(
        contracts=contracts,
        invoices=invoices,
        mrr_in_use=mrr_in_use,
        agent_runs=agent_runs,
        timeline=timeline_overview,
    )

    api_coverage_observations = [
        (
            f"Read coverage is strongest on contracts/invoices/metrics: "
            f"{len(contracts)} contracts and {len(invoices)} invoices are currently available in this environment."
        ),
        (
            f"Operational surfaces are live for runs/timeline: {len(agent_runs)} run(s) and "
            f"{len(timeline_overview.timeline_items)} timeline event(s) are available for briefing and follow-through."
        ),
        (
            "Write automation remains intentionally constrained: OpenClaw handoff is supported "
            "with dry-run as default, while direct JustPaid mutation flows are still guarded."
        ),
    ]

    pagination_webhook_error_awareness = [
        "Pagination handling is not yet explicitly wired for JustPaid list endpoints; current behavior relies on single-response payloads.",
        "Webhook ingestion is not implemented in this backend phase; state refresh is request-driven.",
        "JustPaid HTTP failures are normalized through JustPaidAPIError and surfaced as deterministic API errors.",
        "OpenClaw gateway failures preserve simulation fallback to avoid hard request failure.",
    ]

    automation_confidence_areas = [
        "Deterministic decision engine for readiness/risk/confidence and grouped issue clustering.",
        "Deterministic run planning with communication drafts, follow-up checkpoints, and escalation metadata.",
        "Timeline synthesis combining payments confidence, follow-ups, and escalation windows.",
    ]

    automation_caution_areas = _build_caution_areas(
        data_shape_observations=data_shape_observations,
        mrr_in_use=mrr_in_use,
    )

    return APIWatchdogOverviewResponse(
        generated_at=generated_at,
        integration_endpoints=_integration_endpoints(),
        object_families=object_families,
        api_coverage_observations=api_coverage_observations,
        data_shape_observations=data_shape_observations,
        pagination_webhook_error_awareness=pagination_webhook_error_awareness,
        automation_confidence_areas=automation_confidence_areas,
        automation_caution_areas=automation_caution_areas,
    )


def _integration_endpoints() -> list[WatchdogEndpointUsage]:
    return [
        WatchdogEndpointUsage(
            system="justpaid",
            method="GET",
            path="/api/v1/contract/",
            endpoint_type="read",
            purpose="List contracts for portfolio and implementation scope.",
        ),
        WatchdogEndpointUsage(
            system="justpaid",
            method="GET",
            path="/api/v1/contract/{contract_id}",
            endpoint_type="read",
            purpose="Fetch contract detail for deterministic readiness signals.",
        ),
        WatchdogEndpointUsage(
            system="justpaid",
            method="GET",
            path="/api/v1/invoice/",
            endpoint_type="read",
            purpose="Build invoice context for revenue confidence and timeline.",
        ),
        WatchdogEndpointUsage(
            system="justpaid",
            method="GET",
            path="/api/v1/metrics/mrr",
            endpoint_type="read",
            purpose="Pull MRR/NRR trend inputs for confidence and timeline summaries.",
        ),
        WatchdogEndpointUsage(
            system="openclaw",
            method="POST",
            path="/api/execute",
            endpoint_type="optional",
            purpose="Optional gateway handoff when dry_run=false on orchestration trigger.",
            notes="Simulation fallback remains default-safe when gateway is unavailable.",
        ),
        WatchdogEndpointUsage(
            system="contractops",
            method="POST",
            path="/orchestration/openclaw/trigger",
            endpoint_type="simulation",
            purpose="Prepare deterministic orchestration payloads and optional gateway submission.",
        ),
        WatchdogEndpointUsage(
            system="contractops",
            method="GET",
            path="/openclaw/status",
            endpoint_type="read",
            purpose="Read-only runtime/auth readiness view for truthful OpenClaw demo and operator checks.",
        ),
        WatchdogEndpointUsage(
            system="contractops",
            method="POST",
            path="/agent/plan",
            endpoint_type="write",
            purpose="Generate deterministic implementation plans with optional wording enhancement.",
        ),
        WatchdogEndpointUsage(
            system="contractops",
            method="POST",
            path="/agent/runs/bulk",
            endpoint_type="write",
            purpose="Create grouped-issue bulk remediation runs for operational follow-through.",
        ),
        WatchdogEndpointUsage(
            system="contractops",
            method="GET",
            path="/timeline/overview",
            endpoint_type="read",
            purpose="Generate time-based operational projections for payments/follow-up/escalations.",
        ),
    ]


def _build_object_families(
    *,
    contracts: Sequence[ContractDetailResponse],
    invoices: Sequence[InvoiceSummary],
    mrr_in_use: bool,
    agent_runs: Sequence[AgentPlanResponse],
    timeline: TimelineOverviewResponse,
) -> list[WatchdogObjectFamily]:
    customer_count = len(
        {
            (contract.customer_name or "").strip().lower()
            for contract in contracts
            if (contract.customer_name or "").strip()
        }
        | {
            (invoice.customer_name or "").strip().lower()
            for invoice in invoices
            if (invoice.customer_name or "").strip()
        }
    )
    payment_event_count = len(timeline.payments_expected) + len(timeline.payments_at_risk)

    return [
        WatchdogObjectFamily(
            family="contracts",
            in_use=bool(contracts),
            usage_scope="Core deterministic readiness/risk/confidence engine input.",
            key_fields=[
                "uuid",
                "contract_status",
                "contract_amount",
                "payment_terms",
                "invoice_start_date",
            ],
        ),
        WatchdogObjectFamily(
            family="invoices",
            in_use=bool(invoices),
            usage_scope="Collections and payment confidence context.",
            key_fields=["uuid", "customer_name", "status", "amount", "due_date"],
        ),
        WatchdogObjectFamily(
            family="customers",
            in_use=customer_count > 0,
            usage_scope="Customer-level rollups across contracts, invoices, and briefings.",
            key_fields=["customer_name", "customer_uuid"],
        ),
        WatchdogObjectFamily(
            family="payments",
            in_use=payment_event_count > 0,
            usage_scope="Timeline-level expected and at-risk payment projections.",
            key_fields=["date", "amount", "confidence_bucket", "urgency"],
        ),
        WatchdogObjectFamily(
            family="metrics",
            in_use=mrr_in_use,
            usage_scope="MRR/NRR trend signals used in revenue confidence and timeline summaries.",
            key_fields=["MRR Change", "NRR"],
        ),
        WatchdogObjectFamily(
            family="runs",
            in_use=bool(agent_runs),
            usage_scope="Operational run lifecycle, communications, and follow-up scheduling.",
            key_fields=["run_id", "status", "follow_up", "openclaw_plan"],
        ),
        WatchdogObjectFamily(
            family="timeline",
            in_use=bool(timeline.timeline_items),
            usage_scope="Founder/operator calendar-like execution and risk projection layer.",
            key_fields=["timeline_items", "calendar_items_by_date", "weekly_summary", "monthly_summary"],
        ),
    ]


def _build_data_shape_observations(
    *,
    contracts: Sequence[ContractDetailResponse],
    invoices: Sequence[InvoiceSummary],
) -> list[WatchdogDataShapeObservation]:
    observations: list[WatchdogDataShapeObservation] = []

    contract_fields = [
        "contract_status",
        "contract_start_date",
        "contract_amount",
        "payment_terms",
        "invoice_start_date",
        "preferred_invoice_day",
    ]
    for field in contract_fields:
        total = len(contracts)
        if total == 0:
            missing = 0
        else:
            missing = sum(1 for contract in contracts if _contract_field_missing(contract, field))
        observations.append(
            _shape_observation(
                object_family="contracts",
                field=field,
                missing_count=missing,
                total_count=total,
            )
        )

    invoice_fields = ["status", "amount", "due_date", "invoice_date", "currency"]
    for field in invoice_fields:
        total = len(invoices)
        if total == 0:
            missing = 0
        else:
            missing = sum(1 for invoice in invoices if getattr(invoice, field, None) in (None, ""))
        observations.append(
            _shape_observation(
                object_family="invoices",
                field=field,
                missing_count=missing,
                total_count=total,
            )
        )

    observations.sort(
        key=lambda item: (-item.missing_ratio, item.object_family, item.field),
    )
    return observations


def _contract_field_missing(contract: ContractDetailResponse, field: str) -> bool:
    value = getattr(contract, field, None)
    if value is None:
        return True
    if isinstance(value, str) and not value.strip():
        return True
    return False


def _shape_observation(
    *,
    object_family: str,
    field: str,
    missing_count: int,
    total_count: int,
) -> WatchdogDataShapeObservation:
    if total_count <= 0:
        missing_ratio = 0.0
    else:
        missing_ratio = round(missing_count / total_count, 4)

    if total_count <= 0:
        observation = "No records available in current scope."
    elif missing_ratio >= 0.5:
        observation = "Field is frequently missing and should be treated as weak signal."
    elif missing_ratio > 0:
        observation = "Field is intermittently missing and should be null-safe in automation logic."
    else:
        observation = "Field is consistently present in current scope."

    return WatchdogDataShapeObservation(
        object_family=object_family,
        field=field,
        missing_count=missing_count,
        total_count=total_count,
        missing_ratio=missing_ratio,
        observation=observation,
    )


def _build_caution_areas(
    *,
    data_shape_observations: Sequence[WatchdogDataShapeObservation],
    mrr_in_use: bool,
) -> list[str]:
    high_missing_fields = [
        f"{item.object_family}.{item.field}"
        for item in data_shape_observations
        if item.total_count > 0 and item.missing_ratio >= 0.5
    ]
    cautions = [
        "Direct JustPaid mutation flows are intentionally limited; orchestration remains preview/simulation-first.",
        "List endpoint pagination is not explicitly implemented and should be validated before larger-scale production use.",
        "Webhook-driven freshness is not yet available; data refresh is request-triggered.",
    ]
    if high_missing_fields:
        cautions.append(
            "High-nullability fields observed: " + ", ".join(high_missing_fields[:4]) + "."
        )
    if not mrr_in_use:
        cautions.append("MRR/NRR metrics were not available in this scope; confidence summaries run without that signal.")
    return cautions


def _mrr_data_available(mrr_payload: Any) -> bool:
    if not isinstance(mrr_payload, dict):
        return False
    data = mrr_payload.get("data")
    if isinstance(data, list):
        return len(data) > 0
    if isinstance(data, dict):
        metrics = data.get("metrics")
        if isinstance(metrics, list):
            return len(metrics) > 0
    return False
