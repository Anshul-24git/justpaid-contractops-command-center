import type { GroupedIssue } from "../types/api";
import { formatCurrency } from "../utils/format";

interface GroupedIssueCardProps {
  issue: GroupedIssue;
  onInspect?: (contractId: string) => void;
  onPreviewBatch?: (issue: GroupedIssue) => void;
  previewingBatch?: boolean;
  onSelectAffectedContracts?: (issue: GroupedIssue) => void;
  onClearSelection?: () => void;
  isSelectedForBatch?: boolean;
}

export function GroupedIssueCard({
  issue,
  onInspect,
  onPreviewBatch,
  previewingBatch = false,
  onSelectAffectedContracts,
  onClearSelection,
  isSelectedForBatch = false,
}: GroupedIssueCardProps) {
  const firstContractId = issue.contract_ids[0];
  const canInspect = Boolean(firstContractId && onInspect);
  const canPreviewBatch = Boolean(onPreviewBatch && issue.contract_ids.length);
  const canSelectForBatch = Boolean(onSelectAffectedContracts && issue.contract_ids.length);

  return (
    <article className="surface-card interactive-card p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <p className="text-sm font-semibold leading-6 text-[color:var(--text-primary)]">{issue.label}</p>
        <div className="flex flex-wrap justify-end gap-1.5">
          {isSelectedForBatch ? (
            <span className="data-pill border-[color:color-mix(in_srgb,var(--accent)_52%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_18%,var(--surface))] text-[color:var(--text-primary)]">
              Batch selected
            </span>
          ) : null}
          <span className="data-pill border-[color:color-mix(in_srgb,var(--warning)_48%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_18%,var(--surface))] text-[color:var(--text-primary)]">
            {issue.count} impacted
          </span>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <p className="text-xs uppercase tracking-[0.11em] text-[color:var(--text-muted)]">Contracts</p>
          <p className="mt-1 text-lg font-semibold text-[color:var(--text-primary)]">{issue.count}</p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs uppercase tracking-[0.11em] text-[color:var(--text-muted)]">Est. Value At Risk</p>
          <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">
            {formatCurrency(issue.estimated_value_at_risk, { detailed: true })}
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-[color:color-mix(in_srgb,var(--border)_82%,transparent)] pt-3">
        <p className="text-xs font-medium text-[color:var(--text-muted)]">Issue grouping from portfolio analysis</p>
        <div className="flex flex-wrap justify-end gap-2">
          {canSelectForBatch ? (
            isSelectedForBatch ? (
              <button
                type="button"
                onClick={() => {
                  if (onClearSelection) {
                    onClearSelection();
                  }
                }}
                className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[color:var(--text-primary)]"
              >
                Clear selection
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (onSelectAffectedContracts) {
                    onSelectAffectedContracts(issue);
                  }
                }}
                className="interactive-card rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_44%,var(--border))] bg-[color:var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[color:var(--text-primary)]"
              >
                Select affected contracts
              </button>
            )
          ) : null}

          {canInspect ? (
            <button
              type="button"
              onClick={() => {
                if (firstContractId && onInspect) {
                  onInspect(firstContractId);
                }
              }}
              className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[color:var(--text-primary)]"
            >
              Inspect contract
            </button>
          ) : null}

          {canPreviewBatch ? (
            <button
              type="button"
              onClick={() => {
                if (onPreviewBatch) {
                  onPreviewBatch(issue);
                }
              }}
              disabled={previewingBatch}
              className="interactive-card rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_44%,var(--border))] bg-[color:var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {previewingBatch ? "Previewing..." : "Preview batch workflow"}
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
