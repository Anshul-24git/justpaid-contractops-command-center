import type { ExecutionMode, ExecutionPreview } from "../types/api";
import { humanize } from "../utils/format";
import { ErrorState } from "./ErrorState";
import { LoadingState } from "./LoadingState";
import { TonePill } from "./TonePill";

interface ActionPreviewDrawerProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  preview: ExecutionPreview | null;
  contextLabel?: string;
  onClose: () => void;
  onRetry?: () => void;
}

function modeTone(mode: ExecutionMode): "neutral" | "success" | "warning" | "danger" {
  if (mode === "auto") {
    return "success";
  }
  if (mode === "approval_required") {
    return "warning";
  }
  if (mode === "manual_review") {
    return "danger";
  }
  return "neutral";
}

function modeLabel(mode: ExecutionMode): string {
  if (mode === "auto") {
    return "Auto";
  }
  if (mode === "approval_required") {
    return "Approval Required";
  }
  if (mode === "manual_review") {
    return "Manual Review";
  }
  return "Unknown";
}

export function ActionPreviewDrawer({
  open,
  loading,
  error,
  preview,
  contextLabel,
  onClose,
  onRetry,
}: ActionPreviewDrawerProps) {
  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close Action Center"
        className="absolute inset-0 bg-[color:rgba(6,12,22,0.55)] backdrop-blur-[2px]"
        onClick={onClose}
      />

      <aside className="relative h-full w-full max-w-[560px] overflow-y-auto border-l border-[color:var(--border)] bg-[color:var(--surface)] p-5 shadow-[0_0_0_1px_color-mix(in_srgb,var(--border)_75%,transparent),-26px_0_60px_-40px_rgba(4,10,20,0.92)] sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="kicker">Action Center</p>
            <h2 className="section-title mt-1">Execution Preview</h2>
            <p className="section-note">
              {contextLabel || "Preview orchestration flow before execution."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-1.5 text-sm font-semibold text-[color:var(--text-primary)]"
          >
            Close
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {loading && !preview ? <LoadingState rows={5} /> : null}

          {error && !preview ? (
            <ErrorState title="Preview failed" message={error} onRetry={onRetry} />
          ) : null}

          {preview ? (
            <>
              {loading ? (
                <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_42%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_10%,var(--surface))] px-3 py-2 text-sm text-[color:var(--text-primary)]">
                  Refreshing preview context...
                </div>
              ) : null}

              {error ? (
                <ErrorState
                  title="Preview refresh failed"
                  message={`${error}. Showing last successful preview.`}
                  onRetry={onRetry}
                />
              ) : null}

              <section className="surface-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Action Type
                    </p>
                    <p className="mt-1 text-base font-semibold text-[color:var(--text-primary)]">
                      {humanize(preview.action_type)}
                    </p>
                  </div>
                  <TonePill
                    label={modeLabel(preview.execution_mode)}
                    tone={modeTone(preview.execution_mode)}
                    kind="execution"
                  />
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Owner Lane
                    </p>
                    <p className="mt-1 text-sm text-[color:var(--text-primary)]">{preview.owner_lane}</p>
                  </div>
                  <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Contracts Affected
                    </p>
                    <p className="mt-1 text-sm text-[color:var(--text-primary)]">{preview.contracts_affected}</p>
                  </div>
                  <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Issue Label
                    </p>
                    <p className="mt-1 text-sm text-[color:var(--text-primary)]">{preview.issue_label || "Not specified"}</p>
                  </div>
                  <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      JustPaid Write-back
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">
                      {preview.justpaid_writeback_supported === null
                        ? "Unknown"
                        : preview.justpaid_writeback_supported
                          ? "Yes"
                          : "No"}
                    </p>
                  </div>
                </div>
              </section>

              <section className="surface-card p-4">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  Systems Touched
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {preview.systems_touched.length ? (
                    preview.systems_touched.map((systemName) => (
                      <span
                        key={systemName}
                        className="rounded-full border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-1 text-xs font-semibold text-[color:var(--text-primary)]"
                      >
                        {systemName}
                      </span>
                    ))
                  ) : (
                    <p className="text-sm text-[color:var(--text-muted)]">No systems metadata provided.</p>
                  )}
                </div>
              </section>

              <section className="surface-card p-4">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  Execution Notes
                </p>
                {preview.execution_notes.length ? (
                  <ul className="mt-2 space-y-2">
                    {preview.execution_notes.map((note, index) => (
                      <li
                        key={`${note}-${index}`}
                        className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 text-sm text-[color:var(--text-primary)]"
                      >
                        {note}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-[color:var(--text-muted)]">No execution notes were returned.</p>
                )}
              </section>

              <details className="surface-card p-4">
                <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
                  View orchestration payload JSON
                </summary>
                <pre className="mt-3 max-h-72 overflow-auto rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] p-3 text-xs text-[color:var(--text-muted)]">
                  {JSON.stringify(preview.orchestration_payload, null, 2)}
                </pre>
              </details>
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

