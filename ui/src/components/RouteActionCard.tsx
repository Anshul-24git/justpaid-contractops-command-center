import type { RouteAction } from "../types/api";
import { formatCurrency, humanize, priorityTone } from "../utils/format";
import { TonePill } from "./TonePill";

interface RouteActionCardProps {
  action: RouteAction;
  onPreviewExecution?: (action: RouteAction) => void;
  previewing?: boolean;
}

export function RouteActionCard({
  action,
  onPreviewExecution,
  previewing = false,
}: RouteActionCardProps) {
  const payloadSize = Object.keys(action.payload || {}).length;

  return (
    <article className="surface-card interactive-card p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="kicker">Orchestration Action</p>
          <h3 className="mt-1 text-base font-semibold text-[color:var(--text-primary)]">{humanize(action.type)}</h3>
        </div>
        <TonePill label={`${humanize(action.priority)} Priority`} tone={priorityTone(action.priority)} kind="priority" />
      </div>

      <p className="rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_34%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_11%,var(--surface))] px-3 py-2 text-sm leading-6 text-[color:var(--text-primary)]">
        {action.action_summary || action.reason}
      </p>

      {onPreviewExecution ? (
        <button
          type="button"
          onClick={() => onPreviewExecution(action)}
          disabled={previewing}
          className="interactive-card mt-3 rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_44%,var(--border))] bg-[color:var(--accent-soft)] px-3 py-1.5 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {previewing ? "Previewing..." : "Preview execution"}
        </button>
      ) : null}

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
          <dt className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">Owner Lane</dt>
          <dd className="mt-1 text-[color:var(--text-primary)]">{action.owner_hint || "Unassigned"}</dd>
        </div>
        <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
          <dt className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">Contracts Affected</dt>
          <dd className="mt-1 text-[color:var(--text-primary)]">{action.contracts_affected}</dd>
        </div>
        <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
          <dt className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">Issue Label</dt>
          <dd className="mt-1 text-[color:var(--text-primary)]">{action.issue_label || "Not specified"}</dd>
        </div>
        <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
          <dt className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">Est. Value At Risk</dt>
          <dd className="mt-1 text-[color:var(--text-primary)]">
            {formatCurrency(action.estimated_value_at_risk, { detailed: true })}
          </dd>
        </div>
      </dl>

      {action.contract_ids.length ? (
        <div className="mt-4">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
            Contract Scope
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {action.contract_ids.slice(0, 6).map((contractId) => (
              <span
                key={contractId}
                className="rounded-full border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-1 text-xs font-medium text-[color:var(--text-muted)]"
              >
                {contractId}
              </span>
            ))}
            {action.contract_ids.length > 6 ? (
              <span className="rounded-full border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-1 text-xs font-medium text-[color:var(--text-muted)]">
                +{action.contract_ids.length - 6} more
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {action.reason !== action.action_summary ? (
        <p className="mt-3 text-xs text-[color:var(--text-muted)]">Reason: {action.reason}</p>
      ) : null}

      <details className="mt-4 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] p-3">
        <summary className="cursor-pointer text-sm font-medium text-[color:var(--text-primary)]">
          Inspect orchestration payload ({payloadSize} fields)
        </summary>
        <pre className="mt-2 max-h-44 overflow-auto text-xs text-[color:var(--text-muted)]">
          {JSON.stringify(action.payload, null, 2)}
        </pre>
      </details>
    </article>
  );
}
