import type { PriorityContract } from "../types/api";
import { humanize, riskTone, statusTone } from "../utils/format";
import { TonePill } from "./TonePill";

interface PriorityContractsTableProps {
  contracts: PriorityContract[];
  selectedContractId: string;
  selectedBatchContractIds?: string[];
  onSelectContract: (contractId: string) => void;
  onToggleBatchSelection?: (contractId: string) => void;
}

export function PriorityContractsTable({
  contracts,
  selectedContractId,
  selectedBatchContractIds = [],
  onSelectContract,
  onToggleBatchSelection,
}: PriorityContractsTableProps) {
  if (contracts.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-4 py-8 text-sm text-[color:var(--text-muted)]">
        No priority contracts were returned by the backend yet.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {contracts.map((contract) => {
        const isSelected = selectedContractId === contract.contract_id;
        const isInBatch = selectedBatchContractIds.includes(contract.contract_id);
        return (
          <article
            key={contract.contract_id}
            className={`interactive-card w-full rounded-xl border p-4 text-left ${
              isSelected
                ? "border-[color:color-mix(in_srgb,var(--accent)_70%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_15%,var(--surface))]"
                : isInBatch
                  ? "border-[color:color-mix(in_srgb,var(--warning)_60%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_10%,var(--surface))]"
                : "border-[color:var(--border)] bg-[color:var(--surface-elevated)]"
            }`}
          >
            <button
              type="button"
              onClick={() => onSelectContract(contract.contract_id)}
              className="w-full text-left"
            >
              <div className="grid gap-3 md:grid-cols-[1.5fr_1fr_1fr_2fr_auto] md:items-center">
                <div>
                  <p className="text-sm font-semibold text-[color:var(--text-primary)]">
                    {contract.customer_name || contract.contract_id}
                  </p>
                  <p className="mt-1 text-xs text-[color:var(--text-muted)]">{contract.contract_id}</p>
                </div>
                <div>
                  <p className="mb-1 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                    Readiness
                  </p>
                  <TonePill label={humanize(contract.status)} tone={statusTone(contract.status)} kind="readiness" />
                </div>
                <div>
                  <p className="mb-1 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
                    Risk
                  </p>
                  <TonePill label={humanize(contract.risk_level)} tone={riskTone(contract.risk_level)} kind="risk" />
                </div>
                <p className="text-sm leading-6 text-[color:var(--text-muted)]">{contract.reason}</p>
                <span className="text-sm font-semibold text-[color:var(--accent)]">{isSelected ? "Selected" : "Analyze"}</span>
              </div>
            </button>

            <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[color:color-mix(in_srgb,var(--border)_82%,transparent)] pt-3">
              {isInBatch ? (
                <TonePill label="In Batch" tone="warning" kind="priority" />
              ) : null}

              {onToggleBatchSelection ? (
                <button
                  type="button"
                  onClick={() => onToggleBatchSelection(contract.contract_id)}
                  className="interactive-card rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-2.5 py-1 text-xs font-semibold text-[color:var(--text-primary)]"
                >
                  {isInBatch ? "Remove from batch" : "Add to batch"}
                </button>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}
