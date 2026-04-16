import { useMemo, useState, type FormEvent } from "react";
import type { ReadinessStatus, RiskLevel } from "../types/api";
import { formatCurrency, humanize, riskTone, statusTone } from "../utils/format";
import { TonePill } from "./TonePill";

type CopilotMode = "pre_call" | "tactical" | "agentic";

interface ExecutiveCopilotPortfolio {
  totalContracts: number;
  ready: number;
  reviewRequired: number;
  blocked: number;
}

interface ExecutiveCopilotTopContract {
  contractId: string;
  customerName: string;
  reason: string;
  status?: ReadinessStatus;
  riskLevel?: RiskLevel;
}

interface ExecutiveCopilotTopIssue {
  label: string;
  contractsAffected: number;
  estimatedValueAtRisk: number;
}

interface ExecutiveCopilotPanelProps {
  open: boolean;
  onClose: () => void;
  portfolio: ExecutiveCopilotPortfolio;
  topContract: ExecutiveCopilotTopContract | null;
  topIssue: ExecutiveCopilotTopIssue | null;
  summaryLine: string;
}

interface CopilotModeOption {
  key: CopilotMode;
  label: string;
  subtitle: string;
  defaultPrompt: string;
}

const MODE_OPTIONS: CopilotModeOption[] = [
  {
    key: "pre_call",
    label: "Pre-Call",
    subtitle: "Brief me before customer calls.",
    defaultPrompt: "Prepare a pre-call briefing for the top customer risk in this portfolio.",
  },
  {
    key: "tactical",
    label: "Tactical",
    subtitle: "What should I do next right now?",
    defaultPrompt: "Give me tactical next actions for review-required and blocked contracts.",
  },
  {
    key: "agentic",
    label: "Agentic",
    subtitle: "Stage follow-through and dispatch.",
    defaultPrompt: "Prepare follow-through and a Slack update for contracts needing review.",
  },
];

const EXAMPLE_PROMPTS: string[] = [
  "Summarize what I should say on a pre-call about risk and timing.",
  "Draft a concise Slack update for contracts needing review.",
  "Prepare execution follow-through for the current top blocker.",
  "Tell me the next move if one contract remains blocked this week.",
];

function modeTone(mode: CopilotMode): "success" | "warning" | "neutral" {
  if (mode === "pre_call") {
    return "neutral";
  }
  if (mode === "tactical") {
    return "warning";
  }
  return "success";
}

function modeCardClass(mode: CopilotMode, activeMode: CopilotMode): string {
  const isActive = mode === activeMode;
  if (mode === "pre_call") {
    return isActive
      ? "border-[color:color-mix(in_srgb,var(--accent)_52%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_14%,var(--surface))]"
      : "border-[color:color-mix(in_srgb,var(--accent)_32%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_6%,var(--surface-elevated))]";
  }
  if (mode === "tactical") {
    return isActive
      ? "border-[color:color-mix(in_srgb,var(--warning)_58%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_16%,var(--surface))]"
      : "border-[color:color-mix(in_srgb,var(--warning)_34%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_8%,var(--surface-elevated))]";
  }
  return isActive
    ? "border-[color:color-mix(in_srgb,var(--success)_56%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_16%,var(--surface))]"
    : "border-[color:color-mix(in_srgb,var(--success)_34%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_8%,var(--surface-elevated))]";
}

export function ExecutiveCopilotPanel({
  open,
  onClose,
  portfolio,
  topContract,
  topIssue,
  summaryLine,
}: ExecutiveCopilotPanelProps) {
  const [activeMode, setActiveMode] = useState<CopilotMode>("pre_call");
  const [promptInput, setPromptInput] = useState("");
  const [lastSubmittedPrompt, setLastSubmittedPrompt] = useState<string>(MODE_OPTIONS[0].defaultPrompt);

  const activeModeOption = useMemo(
    () => MODE_OPTIONS.find((option) => option.key === activeMode) ?? MODE_OPTIONS[0],
    [activeMode],
  );

  const customerName = topContract?.customerName || "Stellar Dynamics";

  const topOfMind = useMemo(() => {
    const lines: string[] = [];
    lines.push(`${portfolio.totalContracts} contracts in scope: ${portfolio.ready} healthy, ${portfolio.reviewRequired} review required, ${portfolio.blocked} blocked.`);
    if (topIssue) {
      lines.push(`${topIssue.label} currently impacts ${topIssue.contractsAffected} contracts.`);
    }
    lines.push(summaryLine);
    return lines.slice(0, 3);
  }, [portfolio.blocked, portfolio.ready, portfolio.reviewRequired, portfolio.totalContracts, summaryLine, topIssue]);

  const blockers = useMemo(() => {
    const items: string[] = [];
    if (topIssue) {
      items.push(`${topIssue.label} is the highest-priority blocker cluster right now.`);
    }
    if (portfolio.blocked > 0) {
      items.push(`${portfolio.blocked} contract${portfolio.blocked === 1 ? "" : "s"} are currently blocked and need operator escalation.`);
    }
    if (portfolio.reviewRequired > 0) {
      items.push(`${portfolio.reviewRequired} contract${portfolio.reviewRequired === 1 ? "" : "s"} remain in review-required state.`);
    }
    if (!items.length) {
      items.push("No critical blockers are active in the current snapshot.");
    }
    return items.slice(0, 3);
  }, [portfolio.blocked, portfolio.reviewRequired, topIssue]);

  const nextActions = useMemo(() => {
    if (activeMode === "pre_call") {
      return [
        `Open contract analysis for ${customerName} and confirm latest owner lane.`,
        "Confirm the one sentence risk story to use on the call.",
        "Send a concise pre-call Slack digest to the internal implementation channel.",
      ];
    }
    if (activeMode === "tactical") {
      return [
        "Assign one owner lane per active issue cluster.",
        "Stage one execution route for the top blocker in Workbench.",
        "Push a focused Slack update with timeline and accountability.",
      ];
    }
    return [
      "Prepare follow-through package with explicit next operator step.",
      "Stage OpenClaw handoff in simulation-first mode.",
      "Dispatch founder-readable Slack digest and monitor acknowledgement.",
    ];
  }, [activeMode, customerName]);

  const suggestedSlackFollowUp = useMemo(() => {
    const riskLine = topIssue
      ? `${topIssue.label} impacts ${topIssue.contractsAffected} contracts with ${formatCurrency(topIssue.estimatedValueAtRisk)} at risk.`
      : "No single blocker cluster dominates at the moment; focus on review-required contracts.";
    const reviewLine = portfolio.reviewRequired > 0
      ? `${portfolio.reviewRequired} contract${portfolio.reviewRequired === 1 ? "" : "s"} still need review follow-through this cycle.`
      : "Review-required queue is currently clear.";
    return {
      topOfMind: `${portfolio.totalContracts} contract portfolio in active monitoring.`,
      needsAttentionNow: `${riskLine} ${reviewLine}`,
      nextMove: "Owner lanes confirm execution timing in Workbench, then stage the next dispatch.",
      followUp: "Post update now, then checkpoint owner acknowledgement in the next operating review.",
    };
  }, [portfolio.reviewRequired, portfolio.totalContracts, topIssue]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextPrompt = promptInput.trim() || activeModeOption.defaultPrompt;
    setLastSubmittedPrompt(nextPrompt);
    if (!promptInput.trim()) {
      setPromptInput(activeModeOption.defaultPrompt);
    }
  };

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[58]">
      <button
        type="button"
        aria-label="Close Executive Copilot"
        className="absolute inset-0 bg-[color:rgba(4,10,18,0.62)] backdrop-blur-[2px]"
        onClick={onClose}
      />

      <aside className="absolute inset-y-0 right-0 flex w-full max-w-[460px] flex-col border-l border-[color:color-mix(in_srgb,var(--accent)_34%,var(--border))] bg-[color:var(--surface)] shadow-[0_36px_90px_-42px_rgba(2,8,20,0.95)]">
        <div className="sticky top-0 z-10 border-b border-[color:var(--border)] bg-[color:color-mix(in_srgb,var(--surface)_90%,var(--surface-elevated))] px-4 py-3 backdrop-blur-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="kicker text-[color:var(--accent)]">ContractOps Sidekick</p>
              <h2 className="mt-1 font-headline text-xl font-extrabold tracking-tight text-[color:var(--text-primary)]">
                Executive Copilot
              </h2>
              <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                Pre-call intelligence and implementation assistance for founder-led operations.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="interactive-card rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-1.5 text-[0.62rem] font-bold uppercase tracking-[0.14em] text-[color:var(--text-primary)]"
            >
              Close
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
          <section className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] p-3">
            <p className="kicker">Mode</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {MODE_OPTIONS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => {
                    setActiveMode(option.key);
                    setPromptInput(option.defaultPrompt);
                  }}
                  className={`interactive-card rounded-lg border px-2 py-2 text-left ${modeCardClass(option.key, activeMode)}`}
                >
                  <p className="text-[0.6rem] font-bold uppercase tracking-[0.13em] text-[color:var(--text-primary)]">
                    {option.label}
                  </p>
                  <p className="mt-1 text-[0.65rem] leading-4 text-[color:var(--text-muted)]">{option.subtitle}</p>
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] p-3">
            <form onSubmit={onSubmit}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="kicker">Prompt</p>
                <TonePill label={humanize(activeMode)} tone={modeTone(activeMode)} kind="execution" />
              </div>
              <textarea
                value={promptInput}
                onChange={(event) => setPromptInput(event.target.value)}
                placeholder={activeModeOption.defaultPrompt}
                className="mt-2 min-h-[74px] w-full rounded-md border border-[color:var(--border)] bg-[color:color-mix(in_srgb,var(--surface)_86%,var(--surface-elevated))] px-2.5 py-2 text-sm text-[color:var(--text-primary)] placeholder:text-[color:color-mix(in_srgb,var(--text-muted)_42%,transparent)] focus:outline-none focus:ring-2 focus:ring-[color:var(--focus-ring)]"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {EXAMPLE_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => setPromptInput(prompt)}
                    className="interactive-card rounded-full border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-1 text-[0.58rem] font-bold uppercase tracking-[0.12em] text-[color:var(--text-muted)]"
                  >
                    {prompt.length > 30 ? `${prompt.slice(0, 30)}...` : prompt}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                className="interactive-card mt-3 w-full rounded-md border border-[color:color-mix(in_srgb,var(--accent)_48%,var(--border))] bg-gradient-to-r from-[color:var(--accent)] to-[color:var(--accent-strong)] px-3 py-2 text-[0.64rem] font-black uppercase tracking-[0.18em] text-[color:#1000a9]"
              >
                Prepare Copilot Brief
              </button>
            </form>
          </section>

          <section className="rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_32%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_8%,var(--surface-elevated))] p-3">
            <p className="kicker">Understood ask</p>
            <p className="mt-1 text-sm text-[color:var(--text-primary)]">
              {lastSubmittedPrompt}
            </p>
          </section>

          <section className="space-y-2">
            <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] p-3">
              <p className="kicker">Customer context</p>
              <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[color:var(--text-primary)]">{customerName}</p>
                  <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                    {topContract?.contractId ? `Contract ${topContract.contractId}` : "Top contract identified from current scope"}
                  </p>
                  <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                    {topContract?.reason || "Operator review focus is synced from current snapshot context."}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {topContract?.status ? (
                    <TonePill label={humanize(topContract.status)} tone={statusTone(topContract.status)} kind="readiness" />
                  ) : null}
                  {topContract?.riskLevel ? (
                    <TonePill label={`${humanize(topContract.riskLevel)} risk`} tone={riskTone(topContract.riskLevel)} kind="risk" />
                  ) : null}
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] p-3">
              <p className="kicker">Top of mind</p>
              <ul className="mt-2 space-y-1.5">
                {topOfMind.map((line) => (
                  <li key={line} className="rounded-md border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-2 text-xs text-[color:var(--text-primary)]">
                    {line}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--warning)_46%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_12%,var(--surface-elevated))] p-3">
              <p className="kicker">Current blockers</p>
              <ul className="mt-2 space-y-1.5">
                {blockers.map((item) => (
                  <li key={item} className="rounded-md border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-2 text-xs text-[color:var(--text-primary)]">
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--success)_46%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_12%,var(--surface-elevated))] p-3">
              <p className="kicker">Next actions</p>
              <ol className="mt-2 space-y-1.5">
                {nextActions.map((action, index) => (
                  <li key={action} className="rounded-md border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-2 text-xs text-[color:var(--text-primary)]">
                    <span className="mr-1 font-semibold text-[color:var(--accent)]">{index + 1}.</span>
                    {action}
                  </li>
                ))}
              </ol>
            </div>

            <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_42%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_10%,var(--surface-elevated))] p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="kicker">Suggested Slack follow-up</p>
                <TonePill label="Founder digest" tone="success" kind="execution" />
              </div>
              <div className="mt-2 grid gap-2">
                <div className="rounded-md border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-2">
                  <p className="text-[0.6rem] font-bold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">Top of mind</p>
                  <p className="mt-1 text-xs text-[color:var(--text-primary)]">{suggestedSlackFollowUp.topOfMind}</p>
                </div>
                <div className="rounded-md border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-2">
                  <p className="text-[0.6rem] font-bold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">Needs attention now</p>
                  <p className="mt-1 text-xs text-[color:var(--text-primary)]">{suggestedSlackFollowUp.needsAttentionNow}</p>
                </div>
                <div className="rounded-md border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-2">
                  <p className="text-[0.6rem] font-bold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">Next move</p>
                  <p className="mt-1 text-xs text-[color:var(--text-primary)]">{suggestedSlackFollowUp.nextMove}</p>
                </div>
                <div className="rounded-md border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-2">
                  <p className="text-[0.6rem] font-bold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">Follow-up</p>
                  <p className="mt-1 text-xs text-[color:var(--text-primary)]">{suggestedSlackFollowUp.followUp}</p>
                </div>
              </div>
            </div>
          </section>
        </div>

        <footer className="border-t border-[color:var(--border)] bg-[color:color-mix(in_srgb,var(--surface)_94%,var(--surface-elevated))] px-4 py-2">
          <p className="text-[0.64rem] uppercase tracking-[0.16em] text-[color:var(--text-muted)]">
            Forward-looking copilot surface for live demo narrative (frontend-only).
          </p>
        </footer>
      </aside>
    </div>
  );
}
