import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActionPreviewDrawer } from "./components/ActionPreviewDrawer";
import { AgentBackbonePanel } from "./components/AgentBackbonePanel";
import { APIWatchdogPanel } from "./components/APIWatchdogPanel";
import { BriefingLoopPanel } from "./components/BriefingLoopPanel";
import { BulkSelectionTray } from "./components/BulkSelectionTray";
import { ContractAnalysisPanel } from "./components/ContractAnalysisPanel";
import { DemoReadinessPanel } from "./components/DemoReadinessPanel";
import { ErrorState } from "./components/ErrorState";
import { ExecutiveCopilotPanel } from "./components/ExecutiveCopilotPanel";
import { ExecutionFocusPanel } from "./components/ExecutionFocusPanel";
import {
  FounderReportPanel,
  type FounderReportView,
} from "./components/FounderReportPanel";
import { FounderSummarySection } from "./components/FounderSummarySection";
import { FounderActionConsole } from "./components/FounderActionConsole";
import { GuidedAgentPanel } from "./components/GuidedAgentPanel";
import { LoadingState } from "./components/LoadingState";
import { PriorityContractsTable } from "./components/PriorityContractsTable";
import { TimelineOverviewPanel } from "./components/TimelineOverviewPanel";
import { TonePill } from "./components/TonePill";
import { useTheme } from "./hooks/useTheme";
import { api } from "./services/api";
import type {
  APIWatchdogOverviewResponse,
  ContractActionPreviewInput,
  ContractAnalysisResponse,
  ContractDetail,
  ExecutionPreview,
  FounderSummaryAttentionContract,
  FounderSummaryResponse,
  GroupedIssue,
  OpenClawTriggerResponse,
  PortfolioDecisionSummaryResponse,
  PortfolioRouteActionsResponse,
  PortfolioSummary,
  RevenueConfidenceResponse,
  RouteAction,
  TimelineOverviewResponse,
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
import { humanize } from "./utils/format";
import {
  normalizeRecommendedMoves,
  normalizeTopContracts,
  normalizeTopFindings,
  toText,
} from "./utils/founderSummary";
import {
  buildBatchSelectionPreviewPayload,
  buildGroupedIssueBatchPreviewPayload,
  buildRecommendedActionPreviewPayload,
  buildRouteActionPreviewPayload,
  type BatchSelectionIssue,
  type PreviewExecutionParams,
} from "./utils/previewPayloads";

type AppView = "snapshot" | "ask_agent" | "execution";

const APP_VIEW_OPTIONS: Array<{
  key: AppView;
  label: string;
  note: string;
}> = [
  {
    key: "snapshot",
    label: "Snapshot",
    note: "See risk quickly: scope, readiness, revenue pressure, and top contract to review.",
  },
  {
    key: "ask_agent",
    label: "Ask the Agent",
    note: "Turn one instruction into a focused plan with drafts and follow-up checkpoints.",
  },
  {
    key: "execution",
    label: "Execution",
    note: "Stage actions and show simulation-vs-live handoff truth before running.",
  },
];

function formatCompactId(value: string): string {
  if (value.length <= 14) {
    return value;
  }
  return `${value.slice(0, 8)}…${value.slice(-4)}`;
}

export default function App() {
  const { toggleTheme } = useTheme();
  const openClawSendGuardEnabled = import.meta.env.VITE_ENABLE_OPENCLAW_SEND === "true";
  const openClawLiveHandoffVerifiedSeed = import.meta.env.VITE_OPENCLAW_LIVE_HANDOFF_VERIFIED === "true";

  const [decisionSummary, setDecisionSummary] = useState<PortfolioDecisionSummaryResponse | null>(null);
  const [contracts, setContracts] = useState<ContractDetail[]>([]);
  const [founderSummary, setFounderSummary] = useState<FounderSummaryResponse | null>(null);
  const [routeActions, setRouteActions] = useState<PortfolioRouteActionsResponse | null>(null);
  const [revenueConfidence, setRevenueConfidence] = useState<RevenueConfidenceResponse | null>(null);
  const [timelineOverview, setTimelineOverview] = useState<TimelineOverviewResponse | null>(null);
  const [apiWatchdogOverview, setAPIWatchdogOverview] = useState<APIWatchdogOverviewResponse | null>(null);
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
  const [timelineLoading, setTimelineLoading] = useState(true);
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [apiWatchdogLoading, setAPIWatchdogLoading] = useState(true);
  const [apiWatchdogError, setAPIWatchdogError] = useState<string | null>(null);

  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [previewingRecommendedActionKey, setPreviewingRecommendedActionKey] = useState<string | null>(null);

  const [founderSummaryLoading, setFounderSummaryLoading] = useState(true);
  const [founderSummaryError, setFounderSummaryError] = useState<string | null>(null);
  const [founderReportOpen, setFounderReportOpen] = useState(false);
  const [executiveCopilotOpen, setExecutiveCopilotOpen] = useState(false);
  const [activeView, setActiveView] = useState<AppView>("snapshot");
  const [founderReportGeneratedAt, setFounderReportGeneratedAt] = useState(() =>
    new Date().toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }),
  );

  const [actionPreviewOpen, setActionPreviewOpen] = useState(false);
  const [actionPreviewLoading, setActionPreviewLoading] = useState(false);
  const [actionPreviewError, setActionPreviewError] = useState<string | null>(null);
  const [actionPreviewContextLabel, setActionPreviewContextLabel] = useState<string>("");
  const [actionPreviewData, setActionPreviewData] = useState<ExecutionPreview | null>(null);
  const [openClawTriggerLoadingMode, setOpenClawTriggerLoadingMode] = useState<"dry_run" | "live" | null>(null);
  const [openClawTriggerError, setOpenClawTriggerError] = useState<string | null>(null);
  const [openClawTriggerResult, setOpenClawTriggerResult] = useState<OpenClawTriggerResponse | null>(null);
  const [openClawTriggerRequestedDryRun, setOpenClawTriggerRequestedDryRun] = useState<boolean | null>(null);
  const [openClawLiveHandoffVerified, setOpenClawLiveHandoffVerified] = useState(
    openClawLiveHandoffVerifiedSeed,
  );
  const [activePreviewKey, setActivePreviewKey] = useState<string | null>(null);
  const [batchSelectedContractIds, setBatchSelectedContractIds] = useState<string[]>([]);
  const [batchSelectionSource, setBatchSelectionSource] = useState<"grouped_issue" | "manual" | null>(null);
  const [batchSelectionIssue, setBatchSelectionIssue] = useState<BatchSelectionIssue | null>(null);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const lastPreviewRunRef = useRef<(() => void) | null>(null);

  const showSendToOpenClaw = openClawSendGuardEnabled || openClawLiveHandoffVerified;
  const demoteSendToOpenClaw = showSendToOpenClaw && !openClawLiveHandoffVerified;

  useEffect(() => {
    selectedContractIdRef.current = selectedContractId;
  }, [selectedContractId]);

  useEffect(() => {
    if (batchSelectedContractIds.length === 0) {
      setBatchSelectionSource(null);
      setBatchSelectionIssue(null);
    }
  }, [batchSelectedContractIds.length]);

  useEffect(() => {
    document.body.classList.toggle("founder-report-open", founderReportOpen);
    return () => {
      document.body.classList.remove("founder-report-open");
    };
  }, [founderReportOpen]);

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
    setTimelineLoading(true);
    setAPIWatchdogLoading(true);
    setFounderSummaryLoading(true);

    setSummaryError(null);
    setContractsError(null);
    setActionsError(null);
    setRevenueError(null);
    setTimelineError(null);
    setAPIWatchdogError(null);
    setFounderSummaryError(null);

    const [summaryResult, contractsResult, actionsResult, revenueResult, timelineResult, apiWatchdogResult, founderSummaryResult] = await Promise.allSettled([
      api.getDecisionSummary(),
      api.getContracts(),
      api.getRouteActions(),
      api.getRevenueConfidence(),
      api.getTimelineOverview(),
      api.getAPIWatchdogOverview(),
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

    if (timelineResult.status === "fulfilled") {
      setTimelineOverview(timelineResult.value);
      setTimelineError(null);
    } else {
      setTimelineOverview(null);
      setTimelineError(
        timelineResult.reason instanceof Error ? timelineResult.reason.message : "Failed to load timeline overview.",
      );
    }
    setTimelineLoading(false);

    if (apiWatchdogResult.status === "fulfilled") {
      setAPIWatchdogOverview(apiWatchdogResult.value);
      setAPIWatchdogError(null);
    } else {
      setAPIWatchdogOverview(null);
      setAPIWatchdogError(
        apiWatchdogResult.reason instanceof Error ? apiWatchdogResult.reason.message : "Failed to load API watchdog.",
      );
    }
    setAPIWatchdogLoading(false);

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
      const founderContractIds = (
        founderSummaryResult.value.top_contracts
        ?? founderSummaryResult.value.top_contracts_requiring_attention
        ?? []
      )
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
  const founderStructuredPortfolio = founderSummary?.portfolio_health ?? null;
  const founderStructuredRevenue = founderSummary?.revenue_view ?? null;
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

  const founderReportData = useMemo<FounderReportView>(() => {
    const headline = toText(founderSummary?.headline, founderSummaryFallback.headline);
    const subheadline = toText(founderSummary?.subheadline, founderSummaryFallback.subheadline);
    const scopedContracts = (
      typeof founderStructuredPortfolio?.total_contracts === "number"
        ? founderStructuredPortfolio.total_contracts
        : portfolio?.total_contracts
    ) ?? contracts.length;

    const portfolioReady = (
      typeof founderStructuredPortfolio?.ready === "number"
        ? founderStructuredPortfolio.ready
        : portfolio?.ready
    ) ?? 0;
    const portfolioReviewRequired = (
      typeof founderStructuredPortfolio?.review_required === "number"
        ? founderStructuredPortfolio.review_required
        : portfolio?.review_required
    ) ?? 0;
    const portfolioBlocked = (
      typeof founderStructuredPortfolio?.blocked === "number"
        ? founderStructuredPortfolio.blocked
        : portfolio?.blocked
    ) ?? 0;

    const structuredPortfolioNarrative = typeof founderStructuredPortfolio?.total_contracts === "number"
      ? `Portfolio snapshot: ${portfolioReady} ready, ${portfolioReviewRequired} review required, ${portfolioBlocked} blocked across ${scopedContracts} contracts.`
      : null;

    const portfolioNarrative = toText(
      founderSummary?.portfolio_health_snapshot ?? structuredPortfolioNarrative,
      founderSummaryFallback.portfolioHealthSnapshot,
    );

    const revenueContracted = (
      typeof founderStructuredRevenue?.total_contracted_revenue === "number"
        ? founderStructuredRevenue.total_contracted_revenue
        : revenueConfidence?.total_contracted_revenue
    ) ?? 0;
    const revenueHigh = (
      typeof founderStructuredRevenue?.high_confidence_revenue === "number"
        ? founderStructuredRevenue.high_confidence_revenue
        : revenueConfidence?.high_confidence_revenue
    ) ?? 0;
    const revenueMedium = (
      typeof founderStructuredRevenue?.medium_confidence_revenue === "number"
        ? founderStructuredRevenue.medium_confidence_revenue
        : revenueConfidence?.medium_confidence_revenue
    ) ?? 0;
    const revenueLow = (
      typeof founderStructuredRevenue?.low_confidence_revenue === "number"
        ? founderStructuredRevenue.low_confidence_revenue
        : revenueConfidence?.low_confidence_revenue
    ) ?? 0;

    const structuredConfidenceNarrative = founderStructuredRevenue
      ? `Revenue confidence mix: ${formatCurrency(revenueHigh)} high, ${formatCurrency(revenueMedium)} medium, ${formatCurrency(revenueLow)} low confidence.`
      : null;

    const confidenceNarrative = toText(
      founderSummary?.confidence_snapshot ?? structuredConfidenceNarrative,
      founderSummaryFallback.confidenceSnapshot,
    );

    const topFindings = normalizeTopFindings(
      founderSummary?.top_findings,
      founderSummaryFallback.topFindings,
    ).slice(0, 3);

    const topMoves = normalizeRecommendedMoves(
      founderSummary?.recommended_moves,
      founderSummaryFallback.recommendedMoves,
    ).slice(0, 3);

    const topContracts = normalizeTopContracts(
      founderSummary?.top_contracts ?? founderSummary?.top_contracts_requiring_attention,
      founderSummaryFallback.topContracts,
    ).slice(0, 5).map((contract) => ({
      contractId: contract.contract_id || "contract",
      customerName: contract.customer_name || contract.title || contract.contract_id || "Contract",
      reason: contract.reason || "Needs operator attention.",
      status: contract.status as "ready" | "review_required" | "blocked" | undefined,
      riskLevel: contract.risk_level as "low" | "medium" | "high" | undefined,
    }));

    const groupedIssueWatchlist = groupedIssues.slice(0, 3).map((issue) => ({
      issueCode: issue.issue_code,
      label: issue.label,
      contractsAffected: issue.count,
      estimatedValueAtRisk: issue.estimated_value_at_risk,
    }));

    const workflowOpportunities = actions.slice(0, 3).map((action) => ({
      title: action.action_summary || action.type,
      detail: action.reason,
      ownerLane: action.owner_hint || "ops",
      contractsAffected: action.contracts_affected,
      priority: action.priority,
      issueLabel: action.issue_label,
      estimatedValueAtRisk: action.estimated_value_at_risk,
    }));

    return {
      headline,
      subheadline,
      generatedAtLabel: `Prepared ${founderReportGeneratedAt}`,
      scopeLine: `Curated demo scope: ${scopedContracts} contracts`,
      portfolioNarrative,
      confidenceNarrative,
      portfolio: {
        totalContracts: scopedContracts,
        ready: portfolioReady,
        reviewRequired: portfolioReviewRequired,
        blocked: portfolioBlocked,
      },
      revenue: {
        totalContractedRevenue: revenueContracted,
        highConfidenceRevenue: revenueHigh,
        mediumConfidenceRevenue: revenueMedium,
        lowConfidenceRevenue: revenueLow,
      },
      topFindings,
      topContracts,
      topMoves,
      groupedIssues: groupedIssueWatchlist,
      workflowOpportunities,
    };
  }, [
    actions,
    contracts.length,
    founderReportGeneratedAt,
    founderSummary,
    founderSummaryFallback,
    founderStructuredPortfolio,
    founderStructuredRevenue,
    groupedIssues,
    portfolio,
    revenueConfidence,
  ]);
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
  const estimatedRevenueAtRisk = useMemo(() => {
    const fromFounder = founderStructuredRevenue?.estimated_revenue_at_risk;
    if (typeof fromFounder === "number") {
      return fromFounder;
    }
    if (revenueConfidence) {
      return revenueConfidence.medium_confidence_revenue + revenueConfidence.low_confidence_revenue;
    }
    return groupedIssues.reduce((sum, issue) => sum + issue.estimated_value_at_risk, 0);
  }, [founderStructuredRevenue?.estimated_revenue_at_risk, groupedIssues, revenueConfidence]);
  const topGroupedIssue = groupedIssues[0] ?? null;
  const topPriorityContract = priorityContracts[0] ?? null;
  const secondaryGroupedIssues = groupedIssues.slice(1, 3);
  const complianceLevel = portfolio
    ? percent(portfolio.ready, Math.max(portfolio.total_contracts, 1))
    : "—";
  const dispatchReadiness = actions.length ? `${actions.length} staged` : "No staged actions";
  const activeAgentCount = Math.max(actions.length, priorityContracts.length, groupedIssues.length ? 1 : 0);
  const founderActionScopeContractIds = useMemo(
    () => contracts
      .map((contract) => contract.uuid)
      .filter((contractId): contractId is string => Boolean(contractId))
      .slice(0, 8),
    [contracts],
  );
  const snapshotContracts = useMemo(() => {
    if (revenueConfidence?.contracts.length) {
      return revenueConfidence.contracts.slice(0, 8).map((contract) => ({
        contractId: contract.contract_id,
        name: contract.customer_name || contract.contract_id,
        readiness: contract.readiness_status,
        riskLevel: contract.risk_level,
      }));
    }
    return priorityContracts.slice(0, 8).map((contract) => ({
      contractId: contract.contract_id,
      name: contract.customer_name || contract.contract_id,
      readiness: contract.status,
      riskLevel: contract.risk_level,
    }));
  }, [priorityContracts, revenueConfidence?.contracts]);

  const activeViewMeta = useMemo(
    () => APP_VIEW_OPTIONS.find((option) => option.key === activeView) ?? APP_VIEW_OPTIONS[0],
    [activeView],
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
      setOpenClawTriggerLoadingMode(null);
      setOpenClawTriggerError(null);
      setOpenClawTriggerResult(null);
      setOpenClawTriggerRequestedDryRun(null);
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

  const runOpenClawTrigger = useCallback(async (dryRun: boolean) => {
    if (!actionPreviewData) {
      return;
    }

    setOpenClawTriggerLoadingMode(dryRun ? "dry_run" : "live");
    setOpenClawTriggerError(null);
    setOpenClawTriggerResult(null);
    setOpenClawTriggerRequestedDryRun(dryRun);
    try {
      const response = await api.triggerOpenClaw({
        action_type: actionPreviewData.action_type,
        source_context: actionPreviewData.source_context,
        owner_lane: actionPreviewData.owner_lane,
        contract_ids: actionPreviewData.contract_ids,
        issue_code: actionPreviewData.issue_code,
        issue_label: actionPreviewData.issue_label,
        approval_required: actionPreviewData.approval_required,
        systems_touched: actionPreviewData.systems_touched,
        dry_run: dryRun,
      });
      setOpenClawTriggerResult(response);
      if (
        !dryRun &&
        response.orchestration_status === "submitted_to_openclaw" &&
        response.openclaw_gateway_response?.ok === true
      ) {
        setOpenClawLiveHandoffVerified(true);
      }
    } catch (error) {
      const fallbackMessage = dryRun
        ? "Failed to run OpenClaw dry-run."
        : "Failed to send payload to OpenClaw gateway.";
      const message = error instanceof Error ? error.message : fallbackMessage;
      setOpenClawTriggerError(message);
    } finally {
      setOpenClawTriggerLoadingMode(null);
    }
  }, [actionPreviewData]);

  const onDryRunOpenClaw = useCallback(() => {
    void runOpenClawTrigger(true);
  }, [runOpenClawTrigger]);

  const onSendToOpenClaw = useCallback(() => {
    void runOpenClawTrigger(false);
  }, [runOpenClawTrigger]);

  const onPreviewBatchSelection = useCallback(() => {
    if (!batchSelectedContractIds.length) {
      return;
    }
    runPreview(buildBatchSelectionPreviewPayload({
      selectedContractIds: batchSelectedContractIds,
      selectionSource: batchSelectionSource,
      selectionIssue: batchSelectionIssue,
      estimatedValueAtRisk: batchEstimatedValueAtRisk,
    }));
  }, [
    batchSelectedContractIds,
    batchEstimatedValueAtRisk,
    batchSelectionIssue,
    batchSelectionSource,
    runPreview,
  ]);

  const onOpenFounderReport = useCallback(() => {
    setFounderReportGeneratedAt(
      new Date().toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }),
    );
    setFounderReportOpen(true);
  }, []);

  const onOpenExecutiveCopilot = useCallback(() => {
    setExecutiveCopilotOpen(true);
  }, []);

  const onPrintFounderReport = useCallback(() => {
    window.print();
  }, []);

  return (
    <>
      <div className={`stitch-shell ${batchSelectedContractIds.length ? "pb-36" : "pb-10"}`}>
        <aside className="stitch-sidebar">
          <div className="px-2">
            <p className="font-headline text-xl font-extrabold tracking-tight text-[color:var(--text-primary)]">ContractOps</p>
            <p className="mt-1 text-[0.62rem] font-bold uppercase tracking-[0.24em] text-[color:var(--text-muted)]">
              AI Command Center
            </p>
          </div>

          <div className="mt-10 space-y-1">
            {APP_VIEW_OPTIONS.map((view) => (
              <button
                key={view.key}
                type="button"
                onClick={() => setActiveView(view.key)}
                className={`stitch-side-link ${activeView === view.key ? "is-active" : ""}`}
              >
                {view.label}
              </button>
            ))}
          </div>

          <div className="mt-8 space-y-1">
            <button
              type="button"
              onClick={onOpenFounderReport}
              className="stitch-side-link"
            >
              Founder Report
            </button>
            <button
              type="button"
              onClick={() => setActiveView("execution")}
              className="stitch-side-link"
            >
              Workbench
            </button>
            <button
              type="button"
              onClick={onOpenExecutiveCopilot}
              className="stitch-side-link"
            >
              Open Copilot
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="stitch-side-link"
            >
              Theme Toggle
            </button>
          </div>

          <div className="mt-auto px-2">
            <button
              type="button"
              onClick={() => setActiveView("ask_agent")}
              className="interactive-card w-full rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_42%,var(--border))] bg-gradient-to-r from-[color:var(--accent)] to-[color:var(--accent-strong)] px-3 py-3 text-[0.66rem] font-extrabold uppercase tracking-[0.22em] text-[color:#1000a9]"
            >
              New Operation
            </button>
          </div>
        </aside>

        <div className="stitch-main">
          <header className="stitch-topbar">
            <div className="flex items-center gap-8">
              <p className="font-headline text-base font-extrabold tracking-tight text-[color:var(--text-primary)]">ContractOps</p>
              <nav className="hidden items-center gap-6 text-sm md:flex">
                <button
                  type="button"
                  onClick={() => setActiveView("snapshot")}
                  className={`font-headline text-sm transition-colors ${
                    activeView === "snapshot"
                      ? "font-bold text-[color:var(--accent)]"
                      : "text-[color:var(--text-muted)] hover:text-[color:var(--text-primary)]"
                  }`}
                >
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView("ask_agent")}
                  className={`font-headline text-sm transition-colors ${
                    activeView === "ask_agent"
                      ? "font-bold text-[color:var(--accent)]"
                      : "text-[color:var(--text-muted)] hover:text-[color:var(--text-primary)]"
                  }`}
                >
                  Workflows
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView("execution")}
                  className={`font-headline text-sm transition-colors ${
                    activeView === "execution"
                      ? "font-bold text-[color:var(--accent)]"
                      : "text-[color:var(--text-muted)] hover:text-[color:var(--text-primary)]"
                  }`}
                >
                  Vault
                </button>
              </nav>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadDashboard()}
                className="interactive-card rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-1.5 text-xs font-semibold text-[color:var(--text-primary)]"
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
              <button
                type="button"
                onClick={onOpenExecutiveCopilot}
                className="interactive-card rounded-md border border-[color:color-mix(in_srgb,var(--accent)_42%,var(--border))] bg-[color:var(--surface-elevated)] px-3 py-1.5 text-xs font-semibold text-[color:var(--text-primary)]"
              >
                Open Copilot
              </button>
              <button
                type="button"
                onClick={() => setActiveView("execution")}
                className="interactive-card rounded-md border border-[color:color-mix(in_srgb,var(--accent)_42%,var(--border))] bg-[color:var(--accent-soft)] px-3 py-1.5 text-xs font-bold uppercase tracking-[0.12em] text-[color:var(--text-primary)]"
              >
                Execute Agent
              </button>
            </div>
          </header>

          <main className={`dashboard-shell stitch-content ${batchSelectedContractIds.length ? "pb-40" : "pb-14"}`}>
            <section className="mb-6 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="kicker">Founder Demo Flow</p>
                <p className="section-note mt-1 max-w-3xl">{activeViewMeta.note}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {APP_VIEW_OPTIONS.map((view) => (
                  <button
                    key={`${view.key}-top`}
                    type="button"
                    onClick={() => setActiveView(view.key)}
                    className={`interactive-card rounded-full border px-3 py-1.5 text-[0.64rem] font-bold uppercase tracking-[0.16em] ${
                      activeView === view.key
                        ? "border-[color:color-mix(in_srgb,var(--accent)_56%,var(--border))] bg-[color:var(--accent-soft)] text-[color:var(--text-primary)]"
                        : "border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-muted)]"
                    }`}
                  >
                    {view.label}
                  </button>
                ))}
              </div>
            </section>

            {activeView === "snapshot" ? (
              <>
                {(summaryError || contractsError || revenueError) && !decisionSummary && !contracts.length ? (
                  <ErrorState
                    title="Snapshot data unavailable"
                    message={[summaryError, contractsError, revenueError].filter(Boolean).join(" | ")}
                    onRetry={() => void loadDashboard()}
                  />
                ) : null}

                <section className="mb-8 grid gap-4 xl:grid-cols-[1.55fr_0.95fr]">
                  <div className="panel-strong p-6 sm:p-7">
                    <div className="flex items-center gap-2">
                      <span className="stitch-status-dot" />
                      <p className="kicker text-[color:var(--accent)]">Operational Snapshot</p>
                    </div>
                    <h1 className="mt-3 max-w-4xl font-headline text-3xl font-extrabold leading-tight tracking-tight text-[color:var(--text-primary)] sm:text-5xl">
                      Executive posture: {contracts.length} contracts,{" "}
                      <span className="text-[color:var(--accent)]">{formatCurrency(topGroupedIssue?.estimated_value_at_risk ?? estimatedRevenueAtRisk)}</span>{" "}
                      currently exposed.
                    </h1>
                    <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[color:var(--text-muted)]">
                      {portfolioLeadSummary}
                    </p>

                    <div className="mt-6 grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-[color:color-mix(in_srgb,var(--border)_65%,transparent)] bg-[color:var(--surface)] px-4 py-3">
                        <p className="kicker">Revenue at risk</p>
                        <p className="mt-1 font-headline text-xl font-bold text-[color:var(--danger)]">
                          {formatCurrency(topGroupedIssue?.estimated_value_at_risk ?? estimatedRevenueAtRisk)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[color:color-mix(in_srgb,var(--border)_65%,transparent)] bg-[color:var(--surface)] px-4 py-3">
                        <p className="kicker">Compliance level</p>
                        <p className="mt-1 font-headline text-xl font-bold text-[color:var(--accent)]">{complianceLevel}</p>
                      </div>
                      <div className="rounded-xl border border-[color:color-mix(in_srgb,var(--border)_65%,transparent)] bg-[color:var(--surface)] px-4 py-3">
                        <p className="kicker">Dispatch readiness</p>
                        <p className="mt-1 font-headline text-xl font-bold text-[color:var(--text-primary)]">{dispatchReadiness}</p>
                      </div>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setActiveView("ask_agent")}
                        className="interactive-card rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_52%,var(--border))] bg-gradient-to-r from-[color:var(--accent)] to-[color:var(--accent-strong)] px-7 py-3 text-xs font-black uppercase tracking-[0.18em] text-[color:#1000a9]"
                      >
                        Proceed to strategic analysis
                      </button>
                      <button
                        type="button"
                        onClick={onOpenFounderReport}
                        className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-5 py-3 text-xs font-bold uppercase tracking-[0.14em] text-[color:var(--text-primary)]"
                      >
                        Open founder report
                      </button>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="panel p-5">
                      <p className="kicker text-[color:var(--warning)]">Attention Required</p>
                      {topPriorityContract ? (
                        <>
                          <h2 className="mt-2 font-headline text-2xl font-bold text-[color:var(--text-primary)]">
                            {topPriorityContract.customer_name || topPriorityContract.contract_id}
                          </h2>
                          <p className="mt-1 text-[0.7rem] uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                            Contract {topPriorityContract.contract_id}
                          </p>
                          <p className="mt-2 text-sm leading-relaxed text-[color:var(--text-muted)]">
                            {topPriorityContract.reason.length > 140
                              ? `${topPriorityContract.reason.slice(0, 140)}...`
                              : topPriorityContract.reason}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <TonePill
                              label={topPriorityContract.status === "ready" ? "Healthy" : topPriorityContract.status === "blocked" ? "Blocked" : "Review"}
                              tone={topPriorityContract.status === "ready" ? "success" : topPriorityContract.status === "blocked" ? "danger" : "warning"}
                              kind="readiness"
                            />
                            <TonePill
                              label={`${humanize(topPriorityContract.risk_level)} risk`}
                              tone={topPriorityContract.risk_level === "high" ? "danger" : topPriorityContract.risk_level === "medium" ? "warning" : "success"}
                              kind="risk"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => onSelectContract(topPriorityContract.contract_id)}
                            className="interactive-card mt-4 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-4 py-2 text-xs font-bold uppercase tracking-[0.14em] text-[color:var(--text-primary)]"
                          >
                            Open contract analysis
                          </button>
                        </>
                      ) : (
                        <p className="mt-2 text-sm text-[color:var(--text-muted)]">No priority contract returned.</p>
                      )}
                    </div>

                    <div className="panel p-5">
                      <p className="kicker">Contracts in focus</p>
                      {snapshotContracts.length ? (
                        <ul className="mt-3 space-y-2">
                          {snapshotContracts.map((contract) => (
                            <li
                              key={`snapshot-contract-${contract.contractId}`}
                              className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-[color:var(--text-primary)]">
                                    {contract.name}
                                  </p>
                                  <p className="mt-0.5 text-[0.68rem] uppercase tracking-[0.1em] text-[color:var(--text-muted)]">
                                    <span title={contract.contractId}>{formatCompactId(contract.contractId)}</span>
                                  </p>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  <TonePill
                                    label={contract.readiness === "ready" ? "Healthy" : contract.readiness === "blocked" ? "Blocked" : "Review"}
                                    tone={contract.readiness === "ready" ? "success" : contract.readiness === "blocked" ? "danger" : "warning"}
                                    kind="readiness"
                                  />
                                  <TonePill
                                    label={`${humanize(contract.riskLevel)} risk`}
                                    tone={contract.riskLevel === "high" ? "danger" : contract.riskLevel === "medium" ? "warning" : "success"}
                                    kind="risk"
                                  />
                                </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-sm text-[color:var(--text-muted)]">No priority contracts returned.</p>
                      )}
                      <div className="mt-3 grid grid-cols-3 gap-2">
                        <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--success)_55%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_14%,var(--surface))] px-2 py-2">
                          <p className="kicker">Healthy</p>
                          <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">{portfolio?.ready ?? 0}</p>
                        </div>
                        <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--warning)_55%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_12%,var(--surface))] px-2 py-2">
                          <p className="kicker">Review</p>
                          <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">{portfolio?.review_required ?? 0}</p>
                        </div>
                        <div className="rounded-lg border border-[color:color-mix(in_srgb,var(--danger)_55%,var(--border))] bg-[color:color-mix(in_srgb,var(--danger)_12%,var(--surface))] px-2 py-2">
                          <p className="kicker">Blocked</p>
                          <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">{portfolio?.blocked ?? 0}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="mb-8">
                  <FounderActionConsole contractIds={founderActionScopeContractIds} />
                </section>

                <section className="mb-8 grid gap-4 xl:grid-cols-[1.35fr_0.95fr]">
                  <div className="panel p-6">
                    <p className="kicker text-[color:var(--accent)]">Top Risk Cluster</p>
                    <h2 className="mt-2 max-w-2xl font-headline text-2xl font-bold text-[color:var(--text-primary)]">
                      {topGroupedIssue?.label || "No grouped issue cluster returned for this snapshot."}
                    </h2>
                    <div className="mt-5 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
                        <p className="kicker">Impact score</p>
                        <p className="mt-1 font-headline text-3xl font-black text-[color:var(--accent)]">
                          {topGroupedIssue ? percent(topGroupedIssue.count, Math.max(contracts.length, 1)) : "0%"}
                        </p>
                      </div>
                      <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-3">
                        <p className="kicker">Affected contracts</p>
                        <p className="mt-1 font-headline text-3xl font-black text-[color:var(--text-primary)]">
                          {topGroupedIssue?.count ?? 0}
                        </p>
                      </div>
                    </div>
                    <p className="mt-3 text-sm text-[color:var(--text-muted)]">
                      Route this issue cluster into a batch plan before opening execution.
                    </p>
                    {topGroupedIssue ? (
                      <div className="mt-5 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => onPreviewBatchIssue(topGroupedIssue)}
                          className="interactive-card rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_44%,var(--border))] bg-[color:var(--accent-soft)] px-4 py-2 text-xs font-bold uppercase tracking-[0.13em] text-[color:var(--text-primary)]"
                        >
                          Open batch plan
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectIssueContracts(topGroupedIssue);
                            if (topGroupedIssue.contract_ids[0]) {
                              onSelectContract(topGroupedIssue.contract_ids[0]);
                            }
                          }}
                          className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-2 text-xs font-bold uppercase tracking-[0.13em] text-[color:var(--text-primary)]"
                        >
                          Review contracts
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-4">
                    <div className="panel p-5">
                      <p className="kicker">Issue signals</p>
                      {secondaryGroupedIssues.length ? (
                        <ul className="mt-3 space-y-2">
                          {secondaryGroupedIssues.map((issue) => (
                            <li key={issue.issue_code} className="rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2">
                              <p className="text-sm font-semibold text-[color:var(--text-primary)]">{issue.label}</p>
                              <p className="mt-1 text-xs text-[color:var(--text-muted)]">
                                {issue.count} contracts · {formatCurrency(issue.estimated_value_at_risk, { detailed: true })} at risk
                              </p>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-sm text-[color:var(--text-muted)]">No additional issue signals are currently active.</p>
                      )}
                    </div>

                    <div className="panel p-5">
                      <p className="kicker">Execution momentum</p>
                      <p className="mt-2 text-sm text-[color:var(--text-muted)]">
                        {activeAgentCount} active route actions ready for operator verification.
                      </p>
                      <p className="mt-2 text-xs text-[color:var(--text-muted)]">
                        This feed is optimized for founder review first; deeper tables remain available in secondary panels.
                      </p>
                    </div>
                  </div>
                </section>

                <details className="panel p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
                    More (secondary panels)
                  </summary>
                  <div className="mt-4 space-y-4">
                    <FounderSummarySection
                      summary={founderSummary}
                      loading={founderSummaryLoading}
                      error={founderSummaryError}
                      fallback={founderSummaryFallback}
                      onRetry={() => void loadDashboard()}
                    />

                    <section className="panel p-6">
                      <p className="kicker">Contract Queue</p>
                      <h3 className="section-title mt-1">Priority Contracts</h3>
                      {summaryLoading || contractsLoading ? <LoadingState rows={3} compact /> : null}
                      {!summaryLoading && !contractsLoading && !summaryError ? (
                        <PriorityContractsTable
                          contracts={priorityContracts}
                          selectedContractId={selectedContractId}
                          selectedBatchContractIds={batchSelectedContractIds}
                          onSelectContract={onSelectContract}
                          onToggleBatchSelection={onToggleManualBatchSelection}
                        />
                      ) : null}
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

                    <TimelineOverviewPanel
                      overview={timelineOverview}
                      loading={timelineLoading}
                      error={timelineError}
                      onRetry={() => void loadDashboard()}
                    />

                    <BriefingLoopPanel />
                  </div>
                </details>
              </>
            ) : null}

            {activeView === "ask_agent" ? (
              <>
                <section className="mb-6 max-w-4xl">
                  <div className="mb-4 flex items-center gap-2">
                    <span className="stitch-status-dot" />
                    <p className="kicker text-[color:var(--accent)]">Strategic Planning</p>
                  </div>
                  <h1 className="font-headline text-4xl font-extrabold tracking-tight text-[color:var(--text-primary)] sm:text-5xl">
                    Ask the Agent
                  </h1>
                  <p className="mt-3 text-base leading-relaxed text-[color:var(--text-muted)]">
                    Turn founder intent into a clear strategy brief, prepared communication, and a concrete follow-through plan.
                  </p>
                </section>

                <GuidedAgentPanel
                  contracts={contracts}
                  groupedIssues={groupedIssues}
                  defaultContractId={selectedContractId}
                  onMoveToExecution={() => setActiveView("execution")}
                />

                <details className="mt-6 panel p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
                    More (advanced agent operations)
                  </summary>
                  <div className="mt-4">
                    <AgentBackbonePanel
                      contracts={contracts}
                      groupedIssues={groupedIssues}
                      selectedContractId={selectedContractId}
                      selectedIssue={batchSelectionIssue
                        ? {
                          issueCode: batchSelectionIssue.issueCode,
                          issueLabel: batchSelectionIssue.issueLabel,
                        }
                        : null}
                    />
                  </div>
                </details>
              </>
            ) : null}

            {activeView === "execution" ? (
              <>
                <ExecutionFocusPanel
                  routeActions={actions}
                  loading={actionsLoading}
                  error={actionsError}
                  previewingKey={activePreviewKey}
                  handoffVerifiedInSession={openClawLiveHandoffVerified}
                  onPreviewExecution={onPreviewRouteAction}
                  onRetryActions={() => void loadDashboard()}
                  onRefreshAll={() => {
                    void loadDashboard();
                  }}
                />

                <details className="mt-6 panel p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-[color:var(--text-primary)]">
                    More (technical details)
                  </summary>
                  <div className="mt-4 space-y-4">
                    <DemoReadinessPanel
                      handoffVerifiedInSession={openClawLiveHandoffVerified}
                      onBootstrapComplete={() => {
                        void loadDashboard();
                      }}
                    />
                    <APIWatchdogPanel
                      overview={apiWatchdogOverview}
                      loading={apiWatchdogLoading}
                      error={apiWatchdogError}
                      onRetry={() => void loadDashboard()}
                    />
                  </div>
                </details>
              </>
            ) : null}

            <ActionPreviewDrawer
              open={actionPreviewOpen}
              loading={actionPreviewLoading}
              error={actionPreviewError}
              preview={actionPreviewData}
              contextLabel={actionPreviewContextLabel}
              triggerLoadingMode={openClawTriggerLoadingMode}
              triggerError={openClawTriggerError}
              triggerResult={openClawTriggerResult}
              triggerRequestedDryRun={openClawTriggerRequestedDryRun}
              onDryRun={onDryRunOpenClaw}
              onSendToOpenClaw={onSendToOpenClaw}
              showSendToOpenClaw={showSendToOpenClaw}
              demoteSendToOpenClaw={demoteSendToOpenClaw}
              onClose={() => {
                setActionPreviewOpen(false);
                setOpenClawTriggerLoadingMode(null);
                setOpenClawTriggerError(null);
                setOpenClawTriggerResult(null);
                setOpenClawTriggerRequestedDryRun(null);
              }}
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
          </main>
        </div>
      </div>

      <FounderReportPanel
        open={founderReportOpen}
        loading={summaryLoading || founderSummaryLoading || revenueLoading || contractsLoading}
        report={founderReportData}
        onClose={() => setFounderReportOpen(false)}
        onPrint={onPrintFounderReport}
      />

      <ExecutiveCopilotPanel
        open={executiveCopilotOpen}
        onClose={() => setExecutiveCopilotOpen(false)}
        portfolio={{
          totalContracts: portfolio?.total_contracts ?? contracts.length,
          ready: portfolio?.ready ?? 0,
          reviewRequired: portfolio?.review_required ?? 0,
          blocked: portfolio?.blocked ?? 0,
        }}
        topContract={topPriorityContract
          ? {
            contractId: topPriorityContract.contract_id,
            customerName: topPriorityContract.customer_name || topPriorityContract.contract_id,
            reason: topPriorityContract.reason,
            status: topPriorityContract.status,
            riskLevel: topPriorityContract.risk_level,
          }
          : null}
        topIssue={topGroupedIssue
          ? {
            label: topGroupedIssue.label,
            contractsAffected: topGroupedIssue.count,
            estimatedValueAtRisk: topGroupedIssue.estimated_value_at_risk,
          }
          : null}
        summaryLine={portfolioLeadSummary}
      />
    </>
  );
}
