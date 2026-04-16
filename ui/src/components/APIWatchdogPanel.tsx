import type {
  APIWatchdogOverviewResponse,
  WatchdogDataShapeObservation,
  WatchdogEndpointType,
  WatchdogSystem,
} from "../types/api";
import { humanize } from "../utils/format";
import { ErrorState } from "./ErrorState";
import { LoadingState } from "./LoadingState";
import { TonePill } from "./TonePill";

interface APIWatchdogPanelProps {
  overview: APIWatchdogOverviewResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

function formatTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function endpointTypeTone(type: WatchdogEndpointType): "success" | "warning" | "danger" | "neutral" {
  if (type === "write") {
    return "danger";
  }
  if (type === "simulation") {
    return "warning";
  }
  if (type === "optional") {
    return "neutral";
  }
  return "success";
}

function systemTone(system: WatchdogSystem): "success" | "warning" | "danger" | "neutral" {
  if (system === "justpaid") {
    return "neutral";
  }
  if (system === "openclaw") {
    return "warning";
  }
  return "success";
}

function shapeTone(item: WatchdogDataShapeObservation): "success" | "warning" | "danger" {
  if (item.missing_ratio >= 0.5) {
    return "danger";
  }
  if (item.missing_ratio > 0) {
    return "warning";
  }
  return "success";
}

export function APIWatchdogPanel({
  overview,
  loading,
  error,
  onRetry,
}: APIWatchdogPanelProps) {
  return (
    <section className="panel p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="kicker">CTO Oversight</p>
          <h2 className="section-title mt-1">API Watchdog</h2>
          <p className="section-note">
            Integration posture, schema quality, and automation confidence/caution areas for technical review.
          </p>
        </div>
        {overview ? (
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
            Refreshed {formatTimestamp(overview.generated_at)}
          </span>
        ) : null}
      </div>

      <div className="mt-4">
        {loading ? <LoadingState rows={6} /> : null}
        {error ? (
          <ErrorState title="API watchdog unavailable" message={error} onRetry={onRetry} />
        ) : null}
      </div>

      {!loading && !error && overview ? (
        <div className="mt-4 space-y-4">
          <div className="surface-card p-4">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
              Endpoints Currently Used
            </p>
            {overview.integration_endpoints.length ? (
              <ul className="mt-2 space-y-2">
                {overview.integration_endpoints.map((endpoint) => (
                  <li
                    key={`${endpoint.system}:${endpoint.method}:${endpoint.path}`}
                    className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <TonePill label={endpoint.system} tone={systemTone(endpoint.system)} kind="execution" />
                      <TonePill label={endpoint.endpoint_type} tone={endpointTypeTone(endpoint.endpoint_type)} kind="priority" />
                      <span className="text-xs font-semibold text-[color:var(--text-primary)]">{endpoint.method}</span>
                      <code className="rounded bg-[color:var(--surface-elevated)] px-1.5 py-0.5 text-xs text-[color:var(--text-primary)]">
                        {endpoint.path}
                      </code>
                    </div>
                    <p className="mt-1 text-xs text-[color:var(--text-muted)]">{endpoint.purpose}</p>
                    {endpoint.notes ? (
                      <p className="mt-1 text-xs text-[color:var(--text-muted)]">{endpoint.notes}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-[color:var(--text-muted)]">No endpoint usage information returned.</p>
            )}
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="surface-card p-4">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Object Families In Use
              </p>
              {overview.object_families.length ? (
                <ul className="mt-2 space-y-2">
                  {overview.object_families.map((family) => (
                    <li
                      key={family.family}
                      className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-[color:var(--text-primary)]">{humanize(family.family)}</p>
                        <TonePill
                          label={family.in_use ? "In Use" : "Not In Use"}
                          tone={family.in_use ? "success" : "warning"}
                          kind="execution"
                        />
                      </div>
                      <p className="mt-1 text-xs text-[color:var(--text-muted)]">{family.usage_scope}</p>
                      {family.key_fields.length ? (
                        <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                          Key fields: {family.key_fields.join(", ")}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-[color:var(--text-muted)]">No object family map available.</p>
              )}
            </div>

            <div className="surface-card p-4">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Automation Confidence / Caution
              </p>
              <div className="mt-2 space-y-2">
                <div>
                  <p className="text-xs font-semibold text-[color:var(--text-primary)]">Confidence Areas</p>
                  {overview.automation_confidence_areas.length ? (
                    <ul className="mt-1 space-y-1">
                      {overview.automation_confidence_areas.map((item, index) => (
                        <li key={`confidence-${index}`} className="text-xs text-[color:var(--text-muted)]">• {item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-xs text-[color:var(--text-muted)]">No confidence areas provided.</p>
                  )}
                </div>
                <div>
                  <p className="text-xs font-semibold text-[color:var(--text-primary)]">Caution Areas</p>
                  {overview.automation_caution_areas.length ? (
                    <ul className="mt-1 space-y-1">
                      {overview.automation_caution_areas.map((item, index) => (
                        <li key={`caution-${index}`} className="text-xs text-[color:var(--text-muted)]">• {item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-xs text-[color:var(--text-muted)]">No caution areas provided.</p>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="surface-card p-4">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Technical Observations
              </p>
              {overview.api_coverage_observations.length ? (
                <ul className="mt-2 space-y-1">
                  {overview.api_coverage_observations.map((line, index) => (
                    <li key={`coverage-${index}`} className="text-xs text-[color:var(--text-muted)]">• {line}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-[color:var(--text-muted)]">No coverage observations available.</p>
              )}
              {overview.pagination_webhook_error_awareness.length ? (
                <>
                  <p className="mt-3 text-xs font-semibold text-[color:var(--text-primary)]">
                    Pagination / Webhook / Error Awareness
                  </p>
                  <ul className="mt-1 space-y-1">
                    {overview.pagination_webhook_error_awareness.map((line, index) => (
                      <li key={`awareness-${index}`} className="text-xs text-[color:var(--text-muted)]">• {line}</li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>

            <div className="surface-card p-4">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Data Shape Observations
              </p>
              {overview.data_shape_observations.length ? (
                <ul className="mt-2 space-y-2">
                  {overview.data_shape_observations.slice(0, 10).map((item) => (
                    <li
                      key={`${item.object_family}:${item.field}`}
                      className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[color:var(--text-primary)]">
                          {item.object_family}.{item.field}
                        </p>
                        <TonePill
                          label={`${Math.round(item.missing_ratio * 100)}% missing`}
                          tone={shapeTone(item)}
                          kind="risk"
                        />
                      </div>
                      <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                        {item.missing_count}/{item.total_count} missing. {item.observation}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-[color:var(--text-muted)]">No data shape observations available.</p>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
