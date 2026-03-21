import { formatCurrency } from "../utils/format";

interface BulkSelectionTrayProps {
  selectedCount: number;
  issueLabel?: string | null;
  estimatedValueAtRisk?: number;
  sourceLabel: string;
  previewing?: boolean;
  onPreview: () => void;
  onClear: () => void;
}

export function BulkSelectionTray({
  selectedCount,
  issueLabel,
  estimatedValueAtRisk,
  sourceLabel,
  previewing = false,
  onPreview,
  onClear,
}: BulkSelectionTrayProps) {
  if (selectedCount <= 0) {
    return null;
  }

  return (
    <div className="fixed bottom-4 left-1/2 z-40 w-[min(96vw,920px)] -translate-x-1/2">
      <section className="panel border-[color:color-mix(in_srgb,var(--accent)_46%,var(--border))] bg-[color:color-mix(in_srgb,var(--surface)_92%,var(--accent)_8%)] p-4 shadow-[0_28px_54px_-26px_rgba(4,12,24,0.9)]">
        <div className="grid gap-3 md:grid-cols-[1.5fr_auto] md:items-center">
          <div className="space-y-2">
            <p className="kicker">Batch Tray</p>
            <div className="flex flex-wrap items-center gap-2 text-sm text-[color:var(--text-primary)]">
              <span className="rounded-full border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-1 text-xs font-semibold">
                {selectedCount} selected
              </span>
              <span className="rounded-full border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-1 text-xs font-semibold">
                {sourceLabel}
              </span>
              {issueLabel ? (
                <span className="rounded-full border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-1 text-xs font-semibold">
                  {issueLabel}
                </span>
              ) : null}
              {typeof estimatedValueAtRisk === "number" ? (
                <span className="rounded-full border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-1 text-xs font-semibold">
                  Est. Value At Risk {formatCurrency(estimatedValueAtRisk, { detailed: true })}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={onPreview}
              disabled={previewing}
              className="interactive-card rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_44%,var(--border))] bg-[color:var(--accent-soft)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {previewing ? "Previewing..." : "Preview batch workflow"}
            </button>
            <button
              type="button"
              onClick={onClear}
              className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)]"
            >
              Clear selection
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

