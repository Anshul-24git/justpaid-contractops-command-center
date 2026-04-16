export type RiskLevel = "low" | "medium" | "high";
export type ReadinessStatus = "ready" | "review_required" | "blocked";
export type RoutePriority = "low" | "medium" | "high";
export type ExecutionMode = "auto" | "approval_required" | "manual_review" | "unknown";
export type OrchestrationSourceContext = "contract_analysis" | "grouped_issue" | "manual_batch" | "route_action";
export type OrchestrationStatus =
  | "simulated_ready"
  | "simulated_pending_approval"
  | "simulated_manual_review"
  | "submitted_to_openclaw";
export type OrchestrationStepStatus = "completed" | "pending" | "skipped";
export type ApprovalStatus = "pending" | "not_required";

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
  readiness_rationale?: string;
  confidence_drivers?: string[];
  risk_drivers?: string[];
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
  readiness_rationale?: string;
  confidence_drivers?: string[];
  risk_drivers?: string[];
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

export interface FounderSummaryPortfolioHealth {
  total_contracts?: number | null;
  ready?: number | null;
  review_required?: number | null;
  blocked?: number | null;
}

export interface FounderSummaryRevenueView {
  total_contracted_revenue?: number | null;
  high_confidence_revenue?: number | null;
  medium_confidence_revenue?: number | null;
  low_confidence_revenue?: number | null;
  estimated_revenue_at_risk?: number | null;
}

export interface FounderSummaryRecommendedMove {
  title?: string | null;
  detail?: string | null;
  priority?: string | null;
  owner_hint?: string | null;
}

export interface FounderSummaryResponse {
  headline?: string | null;
  subheadline?: string | null;
  portfolio_health?: FounderSummaryPortfolioHealth | null;
  portfolio_health_snapshot?: string | null;
  revenue_view?: FounderSummaryRevenueView | null;
  revenue_snapshot?: string | null;
  revenue_at_risk?: number | null;
  confidence_snapshot?: string | null;
  top_findings?: string[];
  recommended_moves?: Array<string | FounderSummaryRecommendedMove>;
  top_contracts_requiring_attention?: FounderSummaryAttentionContract[];
  top_contracts?: FounderSummaryAttentionContract[];
}

export type TimelineUrgency = "low" | "medium" | "high";
export type TimelineItemType = "payment_expected" | "payment_at_risk" | "follow_up" | "escalation";

export interface TimelineItem {
  date: string;
  type: TimelineItemType;
  title: string;
  customer_name?: string | null;
  contract_id?: string | null;
  contract_ids: string[];
  issue_code?: string | null;
  issue_label?: string | null;
  owner_lane?: string | null;
  linked_run_id?: string | null;
  amount?: number | null;
  currency?: string | null;
  confidence_bucket?: "high" | "medium" | "low" | null;
  urgency: TimelineUrgency;
  notes: string[];
}

export interface TimelineOverviewResponse {
  generated_at: string;
  range_start: string;
  range_end: string;
  payments_expected: TimelineItem[];
  payments_at_risk: TimelineItem[];
  follow_ups_scheduled: TimelineItem[];
  escalations_due: TimelineItem[];
  timeline_items: TimelineItem[];
  calendar_items_by_date: Record<string, TimelineItem[]>;
  weekly_summary: string[];
  monthly_summary: string[];
}

export type WatchdogSystem = "justpaid" | "contractops" | "openclaw";
export type WatchdogEndpointType = "read" | "write" | "simulation" | "optional";

export interface WatchdogEndpointUsage {
  system: WatchdogSystem;
  method: string;
  path: string;
  endpoint_type: WatchdogEndpointType;
  purpose: string;
  notes?: string | null;
}

export interface WatchdogObjectFamily {
  family: string;
  in_use: boolean;
  usage_scope: string;
  key_fields: string[];
}

export interface WatchdogDataShapeObservation {
  object_family: string;
  field: string;
  missing_count: number;
  total_count: number;
  missing_ratio: number;
  observation: string;
}

export interface APIWatchdogOverviewResponse {
  generated_at: string;
  integration_endpoints: WatchdogEndpointUsage[];
  object_families: WatchdogObjectFamily[];
  api_coverage_observations: string[];
  data_shape_observations: WatchdogDataShapeObservation[];
  pagination_webhook_error_awareness: string[];
  automation_confidence_areas: string[];
  automation_caution_areas: string[];
}

export type BriefingType = "daily" | "weekly" | "monday" | "delta";
export type BriefingFocus = "founder" | "cto" | "ops";
export type BriefingActionPriority = "low" | "medium" | "high";

export interface BriefingGenerateRequest {
  briefing_type: BriefingType;
  focus: BriefingFocus;
  compare_to_previous: boolean;
  llm_polish: boolean;
}

export interface BriefingActionItem {
  title: string;
  owner_lane?: string | null;
  priority: BriefingActionPriority;
  due_date?: string | null;
  linked_run_id?: string | null;
  related_contract_ids: string[];
  reason?: string | null;
}

export interface BriefingRiskItem {
  title: string;
  date?: string | null;
  urgency: TimelineUrgency;
  amount?: number | null;
  customer_name?: string | null;
  linked_run_id?: string | null;
  reason?: string | null;
}

export interface BriefingSourceSnapshot {
  contracts_total: number;
  grouped_issues_count: number;
  open_runs_count: number;
  escalations_due_count: number;
  payments_at_risk_count: number;
  payments_at_risk_value: number;
}

export interface BriefingGenerateResponse {
  briefing_id: string;
  generated_at: string;
  briefing_type: BriefingType;
  focus: BriefingFocus;
  compare_to_previous: boolean;
  previous_briefing_id?: string | null;
  delta_summary?: string | null;
  changed_risks_count?: number | null;
  changed_runs_count?: number | null;
  llm_enhanced: boolean;
  headline: string;
  summary: string;
  top_findings: string[];
  open_actions: BriefingActionItem[];
  upcoming_risks: BriefingRiskItem[];
  what_changed: string[];
  recommended_moves: string[];
  source_snapshot: BriefingSourceSnapshot;
}

export interface BriefingHistoryItem {
  briefing_id: string;
  briefing_type: BriefingType;
  focus: BriefingFocus;
  created_at: string;
  headline: string;
  summary: string;
  source_snapshot: BriefingSourceSnapshot;
}

export interface BriefingHistoryResponse {
  count: number;
  items: BriefingHistoryItem[];
}

export interface ActionPreviewRequest {
  action_type: string;
  contract_id?: string;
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
  action_type?: string;
  execution_mode?: string;
  owner_hint?: string;
  owner_lane?: string;
  contracts_affected?: number;
  contract_ids?: string[];
  issue_code?: string | null;
  issue_label?: string | null;
  reason?: string;
  systems_touched?: string[];
  justpaid_writeback_supported?: boolean | null;
  orchestration_payload?: Record<string, unknown>;
  execution_notes?: string[];
  [key: string]: unknown;
}

export interface ExecutionPreview {
  action_type: string;
  execution_mode: ExecutionMode;
  owner_lane: string;
  approval_required: boolean;
  contracts_affected: number;
  contract_ids: string[];
  issue_code: string | null;
  issue_label: string | null;
  reason: string | null;
  systems_touched: string[];
  justpaid_writeback_supported: boolean | null;
  execution_notes: string[];
  orchestration_payload: Record<string, unknown>;
  source_context: OrchestrationSourceContext;
  source_summary: string | null;
  estimated_value_at_risk: number | null;
}

export interface OpenClawTriggerRequest {
  action_type: string;
  source_context: OrchestrationSourceContext;
  owner_lane?: string | null;
  contract_ids?: string[];
  issue_code?: string | null;
  issue_label?: string | null;
  approval_required?: boolean | null;
  systems_touched?: string[];
  dry_run?: boolean;
}

export interface OpenClawExecutionStep {
  step: string;
  status: OrchestrationStepStatus;
  detail: string;
}

export interface OpenClawApproval {
  owner_lane: string;
  required: boolean;
  status: ApprovalStatus;
  reason: string;
}

export interface OpenClawGatewayResponse {
  request_url?: string;
  status_code?: number;
  ok?: boolean;
  body?: unknown;
  [key: string]: unknown;
}

export interface OpenClawTriggerResponse {
  orchestration_status: OrchestrationStatus;
  execution_mode: Exclude<ExecutionMode, "unknown">;
  execution_id: string;
  summary: string;
  execution_steps: OpenClawExecutionStep[];
  approvals: OpenClawApproval[];
  systems_touched: string[];
  payload_echo: Record<string, unknown>;
  normalized_payload: Record<string, unknown>;
  openclaw_response?: OpenClawGatewayResponse | null;
  openclaw_gateway_response?: OpenClawGatewayResponse | null;
  notes: string[];
}

export interface OpenClawStatusResponse {
  checked_at: string;
  base_url: string;
  runtime_connected: boolean;
  runtime_ready: boolean;
  auth_configured: boolean;
  configured_model?: string | null;
  health_endpoint?: string | null;
  health_status_code?: number | null;
  handoff_endpoint: string;
  handoff_endpoint_reachable?: boolean | null;
  handoff_attempted: boolean;
  handoff_verified: boolean;
  simulation_only: boolean;
  notes: string[];
}

export type FounderCommandIntent =
  | "remind_me_later"
  | "send_slack_update"
  | "prepare_follow_through"
  | "prepare_exec_brief";
export type FounderCommandMode = "auto" | "preview_only" | "execute";
export type FounderExecutionStatus =
  | "preview_prepared"
  | "staged_for_execution"
  | "execution_attempted"
  | "execution_verified_partial";
export type FounderCommandResponsePackage =
  | "reminder_package"
  | "slack_package"
  | "follow_through_package"
  | "exec_brief_package";
export type FounderCommandReasoningMode = "deterministic" | "openclaw_assisted";

export interface FounderCommandRequest {
  command_text: string;
  intent_hint?: FounderCommandIntent | null;
  preset_intent?: FounderCommandIntent | null;
  selected_contract_ids?: string[];
  selected_run_id?: string | null;
  action_mode?: FounderCommandMode;
}

export interface FounderCommandContractInScope {
  contract_id: string;
  customer_name?: string | null;
  readiness_status?: string;
  risk_level?: string;
  contract_amount?: number | null;
}

export interface FounderCommandRunSelection {
  run_id?: string | null;
  source: "created" | "used" | "none";
  status?: string | null;
  summary?: string | null;
}

export interface FounderCommandSlackAction {
  included: boolean;
  delivery_stage?: string | null;
  send_attempted: boolean;
  send_succeeded: boolean;
  send_outcome_status?: "sent" | "staged" | "failed" | "not_sent" | null;
  send_outcome_reason?: string | null;
  channel?: string | null;
  audience?: string | null;
  message_text?: string | null;
  provider_response_summary?: string | null;
  notes: string[];
}

export interface FounderCommandReminderAction {
  included: boolean;
  reminder_title?: string | null;
  reminder_message?: string | null;
  top_of_mind?: string | null;
  needs_attention_now?: string | null;
  recommended_next_move?: string | null;
  suggested_revisit_time?: string | null;
  digest_text?: string | null;
  delivery_stage?: string | null;
  send_attempted: boolean;
  send_succeeded: boolean;
  send_outcome_status?: "sent" | "staged" | "failed" | null;
  send_outcome_reason?: string | null;
  delivery_channel?: string | null;
  owner_lane?: string | null;
  follow_up_channel?: string | null;
  next_follow_up_date?: string | null;
  cadence?: string | null;
  escalation_if_unresolved_by?: string | null;
}

export interface FounderCommandExecBriefAction {
  included: boolean;
  brief_headline?: string | null;
  brief_summary?: string | null;
  workbench_path?: string | null;
  route_action_type?: string | null;
  route_issue_label?: string | null;
  route_owner_lane?: string | null;
  openclaw_route_mode?: string | null;
  next_operator_step?: string | null;
}

export interface FounderCommandOpenClawAction {
  included: boolean;
  action_type?: string | null;
  orchestration_status?: string | null;
  execution_mode?: string | null;
  execution_id?: string | null;
  summary?: string | null;
  simulation_only: boolean;
  handoff_attempted: boolean;
  handoff_verified: boolean;
  runtime_connected?: boolean | null;
  notes: string[];
}

export interface FounderCommandResponse {
  intent_interpreted: FounderCommandIntent;
  response_package?: FounderCommandResponsePackage;
  recommended_action: string;
  next_operator_moves?: string[];
  contracts_in_scope: FounderCommandContractInScope[];
  run_created_or_used: FounderCommandRunSelection;
  reminder_action?: FounderCommandReminderAction;
  slack_action: FounderCommandSlackAction;
  openclaw_action: FounderCommandOpenClawAction;
  exec_brief_action?: FounderCommandExecBriefAction;
  founder_summary_message: string;
  execution_status: FounderExecutionStatus;
  reasoning_mode_used?: FounderCommandReasoningMode;
  reasoning_attempted?: boolean;
  reasoning_succeeded?: boolean;
  reasoning_summary?: string;
  truth_notes: string[];
}

export type SlackDeliveryStage = "draft_only" | "staged_for_send" | "send_attempted";

export interface SlackCommunicationRequestBase {
  run_id?: string;
  communication_index?: number;
  message_text?: string;
  audience?: string;
  purpose?: string;
  target_channel?: string;
  target_dm?: string;
}

export interface SlackPreviewRequest extends SlackCommunicationRequestBase {
  stage_for_send?: boolean;
}

export type SlackSendRequest = SlackCommunicationRequestBase;

export interface SlackCommunicationResponse {
  delivery_stage: SlackDeliveryStage;
  channel: string;
  audience: string;
  message_text: string;
  send_attempted: boolean;
  send_succeeded: boolean;
  provider_response_summary: string;
  provider_response?: Record<string, unknown> | null;
  source_run_id?: string | null;
  source_communication_index?: number | null;
  notes: string[];
}

export interface DemoBootstrapStateRequest {
  reset_existing?: boolean;
  include_timeline_preview?: boolean;
}

export interface DemoBootstrapRunItem {
  run_id: string;
  created_at: string;
  status: AgentRunStatus;
  intent_type: AgentIntentType;
  instruction: string;
  source: string;
}

export interface DemoBootstrapBriefingItem {
  briefing_id: string;
  briefing_type: BriefingType;
  focus: BriefingFocus;
  created_at: string;
  headline: string;
}

export interface DemoBootstrapTimelineCounts {
  payments_expected: number;
  payments_at_risk: number;
  follow_ups_scheduled: number;
  escalations_due: number;
  timeline_items: number;
}

export interface DemoBootstrapPostState {
  runs_total: number;
  open_runs: number;
  briefing_history_total: number;
  timeline?: DemoBootstrapTimelineCounts | null;
}

export interface DemoBootstrapStateResponse {
  generated_at: string;
  reset_existing: boolean;
  created_runs: DemoBootstrapRunItem[];
  created_briefings: DemoBootstrapBriefingItem[];
  created_bulk_run_id?: string | null;
  post_state: DemoBootstrapPostState;
  notes: string[];
}

export type AgentIntentType =
  | "portfolio_follow_through"
  | "contract_follow_through"
  | "issue_remediation"
  | "execution_handoff"
  | "implementation_coordination";

export type AgentRunStatus =
  | "planned"
  | "communications_prepared"
  | "follow_up_scheduled"
  | "escalation_pending"
  | "resolved";

export interface AgentPlanRequest {
  instruction: string;
  transcript_text?: string;
  contract_id?: string;
  contract_ids?: string[];
  issue_code?: string;
  grouped_issue_label?: string;
  route_action_id?: string;
  owner_lane?: string;
}

export interface AgentBulkRunRequest {
  grouped_issue_label?: string;
  issue_code?: string;
  owner_lane?: string;
  contract_ids?: string[];
  instruction?: string;
  transcript_text?: string;
}

export interface AgentPlanSelectedContext {
  contract_id: string | null;
  contract_ids: string[];
  issue_code: string | null;
  grouped_issue_label: string | null;
  route_action_id: string | null;
  owner_lane: string | null;
}

export interface AgentContractInScope {
  contract_id: string;
  customer_name: string | null;
  readiness_status: string;
  risk_level: string;
  contract_amount: number | null;
}

export interface AgentIssueInScope {
  issue_code: string | null;
  issue_label: string;
  contracts_affected: number;
  contract_ids: string[];
}

export interface AgentTask {
  task_id: string;
  title: string;
  owner_lane: string;
  status: "planned";
  rationale: string;
}

export interface AgentCommunicationAction {
  channel: string;
  audience: string;
  purpose: string;
  subject: string | null;
  draft: string;
  recommended_send_timing: string;
  urgency: "low" | "medium" | "high";
  owner_lane: string | null;
  context_reference: string | null;
  message_goal: string | null;
}

export interface AgentFollowUp {
  timing: string;
  owner_lane: string;
  trigger: string;
  success_criteria: string;
  next_follow_up_date: string;
  cadence: "daily" | "weekly" | "biweekly";
  follow_up_channel: string;
  escalation_if_unresolved_by: string;
  escalation_reason: string;
  urgency: "low" | "medium" | "high";
}

export interface AgentOpenClawPlan {
  action_type: string;
  source_context: OrchestrationSourceContext;
  owner_lane: string;
  contract_ids: string[];
  issue_code: string | null;
  issue_label: string | null;
  approval_required: boolean;
  systems_touched: string[];
  dry_run_default: boolean;
  route_action_id: string | null;
}

export interface AgentPlanResponse {
  run_id: string;
  created_at: string;
  updated_at: string;
  instruction: string;
  transcript_text: string | null;
  selected_context: AgentPlanSelectedContext;
  status: AgentRunStatus;
  status_reason: string;
  next_status_options: AgentRunStatus[];
  goal: string;
  intent_type: AgentIntentType;
  summary: string;
  contracts_in_scope: AgentContractInScope[];
  issues_in_scope: AgentIssueInScope[];
  tasks: AgentTask[];
  communication_actions: AgentCommunicationAction[];
  follow_up: AgentFollowUp[];
  openclaw_plan: AgentOpenClawPlan;
  llm_enhanced: boolean;
}

export interface AgentRunListItem {
  run_id: string;
  created_at: string;
  updated_at: string;
  instruction: string;
  status: AgentRunStatus;
  status_reason: string;
  intent_type: AgentIntentType;
  goal: string;
  summary: string;
}

export interface AgentRunsResponse {
  count: number;
  items: AgentRunListItem[];
}

export type AgentRunActivityType =
  | "created"
  | "communications_prepared"
  | "follow_up_scheduled"
  | "status_changed"
  | "escalation_pending"
  | "resolved";

export interface AgentRunActivityItem {
  activity_type: AgentRunActivityType;
  occurred_at: string;
  title: string;
  detail: string | null;
  status: AgentRunStatus | null;
}

export interface AgentRunActivityResponse {
  run_id: string;
  generated_at: string;
  status: AgentRunStatus;
  status_reason: string;
  items: AgentRunActivityItem[];
}
