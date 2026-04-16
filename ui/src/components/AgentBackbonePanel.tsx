import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "../services/api";
import type {
  AgentCommunicationAction,
  AgentFollowUp,
  AgentPlanResponse,
  AgentRunActivityItem,
  AgentRunActivityResponse,
  AgentRunActivityType,
  AgentRunStatus,
  AgentRunListItem,
  ContractDetail,
  GroupedIssue,
} from "../types/api";
import { formatCurrency, humanize } from "../utils/format";
import { ErrorState } from "./ErrorState";
import { LoadingState } from "./LoadingState";
import { TonePill } from "./TonePill";

interface AgentBackbonePanelProps {
  contracts: ContractDetail[];
  groupedIssues: GroupedIssue[];
  selectedContractId: string;
  selectedIssue: {
    issueCode: string;
    issueLabel: string;
  } | null;
}

const AGENT_RUN_LIFECYCLE: AgentRunStatus[] = [
  "planned",
  "communications_prepared",
  "follow_up_scheduled",
  "escalation_pending",
  "resolved",
];

function formatTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function shortContractLabel(contract: ContractDetail): string {
  return contract.customer_name || contract.title || contract.uuid || "Contract";
}

function formatDateLabel(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    const parsed = new Date(`${value}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString(undefined, { dateStyle: "medium" });
    }
  }
  return formatTimestamp(value);
}

function toChannelLabel(channel: string): string {
  if (channel === "slack_internal") {
    return "Slack Draft";
  }
  if (channel === "email_internal") {
    return "Email Draft";
  }
  if (channel === "email_customer") {
    return "Customer Update Draft";
  }
  return humanize(channel);
}

function urgencyTone(urgency: "low" | "medium" | "high"): "success" | "warning" | "danger" {
  if (urgency === "high") {
    return "danger";
  }
  if (urgency === "low") {
    return "success";
  }
  return "warning";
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

function toRunStatusLabel(status: AgentRunStatus): string {
  return humanize(status);
}

function activityTone(activityType: AgentRunActivityType): "success" | "warning" | "danger" | "neutral" {
  if (activityType === "resolved") {
    return "success";
  }
  if (activityType === "escalation_pending") {
    return "danger";
  }
  if (activityType === "created") {
    return "neutral";
  }
  return "warning";
}

function activityLabel(activity: AgentRunActivityItem): string {
  if (activity.activity_type === "communications_prepared") {
    return "Communications prepared";
  }
  if (activity.activity_type === "follow_up_scheduled") {
    return "Follow-up scheduled";
  }
  if (activity.activity_type === "escalation_pending") {
    return "Escalation pending";
  }
  if (activity.activity_type === "status_changed") {
    return "Status changed";
  }
  if (activity.activity_type === "resolved") {
    return "Resolved";
  }
  return "Run created";
}

function renderRunStatusStrip(
  currentStatus: AgentRunStatus,
  nextStatusOptions: AgentRunStatus[],
) {
  const nextSet = new Set(nextStatusOptions);
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {AGENT_RUN_LIFECYCLE.map((status) => {
        const isCurrent = status === currentStatus;
        const isNext = !isCurrent && nextSet.has(status);
        return (
          <span
            key={status}
            className={`rounded-full border px-2 py-1 text-[0.64rem] font-semibold uppercase tracking-[0.08em] ${
              isCurrent
                ? "border-[color:color-mix(in_srgb,var(--accent)_58%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_18%,var(--surface))] text-[color:var(--text-primary)]"
                : isNext
                  ? "border-[color:color-mix(in_srgb,var(--warning)_48%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_14%,var(--surface))] text-[color:var(--text-primary)]"
                  : "border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--text-muted)]"
            }`}
          >
            {toRunStatusLabel(status)}
          </span>
        );
      })}
    </div>
  );
}

function renderCommunicationDraft(
  action: AgentCommunicationAction | null,
  fallbackText: string,
) {
  if (!action) {
    return <p className="mt-2 text-sm text-[color:var(--text-muted)]">{fallbackText}</p>;
  }

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-2">
        <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
          Audience: {action.audience}
        </span>
        <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
          Send: {humanize(action.recommended_send_timing)}
        </span>
        <TonePill label={`${humanize(action.urgency)} Urgency`} tone={urgencyTone(action.urgency)} kind="priority" />
      </div>
      <p className="text-xs text-[color:var(--text-muted)]">{action.purpose || action.message_goal || "Purpose not provided."}</p>
      {action.subject ? (
        <p className="text-xs text-[color:var(--text-muted)]">Subject: {action.subject}</p>
      ) : null}
      <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
        <p className="whitespace-pre-wrap text-sm leading-6 text-[color:var(--text-primary)]">{action.draft}</p>
      </div>
    </div>
  );
}

function renderFollowUpItem(item: AgentFollowUp, index: number) {
  return (
    <li
      key={`${item.timing}-${item.owner_lane}-${index}`}
      className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[color:var(--text-primary)]">
          {formatDateLabel(item.next_follow_up_date)} · {humanize(item.cadence)}
        </p>
        <TonePill label={`${humanize(item.urgency)} Urgency`} tone={urgencyTone(item.urgency)} kind="priority" />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--text-primary)]">
          Owner: {item.owner_lane}
        </span>
        <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--text-primary)]">
          Channel: {toChannelLabel(item.follow_up_channel)}
        </span>
        <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--text-primary)]">
          Trigger: {humanize(item.trigger)}
        </span>
      </div>
      <p className="mt-2 text-xs text-[color:var(--text-muted)]">Success criteria: {item.success_criteria}</p>
    </li>
  );
}

export function AgentBackbonePanel({
  contracts,
  groupedIssues,
  selectedContractId,
  selectedIssue,
}: AgentBackbonePanelProps) {
  const [instruction, setInstruction] = useState("");
  const [transcriptText, setTranscriptText] = useState("");
  const [contractId, setContractId] = useState(selectedContractId);
  const [issueCode, setIssueCode] = useState(selectedIssue?.issueCode ?? "");
  const [groupedIssueLabel, setGroupedIssueLabel] = useState(selectedIssue?.issueLabel ?? "");
  const [routeActionId, setRouteActionId] = useState("");

  const [runs, setRuns] = useState<AgentRunListItem[]>([]);
  const [runsLoading, setRunsLoading] = useState(true);
  const [runsError, setRunsError] = useState<string | null>(null);

  const [activePlan, setActivePlan] = useState<AgentPlanResponse | null>(null);
  const [runActivity, setRunActivity] = useState<AgentRunActivityResponse | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [runDetailLoading, setRunDetailLoading] = useState(false);
  const [runActivityLoading, setRunActivityLoading] = useState(false);
  const [bulkRunLoadingIssueCode, setBulkRunLoadingIssueCode] = useState<string | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [runDetailError, setRunDetailError] = useState<string | null>(null);
  const [runActivityError, setRunActivityError] = useState<string | null>(null);
  const [bulkRunError, setBulkRunError] = useState<string | null>(null);

  const hasCurrentFocus = Boolean(selectedContractId || selectedIssue);

  useEffect(() => {
    if (!contractId && selectedContractId) {
      setContractId(selectedContractId);
    }
  }, [contractId, selectedContractId]);

  useEffect(() => {
    if (!issueCode && selectedIssue?.issueCode) {
      setIssueCode(selectedIssue.issueCode);
    }
    if (!groupedIssueLabel && selectedIssue?.issueLabel) {
      setGroupedIssueLabel(selectedIssue.issueLabel);
    }
  }, [groupedIssueLabel, issueCode, selectedIssue]);

  const issueOptions = useMemo(
    () => groupedIssues.map((issue) => ({ issueCode: issue.issue_code, issueLabel: issue.label })),
    [groupedIssues],
  );
  const selectedGroupedIssue = useMemo(() => {
    if (!selectedIssue) {
      return null;
    }
    return groupedIssues.find((issue) =>
      issue.issue_code === selectedIssue.issueCode || issue.label === selectedIssue.issueLabel,
    ) ?? null;
  }, [groupedIssues, selectedIssue]);

  const loadRuns = useCallback(async () => {
    setRunsLoading(true);
    setRunsError(null);
    try {
      const response = await api.getAgentRuns();
      setRuns(response.items);
      setSelectedRunId((previous) => {
        if (previous && response.items.some((item) => item.run_id === previous)) {
          return previous;
        }
        return response.items[0]?.run_id ?? null;
      });
      if (response.items.length === 0) {
        setActivePlan(null);
        setRunActivity(null);
        setRunActivityError(null);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load agent runs.";
      setRunsError(message);
      setRuns([]);
    } finally {
      setRunsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  const onApplyCurrentContext = useCallback(() => {
    if (selectedContractId) {
      setContractId(selectedContractId);
    }
    if (selectedIssue) {
      setIssueCode(selectedIssue.issueCode);
      setGroupedIssueLabel(selectedIssue.issueLabel);
    }
  }, [selectedContractId, selectedIssue]);

  const onSelectRun = useCallback(async (runId: string) => {
    setSelectedRunId(runId);
    setRunDetailLoading(true);
    setRunActivityLoading(true);
    setRunDetailError(null);
    setRunActivityError(null);

    const [runResult, activityResult] = await Promise.allSettled([
      api.getAgentRun(runId),
      api.getAgentRunActivity(runId),
    ]);

    if (runResult.status === "fulfilled") {
      setActivePlan(runResult.value);
    } else {
      const message = runResult.reason instanceof Error ? runResult.reason.message : "Failed to load the selected run.";
      setRunDetailError(message);
    }

    if (activityResult.status === "fulfilled") {
      setRunActivity(activityResult.value);
    } else {
      setRunActivity(null);
      const message = activityResult.reason instanceof Error
        ? activityResult.reason.message
        : "Failed to load run activity history.";
      setRunActivityError(message);
    }

    setRunDetailLoading(false);
    setRunActivityLoading(false);
  }, []);

  useEffect(() => {
    if (!selectedRunId) {
      return;
    }
    if (activePlan?.run_id === selectedRunId) {
      return;
    }
    if (planLoading || runDetailLoading) {
      return;
    }
    void onSelectRun(selectedRunId);
  }, [activePlan?.run_id, onSelectRun, planLoading, runDetailLoading, selectedRunId]);

  const onSubmitPlan = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedInstruction = instruction.trim();
    if (!normalizedInstruction) {
      setPlanError("Instruction is required.");
      return;
    }

    setPlanLoading(true);
    setPlanError(null);
    setRunDetailError(null);
    try {
      const response = await api.createAgentPlan({
        instruction: normalizedInstruction,
        transcript_text: transcriptText.trim() || undefined,
        contract_id: contractId || undefined,
        contract_ids: contractId ? [contractId] : undefined,
        issue_code: issueCode || undefined,
        grouped_issue_label: groupedIssueLabel || undefined,
        route_action_id: routeActionId.trim() || undefined,
      });
      setActivePlan(response);
      setSelectedRunId(response.run_id);
      setRunActivityLoading(true);
      setRunActivityError(null);
      try {
        const activity = await api.getAgentRunActivity(response.run_id);
        setRunActivity(activity);
      } catch (activityError) {
        setRunActivity(null);
        const message = activityError instanceof Error
          ? activityError.message
          : "Failed to load run activity history.";
        setRunActivityError(message);
      } finally {
        setRunActivityLoading(false);
      }
      await loadRuns();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to build agent plan.";
      setPlanError(message);
    } finally {
      setPlanLoading(false);
    }
  }, [contractId, groupedIssueLabel, instruction, issueCode, loadRuns, routeActionId, transcriptText]);

  const onIssueChange = useCallback((nextIssueCode: string) => {
    setIssueCode(nextIssueCode);
    const selected = issueOptions.find((issue) => issue.issueCode === nextIssueCode);
    setGroupedIssueLabel(selected?.issueLabel ?? "");
  }, [issueOptions]);

  const onCreateBulkRun = useCallback(async (issue: GroupedIssue) => {
    setBulkRunLoadingIssueCode(issue.issue_code);
    setBulkRunError(null);
    setPlanError(null);
    setRunDetailError(null);
    try {
      const response = await api.createAgentBulkRun({
        grouped_issue_label: issue.label,
        issue_code: issue.issue_code,
        contract_ids: issue.contract_ids,
      });
      setActivePlan(response);
      setSelectedRunId(response.run_id);
      setRunActivityLoading(true);
      setRunActivityError(null);
      try {
        const activity = await api.getAgentRunActivity(response.run_id);
        setRunActivity(activity);
      } catch (activityError) {
        setRunActivity(null);
        const message = activityError instanceof Error
          ? activityError.message
          : "Failed to load run activity history.";
        setRunActivityError(message);
      } finally {
        setRunActivityLoading(false);
      }
      setIssueCode(issue.issue_code);
      setGroupedIssueLabel(issue.label);
      if (issue.contract_ids.length === 1) {
        setContractId(issue.contract_ids[0] ?? "");
      }
      await loadRuns();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to create bulk remediation run.";
      setBulkRunError(message);
    } finally {
      setBulkRunLoadingIssueCode(null);
    }
  }, [loadRuns]);

  const detailLoading = planLoading || runDetailLoading;
  const activeError = planError || runDetailError;
  const communicationActions = activePlan?.communication_actions ?? [];
  const slackDraft = communicationActions.find((action) => action.channel === "slack_internal") ?? null;
  const emailDraft = communicationActions.find((action) => action.channel === "email_internal") ?? null;
  const customerUpdateDraft = communicationActions.find((action) => action.channel === "email_customer") ?? null;
  const additionalCommunicationDrafts = communicationActions.filter((action) =>
    !["slack_internal", "email_internal", "email_customer"].includes(action.channel),
  );
  const followUpSchedule = activePlan?.follow_up ?? [];
  const activeRunStatus = activePlan?.status ?? "planned";
  const activeRunStatusReason = activePlan?.status_reason || "Run status reason unavailable.";
  const activeRunUpdatedAt = activePlan?.updated_at || activePlan?.created_at || "";
  const activeRunNextStatuses = activePlan?.next_status_options ?? [];
  const runActivityItems = runActivity?.items ?? [];

  return (
    <section className="panel p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="kicker">ImplementationOS Layer</p>
          <h2 className="section-title mt-1">Agent Inbox</h2>
          <p className="section-note">
            Convert leadership instructions into scoped runs with communications, follow-up, and tracked progression.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <TonePill label="ImplementationOS" tone="warning" kind="priority" />
          <TonePill label="Operational Runs" tone="success" kind="execution" />
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          <div className="surface-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  Bulk Ops From Grouped Issues
                </p>
                <p className="mt-1 text-sm text-[color:var(--text-muted)]">
                  Create an operational remediation run directly from grouped issue context.
                </p>
              </div>
              {selectedGroupedIssue ? (
                <button
                  type="button"
                  onClick={() => void onCreateBulkRun(selectedGroupedIssue)}
                  disabled={bulkRunLoadingIssueCode === selectedGroupedIssue.issue_code}
                  className="interactive-card rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_48%,var(--border))] bg-[color:var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {bulkRunLoadingIssueCode === selectedGroupedIssue.issue_code
                    ? "Creating run..."
                    : "Create Run For Current Grouped Issue"}
                </button>
              ) : null}
            </div>

            {bulkRunError ? (
              <div className="mt-3">
                <ErrorState
                  title="Bulk remediation run unavailable"
                  message={bulkRunError}
                  onRetry={() => {
                    if (selectedGroupedIssue) {
                      void onCreateBulkRun(selectedGroupedIssue);
                    }
                  }}
                />
              </div>
            ) : null}

            {groupedIssues.length ? (
              <ul className="mt-3 space-y-2">
                {groupedIssues.slice(0, 4).map((issue) => (
                  <li
                    key={issue.issue_code}
                    className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[color:var(--text-primary)]">{issue.label}</p>
                        <p className="text-xs text-[color:var(--text-muted)]">
                          {issue.count} contracts · {formatCurrency(issue.estimated_value_at_risk, { detailed: true })} at risk
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onCreateBulkRun(issue)}
                        disabled={bulkRunLoadingIssueCode === issue.issue_code}
                        className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-1.5 text-xs font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {bulkRunLoadingIssueCode === issue.issue_code ? "Creating..." : "Create operational run"}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-[color:var(--text-muted)]">No grouped issue clusters available for bulk run creation.</p>
            )}
          </div>

          <form onSubmit={onSubmitPlan} className="surface-card p-4">
            <div className="space-y-3">
              <div>
                <label className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  Founder / CTO Instruction
                </label>
                <textarea
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value)}
                  placeholder="Example: Prepare a 72-hour follow-through plan to close review-required contracts and coordinate owner handoffs."
                  className="mt-1 min-h-[84px] w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-sm text-[color:var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[color:var(--focus-ring)]"
                />
              </div>

              <div>
                <label className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  Optional Transcript Context
                </label>
                <textarea
                  value={transcriptText}
                  onChange={(event) => setTranscriptText(event.target.value)}
                  placeholder="Paste call notes or a planning transcript for additional context."
                  className="mt-1 min-h-[72px] w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-sm text-[color:var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[color:var(--focus-ring)]"
                />
              </div>

              <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                    Optional Selected Context
                  </p>
                  <button
                    type="button"
                    onClick={onApplyCurrentContext}
                    disabled={!hasCurrentFocus}
                    className="interactive-card rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Use Current Dashboard Focus
                  </button>
                </div>

                <div className="mt-2 flex flex-wrap gap-2">
                  {selectedContractId ? (
                    <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                      Contract: {selectedContractId}
                    </span>
                  ) : null}
                  {selectedIssue ? (
                    <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                      Issue: {selectedIssue.issueLabel}
                    </span>
                  ) : null}
                  {!selectedContractId && !selectedIssue ? (
                    <span className="text-xs text-[color:var(--text-muted)]">
                      No contract or grouped issue is currently selected.
                    </span>
                  ) : null}
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <label className="text-xs text-[color:var(--text-muted)]">
                    Contract in Scope
                    <select
                      value={contractId}
                      onChange={(event) => setContractId(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-sm text-[color:var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[color:var(--focus-ring)]"
                    >
                      <option value="">No contract selected</option>
                      {contracts.map((contract) => (
                        <option key={contract.uuid ?? shortContractLabel(contract)} value={contract.uuid ?? ""}>
                          {shortContractLabel(contract)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="text-xs text-[color:var(--text-muted)]">
                    Grouped Issue
                    <select
                      value={issueCode}
                      onChange={(event) => onIssueChange(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-sm text-[color:var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[color:var(--focus-ring)]"
                    >
                      <option value="">No issue selected</option>
                      {issueOptions.map((issue) => (
                        <option key={issue.issueCode} value={issue.issueCode}>
                          {issue.issueLabel}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="mt-2 block text-xs text-[color:var(--text-muted)]">
                  Route Action ID (optional)
                  <input
                    value={routeActionId}
                    onChange={(event) => setRouteActionId(event.target.value)}
                    placeholder="Optional route action identifier"
                    className="mt-1 w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-sm text-[color:var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[color:var(--focus-ring)]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={planLoading}
                  className="interactive-card rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_48%,var(--border))] bg-[color:var(--accent-soft)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {planLoading ? "Building plan..." : "Build Agent Plan"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContractId("");
                    setIssueCode("");
                    setGroupedIssueLabel("");
                    setRouteActionId("");
                  }}
                  className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)]"
                >
                  Clear Context
                </button>
              </div>
            </div>
          </form>

          <div className="surface-card p-4">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
              Agent Plan
            </p>
            {detailLoading ? <LoadingState rows={6} /> : null}
            {activeError ? (
              <div className="mt-2">
                <ErrorState
                  title="Agent plan unavailable"
                  message={activeError}
                  onRetry={() => {
                    if (selectedRunId) {
                      void onSelectRun(selectedRunId);
                    }
                  }}
                />
              </div>
            ) : null}

            {!detailLoading && !activeError && !activePlan ? (
              <p className="mt-2 text-sm text-[color:var(--text-muted)]">
                Submit an instruction or open a prior run to view a structured implementation plan.
              </p>
            ) : null}

            {!detailLoading && !activeError && activePlan ? (
              <div className="mt-3 space-y-3">
                <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[color:var(--text-primary)]">{activePlan.goal}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <TonePill label={toRunStatusLabel(activeRunStatus)} tone={runStatusTone(activeRunStatus)} kind="execution" />
                      <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                        {humanize(activePlan.intent_type)}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 text-sm text-[color:var(--text-muted)]">{activePlan.summary}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                      Run {activePlan.run_id}
                    </span>
                    <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                      Created {formatTimestamp(activePlan.created_at)}
                    </span>
                    <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                      Updated {formatTimestamp(activeRunUpdatedAt)}
                    </span>
                    <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                      Communications prepared: {communicationActions.length}
                    </span>
                    <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                      Follow-ups scheduled: {followUpSchedule.length}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[color:var(--text-muted)]">{activeRunStatusReason}</p>
                  {renderRunStatusStrip(activeRunStatus, activeRunNextStatuses)}
                  {activeRunNextStatuses.length ? (
                    <p className="mt-2 text-xs text-[color:var(--text-muted)]">
                      Next likely status moves: {activeRunNextStatuses.map(toRunStatusLabel).join(", ")}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-[color:var(--text-muted)]">
                      This run is at terminal status.
                    </p>
                  )}
                </div>

                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                      What I Understood
                    </p>
                    <p className="mt-2 text-sm text-[color:var(--text-primary)]">{activePlan.instruction}</p>

                    <div className="mt-2 flex flex-wrap gap-2">
                      {activePlan.selected_context.contract_id ? (
                        <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                          Contract context: {activePlan.selected_context.contract_id}
                        </span>
                      ) : null}
                      {activePlan.selected_context.contract_ids?.length ? (
                        <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                          Bulk contracts: {activePlan.selected_context.contract_ids.length}
                        </span>
                      ) : null}
                      {activePlan.selected_context.issue_code ? (
                        <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                          Issue context: {activePlan.selected_context.issue_code}
                        </span>
                      ) : null}
                      {activePlan.selected_context.route_action_id ? (
                        <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                          Route action: {activePlan.selected_context.route_action_id}
                        </span>
                      ) : null}
                      {activePlan.selected_context.owner_lane ? (
                        <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]">
                          Owner lane: {activePlan.selected_context.owner_lane}
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-3">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                        Contracts in Scope
                      </p>
                      {activePlan.contracts_in_scope.length ? (
                        <ul className="mt-2 space-y-2">
                          {activePlan.contracts_in_scope.map((item) => (
                            <li
                              key={item.contract_id}
                              className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-xs text-[color:var(--text-primary)]"
                            >
                              <p className="font-semibold">{item.customer_name || item.contract_id}</p>
                              <p className="text-[color:var(--text-muted)]">
                                {humanize(item.readiness_status)} · {humanize(item.risk_level)} risk · {formatCurrency(item.contract_amount)}
                              </p>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-xs text-[color:var(--text-muted)]">No contracts specified.</p>
                      )}
                    </div>

                    <div className="mt-3">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                        Issues in Scope
                      </p>
                      {activePlan.issues_in_scope.length ? (
                        <ul className="mt-2 space-y-2">
                          {activePlan.issues_in_scope.map((item, index) => (
                            <li
                              key={`${item.issue_label}-${index}`}
                              className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-xs text-[color:var(--text-primary)]"
                            >
                              <p className="font-semibold">{item.issue_label}</p>
                              <p className="text-[color:var(--text-muted)]">
                                {item.contracts_affected} contracts · {item.contract_ids.length} linked IDs
                              </p>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-xs text-[color:var(--text-muted)]">No grouped issue context specified.</p>
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                      What I Recommend
                    </p>
                    {activePlan.tasks.length ? (
                      <ol className="mt-2 space-y-2">
                        {activePlan.tasks.map((task) => (
                          <li
                            key={task.task_id}
                            className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-xs text-[color:var(--text-primary)]"
                          >
                            <p className="font-semibold">{task.title}</p>
                            <p className="text-[color:var(--text-muted)]">Owner lane: {task.owner_lane}</p>
                            <p className="mt-1 text-[color:var(--text-muted)]">{task.rationale}</p>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="mt-2 text-xs text-[color:var(--text-muted)]">No tasks returned.</p>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                    What I Will Communicate
                  </p>
                  <div className="mt-2 grid gap-3 lg:grid-cols-2">
                    <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                        Slack Draft
                      </p>
                      {renderCommunicationDraft(slackDraft, "No Slack draft prepared for this run.")}
                    </div>

                    <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                        Email Draft
                      </p>
                      {renderCommunicationDraft(emailDraft, "No internal email draft prepared for this run.")}
                    </div>

                    <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 lg:col-span-2">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                        Customer Update Draft
                      </p>
                      {renderCommunicationDraft(
                        customerUpdateDraft,
                        "No customer-facing update draft was generated for this scope.",
                      )}
                    </div>
                  </div>

                  {additionalCommunicationDrafts.length ? (
                    <div className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                        Additional Communication Drafts
                      </p>
                      <ul className="mt-2 space-y-2">
                        {additionalCommunicationDrafts.map((action, index) => (
                          <li
                            key={`${action.channel}-${action.audience}-${index}`}
                            className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
                          >
                            <p className="text-sm font-semibold text-[color:var(--text-primary)]">
                              {toChannelLabel(action.channel)}
                            </p>
                            {renderCommunicationDraft(action, "Draft unavailable.")}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>

                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                      When I Will Follow Up
                    </p>
                    {followUpSchedule.length ? (
                      <ul className="mt-2 space-y-2">
                        {followUpSchedule.map((item, index) => renderFollowUpItem(item, index))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-[color:var(--text-muted)]">No follow-up schedule returned.</p>
                    )}
                  </div>

                  <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                      Escalation Conditions
                    </p>
                    {followUpSchedule.length ? (
                      <ul className="mt-2 space-y-2">
                        {followUpSchedule.map((item, index) => (
                          <li
                            key={`${item.escalation_if_unresolved_by}-${index}`}
                            className="rounded-lg border border-[color:color-mix(in_srgb,var(--warning)_40%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_10%,var(--surface))] px-3 py-2 text-xs"
                          >
                            <p className="font-semibold text-[color:var(--text-primary)]">
                              Escalate by {formatDateLabel(item.escalation_if_unresolved_by)}
                            </p>
                            <p className="mt-1 text-[color:var(--text-muted)]">{item.escalation_reason}</p>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-[color:var(--text-muted)]">No escalation conditions returned.</p>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                      Run Activity Timeline
                    </p>
                    <button
                      type="button"
                      onClick={() => void onSelectRun(activePlan.run_id)}
                      disabled={runDetailLoading || runActivityLoading}
                      className="interactive-card rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {runActivityLoading ? "Refreshing..." : "Refresh activity"}
                    </button>
                  </div>
                  {runActivityLoading ? <LoadingState rows={3} compact /> : null}
                  {runActivityError ? (
                    <div className="mt-2">
                      <ErrorState
                        title="Run activity unavailable"
                        message={runActivityError}
                        onRetry={() => {
                          void onSelectRun(activePlan.run_id);
                        }}
                      />
                    </div>
                  ) : null}
                  {!runActivityLoading && !runActivityError && runActivityItems.length ? (
                    <ol className="mt-2 space-y-2">
                      {runActivityItems.map((item, index) => (
                        <li
                          key={`${item.activity_type}-${item.occurred_at}-${index}`}
                          className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <TonePill label={activityLabel(item)} tone={activityTone(item.activity_type)} kind="execution" />
                            {item.status ? (
                              <TonePill label={toRunStatusLabel(item.status)} tone={runStatusTone(item.status)} kind="priority" />
                            ) : null}
                            <span className="text-[0.7rem] uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                              {formatTimestamp(item.occurred_at)}
                            </span>
                          </div>
                          <p className="mt-1 text-sm text-[color:var(--text-primary)]">{item.title}</p>
                          {item.detail ? (
                            <p className="mt-1 text-xs text-[color:var(--text-muted)]">{item.detail}</p>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  ) : null}
                  {!runActivityLoading && !runActivityError && !runActivityItems.length ? (
                    <p className="mt-2 text-xs text-[color:var(--text-muted)]">
                      Activity timeline is not available for this run yet.
                    </p>
                  ) : null}
                </div>

                <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_42%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_10%,var(--surface))] px-3 py-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                    OpenClaw Plan Attachment
                  </p>
                  <p className="mt-1 text-sm text-[color:var(--text-primary)]">
                    {activePlan.openclaw_plan.action_type} via {humanize(activePlan.openclaw_plan.source_context)}
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <p className="text-xs text-[color:var(--text-muted)]">Owner lane: {activePlan.openclaw_plan.owner_lane}</p>
                    <p className="text-xs text-[color:var(--text-muted)]">
                      Approval required: {activePlan.openclaw_plan.approval_required ? "Yes" : "No"}
                    </p>
                    <p className="text-xs text-[color:var(--text-muted)]">
                      Contracts linked: {activePlan.openclaw_plan.contract_ids.length}
                    </p>
                    <p className="text-xs text-[color:var(--text-muted)]">
                      Default mode: {activePlan.openclaw_plan.dry_run_default ? "Dry-run" : "Send"}
                    </p>
                    {activePlan.openclaw_plan.route_action_id ? (
                      <p className="text-xs text-[color:var(--text-muted)]">
                        Route action ID: {activePlan.openclaw_plan.route_action_id}
                      </p>
                    ) : null}
                    {activePlan.openclaw_plan.issue_label ? (
                      <p className="text-xs text-[color:var(--text-muted)]">
                        Issue: {activePlan.openclaw_plan.issue_label}
                      </p>
                    ) : null}
                  </div>
                  {activePlan.openclaw_plan.systems_touched.length ? (
                    <p className="mt-2 text-xs text-[color:var(--text-muted)]">
                      Systems touched: {activePlan.openclaw_plan.systems_touched.join(", ")}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="surface-card p-4">
          <div className="flex items-center justify-between">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
              Agent Runs
            </p>
            <button
              type="button"
              onClick={() => void loadRuns()}
              className="interactive-card rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-[color:var(--text-primary)]"
            >
              Refresh
            </button>
          </div>

          {runsLoading ? <LoadingState rows={4} compact /> : null}
          {runsError ? (
            <div className="mt-2">
              <ErrorState title="Unable to load runs" message={runsError} onRetry={() => void loadRuns()} />
            </div>
          ) : null}

          {!runsLoading && !runsError && runs.length === 0 ? (
            <p className="mt-2 text-sm text-[color:var(--text-muted)]">
              No agent runs yet. Build the first plan from the inbox.
            </p>
          ) : null}

          {!runsLoading && !runsError && runs.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {runs.map((run) => {
                const isSelected = run.run_id === selectedRunId;
                return (
                  <li key={run.run_id}>
                    <button
                      type="button"
                      onClick={() => void onSelectRun(run.run_id)}
                      className={`interactive-card w-full rounded-lg border px-3 py-2 text-left ${
                        isSelected
                          ? "border-[color:color-mix(in_srgb,var(--accent)_50%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_14%,var(--surface))]"
                          : "border-[color:var(--border)] bg-[color:var(--surface)]"
                      }`}
                    >
                      <p className="text-sm font-semibold text-[color:var(--text-primary)]">{run.goal}</p>
                      <p className="mt-1 text-xs text-[color:var(--text-muted)]">{run.summary}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <TonePill label={toRunStatusLabel(run.status)} tone={runStatusTone(run.status)} kind="execution" />
                        <span className="text-[0.68rem] uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                          Updated {formatTimestamp(run.updated_at)}
                        </span>
                      </div>
                      <p className="mt-1 text-[0.72rem] text-[color:var(--text-muted)]">{run.status_reason}</p>
                      <p className="mt-2 text-[0.68rem] uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
                        {humanize(run.intent_type)} · {formatTimestamp(run.created_at)}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      </div>
    </section>
  );
}
