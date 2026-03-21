interface TonePillProps {
  label: string;
  tone?: "neutral" | "success" | "warning" | "danger";
  kind?: "generic" | "readiness" | "risk" | "priority" | "execution";
}

type Tone = NonNullable<TonePillProps["tone"]>;
type Kind = NonNullable<TonePillProps["kind"]>;

const genericTones: Record<Tone, string> = {
  neutral: "border-[color:var(--border)] bg-[color:var(--surface-elevated)] text-[color:var(--text-primary)]",
  success:
    "border-[color:color-mix(in_srgb,var(--success)_42%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_20%,var(--surface))] text-[color:var(--text-primary)]",
  warning:
    "border-[color:color-mix(in_srgb,var(--warning)_44%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_18%,var(--surface))] text-[color:var(--text-primary)]",
  danger:
    "border-[color:color-mix(in_srgb,var(--danger)_44%,var(--border))] bg-[color:color-mix(in_srgb,var(--danger)_18%,var(--surface))] text-[color:var(--text-primary)]",
};

const readinessTones: Record<Tone, string> = {
  neutral: genericTones.neutral,
  success:
    "border-[color:color-mix(in_srgb,var(--success)_72%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_32%,var(--surface))] text-[color:var(--text-primary)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--success)_24%,transparent)]",
  warning:
    "border-[color:color-mix(in_srgb,var(--warning)_74%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_30%,var(--surface))] text-[color:var(--text-primary)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--warning)_22%,transparent)]",
  danger:
    "border-[color:color-mix(in_srgb,var(--danger)_76%,var(--border))] bg-[color:color-mix(in_srgb,var(--danger)_30%,var(--surface))] text-[color:var(--text-primary)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--danger)_26%,transparent)]",
};

const riskTones: Record<Tone, string> = {
  neutral: genericTones.neutral,
  success:
    "border-[color:color-mix(in_srgb,var(--accent)_72%,var(--border))] bg-[color:color-mix(in_srgb,var(--accent)_26%,var(--surface))] text-[color:var(--text-primary)]",
  warning:
    "border-[color:color-mix(in_srgb,var(--warning)_70%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_24%,var(--surface))] text-[color:var(--text-primary)]",
  danger:
    "border-[color:color-mix(in_srgb,var(--danger)_72%,var(--border))] bg-[color:color-mix(in_srgb,var(--danger)_24%,var(--surface))] text-[color:var(--text-primary)]",
};

const priorityTones: Record<Tone, string> = {
  neutral: genericTones.neutral,
  success:
    "border-[color:color-mix(in_srgb,var(--success)_56%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_14%,var(--surface))] text-[color:var(--text-primary)]",
  warning:
    "border-[color:color-mix(in_srgb,var(--warning)_60%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_14%,var(--surface))] text-[color:var(--text-primary)]",
  danger:
    "border-[color:color-mix(in_srgb,var(--danger)_62%,var(--border))] bg-[color:color-mix(in_srgb,var(--danger)_14%,var(--surface))] text-[color:var(--text-primary)]",
};

const toneByKind: Record<Kind, Record<Tone, string>> = {
  generic: genericTones,
  readiness: readinessTones,
  risk: riskTones,
  priority: priorityTones,
  execution: {
    neutral: genericTones.neutral,
    success:
      "border-[color:color-mix(in_srgb,var(--success)_80%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_36%,var(--surface))] text-[color:var(--text-primary)]",
    warning:
      "border-[color:color-mix(in_srgb,var(--warning)_82%,var(--border))] bg-[color:color-mix(in_srgb,var(--warning)_34%,var(--surface))] text-[color:var(--text-primary)]",
    danger:
      "border-[color:color-mix(in_srgb,var(--danger)_84%,var(--border))] bg-[color:color-mix(in_srgb,var(--danger)_35%,var(--surface))] text-[color:var(--text-primary)]",
  },
};

const dotByTone: Record<Tone, string> = {
  neutral: "bg-[color:var(--text-muted)]",
  success: "bg-[color:var(--success)]",
  warning: "bg-[color:var(--warning)]",
  danger: "bg-[color:var(--danger)]",
};

export function TonePill({ label, tone = "neutral", kind = "generic" }: TonePillProps) {
  return (
    <span
      className={`data-pill ${toneByKind[kind][tone]}`}
      aria-label={label}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotByTone[tone]}`} />
      {label}
    </span>
  );
}
