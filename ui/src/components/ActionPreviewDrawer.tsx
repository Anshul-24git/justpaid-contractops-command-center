import { useEffect, useRef, useState } from "react";
import type {
  ApprovalStatus,
  ExecutionMode,
  ExecutionPreview,
  OpenClawTriggerResponse,
  OrchestrationStatus,
  OrchestrationStepStatus,
} from "../types/api";
import { formatCurrency, humanize } from "../utils/format";
import { ErrorState } from "./ErrorState";
import { LoadingState } from "./LoadingState";
import { TonePill } from "./TonePill";

interface ActionPreviewDrawerProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  preview: ExecutionPreview | null;
  contextLabel?: string;
  triggerLoadingMode: "dry_run" | "live" | null;
  triggerError: string | null;
  triggerResult: OpenClawTriggerResponse | null;
  triggerRequestedDryRun: boolean | null;
  onDryRun?: () => void;
  onSendToOpenClaw?: () => void;
  showSendToOpenClaw?: boolean;
  demoteSendToOpenClaw?: boolean;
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

function orchestrationTone(status: OrchestrationStatus): "success" | "warning" | "danger" {
  if (status === "submitted_to_openclaw") {
    return "success";
  }
  if (status === "simulated_ready") {
    return "success";
  }
  if (status === "simulated_pending_approval") {
    return "warning";
  }
  return "danger";
}

function orchestrationLabel(status: OrchestrationStatus): string {
  if (status === "submitted_to_openclaw") {
    return "Live Handoff Submitted";
  }
  if (status === "simulated_ready") {
    return "Simulation Complete";
  }
  if (status === "simulated_pending_approval") {
    return "Simulation Needs Approval";
  }
  return "Simulation Needs Review";
}

function stepTone(status: OrchestrationStepStatus): "success" | "warning" | "danger" | "neutral" {
  if (status === "completed") {
    return "success";
  }
  if (status === "pending") {
    return "warning";
  }
  return "neutral";
}

function approvalTone(status: ApprovalStatus): "success" | "warning" {
  if (status === "not_required") {
    return "success";
  }
  return "warning";
}

function stringifyCompact(value: unknown): string {
  if (value === undefined) {
    return "undefined";
  }
  if (value === null) {
    return "null";
  }
  if (typeof value === "string") {
    return value;
  }
  try {
    const serialized = JSON.stringify(value, null, 2);
    if (typeof serialized === "string") {
      return serialized;
    }
    return String(value);
  } catch {
    return String(value);
  }
}

function truncateForWorkbench(text: string, maxChars = 2000): string {
  if (text.length <= maxChars) {
    return text;
  }
  return `${text.slice(0, maxChars)}\n… (truncated)`;
}

function sanitizeFounderFacingNote(note: string): string | null {
  const trimmed = note.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed === "openclaw_unreachable_fallback") {
    return null;
  }
  if (/^[a-z0-9_]+$/.test(trimmed)) {
    return null;
  }
  if (trimmed.startsWith("Simulation only:")) {
    return "Simulation only: no external OpenClaw execution or JustPaid mutation was performed.";
  }
  if (trimmed.startsWith("dry_run=false requested:")) {
    return "Live handoff was requested to the local OpenClaw gateway.";
  }
  if (trimmed.startsWith("OpenClaw gateway returned a non-success status")) {
    return "Gateway returned a non-success response. Deterministic simulation remains active.";
  }
  if (trimmed.startsWith("OpenClaw gateway handoff failed")) {
    return "Gateway handoff could not be confirmed. Deterministic simulation remains active.";
  }
  return trimmed;
}

export function ActionPreviewDrawer({
  open,
  loading,
  error,
  preview,
  contextLabel,
  triggerLoadingMode,
  triggerError,
  triggerResult,
  triggerRequestedDryRun,
  onDryRun,
  onSendToOpenClaw,
  showSendToOpenClaw = true,
  demoteSendToOpenClaw = false,
  onClose,
  onRetry,
}: ActionPreviewDrawerProps) {
  const [copiedToken, setCopiedToken] = useState<"execution_id" | "payload" | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (!open) {
    return null;
  }

  const isBatchContext = Boolean(
    preview &&
    (
      preview.source_context === "grouped_issue" ||
      preview.source_context === "manual_batch" ||
      preview.contracts_affected > 1
    ),
  );
  const payloadToRender = triggerResult?.normalized_payload ?? preview?.orchestration_payload ?? {};
  const normalizedPayloadJson = JSON.stringify(payloadToRender, null, 2);
  const isDryRunTriggering = triggerLoadingMode === "dry_run";
  const isLiveTriggering = triggerLoadingMode === "live";
  const isTriggering = triggerLoadingMode !== null;

  const payloadEchoDryRun = typeof triggerResult?.payload_echo?.dry_run === "boolean"
    ? triggerResult.payload_echo.dry_run
    : null;
  const effectiveDryRunRequest = triggerRequestedDryRun ?? payloadEchoDryRun;
  const wasDryRunRequest = effectiveDryRunRequest === true;
  const wasLiveRequest = effectiveDryRunRequest === false;

  const gatewayResponse = triggerResult?.openclaw_gateway_response ?? null;
  const gatewayRequestUrl = typeof gatewayResponse?.request_url === "string" ? gatewayResponse.request_url : null;
  const gatewayStatusCode = typeof gatewayResponse?.status_code === "number" ? gatewayResponse.status_code : null;
  const gatewayOk = gatewayResponse?.ok === true;
  const gatewayBodyPreview = truncateForWorkbench(stringifyCompact(gatewayResponse?.body));
  const triggerExecutionSteps = Array.isArray(triggerResult?.execution_steps) ? triggerResult.execution_steps : [];
  const triggerApprovals = Array.isArray(triggerResult?.approvals) ? triggerResult.approvals : [];
  const triggerNotes = Array.isArray(triggerResult?.notes) ? triggerResult.notes : [];
  const previewNotes = Array.isArray(preview?.execution_notes) ? preview.execution_notes : [];
  const rawNotes = (triggerNotes.length ? triggerNotes : previewNotes)
    .filter((note) => typeof note === "string")
    .map((note) => note.trim())
    .filter((note) => note.length > 0);
  const founderNotes = rawNotes
    .map(sanitizeFounderFacingNote)
    .filter((note): note is string => Boolean(note));

  const gatewaySucceeded = Boolean(
    wasLiveRequest &&
    triggerResult?.orchestration_status === "submitted_to_openclaw" &&
    gatewayOk,
  );
  const gatewayFallbackToSimulation = Boolean(
    wasLiveRequest &&
    triggerResult &&
    !gatewaySucceeded,
  );

  const handoffStateLabel = (() => {
    if (!triggerResult) {
      return null;
    }
    if (wasDryRunRequest) {
      return "Simulation complete";
    }
    if (gatewaySucceeded) {
      return "Live handoff succeeded";
    }
    if (gatewayFallbackToSimulation) {
      return "Live handoff fallback to simulation";
    }
    if (wasLiveRequest) {
      return "Live handoff attempted";
    }
    return "Simulation complete";
  })();

  const handoffStateTone = (() => {
    if (!triggerResult) {
      return "neutral" as const;
    }
    if (wasDryRunRequest) {
      return "neutral" as const;
    }
    if (gatewaySucceeded) {
      return "success" as const;
    }
    if (gatewayFallbackToSimulation) {
      return "warning" as const;
    }
    if (wasLiveRequest) {
      return "warning" as const;
    }
    return "neutral" as const;
  })();

  const runtimeContextLabel = (() => {
    if (!triggerResult) {
      return "Ready for safe simulation. Live handoff can be attempted when needed.";
    }
    if (wasDryRunRequest) {
      return "Simulation completed. No external business action was triggered.";
    }
    if (gatewaySucceeded) {
      return "Local OpenClaw gateway acknowledged the live handoff request.";
    }
    if (wasLiveRequest) {
      return "Live handoff was attempted but not confirmed. Simulation remains the reliable output.";
    }
    return "Runtime context unavailable.";
  })();

  const runtimeContextTone = gatewaySucceeded
    ? "success" as const
    : wasLiveRequest
      ? "warning" as const
      : "neutral" as const;

  const runtimeContextHeadline = gatewaySucceeded
    ? "OpenClaw status: local / connected"
    : wasLiveRequest
      ? "OpenClaw status: local / attempted"
      : "OpenClaw status: simulation mode";

  const handoffNarrative = (() => {
    if (!triggerResult) {
      return "";
    }
    if (wasDryRunRequest) {
      return "Simulation run completed. This validates the execution plan without triggering live downstream action.";
    }
    if (gatewaySucceeded) {
      return "Live handoff was accepted by the local gateway. This confirms handoff only, not downstream business completion.";
    }
    if (gatewayFallbackToSimulation) {
      return "Live handoff was attempted but not confirmed as successful. Simulation output remains the active result.";
    }
    return "Live handoff was attempted. Simulation output is shown while awaiting clearer runtime confirmation.";
  })();

  const workbenchWhatHappened = (() => {
    if (!triggerResult) {
      return "Execution plan is prepared and ready to stage via simulation.";
    }
    if (wasDryRunRequest) {
      return "Simulation completed and staged this execution path safely.";
    }
    if (gatewaySucceeded) {
      return "Live handoff request was accepted by the local OpenClaw gateway.";
    }
    if (gatewayFallbackToSimulation) {
      return "Live handoff was attempted, then safely fell back to simulation output.";
    }
    return "Execution status updated. Simulation remains the reliable baseline.";
  })();

  const workbenchNextAction = (() => {
    if (!triggerResult) {
      return "Run simulation to stage progress.";
    }
    if (wasDryRunRequest) {
      return showSendToOpenClaw
        ? "If needed, attempt live handoff. Otherwise continue with staged execution."
        : "Continue with staged execution in the main Execution view.";
    }
    if (gatewaySucceeded) {
      return "Return to Execution and proceed with operator dispatch decisions.";
    }
    return "Keep simulation as the active result, then retry handoff only if needed.";
  })();

  const nextActionButton = (() => {
    if (!triggerResult && onDryRun && !isTriggering) {
      return { label: "Run simulation", onClick: onDryRun };
    }
    if (wasDryRunRequest && showSendToOpenClaw && onSendToOpenClaw && !isTriggering) {
      return { label: "Attempt live handoff", onClick: onSendToOpenClaw };
    }
    if (triggerResult && onDryRun && !isTriggering) {
      return { label: "Re-run simulation", onClick: onDryRun };
    }
    return null;
  })();

  const handleCopyText = async (text: string, token: "execution_id" | "payload") => {
    if (!text.trim()) {
      return;
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "true");
        area.style.position = "absolute";
        area.style.left = "-9999px";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        document.body.removeChild(area);
      }

      setCopiedToken(token);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedToken(null);
      }, 1300);
    } catch {
      setCopiedToken(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close OpenClaw Execution Workbench"
        className="absolute inset-0 bg-[color:rgba(6,12,22,0.55)] backdrop-blur-[2px]"
        onClick={onClose}
      />

      <aside className="relative h-full w-full max-w-[620px] overflow-y-auto border-l border-[color:var(--border)] bg-[color:var(--surface)] p-5 shadow-[0_0_0_1px_color-mix(in_srgb,var(--border)_75%,transparent),-26px_0_60px_-40px_rgba(4,10,20,0.92)] sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="kicker">Execution</p>
            <h2 className="section-title mt-1">Execution Workbench</h2>
            <p className="section-note">
              {contextLabel || "Review action intent, run a safe simulation, or attempt a live local handoff."}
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
            <ErrorState title="Execution preview failed" message={error} onRetry={onRetry} />
          ) : null}

          {preview ? (
            <>
              {loading ? (
                <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_42%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_10%,var(--surface))] px-3 py-2 text-sm text-[color:var(--text-primary)]">
                  Refreshing workbench context...
                </div>
              ) : null}

              {error ? (
                <ErrorState
                  title="Preview refresh failed"
                  message={`${error}. Showing last successful workbench context.`}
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
                  <div className="flex flex-wrap gap-2">
                    <TonePill
                      label={modeLabel(preview.execution_mode)}
                      tone={modeTone(preview.execution_mode)}
                      kind="execution"
                    />
                    {triggerResult ? (
                      <TonePill
                        label={orchestrationLabel(triggerResult.orchestration_status)}
                        tone={orchestrationTone(triggerResult.orchestration_status)}
                        kind="execution"
                      />
                    ) : null}
                    {triggerResult && handoffStateLabel ? (
                      <TonePill
                        label={handoffStateLabel}
                        tone={handoffStateTone}
                        kind="execution"
                      />
                    ) : null}
                  </div>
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
                      Approval Requirement
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">
                      {preview.approval_required ? "Required before enqueue" : "Not required"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Contracts Affected
                    </p>
                    <p className="mt-1 text-sm text-[color:var(--text-primary)]">{preview.contracts_affected}</p>
                  </div>
                  <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Origin
                    </p>
                    <p className="mt-1 text-sm text-[color:var(--text-primary)]">{humanize(preview.source_context)}</p>
                  </div>
                  <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Issue Label
                    </p>
                    <p className="mt-1 text-sm text-[color:var(--text-primary)]">{preview.issue_label || "Not specified"}</p>
                  </div>
                  <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Business System Update
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">
                      {preview.justpaid_writeback_supported === null
                        ? "Not specified"
                        : preview.justpaid_writeback_supported
                          ? "Available"
                          : "Not enabled in this mode"}
                    </p>
                  </div>
                </div>
              </section>

              <section className="surface-card p-4">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  Why This Action Exists
                </p>
                <p className="mt-2 text-sm leading-6 text-[color:var(--text-primary)]">
                  {preview.reason || "No rationale was provided by preview response."}
                </p>
                {preview.source_summary ? (
                  <p className="mt-2 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 text-sm text-[color:var(--text-muted)]">
                    {preview.source_summary}
                  </p>
                ) : null}
              </section>

              {isBatchContext ? (
                <section className="surface-card p-4">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                    Batch Workflow Plan
                  </p>
                  <div className="mt-2 grid gap-2 text-sm">
                    <p className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 text-[color:var(--text-primary)]">
                      This batch will prepare one coordinated OpenClaw remediation flow for {preview.contracts_affected} contract(s).
                    </p>
                    {preview.issue_label ? (
                      <p className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 text-[color:var(--text-primary)]">
                        Issue focus: {preview.issue_label}
                      </p>
                    ) : null}
                    <p className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 text-[color:var(--text-primary)]">
                      Owner: {preview.owner_lane} {preview.approval_required ? "(approval gate enabled)" : "(no approval gate)"}
                    </p>
                    {typeof preview.estimated_value_at_risk === "number" ? (
                      <p className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 text-[color:var(--text-primary)]">
                        Estimated value at risk: {formatCurrency(preview.estimated_value_at_risk, { detailed: true })}
                      </p>
                    ) : null}
                  </div>
                </section>
              ) : null}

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

              <section className="surface-card border-[color:color-mix(in_srgb,var(--accent)_42%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_10%,var(--surface))] p-4">
                <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[color:var(--text-primary)]">{runtimeContextHeadline}</p>
                    <TonePill label={gatewaySucceeded ? "Connected" : wasLiveRequest ? "Attempted" : "Targeted"} tone={runtimeContextTone} kind="execution" />
                  </div>
                  <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                    {runtimeContextLabel}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Execution Controls
                    </p>
                    <p className="mt-1 text-sm text-[color:var(--text-primary)]">
                      Run simulation for a safe preview. Live handoff is optional and may still fall back to simulation.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={onDryRun}
                      disabled={!onDryRun || isTriggering}
                      className="interactive-card rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_44%,var(--border))] bg-[color:var(--accent-soft)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isDryRunTriggering ? "Running simulation..." : "Run simulation"}
                    </button>
                    {showSendToOpenClaw ? (
                      <button
                        type="button"
                        onClick={onSendToOpenClaw}
                        disabled={!onSendToOpenClaw || isTriggering}
                        className={
                          demoteSendToOpenClaw
                            ? "interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
                            : "interactive-card rounded-lg border border-[color:color-mix(in_srgb,var(--success)_52%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_16%,var(--surface))] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
                        }
                      >
                        {isLiveTriggering
                          ? "Attempting live handoff..."
                          : demoteSendToOpenClaw
                            ? "Attempt live handoff (verify)"
                            : "Attempt live handoff"}
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
                  <p className="kicker">What happened</p>
                  <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">{workbenchWhatHappened}</p>
                  <p className="mt-2 text-xs text-[color:var(--text-muted)]">Next: {workbenchNextAction}</p>
                  {nextActionButton ? (
                    <button
                      type="button"
                      onClick={nextActionButton.onClick}
                      className="interactive-card mt-3 rounded-md border border-[color:color-mix(in_srgb,var(--accent)_46%,var(--border))] bg-[color:var(--accent-soft)] px-3 py-1.5 text-[0.68rem] font-bold uppercase tracking-[0.13em] text-[color:var(--text-primary)]"
                    >
                      {nextActionButton.label}
                    </button>
                  ) : null}
                </div>

                {!showSendToOpenClaw ? (
                  <p className="mt-2 text-xs text-[color:var(--text-muted)]">
                    Live handoff is hidden in founder-safe demo mode until a verified gateway signal is enabled.
                  </p>
                ) : null}
                {showSendToOpenClaw && demoteSendToOpenClaw ? (
                  <p className="mt-2 text-xs text-[color:var(--text-muted)]">
                    Live handoff remains unverified in this environment. Simulation is the recommended demo path.
                  </p>
                ) : null}

                {triggerError ? (
                  <div className="mt-3">
                    <ErrorState
                      title={wasDryRunRequest ? "Dry-run failed" : "Gateway handoff request failed"}
                      message={triggerError}
                    />
                  </div>
                ) : null}

                {triggerResult ? (
                  <div className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[color:var(--text-primary)]">{triggerResult.summary}</p>
                      <div className="flex flex-wrap gap-2">
                        {wasLiveRequest ? (
                          <TonePill
                            label="Gateway Handoff Attempted"
                            tone="warning"
                            kind="execution"
                          />
                        ) : null}
                        <TonePill
                          label={orchestrationLabel(triggerResult.orchestration_status)}
                          tone={orchestrationTone(triggerResult.orchestration_status)}
                          kind="execution"
                        />
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-[color:var(--text-muted)]">
                      {handoffNarrative}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <p className="text-xs text-[color:var(--text-muted)]">
                        Execution ID: {triggerResult.execution_id}
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(triggerResult.execution_id, "execution_id")}
                        className="interactive-card rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-0.5 text-[0.68rem] font-semibold text-[color:var(--text-primary)]"
                      >
                        {copiedToken === "execution_id" ? "Copied" : "Copy ID"}
                      </button>
                    </div>
                  </div>
                ) : null}
              </section>

              <details className="surface-card p-4">
                <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
                  Gateway details (technical)
                </summary>
                {gatewayResponse ? (
                  <div className="mt-3 space-y-2">
                    <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-[color:var(--text-muted)]">Request URL</p>
                        <TonePill
                          label={gatewayOk ? "Gateway OK" : "Gateway Non-OK"}
                          tone={gatewayOk ? "success" : "warning"}
                          kind="execution"
                        />
                      </div>
                      <p className="mt-1 break-all text-sm text-[color:var(--text-primary)]">
                        {gatewayRequestUrl || "Not provided"}
                      </p>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                        <p className="text-xs text-[color:var(--text-muted)]">Status Code</p>
                        <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">
                          {gatewayStatusCode ?? "N/A"}
                        </p>
                      </div>
                      <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                        <p className="text-xs text-[color:var(--text-muted)]">OK</p>
                        <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">
                          {gatewayResponse.ok === true ? "true" : gatewayResponse.ok === false ? "false" : "N/A"}
                        </p>
                      </div>
                    </div>

                    <details className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] p-3">
                      <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
                        View gateway response body
                      </summary>
                      <pre className="mt-2 max-h-56 overflow-auto rounded-md border border-[color:var(--border)] bg-[color:var(--surface)] p-2 text-xs text-[color:var(--text-muted)]">
                        {gatewayBodyPreview}
                      </pre>
                    </details>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-[color:var(--text-muted)]">
                    {wasLiveRequest
                      ? "No gateway response payload was returned. Simulation fallback details are available below."
                      : "Gateway metadata appears here after a live handoff attempt."}
                  </p>
                )}
              </details>

              <section className="surface-card p-4">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  Execution Steps
                </p>
                {triggerExecutionSteps.length ? (
                  <ol className="mt-2 space-y-2">
                    {triggerExecutionSteps.map((step, index) => (
                      <li
                        key={`${step.step}-${index}`}
                        className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[color:var(--text-primary)]">{index + 1}. {humanize(step.step)}</p>
                          <TonePill label={humanize(step.status)} tone={stepTone(step.status)} kind="execution" />
                        </div>
                        <p className="mt-1 text-sm text-[color:var(--text-muted)]">{step.detail}</p>
                      </li>
                    ))}
                  </ol>
                ) : preview.execution_notes.length ? (
                  <ol className="mt-2 space-y-2">
                    {preview.execution_notes.map((note, index) => (
                      <li
                        key={`${note}-${index}`}
                        className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 text-sm text-[color:var(--text-primary)]"
                      >
                        {index + 1}. {note}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-2 text-sm text-[color:var(--text-muted)]">No execution steps were returned.</p>
                )}
              </section>

              <section className="surface-card p-4">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  Approvals
                </p>
                {triggerApprovals.length ? (
                  <ul className="mt-2 space-y-2">
                    {triggerApprovals.map((approval, index) => (
                      <li
                        key={`${approval.owner_lane}-${index}`}
                        className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[color:var(--text-primary)]">{approval.owner_lane}</p>
                          <TonePill
                            label={approval.required ? "Required" : "Not Required"}
                            tone={approvalTone(approval.status)}
                            kind="execution"
                          />
                        </div>
                        <p className="mt-1 text-sm text-[color:var(--text-muted)]">{approval.reason}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-[color:var(--text-muted)]">
                    {preview.approval_required ? "Approval details populate once a handoff run is requested." : "No approval gate is required."}
                  </p>
                )}
              </section>

              <section className="surface-card p-4">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  Notes
                </p>
                {founderNotes.length ? (
                  <ul className="mt-2 space-y-2">
                    {founderNotes.map((note, index) => (
                      <li
                        key={`${note}-${index}`}
                        className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 text-sm text-[color:var(--text-primary)]"
                      >
                        {note}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-[color:var(--text-muted)]">
                    No founder-facing notes to display for this run.
                  </p>
                )}
              </section>

              <details className="surface-card p-4">
                <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
                  Diagnostics (technical details)
                </summary>
                <div className="mt-2 space-y-2 text-xs text-[color:var(--text-muted)]">
                  <p>
                    Requested mode: {wasDryRunRequest ? "dry_run=true" : wasLiveRequest ? "dry_run=false" : "unknown"}
                  </p>
                  {rawNotes.length ? (
                    <ul className="space-y-1">
                      {rawNotes.map((note, index) => (
                        <li
                          key={`${note}-${index}`}
                          className="rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-1"
                        >
                          {note}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No raw notes were returned.</p>
                  )}
                </div>
              </details>

              <details className="surface-card p-4">
                <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
                  View normalized payload JSON
                </summary>
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleCopyText(normalizedPayloadJson, "payload")}
                    className="interactive-card rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-1 text-xs font-semibold text-[color:var(--text-primary)]"
                  >
                    {copiedToken === "payload" ? "Payload copied" : "Copy payload"}
                  </button>
                </div>
                <pre className="mt-3 max-h-72 overflow-auto rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] p-3 text-xs text-[color:var(--text-muted)]">
                  {normalizedPayloadJson}
                </pre>
              </details>
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
