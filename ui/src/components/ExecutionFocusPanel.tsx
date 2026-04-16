import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../services/api";
import type {
  AgentPlanResponse,
  AgentRunListItem,
  OpenClawStatusResponse,
  RouteAction,
} from "../types/api";
import { formatCurrency, humanize } from "../utils/format";
import { DemoReadinessPanel } from "./DemoReadinessPanel";
import { ErrorState } from "./ErrorState";
import { FounderDigestSections } from "./FounderDigestSections";
import { LoadingState } from "./LoadingState";
import { SlackActionPanel } from "./SlackActionPanel";
import { TonePill } from "./TonePill";

interface ExecutionFocusPanelProps {
  routeActions: RouteAction[];
  loading: boolean;
  error: string | null;
  previewingKey: string | null;
  handoffVerifiedInSession: boolean;
  onPreviewExecution: (action: RouteAction) => void;
  onRetryActions: () => void;
  onRefreshAll: () => void;
}

function formatTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function sanitizeStatusNote(note: string): string {
  if (note.includes("handoff_verified remains false")) {
    return "Live handoff is only marked verified after an accepted non-simulation trigger.";
  }
  if (note.includes("OPENCLAW_GATEWAY_TOKEN")) {
    return "Gateway auth is not configured, so only simulation is available.";
  }
  return note;
}

function formatCompactId(value: string): string {
  if (value.length <= 14) {
    return value;
  }
  return `${value.slice(0, 8)}…${value.slice(-4)}`;
}

function founderDigestSnippet(value: string | null | undefined): string | null {
  const normalized = value?.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return null;
  }
  return normalized;
}

function readinessTone(status: string): "success" | "warning" | "danger" | "neutral" {
  if (status === "ready") {
    return "success";
  }
  if (status === "review_required") {
    return "warning";
  }
  if (status === "blocked") {
    return "danger";
  }
  return "neutral";
}

function readinessLabel(status: string): string {
  if (status === "ready") {
    return "Healthy";
  }
  if (status === "review_required") {
    return "Review";
  }
  if (status === "blocked") {
    return "Blocked";
  }
  return humanize(status);
}

function riskTone(level: string): "success" | "warning" | "danger" | "neutral" {
  if (level === "high") {
    return "danger";
  }
  if (level === "medium") {
    return "warning";
  }
  if (level === "low") {
    return "success";
  }
  return "neutral";
}

export function ExecutionFocusPanel({
  routeActions,
  loading,
  error,
  previewingKey,
  handoffVerifiedInSession,
  onPreviewExecution,
  onRetryActions,
  onRefreshAll,
}: ExecutionFocusPanelProps) {
  const [status, setStatus] = useState<OpenClawStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [runs, setRuns] = useState<AgentRunListItem[]>([]);
  const [runsLoading, setRunsLoading] = useState(true);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [selectedRun, setSelectedRun] = useState<AgentPlanResponse | null>(null);
  const [selectedRunLoading, setSelectedRunLoading] = useState(false);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const response = await api.getOpenClawStatus();
      setStatus(response);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Failed to load OpenClaw status.";
      setStatus(null);
      setStatusError(message);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const loadRuns = useCallback(async () => {
    setRunsLoading(true);
    setRunsError(null);
    try {
      const response = await api.getAgentRuns();
      setRuns(response.items);
      const latestRunId = response.items[0]?.run_id ?? "";
      setSelectedRunId((previous) => previous || latestRunId);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Failed to load agent runs.";
      setRuns([]);
      setRunsError(message);
    } finally {
      setRunsLoading(false);
    }
  }, []);

  const loadRunDetail = useCallback(async (runId: string) => {
    if (!runId) {
      setSelectedRun(null);
      return;
    }
    setSelectedRunLoading(true);
    try {
      const response = await api.getAgentRun(runId);
      setSelectedRun(response);
    } catch {
      setSelectedRun(null);
    } finally {
      setSelectedRunLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
    void loadRuns();
  }, [loadRuns, loadStatus]);

  useEffect(() => {
    if (selectedRunId) {
      void loadRunDetail(selectedRunId);
    }
  }, [loadRunDetail, selectedRunId]);

  const liveHandoffVerified = handoffVerifiedInSession || status?.handoff_verified === true;
  const statusNotes = Array.isArray(status?.notes) ? status.notes : [];
  const handoffMode = useMemo(() => {
    if (!status) {
      return { label: "Status pending", tone: "neutral" as const };
    }
    if (liveHandoffVerified) {
      return { label: "Live handoff verified", tone: "success" as const };
    }
    if (status.simulation_only) {
      return { label: "Simulation-first mode", tone: "neutral" as const };
    }
    return { label: "Live handoff available (unverified)", tone: "warning" as const };
  }, [liveHandoffVerified, status]);
  const hasLiveReadyRuntime = status?.runtime_connected && status?.runtime_ready;
  const runContractsInScope = selectedRun?.contracts_in_scope ?? [];
  const primaryRouteAction = routeActions[0] ?? null;
  const stagedProgressSummary = (() => {
    if (statusLoading) {
      return "Runtime status is loading. Execution plan remains staged.";
    }
    if (liveHandoffVerified) {
      return "Live gateway handoff has been verified. Current run remains staged until operator dispatch.";
    }
    if (status?.simulation_only) {
      return "Simulation produced a staged execution path. No external execution has been confirmed.";
    }
    return "Execution is staged and ready for controlled dispatch.";
  })();
  const nextExecutionAction = primaryRouteAction
    ? "Open the primary route in Workbench and confirm dispatch controls."
    : "Refresh verification to load the next recommended route.";
  const selectedSlackDigest = founderDigestSnippet(
    selectedRun?.communication_actions.find((action) => action.channel === "slack_internal")?.draft ?? null,
  );

  return (
    <section className="space-y-6">
      <header>
        <p className="kicker">Execution</p>
        <h2 className="mt-2 font-headline text-4xl font-extrabold tracking-tight text-[color:var(--text-primary)] sm:text-5xl">
          Verify and Dispatch
        </h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[color:var(--text-muted)]">
          Confirm run context, verify actions, and stage outward communication with clear runtime status.
        </p>
      </header>

      <section className="grid grid-cols-12 gap-5">
        <div className="col-span-12 space-y-5 xl:col-span-8">
          <div className="panel-strong p-5 sm:p-6">
            <p className="kicker text-[color:var(--accent)]">Execution Context</p>
            <div className="mt-3 grid gap-3 lg:grid-cols-[1.1fr_0.9fr]">
              <div>
                <label className="text-xs text-[color:var(--text-muted)]">
                  Selected run
                  <select
                    value={selectedRunId}
                    onChange={(event) => setSelectedRunId(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-2 py-2 text-sm text-[color:var(--text-primary)]"
                  >
                    <option value="">No run selected</option>
                    {runs.slice(0, 12).map((run) => (
                      <option key={run.run_id} value={run.run_id}>
                        {humanize(run.status)} · {formatCompactId(run.run_id)}
                      </option>
                    ))}
                  </select>
                </label>
                {!runsLoading ? (
                  <p className="mt-1 text-xs text-[color:var(--text-muted)]">{runs.length} open runs</p>
                ) : null}
                {runsLoading ? <div className="mt-2"><LoadingState rows={2} compact /></div> : null}
                {runsError ? (
                  <div className="mt-2">
                    <ErrorState title="Run list unavailable" message={runsError} onRetry={() => {
                      void loadRuns();
                    }} />
                  </div>
                ) : null}
                {selectedRunLoading ? <div className="mt-2"><LoadingState rows={2} compact /></div> : null}
                {selectedRun ? (
                  <div className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
                    <p className="text-sm font-semibold text-[color:var(--text-primary)]">{selectedRun.goal}</p>
                    <p className="mt-1 text-xs text-[color:var(--text-muted)]">{selectedRun.summary}</p>
                    <p className="mt-1 text-xs text-[color:var(--text-muted)]">{selectedRun.status_reason}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <TonePill
                        label={humanize(selectedRun.status)}
                        tone={selectedRun.status === "resolved" ? "success" : selectedRun.status === "escalation_pending" ? "danger" : "warning"}
                        kind="execution"
                      />
                      <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                        Updated {formatTimestamp(selectedRun.updated_at)}
                      </span>
                      <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                        Contracts {runContractsInScope.length}
                      </span>
                    </div>

                    {runContractsInScope.length ? (
                      <div className="mt-3">
                        <p className="kicker">Run scope contracts</p>
                        <ul className="mt-2 space-y-2">
                          {runContractsInScope.slice(0, 5).map((contract) => (
                            <li
                              key={`run-scope-${contract.contract_id}`}
                              className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-2"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-[color:var(--text-primary)]">
                                    {contract.customer_name || contract.contract_id}
                                  </p>
                                  <p className="mt-0.5 text-[0.66rem] uppercase tracking-[0.1em] text-[color:var(--text-muted)]">
                                    <span title={contract.contract_id}>{formatCompactId(contract.contract_id)}</span>
                                  </p>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  <TonePill
                                    label={readinessLabel(contract.readiness_status)}
                                    tone={readinessTone(contract.readiness_status)}
                                    kind="readiness"
                                  />
                                  <TonePill
                                    label={`${humanize(contract.risk_level)} risk`}
                                    tone={riskTone(contract.risk_level)}
                                    kind="risk"
                                  />
                                </div>
                              </div>
                              {typeof contract.contract_amount === "number" ? (
                                <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                                  Value {formatCurrency(contract.contract_amount, { detailed: true })}
                                </p>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-[color:var(--text-muted)]">
                    Select a run to stage outward dispatch.
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] p-3">
                <div className="flex items-center gap-2">
                  <div className={`h-2.5 w-2.5 rounded-full ${hasLiveReadyRuntime ? "bg-[color:var(--accent)]" : "bg-[color:var(--warning)]"}`} />
                  <p className="kicker text-[color:var(--accent)]">OpenClaw Runtime</p>
                </div>
                <p className="mt-2 text-sm font-semibold text-[color:var(--text-primary)]">
                  {statusLoading ? "Checking..." : status?.runtime_connected ? (status.runtime_ready ? "Connected and ready" : "Connected, not ready") : "Unavailable"}
                </p>
                <p className="mt-1 text-xs text-[color:var(--text-muted)]">Model: {status?.configured_model || "Not reported"}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <TonePill label={status?.simulation_only ? "Simulation default" : "Live-capable mode"} tone={status?.simulation_only ? "neutral" : "success"} kind="execution" />
                  <TonePill label={handoffMode.label} tone={handoffMode.tone} kind="priority" />
                </div>
                {statusError ? (
                  <p className="mt-2 text-xs text-[color:var(--danger)]">{statusError}</p>
                ) : null}
                {statusNotes.length ? (
                  <p className="mt-2 text-xs text-[color:var(--text-muted)]">
                    {sanitizeStatusNote(statusNotes[0])}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="mt-4 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
              <p className="kicker">What happened</p>
              <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">{stagedProgressSummary}</p>
              <p className="mt-2 text-xs text-[color:var(--text-muted)]">Next: {nextExecutionAction}</p>
              {primaryRouteAction ? (
                <button
                  type="button"
                  onClick={() => onPreviewExecution(primaryRouteAction)}
                  className="interactive-card mt-3 rounded-md border border-[color:color-mix(in_srgb,var(--accent)_46%,var(--border))] bg-[color:var(--accent-soft)] px-3 py-1.5 text-[0.68rem] font-bold uppercase tracking-[0.13em] text-[color:var(--text-primary)]"
                >
                  Open primary route
                </button>
              ) : null}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRetryActions}
                className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-5 py-3 text-[0.68rem] font-bold uppercase tracking-[0.16em] text-[color:var(--text-primary)]"
              >
                Refresh verification
              </button>
              <button
                type="button"
                onClick={() => {
                  void loadStatus();
                  void loadRuns();
                  onRefreshAll();
                }}
                className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-5 py-3 text-[0.68rem] font-bold uppercase tracking-[0.16em] text-[color:var(--text-primary)]"
              >
                Sync state
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextAction = routeActions[0];
                  if (nextAction) {
                    onPreviewExecution(nextAction);
                  }
                }}
                className="interactive-card rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_50%,var(--border))] bg-gradient-to-r from-[color:var(--accent)] to-[color:var(--accent-strong)] px-7 py-3 text-[0.68rem] font-black uppercase tracking-[0.2em] text-[color:#1000a9]"
              >
                Stage primary action
              </button>
            </div>
          </div>

          <div className="panel p-6">
            <p className="kicker">Verification Plan</p>
            <div className="mt-4">
              {loading ? <LoadingState rows={4} /> : null}
              {!loading && error ? (
                <ErrorState title="Unable to load route actions" message={error} onRetry={onRetryActions} />
              ) : null}
              {!loading && !error ? (
                routeActions.length ? (
                  <ol className="space-y-5">
                    {routeActions.slice(0, 6).map((action, index) => {
                      const isPreviewing = previewingKey === `route:${action.type}:${action.issue_code ?? "none"}`;
                      const isPrimary = index === 0;
                      return (
                        <li key={`${action.type}-${index}`} className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="kicker text-[color:var(--accent)]">
                                  {isPrimary ? "Primary dispatch route" : `Verification step ${index + 1}`}
                                </span>
                                <span className="text-[0.62rem] text-[color:var(--text-muted)]">{humanize(action.type)}</span>
                              </div>
                              <h3 className="mt-1 text-base font-semibold text-[color:var(--text-primary)]">
                                {action.action_summary || humanize(action.type)}
                              </h3>
                              <p className="mt-1 text-sm leading-relaxed text-[color:var(--text-muted)]">
                                {action.reason.length > 180 ? `${action.reason.slice(0, 180)}...` : action.reason}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-2">
                                <TonePill
                                  label={humanize(action.priority)}
                                  tone={action.priority === "high" ? "danger" : action.priority === "medium" ? "warning" : "neutral"}
                                  kind="priority"
                                />
                                <TonePill
                                  label={`${action.contracts_affected} contracts`}
                                  tone="neutral"
                                  kind="generic"
                                />
                                {action.owner_hint ? (
                                  <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                                    Owner {action.owner_hint}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onPreviewExecution(action)}
                              className="interactive-card rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-1.5 text-[0.68rem] font-bold uppercase tracking-[0.13em] text-[color:var(--text-primary)]"
                            >
                              {isPreviewing ? "Opening..." : "Open workbench"}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="rounded-lg border border-dashed border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-4 text-sm text-[color:var(--text-muted)]">
                    No staged actions were returned.
                  </p>
                )
              ) : null}
            </div>
          </div>
        </div>

        <div className="col-span-12 space-y-4 xl:col-span-4">
          <div className="panel p-5">
            <p className="kicker text-[color:var(--accent)]">Outbound Dispatch</p>
            <h3 className="mt-2 font-headline text-xl font-bold text-[color:var(--text-primary)]">Slack dispatch</h3>
            <p className="mt-2 text-sm text-[color:var(--text-muted)]">
              Preview, stage, or send founder-readable updates with clear delivery status.
            </p>
            <p className="mt-1 text-xs text-[color:var(--text-muted)]">
              Preview means no external send. Stage keeps the message queued. Send attempts external delivery.
            </p>
            {selectedSlackDigest ? (
              <div className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
                <p className="kicker">Founder digest preview</p>
                <FounderDigestSections
                  digestText={selectedSlackDigest}
                  emptyText="No digest preview available."
                />
              </div>
            ) : null}
          </div>

          <SlackActionPanel
            runId={selectedRun?.run_id ?? (selectedRunId || null)}
            communicationActions={selectedRun?.communication_actions ?? null}
          />

          <div className="panel p-5">
            <p className="kicker">OpenClaw visibility</p>
            <p className="mt-2 text-sm text-[color:var(--text-primary)]">
              {liveHandoffVerified
                ? "Live handoff has been verified in this session."
                : status?.simulation_only
                  ? "Execution currently defaults to simulation-safe orchestration."
                  : "Live handoff is available but not yet verified in this session."}
            </p>
            <p className="mt-2 text-xs text-[color:var(--text-muted)]">
              Technical runtime diagnostics are available in details below.
            </p>
          </div>
        </div>
      </section>

      <details className="surface-card p-4">
        <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
          More (technical and demo bootstrap)
        </summary>
        <div className="mt-3 space-y-3">
          {status ? (
            <div className="text-xs text-[color:var(--text-muted)]">
              <p>Checked at: {formatTimestamp(status.checked_at)}</p>
              <p>Health endpoint: {status.health_endpoint || "n/a"} ({status.health_status_code ?? "n/a"})</p>
              <p>Handoff endpoint reachable: {status.handoff_endpoint_reachable === null ? "unknown" : status.handoff_endpoint_reachable ? "true" : "false"}</p>
            </div>
          ) : null}
          <DemoReadinessPanel
            handoffVerifiedInSession={handoffVerifiedInSession}
            showStatusBlock={false}
            showBootstrapHelper
            onBootstrapComplete={onRefreshAll}
          />
        </div>
      </details>
    </section>
  );
}
