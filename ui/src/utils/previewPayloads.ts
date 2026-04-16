import type {
  ActionPreviewRequest,
  BatchActionPreviewRequest,
  ContractActionPreviewInput,
  GroupedIssue,
  OrchestrationSourceContext,
  RouteAction,
} from "../types/api";
import { recommendedActionToType, type PreviewFallback } from "./actionPreview";
import { humanize } from "./format";

const PREVIEW_SYSTEMS_TOUCHED = ["ContractOps Command Center", "OpenClaw Orchestrator", "JustPaid"];

export interface BatchSelectionIssue {
  issueCode: string;
  issueLabel: string;
  estimatedValueAtRisk: number;
}

export interface PreviewExecutionParams {
  key: string;
  isBatch: boolean;
  sourceContext: OrchestrationSourceContext;
  request: ActionPreviewRequest | BatchActionPreviewRequest;
  fallback: PreviewFallback;
  contextLabel: string;
  recommendedActionKey?: string;
}

export function buildRouteActionPreviewPayload(action: RouteAction): PreviewExecutionParams {
  const routeSummary = `Route action '${humanize(action.type)}' targets ${action.contract_ids.length} contract(s).`;
  const payloadApprovalRequired = typeof action.payload.approval_required === "boolean"
    ? action.payload.approval_required
    : undefined;
  return {
    key: `route:${action.type}:${action.issue_code ?? "none"}`,
    isBatch: false,
    sourceContext: "route_action",
    request: {
      action_type: action.type,
      contract_ids: action.contract_ids,
      issue_code: action.issue_code,
      issue_label: action.issue_label,
      owner_hint: action.owner_hint,
      action_summary: action.action_summary || action.reason,
      payload: action.payload,
    },
    fallback: {
      actionType: action.type,
      sourceContext: "route_action",
      ownerLane: action.owner_hint,
      contractIds: action.contract_ids,
      issueCode: action.issue_code,
      issueLabel: action.issue_label,
      reason: action.action_summary || action.reason,
      systemsTouched: PREVIEW_SYSTEMS_TOUCHED,
      writebackSupported: null,
      approvalRequired: payloadApprovalRequired,
      executionNotes: [action.action_summary || action.reason],
      sourceSummary: routeSummary,
      estimatedValueAtRisk: action.estimated_value_at_risk,
      orchestrationPayload: action.payload,
    },
    contextLabel: `OpenClaw route workbench: ${humanize(action.type)}`,
  };
}

export function buildGroupedIssueBatchPreviewPayload(issue: GroupedIssue): PreviewExecutionParams {
  const batchSummary = `Batch remediation for '${issue.label}' across ${issue.contract_ids.length} contracts.`;
  const issuePlanNotes = [
    `Consolidate ${issue.contract_ids.length} contracts linked to '${issue.label}'.`,
    "Prepare a single owner lane remediation queue in OpenClaw.",
    "Gate enqueue behind approval before downstream orchestration.",
  ];
  return {
    key: `batch:${issue.issue_code}`,
    isBatch: true,
    sourceContext: "grouped_issue",
    request: {
      action_type: "create_review_batch",
      issue_code: issue.issue_code,
      issue_label: issue.label,
      contract_ids: issue.contract_ids,
      owner_hint: "Finance Ops",
      action_summary: `Create batch review workflow for issue: ${issue.label}`,
      metadata: {
        source: "grouped_issue_card",
      },
    },
    fallback: {
      actionType: "create_review_batch",
      sourceContext: "grouped_issue",
      ownerLane: "Finance Ops",
      contractIds: issue.contract_ids,
      issueCode: issue.issue_code,
      issueLabel: issue.label,
      reason: `Grouped issue requires coordinated remediation: ${issue.label}.`,
      systemsTouched: PREVIEW_SYSTEMS_TOUCHED,
      writebackSupported: null,
      approvalRequired: true,
      executionNotes: issuePlanNotes,
      sourceSummary: batchSummary,
      estimatedValueAtRisk: issue.estimated_value_at_risk,
      orchestrationPayload: {
        issue_code: issue.issue_code,
        issue_label: issue.label,
        contract_ids: issue.contract_ids,
        action_type: "create_review_batch",
      },
    },
    contextLabel: `OpenClaw grouped issue plan: ${issue.label}`,
  };
}

export function buildRecommendedActionPreviewPayload(
  action: ContractActionPreviewInput,
  selectedContractId: string,
): PreviewExecutionParams {
  const actionType = action.action_type || recommendedActionToType(action.title);
  return {
    key: `recommended:${selectedContractId}:${actionType}`,
    isBatch: false,
    sourceContext: "contract_analysis",
    request: {
      action_type: actionType,
      contract_id: selectedContractId,
      contract_ids: [selectedContractId],
      action_summary: action.detail || action.title,
      owner_hint: "Finance Ops",
      metadata: {
        source: "contract_analysis",
      },
    },
    fallback: {
      actionType,
      sourceContext: "contract_analysis",
      ownerLane: "Finance Ops",
      contractIds: [selectedContractId],
      issueCode: null,
      issueLabel: null,
      reason: action.detail || action.title,
      systemsTouched: PREVIEW_SYSTEMS_TOUCHED,
      writebackSupported: null,
      executionNotes: [action.detail || action.title],
      sourceSummary: "Suggested from contract-level analysis and readiness signals.",
      orchestrationPayload: {
        action_type: actionType,
        contract_ids: [selectedContractId],
        action_summary: action.detail || action.title,
      },
    },
    contextLabel: `OpenClaw contract workbench: ${action.title}`,
    recommendedActionKey: actionType,
  };
}

export function buildBatchSelectionPreviewPayload(args: {
  selectedContractIds: string[];
  selectionSource: "grouped_issue" | "manual" | null;
  selectionIssue: BatchSelectionIssue | null;
  estimatedValueAtRisk?: number | null;
}): PreviewExecutionParams {
  const { selectedContractIds, selectionSource, selectionIssue, estimatedValueAtRisk } = args;
  const sourceKey = selectionSource === "grouped_issue" ? "grouped" : "manual";
  const issueCode = selectionIssue?.issueCode ?? null;
  const issueLabel = selectionIssue?.issueLabel ?? null;
  const derivedValueAtRisk = selectionIssue?.estimatedValueAtRisk ?? estimatedValueAtRisk ?? null;
  const isGrouped = selectionSource === "grouped_issue";
  const sourceContext: OrchestrationSourceContext = isGrouped ? "grouped_issue" : "manual_batch";
  const sourceSummary = isGrouped && issueLabel
    ? `Grouped issue batch for '${issueLabel}' across ${selectedContractIds.length} contracts.`
    : `Manual batch plan for ${selectedContractIds.length} selected contracts.`;
  const selectionPlanNotes = [
    `Lock selected scope to ${selectedContractIds.length} contracts before enqueue.`,
    "Prepare one coordinated remediation batch in OpenClaw.",
    "Apply approval gate prior to simulated dispatch.",
  ];

  return {
    key: `batch-tray:${sourceKey}:${issueCode ?? "none"}:${selectedContractIds.length}`,
    isBatch: true,
    sourceContext,
    request: {
      action_type: "create_review_batch",
      contract_ids: selectedContractIds,
      issue_code: issueCode,
      issue_label: issueLabel,
      owner_hint: "Finance Ops",
      action_summary:
        selectionSource === "grouped_issue" && issueLabel
          ? `Create grouped issue batch for ${issueLabel}`
          : `Create manual selected contract batch (${selectedContractIds.length} contracts)`,
      metadata: {
        source:
          selectionSource === "grouped_issue"
            ? "grouped_issue_batch_selection"
            : "manual_selected_contract_batch",
      },
    },
    fallback: {
      actionType: "create_review_batch",
      sourceContext,
      ownerLane: "Finance Ops",
      contractIds: selectedContractIds,
      issueCode,
      issueLabel,
      reason: sourceSummary,
      systemsTouched: PREVIEW_SYSTEMS_TOUCHED,
      writebackSupported: null,
      approvalRequired: true,
      executionNotes: selectionPlanNotes,
      sourceSummary,
      estimatedValueAtRisk: derivedValueAtRisk,
      orchestrationPayload: {
        action_type: "create_review_batch",
        contract_ids: selectedContractIds,
        issue_code: issueCode,
        issue_label: issueLabel,
        source:
          selectionSource === "grouped_issue"
            ? "grouped_issue_batch_selection"
            : "manual_selected_contract_batch",
      },
    },
    contextLabel:
      isGrouped
        ? `OpenClaw grouped issue plan: ${issueLabel || "Selected issue"}`
        : `OpenClaw manual batch plan: ${selectedContractIds.length} contracts`,
  };
}
