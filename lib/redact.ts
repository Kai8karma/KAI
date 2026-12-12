// Fail-closed redaction. Runs before ANY text leaves the app for a model
// (API fan-out, and the DeepSeek free-tier copy prompt). Pure + isomorphic:
// the client uses it for the "Redacted N items" preview, the server re-runs
// it as the authoritative pass before sending.

export type RedactionKind =
  | "private_key"
  | "jwt"
  | "api_key"
  | "secret_assignment"
  | "email"
  | "url"
  | "phone"
  | "card_number";

export interface RedactionResult {
  text: string;
  count: number;
  byKind: Partial<Record<RedactionKind, number>>;
}

const TOKEN = "[REDACTED]";

// Order matters: most specific first so a key inside a URL is counted once.
const RULES: ReadonlyArray<{ kind: RedactionKind; re: RegExp }> = [
  { kind: "private_key", re: /-{5}BEGIN [A-Z ]*PRIVATE KEY-{5}[\s\S]*?-{5}END [A-Z ]*PRIVATE KEY-{5}/g },
  { kind: "jwt", re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  {
    kind: "api_key",
    re: /\b(?:sk-(?:ant-|or-|proj-)?[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[abpors]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|(?:pk|sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}|sbp_[A-Za-z0-9]{20,})\b/g,
  },
  {
    // key=value / key: value where key looks secret-ish
    kind: "secret_assignment",
    re: /\b([A-Za-z0-9_]*(?:api[_-]?key|secret|token|passw(?:or)?d|pwd|bearer)[A-Za-z0-9_]*)(\s*[:=]\s*)(["']?)[^\s"']{6,}\3/gi,
  },
  { kind: "email", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  // Every URL except placeholders and the public research hosts KAI's own tools cite (DOIs, arXiv,
  // Wikipedia, OpenAlex, Internet Archive). Anything else — including GitHub — is redacted. Over-redacting is the safe failure.
  { kind: "url", re: /\bhttps?:\/\/(?!(?:localhost|127\.0\.0\.1|example\.(?:com|org|net)|(?:dx\.)?doi\.org|arxiv\.org|(?:[a-z]{2,3}\.)?wikipedia\.org|openalex\.org|web\.archive\.org)(?:[:/]|$|\s))[^\s<>"')\]]+/gi },
  { kind: "card_number", re: /\b(?:\d[ -]?){12,18}\d\b/g },
  { kind: "phone", re: /\+\d{1,3}[ -]?\(?\d{2,5}\)?[ -]?\d{3,5}[ -]?\d{3,5}\b|\b\d{5}[ -]\d{5}\b/g },
];

export function redactForFreeTier(input: string): RedactionResult {
  let text = input;
  let count = 0;
  const byKind: Partial<Record<RedactionKind, number>> = {};

  for (const { kind, re } of RULES) {
    text = text.replace(re, (match: string, ...groups: unknown[]) => {
      count += 1;
      byKind[kind] = (byKind[kind] ?? 0) + 1;
      if (kind === "secret_assignment") {
        return `${String(groups[0])}${String(groups[1])}${TOKEN}`;
      }
      return match.length > 0 ? TOKEN : match;
    });
  }
  return { text, count, byKind };
}

/** True if text contains something that must never be stored in the Vault. */
export function containsSecret(input: string): boolean {
  const r = redactForFreeTier(input);
  return Boolean(r.byKind.private_key || r.byKind.jwt || r.byKind.api_key || r.byKind.secret_assignment);
}

export function describeRedaction(r: RedactionResult): string {
  if (r.count === 0) return "Redacted 0 items";
  const parts = Object.entries(r.byKind).map(([k, n]) => `${n} ${k.replace("_", " ")}`);
  return `Redacted ${r.count} item${r.count === 1 ? "" : "s"} (${parts.join(", ")})`;
}
