interface LoadingStateProps {
  rows?: number;
  compact?: boolean;
}

export function LoadingState({ rows = 3, compact = false }: LoadingStateProps) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className={`skeleton rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-elevated)] ${
            compact ? "h-8" : "h-11"
          }`}
        />
      ))}
    </div>
  );
}
