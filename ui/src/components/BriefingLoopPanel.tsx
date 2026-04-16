import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../services/api";
import type {
  BriefingActionItem,
  BriefingActionPriority,
  BriefingFocus,
  BriefingGenerateResponse,
  BriefingHistoryItem,
  BriefingRiskItem,
  BriefingType,
  TimelineUrgency,
} from "../types/api";
import { formatCurrency, humanize } from "../utils/format";
import { ErrorState } from "./ErrorState";
import { LoadingState } from "./LoadingState";
import { TonePill } from "./TonePill";

const BRIEFING_TYPE_OPTIONS: BriefingType[] = ["daily", "weekly", "monday", "delta"];
const BRIEFING_FOCUS_OPTIONS: BriefingFocus[] = ["founder", "cto", "ops"];

function formatTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function formatDate(value: string | null | undefined): string {
  if (!value) {
    return "No date";
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T00:00:00`);
    return Number.isNaN(parsed.getTime())
      ? value
      : parsed.toLocaleDateString(undefined, { dateStyle: "medium" });
  }
  return formatTimestamp(value);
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

function actionPriorityTone(priority: BriefingActionPriority): "success" | "warning" | "danger" {
  if (priority === "high") {
    return "danger";
  }
  if (priority === "low") {
    return "success";
  }
  return "warning";
}

function deltaTone(value: number | null | undefined): "success" | "warning" | "danger" | "neutral" {
  if (typeof value !== "number") {
    return "neutral";
  }
  if (value > 0) {
    return "danger";
  }
  if (value < 0) {
    return "success";
  }
  return "neutral";
}

function formatDelta(value: number | null | undefined): string {
  if (typeof value !== "number") {
    return "N/A";
  }
  if (value > 0) {
    return `+${value}`;
  }
  return `${value}`;
}

function renderActionItem(item: BriefingActionItem, key: string) {
  return (
    <li
      key={key}
      className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[color:var(--text-primary)]">{item.title}</p>
        <TonePill label={`${humanize(item.priority)} Priority`} tone={actionPriorityTone(item.priority)} kind="priority" />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {item.owner_lane ? (
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
            Owner {item.owner_lane}
          </span>
        ) : null}
        {item.due_date ? (
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
            Due {formatDate(item.due_date)}
          </span>
        ) : null}
        {item.linked_run_id ? (
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
            Run {item.linked_run_id}
          </span>
        ) : null}
      </div>
      {item.reason ? (
        <p className="mt-2 text-xs text-[color:var(--text-muted)]">{item.reason}</p>
      ) : null}
    </li>
  );
}

function renderRiskItem(item: BriefingRiskItem, key: string) {
  return (
    <li
      key={key}
      className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[color:var(--text-primary)]">{item.title}</p>
        <TonePill label={`${humanize(item.urgency)} Urgency`} tone={urgencyTone(item.urgency)} kind="risk" />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {item.date ? (
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
            {formatDate(item.date)}
          </span>
        ) : null}
        {typeof item.amount === "number" ? (
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
            {formatCurrency(item.amount, { detailed: true })}
          </span>
        ) : null}
        {item.customer_name ? (
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
            {item.customer_name}
          </span>
        ) : null}
        {item.linked_run_id ? (
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
            Run {item.linked_run_id}
          </span>
        ) : null}
      </div>
      {item.reason ? (
        <p className="mt-2 text-xs text-[color:var(--text-muted)]">{item.reason}</p>
      ) : null}
    </li>
  );
}

export function BriefingLoopPanel() {
  const [briefingType, setBriefingType] = useState<BriefingType>("weekly");
  const [focus, setFocus] = useState<BriefingFocus>("founder");
  const [compareToPrevious, setCompareToPrevious] = useState(true);
  const [llmPolish, setLlmPolish] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [briefing, setBriefing] = useState<BriefingGenerateResponse | null>(null);
  const [history, setHistory] = useState<BriefingHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const response = await api.getBriefingHistory(25);
      setHistory(response.items);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Failed to load briefing history.";
      setHistory([]);
      setHistoryError(message);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const runGenerate = useCallback(async (nextType?: BriefingType) => {
    const typeToUse = nextType ?? briefingType;
    if (nextType) {
      setBriefingType(nextType);
    }
    setLoading(true);
    setError(null);
    try {
      const response = await api.generateBriefing({
        briefing_type: typeToUse,
        focus,
        compare_to_previous: compareToPrevious,
        llm_polish: llmPolish,
      });
      setBriefing(response);
      await loadHistory();
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Failed to generate briefing.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [briefingType, compareToPrevious, focus, llmPolish, loadHistory]);

  const snapshotCards = useMemo(() => {
    if (!briefing) {
      return [];
    }
    return [
      {
        label: "Contracts",
        value: briefing.source_snapshot.contracts_total,
      },
      {
        label: "Grouped Issues",
        value: briefing.source_snapshot.grouped_issues_count,
      },
      {
        label: "Open Runs",
        value: briefing.source_snapshot.open_runs_count,
      },
      {
        label: "Escalations Due",
        value: briefing.source_snapshot.escalations_due_count,
      },
      {
        label: "Payment Risk Events",
        value: briefing.source_snapshot.payments_at_risk_count,
      },
      {
        label: "Payment Risk Value",
        value: formatCurrency(briefing.source_snapshot.payments_at_risk_value, { detailed: true }),
      },
    ];
  }, [briefing]);

  return (
    <section className="panel p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="kicker">Executive Loop</p>
          <h2 className="section-title mt-1">Briefing Loop</h2>
          <p className="section-note">
            Generate founder/CTO/ops briefs with findings, open actions, and clear change deltas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {briefing ? (
            <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
              Generated {formatTimestamp(briefing.generated_at)}
            </span>
          ) : null}
          {!historyLoading ? (
            <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
              History {history.length}
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {BRIEFING_TYPE_OPTIONS.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => {
                void runGenerate(type);
              }}
              disabled={loading}
              className={`interactive-card rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                briefingType === type
                  ? "border-[color:color-mix(in_srgb,var(--accent)_52%,var(--border))] bg-[color:var(--accent-soft)] text-[color:var(--text-primary)]"
                  : "border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]"
              } disabled:cursor-not-allowed disabled:opacity-60`}
            >
              {humanize(type)}
            </button>
          ))}
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <label className="text-xs text-[color:var(--text-muted)]">
            Focus
            <select
              value={focus}
              onChange={(event) => setFocus(event.target.value as BriefingFocus)}
              className="mt-1 w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-sm text-[color:var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[color:var(--focus-ring)]"
            >
              {BRIEFING_FOCUS_OPTIONS.map((item) => (
                <option key={item} value={item}>{humanize(item)}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-xs text-[color:var(--text-primary)]">
            <input
              type="checkbox"
              checked={compareToPrevious}
              onChange={(event) => setCompareToPrevious(event.target.checked)}
            />
            Compare to previous
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-xs text-[color:var(--text-primary)]">
            <input
              type="checkbox"
              checked={llmPolish}
              onChange={(event) => setLlmPolish(event.target.checked)}
            />
            LLM polish wording
          </label>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void runGenerate();
            }}
            disabled={loading}
            className="interactive-card rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_52%,var(--border))] bg-[color:var(--accent-soft)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Generating briefing..." : "Generate briefing"}
          </button>
          <button
            type="button"
            onClick={() => {
              void loadHistory();
            }}
            disabled={historyLoading}
            className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {historyLoading ? "Refreshing history..." : "Refresh history"}
          </button>
        </div>
      </div>

      <div className="mt-4">
        {loading ? <LoadingState rows={6} /> : null}
        {error ? (
          <ErrorState title="Briefing generation unavailable" message={error} onRetry={() => {
            void runGenerate();
          }} />
        ) : null}
      </div>

      {!loading && !error && briefing ? (
        <div className="mt-4 space-y-4">
          <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <TonePill label={humanize(briefing.briefing_type)} tone="warning" kind="priority" />
              <TonePill label={`${humanize(briefing.focus)} Focus`} tone="neutral" kind="execution" />
              <TonePill label={briefing.llm_enhanced ? "LLM Enhanced" : "Deterministic"} tone={briefing.llm_enhanced ? "success" : "neutral"} kind="execution" />
            </div>
            <h3 className="mt-2 text-lg font-semibold text-[color:var(--text-primary)]">{briefing.headline}</h3>
            <p className="mt-1 text-sm leading-6 text-[color:var(--text-muted)]">{briefing.summary}</p>
          </div>

          <div className="surface-card p-4">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
              Delta vs Previous
            </p>
            {briefing.compare_to_previous ? (
              <div className="mt-2 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                    Current {briefing.briefing_id}
                  </span>
                  {briefing.previous_briefing_id ? (
                    <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                      Previous {briefing.previous_briefing_id}
                    </span>
                  ) : (
                    <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-muted)]">
                      No previous briefing reference yet
                    </span>
                  )}
                  <TonePill
                    label={`${formatDelta(briefing.changed_risks_count)} Risk Events`}
                    tone={deltaTone(briefing.changed_risks_count)}
                    kind="risk"
                  />
                  <TonePill
                    label={`${formatDelta(briefing.changed_runs_count)} Open Runs`}
                    tone={deltaTone(briefing.changed_runs_count)}
                    kind="execution"
                  />
                </div>
                <p className="text-sm text-[color:var(--text-primary)]">
                  {briefing.delta_summary || "Delta summary unavailable for this run."}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-[color:var(--text-muted)]">
                Compare-to-previous was disabled for this generation.
              </p>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {snapshotCards.map((card) => (
              <div
                key={card.label}
                className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
              >
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  {card.label}
                </p>
                <p className="mt-1 text-lg font-semibold text-[color:var(--text-primary)]">{card.value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="surface-card p-4">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Top Findings
              </p>
              {briefing.top_findings.length ? (
                <ul className="mt-2 space-y-1">
                  {briefing.top_findings.map((item, index) => (
                    <li key={`finding-${index}`} className="text-sm text-[color:var(--text-primary)]">• {item}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-[color:var(--text-muted)]">No top findings returned.</p>
              )}
            </div>

            <div className="surface-card p-4">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                What Changed
              </p>
              {briefing.what_changed.length ? (
                <ul className="mt-2 space-y-1">
                  {briefing.what_changed.map((item, index) => (
                    <li key={`changed-${index}`} className="text-sm text-[color:var(--text-primary)]">• {item}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-[color:var(--text-muted)]">No change summary returned.</p>
              )}
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="surface-card p-4">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Open Actions
              </p>
              {briefing.open_actions.length ? (
                <ul className="mt-2 space-y-2">
                  {briefing.open_actions.map((item, index) => renderActionItem(item, `action-${index}`))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-[color:var(--text-muted)]">No open actions returned.</p>
              )}
            </div>

            <div className="surface-card p-4">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Upcoming Risks
              </p>
              {briefing.upcoming_risks.length ? (
                <ul className="mt-2 space-y-2">
                  {briefing.upcoming_risks.map((item, index) => renderRiskItem(item, `risk-${index}`))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-[color:var(--text-muted)]">No upcoming risks returned.</p>
              )}
            </div>
          </div>

          <div className="surface-card p-4">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
              Recommended Moves
            </p>
            {briefing.recommended_moves.length ? (
              <ul className="mt-2 space-y-1">
                {briefing.recommended_moves.map((item, index) => (
                  <li key={`move-${index}`} className="text-sm text-[color:var(--text-primary)]">• {item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-[color:var(--text-muted)]">No recommended moves returned.</p>
            )}
          </div>
        </div>
      ) : null}

      <div className="mt-4 surface-card p-4">
        <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
          Briefing History
        </p>
        <p className="mt-1 text-xs text-[color:var(--text-muted)]">
          Persistent briefing artifacts for leadership context and deterministic comparison.
        </p>

        {historyLoading ? <LoadingState rows={4} compact /> : null}
        {historyError ? (
          <div className="mt-2">
            <ErrorState
              title="Briefing history unavailable"
              message={historyError}
              onRetry={() => {
                void loadHistory();
              }}
            />
          </div>
        ) : null}
        {!historyLoading && !historyError && history.length === 0 ? (
          <p className="mt-2 text-sm text-[color:var(--text-muted)]">
            No prior briefings yet. Generate the first briefing to initialize history.
          </p>
        ) : null}

        {!historyLoading && !historyError && history.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {history.slice(0, 8).map((item) => {
              const isCurrent = briefing?.briefing_id === item.briefing_id;
              return (
                <li
                  key={item.briefing_id}
                  className={`rounded-lg border px-3 py-2 ${
                    isCurrent
                      ? "border-[color:color-mix(in_srgb,var(--accent)_52%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_14%,var(--surface))]"
                      : "border-[color:var(--border)] bg-[color:var(--surface)]"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <TonePill label={humanize(item.briefing_type)} tone="warning" kind="priority" />
                    <TonePill label={`${humanize(item.focus)} Focus`} tone="neutral" kind="execution" />
                    {isCurrent ? (
                      <TonePill label="Current Briefing" tone="success" kind="execution" />
                    ) : null}
                  </div>
                  <p className="mt-2 text-sm font-semibold text-[color:var(--text-primary)]">{item.headline}</p>
                  <p className="mt-1 text-xs text-[color:var(--text-muted)]">{item.summary}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                      {item.briefing_id}
                    </span>
                    <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                      {formatTimestamp(item.created_at)}
                    </span>
                    <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                      Open runs {item.source_snapshot.open_runs_count}
                    </span>
                    <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                      Risk events {item.source_snapshot.payments_at_risk_count}
                    </span>
                    <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                      Escalations {item.source_snapshot.escalations_due_count}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
