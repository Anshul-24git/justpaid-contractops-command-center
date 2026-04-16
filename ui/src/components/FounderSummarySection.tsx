import type { FounderSummaryAttentionContract, FounderSummaryResponse } from "../types/api";
import { ErrorState } from "./ErrorState";
import { LoadingState } from "./LoadingState";
import { TonePill } from "./TonePill";
import { formatCurrency, humanize } from "../utils/format";
import {
  normalizeRecommendedMoves,
  normalizeTopContracts,
  normalizeTopFindings,
  toText,
} from "../utils/founderSummary";

interface FounderSummaryFallback {
  headline: string;
  subheadline: string;
  portfolioHealthSnapshot: string;
  revenueSnapshot: string;
  confidenceSnapshot: string;
  topFindings: string[];
  recommendedMoves: string[];
  topContracts: FounderSummaryAttentionContract[];
}

interface FounderSummarySectionProps {
  summary: FounderSummaryResponse | null;
  loading: boolean;
  error: string | null;
  fallback: FounderSummaryFallback;
  onRetry: () => void;
}

export function FounderSummarySection({
  summary,
  loading,
  error,
  fallback,
  onRetry,
}: FounderSummarySectionProps) {
  const headline = toText(summary?.headline, fallback.headline);
  const subheadline = toText(summary?.subheadline, fallback.subheadline);
  const portfolioFromBackend = summary?.portfolio_health;
  const revenueFromBackend = summary?.revenue_view;

  const backendPortfolioNarrative = typeof portfolioFromBackend?.total_contracts === "number"
    ? `Portfolio is ${portfolioFromBackend.ready ?? 0} ready, ${portfolioFromBackend.review_required ?? 0} review required, ${portfolioFromBackend.blocked ?? 0} blocked across ${portfolioFromBackend.total_contracts} contracts.`
    : null;
  const backendRevenueNarrative = typeof revenueFromBackend?.total_contracted_revenue === "number"
    ? `High confidence revenue ${formatCurrency(revenueFromBackend.high_confidence_revenue)} out of ${formatCurrency(revenueFromBackend.total_contracted_revenue)} contracted.`
    : null;
  const backendConfidenceNarrative = revenueFromBackend
    ? `Confidence mix: ${formatCurrency(revenueFromBackend.high_confidence_revenue)} high, ${formatCurrency(revenueFromBackend.medium_confidence_revenue)} medium, ${formatCurrency(revenueFromBackend.low_confidence_revenue)} low.`
    : null;

  const portfolioHealthSnapshot = toText(
    summary?.portfolio_health_snapshot ?? backendPortfolioNarrative,
    fallback.portfolioHealthSnapshot,
  );
  const revenueSnapshot = toText(
    summary?.revenue_snapshot ?? backendRevenueNarrative,
    fallback.revenueSnapshot,
  );
  const confidenceSnapshot = toText(
    summary?.confidence_snapshot ?? backendConfidenceNarrative,
    fallback.confidenceSnapshot,
  );

  const topFindings = normalizeTopFindings(summary?.top_findings, fallback.topFindings);
  const recommendedMoves = normalizeRecommendedMoves(summary?.recommended_moves, fallback.recommendedMoves);
  const topContracts = normalizeTopContracts(
    summary?.top_contracts ?? summary?.top_contracts_requiring_attention,
    fallback.topContracts,
  );

  return (
    <section className="panel p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="kicker">Founder Summary</p>
          <h2 className="section-title mt-1">{headline}</h2>
          <p className="section-note">{subheadline}</p>
        </div>
        <TonePill label="20 Second View" kind="execution" tone="success" />
      </div>

      <div className="mt-4">
        {loading ? <LoadingState rows={4} /> : null}
        {error ? (
          <div className="mb-4">
            <ErrorState
              title="Founder summary unavailable"
              message={`${error}. Showing live dashboard fallback narrative.`}
              onRetry={onRetry}
            />
          </div>
        ) : null}
      </div>

      {!loading ? (
        <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
          <div className="space-y-4">
            <div className="surface-card p-4">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                Portfolio Health Snapshot
              </p>
              <p className="mt-2 text-sm leading-6 text-[color:var(--text-primary)]">{portfolioHealthSnapshot}</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="surface-card p-4">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  Revenue Snapshot
                </p>
                <p className="mt-2 text-sm leading-6 text-[color:var(--text-primary)]">{revenueSnapshot}</p>
              </div>
              <div className="surface-card p-4">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  Confidence Snapshot
                </p>
                <p className="mt-2 text-sm leading-6 text-[color:var(--text-primary)]">{confidenceSnapshot}</p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="surface-card p-4">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  Top Findings
                </p>
                {topFindings.length ? (
                  <ul className="mt-2 space-y-2">
                    {topFindings.slice(0, 3).map((finding, index) => (
                      <li
                        key={`${finding}-${index}`}
                        className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-sm text-[color:var(--text-primary)]"
                      >
                        {finding}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-[color:var(--text-muted)]">No data available</p>
                )}
              </div>

              <div className="surface-card p-4">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                  Recommended Moves
                </p>
                {recommendedMoves.length ? (
                  <ul className="mt-2 space-y-2">
                    {recommendedMoves.slice(0, 3).map((move, index) => (
                      <li
                        key={`${move.title}-${index}`}
                        className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-[color:var(--text-primary)]"
                      >
                        <div className="text-sm font-medium">{move.title}</div>
                        <div className="text-sm opacity-70">{move.detail}</div>
                        <div className="text-xs opacity-80">Priority: {humanize(move.priority)}</div>
                        {move.ownerHint ? (
                          <div className="text-xs opacity-70">Owner: {move.ownerHint}</div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-[color:var(--text-muted)]">No data available</p>
                )}
              </div>
            </div>
          </div>

          <div className="surface-card p-4">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
              Top Contracts Requiring Attention
            </p>
            {topContracts.length ? (
              <ul className="mt-2 space-y-2">
                {topContracts.slice(0, 5).map((contract, index) => (
                  <li
                    key={`${contract.contract_id || contract.title || contract.customer_name || "contract"}-${index}`}
                    className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
                  >
                    <p className="text-sm font-semibold text-[color:var(--text-primary)]">
                      {contract.customer_name || contract.title || contract.contract_id || "Contract"}
                    </p>
                    <p className="mt-1 text-xs text-[color:var(--text-muted)]">{contract.reason || "Needs operator attention."}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {contract.status ? (
                        <TonePill label={humanize(contract.status)} tone="warning" kind="readiness" />
                      ) : null}
                      {contract.risk_level ? (
                        <TonePill label={`${humanize(contract.risk_level)} Risk`} tone="danger" kind="risk" />
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-[color:var(--text-muted)]">No data available</p>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
