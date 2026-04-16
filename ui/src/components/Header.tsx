import type { Theme } from "../hooks/useTheme";

interface HeaderProps {
  theme: Theme;
  isRefreshing: boolean;
  onToggleTheme: () => void;
  onRefresh: () => void;
  onOpenFounderReport: () => void;
}

export function Header({ theme, isRefreshing, onToggleTheme, onRefresh, onOpenFounderReport }: HeaderProps) {
  return (
    <header className="panel p-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="kicker">
            ImplementationOS Demo
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-[color:var(--text-primary)] sm:text-3xl">
            ContractOps Command Center
          </h1>
          <p className="mt-2 text-sm text-[color:var(--text-muted)] sm:text-base">
            AI-native implementation and follow-through layer on top of JustPaid
          </p>
          <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-3 py-1 text-xs font-medium text-[color:var(--text-muted)]">
            <span className="h-2 w-2 rounded-full bg-[color:var(--success)]" />
            Founder demo mode
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <button
            type="button"
            onClick={onOpenFounderReport}
            className="interactive-card inline-flex items-center gap-2 rounded-lg border border-[color:color-mix(in_srgb,var(--success)_45%,var(--border))] bg-[color:color-mix(in_srgb,var(--success)_14%,var(--surface))] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)]"
          >
            <span className="h-2 w-2 rounded-full bg-[color:var(--success)]" />
            Open founder report
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="interactive-card inline-flex items-center gap-2 rounded-lg border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)]"
          >
            <span className="h-2 w-2 rounded-full bg-[color:var(--accent)]" />
            {theme === "dark" ? "Dark mode" : "Light mode"}
          </button>

          <button
            type="button"
            disabled={isRefreshing}
            onClick={onRefresh}
            className="interactive-card inline-flex items-center gap-2 rounded-lg border border-[color:color-mix(in_srgb,var(--accent)_45%,var(--border))] bg-[color:var(--accent-soft)] px-3 py-2 text-sm font-semibold text-[color:var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-70"
          >
            <span className={`h-2 w-2 rounded-full bg-[color:var(--accent)] ${isRefreshing ? "animate-pulse" : ""}`} />
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>
    </header>
  );
}
