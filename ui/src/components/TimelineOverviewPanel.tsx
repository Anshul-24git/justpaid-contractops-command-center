import { useMemo } from "react";
import type { TimelineItem, TimelineOverviewResponse, TimelineUrgency } from "../types/api";
import { formatCurrency, humanize } from "../utils/format";
import { ErrorState } from "./ErrorState";
import { LoadingState } from "./LoadingState";
import { TonePill } from "./TonePill";

interface TimelineOverviewPanelProps {
  overview: TimelineOverviewResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

function parseDate(value: string): Date | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDateLabel(value: string): string {
  const parsed = parseDate(value);
  if (!parsed) {
    return value;
  }
  return parsed.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function urgencyTone(urgency: TimelineUrgency): "success" | "warning" | "danger" {
  if (urgency === "high") {
    return "danger";
  }
  if (urgency === "low") {
    return "success";
  }
  return "warning";
}

function itemTypeLabel(type: TimelineItem["type"]): string {
  if (type === "payment_expected") {
    return "Expected Payment";
  }
  if (type === "payment_at_risk") {
    return "At-Risk Payment";
  }
  if (type === "follow_up") {
    return "Follow-Up";
  }
  return "Escalation";
}

function inNextSevenDays(value: string, today: Date): boolean {
  const parsed = parseDate(value);
  if (!parsed) {
    return false;
  }
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const end = start + (7 * 24 * 60 * 60 * 1000);
  const current = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
  return current >= start && current <= end;
}

function renderTimelineItem(item: TimelineItem, key: string) {
  return (
    <li
      key={key}
      className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[color:var(--text-primary)]">{item.title}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <TonePill label={itemTypeLabel(item.type)} tone="neutral" kind="execution" />
          <TonePill label={`${humanize(item.urgency)} Urgency`} tone={urgencyTone(item.urgency)} kind="priority" />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
          {formatDateLabel(item.date)}
        </span>
        {item.customer_name ? (
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
            {item.customer_name}
          </span>
        ) : null}
        {typeof item.amount === "number" ? (
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
            {formatCurrency(item.amount, { detailed: true })}
          </span>
        ) : null}
        {item.confidence_bucket ? (
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
            {humanize(item.confidence_bucket)} Confidence
          </span>
        ) : null}
        {item.owner_lane ? (
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
            Owner {item.owner_lane}
          </span>
        ) : null}
        {item.linked_run_id ? (
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
            Run {item.linked_run_id}
          </span>
        ) : null}
      </div>
      {item.issue_label ? (
        <p className="mt-2 text-xs text-[color:var(--text-muted)]">Issue: {item.issue_label}</p>
      ) : null}
      {item.notes.length ? (
        <ul className="mt-2 space-y-1">
          {item.notes.slice(0, 2).map((note, index) => (
            <li key={`${key}-note-${index}`} className="text-xs text-[color:var(--text-muted)]">
              • {note}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function TimelineOverviewPanel({
  overview,
  loading,
  error,
  onRetry,
}: TimelineOverviewPanelProps) {
  const today = useMemo(() => new Date(), []);

  const dueThisWeek = useMemo(
    () => (overview?.payments_expected ?? []).filter((item) => inNextSevenDays(item.date, today)),
    [overview?.payments_expected, today],
  );
  const dueThisWeekAmount = useMemo(
    () => dueThisWeek.reduce((sum, item) => sum + (item.amount ?? 0), 0),
    [dueThisWeek],
  );
  const atRiskAmount = useMemo(
    () => (overview?.payments_at_risk ?? []).reduce((sum, item) => sum + (item.amount ?? 0), 0),
    [overview?.payments_at_risk],
  );
  const hasPaymentSignals = dueThisWeek.length > 0 || (overview?.payments_at_risk.length ?? 0) > 0;

  return (
    <section className="panel p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="kicker">Time & Risk</p>
          <h2 className="section-title mt-1">Timeline Command View</h2>
          <p className="section-note">
            Scan expected cash flow, risk pressure, follow-up cadence, and escalation deadlines in one timeline.
          </p>
        </div>
        <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
          V1 timeline list
        </span>
      </div>

      <div className="mt-4">
        {loading ? <LoadingState rows={6} /> : null}
        {error ? (
          <ErrorState title="Timeline overview unavailable" message={error} onRetry={onRetry} />
        ) : null}
      </div>

      {!loading && !error && overview ? (
        <div className="mt-4 space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Follow-Ups
              </p>
              <p className="mt-1 text-lg font-semibold text-[color:var(--text-primary)]">{overview.follow_ups_scheduled.length}</p>
              <p className="text-xs text-[color:var(--text-muted)]">Linked to active agent runs</p>
            </div>
            <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--danger)_44%,var(--border))] bg-[color:color-mix(in_srgb,var(--danger)_10%,var(--surface))] px-3 py-2">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Escalations Due
              </p>
              <p className="mt-1 text-lg font-semibold text-[color:var(--text-primary)]">{overview.escalations_due.length}</p>
              <p className="text-xs text-[color:var(--text-muted)]">Deadlines requiring intervention</p>
            </div>
            <div className={`rounded-lg border px-3 py-2 ${
              hasPaymentSignals
                ? "border-[color:var(--border)] bg-[color:var(--surface)]"
                : "border-[color:color-mix(in_srgb,var(--border)_65%,transparent)] bg-[color:color-mix(in_srgb,var(--surface)_70%,transparent)]"
            }`}
            >
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Due This Week
              </p>
              <p className="mt-1 text-lg font-semibold text-[color:var(--text-primary)]">{dueThisWeek.length}</p>
              <p className="text-xs text-[color:var(--text-muted)]">
                {dueThisWeek.length
                  ? formatCurrency(dueThisWeekAmount, { detailed: true })
                  : "No expected payments in current window"}
              </p>
            </div>
            <div className={`rounded-lg border px-3 py-2 ${
              hasPaymentSignals
                ? "border-[color:color-mix(in_srgb,var(--warning)_44%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_10%,var(--surface))]"
                : "border-[color:color-mix(in_srgb,var(--border)_65%,transparent)] bg-[color:color-mix(in_srgb,var(--surface)_70%,transparent)]"
            }`}
            >
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                At-Risk Payments
              </p>
              <p className="mt-1 text-lg font-semibold text-[color:var(--text-primary)]">{overview.payments_at_risk.length}</p>
              <p className="text-xs text-[color:var(--text-muted)]">
                {overview.payments_at_risk.length
                  ? formatCurrency(atRiskAmount, { detailed: true })
                  : "No at-risk payments in current window"}
              </p>
            </div>
          </div>

          <div className="surface-card p-4">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
              Operating Summary
            </p>
            {overview.weekly_summary.length ? (
              <ul className="mt-2 space-y-2">
                {overview.weekly_summary.slice(0, 3).map((line, index) => (
                  <li key={`weekly-${index}`} className="text-sm text-[color:var(--text-primary)]">• {line}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-[color:var(--text-muted)]">No summary narrative is available yet.</p>
            )}
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="surface-card p-4">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Follow-Ups Scheduled
              </p>
              {overview.follow_ups_scheduled.length ? (
                <ul className="mt-2 space-y-2">
                  {overview.follow_ups_scheduled.map((item, index) => renderTimelineItem(item, `follow-up-${index}`))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-[color:var(--text-muted)]">No follow-up checkpoints scheduled.</p>
              )}
            </div>

            <div className="surface-card p-4">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Escalations Due
              </p>
              {overview.escalations_due.length ? (
                <ul className="mt-2 space-y-2">
                  {overview.escalations_due.map((item, index) => renderTimelineItem(item, `escalation-${index}`))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-[color:var(--text-muted)]">No escalation deadlines due.</p>
              )}
            </div>
          </div>

          {hasPaymentSignals ? (
            <details className="surface-card p-4">
              <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
                View payment timing signals
              </summary>
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <div>
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                    Due / Expected This Week
                  </p>
                  {dueThisWeek.length ? (
                    <ul className="mt-2 space-y-2">
                      {dueThisWeek.map((item, index) => renderTimelineItem(item, `due-week-${index}`))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-[color:var(--text-muted)]">No expected payments in the next 7 days.</p>
                  )}
                </div>

                <div>
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                    At-Risk Payments
                  </p>
                  {overview.payments_at_risk.length ? (
                    <ul className="mt-2 space-y-2">
                      {overview.payments_at_risk.map((item, index) => renderTimelineItem(item, `risk-${index}`))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-[color:var(--text-muted)]">No at-risk payments in current window.</p>
                  )}
                </div>
              </div>
            </details>
          ) : (
            <div className="surface-card p-4">
              <p className="text-sm text-[color:var(--text-muted)]">
                No immediate payment events are flagged. Current execution cadence is driven by follow-ups and escalation windows.
              </p>
            </div>
          )}

          <details className="surface-card p-4">
            <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
              View monthly summary and additional detail
            </summary>
            <div className="mt-3 space-y-3">
              {overview.monthly_summary.length ? (
                <div>
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                    Monthly Summary
                  </p>
                  <ul className="mt-2 space-y-2">
                    {overview.monthly_summary.slice(0, 4).map((line, index) => (
                      <li key={`monthly-${index}`} className="text-sm text-[color:var(--text-primary)]">• {line}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-sm text-[color:var(--text-muted)]">No monthly summary narrative available yet.</p>
              )}
            </div>
          </details>
        </div>
      ) : null}
    </section>
  );
}
