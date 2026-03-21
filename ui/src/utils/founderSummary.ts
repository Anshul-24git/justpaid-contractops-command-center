import type { FounderSummaryAttentionContract } from "../types/api";

export interface RecommendedMoveView {
  title: string;
  detail: string;
  priority: string;
  ownerHint: string | null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asString(value: unknown): string | null {
  if (typeof value === "string" && value.trim().length > 0) {
    return value;
  }
  return null;
}

export function toText(value: unknown, fallbackText = "No data available"): string {
  const text = asString(value);
  return text ?? fallbackText;
}

export function normalizeTopFindings(source: unknown, fallbackValues: string[]): string[] {
  const items = (Array.isArray(source) ? source : fallbackValues || []) as unknown[];
  return items
    .map((item) => {
      const asPlainString = asString(item);
      if (asPlainString) {
        return asPlainString;
      }
      const record = asRecord(item);
      if (!record) {
        return null;
      }
      return (
        asString(record.title) ||
        asString(record.detail) ||
        asString(record.reason) ||
        null
      );
    })
    .filter((item): item is string => Boolean(item));
}

export function normalizeRecommendedMoves(source: unknown, fallbackValues: string[]): RecommendedMoveView[] {
  const items = (Array.isArray(source) ? source : fallbackValues || []) as unknown[];
  return items
    .map((item) => {
      const asPlainString = asString(item);
      if (asPlainString) {
        return {
          title: asPlainString,
          detail: "Operator-recommended next step.",
          priority: "Medium",
          ownerHint: null,
        };
      }

      const record = asRecord(item);
      if (!record) {
        return null;
      }

      const title = asString(record.title) || asString(record.action) || "Untitled move";
      const detail = asString(record.detail) || asString(record.reason) || "No detail available";
      const priority = asString(record.priority) || "Medium";
      const ownerHint = asString(record.owner_hint);

      return {
        title,
        detail,
        priority,
        ownerHint,
      };
    })
    .filter((item): item is RecommendedMoveView => Boolean(item));
}

export function normalizeTopContracts(
  source: unknown,
  fallbackValues: FounderSummaryAttentionContract[],
): FounderSummaryAttentionContract[] {
  const items = (Array.isArray(source) ? source : fallbackValues || []) as unknown[];
  return items
    .map((item) => {
      const record = asRecord(item);
      if (record) {
        return {
          contract_id: asString(record.contract_id),
          title: asString(record.title),
          customer_name: asString(record.customer_name),
          reason: asString(record.reason),
          status: asString(record.status),
          risk_level: asString(record.risk_level),
        } as FounderSummaryAttentionContract;
      }

      const asPlainString = asString(item);
      if (!asPlainString) {
        return null;
      }
      return {
        customer_name: asPlainString,
        reason: "Needs operator attention.",
      } as FounderSummaryAttentionContract;
    })
    .filter((item): item is FounderSummaryAttentionContract => Boolean(item));
}
