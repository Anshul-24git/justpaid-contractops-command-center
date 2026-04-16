import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "../services/api";
import type {
  AgentCommunicationAction,
  AgentFollowUp,
  AgentPlanResponse,
  AgentRunListItem,
  AgentRunStatus,
  ContractDetail,
  GroupedIssue,
} from "../types/api";
import { humanize } from "../utils/format";
import { ErrorState } from "./ErrorState";
import { LoadingState } from "./LoadingState";
import { TonePill } from "./TonePill";

interface GuidedAgentPanelProps {
  contracts: ContractDetail[];
  groupedIssues: GroupedIssue[];
  defaultContractId: string;
  onPlanReady?: (plan: AgentPlanResponse) => void;
  onMoveToExecution?: () => void;
}

function formatTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function formatDate(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    const parsed = new Date(`${value}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString(undefined, { dateStyle: "medium" });
    }
  }
  return formatTimestamp(value);
}

function formatCompactId(value: string): string {
  if (value.length <= 14) {
    return value;
  }
  return `${value.slice(0, 8)}…${value.slice(-4)}`;
}

function runStatusTone(status: AgentRunStatus): "success" | "warning" | "danger" | "neutral" {
  if (status === "resolved") {
    return "success";
  }
  if (status === "escalation_pending") {
    return "danger";
  }
  if (status === "planned") {
    return "neutral";
  }
  return "warning";
}

function channelLabel(channel: string): string {
  if (channel === "slack_internal") {
    return "Slack draft";
  }
  if (channel === "email_internal") {
    return "Email draft";
  }
  if (channel === "email_customer") {
    return "Customer update draft";
  }
  return humanize(channel);
}

function renderCommunicationCard(item: AgentCommunicationAction, key: string) {
  return (
    <li
      key={key}
      className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[color:var(--text-primary)]">{channelLabel(item.channel)}</p>
        <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--text-primary)]">
          {humanize(item.urgency)} urgency
        </span>
      </div>
      <p className="mt-1 text-xs text-[color:var(--text-muted)]">
        {item.purpose || item.message_goal || "Purpose not provided."}
      </p>
      {item.subject ? (
        <p className="mt-1 text-xs text-[color:var(--text-muted)]">Subject: {item.subject}</p>
      ) : null}
      <p className="mt-2 whitespace-pre-wrap text-sm text-[color:var(--text-primary)]">{item.draft}</p>
    </li>
  );
}

function renderFollowUpItem(item: AgentFollowUp, key: string) {
  return (
    <li
      key={key}
      className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-3"
    >
      <p className="text-sm font-semibold text-[color:var(--text-primary)]">
        Follow up by {formatDate(item.next_follow_up_date)}
      </p>
      <p className="mt-1 text-xs text-[color:var(--text-muted)]">
        Owner {item.owner_lane} via {humanize(item.follow_up_channel)}. Trigger: {humanize(item.trigger)}.
      </p>
      <p className="mt-1 text-xs text-[color:var(--text-muted)]">
        Escalate by {formatDate(item.escalation_if_unresolved_by)} if unresolved.
      </p>
    </li>
  );
}

export function GuidedAgentPanel({
  contracts,
  groupedIssues,
  defaultContractId,
  onPlanReady,
  onMoveToExecution,
}: GuidedAgentPanelProps) {
  const [instruction, setInstruction] = useState("");
  const [transcriptText, setTranscriptText] = useState("");
  const [contractId, setContractId] = useState(defaultContractId);
  const [issueCode, setIssueCode] = useState("");

  const [runs, setRuns] = useState<AgentRunListItem[]>([]);
  const [runsLoading, setRunsLoading] = useState(true);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  const [activePlan, setActivePlan] = useState<AgentPlanResponse | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  useEffect(() => {
    if (defaultContractId && !contractId) {
      setContractId(defaultContractId);
    }
  }, [contractId, defaultContractId]);

  const loadRuns = useCallback(async () => {
    setRunsLoading(true);
    setRunsError(null);
    try {
      const response = await api.getAgentRuns();
      setRuns(response.items);
      const latestRunId = response.items[0]?.run_id ?? null;
      setSelectedRunId((previous) => previous ?? latestRunId);
      if (!activePlan && latestRunId) {
        const run = await api.getAgentRun(latestRunId);
        setActivePlan(run);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load recent runs.";
      setRuns([]);
      setRunsError(message);
    } finally {
      setRunsLoading(false);
    }
  }, [activePlan]);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  const loadRun = useCallback(async (runId: string) => {
    setPlanLoading(true);
    setPlanError(null);
    setSelectedRunId(runId);
    try {
      const response = await api.getAgentRun(runId);
      setActivePlan(response);
      onPlanReady?.(response);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load selected run.";
      setPlanError(message);
    } finally {
      setPlanLoading(false);
    }
  }, [onPlanReady]);

  const onSubmitPlan = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedInstruction = instruction.trim();
    if (!normalizedInstruction) {
      setPlanError("Instruction is required.");
      return;
    }

    const selectedIssue = groupedIssues.find((item) => item.issue_code === issueCode);

    setPlanLoading(true);
    setPlanError(null);
    try {
      const response = await api.createAgentPlan({
        instruction: normalizedInstruction,
        transcript_text: transcriptText.trim() || undefined,
        contract_id: contractId || undefined,
        contract_ids: contractId ? [contractId] : undefined,
        issue_code: issueCode || undefined,
        grouped_issue_label: selectedIssue?.label,
      });
      setActivePlan(response);
      setSelectedRunId(response.run_id);
      onPlanReady?.(response);
      await loadRuns();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to generate plan.";
      setPlanError(message);
    } finally {
      setPlanLoading(false);
    }
  }, [contractId, groupedIssues, instruction, issueCode, loadRuns, onPlanReady, transcriptText]);

  const contractsInScope = activePlan?.contracts_in_scope ?? [];
  const tasks = activePlan?.tasks ?? [];
  const communicationCards = activePlan?.communication_actions ?? [];
  const followUps = activePlan?.follow_up ?? [];
  const openClawPlan = activePlan?.openclaw_plan ?? null;
  const slackDraft = communicationCards.find((item) => item.channel === "slack_internal") ?? null;
  const nextEscalation = followUps
    .map((item) => item.escalation_if_unresolved_by)
    .sort()[0];

  const issueOptions = useMemo(
    () => groupedIssues.map((issue) => ({ code: issue.issue_code, label: issue.label })),
    [groupedIssues],
  );

  return (
    <section className="space-y-6">
      <form onSubmit={onSubmitPlan} className="panel-strong p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="kicker text-[color:var(--accent)]">Agent Command Console</p>
          <button
            type="button"
            onClick={() => {
              void loadRuns();
            }}
            disabled={runsLoading}
            className="interactive-card rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-1 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {runsLoading ? "Refreshing..." : "Refresh Runs"}
          </button>
        </div>
        <h3 className="mt-3 font-headline text-3xl font-bold text-[color:var(--text-primary)]">
          Give one instruction. Get one execution-ready brief.
        </h3>
        <p className="mt-2 max-w-3xl text-sm text-[color:var(--text-muted)]">
          The agent will return what it understood, what it recommends, what it will communicate, and what it will follow up.
        </p>

        <textarea
          value={instruction}
          onChange={(event) => setInstruction(event.target.value)}
          placeholder="Example: Resolve payment-delay risk for high-value contracts and prepare internal + customer updates with escalation checkpoints."
          className="mt-4 min-h-[180px] w-full rounded-xl border border-[color:color-mix(in_srgb,var(--border)_45%,transparent)] bg-[color:var(--surface)] px-4 py-3 text-lg font-medium leading-relaxed text-[color:var(--text-primary)] placeholder:text-[color:color-mix(in_srgb,var(--text-muted)_38%,transparent)] focus:outline-none focus:ring-2 focus:ring-[color:var(--focus-ring)]"
        />

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-muted)]">
            Context Active
          </span>
          <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-muted)]">
            Guided Scope
          </span>
          {activePlan ? (
            <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
              Current run {activePlan.run_id}
            </span>
          ) : null}
        </div>

        <details className="mt-4 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] p-3">
          <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.14em] text-[color:var(--text-primary)]">
            Optional context
          </summary>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <label className="text-xs text-[color:var(--text-muted)]">
              Contract
              <select
                value={contractId}
                onChange={(event) => setContractId(event.target.value)}
                className="mt-1 w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-sm text-[color:var(--text-primary)]"
              >
                <option value="">No contract selected</option>
                {contracts.map((contract) => (
                  <option key={contract.uuid ?? contract.title ?? "contract"} value={contract.uuid ?? ""}>
                    {contract.customer_name || contract.title || contract.uuid}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs text-[color:var(--text-muted)]">
              Grouped issue
              <select
                value={issueCode}
                onChange={(event) => setIssueCode(event.target.value)}
                className="mt-1 w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-sm text-[color:var(--text-primary)]"
              >
                <option value="">No issue selected</option>
                {issueOptions.map((issue) => (
                  <option key={issue.code} value={issue.code}>{issue.label}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="mt-3 block text-xs text-[color:var(--text-muted)]">
            Optional transcript
            <textarea
              value={transcriptText}
              onChange={(event) => setTranscriptText(event.target.value)}
              placeholder="Paste transcript notes if helpful."
              className="mt-1 min-h-[90px] w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-sm text-[color:var(--text-primary)]"
            />
          </label>
        </details>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={planLoading}
            className="interactive-card rounded-md border border-[color:color-mix(in_srgb,var(--accent)_46%,var(--border))] bg-[color:var(--surface-highest)] px-5 py-2 text-[0.68rem] font-bold uppercase tracking-[0.16em] text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {planLoading ? "Generating..." : "Generate Strategy Brief"}
          </button>
          {runs.length ? (
            <button
              type="button"
              onClick={() => {
                const latestRunId = runs[0]?.run_id;
                if (latestRunId) {
                  void loadRun(latestRunId);
                }
              }}
              disabled={planLoading}
              className="interactive-card rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-4 py-2 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              Load latest run
            </button>
          ) : null}
        </div>
      </form>

      {planError ? (
        <ErrorState title="Agent plan unavailable" message={planError} />
      ) : null}

      {runsError ? (
        <ErrorState title="Runs unavailable" message={runsError} onRetry={() => {
          void loadRuns();
        }} />
      ) : null}

      <section className="grid grid-cols-12 gap-5">
        <div className="col-span-12 space-y-4 xl:col-span-7">
          <div className="panel p-5 sm:p-6">
            <p className="kicker text-[color:var(--accent)]">Strategy Brief</p>
            {planLoading && !activePlan ? (
              <div className="mt-3">
                <LoadingState rows={4} />
              </div>
            ) : activePlan ? (
              <>
                <h4 className="mt-2 font-headline text-2xl font-bold text-[color:var(--text-primary)]">{activePlan.goal}</h4>
                <p className="mt-2 text-sm leading-relaxed text-[color:var(--text-muted)]">{activePlan.summary}</p>
                <p className="mt-2 text-xs text-[color:var(--text-muted)]">{activePlan.status_reason}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <TonePill label={humanize(activePlan.status)} tone={runStatusTone(activePlan.status)} kind="execution" />
                  <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                    Contracts {contractsInScope.length}
                  </span>
                  <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                    Updated {formatTimestamp(activePlan.updated_at)}
                  </span>
                </div>
                <ol className="mt-4 space-y-2">
                  {tasks.slice(0, 4).map((task, index) => (
                    <li key={task.task_id} className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                      <p className="text-sm font-semibold text-[color:var(--text-primary)]">
                        {index + 1}. {task.title}
                      </p>
                      <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                        Owner {task.owner_lane} · {task.rationale}
                      </p>
                    </li>
                  ))}
                  {!tasks.length ? (
                    <li className="text-sm text-[color:var(--text-muted)]">No tasks were returned for this run.</li>
                  ) : null}
                </ol>
              </>
            ) : (
              <p className="mt-2 text-sm text-[color:var(--text-muted)]">
                Generate a brief to view recommendations, communication drafts, and follow-up schedule.
              </p>
            )}
          </div>

          <div className="panel p-5">
            <p className="kicker">What I recommend</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {(tasks.length ? tasks.slice(0, 4).map((task) => ({
                id: task.task_id,
                title: task.title,
                detail: task.rationale,
              })) : groupedIssues.slice(0, 4).map((issue) => ({
                id: issue.issue_code,
                title: issue.label,
                detail: `${issue.count} contracts impacted in current scope.`,
              }))).map((item) => (
                <div
                  key={item.id}
                  className="surface-card p-4"
                >
                  <p className="text-sm font-semibold text-[color:var(--text-primary)]">{item.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[color:var(--text-muted)]">{item.detail}</p>
                </div>
              ))}
              {!tasks.length && !groupedIssues.length ? (
                <p className="text-sm text-[color:var(--text-muted)]">No recommendations available yet.</p>
              ) : null}
            </div>
          </div>
        </div>

        <div className="col-span-12 space-y-4 xl:col-span-5">
          <div className="panel p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="kicker">Run Ledger</p>
              {activePlan ? (
                <TonePill
                  label={humanize(activePlan.status)}
                  tone={runStatusTone(activePlan.status)}
                  kind="execution"
                />
              ) : null}
            </div>
            {runsLoading ? <div className="mt-2"><LoadingState rows={2} compact /></div> : null}
            <label className="mt-3 block text-xs text-[color:var(--text-muted)]">
              Selected run
              <select
                value={selectedRunId ?? ""}
                onChange={(event) => {
                  const value = event.target.value;
                  setSelectedRunId(value);
                  if (value) {
                    void loadRun(value);
                  }
                }}
                className="mt-1 w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-sm text-[color:var(--text-primary)]"
              >
                <option value="">No run selected</option>
                {runs.slice(0, 10).map((run) => (
                  <option key={run.run_id} value={run.run_id}>
                    {humanize(run.status)} · {formatCompactId(run.run_id)}
                  </option>
                ))}
              </select>
            </label>
            {!runsLoading ? (
              <p className="mt-1 text-xs text-[color:var(--text-muted)]">{runs.length} open runs</p>
            ) : null}
            {activePlan ? (
              <div className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] p-3">
                <p className="text-sm font-semibold text-[color:var(--text-primary)]">{activePlan.goal}</p>
                <p className="mt-1 text-xs text-[color:var(--text-muted)]">{activePlan.status_reason}</p>
              </div>
            ) : null}
          </div>

          <div className="panel p-5">
            <p className="kicker">Prepared communications</p>
            {communicationCards.length ? (
              <ul className="mt-3 space-y-2">
                {communicationCards.slice(0, 3).map((item, index) => renderCommunicationCard(item, `${item.channel}-${index}`))}
              </ul>
            ) : slackDraft ? (
              <div className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] p-3">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">Slack draft</p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-[color:var(--text-primary)]">{slackDraft.draft}</p>
              </div>
            ) : (
              <p className="mt-3 text-sm text-[color:var(--text-muted)]">
                Communication drafts appear here after a run is generated.
              </p>
            )}
          </div>

          <div className="panel p-5">
            <p className="kicker">Follow-through</p>
            <p className="mt-2 text-sm text-[color:var(--text-primary)]">
              {followUps.length ? `${followUps.length} follow-up checkpoints prepared.` : "No follow-up schedule returned yet."}
            </p>
            <p className="mt-1 text-xs text-[color:var(--text-muted)]">
              Next escalation: {nextEscalation ? formatDate(nextEscalation) : "Not scheduled"}
            </p>
            {openClawPlan ? (
              <div className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] p-3 text-xs text-[color:var(--text-muted)]">
                <p>OpenClaw action: {openClawPlan.action_type}</p>
                <p>Owner lane: {openClawPlan.owner_lane}</p>
                <p>Approval required: {openClawPlan.approval_required ? "Yes" : "No"}</p>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => onMoveToExecution?.()}
            className="interactive-card w-full rounded-xl border border-[color:color-mix(in_srgb,var(--accent)_48%,var(--border))] bg-gradient-to-r from-[color:var(--accent)] to-[color:var(--accent-strong)] px-4 py-4 text-xs font-black uppercase tracking-[0.2em] text-[color:#1000a9]"
          >
            Proceed to Execution
          </button>
        </div>
      </section>

      {runs.length ? (
        <section className="panel p-4">
          <p className="kicker">Recent runs</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {runs.slice(0, 6).map((run) => (
              <button
                key={run.run_id}
                type="button"
                onClick={() => {
                  void loadRun(run.run_id);
                }}
                className={`interactive-card rounded-full border px-3 py-1 text-xs font-semibold ${
                  selectedRunId === run.run_id
                    ? "border-[color:color-mix(in_srgb,var(--accent)_52%,var(--border))] bg-[color:var(--accent-soft)] text-[color:var(--text-primary)]"
                    : "border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]"
                }`}
                title={run.status_reason}
              >
                {humanize(run.status)} · {formatCompactId(run.run_id)}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {activePlan ? (
        <details className="surface-card p-4">
          <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
            More plan details
          </summary>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <div className="surface-card p-3">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Full communication package
              </p>
              {communicationCards.length ? (
                <ul className="mt-2 space-y-2">
                  {communicationCards.map((item, index) => renderCommunicationCard(item, `${item.channel}-${index}`))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-[color:var(--text-muted)]">No communication drafts were returned.</p>
              )}
            </div>

            <div className="surface-card p-3">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Follow-up + OpenClaw
              </p>
              {followUps.length ? (
                <ul className="mt-2 space-y-2">
                  {followUps.slice(0, 4).map((item, index) => renderFollowUpItem(item, `${item.owner_lane}-${index}`))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-[color:var(--text-muted)]">No follow-up schedule returned.</p>
              )}

              <div className="mt-2 text-xs text-[color:var(--text-muted)]">
                <p>Intent type: {humanize(activePlan.intent_type)}</p>
                {openClawPlan ? (
                  <>
                    <p>OpenClaw action: {openClawPlan.action_type}</p>
                    <p>Owner lane: {openClawPlan.owner_lane}</p>
                    <p>Approval required: {openClawPlan.approval_required ? "Yes" : "No"}</p>
                  </>
                ) : (
                  <p>OpenClaw plan details were not returned for this run.</p>
                )}
              </div>
            </div>
          </div>
        </details>
      ) : null}
    </section>
  );
}
