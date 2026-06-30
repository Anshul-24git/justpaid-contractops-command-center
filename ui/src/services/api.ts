import type {
  APIWatchdogOverviewResponse,
  AgentRunActivityResponse,
  AgentBulkRunRequest,
  DemoBootstrapStateRequest,
  DemoBootstrapStateResponse,
  BriefingHistoryResponse,
  BriefingGenerateRequest,
  BriefingGenerateResponse,
  AgentPlanRequest,
  AgentPlanResponse,
  AgentRunsResponse,
  ActionPreviewRequest,
  ActionPreviewResponse,
  BatchActionPreviewRequest,
  ContractAnalysisResponse,
  ContractListResponse,
  FounderSummaryResponse,
  FounderCommandRequest,
  FounderCommandResponse,
  OpenClawTriggerRequest,
  OpenClawTriggerResponse,
  OpenClawStatusResponse,
  PortfolioDecisionSummaryResponse,
  PortfolioRouteActionsResponse,
  RevenueConfidenceResponse,
  SlackCommunicationResponse,
  SlackPreviewRequest,
  SlackSendRequest,
  TimelineOverviewResponse,
} from "../types/api";
import { getStaticDemoResponse, STATIC_DEMO_ENABLED } from "./staticDemoApi";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "/api").replace(/\/$/, "");

function buildUrl(path: string): string {
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }
  return `${API_BASE_URL}${path}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (STATIC_DEMO_ENABLED) {
    return getStaticDemoResponse<T>(path, init);
  }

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

  getTimelineOverview: (llmSummary = false) =>
    request<TimelineOverviewResponse>(`/timeline/overview${llmSummary ? "?llm_summary=true" : ""}`),

  getAPIWatchdogOverview: () =>
    request<APIWatchdogOverviewResponse>("/api-watchdog/overview"),

  getOpenClawStatus: () =>
    request<OpenClawStatusResponse>("/openclaw/status"),

  generateBriefing: (payload: BriefingGenerateRequest) =>
    request<BriefingGenerateResponse>("/briefings/generate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  bootstrapDemoState: (payload: DemoBootstrapStateRequest) =>
    request<DemoBootstrapStateResponse>("/demo/bootstrap-state", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getBriefingHistory: (limit = 20) =>
    request<BriefingHistoryResponse>(`/briefings/history?limit=${Math.max(1, Math.min(limit, 200))}`),

  createAgentPlan: (payload: AgentPlanRequest) =>
    request<AgentPlanResponse>("/agent/plan", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  createAgentBulkRun: (payload: AgentBulkRunRequest) =>
    request<AgentPlanResponse>("/agent/runs/bulk", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getAgentRuns: () =>
    request<AgentRunsResponse>("/agent/runs"),

  getAgentRun: (runId: string) =>
    request<AgentPlanResponse>(`/agent/runs/${runId}`),

  getAgentRunActivity: (runId: string) =>
    request<AgentRunActivityResponse>(`/agent/runs/${runId}/activity`),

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

  runFounderCommand: (payload: FounderCommandRequest) =>
    request<FounderCommandResponse>("/actions/founder-command", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  triggerOpenClaw: (payload: OpenClawTriggerRequest) =>
    request<OpenClawTriggerResponse>("/orchestration/openclaw/trigger", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  previewSlackCommunication: (payload: SlackPreviewRequest) =>
    request<SlackCommunicationResponse>("/communications/slack/preview", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  sendSlackCommunication: (payload: SlackSendRequest) =>
    request<SlackCommunicationResponse>("/communications/slack/send", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
