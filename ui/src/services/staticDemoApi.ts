import type {
  APIWatchdogOverviewResponse,
  ActionPreviewResponse,
  AgentPlanResponse,
  AgentRunActivityResponse,
  AgentRunsResponse,
  BriefingGenerateResponse,
  BriefingHistoryResponse,
  ContractAnalysisResponse,
  ContractDetail,
  ContractListResponse,
  DemoBootstrapStateResponse,
  FounderCommandIntent,
  FounderCommandRequest,
  FounderCommandResponse,
  FounderSummaryResponse,
  OpenClawStatusResponse,
  OpenClawTriggerResponse,
  PortfolioDecisionSummaryResponse,
  PortfolioRouteActionsResponse,
  RevenueConfidenceResponse,
  SlackCommunicationResponse,
  SlackSendRequest,
  TimelineOverviewResponse,
  TimelineItem,
} from "../types/api";

export const STATIC_DEMO_ENABLED = import.meta.env.VITE_STATIC_DEMO === "true";

const nowIso = "2026-06-29T15:00:00.000Z";
const tomorrow = "2026-06-30";
const nextWeek = "2026-07-06";

const contracts: ContractDetail[] = [
  contract("9fe88cd6-151b-4e98-8478-4455cc89e73c", "State & Freedom Clothing Co", "Implementation Services Agreement", "Accepted", 138000, "net 30", "2026-02-01", 1),
  contract("6624926b-e6a2-43a8-b7c6-ace0be839ab4", "J. Crew Group", "Enterprise Rollout Order Form", "Accepted", 215000, "net 45", "2026-02-15", 15),
  contract("a425c23c-d579-4ebe-bcee-e1659f47759a", "Astron Group Inc", "Implementation Order Form", "Accepted", 126000, "net 90", "2026-03-01", 1),
  contract("26966960-ff22-4e18-8ead-dc83725fdb6a", "Match Innovation", "Platform Services Agreement", "Draft", 98000, "net 30", null, null),
  contract("e1530c6e-9750-4303-bcec-aad5500b67c7", "Billiard", "Pilot Implementation Agreement", "Accepted", 62000, "net 30", "2026-03-15", null),
  contract("808f8ea2-9d0e-4807-b254-263d0e085287", "Baseline", "Managed Services Order", "Accepted", 88000, "net 60", "2026-04-01", 1),
  contract("3b191a81-b459-44a1-835f-323f28946fce", "Pretty Pets", "Renewal Order Form", "Draft", 54000, "net 30", null, null),
  contract("fec0b782-0929-4735-aef7-1080b7662824", "Acme Inc", "Annual Services Agreement", "Accepted", 150000, "net 30", "2026-04-15", 15),
];

const readinessById: Record<string, { status: "ready" | "review_required" | "blocked"; risk: "low" | "medium" | "high"; confidence: number; reason: string }> = {
  "9fe88cd6-151b-4e98-8478-4455cc89e73c": { status: "ready", risk: "low", confidence: 92, reason: "Billing start, amount, and payment terms are complete." },
  "6624926b-e6a2-43a8-b7c6-ace0be839ab4": { status: "review_required", risk: "medium", confidence: 74, reason: "Higher value rollout with payment terms that should be reviewed before follow-through." },
  "a425c23c-d579-4ebe-bcee-e1659f47759a": { status: "review_required", risk: "high", confidence: 66, reason: "Net 90 terms create collection timing pressure." },
  "26966960-ff22-4e18-8ead-dc83725fdb6a": { status: "blocked", risk: "high", confidence: 38, reason: "Draft status and missing invoice start block billing readiness." },
  "e1530c6e-9750-4303-bcec-aad5500b67c7": { status: "review_required", risk: "medium", confidence: 70, reason: "Preferred invoice day is missing." },
  "808f8ea2-9d0e-4807-b254-263d0e085287": { status: "ready", risk: "medium", confidence: 84, reason: "Billing fields are complete; terms are longer than ideal." },
  "3b191a81-b459-44a1-835f-323f28946fce": { status: "blocked", risk: "high", confidence: 42, reason: "Draft renewal needs owner decision before billing handoff." },
  "fec0b782-0929-4735-aef7-1080b7662824": { status: "ready", risk: "low", confidence: 91, reason: "Clean billing setup and standard payment terms." },
};

const groupedIssues = [
  {
    issue_code: "billing_setup_incomplete",
    label: "Billing setup incomplete",
    count: 3,
    estimated_value_at_risk: 214000,
    severity_rank: 3,
    contract_ids: [
      "26966960-ff22-4e18-8ead-dc83725fdb6a",
      "e1530c6e-9750-4303-bcec-aad5500b67c7",
      "3b191a81-b459-44a1-835f-323f28946fce",
    ],
  },
  {
    issue_code: "collections_risk_long_terms",
    label: "Payment terms create collection risk",
    count: 2,
    estimated_value_at_risk: 214000,
    severity_rank: 2,
    contract_ids: [
      "a425c23c-d579-4ebe-bcee-e1659f47759a",
      "808f8ea2-9d0e-4807-b254-263d0e085287",
    ],
  },
];

const portfolio = {
  total_contracts: 8,
  ready: 3,
  review_required: 3,
  blocked: 2,
};

const agentRun = buildAgentRun();

export async function getStaticDemoResponse<T>(path: string, init?: RequestInit): Promise<T> {
  const cleanPath = path.split("?")[0];
  const body = parseBody(init);

  const response =
    routeStaticResponse(cleanPath, body)
    ?? routeContractAnalysis(cleanPath)
    ?? routeAgentRun(cleanPath)
    ?? routeAgentActivity(cleanPath);

  if (!response) {
    throw new Error(`Static demo response is not configured for ${path}.`);
  }
  return clone(response) as T;
}

function routeStaticResponse(path: string, body: Record<string, unknown>): unknown | null {
  if (path === "/contracts") return contractList;
  if (path === "/portfolio/decision-summary") return decisionSummary;
  if (path === "/portfolio/revenue-confidence") return revenueConfidence;
  if (path === "/portfolio/founder-summary") return founderSummary;
  if (path === "/portfolio/route-actions") return routeActions;
  if (path === "/timeline/overview") return timelineOverview;
  if (path === "/api-watchdog/overview") return watchdogOverview;
  if (path === "/openclaw/status") return openClawStatus;
  if (path === "/agent/runs") return agentRuns;
  if (path === "/agent/plan" || path === "/agent/runs/bulk") return agentRun;
  if (path === "/actions/founder-command") return founderCommand(body as Partial<FounderCommandRequest>);
  if (path === "/actions/preview" || path === "/actions/batch-preview") return actionPreview(body);
  if (path === "/orchestration/openclaw/trigger") return openClawTrigger(body);
  if (path === "/communications/slack/preview" || path === "/communications/slack/send") return slackResponse(path, body as Partial<SlackSendRequest>);
  if (path === "/demo/bootstrap-state") return demoBootstrap;
  if (path === "/briefings/generate") return briefing;
  if (path === "/briefings/history") return briefingHistory;
  return null;
}

function routeContractAnalysis(path: string): ContractAnalysisResponse | null {
  const match = path.match(/^\/contracts\/([^/]+)\/analyze$/);
  if (!match) return null;
  const contractId = decodeURIComponent(match[1]);
  const selected = contracts.find((item) => item.uuid === contractId) ?? contracts[0];
  return analysisForContract(selected);
}

function routeAgentRun(path: string): AgentPlanResponse | null {
  return path === `/agent/runs/${agentRun.run_id}` ? agentRun : null;
}

function routeAgentActivity(path: string): AgentRunActivityResponse | null {
  if (path !== `/agent/runs/${agentRun.run_id}/activity`) return null;
  return {
    run_id: agentRun.run_id,
    generated_at: nowIso,
    status: agentRun.status,
    status_reason: agentRun.status_reason,
    items: [
      { activity_type: "created", occurred_at: nowIso, title: "Run created", detail: "Static demo run seeded for public portfolio walkthrough.", status: "planned" },
      { activity_type: "communications_prepared", occurred_at: nowIso, title: "Slack digest prepared", detail: "Founder-readable update staged for internal implementation owners.", status: "communications_prepared" },
      { activity_type: "follow_up_scheduled", occurred_at: nowIso, title: "Follow-up checkpoint staged", detail: `Next follow-up: ${tomorrow}.`, status: "follow_up_scheduled" },
    ],
  };
}

const contractList: ContractListResponse = {
  count: contracts.length,
  items: contracts,
};

const decisionSummary: PortfolioDecisionSummaryResponse = {
  portfolio,
  grouped_issues: groupedIssues,
  top_priority_contracts: [
    priority("26966960-ff22-4e18-8ead-dc83725fdb6a"),
    priority("3b191a81-b459-44a1-835f-323f28946fce"),
    priority("a425c23c-d579-4ebe-bcee-e1659f47759a"),
  ],
  summary: [
    "Curated public demo scope: 8 contracts across ready, review-required, and blocked states.",
    "Primary pressure point: billing setup incomplete across 3 contracts.",
    "Execution story: stage Slack update and OpenClaw dry-run without claiming downstream completion.",
  ],
};

const revenueConfidence: RevenueConfidenceResponse = {
  total_contracted_revenue: 931000,
  high_confidence_revenue: 376000,
  medium_confidence_revenue: 365000,
  low_confidence_revenue: 190000,
  contracts: contracts.map((item) => {
    const readiness = readinessById[item.uuid ?? ""];
    return {
      contract_id: item.uuid ?? "",
      customer_name: item.customer_name,
      readiness_status: readiness.status,
      risk_level: readiness.risk,
      amount: item.contract_amount ?? 0,
      confidence_bucket: readiness.confidence >= 85 ? "high" : readiness.confidence >= 65 ? "medium" : "low",
      reasons: [readiness.reason],
    };
  }),
  summary: [
    "USD 376,000 is high confidence and ready for normal follow-through.",
    "USD 190,000 is low confidence due to blocked billing readiness.",
  ],
};

const routeActions: PortfolioRouteActionsResponse = {
  summary: portfolio,
  grouped_issues: groupedIssues,
  actions: [
    {
      type: "create_review_batch",
      priority: "high",
      reason: "Three contracts need billing setup or renewal owner decisions before they are bill-ready.",
      action_summary: "Create billing setup remediation batch",
      owner_hint: "ops",
      contracts_affected: 3,
      estimated_value_at_risk: 214000,
      issue_code: "billing_setup_incomplete",
      issue_label: "Billing setup incomplete",
      contract_ids: groupedIssues[0].contract_ids,
      payload: { source_context: "grouped_issue", dry_run: true },
    },
    {
      type: "request_billing_review",
      priority: "medium",
      reason: "Long payment terms should be reviewed before implementation handoff.",
      action_summary: "Review collection timing risk",
      owner_hint: "finance",
      contracts_affected: 2,
      estimated_value_at_risk: 214000,
      issue_code: "collections_risk_long_terms",
      issue_label: "Payment terms create collection risk",
      contract_ids: groupedIssues[1].contract_ids,
      payload: { source_context: "route_action", dry_run: true },
    },
  ],
};

const founderSummary: FounderSummaryResponse = {
  headline: "Three contracts are ready, five need operator attention.",
  subheadline: "The public demo shows deterministic portfolio intelligence plus staged outward action.",
  portfolio_health: portfolio,
  portfolio_health_snapshot: "Portfolio snapshot: 3 ready, 3 review required, 2 blocked across 8 contracts.",
  revenue_view: {
    total_contracted_revenue: 931000,
    high_confidence_revenue: 376000,
    medium_confidence_revenue: 365000,
    low_confidence_revenue: 190000,
    estimated_revenue_at_risk: 428000,
  },
  revenue_snapshot: "USD 428,000 has review or blocked readiness pressure.",
  confidence_snapshot: "Confidence is strongest where billing dates, terms, and invoice preferences are complete.",
  top_findings: [
    "Billing setup incomplete is the highest-value operational issue.",
    "Long payment terms create collection timing pressure.",
    "OpenClaw handoff is shown truthfully as staged/simulation-first.",
  ],
  recommended_moves: [
    { title: "Stage Slack update", detail: "Send founder-readable digest to implementation owners.", priority: "high", owner_hint: "ops" },
    { title: "Prepare OpenClaw dry-run", detail: "Preview remediation payload before any live handoff claim.", priority: "medium", owner_hint: "ops" },
  ],
  top_contracts: decisionSummary.top_priority_contracts.map((item) => ({
    contract_id: item.contract_id,
    customer_name: item.customer_name,
    reason: item.reason,
    status: item.status,
    risk_level: item.risk_level,
  })),
};

const timelineOverview: TimelineOverviewResponse = {
  generated_at: nowIso,
  range_start: "2026-06-29",
  range_end: "2026-07-29",
  payments_expected: [
    timelineItem("2026-07-01", "payment_expected", "Expected invoice start: State & Freedom", "State & Freedom Clothing Co", "9fe88cd6-151b-4e98-8478-4455cc89e73c", 138000, "high"),
    timelineItem("2026-07-15", "payment_expected", "Expected invoice start: Acme Inc", "Acme Inc", "fec0b782-0929-4735-aef7-1080b7662824", 150000, "high"),
  ],
  payments_at_risk: [
    timelineItem("2026-07-03", "payment_at_risk", "Blocked billing setup: Match Innovation", "Match Innovation", "26966960-ff22-4e18-8ead-dc83725fdb6a", 98000, "high"),
  ],
  follow_ups_scheduled: [
    timelineItem(tomorrow, "follow_up", "Follow up on billing setup remediation", null, "26966960-ff22-4e18-8ead-dc83725fdb6a", null, "medium"),
  ],
  escalations_due: [
    timelineItem(nextWeek, "escalation", "Escalate unresolved blocked contracts", null, "3b191a81-b459-44a1-835f-323f28946fce", null, "high"),
  ],
  timeline_items: [],
  calendar_items_by_date: {},
  weekly_summary: ["This week: clear billing setup blockers and confirm owner lane."],
  monthly_summary: ["July focus: convert review-required contracts into high-confidence revenue."],
};
timelineOverview.timeline_items = [
  ...timelineOverview.payments_expected,
  ...timelineOverview.payments_at_risk,
  ...timelineOverview.follow_ups_scheduled,
  ...timelineOverview.escalations_due,
];
timelineOverview.calendar_items_by_date = Object.fromEntries(
  timelineOverview.timeline_items.map((item) => [item.date, timelineOverview.timeline_items.filter((candidate) => candidate.date === item.date)]),
);

const watchdogOverview: APIWatchdogOverviewResponse = {
  generated_at: nowIso,
  integration_endpoints: [
    { system: "justpaid", method: "GET", path: "/api/v1/contract/", endpoint_type: "read", purpose: "Contract list source context." },
    { system: "contractops", method: "POST", path: "/actions/founder-command", endpoint_type: "simulation", purpose: "Founder action package generation." },
    { system: "openclaw", method: "POST", path: "/api/execute", endpoint_type: "optional", purpose: "Optional gateway handoff acceptance." },
  ],
  object_families: [
    { family: "contracts", in_use: true, usage_scope: "readiness/risk/confidence", key_fields: ["uuid", "customer", "amount", "payment_terms"] },
    { family: "runs", in_use: true, usage_scope: "agent follow-through", key_fields: ["run_id", "status", "follow_up"] },
  ],
  api_coverage_observations: ["Public demo uses static data; private deployment can reconnect to JustPaid."],
  data_shape_observations: [
    { object_family: "contracts", field: "invoice_start_date", missing_count: 2, total_count: 8, missing_ratio: 0.25, observation: "Missing invoice dates drive blocked readiness." },
  ],
  pagination_webhook_error_awareness: ["Webhook ingestion is not implemented in this V1 demo."],
  automation_confidence_areas: ["Readiness classification", "Slack digest preview", "OpenClaw dry-run payloads"],
  automation_caution_areas: ["No JustPaid mutation", "Gateway acceptance is not downstream completion"],
};

const openClawStatus: OpenClawStatusResponse = {
  checked_at: nowIso,
  base_url: "static-demo",
  runtime_connected: false,
  runtime_ready: false,
  auth_configured: false,
  configured_model: "static demo mode",
  health_endpoint: null,
  health_status_code: null,
  handoff_endpoint: "/api/execute",
  handoff_endpoint_reachable: false,
  handoff_attempted: false,
  handoff_verified: false,
  simulation_only: true,
  notes: [
    "Public demo mode uses static responses and does not call a live OpenClaw runtime.",
    "OpenClaw handoff remains simulation-only in this hosted preview.",
  ],
};

const agentRuns: AgentRunsResponse = {
  count: 1,
  items: [{
    run_id: agentRun.run_id,
    created_at: agentRun.created_at,
    updated_at: agentRun.updated_at,
    instruction: agentRun.instruction,
    status: agentRun.status,
    status_reason: agentRun.status_reason,
    intent_type: agentRun.intent_type,
    goal: agentRun.goal,
    summary: agentRun.summary,
  }],
};

const demoBootstrap: DemoBootstrapStateResponse = {
  generated_at: nowIso,
  reset_existing: true,
  created_runs: [{ run_id: agentRun.run_id, created_at: nowIso, status: agentRun.status, intent_type: agentRun.intent_type, instruction: agentRun.instruction, source: "static_demo" }],
  created_briefings: [{ briefing_id: "brief_static_001", briefing_type: "daily", focus: "founder", created_at: nowIso, headline: "Static demo portfolio is ready for walkthrough." }],
  created_bulk_run_id: agentRun.run_id,
  post_state: { runs_total: 1, open_runs: 1, briefing_history_total: 1, timeline: { payments_expected: 2, payments_at_risk: 1, follow_ups_scheduled: 1, escalations_due: 1, timeline_items: 5 } },
  notes: ["Static public demo state is already seeded."],
};

const briefing: BriefingGenerateResponse = {
  briefing_id: "brief_static_001",
  generated_at: nowIso,
  briefing_type: "daily",
  focus: "founder",
  compare_to_previous: false,
  previous_briefing_id: null,
  delta_summary: "Static demo baseline generated.",
  changed_risks_count: 0,
  changed_runs_count: 1,
  llm_enhanced: false,
  headline: "Billing setup is the main portfolio pressure point.",
  summary: "Three contracts are ready; five need review or unblock work before confident follow-through.",
  top_findings: founderSummary.top_findings ?? [],
  open_actions: [{ title: "Clear billing setup blockers", owner_lane: "ops", priority: "high", due_date: tomorrow, linked_run_id: agentRun.run_id, related_contract_ids: groupedIssues[0].contract_ids, reason: "Highest-value operational issue." }],
  upcoming_risks: [{ title: "Blocked billing setup", date: nextWeek, urgency: "high", amount: 214000, customer_name: "Match Innovation / Pretty Pets", linked_run_id: agentRun.run_id, reason: "Needs owner assignment." }],
  what_changed: ["Static public demo mode is active."],
  recommended_moves: ["Show Snapshot, Ask the Agent, then Execution."],
  source_snapshot: { contracts_total: 8, grouped_issues_count: 2, open_runs_count: 1, escalations_due_count: 1, payments_at_risk_count: 1, payments_at_risk_value: 98000 },
};

const briefingHistory: BriefingHistoryResponse = {
  count: 1,
  items: [{
    briefing_id: briefing.briefing_id,
    briefing_type: briefing.briefing_type,
    focus: briefing.focus,
    created_at: briefing.generated_at,
    headline: briefing.headline,
    summary: briefing.summary,
    source_snapshot: briefing.source_snapshot,
  }],
};

function founderCommand(payload: Partial<FounderCommandRequest>): FounderCommandResponse {
  const command = (payload.command_text ?? "").toLowerCase();
  const intent = inferIntent(command, payload.preset_intent ?? payload.intent_hint ?? "prepare_follow_through");
  const isSlack = intent === "send_slack_update";
  const isReminder = intent === "remind_me_later";
  const actionMode = payload.action_mode ?? "preview_only";
  const messageText = isReminder ? reminderDigest() : slackDigest();
  return {
    intent_interpreted: intent,
    response_package: isReminder ? "reminder_package" : isSlack ? "slack_package" : intent === "prepare_exec_brief" ? "exec_brief_package" : "follow_through_package",
    recommended_action: isSlack ? "Stage a concise Slack digest for implementation owners." : isReminder ? "Stage a reminder digest for tomorrow." : "Prepare follow-through plan and OpenClaw dry-run package.",
    next_operator_moves: ["Review the scoped contracts.", "Use Execution to preview the staged handoff."],
    contracts_in_scope: agentRun.contracts_in_scope,
    run_created_or_used: { run_id: agentRun.run_id, source: "used", status: agentRun.status, summary: agentRun.summary },
    reminder_action: { included: isReminder, reminder_title: "Reminder prepared", reminder_message: "Remember blocked contracts tomorrow.", top_of_mind: "Blocked contracts: Match Innovation and Pretty Pets.", needs_attention_now: "Billing setup blockers can slow revenue recognition.", recommended_next_move: "Revisit tomorrow and assign one owner per blocker.", suggested_revisit_time: "tomorrow", digest_text: messageText, delivery_stage: "staged_for_send", send_attempted: false, send_succeeded: false, send_outcome_status: "staged", send_outcome_reason: "Static demo stages reminders without sending.", delivery_channel: "static-demo", owner_lane: "ops", follow_up_channel: "slack_internal", next_follow_up_date: tomorrow, cadence: "daily", escalation_if_unresolved_by: nextWeek },
    slack_action: { included: isSlack, delivery_stage: "staged_for_send", send_attempted: false, send_succeeded: false, send_outcome_status: isSlack ? "staged" : "not_sent", send_outcome_reason: "Static public demo does not send external Slack messages.", channel: "static-demo", audience: "internal_implementation_team", message_text: isSlack ? messageText : null, provider_response_summary: "Static demo staged message; no Slack API call attempted.", notes: ["No external Slack delivery was attempted in public demo mode."] },
    openclaw_action: { included: intent === "prepare_follow_through", action_type: "create_review_batch", orchestration_status: "simulated_pending_approval", execution_mode: "approval_required", execution_id: "ocrun_static_demo", summary: "Static demo OpenClaw handoff preview prepared.", simulation_only: true, handoff_attempted: false, handoff_verified: false, runtime_connected: false, notes: ["Simulation-only public demo output."] },
    exec_brief_action: { included: intent === "prepare_exec_brief", brief_headline: "Execution package prepared", brief_summary: "Open workbench and review staged remediation payload.", workbench_path: "/execution", route_action_type: "create_review_batch", route_issue_label: "Billing setup incomplete", route_owner_lane: "ops", openclaw_route_mode: "simulation", next_operator_step: "Open Execution and review dry-run package." },
    founder_summary_message: "Static demo founder command package prepared without external sends or JustPaid mutation.",
    execution_status: actionMode === "execute" ? "staged_for_execution" : "preview_prepared",
    reasoning_mode_used: "deterministic",
    reasoning_attempted: false,
    reasoning_succeeded: false,
    reasoning_summary: "Static demo uses deterministic canned context.",
    truth_notes: ["No JustPaid mutation.", "No external Slack delivery.", "OpenClaw remains simulation-only."],
  };
}

function actionPreview(payload: Record<string, unknown>): ActionPreviewResponse {
  const contractIds = Array.isArray(payload.contract_ids) ? payload.contract_ids.filter((id): id is string => typeof id === "string") : [String(payload.contract_id ?? groupedIssues[0].contract_ids[0])];
  return {
    action_type: String(payload.action_type ?? "create_review_batch"),
    execution_mode: "approval_required",
    owner_hint: "ops",
    owner_lane: "ops",
    contracts_affected: contractIds.length,
    contract_ids: contractIds,
    issue_code: typeof payload.issue_code === "string" ? payload.issue_code : "billing_setup_incomplete",
    issue_label: typeof payload.issue_label === "string" ? payload.issue_label : "Billing setup incomplete",
    reason: "Static demo preview: remediation package is staged for operator review.",
    systems_touched: ["ContractOps", "OpenClaw"],
    justpaid_writeback_supported: false,
    orchestration_payload: { dry_run: true, approval_required: true },
    execution_notes: ["Simulation only: no external system is mutated."],
  };
}

function openClawTrigger(payload: Record<string, unknown>): OpenClawTriggerResponse {
  const preview = actionPreview(payload);
  return {
    orchestration_status: "simulated_pending_approval",
    execution_mode: "approval_required",
    execution_id: "ocrun_static_demo",
    summary: "Static demo OpenClaw handoff prepared in simulation mode.",
    execution_steps: [
      { step: "validate_request", status: "completed", detail: "Payload shape is valid." },
      { step: "approval_gate", status: "pending", detail: "Operator approval required before any real handoff." },
    ],
    approvals: [{ owner_lane: "ops", required: true, status: "pending", reason: "Static demo keeps execution staged." }],
    systems_touched: ["ContractOps", "OpenClaw"],
    payload_echo: payload,
    normalized_payload: { ...preview, dry_run: true },
    openclaw_response: null,
    openclaw_gateway_response: null,
    notes: ["Simulation only: no OpenClaw gateway call or JustPaid mutation was performed."],
  };
}

function slackResponse(path: string, payload: Partial<SlackSendRequest>): SlackCommunicationResponse {
  const isSend = path.endsWith("/send");
  return {
    delivery_stage: "staged_for_send",
    channel: payload.target_channel ?? "static-demo",
    audience: payload.audience ?? "internal_implementation_team",
    message_text: payload.message_text ?? slackDigest(),
    send_attempted: false,
    send_succeeded: false,
    provider_response_summary: isSend
      ? "Static public demo stages Slack sends without calling Slack API."
      : "Static demo preview prepared; no Slack send attempted.",
    provider_response: null,
    source_run_id: payload.run_id ?? agentRun.run_id,
    source_communication_index: payload.communication_index ?? 0,
    notes: ["Public demo mode does not send external Slack messages."],
  };
}

function buildAgentRun(): AgentPlanResponse {
  const scopedContracts = groupedIssues[0].contract_ids.map((id) => {
    const selected = contracts.find((item) => item.uuid === id)!;
    const readiness = readinessById[id];
    return {
      contract_id: id,
      customer_name: selected.customer_name,
      readiness_status: readiness.status,
      risk_level: readiness.risk,
      contract_amount: selected.contract_amount,
    };
  });
  return {
    run_id: "arun_static_demo",
    created_at: nowIso,
    updated_at: nowIso,
    instruction: "Prepare follow-through for blocked and review-required contracts.",
    transcript_text: null,
    selected_context: { contract_id: null, contract_ids: groupedIssues[0].contract_ids, issue_code: "billing_setup_incomplete", grouped_issue_label: "Billing setup incomplete", route_action_id: null, owner_lane: "ops" },
    status: "follow_up_scheduled",
    status_reason: "Communications and follow-up checkpoints are staged for the public demo.",
    next_status_options: ["escalation_pending", "resolved"],
    goal: "Clear billing setup blockers before the next implementation checkpoint.",
    intent_type: "issue_remediation",
    summary: "Static demo run for billing setup remediation across three contracts.",
    contracts_in_scope: scopedContracts,
    issues_in_scope: [{ issue_code: "billing_setup_incomplete", issue_label: "Billing setup incomplete", contracts_affected: 3, contract_ids: groupedIssues[0].contract_ids }],
    tasks: [{ task_id: "task_static_1", title: "Assign owner for each blocked billing setup item", owner_lane: "ops", status: "planned", rationale: "Blocked contracts need one accountable next step." }],
    communication_actions: [{ channel: "slack_internal", audience: "internal_implementation_team", purpose: "Align owners on blocked contracts.", subject: null, draft: slackDigest(), recommended_send_timing: "today", urgency: "high", owner_lane: "ops", context_reference: "billing_setup_incomplete", message_goal: "Create focused implementation owner alignment." }],
    follow_up: [{ timing: "tomorrow", owner_lane: "ops", trigger: "billing setup owner confirmation", success_criteria: "Each blocked contract has a named owner and next step.", next_follow_up_date: tomorrow, cadence: "daily", follow_up_channel: "slack_internal", escalation_if_unresolved_by: nextWeek, escalation_reason: "Blocked billing setup can delay revenue confidence.", urgency: "high" }],
    openclaw_plan: { action_type: "create_review_batch", source_context: "grouped_issue", owner_lane: "ops", contract_ids: groupedIssues[0].contract_ids, issue_code: "billing_setup_incomplete", issue_label: "Billing setup incomplete", approval_required: true, systems_touched: ["ContractOps", "OpenClaw"], dry_run_default: true, route_action_id: null },
    llm_enhanced: false,
  };
}

function analysisForContract(selected: ContractDetail): ContractAnalysisResponse {
  const id = selected.uuid ?? contracts[0].uuid ?? "";
  const readiness = readinessById[id];
  return {
    contract_id: id,
    readiness: {
      status: readiness.status,
      risk_level: readiness.risk,
      confidence_score: readiness.confidence,
      blockers: readiness.status === "blocked" ? ["Billing setup is incomplete."] : [],
      warnings: readiness.status === "review_required" ? [readiness.reason] : [],
      recommended_actions: ["Confirm owner lane and next implementation checkpoint."],
      issue_codes: readiness.status === "ready" ? [] : ["billing_setup_incomplete"],
      issues: readiness.status === "ready" ? [] : [{ issue_code: "billing_setup_incomplete", label: "Billing setup incomplete", severity: readiness.status === "blocked" ? "blocker" : "review", reason: readiness.reason }],
      readiness_rationale: readiness.reason,
      confidence_drivers: ["Core contract metadata is available.", "Invoice setup fields drive confidence."],
      risk_drivers: readiness.status === "ready" ? ["No major readiness risk detected."] : [readiness.reason],
    },
    readiness_rationale: readiness.reason,
    confidence_drivers: ["Core contract metadata is available.", "Invoice setup fields drive confidence."],
    risk_drivers: readiness.status === "ready" ? ["No major readiness risk detected."] : [readiness.reason],
    brief: {
      executive_summary: `${selected.customer_name} is ${readiness.status.replace("_", " ")} in the public demo portfolio.`,
      key_points: [readiness.reason],
      issues: readiness.status === "ready" ? [] : [readiness.reason],
      risks: readiness.risk === "low" ? [] : ["Revenue confidence depends on owner follow-through."],
      recommended_actions: ["Review staged action package in Execution."],
      why_this_matters: ["This demonstrates deterministic explainability without exposing live tenant data."],
    },
    primary_actions: [{ action_code: "prepare_follow_through", title: "Prepare follow-through", detail: "Stage owner update and OpenClaw dry-run.", priority: readiness.risk }],
    workflow_payload: {
      contractId: id,
      customerName: selected.customer_name,
      readinessStatus: readiness.status,
      riskLevel: readiness.risk,
      confidenceScore: readiness.confidence,
      contractAmount: selected.contract_amount ?? 0,
      paymentTerms: selected.payment_terms,
      blockers: readiness.status === "blocked" ? ["Billing setup incomplete"] : [],
      warnings: readiness.status === "review_required" ? [readiness.reason] : [],
      recommendedActions: ["Confirm owner lane and next implementation checkpoint."],
      executiveSummary: `${selected.customer_name} readiness: ${readiness.status.replace("_", " ")}.`,
    },
  };
}

function contract(uuid: string, customerName: string, title: string, status: string, amount: number, terms: string, invoiceStart: string | null, invoiceDay: number | null): ContractDetail {
  return {
    uuid,
    title,
    customer_name: customerName,
    customer_uuid: `cust_${uuid.slice(0, 8)}`,
    contract_status: status,
    contract_start_date: "2026-01-01",
    contract_end_date: null,
    contract_amount: amount,
    currency: "USD",
    payment_terms: terms,
    is_evergreen: true,
    invoice_start_date: invoiceStart,
    preferred_invoice_day: invoiceDay,
    plan_items: [{ name: "Implementation", pricing_model: "fixed" }],
    contract_summary: `${customerName} demo contract used for portfolio readiness walkthrough.`,
  };
}

function priority(contractId: string) {
  const selected = contracts.find((item) => item.uuid === contractId)!;
  const readiness = readinessById[contractId];
  return {
    contract_id: contractId,
    customer_name: selected.customer_name,
    status: readiness.status,
    risk_level: readiness.risk,
    reason: readiness.reason,
  };
}

function timelineItem(date: string, type: "payment_expected" | "payment_at_risk" | "follow_up" | "escalation", title: string, customerName: string | null, contractId: string, amount: number | null, urgency: "low" | "medium" | "high"): TimelineItem {
  return {
    date,
    type,
    title,
    customer_name: customerName,
    contract_id: contractId,
    contract_ids: [contractId],
    issue_code: type === "payment_expected" ? null : "billing_setup_incomplete",
    issue_label: type === "payment_expected" ? null : "Billing setup incomplete",
    owner_lane: "ops",
    linked_run_id: type === "payment_expected" ? null : "arun_static_demo",
    amount,
    currency: amount ? "USD" : null,
    confidence_bucket: urgency === "high" ? "low" : "high",
    urgency,
    notes: ["Static public demo item."],
  };
}

function inferIntent(command: string, fallback: FounderCommandIntent): FounderCommandIntent {
  if (command.includes("remind")) return "remind_me_later";
  if (command.includes("slack") || command.includes("send")) return "send_slack_update";
  if (command.includes("exec brief") || command.includes("execution brief")) return "prepare_exec_brief";
  if (command.includes("follow")) return "prepare_follow_through";
  return fallback;
}

function slackDigest(): string {
  return [
    "*ContractOps Brief* - blocked billing setup",
    "Top of mind",
    "- Match Innovation and Pretty Pets are blocked right now.",
    "- Astron and Baseline need payment-term review.",
    "Needs attention now",
    "- Billing setup blockers need owner action before revenue confidence improves.",
    "Next move",
    "- Assign one owner per blocker and stage OpenClaw dry-run only.",
    "Follow-up",
    `- Check back ${tomorrow}; public demo does not send Slack externally.`,
  ].join("\n");
}

function reminderDigest(): string {
  return [
    "*Reminder* - blocked contracts",
    "Top of mind",
    "- Remember Match Innovation and Pretty Pets; both are blocked by billing setup.",
    "Needs attention now",
    "- Why it matters: blocked setup can delay implementation handoff and revenue confidence.",
    "Next move",
    "- Revisit tomorrow and confirm one owner per blocker.",
    "Follow-up",
    `- Escalate by ${nextWeek} if unresolved.`,
  ].join("\n");
}

function parseBody(init?: RequestInit): Record<string, unknown> {
  if (typeof init?.body !== "string") return {};
  try {
    const parsed = JSON.parse(init.body);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
