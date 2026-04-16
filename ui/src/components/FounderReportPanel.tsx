import type { ReadinessStatus, RiskLevel, RoutePriority } from "../types/api";
import { formatCurrency, humanize, priorityTone, riskTone, statusTone } from "../utils/format";
import { LoadingState } from "./LoadingState";
import { TonePill } from "./TonePill";

export interface FounderReportTopContract {
  contractId: string;
  customerName: string;
  reason: string;
  status?: ReadinessStatus;
  riskLevel?: RiskLevel;
}

export interface FounderReportMove {
  title: string;
  detail: string;
  priority: string;
  ownerHint: string | null;
}

export interface FounderReportGroupedIssue {
  issueCode: string;
  label: string;
  contractsAffected: number;
  estimatedValueAtRisk: number;
}

export interface FounderReportWorkflowOpportunity {
  title: string;
  detail: string;
  ownerLane: string;
  contractsAffected: number;
  priority: RoutePriority;
  issueLabel: string | null;
  estimatedValueAtRisk: number;
}

export interface FounderReportView {
  headline: string;
  subheadline: string;
  generatedAtLabel: string;
  scopeLine: string;
  portfolioNarrative: string;
  confidenceNarrative: string;
  portfolio: {
    totalContracts: number;
    ready: number;
    reviewRequired: number;
    blocked: number;
  };
  revenue: {
    totalContractedRevenue: number;
    highConfidenceRevenue: number;
    mediumConfidenceRevenue: number;
    lowConfidenceRevenue: number;
  };
  topFindings: string[];
  topContracts: FounderReportTopContract[];
  topMoves: FounderReportMove[];
  groupedIssues: FounderReportGroupedIssue[];
  workflowOpportunities: FounderReportWorkflowOpportunity[];
}

interface FounderReportPanelProps {
  open: boolean;
  loading: boolean;
  report: FounderReportView;
  onClose: () => void;
  onPrint: () => void;
}

function moveTone(priority: string): "neutral" | "success" | "warning" | "danger" {
  const normalized = priority.trim().toLowerCase();
  if (normalized === "high") {
    return "danger";
  }
  if (normalized === "low") {
    return "success";
  }
  if (normalized === "medium") {
    return "warning";
  }
  return "neutral";
}

export function FounderReportPanel({
  open,
  loading,
  report,
  onClose,
  onPrint,
}: FounderReportPanelProps) {
  if (!open) {
    return null;
  }

  return (
    <div className="founder-report-overlay fixed inset-0 z-[60] flex items-start justify-center bg-[color:rgba(4,10,18,0.64)] px-3 py-4 sm:px-6 sm:py-6">
      <button
        type="button"
        aria-label="Close Founder Report"
        className="founder-report-backdrop absolute inset-0 no-print"
        onClick={onClose}
      />

      <section className="founder-report-shell relative z-10 max-h-[94vh] w-full max-w-[1040px] overflow-y-auto rounded-2xl border border-[color:color-mix(in_srgb,var(--accent)_38%,var(--border))] bg-[color:var(--surface)] shadow-[0_40px_90px_-44px_rgba(5,12,24,0.9)]">
        <div className="no-print sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-[color:var(--border)] bg-[color:color-mix(in_srgb,var(--surface)_92%,var(--surface-elevated))] px-4 py-3 sm:px-6">
          <p className="text-sm font-semibold text-[color:var(--text-primary)]">Founder Operating Report</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onPrint}
              className="interactive-card rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_45%,var(--border))] bg-[color:var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[color:var(--text-primary)]"
            >
              Print / Save as PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-1.5 text-xs font-semibold text-[color:var(--text-primary)]"
            >
              Close report
            </button>
          </div>
        </div>

        <article className="founder-report-content space-y-5 px-4 pb-6 pt-5 sm:px-7 sm:pb-8 sm:pt-6">
          <header className="rounded-xl border border-[color:color-mix(in_srgb,var(--accent)_34%,var(--border))] bg-[linear-gradient(140deg,color-mix(in_srgb,var(--accent)_13%,var(--surface)),color-mix(in_srgb,var(--surface-elevated)_88%,var(--surface)))] p-4 sm:p-5">
            <p className="kicker">Executive Operating Memo</p>
            <h2 className="mt-2 text-2xl font-semibold leading-tight text-[color:var(--text-primary)]">
              {report.headline}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[color:var(--text-muted)]">{report.subheadline}</p>

            <div className="mt-3 flex flex-wrap gap-2">
              <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--text-primary)]">
                {report.generatedAtLabel}
              </span>
              <span className="data-pill border-[color:var(--border)] bg-[color:var(--surface)] text-[color:var(--text-primary)]">
                {report.scopeLine}
              </span>
            </div>
          </header>

          {loading ? (
            <LoadingState rows={6} />
          ) : (
            <>
              <section className="grid gap-4 md:grid-cols-2">
                <div className="surface-card p-4">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                    Portfolio Snapshot
                  </p>
                  <p className="mt-2 text-sm leading-6 text-[color:var(--text-primary)]">{report.portfolioNarrative}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                      <p className="text-xs text-[color:var(--text-muted)]">Contracts</p>
                      <p className="text-lg font-semibold text-[color:var(--text-primary)]">{report.portfolio.totalContracts}</p>
                    </div>
                    <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--success)_42%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_12%,var(--surface))] px-3 py-2">
                      <p className="text-xs text-[color:var(--text-muted)]">Ready</p>
                      <p className="text-lg font-semibold text-[color:var(--text-primary)]">{report.portfolio.ready}</p>
                    </div>
                    <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--warning)_44%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_12%,var(--surface))] px-3 py-2">
                      <p className="text-xs text-[color:var(--text-muted)]">Review Required</p>
                      <p className="text-lg font-semibold text-[color:var(--text-primary)]">{report.portfolio.reviewRequired}</p>
                    </div>
                    <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--danger)_44%,var(--border))] bg-[color:color-mix(in_srgb,var(--danger)_12%,var(--surface))] px-3 py-2">
                      <p className="text-xs text-[color:var(--text-muted)]">Blocked</p>
                      <p className="text-lg font-semibold text-[color:var(--text-primary)]">{report.portfolio.blocked}</p>
                    </div>
                  </div>
                </div>

                <div className="surface-card p-4">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                    Revenue Confidence Snapshot
                  </p>
                  <p className="mt-2 text-sm leading-6 text-[color:var(--text-primary)]">{report.confidenceNarrative}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                      <p className="text-xs text-[color:var(--text-muted)]">Contracted</p>
                      <p className="text-sm font-semibold text-[color:var(--text-primary)]">
                        {formatCurrency(report.revenue.totalContractedRevenue)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--success)_42%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_12%,var(--surface))] px-3 py-2">
                      <p className="text-xs text-[color:var(--text-muted)]">High Confidence</p>
                      <p className="text-sm font-semibold text-[color:var(--text-primary)]">
                        {formatCurrency(report.revenue.highConfidenceRevenue)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--warning)_44%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_12%,var(--surface))] px-3 py-2">
                      <p className="text-xs text-[color:var(--text-muted)]">Medium Confidence</p>
                      <p className="text-sm font-semibold text-[color:var(--text-primary)]">
                        {formatCurrency(report.revenue.mediumConfidenceRevenue)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--danger)_44%,var(--border))] bg-[color:color-mix(in_srgb,var(--danger)_12%,var(--surface))] px-3 py-2">
                      <p className="text-xs text-[color:var(--text-muted)]">Low Confidence</p>
                      <p className="text-sm font-semibold text-[color:var(--text-primary)]">
                        {formatCurrency(report.revenue.lowConfidenceRevenue)}
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              <section className="grid gap-4 md:grid-cols-2">
                <div className="surface-card p-4">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                    Top 3 Findings
                  </p>
                  {report.topFindings.length ? (
                    <ul className="mt-2 space-y-2">
                      {report.topFindings.slice(0, 3).map((finding, index) => (
                        <li
                          key={`${finding}-${index}`}
                          className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-sm leading-6 text-[color:var(--text-primary)]"
                        >
                          {finding}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-[color:var(--text-muted)]">No findings available.</p>
                  )}
                </div>

                <div className="surface-card p-4">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                    Top 3 Moves This Week
                  </p>
                  {report.topMoves.length ? (
                    <ul className="mt-2 space-y-2">
                      {report.topMoves.slice(0, 3).map((move, index) => (
                        <li
                          key={`${move.title}-${index}`}
                          className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-[color:var(--text-primary)]">{move.title}</p>
                            <TonePill label={`${humanize(move.priority)} Priority`} tone={moveTone(move.priority)} kind="priority" />
                          </div>
                          <p className="mt-1 text-sm text-[color:var(--text-muted)]">{move.detail}</p>
                          {move.ownerHint ? (
                            <p className="mt-1 text-xs text-[color:var(--text-muted)]">Owner: {move.ownerHint}</p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-[color:var(--text-muted)]">No recommended moves available.</p>
                  )}
                </div>
              </section>

              <section className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
                <div className="surface-card p-4">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                    Top Contracts Requiring Attention
                  </p>
                  {report.topContracts.length ? (
                    <ul className="mt-2 space-y-2">
                      {report.topContracts.slice(0, 5).map((contract, index) => (
                        <li
                          key={`${contract.contractId}-${index}`}
                          className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-[color:var(--text-primary)]">
                              {contract.customerName}
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {contract.status ? (
                                <TonePill label={humanize(contract.status)} tone={statusTone(contract.status)} kind="readiness" />
                              ) : null}
                              {contract.riskLevel ? (
                                <TonePill label={`${humanize(contract.riskLevel)} Risk`} tone={riskTone(contract.riskLevel)} kind="risk" />
                              ) : null}
                            </div>
                          </div>
                          <p className="mt-1 text-sm text-[color:var(--text-muted)]">{contract.reason}</p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-[color:var(--text-muted)]">No contracts requiring attention.</p>
                  )}
                </div>

                <div className="surface-card p-4">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                    Grouped Issue Watchlist
                  </p>
                  {report.groupedIssues.length ? (
                    <ul className="mt-2 space-y-2">
                      {report.groupedIssues.slice(0, 3).map((issue) => (
                        <li
                          key={issue.issueCode}
                          className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
                        >
                          <p className="text-sm font-semibold text-[color:var(--text-primary)]">{issue.label}</p>
                          <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                            {issue.contractsAffected} contracts • {formatCurrency(issue.estimatedValueAtRisk, { detailed: true })} at risk
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-[color:var(--text-muted)]">No grouped issue clusters in current scope.</p>
                  )}
                </div>
              </section>

              <section className="surface-card p-4">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  Execution Readiness & Workflow Opportunities
                </p>
                {report.workflowOpportunities.length ? (
                  <ul className="mt-2 space-y-2">
                    {report.workflowOpportunities.slice(0, 3).map((opportunity, index) => (
                      <li
                        key={`${opportunity.title}-${index}`}
                        className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[color:var(--text-primary)]">{opportunity.title}</p>
                          <TonePill
                            label={`${humanize(opportunity.priority)} Priority`}
                            tone={priorityTone(opportunity.priority)}
                            kind="priority"
                          />
                        </div>
                        <p className="mt-1 text-sm text-[color:var(--text-muted)]">{opportunity.detail}</p>
                        <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                          Owner: {opportunity.ownerLane} • Contracts: {opportunity.contractsAffected}
                          {opportunity.issueLabel ? ` • Issue: ${opportunity.issueLabel}` : ""}
                          {opportunity.estimatedValueAtRisk > 0
                            ? ` • Value at risk: ${formatCurrency(opportunity.estimatedValueAtRisk, { detailed: true })}`
                            : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-[color:var(--text-muted)]">
                    Workflow opportunities will appear as route actions are generated.
                  </p>
                )}
              </section>
            </>
          )}
        </article>
      </section>
    </div>
  );
}
