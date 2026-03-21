interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({ title = "Unable to load data", message, onRetry }: ErrorStateProps) {
  return (
    <div className="rounded-xl border border-[color:color-mix(in_srgb,var(--danger)_44%,var(--border))] bg-[color:color-mix(in_srgb,var(--danger)_13%,var(--surface))] p-4">
      <p className="kicker">Data Error</p>
      <p className="mt-1 text-sm font-semibold text-[color:var(--text-primary)]">{title}</p>
      <p className="mt-1 text-sm text-[color:var(--text-muted)]">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="interactive-card mt-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-1.5 text-sm font-medium text-[color:var(--text-primary)]"
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}
