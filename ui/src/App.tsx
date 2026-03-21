import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActionPreviewDrawer } from "./components/ActionPreviewDrawer";
import { BulkSelectionTray } from "./components/BulkSelectionTray";
import { ContractAnalysisPanel } from "./components/ContractAnalysisPanel";
import { ErrorState } from "./components/ErrorState";
import { FounderSummarySection } from "./components/FounderSummarySection";
import { GroupedIssueCard } from "./components/GroupedIssueCard";
import { Header } from "./components/Header";
import { LoadingState } from "./components/LoadingState";
import { PriorityContractsTable } from "./components/PriorityContractsTable";
import { RouteActionCard } from "./components/RouteActionCard";
import { StatCard } from "./components/StatCard";
import { useTheme } from "./hooks/useTheme";
import { api } from "./services/api";
import type {
  ContractActionPreviewInput,
  ContractAnalysisResponse,
  ContractDetail,
  ExecutionPreview,
  FounderSummaryAttentionContract,
  FounderSummaryResponse,
  GroupedIssue,
  PortfolioDecisionSummaryResponse,
  PortfolioRouteActionsResponse,
  PortfolioSummary,
  RevenueConfidenceResponse,
  RouteAction,
} from "./types/api";
import { normalizeActionPreview } from "./utils/actionPreview";
import {
  applyDemoContractGuard,
  buildDemoSummaryLines,
  computePortfolioFromRevenue,
  filterFounderSummary,
  filterGroupedIssues,
  filterRevenueConfidence,
  filterRouteActions,
  hasContractIdsOutsideScope,
  percent,
  pickContractId,
  toAmountByContractId,
} from "./utils/dashboardData";
import { formatCurrency } from "./utils/format";
import {
  buildBatchSelectionPreviewPayload,
  buildGroupedIssueBatchPreviewPayload,
  buildRecommendedActionPreviewPayload,
  buildRouteActionPreviewPayload,
  type BatchSelectionIssue,
  type PreviewExecutionParams,
} from "./utils/previewPayloads";

export default function App() {
  const { theme, toggleTheme } = useTheme();

  const [decisionSummary, setDecisionSummary] = useState<PortfolioDecisionSummaryResponse | null>(null);
  const [contracts, setContracts] = useState<ContractDetail[]>([]);
  const [founderSummary, setFounderSummary] = useState<FounderSummaryResponse | null>(null);
  const [routeActions, setRouteActions] = useState<PortfolioRouteActionsResponse | null>(null);
  const [revenueConfidence, setRevenueConfidence] = useState<RevenueConfidenceResponse | null>(null);
  const [analysis, setAnalysis] = useState<ContractAnalysisResponse | null>(null);

  const [selectedContractId, setSelectedContractId] = useState("");
  const selectedContractIdRef = useRef("");

  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [contractsLoading, setContractsLoading] = useState(true);
  const [contractsError, setContractsError] = useState<string | null>(null);

  const [actionsLoading, setActionsLoading] = useState(true);
  const [actionsError, setActionsError] = useState<string | null>(null);

  const [revenueLoading, setRevenueLoading] = useState(true);
  const [revenueError, setRevenueError] = useState<string | null>(null);

  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [previewingRecommendedActionKey, setPreviewingRecommendedActionKey] = useState<string | null>(null);

  const [founderSummaryLoading, setFounderSummaryLoading] = useState(true);
  const [founderSummaryError, setFounderSummaryError] = useState<string | null>(null);

  const [actionPreviewOpen, setActionPreviewOpen] = useState(false);
  const [actionPreviewLoading, setActionPreviewLoading] = useState(false);
  const [actionPreviewError, setActionPreviewError] = useState<string | null>(null);
  const [actionPreviewContextLabel, setActionPreviewContextLabel] = useState<string>("");
  const [actionPreviewData, setActionPreviewData] = useState<ExecutionPreview | null>(null);
  const [activePreviewKey, setActivePreviewKey] = useState<string | null>(null);
  const [batchSelectedContractIds, setBatchSelectedContractIds] = useState<string[]>([]);
  const [batchSelectionSource, setBatchSelectionSource] = useState<"grouped_issue" | "manual" | null>(null);
  const [batchSelectionIssue, setBatchSelectionIssue] = useState<BatchSelectionIssue | null>(null);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const lastPreviewRunRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    selectedContractIdRef.current = selectedContractId;
  }, [selectedContractId]);

  useEffect(() => {
    if (batchSelectedContractIds.length === 0) {
      setBatchSelectionSource(null);
      setBatchSelectionIssue(null);
    }
  }, [batchSelectedContractIds.length]);

  const loadAnalysis = useCallback(async (contractId: string) => {
    if (!contractId) {
      setAnalysis(null);
      setAnalysisLoading(false);
      setAnalysisError(null);
      return;
    }
    setAnalysisLoading(true);
    setAnalysisError(null);
    try {
      const response = await api.getContractAnalysis(contractId);
      setAnalysis(response);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load contract analysis.";
      setAnalysisError(message);
    } finally {
      setAnalysisLoading(false);
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setIsRefreshing(true);
    setSummaryLoading(true);
    setContractsLoading(true);
    setActionsLoading(true);
    setRevenueLoading(true);
    setFounderSummaryLoading(true);

    setSummaryError(null);
    setContractsError(null);
    setActionsError(null);
    setRevenueError(null);
    setFounderSummaryError(null);

    const [summaryResult, contractsResult, actionsResult, revenueResult, founderSummaryResult] = await Promise.allSettled([
      api.getDecisionSummary(),
      api.getContracts(),
      api.getRouteActions(),
      api.getRevenueConfidence(),
      api.getFounderSummary(),
    ]);

    let nextContracts: ContractDetail[] = [];
    let nextSummaryForSelection: PortfolioDecisionSummaryResponse | null = null;
    let filteredGroupedIssuesForSelection: GroupedIssue[] = [];
    let contractIdSet = new Set<string>();
    let amountByContractId = new Map<string, number>();
    let demoGuardApplied = false;
    let filteredPortfolio: PortfolioSummary = {
      total_contracts: 0,
      ready: 0,
      review_required: 0,
      blocked: 0,
    };

    if (contractsResult.status === "fulfilled") {
      const fetchedContracts = contractsResult.value.items.filter(
        (item): item is ContractDetail => Boolean(item.uuid),
      );
      const guardResult = applyDemoContractGuard(fetchedContracts);
      nextContracts = guardResult.contracts;
      demoGuardApplied = guardResult.guardApplied;
      contractIdSet = new Set(nextContracts.map((contract) => contract.uuid as string));
      amountByContractId = toAmountByContractId(nextContracts);
      setContracts(nextContracts);
      setContractsError(null);
    } else {
      setContractsError(
        contractsResult.reason instanceof Error ? contractsResult.reason.message : "Failed to load contracts.",
      );
      setContracts([]);
    }
    setContractsLoading(false);

    if (revenueResult.status === "fulfilled") {
      const revenueNeedsGuard = demoGuardApplied || hasContractIdsOutsideScope(
        revenueResult.value.contracts.map((contract) => contract.contract_id),
        contractIdSet,
      );
      demoGuardApplied = revenueNeedsGuard;
      const filteredRevenue = revenueNeedsGuard
        ? filterRevenueConfidence(revenueResult.value, contractIdSet)
        : revenueResult.value;
      filteredPortfolio = computePortfolioFromRevenue(nextContracts, filteredRevenue.contracts);
      setRevenueConfidence(filteredRevenue);
      setRevenueError(null);
    } else {
      setRevenueError(
        revenueResult.reason instanceof Error ? revenueResult.reason.message : "Failed to load revenue confidence.",
      );
      setRevenueConfidence(null);
      filteredPortfolio = {
        total_contracts: nextContracts.length,
        ready: 0,
        review_required: 0,
        blocked: 0,
      };
    }
    setRevenueLoading(false);

    if (summaryResult.status === "fulfilled") {
      const summaryContractIds = [
        ...summaryResult.value.top_priority_contracts.map((contract) => contract.contract_id),
        ...summaryResult.value.grouped_issues.flatMap((issue) => issue.contract_ids),
      ];
      const summaryNeedsGuard = demoGuardApplied || hasContractIdsOutsideScope(summaryContractIds, contractIdSet);
      demoGuardApplied = summaryNeedsGuard;

      if (summaryNeedsGuard) {
        const filteredGroupedIssues = filterGroupedIssues(
          summaryResult.value.grouped_issues,
          contractIdSet,
          amountByContractId,
        );
        filteredGroupedIssuesForSelection = filteredGroupedIssues;

        const filteredTopPriorityContracts = summaryResult.value.top_priority_contracts.filter((contract) =>
          contractIdSet.has(contract.contract_id),
        );

        nextSummaryForSelection = {
          ...summaryResult.value,
          portfolio: filteredPortfolio,
          grouped_issues: filteredGroupedIssues,
          top_priority_contracts: filteredTopPriorityContracts,
          summary: buildDemoSummaryLines(filteredPortfolio, filteredGroupedIssues),
        };
      } else {
        nextSummaryForSelection = summaryResult.value;
        filteredGroupedIssuesForSelection = summaryResult.value.grouped_issues;
        filteredPortfolio = summaryResult.value.portfolio;
      }

      setDecisionSummary(nextSummaryForSelection);
      setSummaryError(null);
    } else {
      setSummaryError(summaryResult.reason instanceof Error ? summaryResult.reason.message : "Failed to load summary.");
      setDecisionSummary(null);
    }
    setSummaryLoading(false);

    if (actionsResult.status === "fulfilled") {
      const actionContractIds = [
        ...actionsResult.value.actions.flatMap((action) => action.contract_ids),
        ...actionsResult.value.grouped_issues.flatMap((issue) => issue.contract_ids),
      ];
      const actionsNeedGuard = demoGuardApplied || hasContractIdsOutsideScope(actionContractIds, contractIdSet);
      demoGuardApplied = actionsNeedGuard;
      const nextRouteActions = actionsNeedGuard
        ? filterRouteActions(actionsResult.value, contractIdSet, amountByContractId, filteredPortfolio)
        : actionsResult.value;
      setRouteActions(nextRouteActions);
      setActionsError(null);
    } else {
      setActionsError(actionsResult.reason instanceof Error ? actionsResult.reason.message : "Failed to load route actions.");
      setRouteActions(null);
    }
    setActionsLoading(false);

    if (founderSummaryResult.status === "fulfilled") {
      const founderContractIds = (founderSummaryResult.value.top_contracts_requiring_attention ?? [])
        .map((contract) => contract.contract_id)
        .filter((contractId): contractId is string => Boolean(contractId));
      const founderNeedsGuard = demoGuardApplied || hasContractIdsOutsideScope(founderContractIds, contractIdSet);
      const nextFounderSummary = founderNeedsGuard
        ? filterFounderSummary(founderSummaryResult.value, contractIdSet)
        : founderSummaryResult.value;
      setFounderSummary(nextFounderSummary);
      setFounderSummaryError(null);
    } else {
      setFounderSummary(null);
      setFounderSummaryError(
        founderSummaryResult.reason instanceof Error
          ? founderSummaryResult.reason.message
          : "Failed to load founder summary.",
      );
    }
    setFounderSummaryLoading(false);

    setBatchSelectedContractIds((previous) => previous.filter((contractId) => contractIdSet.has(contractId)));
    setBatchSelectionIssue((previous) => {
      if (!previous) {
        return null;
      }
      const match = filteredGroupedIssuesForSelection.find((issue) => issue.issue_code === previous.issueCode);
      if (!match) {
        return null;
      }
      return {
        issueCode: match.issue_code,
        issueLabel: match.label,
        estimatedValueAtRisk: match.estimated_value_at_risk,
      };
    });

    const nextContractId = pickContractId(nextContracts, nextSummaryForSelection, selectedContractIdRef.current);
    setSelectedContractId(nextContractId);
    await loadAnalysis(nextContractId);

    setIsRefreshing(false);
  }, [loadAnalysis]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const onSelectContract = useCallback(
    (contractId: string) => {
      setSelectedContractId(contractId);
      void loadAnalysis(contractId);
    },
    [loadAnalysis],
  );

  const portfolio = decisionSummary?.portfolio;
  const groupedIssues = decisionSummary?.grouped_issues ?? [];
  const priorityContracts = decisionSummary?.top_priority_contracts ?? [];
  const summaryLines = decisionSummary?.summary ?? [];
  const actions = routeActions?.actions ?? [];
  const portfolioLeadSummary = summaryLines[0] ?? "Portfolio readiness strip will update as curated demo data arrives.";
  const sampleContractId = useMemo(() => pickContractId(contracts, decisionSummary, ""), [contracts, decisionSummary]);
  const founderSummaryFallback = useMemo(() => {
    const portfolioHealthSnapshot = portfolio
      ? `Current curated demo portfolio: ${portfolio.ready} ready, ${portfolio.review_required} review required, ${portfolio.blocked} blocked.`
      : "Portfolio health snapshot is syncing.";

    const revenueSnapshot = revenueConfidence
      ? `High confidence revenue ${formatCurrency(revenueConfidence.high_confidence_revenue)} out of ${formatCurrency(revenueConfidence.total_contracted_revenue)} contracted.`
      : "Revenue confidence snapshot is loading.";

    const confidenceSnapshot = revenueConfidence?.summary?.[0] || "Confidence distribution unavailable.";

    const topFindings = groupedIssues.length
      ? groupedIssues.slice(0, 3).map((issue) => `${issue.label} impacts ${issue.count} contracts.`)
      : ["No grouped issue hotspots detected in current scope."];

    const recommendedMoves = priorityContracts.length
      ? priorityContracts.slice(0, 3).map((contract) => contract.reason)
      : ["Continue monitoring contract readiness and risk signals."];

    const topContracts: FounderSummaryAttentionContract[] = priorityContracts.slice(0, 5).map((contract) => ({
      contract_id: contract.contract_id,
      customer_name: contract.customer_name,
      reason: contract.reason,
      status: contract.status,
      risk_level: contract.risk_level,
    }));

    return {
      headline: "What matters in the next 20 seconds",
      subheadline: "Leadership snapshot for the curated demo scope.",
      portfolioHealthSnapshot,
      revenueSnapshot,
      confidenceSnapshot,
      topFindings,
      recommendedMoves,
      topContracts,
    };
  }, [groupedIssues, portfolio, priorityContracts, revenueConfidence]);
  const selectedBatchSet = useMemo(() => new Set(batchSelectedContractIds), [batchSelectedContractIds]);
  const contractAmountById = useMemo(() => toAmountByContractId(contracts), [contracts]);
  const batchEstimatedValueAtRisk = useMemo(() => {
    if (batchSelectionSource === "grouped_issue" && batchSelectionIssue) {
      return batchSelectionIssue.estimatedValueAtRisk;
    }
    return batchSelectedContractIds.reduce((sum, contractId) => sum + (contractAmountById.get(contractId) ?? 0), 0);
  }, [batchSelectedContractIds, batchSelectionIssue, batchSelectionSource, contractAmountById]);
  const batchSourceLabel = batchSelectionSource === "grouped_issue"
    ? "Grouped issue batch"
    : "Manual selected contract batch";

  const topCards = useMemo(
    () => [
      {
        label: "Total Contracts",
        value: portfolio?.total_contracts ?? "—",
        tone: "neutral" as const,
      },
      {
        label: "Ready",
        value: portfolio?.ready ?? "—",
        tone: "success" as const,
      },
      {
        label: "Review Required",
        value: portfolio?.review_required ?? "—",
        tone: "warning" as const,
      },
      {
        label: "Blocked",
        value: portfolio?.blocked ?? "—",
        tone: "danger" as const,
      },
      {
        label: "High-Confidence Revenue",
        value: revenueConfidence ? formatCurrency(revenueConfidence.high_confidence_revenue) : "—",
        helper: revenueConfidence ? `of ${formatCurrency(revenueConfidence.total_contracted_revenue)} contracted` : undefined,
        tone: "neutral" as const,
      },
    ],
    [portfolio, revenueConfidence],
  );

  const clearBatchSelection = useCallback(() => {
    setBatchSelectedContractIds([]);
    setBatchSelectionIssue(null);
    setBatchSelectionSource(null);
  }, []);

  const onSelectIssueContracts = useCallback((issue: GroupedIssue) => {
    setBatchSelectedContractIds(issue.contract_ids);
    setBatchSelectionSource("grouped_issue");
    setBatchSelectionIssue({
      issueCode: issue.issue_code,
      issueLabel: issue.label,
      estimatedValueAtRisk: issue.estimated_value_at_risk,
    });
  }, []);

  const onToggleManualBatchSelection = useCallback((contractId: string) => {
    setBatchSelectionSource("manual");
    setBatchSelectionIssue(null);
    setBatchSelectedContractIds((previous) => {
      const exists = previous.includes(contractId);
      if (exists) {
        return previous.filter((item) => item !== contractId);
      }
      return [...previous, contractId];
    });
  }, []);

  const onLoadSampleContract = useCallback(() => {
    if (!sampleContractId) {
      return;
    }
    setSelectedContractId(sampleContractId);
    void loadAnalysis(sampleContractId);
  }, [sampleContractId, loadAnalysis]);

  const executeActionPreview = useCallback(
    async (params: PreviewExecutionParams) => {
      setActionPreviewOpen(true);
      setActionPreviewLoading(true);
      setActionPreviewError(null);
      setActionPreviewContextLabel(params.contextLabel);
      setActivePreviewKey(params.key);
      if (params.recommendedActionKey) {
        setPreviewingRecommendedActionKey(params.recommendedActionKey);
      }

      try {
        const response = params.isBatch
          ? await api.previewBatchAction(params.request)
          : await api.previewAction(params.request);
        setActionPreviewData(normalizeActionPreview(response, params.fallback));
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to load action preview.";
        setActionPreviewError(message);
      } finally {
        setActionPreviewLoading(false);
        setActivePreviewKey(null);
        setPreviewingRecommendedActionKey(null);
      }
    },
    [],
  );

  const runPreview = useCallback((params: PreviewExecutionParams) => {
    const run = () => void executeActionPreview(params);
    lastPreviewRunRef.current = run;
    run();
  }, [executeActionPreview]);

  const onPreviewRouteAction = useCallback(
    (action: RouteAction) => {
      runPreview(buildRouteActionPreviewPayload(action));
    },
    [runPreview],
  );

  const onPreviewBatchIssue = useCallback(
    (issue: GroupedIssue) => {
      setBatchSelectedContractIds(issue.contract_ids);
      setBatchSelectionSource("grouped_issue");
      setBatchSelectionIssue({
        issueCode: issue.issue_code,
        issueLabel: issue.label,
        estimatedValueAtRisk: issue.estimated_value_at_risk,
      });

      runPreview(buildGroupedIssueBatchPreviewPayload(issue));
    },
    [runPreview],
  );

  const onPreviewRecommendedAction = useCallback(
    (action: ContractActionPreviewInput) => {
      if (!selectedContractId) {
        return;
      }
      runPreview(buildRecommendedActionPreviewPayload(action, selectedContractId));
    },
    [runPreview, selectedContractId],
  );

  const onPreviewBatchSelection = useCallback(() => {
    if (!batchSelectedContractIds.length) {
      return;
    }
    runPreview(buildBatchSelectionPreviewPayload({
      selectedContractIds: batchSelectedContractIds,
      selectionSource: batchSelectionSource,
      selectionIssue: batchSelectionIssue,
    }));
  }, [
    batchSelectedContractIds,
    batchSelectionIssue,
    batchSelectionSource,
    runPreview,
  ]);

  return (
    <main className={`min-h-screen ${batchSelectedContractIds.length ? "pb-36" : "pb-10"}`}>
      <div className="mx-auto max-w-[1280px] space-y-6 px-4 pt-6 sm:px-6 lg:px-8">
        <Header
          theme={theme}
          isRefreshing={isRefreshing}
          onToggleTheme={toggleTheme}
          onRefresh={() => void loadDashboard()}
        />

        <section className="panel-strong p-5 sm:p-6">
          {summaryLoading ? (
            <LoadingState rows={2} compact />
          ) : (
            <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr] lg:items-center">
              <div>
                <p className="kicker">Portfolio Readiness Strip</p>
                <p className="mt-2 text-lg font-semibold leading-8 text-[color:var(--text-primary)]">
                  {portfolioLeadSummary}
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--success)_46%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_16%,var(--surface))] p-3">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">Ready</p>
                  <p className="mt-1 text-xl font-semibold text-[color:var(--text-primary)]">{portfolio?.ready ?? "—"}</p>
                  <p className="text-xs text-[color:var(--text-muted)]">{percent(portfolio?.ready, portfolio?.total_contracts)} of demo scope</p>
                </div>
                <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--warning)_46%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_16%,var(--surface))] p-3">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">Review Required</p>
                  <p className="mt-1 text-xl font-semibold text-[color:var(--text-primary)]">{portfolio?.review_required ?? "—"}</p>
                  <p className="text-xs text-[color:var(--text-muted)]">{percent(portfolio?.review_required, portfolio?.total_contracts)} of demo scope</p>
                </div>
                <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--danger)_46%,var(--border))] bg-[color:color-mix(in_srgb,var(--danger)_16%,var(--surface))] p-3">
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">Blocked</p>
                  <p className="mt-1 text-xl font-semibold text-[color:var(--text-primary)]">{portfolio?.blocked ?? "—"}</p>
                  <p className="text-xs text-[color:var(--text-muted)]">{percent(portfolio?.blocked, portfolio?.total_contracts)} of demo scope</p>
                </div>
              </div>
            </div>
          )}
        </section>

        <FounderSummarySection
          summary={founderSummary}
          loading={founderSummaryLoading}
          error={founderSummaryError}
          fallback={founderSummaryFallback}
          onRetry={() => void loadDashboard()}
        />

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {topCards.map((card) => (
            <StatCard key={card.label} label={card.label} value={card.value} helper={card.helper} tone={card.tone} />
          ))}
        </section>

        {(summaryError || contractsError || revenueError) && !decisionSummary && !contracts.length ? (
          <ErrorState
            title="Dashboard data is unavailable"
            message={[summaryError, contractsError, revenueError].filter(Boolean).join(" | ")}
            onRetry={() => void loadDashboard()}
          />
        ) : null}

        <section className="panel p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="kicker">Portfolio Lens</p>
              <h2 className="section-title mt-1">Portfolio Summary</h2>
              <p className="section-note">Readiness narrative and grouped issue signals across the curated demo scope.</p>
            </div>
          </div>

          {summaryLoading ? <LoadingState rows={4} /> : null}
          {!summaryLoading && summaryError ? (
            <ErrorState title="Portfolio summary failed" message={summaryError} onRetry={() => void loadDashboard()} />
          ) : null}
          {!summaryLoading && !summaryError ? (
            <div className="space-y-5">
              <div className="surface-card p-4">
                {summaryLines.length ? (
                  <ul className="space-y-2">
                    {summaryLines.map((line, index) => (
                      <li
                        key={`${line}-${index}`}
                        className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-sm leading-6 text-[color:var(--text-primary)]"
                      >
                        • {line}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-[color:var(--text-muted)]">No summary lines were returned.</p>
                )}
              </div>

              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {groupedIssues.length ? (
                  groupedIssues.map((issue) => (
                    <GroupedIssueCard
                      key={issue.issue_code}
                      issue={issue}
                      onInspect={(contractId) => onSelectContract(contractId)}
                      onPreviewBatch={onPreviewBatchIssue}
                      previewingBatch={activePreviewKey === `batch:${issue.issue_code}`}
                      onSelectAffectedContracts={onSelectIssueContracts}
                      onClearSelection={clearBatchSelection}
                      isSelectedForBatch={
                        batchSelectionSource === "grouped_issue" &&
                        batchSelectionIssue?.issueCode === issue.issue_code &&
                        issue.contract_ids.every((contractId) => selectedBatchSet.has(contractId))
                      }
                    />
                  ))
                ) : (
                  <p className="rounded-xl border border-dashed border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-4 py-8 text-sm text-[color:var(--text-muted)]">
                    No grouped issues identified.
                  </p>
                )}
              </div>
            </div>
          ) : null}
        </section>

        <section className="panel p-6">
          <p className="kicker">Contract Queue</p>
          <h2 className="section-title mt-1">Top Priority Contracts</h2>
          <p className="section-note">
            Click a priority contract from the curated demo scope to load contract-level analysis.
          </p>

          <div className="mt-4">
            {summaryLoading || contractsLoading ? <LoadingState rows={3} /> : null}
            {!summaryLoading && !contractsLoading && summaryError ? (
              <ErrorState title="Unable to load priority contracts" message={summaryError} onRetry={() => void loadDashboard()} />
            ) : null}
            {!summaryLoading && !contractsLoading && !summaryError ? (
              <PriorityContractsTable
                contracts={priorityContracts}
                selectedContractId={selectedContractId}
                selectedBatchContractIds={batchSelectedContractIds}
                onSelectContract={onSelectContract}
                onToggleBatchSelection={onToggleManualBatchSelection}
              />
            ) : null}
          </div>
        </section>

        <ContractAnalysisPanel
          contracts={contracts}
          selectedContractId={selectedContractId}
          analysis={analysis}
          loading={analysisLoading}
          error={analysisError}
          sampleContractId={sampleContractId}
          onSelectContract={onSelectContract}
          onLoadSampleContract={onLoadSampleContract}
          onPreviewRecommendedAction={onPreviewRecommendedAction}
          previewingRecommendedActionKey={previewingRecommendedActionKey}
          onRetry={() => void loadAnalysis(selectedContractId)}
        />

        <section className="panel p-6">
          <p className="kicker">Operations Routing</p>
          <h2 className="section-title mt-1">Route Actions</h2>
          <p className="section-note">
            Curated demo portfolio actions and orchestration payloads ready for OpenClaw routing.
          </p>

          <div className="mt-4">
            {actionsLoading ? <LoadingState rows={4} /> : null}
            {!actionsLoading && actionsError ? (
              <ErrorState title="Unable to load route actions" message={actionsError} onRetry={() => void loadDashboard()} />
            ) : null}
            {!actionsLoading && !actionsError ? (
              <div className="grid gap-3 md:grid-cols-2">
                {actions.length ? (
                  actions.map((action, index) => (
                    <RouteActionCard
                      key={`${action.type}-${index}`}
                      action={action}
                      onPreviewExecution={onPreviewRouteAction}
                      previewing={activePreviewKey === `route:${action.type}:${action.issue_code ?? "none"}`}
                    />
                  ))
                ) : (
                  <p className="rounded-xl border border-dashed border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-4 py-8 text-sm text-[color:var(--text-muted)]">
                    No route actions were returned.
                  </p>
                )}
              </div>
            ) : null}
          </div>
        </section>

        <ActionPreviewDrawer
          open={actionPreviewOpen}
          loading={actionPreviewLoading}
          error={actionPreviewError}
          preview={actionPreviewData}
          contextLabel={actionPreviewContextLabel}
          onClose={() => setActionPreviewOpen(false)}
          onRetry={() => {
            if (lastPreviewRunRef.current) {
              lastPreviewRunRef.current();
            }
          }}
        />

        <BulkSelectionTray
          selectedCount={batchSelectedContractIds.length}
          issueLabel={batchSelectionIssue?.issueLabel || null}
          estimatedValueAtRisk={batchSelectedContractIds.length ? batchEstimatedValueAtRisk : undefined}
          sourceLabel={batchSourceLabel}
          previewing={Boolean(activePreviewKey?.startsWith("batch-tray:"))}
          onPreview={onPreviewBatchSelection}
          onClear={clearBatchSelection}
        />
      </div>
    </main>
  );
}
