export type RiskLevel = "low" | "medium" | "high";
export type ReadinessStatus = "ready" | "review_required" | "blocked";
export type RoutePriority = "low" | "medium" | "high";
export type ExecutionMode = "auto" | "approval_required" | "manual_review" | "unknown";

export interface ContractDetail {
  uuid: string | null;
  title: string | null;
  customer_name: string | null;
  customer_uuid: string | null;
  contract_status: string | null;
  contract_start_date: string | null;
  contract_end_date: string | null;
  contract_amount: number | null;
  currency: string | null;
  payment_terms: string | null;
  is_evergreen: boolean | null;
  invoice_start_date: string | null;
  preferred_invoice_day: number | null;
  plan_items: Array<Record<string, unknown>>;
  contract_summary: string | null;
}

export interface ContractListResponse {
  count: number;
  items: ContractDetail[];
}

export interface ReadinessIssue {
  issue_code: string;
  label: string;
  severity: "blocker" | "review" | "warning";
  reason: string;
}

export interface ContractReadiness {
  status: ReadinessStatus;
  risk_level: RiskLevel;
  confidence_score: number;
  blockers: string[];
  warnings: string[];
  recommended_actions: string[];
  issue_codes: string[];
  issues: ReadinessIssue[];
}

export interface DecisionBrief {
  executive_summary: string;
  key_points: string[];
  issues: string[];
  risks: string[];
  recommended_actions: string[];
  why_this_matters: string[];
}

export interface ContractPrimaryAction {
  action_code?: string | null;
  title?: string | null;
  detail?: string | null;
  priority?: string | null;
}

export interface ContractActionPreviewInput {
  action_type: string;
  title: string;
  detail?: string | null;
  priority?: string | null;
}

export interface WorkflowPayload {
  contractId: string | null;
  customerName: string | null;
  readinessStatus: ReadinessStatus;
  riskLevel: RiskLevel;
  confidenceScore: number;
  contractAmount: number;
  paymentTerms: string | null;
  blockers: string[];
  warnings: string[];
  recommendedActions: string[];
  executiveSummary: string;
}

export interface ContractAnalysisResponse {
  contract_id: string;
  readiness: ContractReadiness;
  brief: DecisionBrief;
  primary_actions?: ContractPrimaryAction[];
  workflow_payload: WorkflowPayload;
}

export interface PortfolioSummary {
  total_contracts: number;
  ready: number;
  review_required: number;
  blocked: number;
}

export interface GroupedIssue {
  issue_code: string;
  label: string;
  count: number;
  estimated_value_at_risk: number;
  severity_rank: number;
  contract_ids: string[];
}

export interface PriorityContract {
  contract_id: string;
  customer_name: string | null;
  status: ReadinessStatus;
  risk_level: RiskLevel;
  reason: string;
}

export interface PortfolioDecisionSummaryResponse {
  portfolio: PortfolioSummary;
  grouped_issues: GroupedIssue[];
  top_priority_contracts: PriorityContract[];
  summary: string[];
}

export interface RouteAction {
  type: string;
  priority: RoutePriority;
  reason: string;
  action_summary: string | null;
  owner_hint: string | null;
  contracts_affected: number;
  estimated_value_at_risk: number;
  issue_code: string | null;
  issue_label: string | null;
  contract_ids: string[];
  payload: Record<string, unknown>;
}

export interface PortfolioRouteActionsResponse {
  summary: PortfolioSummary;
  grouped_issues: GroupedIssue[];
  actions: RouteAction[];
}

export interface ContractRevenueConfidence {
  contract_id: string;
  customer_name: string | null;
  readiness_status: ReadinessStatus;
  risk_level: RiskLevel;
  amount: number;
  confidence_bucket: "high" | "medium" | "low";
  reasons: string[];
}

export interface RevenueConfidenceResponse {
  total_contracted_revenue: number;
  high_confidence_revenue: number;
  medium_confidence_revenue: number;
  low_confidence_revenue: number;
  contracts: ContractRevenueConfidence[];
  summary: string[];
}

export interface FounderSummaryAttentionContract {
  contract_id?: string | null;
  title?: string | null;
  customer_name?: string | null;
  reason?: string | null;
  status?: string | null;
  risk_level?: string | null;
}

export interface FounderSummaryResponse {
  headline?: string | null;
  subheadline?: string | null;
  portfolio_health_snapshot?: string | null;
  revenue_snapshot?: string | null;
  revenue_at_risk?: number | null;
  confidence_snapshot?: string | null;
  top_findings?: string[];
  recommended_moves?: string[];
  top_contracts_requiring_attention?: FounderSummaryAttentionContract[];
}

export interface ActionPreviewRequest {
  action_type: string;
  contract_ids?: string[];
  issue_code?: string | null;
  issue_label?: string | null;
  owner_hint?: string | null;
  action_summary?: string | null;
  payload?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface BatchActionPreviewRequest extends ActionPreviewRequest {}

export interface ActionPreviewResponse {
  [key: string]: unknown;
}

export interface ExecutionPreview {
  action_type: string;
  execution_mode: ExecutionMode;
  owner_lane: string;
  contracts_affected: number;
  contract_ids: string[];
  issue_code: string | null;
  issue_label: string | null;
  systems_touched: string[];
  justpaid_writeback_supported: boolean | null;
  execution_notes: string[];
  orchestration_payload: Record<string, unknown>;
}
