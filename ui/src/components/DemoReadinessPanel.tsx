import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../services/api";
import type {
  DemoBootstrapStateResponse,
  OpenClawStatusResponse,
} from "../types/api";
import { ErrorState } from "./ErrorState";
import { LoadingState } from "./LoadingState";
import { TonePill } from "./TonePill";

interface DemoReadinessPanelProps {
  handoffVerifiedInSession: boolean;
  onBootstrapComplete?: () => void;
  showStatusBlock?: boolean;
  showBootstrapHelper?: boolean;
}

function formatTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function sanitizeStatusNote(note: string): string {
  if (note.includes("OPENCLAW_GATEWAY_TOKEN")) {
    return "Gateway auth is not configured, so live handoff remains unavailable.";
  }
  if (note.includes("handoff_verified remains false")) {
    return "Live handoff is marked verified only after an accepted non-simulation trigger.";
  }
  return note;
}

export function DemoReadinessPanel({
  handoffVerifiedInSession,
  onBootstrapComplete,
  showStatusBlock = true,
  showBootstrapHelper = true,
}: DemoReadinessPanelProps) {
  const [status, setStatus] = useState<OpenClawStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [bootstrapResult, setBootstrapResult] = useState<DemoBootstrapStateResponse | null>(null);
  const [bootstrapLoading, setBootstrapLoading] = useState(false);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const response = await api.getOpenClawStatus();
      setStatus(response);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load OpenClaw status.";
      setStatus(null);
      setStatusError(message);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    if (showStatusBlock) {
      void loadStatus();
    }
  }, [loadStatus, showStatusBlock]);

  const runBootstrap = useCallback(async () => {
    setBootstrapLoading(true);
    setBootstrapError(null);
    try {
      const response = await api.bootstrapDemoState({
        reset_existing: true,
        include_timeline_preview: true,
      });
      setBootstrapResult(response);
      if (showStatusBlock) {
        await loadStatus();
      }
      onBootstrapComplete?.();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to bootstrap demo state.";
      setBootstrapError(message);
    } finally {
      setBootstrapLoading(false);
    }
  }, [loadStatus, onBootstrapComplete]);

  const runtimeTone = status?.runtime_connected
    ? status.runtime_ready
      ? "success"
      : "warning"
    : "danger";

  const runtimeLabel = status?.runtime_connected
    ? status.runtime_ready
      ? "Connected"
      : "Connected (degraded)"
    : "Not connected";

  const handoffVerified = handoffVerifiedInSession || status?.handoff_verified === true;
  const handoffMode = useMemo(() => {
    if (!status) {
      return {
        label: "Status pending",
        tone: "neutral" as const,
      };
    }
    if (handoffVerified) {
      return {
        label: "Live handoff verified",
        tone: "success" as const,
      };
    }
    if (status.simulation_only) {
      return {
        label: "Simulation-first mode",
        tone: "neutral" as const,
      };
    }
    return {
      label: "Live handoff available (unverified)",
      tone: "warning" as const,
    };
  }, [handoffVerified, status]);

  const founderNotes = (status?.notes ?? []).slice(0, 2).map(sanitizeStatusNote);

  return (
    <section className="panel p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="kicker">Demo Readiness</p>
          <h2 className="section-title mt-1">OpenClaw + Bootstrap State</h2>
          <p className="section-note">
            Founder-safe runtime truth and demo-state helper controls for live walkthrough setup.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void loadStatus();
          }}
          disabled={statusLoading}
          className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {statusLoading ? "Refreshing..." : "Refresh status"}
        </button>
      </div>

      <div className={`mt-4 grid gap-4 ${showStatusBlock && showBootstrapHelper ? "xl:grid-cols-2" : ""}`}>
        {showStatusBlock ? (
          <div className="surface-card p-4">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
            OpenClaw Runtime Status
          </p>

          {statusLoading && !status ? <LoadingState rows={4} compact /> : null}
          {statusError ? (
            <div className="mt-2">
              <ErrorState title="OpenClaw status unavailable" message={statusError} onRetry={() => {
                void loadStatus();
              }} />
            </div>
          ) : null}

          {status ? (
            <div className="mt-2 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <TonePill label={`Runtime ${runtimeLabel}`} tone={runtimeTone} kind="execution" />
                <TonePill label={handoffMode.label} tone={handoffMode.tone} kind="execution" />
                <TonePill
                  label={status.simulation_only ? "Simulation output active" : "Live handoff can be attempted"}
                  tone={status.simulation_only ? "neutral" : "warning"}
                  kind="priority"
                />
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                  <p className="text-xs text-[color:var(--text-muted)]">Runtime readiness</p>
                  <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">
                    {status.runtime_ready ? "Ready" : "Needs attention"}
                  </p>
                </div>
                <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                  <p className="text-xs text-[color:var(--text-muted)]">Configured model</p>
                  <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">
                    {status.configured_model || "Not reported"}
                  </p>
                </div>
              </div>

              {founderNotes.length ? (
                <ul className="space-y-1">
                  {founderNotes.map((note, index) => (
                    <li key={`status-note-${index}`} className="text-xs text-[color:var(--text-muted)]">• {note}</li>
                  ))}
                </ul>
              ) : null}

              <details className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] p-3">
                <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
                  View technical status details
                </summary>
                <div className="mt-2 space-y-1 text-xs text-[color:var(--text-muted)]">
                  <p>Checked at: {formatTimestamp(status.checked_at)}</p>
                  <p>Base URL: {status.base_url}</p>
                  <p>Auth configured: {status.auth_configured ? "true" : "false"}</p>
                  <p>Health endpoint: {status.health_endpoint || "n/a"} ({status.health_status_code ?? "n/a"})</p>
                  <p>Handoff endpoint: {status.handoff_endpoint}</p>
                  <p>Handoff endpoint reachable: {status.handoff_endpoint_reachable === null ? "unknown" : status.handoff_endpoint_reachable ? "true" : "false"}</p>
                  {status.notes.length ? (
                    <ul className="mt-1 space-y-1">
                      {status.notes.map((note, index) => (
                        <li key={`raw-status-note-${index}`}>• {note}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </details>
            </div>
          ) : null}
          </div>
        ) : null}

        {showBootstrapHelper ? (
          <div className="surface-card p-4">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
            Demo Bootstrap Helper
          </p>
          <p className="mt-2 text-sm text-[color:var(--text-primary)]">
            Rebuild demo runs, briefing history, and timeline pressure in this non-production environment.
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void runBootstrap();
              }}
              disabled={bootstrapLoading}
              className="interactive-card rounded-lg border border-[color:color-mix(in_srgb,var(--warning)_48%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_14%,var(--surface))] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {bootstrapLoading ? "Bootstrapping..." : "Rebuild demo state"}
            </button>
            <span className="text-xs text-[color:var(--text-muted)]">
              Resets in-memory demo artifacts.
            </span>
          </div>

          {bootstrapError ? (
            <div className="mt-3">
              <ErrorState title="Demo bootstrap failed" message={bootstrapError} />
            </div>
          ) : null}

          {bootstrapResult ? (
            <div className="mt-3 space-y-2">
              <p className="text-xs text-[color:var(--text-muted)]">
                Updated {formatTimestamp(bootstrapResult.generated_at)}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                  <p className="text-xs text-[color:var(--text-muted)]">Runs created</p>
                  <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">{bootstrapResult.created_runs.length}</p>
                </div>
                <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                  <p className="text-xs text-[color:var(--text-muted)]">Briefings created</p>
                  <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">{bootstrapResult.created_briefings.length}</p>
                </div>
                <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                  <p className="text-xs text-[color:var(--text-muted)]">Open runs after bootstrap</p>
                  <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">{bootstrapResult.post_state.open_runs}</p>
                </div>
                <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                  <p className="text-xs text-[color:var(--text-muted)]">Briefing history total</p>
                  <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">{bootstrapResult.post_state.briefing_history_total}</p>
                </div>
              </div>

              {bootstrapResult.post_state.timeline ? (
                <p className="text-xs text-[color:var(--text-muted)]">
                  Timeline: {bootstrapResult.post_state.timeline.follow_ups_scheduled} follow-ups, {bootstrapResult.post_state.timeline.escalations_due} escalations, {bootstrapResult.post_state.timeline.timeline_items} total events.
                </p>
              ) : null}

              <details className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] p-3">
                <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
                  View bootstrap details
                </summary>
                <div className="mt-2 space-y-2 text-xs text-[color:var(--text-muted)]">
                  {bootstrapResult.created_bulk_run_id ? (
                    <p>Bulk run created: {bootstrapResult.created_bulk_run_id}</p>
                  ) : null}
                  {bootstrapResult.notes.length ? (
                    <ul className="space-y-1">
                      {bootstrapResult.notes.map((note, index) => (
                        <li key={`bootstrap-note-${index}`}>• {note}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </details>
            </div>
          ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
