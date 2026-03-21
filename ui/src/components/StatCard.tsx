interface StatCardProps {
  label: string;
  value: string | number;
  helper?: string;
  tone?: "neutral" | "success" | "warning" | "danger";
}

const toneClass: Record<NonNullable<StatCardProps["tone"]>, string> = {
  neutral:
    "bg-[color:color-mix(in_srgb,var(--surface)_95%,transparent)] border-[color:var(--border)]",
  success:
    "bg-[color:color-mix(in_srgb,var(--success)_16%,var(--surface))] border-[color:color-mix(in_srgb,var(--success)_42%,var(--border))]",
  warning:
    "bg-[color:color-mix(in_srgb,var(--warning)_17%,var(--surface))] border-[color:color-mix(in_srgb,var(--warning)_42%,var(--border))]",
  danger:
    "bg-[color:color-mix(in_srgb,var(--danger)_16%,var(--surface))] border-[color:color-mix(in_srgb,var(--danger)_40%,var(--border))]",
};

export function StatCard({ label, value, helper, tone = "neutral" }: StatCardProps) {
  return (
    <div
      className={`interactive-card rounded-2xl border p-4 shadow-[0_18px_40px_-32px_rgba(8,24,40,0.82)] ${toneClass[tone]}`}
    >
      <div className="mb-3 h-1.5 w-12 rounded-full bg-[color:color-mix(in_srgb,var(--accent)_38%,transparent)]" />
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[color:var(--text-muted)]">
        {label}
      </p>
      <p className="mt-2 text-[1.65rem] font-semibold leading-tight text-[color:var(--text-primary)]">{value}</p>
      {helper ? <p className="mt-2 text-xs leading-5 text-[color:var(--text-muted)]">{helper}</p> : null}
    </div>
  );
}
