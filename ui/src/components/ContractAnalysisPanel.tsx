import { useEffect, useMemo, useState } from "react";
import type {
  ContractActionPreviewInput,
  ContractAnalysisResponse,
  ContractDetail,
  ContractPrimaryAction,
} from "../types/api";
import {
  contractDisplayName,
  formatCurrency,
  formatPercentScore,
  humanize,
  riskTone,
  statusTone,
} from "../utils/format";
import { recommendedActionToType } from "../utils/actionPreview";
import { ErrorState } from "./ErrorState";
import { LoadingState } from "./LoadingState";
import { TonePill } from "./TonePill";

interface ContractAnalysisPanelProps {
  contracts: ContractDetail[];
  selectedContractId: string;
  analysis: ContractAnalysisResponse | null;
  loading: boolean;
  error: string | null;
  sampleContractId?: string;
  onSelectContract: (contractId: string) => void;
  onLoadSampleContract?: () => void;
  onPreviewRecommendedAction?: (action: ContractActionPreviewInput) => void;
  previewingRecommendedActionKey?: string | null;
  onRetry: () => void;
}

interface ActionCardModel {
  key: string;
  actionType: string;
  title: string;
  detail: string;
  priority: "high" | "medium" | "low";
}

function toReadableTitle(raw: string): string {
  return raw
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function normalizePriority(priority?: string | null): "high" | "medium" | "low" {
  const normalized = (priority || "").trim().toLowerCase();
  if (normalized === "high") {
    return "high";
  }
  if (normalized === "low") {
    return "low";
  }
  return "medium";
}

function actionPriorityTone(priority: "high" | "medium" | "low"): "success" | "warning" | "danger" {
  if (priority === "high") {
    return "danger";
  }
  if (priority === "low") {
    return "success";
  }
  return "warning";
}

function renderList(items: string[], fallback: string) {
  if (!items.length) {
    return <p className="text-sm text-[color:var(--text-muted)]">{fallback}</p>;
  }
  return (
    <ul className="space-y-2">
      {items.map((item, index) => (
        <li
          key={`${item}-${index}`}
          className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-sm leading-6 text-[color:var(--text-primary)]"
        >
          {item}
        </li>
      ))}
    </ul>
  );
}

function toPrimaryActionModel(action: ContractPrimaryAction, index: number): ActionCardModel | null {
  const rawTitle = action.title || action.action_code;
  if (!rawTitle) {
    return null;
  }

  const actionType = action.action_code?.trim() || recommendedActionToType(rawTitle);
  const title = toReadableTitle(rawTitle);
  const detail = action.detail?.trim() || "Operator-ready next step for this contract.";
  const priority = normalizePriority(action.priority);

  return {
    key: `${actionType}:${index}`,
    actionType,
    title,
    detail,
    priority,
  };
}

function toFallbackActionModel(rawAction: string, index: number): ActionCardModel {
  const actionType = recommendedActionToType(rawAction);
  return {
    key: `${actionType}:${index}`,
    actionType,
    title: toReadableTitle(rawAction),
    detail: "Derived from recommended actions.",
    priority: "medium",
  };
}

function collectFallbackRawActions(analysis: ContractAnalysisResponse | null): string[] {
  if (!analysis) {
    return [];
  }
  return Array.from(
    new Set([
      ...analysis.readiness.recommended_actions,
      ...analysis.brief.recommended_actions,
    ]),
  );
}

function toActionCards(
  analysis: ContractAnalysisResponse | null,
  fallbackRawActions: string[],
): ActionCardModel[] {
  if (!analysis) {
    return [];
  }

  if (analysis.primary_actions?.length) {
    const primary = analysis.primary_actions
      .map((action, index) => toPrimaryActionModel(action, index))
      .filter((action): action is ActionCardModel => Boolean(action));
    if (primary.length) {
      return primary;
    }
  }

  return fallbackRawActions.map((action, index) => toFallbackActionModel(action, index));
}

function AnalysisMetricCard({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] p-3">
      <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
        {label}
      </p>
      <p className="mt-1 text-xl font-semibold text-[color:var(--text-primary)]">{value}</p>
    </div>
  );
}

interface ActionWorkbenchCardProps {
  action: ActionCardModel;
  previewingRecommendedActionKey: string | null | undefined;
  onPreviewRecommendedAction?: (action: ContractActionPreviewInput) => void;
}

function ActionWorkbenchCard({
  action,
  previewingRecommendedActionKey,
  onPreviewRecommendedAction,
}: ActionWorkbenchCardProps) {
  return (
    <article className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4 className="text-sm font-semibold text-[color:var(--text-primary)]">{action.title}</h4>
        <TonePill
          label={`${humanize(action.priority)} Priority`}
          tone={actionPriorityTone(action.priority)}
          kind="priority"
        />
      </div>
      <p className="mt-1 text-sm text-[color:var(--text-muted)]">{action.detail}</p>
      {onPreviewRecommendedAction ? (
        <button
          type="button"
          onClick={() =>
            onPreviewRecommendedAction({
              action_type: action.actionType,
              title: action.title,
              detail: action.detail,
              priority: action.priority,
            })
          }
          disabled={previewingRecommendedActionKey === action.actionType}
          className="interactive-card mt-2 rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-1 text-xs font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {previewingRecommendedActionKey === action.actionType ? "Opening..." : "Open workbench"}
        </button>
      ) : null}
    </article>
  );
}

export function ContractAnalysisPanel({
  contracts,
  selectedContractId,
  analysis,
  loading,
  error,
  sampleContractId,
  onSelectContract,
  onLoadSampleContract,
  onPreviewRecommendedAction,
  previewingRecommendedActionKey,
  onRetry,
}: ContractAnalysisPanelProps) {
  const hasContracts = contracts.length > 0;
  const showingPreviousAnalysis = Boolean(
    analysis && selectedContractId && analysis.contract_id !== selectedContractId,
  );
  const [showAllActions, setShowAllActions] = useState(false);

  useEffect(() => {
    setShowAllActions(false);
  }, [analysis?.contract_id]);

  const fallbackRawActions = useMemo(
    () => collectFallbackRawActions(analysis),
    [analysis],
  );

  const actionCards = useMemo(() => toActionCards(analysis, fallbackRawActions), [analysis, fallbackRawActions]);

  const visibleActionCards = showAllActions ? actionCards : actionCards.slice(0, 3);
  const remainingActionCount = Math.max(actionCards.length - visibleActionCards.length, 0);
  const readinessRationale = (
    analysis?.readiness.readiness_rationale ||
    analysis?.readiness_rationale ||
    ""
  ).trim();
  const confidenceDrivers = Array.from(
    new Set(
      (analysis?.readiness.confidence_drivers ?? analysis?.confidence_drivers ?? [])
        .map((driver) => driver.trim())
        .filter((driver) => driver.length > 0),
    ),
  ).slice(0, 3);
  const riskDrivers = Array.from(
    new Set(
      (analysis?.readiness.risk_drivers ?? analysis?.risk_drivers ?? [])
        .map((driver) => driver.trim())
        .filter((driver) => driver.length > 0),
    ),
  ).slice(0, 3);
  const hasExplainability = Boolean(readinessRationale || confidenceDrivers.length || riskDrivers.length);

  return (
    <section className="panel p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="kicker">Contract Intelligence</p>
          <h2 className="section-title mt-1">Contract Analysis</h2>
          <p className="section-note">
            Contract-level readiness, risk, and finance-focused brief.
          </p>
        </div>
        <label className="w-full md:w-96">
          <span className="mb-1 block text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
            Select Contract
          </span>
          <select
            className="w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-sm text-[color:var(--text-primary)] outline-none ring-0 transition focus:border-[color:var(--accent)] focus:shadow-[0_0_0_3px_var(--focus-ring)]"
            value={selectedContractId}
            onChange={(event) => onSelectContract(event.target.value)}
            disabled={!hasContracts}
          >
            {!hasContracts ? <option value="">No contracts available</option> : null}
            {contracts.map((contract) => {
              const identifier = contract.uuid ?? "";
              return (
                <option key={identifier} value={identifier}>
                  {contractDisplayName(contract)}
                </option>
              );
            })}
          </select>
        </label>
        <button
          type="button"
          onClick={onLoadSampleContract}
          disabled={!sampleContractId || loading}
          className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          Load sample analyzed contract
        </button>
      </div>

      <div className="mt-5">
        {loading && !analysis ? <LoadingState rows={4} /> : null}
        {error && !analysis ? <ErrorState message={error} onRetry={onRetry} /> : null}
        {!loading && !error && !analysis ? (
          <p className="rounded-xl border border-dashed border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-4 py-8 text-sm text-[color:var(--text-muted)]">
            Select a contract to load analysis.
          </p>
        ) : null}

        {analysis ? (
          <div className="space-y-5">
            {loading ? (
              <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_45%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_10%,var(--surface))] px-3 py-2 text-sm text-[color:var(--text-primary)]">
                Loading analysis for selected contract. Current view stays visible during refresh.
              </div>
            ) : null}

            {showingPreviousAnalysis ? (
              <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--warning)_45%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_12%,var(--surface))] px-3 py-2 text-sm text-[color:var(--text-primary)]">
                Showing analysis for {analysis.contract_id}. Once loading completes, the panel will switch to {selectedContractId}.
              </div>
            ) : null}

            {error ? (
              <ErrorState
                title="Could not load selected contract"
                message={`${error}. Showing last successful analysis.`}
                onRetry={onRetry}
              />
            ) : null}

            <div className="surface-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                    Readiness Signal
                  </p>
                  <p className="mt-1 text-sm text-[color:var(--text-muted)]">{analysis.contract_id}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <TonePill
                    label={humanize(analysis.readiness.status)}
                    tone={statusTone(analysis.readiness.status)}
                    kind="readiness"
                  />
                  <TonePill
                    label={`${humanize(analysis.readiness.risk_level)} Risk`}
                    tone={riskTone(analysis.readiness.risk_level)}
                    kind="risk"
                  />
                </div>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-4">
                <AnalysisMetricCard
                  label="Confidence"
                  value={formatPercentScore(analysis.readiness.confidence_score)}
                />
                <AnalysisMetricCard label="Blockers" value={analysis.readiness.blockers.length} />
                <AnalysisMetricCard label="Warnings" value={analysis.readiness.warnings.length} />
                <AnalysisMetricCard label="Actions" value={actionCards.length} />
              </div>
            </div>

            {hasExplainability ? (
              <div className="surface-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[color:var(--text-primary)]">
                    Why this assessment
                  </h3>
                  <TonePill label="Explainability" tone="neutral" kind="execution" />
                </div>

                {readinessRationale ? (
                  <p className="mt-2 rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_34%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_10%,var(--surface))] px-3 py-2 text-sm leading-6 text-[color:var(--text-primary)]">
                    {readinessRationale}
                  </p>
                ) : null}

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Confidence Drivers
                    </p>
                    <div className="mt-2">
                      {renderList(confidenceDrivers, "No confidence drivers provided.")}
                    </div>
                  </div>

                  <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Risk Drivers
                    </p>
                    <div className="mt-2">
                      {renderList(riskDrivers, "No risk drivers provided.")}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="grid gap-4 lg:grid-cols-3">
              <div className="space-y-4 lg:col-span-2">
                <div className="surface-card p-4">
                  <h3 className="text-sm font-semibold text-[color:var(--text-primary)]">Blockers</h3>
                  <div className="mt-2">{renderList(analysis.readiness.blockers, "No blockers detected.")}</div>
                </div>
                <div className="surface-card p-4">
                  <h3 className="text-sm font-semibold text-[color:var(--text-primary)]">Warnings</h3>
                  <div className="mt-2">{renderList(analysis.readiness.warnings, "No warning signals detected.")}</div>
                </div>
              </div>

              <div className="surface-card p-4">
                <h3 className="text-sm font-semibold text-[color:var(--text-primary)]">Action Workbench</h3>
                <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                  Primary actions first, with preview-ready execution context.
                </p>

                {actionCards.length ? (
                  <div className="mt-3 space-y-2">
                    {visibleActionCards.map((action) => (
                      <ActionWorkbenchCard
                        key={action.key}
                        action={action}
                        previewingRecommendedActionKey={previewingRecommendedActionKey}
                        onPreviewRecommendedAction={onPreviewRecommendedAction}
                      />
                    ))}

                    {remainingActionCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => setShowAllActions((current) => !current)}
                        className="interactive-card rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-1 text-xs font-semibold text-[color:var(--text-primary)]"
                      >
                        {showAllActions ? "Show fewer actions" : `Show more actions (${remainingActionCount})`}
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-[color:var(--text-muted)]">No recommended actions returned.</p>
                )}
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="surface-card p-4">
                <h3 className="text-sm font-semibold text-[color:var(--text-primary)]">Executive Summary</h3>
                <p className="mt-2 rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_34%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_12%,var(--surface))] px-3 py-3 text-sm leading-6 text-[color:var(--text-primary)]">
                  {analysis.brief.executive_summary}
                </p>
                <div className="mt-4 space-y-3">
                  <div>
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Key Points
                    </p>
                    <div className="mt-2">{renderList(analysis.brief.key_points, "No key points provided.")}</div>
                  </div>
                  <div>
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Risks
                    </p>
                    <div className="mt-2">{renderList(analysis.brief.risks, "No risk notes provided.")}</div>
                  </div>
                  <div>
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Why This Matters
                    </p>
                    <div className="mt-2">
                      {renderList(analysis.brief.why_this_matters, "No strategic impact notes provided.")}
                    </div>
                  </div>
                </div>
              </div>

              <div className="surface-card p-4">
                <h3 className="text-sm font-semibold text-[color:var(--text-primary)]">OpenClaw Payload Preview</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Contract ID
                    </p>
                    <p className="mt-1 text-sm text-[color:var(--text-primary)]">
                      {analysis.workflow_payload.contractId || "N/A"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Customer
                    </p>
                    <p className="mt-1 text-sm text-[color:var(--text-primary)]">
                      {analysis.workflow_payload.customerName || "N/A"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Contract Amount
                    </p>
                    <p className="mt-1 text-sm text-[color:var(--text-primary)]">
                      {formatCurrency(analysis.workflow_payload.contractAmount, { detailed: true })}
                    </p>
                  </div>
                  <div>
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                      Payment Terms
                    </p>
                    <p className="mt-1 text-sm text-[color:var(--text-primary)]">
                      {analysis.workflow_payload.paymentTerms || "N/A"}
                    </p>
                  </div>
                </div>
                <details className="mt-4 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] p-3">
                  <summary className="cursor-pointer text-sm font-medium text-[color:var(--text-primary)]">
                    View full payload JSON
                  </summary>
                  <pre className="mt-3 max-h-48 overflow-auto text-xs text-[color:var(--text-muted)]">
                    {JSON.stringify(analysis.workflow_payload, null, 2)}
                  </pre>
                </details>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
