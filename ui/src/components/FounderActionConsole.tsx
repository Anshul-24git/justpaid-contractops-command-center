import { useCallback, useMemo, useState, type FormEvent } from "react";
import { api } from "../services/api";
import type { FounderCommandIntent, FounderCommandMode, FounderCommandResponse } from "../types/api";
import { formatCurrency } from "../utils/format";
import { ErrorState } from "./ErrorState";
import { FounderDigestSections } from "./FounderDigestSections";
import { TonePill } from "./TonePill";

interface FounderActionConsoleProps {
  contractIds: string[];
}

interface FounderPreset {
  id: string;
  label: string;
  commandText: string;
  intent: FounderCommandIntent;
  helperText: string;
  placeholderText: string;
  packageLabel: string;
  expectedOutcome: string;
}

interface FounderCommandRequestContext {
  instruction: string;
  actionMode: FounderCommandMode;
  selectedContractIds: string[];
  presetIntent: FounderCommandIntent | null;
  presetLabel: string | null;
}

const PRESETS: FounderPreset[] = [
  {
    id: "preset-remind",
    label: "Remind me later",
    commandText: "Create a reminder digest for contracts that are blocked or still need review, and queue a follow-up checkpoint for next week.",
    intent: "remind_me_later",
    helperText: "Use this when you want an executive reminder digest and scheduled follow-up timing.",
    placeholderText: "Example: Remind me next Tuesday about blocked contracts and include the owner follow-up lane.",
    packageLabel: "Reminder package",
    expectedOutcome: "Digest + follow-up checkpoint",
  },
  {
    id: "preset-slack",
    label: "Send Slack update",
    commandText: "Send a founder Slack update summarizing contracts that need review and who owns each follow-up action.",
    intent: "send_slack_update",
    helperText: "Use this for immediate outbound communication to leadership or operators in Slack.",
    placeholderText: "Example: Send a concise Slack update on review-required contracts with owner assignments.",
    packageLabel: "Slack dispatch package",
    expectedOutcome: "Founder digest + dispatch status",
  },
  {
    id: "preset-follow-through",
    label: "Prepare follow-through",
    commandText: "Prepare follow-through for contracts needing review, including owner lane, approval needs, and next execution steps.",
    intent: "prepare_follow_through",
    helperText: "Use this to stage operational follow-through and clarify execution lanes before dispatch.",
    placeholderText: "Example: Prepare follow-through for at-risk contracts with owner lanes and approval checkpoints.",
    packageLabel: "Follow-through package",
    expectedOutcome: "Operational run context + next moves",
  },
  {
    id: "preset-brief",
    label: "Prepare execution brief",
    commandText: "Prepare an execution brief for this portfolio with top risks, owner assignments, and the next operator move.",
    intent: "prepare_exec_brief",
    helperText: "Use this to generate a concise execution brief for leadership review and operator handoff.",
    placeholderText: "Example: Prepare an execution brief for this portfolio with top priorities and next operator action.",
    packageLabel: "Execution brief package",
    expectedOutcome: "Brief artifact + recommended route",
  },
];

function compactId(value: string): string {
  if (value.length <= 14) {
    return value;
  }
  return `${value.slice(0, 8)}…${value.slice(-4)}`;
}

function intentLabel(intent: FounderCommandIntent): string {
  if (intent === "remind_me_later") {
    return "Reminder follow-through";
  }
  if (intent === "send_slack_update") {
    return "Slack update";
  }
  if (intent === "prepare_exec_brief") {
    return "Execution brief";
  }
  return "Follow-through preparation";
}

function actionModeLabel(mode: FounderCommandMode): string {
  if (mode === "execute") {
    return "Execute now";
  }
  if (mode === "preview_only") {
    return "Preview only";
  }
  return "Auto";
}

function presetIntentTint(intent: FounderCommandIntent): string {
  if (intent === "remind_me_later") {
    return "border-[color:color-mix(in_srgb,var(--warning)_32%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_8%,var(--surface-elevated))]";
  }
  if (intent === "send_slack_update") {
    return "border-[color:color-mix(in_srgb,var(--success)_34%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_8%,var(--surface-elevated))]";
  }
  if (intent === "prepare_exec_brief") {
    return "border-[color:color-mix(in_srgb,var(--accent)_40%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_10%,var(--surface-elevated))]";
  }
  return "border-[color:color-mix(in_srgb,var(--accent)_30%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_6%,var(--surface-elevated))]";
}

function packageLabelForIntent(intent: FounderCommandIntent): string {
  if (intent === "remind_me_later") {
    return "Reminder package";
  }
  if (intent === "send_slack_update") {
    return "Slack dispatch package";
  }
  if (intent === "prepare_exec_brief") {
    return "Execution brief package";
  }
  return "Follow-through package";
}

function resultPackageTone(intent: FounderCommandIntent): "neutral" | "success" | "warning" | "danger" {
  if (intent === "send_slack_update") {
    return "success";
  }
  if (intent === "remind_me_later") {
    return "warning";
  }
  return "neutral";
}

function reasoningAssistLabel(result: FounderCommandResponse): string {
  const mode = result.reasoning_mode_used ?? "deterministic";
  const succeeded = result.reasoning_succeeded === true;
  if (mode === "openclaw_assisted" && succeeded) {
    return "AI-assisted interpretation used";
  }
  return "Deterministic interpretation used";
}

function reasoningAssistTone(result: FounderCommandResponse): "neutral" | "success" | "warning" {
  const mode = result.reasoning_mode_used ?? "deterministic";
  const attempted = result.reasoning_attempted === true;
  const succeeded = result.reasoning_succeeded === true;
  if (mode === "openclaw_assisted" && succeeded) {
    return "success";
  }
  if (attempted && !succeeded) {
    return "warning";
  }
  return "neutral";
}

function reasoningAssistSummary(result: FounderCommandResponse): string {
  const mode = result.reasoning_mode_used ?? "deterministic";
  const attempted = result.reasoning_attempted === true;
  const succeeded = result.reasoning_succeeded === true;
  if (mode === "openclaw_assisted" && succeeded) {
    return "AI assist was used to refine interpretation before execution routing.";
  }
  if (attempted && !succeeded) {
    return "AI assist was attempted; deterministic fallback handled this command.";
  }
  return "Deterministic interpretation handled this command.";
}

function intentPanelClass(intent: FounderCommandIntent): string {
  if (intent === "remind_me_later") {
    return "border-[color:color-mix(in_srgb,var(--warning)_55%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_12%,var(--surface))]";
  }
  if (intent === "send_slack_update") {
    return "border-[color:color-mix(in_srgb,var(--success)_55%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_12%,var(--surface))]";
  }
  if (intent === "prepare_exec_brief") {
    return "border-[color:color-mix(in_srgb,var(--accent)_58%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_12%,var(--surface))]";
  }
  return "border-[color:color-mix(in_srgb,var(--accent)_42%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_8%,var(--surface))]";
}

function readinessTone(status: string | null | undefined): "success" | "warning" | "danger" | "neutral" {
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

function readinessLabel(status: string | null | undefined): string {
  if (status === "ready") {
    return "Healthy";
  }
  if (status === "review_required") {
    return "Review";
  }
  if (status === "blocked") {
    return "Blocked";
  }
  return "Unknown";
}

function riskTone(level: string | null | undefined): "success" | "warning" | "danger" | "neutral" {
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

function runSummary(result: FounderCommandResponse): string {
  const selection = result.run_created_or_used;
  const runId = selection.run_id ? compactId(selection.run_id) : null;
  if (selection.source === "created") {
    return runId ? `Created run ${runId}` : "Created run";
  }
  if (selection.source === "used") {
    return runId ? `Reused run ${runId}` : "Reused existing run";
  }
  return "No run created";
}

function slackSummary(result: FounderCommandResponse): string {
  const slack = result.slack_action;
  if (!slack.included) {
    return "Not included";
  }
  if (slack.send_succeeded) {
    return "Slack sent";
  }
  if (slack.send_attempted) {
    return "Send attempted";
  }
  if (slack.delivery_stage === "staged_for_send") {
    return "Slack staged";
  }
  return "Preview prepared";
}

function openClawSummary(result: FounderCommandResponse): string {
  const openClaw = result.openclaw_action;
  if (!openClaw.included) {
    return "Not included";
  }
  if (openClaw.handoff_verified) {
    return "Handoff verified";
  }
  if (openClaw.handoff_attempted) {
    return "Handoff attempted";
  }
  if (openClaw.simulation_only) {
    return "Preview staged";
  }
  return "Prepared";
}

function humanizeValue(value: string | null | undefined): string {
  const text = value?.trim();
  if (!text) {
    return "Not specified";
  }
  return text.replace(/[_-]+/g, " ");
}

function slackOutcomeTone(result: FounderCommandResponse): "success" | "warning" | "danger" | "neutral" {
  const slack = result.slack_action;
  if (!slack.included) {
    return "neutral";
  }
  if (slack.send_succeeded) {
    return "success";
  }
  if (slack.send_attempted) {
    return "danger";
  }
  if (slack.delivery_stage === "staged_for_send") {
    return "warning";
  }
  return "neutral";
}

function slackDispatchHeadline(result: FounderCommandResponse): string {
  const slack = result.slack_action;
  if (!slack.included) {
    return "No Slack action in this command";
  }
  if (slack.send_succeeded) {
    return "Slack update sent";
  }
  if (slack.send_attempted) {
    return "Slack send attempted, not confirmed";
  }
  if (slack.delivery_stage === "staged_for_send") {
    return "Slack update staged";
  }
  return "Slack preview prepared";
}

function slackNextStep(result: FounderCommandResponse, mode: FounderCommandMode): string {
  const slack = result.slack_action;
  if (!slack.included) {
    return "Use Execution view to stage communication if needed.";
  }
  if (slack.send_succeeded) {
    return "Monitor replies and keep the linked run moving.";
  }
  if (slack.send_attempted) {
    return "Check Slack delivery status, then retry send if needed.";
  }
  if (mode === "preview_only") {
    return "Turn off Preview flow, then run Send Slack Update to send externally.";
  }
  return "Open Execution and confirm final send timing.";
}

function friendlyOutcomeReason(value: string | null | undefined): string | null {
  const reason = value?.trim();
  if (!reason) {
    return null;
  }
  if (reason.includes("accepted the send request")) {
    return "Slack accepted the send request.";
  }
  if (reason.includes("staged for send confirmation")) {
    return "Message is staged for send confirmation.";
  }
  return reason;
}

function reminderDispatchHeadline(result: FounderCommandResponse): string {
  const reminder = result.reminder_action;
  if (!reminder?.included) {
    return "Reminder package prepared";
  }
  if (reminder.send_outcome_status === "sent" || reminder.send_succeeded) {
    return "Reminder digest sent";
  }
  if (reminder.send_outcome_status === "staged") {
    return "Reminder digest staged";
  }
  if (reminder.send_attempted) {
    return "Reminder send attempted";
  }
  return "Reminder digest prepared";
}

function reminderOutcomeTone(result: FounderCommandResponse): "success" | "warning" | "danger" | "neutral" {
  const reminder = result.reminder_action;
  if (!reminder?.included) {
    return "neutral";
  }
  if (reminder.send_outcome_status === "sent" || reminder.send_succeeded) {
    return "success";
  }
  if (reminder.send_outcome_status === "staged") {
    return "warning";
  }
  if (reminder.send_attempted || reminder.send_outcome_status === "failed") {
    return "danger";
  }
  return "neutral";
}

function reminderNextStep(result: FounderCommandResponse, mode: FounderCommandMode): string {
  const reminder = result.reminder_action;
  if (!reminder?.included) {
    return "Open Execution to keep follow-up cadence visible.";
  }
  if (reminder.send_outcome_status === "sent" || reminder.send_succeeded) {
    return "Track acknowledgement and hold the next follow-up checkpoint.";
  }
  if (reminder.send_outcome_status === "staged") {
    if (mode === "preview_only") {
      return "Preview flow is on. Turn it off and rerun when you want to send externally.";
    }
    return "Send the staged reminder digest when timing is right.";
  }
  if (reminder.send_attempted || reminder.send_outcome_status === "failed") {
    return "Retry reminder send after verifying Slack token and destination.";
  }
  return "Confirm follow-up cadence and reminder ownership.";
}

function primaryResultBlock(result: FounderCommandResponse, mode: FounderCommandMode): {
  title: string;
  whatHappened: string;
  nextAction: string;
} {
  if (result.intent_interpreted === "remind_me_later") {
    const reminder = result.reminder_action;
    const destination = reminder?.delivery_channel || reminder?.follow_up_channel || "default Slack target";
    const outcomeReason = friendlyOutcomeReason(reminder?.send_outcome_reason);
    if (reminder?.send_outcome_status === "sent" || reminder?.send_succeeded) {
      return {
        title: "Reminder digest sent",
        whatHappened: `Reminder digest was sent to ${destination}.`,
        nextAction: "Track acknowledgement and keep the follow-up checkpoint active.",
      };
    }
    if (reminder?.send_outcome_status === "staged") {
      return {
        title: "Reminder digest staged",
        whatHappened: outcomeReason
          ? `Reminder digest is staged: ${outcomeReason}`
          : "Reminder digest is staged for send confirmation.",
        nextAction: mode === "preview_only"
          ? "Disable Preview flow and rerun when ready to send."
          : "Send the staged digest when you want the reminder to go out.",
      };
    }
    if (reminder?.send_attempted || reminder?.send_outcome_status === "failed") {
      return {
        title: "Reminder send attempted",
        whatHappened: outcomeReason
          ? `Send was attempted but not confirmed: ${outcomeReason}`
          : "Reminder send was attempted but not confirmed.",
        nextAction: "Verify Slack configuration, then retry send.",
      };
    }
    return {
      title: "Reminder package prepared",
      whatHappened: `${runSummary(result)} for ${result.contracts_in_scope.length} contract(s). Digest is ready for follow-up.`,
      nextAction: "Open Execution to review the follow-up cadence and approve next outreach.",
    };
  }
  if (result.intent_interpreted === "send_slack_update") {
    const slack = result.slack_action;
    const target = slack.channel || "default Slack target";
    const outcomeReason = friendlyOutcomeReason(slack.send_outcome_reason);
    if (slack.send_succeeded) {
      return {
        title: "Slack update sent",
        whatHappened: outcomeReason
          ? `Message was sent to ${target}. ${outcomeReason}`
          : `Message was sent to ${target} and accepted by Slack API.`,
        nextAction: "Track owner acknowledgement and keep follow-through active.",
      };
    }
    if (slack.send_attempted) {
      return {
        title: "Slack send attempted",
        whatHappened: outcomeReason
          ? `Send was attempted to ${target}. ${outcomeReason}`
          : `Send was attempted to ${target}, but confirmation was not returned.`,
        nextAction: "Review delivery status, then retry send from Execution if needed.",
      };
    }
    if (slack.delivery_stage === "staged_for_send") {
      return {
        title: "Slack update staged",
        whatHappened: outcomeReason
          ? `Message is staged: ${outcomeReason}`
          : mode === "preview_only"
            ? "Preview flow is enabled, so this message was staged instead of sent."
            : "Message is staged and ready for operator send confirmation.",
        nextAction: mode === "preview_only"
          ? "Disable Preview flow and rerun to execute the send."
          : "Confirm destination and send when ready.",
      };
    }
    return {
      title: "Slack message prepared",
      whatHappened: `Slack draft is prepared for ${target}.`,
      nextAction: "Review message content and dispatch when ready.",
    };
  }
  if (result.intent_interpreted === "prepare_exec_brief") {
    return {
      title: "Execution brief prepared",
      whatHappened: `A concise execution brief was generated for ${result.contracts_in_scope.length} contract(s).`,
      nextAction: "Use the brief below, then move to Execution to stage the primary action.",
    };
  }
  return {
    title: "Follow-through package prepared",
    whatHappened: `${runSummary(result)} with ${openClawSummary(result).toLowerCase()} context.`,
    nextAction: "Open Execution and stage the primary action path for this portfolio scope.",
  };
}

function friendlyTruthNote(note: string): string {
  if (note.includes("No external JustPaid mutation")) {
    return "No direct JustPaid mutation was executed.";
  }
  if (note.includes("Deterministic contract intelligence")) {
    return "Readiness and risk remain deterministic and explainable.";
  }
  if (note.includes("new in-memory agent run was created")) {
    return "A new agent run was created for this command.";
  }
  if (note.includes("existing in-memory agent run was reused")) {
    return "An existing agent run was reused for this command.";
  }
  if (note.includes("Slack action is staged/preview only")) {
    return "Slack is currently staged; no external message was sent.";
  }
  if (note.includes("Slack send was attempted but not confirmed successful")) {
    return "Slack send was attempted but not yet confirmed; message remains staged.";
  }
  if (note.includes("Slack delivery reflects API acceptance only")) {
    return "Slack result reflects API acceptance; recipient response is external.";
  }
  if (note.includes("OpenClaw action is simulated/staged only")) {
    return "OpenClaw is currently running in preview/staged mode.";
  }
  if (note.includes("OpenClaw handoff was verified")) {
    return "OpenClaw handoff reached verified gateway acceptance.";
  }
  if (note.includes("OpenClaw handoff was attempted but not verified")) {
    return "OpenClaw handoff was attempted but not yet verified.";
  }
  if (note.includes("preview_only mode blocks external send/handoff")) {
    return "Preview-only mode blocked external send and handoff attempts.";
  }
  return note;
}

export function FounderActionConsole({ contractIds }: FounderActionConsoleProps) {
  const [commandText, setCommandText] = useState("");
  const [previewOnlyMode, setPreviewOnlyMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FounderCommandResponse | null>(null);
  const [requestContext, setRequestContext] = useState<FounderCommandRequestContext | null>(null);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  const selectedContractIds = useMemo(
    () => contractIds.filter((value) => value.trim().length > 0),
    [contractIds],
  );

  const executeCommand = useCallback(async (
    value: string,
    preset: FounderPreset | null,
  ) => {
    const normalized = value.trim();
    if (!normalized) {
      setError("Enter a short instruction to continue.");
      return;
    }
    const selectedScope = selectedContractIds.length ? [...selectedContractIds] : [];
    const actionMode: FounderCommandMode = previewOnlyMode ? "preview_only" : "execute";
    setRequestContext({
      instruction: normalized,
      actionMode,
      selectedContractIds: selectedScope,
      presetIntent: preset?.intent ?? null,
      presetLabel: preset?.label ?? null,
    });
    setLoading(true);
    setError(null);
    try {
      const response = await api.runFounderCommand({
        command_text: normalized,
        preset_intent: preset?.intent ?? undefined,
        selected_contract_ids: selectedScope.length ? selectedScope : undefined,
        action_mode: actionMode,
      });
      setResult(response);
      setCommandText(normalized);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Founder action failed.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [previewOnlyMode, selectedContractIds]);

  const onSubmit = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const activePreset = PRESETS.find((preset) => preset.id === activePresetId) ?? null;
    void executeCommand(commandText, activePreset);
  }, [activePresetId, commandText, executeCommand]);

  const selectedPreset = useMemo(
    () => PRESETS.find((preset) => preset.id === activePresetId) ?? null,
    [activePresetId],
  );
  const composerPlaceholder = useMemo(
    () => selectedPreset?.placeholderText ?? "Type one short instruction for this portfolio...",
    [selectedPreset],
  );
  const composerHelperText = useMemo(
    () => selectedPreset?.helperText ?? "Choose a preset for a focused template, then edit before running.",
    [selectedPreset],
  );
  const composerPackageLabel = useMemo(
    () => selectedPreset?.packageLabel ?? "Action package",
    [selectedPreset],
  );
  const composerExpectedOutcome = useMemo(
    () => selectedPreset?.expectedOutcome ?? "Interpreted outcome + operator next step",
    [selectedPreset],
  );
  const executedPresetLabel = useMemo(
    () => requestContext?.presetLabel ?? null,
    [requestContext?.presetLabel],
  );
  const executedPackageLabel = useMemo(() => {
    if (result) {
      return packageLabelForIntent(result.intent_interpreted);
    }
    if (requestContext?.presetIntent) {
      return packageLabelForIntent(requestContext.presetIntent);
    }
    return "Action package";
  }, [requestContext?.presetIntent, result]);
  const primaryBlock = useMemo(
    () => (result ? primaryResultBlock(result, requestContext?.actionMode ?? "execute") : null),
    [requestContext?.actionMode, result],
  );
  const scopeSummary = useMemo(() => {
    if (!result || !requestContext) {
      return null;
    }
    const selectedCount = requestContext.selectedContractIds.length;
    const scopedCount = result.contracts_in_scope.length;
    if (!selectedCount) {
      return `Scope auto-resolved to ${scopedCount} contract(s).`;
    }
    if (selectedCount === scopedCount) {
      return `Scope held at ${scopedCount} contract(s).`;
    }
    if (scopedCount < selectedCount) {
      return `Scope narrowed by instruction: ${selectedCount} -> ${scopedCount} contract(s).`;
    }
    return `Scope expanded by instruction: ${selectedCount} -> ${scopedCount} contract(s).`;
  }, [requestContext, result]);
  const scopeWasAdjusted = useMemo(() => {
    if (!result || !requestContext) {
      return false;
    }
    const selectedCount = requestContext.selectedContractIds.length;
    return selectedCount > 0 && selectedCount !== result.contracts_in_scope.length;
  }, [requestContext, result]);
  const slackDispatchMessagePreview = useMemo(
    () => result?.slack_action.message_text ?? null,
    [result?.slack_action.message_text],
  );

  return (
    <section className="panel p-5 sm:p-6">
      <p className="kicker text-[color:var(--accent)]">Founder Action Console</p>
      <h3 className="mt-2 font-headline text-2xl font-bold text-[color:var(--text-primary)]">Quick Action Command</h3>
      <p className="mt-2 text-sm text-[color:var(--text-muted)]">
        Give one instruction and run it now. Use Preview flow only when you want staged output.
      </p>

      <form onSubmit={onSubmit} className="mt-4">
        <textarea
          value={commandText}
          onChange={(event) => setCommandText(event.target.value)}
          placeholder={composerPlaceholder}
          className="min-h-[90px] w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-sm text-[color:var(--text-primary)] placeholder:text-[color:color-mix(in_srgb,var(--text-muted)_40%,transparent)] focus:outline-none focus:ring-2 focus:ring-[color:var(--focus-ring)]"
        />
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={loading}
              onClick={() => {
                setActivePresetId(preset.id);
                setCommandText(preset.commandText);
              }}
              className={`interactive-card rounded-lg border px-3 py-2 text-left disabled:cursor-not-allowed disabled:opacity-60 ${
                activePresetId === preset.id
                  ? `${intentPanelClass(preset.intent)} text-[color:var(--text-primary)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--text-primary)_8%,transparent)]`
                  : `${presetIntentTint(preset.intent)} text-[color:var(--text-primary)]`
              }`}
            >
              <p className="text-[0.66rem] font-bold uppercase tracking-[0.12em]">{preset.label}</p>
              <p className="mt-1 text-xs text-[color:var(--text-muted)]">{preset.expectedOutcome}</p>
            </button>
          ))}
        </div>
        <div className="mt-2 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="kicker">Composer mode</p>
            {selectedPreset ? (
              <TonePill
                label={composerPackageLabel}
                tone={resultPackageTone(selectedPreset.intent)}
                kind="execution"
              />
            ) : (
              <TonePill
                label="Custom command"
                tone="neutral"
                kind="execution"
              />
            )}
          </div>
          <p className="mt-1 text-xs text-[color:var(--text-muted)]">
            {selectedPreset
              ? `Preset selected: ${selectedPreset.label}. Template loaded below is editable before run.`
              : "No preset selected. Type a custom command or pick a preset template."}
          </p>
          <p className="mt-1 text-xs text-[color:var(--text-muted)]">{composerHelperText}</p>
          <p className="mt-1 text-xs text-[color:var(--text-primary)]">
            Expected result: {composerExpectedOutcome}
          </p>
        </div>
        <div className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
          <label className="flex cursor-pointer items-start gap-2 text-xs text-[color:var(--text-primary)]">
            <input
              type="checkbox"
              checked={previewOnlyMode}
              onChange={(event) => setPreviewOnlyMode(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[color:var(--border)] bg-[color:var(--surface)]"
            />
            <span>
              Preview flow only (stage actions, no external send/handoff)
            </span>
          </label>
          <p className="mt-1 text-[11px] text-[color:var(--text-muted)]">
            Mode now: {previewOnlyMode ? "Preview only" : "Execute now"}
          </p>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[color:var(--text-muted)]">
            Using current curated portfolio scope ({selectedContractIds.length || "auto"} contracts).
          </p>
          <button
            type="submit"
            disabled={loading}
            className="interactive-card rounded-md border border-[color:color-mix(in_srgb,var(--accent)_46%,var(--border))] bg-[color:var(--surface-highest)] px-4 py-2 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Running..." : previewOnlyMode ? "Run Preview Command" : "Run Command"}
          </button>
        </div>
      </form>

      {error ? (
        <div className="mt-3">
          <ErrorState title="Founder command unavailable" message={error} />
        </div>
      ) : null}

      {result ? (
        <div className="mt-4 rounded-xl border border-[color:var(--border)] bg-[color:var(--surface)] p-4">
          <p className="kicker">System response</p>
          <p className="mt-2 text-sm font-semibold text-[color:var(--text-primary)]">{result.founder_summary_message}</p>
          <div className="mt-2 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
            <p className="kicker">Instruction received</p>
            <p className="mt-1 text-sm text-[color:var(--text-primary)]">
              "{requestContext?.instruction || commandText}"
            </p>
            <p className="mt-1 text-xs text-[color:var(--text-muted)]">
              Understood as: {intentLabel(result.intent_interpreted)}
              {executedPresetLabel ? ` · Preset: ${executedPresetLabel}` : ""}
              {requestContext ? ` · Mode: ${actionModeLabel(requestContext.actionMode)}` : ""}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <p className="kicker">Result package</p>
              <TonePill
                label={executedPackageLabel}
                tone={resultPackageTone(result.intent_interpreted)}
                kind="execution"
              />
            </div>
            <div className="mt-2 rounded-md border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="kicker">Reasoning assist</p>
                <TonePill
                  label={reasoningAssistLabel(result)}
                  tone={reasoningAssistTone(result)}
                  kind="execution"
                />
              </div>
              <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                {reasoningAssistSummary(result)}
              </p>
            </div>
            {result.reasoning_summary ? (
              <details className="mt-2 rounded-md border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-2">
                <summary className="cursor-pointer text-xs font-semibold text-[color:var(--text-primary)]">
                  Reasoning details
                </summary>
                <p className="mt-1 text-xs text-[color:var(--text-muted)]">{result.reasoning_summary}</p>
              </details>
            ) : null}
          </div>

          {primaryBlock ? (
            <div className={`mt-3 rounded-lg border px-3 py-3 ${intentPanelClass(result.intent_interpreted)}`}>
              <p className="text-sm font-semibold text-[color:var(--text-primary)]">{primaryBlock.title}</p>
              <p className="mt-1 text-xs text-[color:var(--text-muted)]">{primaryBlock.whatHappened}</p>
              <p className="mt-2 text-xs font-semibold text-[color:var(--text-primary)]">Next: {primaryBlock.nextAction}</p>
            </div>
          ) : null}

          {result.intent_interpreted === "remind_me_later" && result.reminder_action?.included ? (
            <div className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[color:var(--text-primary)]">{reminderDispatchHeadline(result)}</p>
                <TonePill
                  label={result.reminder_action?.send_outcome_status ? result.reminder_action.send_outcome_status.toUpperCase() : "Prepared"}
                  tone={reminderOutcomeTone(result)}
                  kind="execution"
                />
              </div>
              <p className="mt-2 text-xs text-[color:var(--text-muted)]">
                Destination: {result.reminder_action?.delivery_channel || result.reminder_action?.follow_up_channel || "default Slack target"}
              </p>
              {friendlyOutcomeReason(result.reminder_action?.send_outcome_reason) ? (
                <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                  Status note: {friendlyOutcomeReason(result.reminder_action?.send_outcome_reason)}
                </p>
              ) : null}
              <FounderDigestSections
                digestText={result.reminder_action?.digest_text}
                emptyText="No reminder digest was returned."
              />
              <p className="mt-2 text-xs font-semibold text-[color:var(--text-primary)]">
                Send succeeded: {result.reminder_action?.send_succeeded ? "Yes" : "No"}
              </p>
              <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                Next: {reminderNextStep(result, requestContext?.actionMode ?? "execute")}
              </p>
            </div>
          ) : null}

          {result.intent_interpreted === "send_slack_update" ? (
            <div className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[color:var(--text-primary)]">{slackDispatchHeadline(result)}</p>
                <TonePill
                  label={slackSummary(result)}
                  tone={slackOutcomeTone(result)}
                  kind="execution"
                />
              </div>
              <p className="mt-2 text-xs text-[color:var(--text-muted)]">
                Destination: {result.slack_action.channel || "default Slack target"} · Audience: {result.slack_action.audience || "internal_implementation_team"}
              </p>
              {friendlyOutcomeReason(result.slack_action.send_outcome_reason || result.slack_action.provider_response_summary) ? (
                <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                  Status note: {friendlyOutcomeReason(result.slack_action.send_outcome_reason || result.slack_action.provider_response_summary)}
                </p>
              ) : null}
              <FounderDigestSections
                digestText={slackDispatchMessagePreview}
                emptyText="No Slack digest was returned."
              />
              <p className="mt-2 text-xs font-semibold text-[color:var(--text-primary)]">
                Send succeeded: {result.slack_action.send_succeeded ? "Yes" : "No"}
              </p>
              <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                Next: {slackNextStep(result, requestContext?.actionMode ?? "execute")}
              </p>
            </div>
          ) : null}

          {result.intent_interpreted === "prepare_follow_through" ? (
            <div className="mt-3 rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_42%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_8%,var(--surface-elevated))] px-3 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[color:var(--text-primary)]">Follow-through package prepared</p>
                <TonePill
                  label={openClawSummary(result)}
                  tone={result.openclaw_action.handoff_verified ? "success" : result.openclaw_action.handoff_attempted ? "warning" : "neutral"}
                  kind="execution"
                />
              </div>
              <p className="mt-2 text-xs text-[color:var(--text-muted)]">
                What was prepared: {result.recommended_action || "Operational follow-through plan was prepared."}
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <div className="rounded-md border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-2">
                  <p className="kicker">Execution route</p>
                  <p className="mt-1 text-xs text-[color:var(--text-primary)]">
                    {result.openclaw_action.summary || "Execution route is prepared for operator review."}
                  </p>
                </div>
                <div className="rounded-md border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-2">
                  <p className="kicker">Execution mode</p>
                  <p className="mt-1 text-xs text-[color:var(--text-primary)]">
                    {humanizeValue(result.openclaw_action.execution_mode)}
                  </p>
                </div>
              </div>
              <p className="mt-2 text-xs font-semibold text-[color:var(--text-primary)]">
                Next: {result.next_operator_moves?.[0] || "Open Execution and confirm the staged follow-through route."}
              </p>
            </div>
          ) : null}

          {result.intent_interpreted === "prepare_exec_brief" ? (
            <div className="mt-3 rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_58%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_12%,var(--surface-elevated))] px-3 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[color:var(--text-primary)]">Execution brief package prepared</p>
                <TonePill
                  label="Brief ready"
                  tone="neutral"
                  kind="execution"
                />
              </div>
              <p className="mt-2 text-xs text-[color:var(--text-primary)]">
                {result.exec_brief_action?.brief_headline || "Portfolio execution brief is ready for review."}
              </p>
              {result.exec_brief_action?.brief_summary ? (
                <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                  {result.exec_brief_action.brief_summary}
                </p>
              ) : null}
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <div className="rounded-md border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-2">
                  <p className="kicker">Prepared route</p>
                  <p className="mt-1 text-xs text-[color:var(--text-primary)]">
                    {humanizeValue(result.exec_brief_action?.route_action_type)}
                    {result.exec_brief_action?.route_issue_label ? ` · ${result.exec_brief_action.route_issue_label}` : ""}
                  </p>
                </div>
                <div className="rounded-md border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-2">
                  <p className="kicker">Owner lane</p>
                  <p className="mt-1 text-xs text-[color:var(--text-primary)]">
                    {humanizeValue(result.exec_brief_action?.route_owner_lane)}
                  </p>
                </div>
              </div>
              <p className="mt-2 text-xs font-semibold text-[color:var(--text-primary)]">
                Next: {result.exec_brief_action?.next_operator_step || result.next_operator_moves?.[0] || "Open Execution and stage the brief-backed route."}
              </p>
            </div>
          ) : null}

          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
              <p className="kicker">Run</p>
              <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">{runSummary(result)}</p>
            </div>
            <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
              <p className="kicker">Slack</p>
              <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">{slackSummary(result)}</p>
            </div>
            <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
              <p className="kicker">OpenClaw</p>
              <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">{openClawSummary(result)}</p>
            </div>
          </div>

          <div className="mt-3">
            <p className="kicker">Contracts in scope</p>
            {scopeSummary ? (
              <p className={`mt-1 text-xs ${scopeWasAdjusted ? "text-[color:var(--accent)]" : "text-[color:var(--text-muted)]"}`}>
                {scopeSummary}
              </p>
            ) : null}
            {result.contracts_in_scope.length ? (
              <ul className="mt-2 space-y-1.5">
                {result.contracts_in_scope.slice(0, 5).map((contract) => (
                  <li key={`founder-command-contract-${contract.contract_id}`} className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[color:var(--text-primary)]">
                          {contract.customer_name || contract.contract_id}
                        </p>
                        <p className="mt-0.5 text-[0.66rem] uppercase tracking-[0.1em] text-[color:var(--text-muted)]">
                          {compactId(contract.contract_id)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <TonePill
                          label={readinessLabel(contract.readiness_status)}
                          tone={readinessTone(contract.readiness_status)}
                          kind="readiness"
                        />
                        {contract.risk_level ? (
                          <TonePill
                            label={`${contract.risk_level} risk`}
                            tone={riskTone(contract.risk_level)}
                            kind="risk"
                          />
                        ) : null}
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
            ) : (
              <p className="mt-2 text-sm text-[color:var(--text-muted)]">No contracts were resolved for this action.</p>
            )}
          </div>

          {result.truth_notes.length ? (
            <div className="mt-3">
              <p className="kicker">Truth notes</p>
              <ul className="mt-1 space-y-1">
                {result.truth_notes.slice(0, 2).map((note, index) => (
                  <li key={`truth-note-${index}`} className="text-xs text-[color:var(--text-muted)]">• {friendlyTruthNote(note)}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
