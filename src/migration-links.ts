// Generated from apps/web/lib by check-interfaces.cjs --write.
import type { Candidate, Decision } from "./migration-preview.js";

export type Mapping =
  | "assigned"
  | "observed"
  | "inactive"
  | "different"
  | "ambiguous"
  | "unassigned"
  | "pending"
  | "skipped"
  | "unavailable";
export const activityMessages = {
  signup: "A signup was recorded with this code.",
  purchase: "A qualifying purchase was recorded with this code.",
  both: "A signup and a qualifying purchase were recorded with this code.",
  waiting: "No qualifying signup or purchase recorded yet.",
} as const;
export type Activity = keyof typeof activityMessages;
export type ProgramProof = {
  activity?: (Activity | null)[];
  domains: string[];
  parameter: string;
  mappings: Mapping[];
  owner: boolean;
};
export const safeCode = /^[a-zA-Z0-9_-]{1,50}$/;
export function normalizeHost(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/^www\./, "")
    .replace(/:\d+$/, "");
}
// Keep this list in sync with the deployed tracking tag. Other old link
// formats can identify a candidate but require redirects to a supported key.
export function inspectLink(value: string, parameter = "ref") {
  if (
    !/^https?:\/\/[^/]/i.test(value) ||
    /[\x00-\x20\\]/.test(value) ||
    value.length > 4096
  )
    return;
  try {
    const url = new URL(value);
    if (url.username || url.password) return;
    const accepted = [parameter || "ref", "via", "fpr", "aff"];
    const keys = new Set([...accepted, "ref", "partner", "r", "referral"]);
    const params = Array.from(url.searchParams).filter(([key]) =>
      keys.has(key),
    );
    const path = url.pathname.match(
      /^\/(?:ref|r|via|aff|partner)\/([A-Za-z0-9_-]{1,50})\/?$/,
    )?.[1];
    const [key, valueInUrl] = params[0] || [];
    const code = (valueInUrl ?? path ?? "").trim();
    const ambiguous =
      params.length > 1 ||
      !!(path && params.length && path.toUpperCase() !== code.toUpperCase());
    return {
      url,
      code,
      key,
      ambiguous,
      direct: !!key && accepted.includes(key),
    };
  } catch {
    return;
  }
}

export function fromFields(
  token: string,
  original: string,
  final: string,
  parameter: string,
): Partial<Candidate> & { code: string } {
  // Some providers put bare tokens in a "Referral link" column.
  const isUrl = (v: string) => /^[a-z][a-z0-9+.-]*:/i.test(v);
  const legacy = original || (isUrl(token) ? token : "");
  const explicit = isUrl(token) ? "" : token;
  if (!legacy || (!isUrl(legacy) && safeCode.test(legacy))) {
    if (explicit && legacy && explicit.toUpperCase() !== legacy.toUpperCase())
      return { code: explicit, problem: "mismatch" };
    return { code: explicit || legacy, final };
  }
  const old = inspectLink(legacy, parameter);
  const parsed = old?.code || "";
  const base = { code: explicit || parsed, legacy, final, path: !old?.direct };
  if (!old || old.ambiguous || (parsed && !safeCode.test(parsed)))
    return { ...base, problem: "unsupported" };
  if (explicit && parsed && explicit.toUpperCase() !== parsed.toUpperCase())
    return { ...base, problem: "mismatch" };
  if (!base.code) return { ...base, problem: "unsupported" };
  return base;
}

export const linkMessages = {
  mismatch: "Link and code disagree. Correct the export before importing.",
  ambiguous: "Conflicting parameters. Keep one referral code.",
  invalid: "Check the URL format and remove any credentials.",
  changed: "Destination code changed. Fix the redirect.",
  lost: "Destination lost the referral code. Forward it in the query string.",
  host: "Check the landing domain in your tracking settings.",
  redirect: "Redirect needed. Send this link to a supported query parameter.",
  unknown: "No code detected. Confirm the short link destination.",
  compatible: "Link uses a supported parameter and the expected code.",
  retained: "Supplied destination keeps the expected code.",
  missing_url: "Code only. Add a Referral link column to check published URLs.",
  replace: "A new code requires a replacement link.",
  skipped: "Resolve the record before checking this link.",
};
export type LinkStatus = keyof typeof linkMessages;
export function linkStatus(
  row: Candidate,
  decision: Decision,
  parameter = "ref",
  domains?: string[],
): LinkStatus {
  if (row.problem === "mismatch") return "mismatch";
  const old = row.legacy ? inspectLink(row.legacy, parameter) : undefined;
  if (row.legacy && !old) return "invalid";
  if (old?.ambiguous) return "ambiguous";
  if (old && !old.code && !row.code && row.problem === "unsupported")
    return "unknown";
  if (decision !== "ready" && decision !== "existing") return "skipped";
  if (row.generated) return "replace";
  if (!row.legacy && !row.final) return "missing_url";
  const target = row.final ? inspectLink(row.final, parameter) : old;
  if (!target) return "invalid";
  if (target.code && !safeCode.test(target.code)) return "invalid";
  if (target.ambiguous) return "ambiguous";
  if (!target.code) return row.final ? "lost" : "unknown";
  if (target.code.toUpperCase() !== row.code.toUpperCase())
    return row.final ? "changed" : "mismatch";
  if (!target.direct) return "redirect";
  const host = normalizeHost(target.url.hostname);
  if (
    domains &&
    !domains.some((d) => d && (host === d || host.endsWith("." + d)))
  )
    return "host";
  return row.final ? "retained" : "compatible";
}

export const mappingMessages: Record<Mapping, string> = {
  assigned: "Code belongs to the expected active partner.",
  observed: "Visit recorded for this code and partner in the past 30 days.",
  different: "Code belongs to another partner. Check the email and code.",
  inactive: "Partner is inactive or blocked. Review their status.",
  ambiguous: "Multiple owners. Resolve the code or slug conflict.",
  unassigned: "No matching code or slug in this program.",
  pending: "Recheck ownership after import.",
  skipped: "Record skipped.",
  unavailable: "Could not verify ownership. Run Preview again.",
};

export const redirectMessages = {
  kept: "HTTP destination keeps the referral code.",
  lost: "HTTP destination lost the code. Forward the referral parameter.",
  changed: "HTTP destination changed the code. Review the redirect.",
  external:
    "Redirect leaves the approved hosts. Check the destination manually.",
  failed: "HTTP error or redirect loop. Check the published link.",
  unknown: "Could not confirm the destination. Try it in a browser.",
};
export type RedirectResult = keyof typeof redirectMessages;

// Only public marketing paths, with one plain referral parameter or a
// recognized short path. Do not forward fragments, tracking data or secrets.
export function eligibleLink(
  raw: string,
  domains: string[],
  parameter: string,
  start = true,
) {
  if (
    raw.length > 512 ||
    raw.includes("#") ||
    raw.includes("@") ||
    !/^https:\/\/[^/?#]+(?:\/[a-z0-9_/-]*)?(?:\?[a-z0-9_-]+=[a-z0-9_-]+)?$/i.test(
      raw,
    )
  )
    return;
  const link = inspectLink(raw, parameter);
  if (
    !link ||
    link.ambiguous ||
    link.url.port ||
    !domains.includes(normalizeHost(link.url.hostname))
  )
    return;
  if (
    !/^\/(?:(?:pricing|signup|register|features|home|plans|start)\/?|(?:ref|r|via|aff|partner)\/[a-z0-9_-]{1,50}\/?)?$/i.test(
      link.url.pathname,
    )
  )
    return;
  if (link.url.search && (!link.key || !safeCode.test(link.code))) return;
  if (start && !safeCode.test(link.code)) return;
  return link;
}

// Suggest a destination only for simple HTTPS landing pages. Never rewrite
// signed URLs, opaque query parameters or an unconfirmed referral code.
export function correctedDestination(
  row: Candidate,
  parameter: string,
  domains?: string[],
) {
  const result = linkStatus(row, "ready", parameter, domains);
  if (
    !row.final ||
    !["lost", "changed"].includes(result) ||
    !safeCode.test(row.code) ||
    !/^[a-zA-Z0-9_-]{1,64}$/.test(parameter)
  )
    return;
  const link = inspectLink(row.final, parameter);
  if (
    !link ||
    link.ambiguous ||
    link.url.protocol !== "https:" ||
    link.url.hash ||
    link.url.port ||
    link.url.pathname.includes("/r/") ||
    (link.key && !link.direct)
  )
    return;
  const url = link.url;
  if (
    Array.from(url.searchParams.keys()).some(
      (key) =>
        key !== link.key &&
        !/^utm_(source|medium|campaign|content|term)$/.test(key),
    )
  )
    return;
  url.searchParams.set(link.key || parameter, row.code);
  const final = url.href;
  if (linkStatus({ ...row, final }, "ready", parameter, domains) === "retained")
    return final;
}
