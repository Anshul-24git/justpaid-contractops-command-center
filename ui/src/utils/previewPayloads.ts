import type {
  ActionPreviewRequest,
  BatchActionPreviewRequest,
  ContractActionPreviewInput,
  GroupedIssue,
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
  request: ActionPreviewRequest | BatchActionPreviewRequest;
  fallback: PreviewFallback;
  contextLabel: string;
  recommendedActionKey?: string;
}

export function buildRouteActionPreviewPayload(action: RouteAction): PreviewExecutionParams {
  return {
    key: `route:${action.type}:${action.issue_code ?? "none"}`,
    isBatch: false,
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
      ownerLane: action.owner_hint,
      contractIds: action.contract_ids,
      issueCode: action.issue_code,
      issueLabel: action.issue_label,
      systemsTouched: PREVIEW_SYSTEMS_TOUCHED,
      writebackSupported: null,
      executionNotes: [action.action_summary || action.reason],
      orchestrationPayload: action.payload,
    },
    contextLabel: `Route action preview: ${humanize(action.type)}`,
  };
}

export function buildGroupedIssueBatchPreviewPayload(issue: GroupedIssue): PreviewExecutionParams {
  return {
    key: `batch:${issue.issue_code}`,
    isBatch: true,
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
      ownerLane: "Finance Ops",
      contractIds: issue.contract_ids,
      issueCode: issue.issue_code,
      issueLabel: issue.label,
      systemsTouched: PREVIEW_SYSTEMS_TOUCHED,
      writebackSupported: null,
      executionNotes: [`Batch workflow scoped to ${issue.contract_ids.length} contracts.`],
      orchestrationPayload: {
        issue_code: issue.issue_code,
        issue_label: issue.label,
        contract_ids: issue.contract_ids,
        action_type: "create_review_batch",
      },
    },
    contextLabel: `Grouped issue batch preview: ${issue.label}`,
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
    request: {
      action_type: actionType,
      contract_ids: [selectedContractId],
      action_summary: action.detail || action.title,
      owner_hint: "Finance Ops",
      metadata: {
        source: "contract_analysis",
      },
    },
    fallback: {
      actionType,
      ownerLane: "Finance Ops",
      contractIds: [selectedContractId],
      issueCode: null,
      issueLabel: null,
      systemsTouched: PREVIEW_SYSTEMS_TOUCHED,
      writebackSupported: null,
      executionNotes: [action.detail || action.title],
      orchestrationPayload: {
        action_type: actionType,
        contract_ids: [selectedContractId],
        action_summary: action.detail || action.title,
      },
    },
    contextLabel: `Contract action preview: ${action.title}`,
    recommendedActionKey: actionType,
  };
}

export function buildBatchSelectionPreviewPayload(args: {
  selectedContractIds: string[];
  selectionSource: "grouped_issue" | "manual" | null;
  selectionIssue: BatchSelectionIssue | null;
}): PreviewExecutionParams {
  const { selectedContractIds, selectionSource, selectionIssue } = args;
  const sourceKey = selectionSource === "grouped_issue" ? "grouped" : "manual";
  const issueCode = selectionIssue?.issueCode ?? null;
  const issueLabel = selectionIssue?.issueLabel ?? null;

  return {
    key: `batch-tray:${sourceKey}:${issueCode ?? "none"}:${selectedContractIds.length}`,
    isBatch: true,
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
      ownerLane: "Finance Ops",
      contractIds: selectedContractIds,
      issueCode,
      issueLabel,
      systemsTouched: PREVIEW_SYSTEMS_TOUCHED,
      writebackSupported: null,
      executionNotes: [
        selectionSource === "grouped_issue"
          ? `Grouped issue selection with ${selectedContractIds.length} contracts.`
          : `Manual selection with ${selectedContractIds.length} contracts.`,
      ],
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
      selectionSource === "grouped_issue"
        ? `Grouped issue batch preview: ${issueLabel || "Selected issue"}`
        : `Manual selected contract batch preview: ${selectedContractIds.length} contracts`,
  };
}
