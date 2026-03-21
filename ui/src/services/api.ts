import type {
  ActionPreviewRequest,
  ActionPreviewResponse,
  BatchActionPreviewRequest,
  ContractAnalysisResponse,
  ContractListResponse,
  FounderSummaryResponse,
  PortfolioDecisionSummaryResponse,
  PortfolioRouteActionsResponse,
  RevenueConfidenceResponse,
} from "../types/api";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "/api").replace(/\/$/, "");

function buildUrl(path: string): string {
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }
  return `${API_BASE_URL}${path}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(buildUrl(path), {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const data = (await response.json()) as { detail?: string };
      if (typeof data?.detail === "string" && data.detail.trim().length > 0) {
        detail = data.detail;
      }
    } catch {
      const fallback = await response.text();
      if (fallback.trim().length > 0) {
        detail = fallback;
      }
    }
    throw new Error(detail);
  }

  return (await response.json()) as T;
}

export const api = {
  getDecisionSummary: () =>
    request<PortfolioDecisionSummaryResponse>("/portfolio/decision-summary"),

  getContracts: () => request<ContractListResponse>("/contracts"),

  getContractAnalysis: (contractId: string) =>
    request<ContractAnalysisResponse>(`/contracts/${contractId}/analyze`, {
      method: "POST",
    }),

  getRouteActions: () =>
    request<PortfolioRouteActionsResponse>("/portfolio/route-actions", {
      method: "POST",
    }),

  getRevenueConfidence: () =>
    request<RevenueConfidenceResponse>("/portfolio/revenue-confidence"),

  getFounderSummary: () =>
    request<FounderSummaryResponse>("/portfolio/founder-summary"),

  previewAction: (payload: ActionPreviewRequest) =>
    request<ActionPreviewResponse>("/actions/preview", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  previewBatchAction: (payload: BatchActionPreviewRequest) =>
    request<ActionPreviewResponse>("/actions/batch-preview", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
