interface FounderDigestSectionsProps {
  digestText: string | null | undefined;
  emptyText: string;
}

interface ParsedDigest {
  summary: string | null;
  topOfMind: string | null;
  needsAttentionNow: string | null;
  nextMove: string | null;
  followUp: string | null;
}

type DigestKey = "summary" | "topOfMind" | "needsAttentionNow" | "nextMove" | "followUp";

const SECTION_META: Array<{ key: Exclude<DigestKey, "summary">; label: string }> = [
  { key: "topOfMind", label: "Top of mind" },
  { key: "needsAttentionNow", label: "Needs attention now" },
  { key: "nextMove", label: "Next move" },
  { key: "followUp", label: "Follow-up" },
];

function normalizeDigest(value: string | null | undefined): string {
  return (value ?? "").replace(/\r\n/g, "\n").trim();
}

function parseDigest(rawDigest: string): ParsedDigest {
  const parsed: ParsedDigest = {
    summary: null,
    topOfMind: null,
    needsAttentionNow: null,
    nextMove: null,
    followUp: null,
  };
  const lines = rawDigest.split("\n");
  let currentKey: DigestKey = "summary";
  let matchedHeading = false;

  const append = (key: DigestKey, value: string): void => {
    const trimmed = value.trim();
    if (!trimmed) {
      return;
    }
    parsed[key] = parsed[key] ? `${parsed[key]}\n${trimmed}` : trimmed;
  };

  const resolveHeading = (value: string): { key: DigestKey; text: string } | null => {
    const checks: Array<{ key: DigestKey; matcher: RegExp }> = [
      { key: "summary", matcher: /^title\s*:\s*(.*)$/i },
      { key: "topOfMind", matcher: /^top of mind\s*:\s*(.*)$/i },
      { key: "needsAttentionNow", matcher: /^(what\s+)?needs attention now\s*:\s*(.*)$/i },
      { key: "nextMove", matcher: /^(recommended\s+)?next move\s*:\s*(.*)$/i },
      { key: "followUp", matcher: /^follow[- ]?up\s*:\s*(.*)$/i },
    ];

    for (const check of checks) {
      const match = value.match(check.matcher);
      if (!match) {
        continue;
      }
      const headingText = match[match.length - 1] ?? "";
      return { key: check.key, text: headingText };
    }

    const bareHeadingChecks: Array<{ key: DigestKey; matcher: RegExp }> = [
      { key: "topOfMind", matcher: /^top of mind$/i },
      { key: "needsAttentionNow", matcher: /^(what\s+)?needs attention now$/i },
      { key: "nextMove", matcher: /^(recommended\s+)?next move$/i },
      { key: "followUp", matcher: /^follow[- ]?up$/i },
    ];
    for (const check of bareHeadingChecks) {
      if (check.matcher.test(value)) {
        return { key: check.key, text: "" };
      }
    }
    return null;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    const heading = resolveHeading(trimmed);
    if (heading) {
      matchedHeading = true;
      currentKey = heading.key;
      append(currentKey, heading.text);
      continue;
    }
    append(currentKey, trimmed);
  }

  if (!matchedHeading) {
    const transformed = parseLegacyImplementationDigest(rawDigest);
    if (transformed) {
      return transformed;
    }
  }

  return parsed;
}

function tidySentence(value: string | null | undefined): string | null {
  const normalized = (value ?? "").replace(/\s+/g, " ").trim();
  if (!normalized) {
    return null;
  }
  return normalized.replace(/\.+$/, "");
}

function parseLegacyImplementationDigest(rawDigest: string): ParsedDigest | null {
  const compact = rawDigest.replace(/\s+/g, " ").trim();
  if (!compact) {
    return null;
  }

  const looksLegacy = /ImplementationOS|Primary issue|Owner lane|OpenClaw action proposal|Next orchestration step/i.test(compact);
  if (!looksLegacy) {
    return null;
  }

  const urgencyMatch = compact.match(/\b(HIGH|MEDIUM|LOW)\b/i);
  const urgency = urgencyMatch ? urgencyMatch[1].toLowerCase() : null;
  const contractCountMatch = compact.match(/for\s+(\d+)\s+contract\(s\)/i);
  const contractCount = contractCountMatch ? Number.parseInt(contractCountMatch[1], 10) : null;

  const primaryIssueMatch = compact.match(/Primary issue(?: cluster)?\s*:\s*([^.;]+)/i);
  const ownerLaneMatch = compact.match(/(?:Owner lane|Proposed owner lane|ops lane owner is)\s*:\s*([^.;]+)|ops lane owner is\s*([^.;]+)/i);
  const actionMatch = compact.match(/(?:OpenClaw action proposal|Next orchestration step)\s*:\s*([^.;]+)/i);

  const primaryIssue = tidySentence(primaryIssueMatch?.[1]);
  const ownerLane = tidySentence(ownerLaneMatch?.[1] || ownerLaneMatch?.[2]);
  const actionRaw = tidySentence(actionMatch?.[1]);
  const action = actionRaw
    ? actionRaw
      .replace(/\(.+$/g, "")
      .replace(/route_action_id\s*=\s*[^,;]+/gi, "")
      .replace(/issue_code\s*=\s*[^,;]+/gi, "")
      .replace(/\s{2,}/g, " ")
      .trim()
    : null;

  const topOfMindParts: string[] = [];
  if (contractCount !== null && Number.isFinite(contractCount)) {
    topOfMindParts.push(`${contractCount} contract(s) are in this communication scope.`);
  }
  if (urgency) {
    topOfMindParts.push(`Priority is ${urgency}.`);
  }
  if (primaryIssue) {
    topOfMindParts.push(`Primary issue is ${primaryIssue}.`);
  }
  const topOfMind = topOfMindParts.join(" ");

  const needsAttentionParts: string[] = [];
  if (primaryIssue) {
    needsAttentionParts.push(`Focus on ${primaryIssue}.`);
  }
  if (ownerLane) {
    needsAttentionParts.push(`Owner lane: ${ownerLane}.`);
  }
  const needsAttentionNow = needsAttentionParts.join(" ");

  const nextMove = action
    ? `Stage ${action} in Workbench and confirm operator dispatch controls.`
    : "Review the staged run context and confirm the primary dispatch route.";

  const followUp = urgency === "high"
    ? "Send this update now, then confirm owner acknowledgement and checkpoint timing."
    : "Confirm send timing, then track acknowledgement and follow-up ownership.";

  return {
    summary: /remind|reminder|circle back/i.test(compact) ? "ContractOps Reminder" : "ContractOps Brief",
    topOfMind: topOfMind || "Execution follow-through package is prepared.",
    needsAttentionNow: needsAttentionNow || "Review owner lane alignment and issue focus.",
    nextMove,
    followUp,
  };
}

function fallbackValue(value: string | null): string {
  return value ?? "Not provided";
}

export function FounderDigestSections({ digestText, emptyText }: FounderDigestSectionsProps) {
  const normalized = normalizeDigest(digestText);
  if (!normalized) {
    return (
      <p className="mt-2 text-sm text-[color:var(--text-muted)]">
        {emptyText}
      </p>
    );
  }

  const parsed = parseDigest(normalized);
  const hasStructuredContent = SECTION_META.some((section) => Boolean(parsed[section.key]));
  if (!hasStructuredContent) {
    return (
      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[color:var(--text-primary)]">
        {normalized}
      </p>
    );
  }

  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      {parsed.summary ? (
        <div className="rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-2 sm:col-span-2">
          <p className="text-[0.62rem] font-semibold uppercase tracking-[0.1em] text-[color:var(--text-muted)]">
            Summary
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[color:var(--text-primary)]">
            {parsed.summary}
          </p>
        </div>
      ) : null}

      {SECTION_META.map((section) => (
        <div
          key={`founder-digest-${section.key}`}
          className="rounded-md border border-[color:var(--border)] bg-[color:var(--surface-elevated)] px-2.5 py-2"
        >
          <p className="text-[0.62rem] font-semibold uppercase tracking-[0.1em] text-[color:var(--text-muted)]">
            {section.label}
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[color:var(--text-primary)]">
            {fallbackValue(parsed[section.key])}
          </p>
        </div>
      ))}
    </div>
  );
}
