import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../services/api";
import type { AgentCommunicationAction, SlackCommunicationResponse, SlackSendRequest } from "../types/api";
import { FounderDigestSections } from "./FounderDigestSections";
import { TonePill } from "./TonePill";

interface SlackActionPanelProps {
  runId: string | null;
  communicationActions?: AgentCommunicationAction[] | null;
}

type SlackActionMode = "preview" | "stage" | "send";
type SlackResultState =
  | "unavailable"
  | "ready"
  | "previewed"
  | "staged"
  | "send_attempted"
  | "send_succeeded"
  | "send_failed";

const RESULT_LABEL: Record<SlackResultState, string> = {
  unavailable: "Unavailable",
  ready: "Ready",
  previewed: "Previewed",
  staged: "Staged",
  send_attempted: "Send Attempted",
  send_succeeded: "Send Succeeded",
  send_failed: "Send Failed",
};

const RESULT_TONE: Record<SlackResultState, "neutral" | "warning" | "success" | "danger"> = {
  unavailable: "neutral",
  ready: "neutral",
  previewed: "neutral",
  staged: "warning",
  send_attempted: "warning",
  send_succeeded: "success",
  send_failed: "danger",
};

function founderStatusHeadline(state: SlackResultState): string {
  if (state === "send_succeeded") {
    return "Slack update sent";
  }
  if (state === "staged") {
    return "Slack update staged";
  }
  if (state === "previewed") {
    return "Slack preview prepared";
  }
  if (state === "send_attempted") {
    return "Sending in progress";
  }
  if (state === "send_failed") {
    return "Slack send not confirmed";
  }
  if (state === "unavailable") {
    return "Slack update unavailable";
  }
  return "Slack update ready";
}

function toFriendlySlackNote(note: string): string {
  if (note === "slack_send_failed_fallback") {
    return "Slack delivery failed; the message remains staged.";
  }
  if (note.includes("Preview route is deterministic")) {
    return "Preview mode only. No Slack API call was made.";
  }
  if (note.includes("operator send confirmation")) {
    return "Message is staged for operator send confirmation.";
  }
  if (note.includes("SLACK_BOT_TOKEN")) {
    return "Slack token is not configured, so the message stays staged.";
  }
  if (note.includes("No Slack target configured")) {
    return "No Slack target is configured. Add a channel or use environment defaults.";
  }
  if (note.includes("Using request-provided target_channel")) {
    return "Using the target channel provided in this request.";
  }
  if (note.includes("Using request-provided target_dm")) {
    return "Using the target DM provided in this request.";
  }
  if (note.includes("Using SLACK_DEFAULT_CHANNEL")) {
    return "Using default Slack channel from environment.";
  }
  if (note.includes("Using SLACK_DEFAULT_DM")) {
    return "Using default Slack DM from environment.";
  }
  if (note.includes("accepted the message delivery request")) {
    return "Slack accepted the message delivery request.";
  }
  return note;
}

function toFounderProviderSummary(summary: string): string {
  if (summary.includes("accepted the message delivery request")) {
    return "Slack accepted the send request.";
  }
  if (summary.includes("staged")) {
    return "Message is staged for send confirmation.";
  }
  if (summary.includes("No Slack target configured")) {
    return "No Slack target is configured for this message.";
  }
  return summary;
}

function compactRunId(value: string): string {
  if (value.length <= 14) {
    return value;
  }
  return `${value.slice(0, 8)}…${value.slice(-4)}`;
}

function normalizeRunId(runId: string | null): string | undefined {
  const trimmed = runId?.trim() ?? "";
  return trimmed || undefined;
}

export function SlackActionPanel({ runId, communicationActions }: SlackActionPanelProps) {
  const slackDraftMeta = useMemo(() => {
    const actions = communicationActions ?? [];
    const index = actions.findIndex((item) => item.channel === "slack_internal");
    if (index < 0) {
      return null;
    }
    return { index, action: actions[index] };
  }, [communicationActions]);

  const [targetChannel, setTargetChannel] = useState("");
  const [audience, setAudience] = useState("");
  const [messageText, setMessageText] = useState("");

  const [modeLoading, setModeLoading] = useState<SlackActionMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SlackCommunicationResponse | null>(null);
  const [hasInteraction, setHasInteraction] = useState(false);
  const [editMessageOpen, setEditMessageOpen] = useState(false);

  const normalizedRunId = normalizeRunId(runId);
  const hasRun = Boolean(normalizedRunId);
  const hasSlackDraft = Boolean(slackDraftMeta?.action?.draft?.trim());
  const hasManualMessage = Boolean(messageText.trim());
  const canSubmit = hasManualMessage || (hasRun && hasSlackDraft);

  useEffect(() => {
    setResult(null);
    setError(null);
    setHasInteraction(false);
    setEditMessageOpen(false);
    setAudience(slackDraftMeta?.action.audience ?? "internal_implementation_team");
    setMessageText(slackDraftMeta?.action.draft ?? "");
  }, [normalizedRunId, slackDraftMeta?.action.audience, slackDraftMeta?.action.draft]);

  const resultState = useMemo<SlackResultState>(() => {
    if (!hasRun && !hasManualMessage) {
      return "unavailable";
    }
    if (modeLoading === "send") {
      return "send_attempted";
    }
    if (error) {
      return "send_failed";
    }
    if (!hasInteraction || !result) {
      return "ready";
    }
    if (result.send_attempted && result.send_succeeded) {
      return "send_succeeded";
    }
    if (result.send_attempted && !result.send_succeeded) {
      return "send_failed";
    }
    if (result.delivery_stage === "staged_for_send") {
      return "staged";
    }
    return "previewed";
  }, [error, hasInteraction, hasManualMessage, hasRun, modeLoading, result]);

  const resultSummary = useMemo(() => {
    if (modeLoading === "send") {
      return "Attempting Slack delivery now.";
    }
    if (modeLoading === "preview") {
      return "Preparing a draft preview.";
    }
    if (modeLoading === "stage") {
      return "Staging message for send confirmation.";
    }
    if (error) {
      return error;
    }
    if (resultState === "unavailable") {
      return "Select a run with a Slack draft or provide message text to continue.";
    }
    if (resultState === "ready") {
      return "Slack draft is ready for preview, staging, or send.";
    }
    if (resultState === "previewed") {
      return "Preview prepared. No Slack send was attempted.";
    }
    if (resultState === "staged") {
      return "Message staged for operator send confirmation.";
    }
    if (result?.provider_response_summary) {
      return toFounderProviderSummary(result.provider_response_summary);
    }
    if (resultState === "send_succeeded") {
      return "Slack accepted the send request.";
    }
    if (resultState === "send_failed") {
      return "Send attempt failed. Message remains staged.";
    }
    return "Slack action completed.";
  }, [error, modeLoading, result?.provider_response_summary, resultState]);

  const friendlyNotes = useMemo(
    () => (Array.isArray(result?.notes) ? result.notes.filter((item) => item.trim().length > 0).map(toFriendlySlackNote) : []),
    [result?.notes],
  );

  const providerResponsePreview = useMemo(() => {
    if (!result?.provider_response) {
      return "";
    }
    try {
      return JSON.stringify(result.provider_response, null, 2);
    } catch {
      return String(result.provider_response);
    }
  }, [result?.provider_response]);
  const founderDigestPreview = useMemo(
    () => result?.message_text || messageText,
    [messageText, result?.message_text],
  );

  const onExecute = useCallback(async (mode: SlackActionMode) => {
    if (!canSubmit) {
      setError("Slack action is unavailable until a draft message exists.");
      return;
    }

    const payloadBase: SlackSendRequest = {
      run_id: normalizedRunId,
      communication_index: (normalizedRunId && typeof slackDraftMeta?.index === "number")
        ? slackDraftMeta.index
        : undefined,
      message_text: messageText.trim() || undefined,
      audience: audience.trim() || undefined,
      target_channel: targetChannel.trim() || undefined,
    };

    setHasInteraction(true);
    setModeLoading(mode);
    setError(null);
    setResult(null);
    try {
      const response = mode === "send"
        ? await api.sendSlackCommunication(payloadBase)
        : await api.previewSlackCommunication({
          ...payloadBase,
          stage_for_send: mode === "stage",
        });
      setResult(response);
      if (response.message_text.trim().length) {
        setMessageText(response.message_text);
      }
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Slack action failed.";
      setError(message);
    } finally {
      setModeLoading(null);
    }
  }, [audience, canSubmit, messageText, normalizedRunId, slackDraftMeta?.index, targetChannel]);

  return (
    <section className="surface-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
            Slack Dispatch
          </p>
          <p className="mt-1 text-sm text-[color:var(--text-muted)]">
            Review the update, then preview, stage, or send from one place.
          </p>
        </div>
        <TonePill
          label={`Status: ${RESULT_LABEL[resultState]}`}
          tone={RESULT_TONE[resultState]}
          kind="execution"
        />
      </div>

      <div className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
        <p className="text-sm font-semibold text-[color:var(--text-primary)]">{founderStatusHeadline(resultState)}</p>
        <p className="mt-1 text-xs text-[color:var(--text-muted)]">{resultSummary}</p>
      </div>

      <div className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="kicker">Founder digest preview</p>
          <button
            type="button"
            onClick={() => setEditMessageOpen((previous) => !previous)}
            className="interactive-card rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-1 text-[0.66rem] font-semibold uppercase tracking-[0.1em] text-[color:var(--text-primary)]"
          >
            {editMessageOpen ? "Hide editor" : "Edit message"}
          </button>
        </div>
        <FounderDigestSections
          digestText={founderDigestPreview}
          emptyText="No digest prepared yet. Choose a run or enter message text below."
        />
        <p className="mt-2 text-[11px] text-[color:var(--text-muted)]">
          Digest preview is founder-facing. Edit message controls the exact text sent to Slack.
        </p>
        {editMessageOpen ? (
          <label className="mt-3 block text-xs text-[color:var(--text-muted)]">
            Editable message to send
            <textarea
              value={messageText}
              onChange={(event) => setMessageText(event.target.value)}
              placeholder="Prepared message appears here."
              className="mt-1 min-h-[110px] w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-sm text-[color:var(--text-primary)]"
            />
          </label>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            void onExecute("preview");
          }}
          disabled={Boolean(modeLoading) || !canSubmit}
          className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {modeLoading === "preview" ? "Previewing..." : "Preview message"}
        </button>
        <button
          type="button"
          onClick={() => {
            void onExecute("stage");
          }}
          disabled={Boolean(modeLoading) || !canSubmit}
          className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {modeLoading === "stage" ? "Staging..." : "Stage for send"}
        </button>
        <button
          type="button"
          onClick={() => {
            void onExecute("send");
          }}
          disabled={Boolean(modeLoading) || !canSubmit}
          className="interactive-card rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_48%,var(--border))] bg-[color:var(--accent-soft)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {modeLoading === "send" ? "Sending..." : "Send to Slack"}
        </button>
      </div>

      <div className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
        <p className="kicker">Dispatch snapshot</p>
        <p className="mt-1 text-sm text-[color:var(--text-primary)]">
          {result?.send_succeeded
            ? "Update sent and accepted by Slack."
            : resultState === "staged"
              ? "Update is staged and waiting for send confirmation."
              : resultState === "previewed"
                ? "Preview is ready. No external message has been sent."
                : resultState === "send_failed"
                  ? "Send was not confirmed. The message remains staged."
                  : resultState === "unavailable"
                    ? "Add or select a draft to continue."
                    : "Message is ready for preview, stage, or send."}
        </p>
        <p className="mt-2 text-xs text-[color:var(--text-muted)]">
          Destination: {result?.channel || targetChannel.trim() || "default channel"} · Audience: {result?.audience || audience || "internal_implementation_team"}
        </p>
      </div>

      <details className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] p-3">
        <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
          Dispatch settings (optional)
        </summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-[color:var(--text-muted)]">
            Target channel
            <input
              value={targetChannel}
              onChange={(event) => setTargetChannel(event.target.value)}
              placeholder="Example: C_DEMO_INTERNAL"
              className="mt-1 w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-sm text-[color:var(--text-primary)]"
            />
          </label>
          <label className="text-xs text-[color:var(--text-muted)]">
            Audience
            <input
              value={audience}
              onChange={(event) => setAudience(event.target.value)}
              placeholder="internal_implementation_team"
              className="mt-1 w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2 py-2 text-sm text-[color:var(--text-primary)]"
            />
          </label>
        </div>
      </details>

      {(friendlyNotes.length || providerResponsePreview) ? (
        <details className="mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] p-3">
          <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
            Technical provider details
          </summary>
          {result?.source_run_id ? (
            <p className="mt-2 text-xs text-[color:var(--text-muted)]">
              Source run: {compactRunId(result.source_run_id)}
            </p>
          ) : null}
          {friendlyNotes.length ? (
            <ul className="mt-2 space-y-1">
              {friendlyNotes.map((note, index) => (
                <li key={`slack-note-${index}`} className="text-xs text-[color:var(--text-muted)]">
                  • {note}
                </li>
              ))}
            </ul>
          ) : null}
          {providerResponsePreview ? (
            <pre className="mt-2 overflow-x-auto rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] p-2 text-[11px] text-[color:var(--text-muted)]">
              {providerResponsePreview}
            </pre>
          ) : null}
        </details>
      ) : null}
    </section>
  );
}
