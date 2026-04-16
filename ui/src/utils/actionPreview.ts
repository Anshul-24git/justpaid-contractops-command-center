import type {
  ActionPreviewResponse,
  ExecutionMode,
  ExecutionPreview,
  OrchestrationSourceContext,
} from "../types/api";

export interface PreviewFallback {
  actionType: string;
  sourceContext?: OrchestrationSourceContext;
  ownerLane?: string | null;
  contractIds?: string[];
  issueCode?: string | null;
  issueLabel?: string | null;
  reason?: string | null;
  systemsTouched?: string[];
  writebackSupported?: boolean | null;
  approvalRequired?: boolean;
  executionNotes?: string[];
  sourceSummary?: string | null;
  estimatedValueAtRisk?: number | null;
  orchestrationPayload?: Record<string, unknown>;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function readString(record: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value;
    }
  }
  return null;
}

function readStringArray(record: Record<string, unknown>, ...keys: string[]): string[] {
  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) {
      return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
    }
  }
  return [];
}

function readBoolean(record: Record<string, unknown>, ...keys: string[]): boolean | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "boolean") {
      return value;
    }
  }
  return null;
}

function readNumber(record: Record<string, unknown>, ...keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
  }
  return null;
}

function normalizeExecutionMode(raw: string | null | undefined): ExecutionMode {
  if (!raw) {
    return "unknown";
  }

  const normalized = raw.trim().toLowerCase().replace(/\s+/g, "_");
  if (normalized === "auto" || normalized === "automatic") {
    return "auto";
  }
  if (normalized === "approval_required" || normalized === "needs_approval") {
    return "approval_required";
  }
  if (normalized === "manual_review" || normalized === "manual") {
    return "manual_review";
  }
  return "unknown";
}

function normalizeSourceContext(raw: string | null | undefined): OrchestrationSourceContext | null {
  if (!raw) {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === "contract_analysis") {
    return "contract_analysis";
  }
  if (normalized === "grouped_issue") {
    return "grouped_issue";
  }
  if (normalized === "manual_batch" || normalized === "manual") {
    return "manual_batch";
  }
  if (normalized === "route_action") {
    return "route_action";
  }
  return null;
}

function normalizeActionType(action: string): string {
  return action
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function recommendedActionToType(action: string): string {
  const normalized = normalizeActionType(action);
  if (!normalized) {
    return "contract_follow_up";
  }
  return normalized;
}

export function normalizeActionPreview(
  response: ActionPreviewResponse,
  fallback: PreviewFallback,
): ExecutionPreview {
  const record = asRecord(response);

  const payloadCandidates = [
    asRecord(record.orchestration_payload),
    asRecord(record.orchestrationPayload),
    asRecord(record.payload),
  ];
  const payload = payloadCandidates.find((item) => Object.keys(item).length > 0) ?? {};

  const payloadOut = Object.keys(payload).length
    ? payload
    : (fallback.orchestrationPayload ?? {});
  const payloadRecord = asRecord(payloadOut);

  const rawMode = readString(record, "execution_mode", "executionMode", "mode");
  const executionMode = normalizeExecutionMode(rawMode);
  const contractIds = [
    ...readStringArray(record, "contract_ids", "contractIds"),
    ...readStringArray(payloadRecord, "contract_ids", "contractIds"),
  ];
  const fallbackContractIds = fallback.contractIds ?? [];
  const systemsTouched = readStringArray(record, "systems_touched", "systemsTouched");
  const executionNotes = readStringArray(record, "execution_notes", "executionNotes", "notes");
  const topLevelApprovalRequired = readBoolean(record, "approval_required", "approvalRequired");
  const payloadApprovalRequired = readBoolean(payloadRecord, "approval_required", "approvalRequired");
  const sourceContext = normalizeSourceContext(
    readString(record, "source_context", "sourceContext")
      ?? readString(payloadRecord, "source_context", "sourceContext"),
  ) ?? fallback.sourceContext ?? "route_action";

  return {
    action_type: readString(record, "action_type", "actionType") ?? fallback.actionType,
    execution_mode: executionMode,
    owner_lane:
      readString(record, "owner_lane", "ownerLane", "owner_hint", "ownerHint") ??
      fallback.ownerLane ??
      "Finance Ops",
    approval_required:
      topLevelApprovalRequired
      ?? payloadApprovalRequired
      ?? fallback.approvalRequired
      ?? executionMode !== "auto",
    contracts_affected:
      readNumber(record, "contracts_affected", "contractsAffected") ??
      (contractIds.length || fallbackContractIds.length),
    contract_ids: contractIds.length ? Array.from(new Set(contractIds)) : fallbackContractIds,
    issue_code: readString(record, "issue_code", "issueCode") ?? fallback.issueCode ?? null,
    issue_label: readString(record, "issue_label", "issueLabel") ?? fallback.issueLabel ?? null,
    reason: readString(record, "reason", "rationale", "action_summary") ?? fallback.reason ?? null,
    systems_touched:
      systemsTouched.length
        ? systemsTouched
        : (fallback.systemsTouched ?? []),
    justpaid_writeback_supported:
      readBoolean(
        record,
        "justpaid_writeback_supported",
        "justpaidWritebackSupported",
        "supports_justpaid_writeback",
      ) ?? fallback.writebackSupported ?? null,
    execution_notes:
      executionNotes.length
        ? executionNotes
        : (fallback.executionNotes ?? []),
    orchestration_payload: payloadOut,
    source_context: sourceContext,
    source_summary: fallback.sourceSummary ?? null,
    estimated_value_at_risk:
      readNumber(record, "estimated_value_at_risk", "estimatedValueAtRisk")
      ?? readNumber(payloadRecord, "estimated_value_at_risk", "estimatedValueAtRisk")
      ?? fallback.estimatedValueAtRisk
      ?? null,
  };
}
