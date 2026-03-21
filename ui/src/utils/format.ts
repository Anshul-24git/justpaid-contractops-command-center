import type { ContractDetail, ReadinessStatus, RiskLevel, RoutePriority } from "../types/api";

const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const usdFormatterDetailed = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

export function formatCurrency(
  value: number | null | undefined,
  options?: { detailed?: boolean },
): string {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "N/A";
  }
  return options?.detailed ? usdFormatterDetailed.format(value) : usdFormatter.format(value);
}

export function formatPercentScore(score: number | null | undefined): string {
  if (typeof score !== "number" || Number.isNaN(score)) {
    return "N/A";
  }
  return `${Math.round(score * 100)}%`;
}

export function humanize(value: string | null | undefined): string {
  if (!value) {
    return "Unknown";
  }
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function statusTone(status: ReadinessStatus): "success" | "warning" | "danger" {
  if (status === "ready") {
    return "success";
  }
  if (status === "blocked") {
    return "danger";
  }
  return "warning";
}

export function riskTone(risk: RiskLevel): "success" | "warning" | "danger" {
  if (risk === "low") {
    return "success";
  }
  if (risk === "high") {
    return "danger";
  }
  return "warning";
}

export function priorityTone(priority: RoutePriority): "success" | "warning" | "danger" {
  if (priority === "low") {
    return "success";
  }
  if (priority === "high") {
    return "danger";
  }
  return "warning";
}

export function contractDisplayName(contract: ContractDetail): string {
  return contract.title || contract.customer_name || contract.uuid || "Untitled contract";
}
