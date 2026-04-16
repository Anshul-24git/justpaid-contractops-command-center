from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from threading import Lock

from app.schemas.agent import (
    AgentPlanResponse,
    AgentRunActivityItem,
    AgentRunActivityResponse,
    AgentRunListItem,
    AgentRunStatus,
)

_runs_by_id: dict[str, AgentPlanResponse] = {}
_run_order: list[str] = []
_store_lock = Lock()
_NEXT_STATUS_OPTIONS: dict[AgentRunStatus, list[AgentRunStatus]] = {
    "planned": ["communications_prepared", "follow_up_scheduled", "resolved"],
    "communications_prepared": ["follow_up_scheduled", "escalation_pending", "resolved"],
    "follow_up_scheduled": ["escalation_pending", "resolved"],
    "escalation_pending": ["follow_up_scheduled", "resolved"],
    "resolved": [],
}


def create_agent_run(plan: AgentPlanResponse) -> AgentPlanResponse:
    stored = _refresh_run_status(plan.model_copy(deep=True))
    with _store_lock:
        _runs_by_id[stored.run_id] = stored
        if stored.run_id in _run_order:
            _run_order.remove(stored.run_id)
        _run_order.insert(0, stored.run_id)
    return stored.model_copy(deep=True)


def list_agent_runs() -> list[AgentRunListItem]:
    with _store_lock:
        _refresh_all_runs_locked()
        run_ids = list(_run_order)
        snapshots = {run_id: _runs_by_id[run_id] for run_id in run_ids if run_id in _runs_by_id}

    return [
        AgentRunListItem(
            run_id=run.run_id,
            created_at=run.created_at,
            updated_at=run.updated_at,
            instruction=run.instruction,
            status=run.status,
            status_reason=run.status_reason,
            intent_type=run.intent_type,
            goal=run.goal,
            summary=run.summary,
        )
        for run_id, run in ((run_id, snapshots[run_id]) for run_id in run_ids if run_id in snapshots)
    ]


def list_agent_run_details() -> list[AgentPlanResponse]:
    with _store_lock:
        _refresh_all_runs_locked()
        run_ids = list(_run_order)
        snapshots = [(_runs_by_id[run_id]).model_copy(deep=True) for run_id in run_ids if run_id in _runs_by_id]
    return snapshots


def get_agent_run(run_id: str) -> AgentPlanResponse | None:
    with _store_lock:
        run = _runs_by_id.get(run_id)
        if run is None:
            return None
        refreshed = _refresh_run_status(run)
        _runs_by_id[run_id] = refreshed
    return refreshed.model_copy(deep=True)


def get_agent_run_activity(run_id: str) -> AgentRunActivityResponse | None:
    run = get_agent_run(run_id)
    if run is None:
        return None
    return AgentRunActivityResponse(
        run_id=run.run_id,
        generated_at=_utc_now_iso(),
        status=run.status,
        status_reason=run.status_reason,
        items=_build_run_activity_items(run=run),
    )


def reset_agent_runs() -> None:
    with _store_lock:
        _runs_by_id.clear()
        _run_order.clear()


def _refresh_all_runs_locked() -> None:
    for run_id, run in list(_runs_by_id.items()):
        _runs_by_id[run_id] = _refresh_run_status(run)


def _refresh_run_status(run: AgentPlanResponse) -> AgentPlanResponse:
    now_iso = _utc_now_iso()
    today = _safe_date(now_iso[:10]) or date.today()
    inferred_status, status_reason = _infer_status(run=run, today=today)
    next_status_options = _NEXT_STATUS_OPTIONS[inferred_status]

    current_status = run.status
    current_reason = run.status_reason
    current_options = list(run.next_status_options)
    current_updated_at = run.updated_at

    status_changed = (
        current_status != inferred_status
        or current_reason != status_reason
        or current_options != next_status_options
    )
    updated_at = now_iso if status_changed or not current_updated_at else current_updated_at

    return run.model_copy(
        update={
            "status": inferred_status,
            "status_reason": status_reason,
            "next_status_options": next_status_options,
            "updated_at": updated_at,
        }
    )


def _infer_status(*, run: AgentPlanResponse, today: date) -> tuple[AgentRunStatus, str]:
    if _is_resolved(run):
        return "resolved", "All contracts in scope are ready with no active issue cluster blocking execution."
    if _is_escalation_due(run=run, today=today):
        return "escalation_pending", "Escalation checkpoint date has been reached before issue resolution."
    if run.follow_up:
        return "follow_up_scheduled", "Follow-up checkpoints and escalation windows are scheduled."
    if run.communication_actions:
        return "communications_prepared", "Communication drafts are prepared and ready for operator review."
    return "planned", "Plan created; communications and follow-up are not yet prepared."


def _is_resolved(run: AgentPlanResponse) -> bool:
    if not run.contracts_in_scope:
        return False
    all_ready = all(contract.readiness_status == "ready" for contract in run.contracts_in_scope)
    if not all_ready:
        return False
    return all(issue.contracts_affected <= 0 for issue in run.issues_in_scope)


def _is_escalation_due(*, run: AgentPlanResponse, today: date) -> bool:
    for follow_up in run.follow_up:
        escalation_date = _safe_date(follow_up.escalation_if_unresolved_by)
        if escalation_date is not None and escalation_date <= today:
            return True
    return False


def _build_run_activity_items(*, run: AgentPlanResponse) -> list[AgentRunActivityItem]:
    created_dt = _safe_datetime(run.created_at) or datetime.now(timezone.utc)
    updated_dt = _safe_datetime(run.updated_at) or created_dt

    items: list[AgentRunActivityItem] = [
        AgentRunActivityItem(
            activity_type="created",
            occurred_at=run.created_at,
            title="Run created",
            detail=f"Agent plan created with intent '{run.intent_type}'.",
            status="planned",
        )
    ]

    if run.communication_actions:
        items.append(
            AgentRunActivityItem(
                activity_type="communications_prepared",
                occurred_at=_step_timestamp(base=created_dt, step_minutes=4, cap=updated_dt),
                title="Communication drafts prepared",
                detail=f"{len(run.communication_actions)} communication draft(s) available for review.",
                status="communications_prepared",
            )
        )

    if run.follow_up:
        next_follow_up_date = run.follow_up[0].next_follow_up_date
        follow_up_dt = _safe_datetime(f"{next_follow_up_date}T09:00:00+00:00") or _safe_datetime(next_follow_up_date)
        items.append(
            AgentRunActivityItem(
                activity_type="follow_up_scheduled",
                occurred_at=(follow_up_dt or _safe_datetime(_step_timestamp(base=created_dt, step_minutes=8, cap=updated_dt)) or created_dt).isoformat(),
                title="Follow-up checkpoints scheduled",
                detail=f"{len(run.follow_up)} follow-up checkpoint(s) are scheduled.",
                status="follow_up_scheduled",
            )
        )

    if run.follow_up and run.status == "escalation_pending":
        escalation_date = run.follow_up[0].escalation_if_unresolved_by
        escalation_dt = _safe_datetime(f"{escalation_date}T17:00:00+00:00") or _safe_datetime(escalation_date)
        items.append(
            AgentRunActivityItem(
                activity_type="escalation_pending",
                occurred_at=(escalation_dt or updated_dt).isoformat(),
                title="Escalation checkpoint reached",
                detail=run.follow_up[0].escalation_reason,
                status="escalation_pending",
            )
        )

    if run.status != "planned":
        items.append(
            AgentRunActivityItem(
                activity_type="status_changed",
                occurred_at=run.updated_at,
                title=f"Run status is now '{run.status}'",
                detail=run.status_reason,
                status=run.status,
            )
        )

    if run.status == "resolved":
        items.append(
            AgentRunActivityItem(
                activity_type="resolved",
                occurred_at=run.updated_at,
                title="Run resolved",
                detail="No active grouped issue remains in the scoped contracts.",
                status="resolved",
            )
        )

    items.sort(key=lambda item: item.occurred_at)
    return items


def _step_timestamp(*, base: datetime, step_minutes: int, cap: datetime) -> str:
    candidate = base + timedelta(minutes=step_minutes)
    if candidate > cap:
        candidate = cap
    return candidate.isoformat()


def _safe_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def _safe_datetime(value: str | None) -> datetime | None:
    if not value:
        return None
    normalized = value.strip()
    if normalized.endswith("Z"):
        normalized = f"{normalized[:-1]}+00:00"
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()
