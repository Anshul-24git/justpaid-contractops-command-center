import type {
  ContractDetail,
  ContractRevenueConfidence,
  FounderSummaryResponse,
  GroupedIssue,
  PortfolioDecisionSummaryResponse,
  PortfolioRouteActionsResponse,
  PortfolioSummary,
  RevenueConfidenceResponse,
  RouteAction,
} from "../types/api";

const DEMO_CONTRACT_UUID_ALLOWLIST = (import.meta.env.VITE_DEMO_CONTRACT_ALLOWLIST ?? "")
  .split(",")
  .map((item: string) => item.trim())
  .filter((item: string) => item.length > 0);

const DEMO_CONTRACT_UUID_SET = new Set(DEMO_CONTRACT_UUID_ALLOWLIST);

export function pickContractId(
  contracts: ContractDetail[],
  decisionSummary: PortfolioDecisionSummaryResponse | null,
  currentContractId: string,
): string {
  const validContractIds = new Set(contracts.map((contract) => contract.uuid).filter(Boolean));
  if (currentContractId && validContractIds.has(currentContractId)) {
    return currentContractId;
  }
  const firstPriority = decisionSummary?.top_priority_contracts.find((item) =>
    validContractIds.has(item.contract_id),
  );
  if (firstPriority?.contract_id) {
    return firstPriority.contract_id;
  }
  return contracts[0]?.uuid ?? "";
}

export function percent(part: number | undefined, total: number | undefined): string {
  if (!part || !total) {
    return "0%";
  }
  return `${Math.round((part / total) * 100)}%`;
}

export function applyDemoContractGuard(contracts: ContractDetail[]): {
  contracts: ContractDetail[];
  guardApplied: boolean;
} {
  const validContracts = contracts.filter((item): item is ContractDetail & { uuid: string } => Boolean(item.uuid));
  if (!DEMO_CONTRACT_UUID_SET.size) {
    return {
      contracts: validContracts,
      guardApplied: false,
    };
  }

  const hasOutOfScopeContracts = validContracts.some((contract) => !DEMO_CONTRACT_UUID_SET.has(contract.uuid));

  if (!hasOutOfScopeContracts) {
    return {
      contracts: validContracts,
      guardApplied: false,
    };
  }

  // DEMO MODE: final defensive UUID guard if backend accidentally returns out-of-scope contracts.
  return {
    contracts: validContracts.filter((contract) => DEMO_CONTRACT_UUID_SET.has(contract.uuid)),
    guardApplied: true,
  };
}

export function toAmountByContractId(contracts: ContractDetail[]): Map<string, number> {
  return new Map(
    contracts
      .filter((contract): contract is ContractDetail & { uuid: string } => Boolean(contract.uuid))
      .map((contract) => [contract.uuid, contract.contract_amount ?? 0]),
  );
}

export function hasContractIdsOutsideScope(contractIds: string[], contractIdSet: Set<string>): boolean {
  if (!contractIdSet.size) {
    return false;
  }
  return contractIds.some((contractId) => !contractIdSet.has(contractId));
}

export function filterGroupedIssues(
  groupedIssues: GroupedIssue[],
  contractIdSet: Set<string>,
  amountByContractId: Map<string, number>,
): GroupedIssue[] {
  return groupedIssues
    .map((issue) => {
      const retainedIds = issue.contract_ids.filter((id) => contractIdSet.has(id));
      if (!retainedIds.length) {
        return null;
      }

      let valueAtRisk = retainedIds.reduce((sum, id) => sum + (amountByContractId.get(id) ?? 0), 0);
      if (valueAtRisk <= 0 && issue.contract_ids.length > 0 && issue.estimated_value_at_risk > 0) {
        valueAtRisk = issue.estimated_value_at_risk * (retainedIds.length / issue.contract_ids.length);
      }

      return {
        ...issue,
        contract_ids: retainedIds,
        count: retainedIds.length,
        estimated_value_at_risk: Number(valueAtRisk.toFixed(2)),
      };
    })
    .filter((issue): issue is GroupedIssue => Boolean(issue))
    .sort((a, b) => (b.count - a.count) || (b.estimated_value_at_risk - a.estimated_value_at_risk));
}

export function computePortfolioFromRevenue(
  filteredContracts: ContractDetail[],
  filteredRevenueContracts: ContractRevenueConfidence[],
): PortfolioSummary {
  if (!filteredRevenueContracts.length) {
    return {
      total_contracts: filteredContracts.length,
      ready: 0,
      review_required: 0,
      blocked: 0,
    };
  }

  const ready = filteredRevenueContracts.filter((contract) => contract.readiness_status === "ready").length;
  const reviewRequired = filteredRevenueContracts.filter(
    (contract) => contract.readiness_status === "review_required",
  ).length;
  const blocked = filteredRevenueContracts.filter((contract) => contract.readiness_status === "blocked").length;

  return {
    total_contracts: filteredRevenueContracts.length,
    ready,
    review_required: reviewRequired,
    blocked,
  };
}

export function buildDemoSummaryLines(
  portfolio: PortfolioSummary,
  groupedIssues: GroupedIssue[],
): string[] {
  const lines = [
    `Curated demo scope: ${portfolio.total_contracts} contracts.`,
    `Portfolio readiness: ${portfolio.ready} ready, ${portfolio.review_required} review required, ${portfolio.blocked} blocked.`,
  ];

  if (groupedIssues.length) {
    const primary = groupedIssues[0];
    lines.push(
      `Primary theme: ${primary.label} affects ${primary.count} contracts (~USD ${primary.estimated_value_at_risk.toLocaleString(undefined, { maximumFractionDigits: 2 })} at risk).`,
    );
  }

  return lines;
}

export function filterRevenueConfidence(
  revenueConfidence: RevenueConfidenceResponse,
  contractIdSet: Set<string>,
): RevenueConfidenceResponse {
  const filteredContracts = revenueConfidence.contracts.filter((contract) =>
    contractIdSet.has(contract.contract_id),
  );

  const highConfidenceRevenue = filteredContracts
    .filter((contract) => contract.confidence_bucket === "high")
    .reduce((sum, contract) => sum + contract.amount, 0);
  const mediumConfidenceRevenue = filteredContracts
    .filter((contract) => contract.confidence_bucket === "medium")
    .reduce((sum, contract) => sum + contract.amount, 0);
  const lowConfidenceRevenue = filteredContracts
    .filter((contract) => contract.confidence_bucket === "low")
    .reduce((sum, contract) => sum + contract.amount, 0);

  const totalContractedRevenue = highConfidenceRevenue + mediumConfidenceRevenue + lowConfidenceRevenue;

  const summary = [
    `Curated demo scope revenue confidence across ${filteredContracts.length} contracts.`,
    `High confidence revenue: USD ${highConfidenceRevenue.toLocaleString(undefined, { maximumFractionDigits: 2 })}.`,
  ];

  return {
    ...revenueConfidence,
    contracts: filteredContracts,
    total_contracted_revenue: Number(totalContractedRevenue.toFixed(2)),
    high_confidence_revenue: Number(highConfidenceRevenue.toFixed(2)),
    medium_confidence_revenue: Number(mediumConfidenceRevenue.toFixed(2)),
    low_confidence_revenue: Number(lowConfidenceRevenue.toFixed(2)),
    summary,
  };
}

export function filterRouteActions(
  routeActions: PortfolioRouteActionsResponse,
  contractIdSet: Set<string>,
  amountByContractId: Map<string, number>,
  portfolio: PortfolioSummary,
): PortfolioRouteActionsResponse {
  const groupedIssues = filterGroupedIssues(routeActions.grouped_issues, contractIdSet, amountByContractId);

  const actions = routeActions.actions
    .map((action) => {
      const retainedIds = action.contract_ids.filter((id) => contractIdSet.has(id));
      if (!retainedIds.length) {
        return null;
      }

      let valueAtRisk = retainedIds.reduce((sum, id) => sum + (amountByContractId.get(id) ?? 0), 0);
      if (valueAtRisk <= 0 && action.contract_ids.length > 0 && action.estimated_value_at_risk > 0) {
        valueAtRisk = action.estimated_value_at_risk * (retainedIds.length / action.contract_ids.length);
      }

      return {
        ...action,
        contract_ids: retainedIds,
        contracts_affected: retainedIds.length,
        estimated_value_at_risk: Number(valueAtRisk.toFixed(2)),
      };
    })
    .filter((action): action is RouteAction => Boolean(action));

  return {
    ...routeActions,
    summary: portfolio,
    grouped_issues: groupedIssues,
    actions,
  };
}

export function filterFounderSummary(
  founderSummary: FounderSummaryResponse,
  contractIdSet: Set<string>,
): FounderSummaryResponse {
  const topContracts = founderSummary.top_contracts ?? founderSummary.top_contracts_requiring_attention ?? [];
  const filteredAttention = topContracts.filter((contract) => {
    if (!contract.contract_id) {
      return true;
    }
    return contractIdSet.has(contract.contract_id);
  });

  return {
    ...founderSummary,
    top_contracts_requiring_attention: filteredAttention,
    top_contracts: filteredAttention,
  };
}
