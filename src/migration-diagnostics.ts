// Generated from apps/web/lib by check-interfaces.cjs --write.
import { decisions, readMigration, reasons } from "./migration-preview.js";
import { linkStatus, linkMessages, normalizeHost } from "./migration-links.js";

// The CSV stays in memory. Never return affiliate names, codes, emails or URLs.
// Keep this helper portable for the offline CLI and stdio MCP server.
export function migrationDiagnostics(input: Record<string, unknown>) {
  const { csv, parameter = "ref", host = "", page = "1" } = input;
  if (
    typeof csv !== "string" ||
    !csv.trim() ||
    new TextEncoder().encode(csv).length > 512 * 1024
  )
    throw Error("Choose a nonempty UTF-8 CSV up to 512 KiB.");
  if (typeof parameter !== "string" || !/^[A-Za-z0-9_-]{1,50}$/.test(parameter))
    throw Error("Check the referral parameter.");
  if (typeof page !== "string" || !/^([1-9]|[1-3]\d|40)$/.test(page))
    throw Error("Choose a page between 1 and 40.");
  if (
    typeof host !== "string" ||
    host.length > 253 ||
    (host &&
      !/^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(
        host,
      ))
  )
    throw Error("Use a bare landing domain without a path.");
  const { rows } = readMigration(csv, parameter);
  if (rows.length > 2000) throw Error("Check up to 2,000 records at a time.");
  const checks = decisions(rows);
  const counts: Record<string, number> = {},
    links: Record<string, number> = {};
  const issues: { record: number; decision: string; link: string }[] = [];
  rows.forEach((row, i) => {
    const decision = checks[i],
      link = linkStatus(
        row,
        decision,
        parameter,
        host ? [normalizeHost(host)] : undefined,
      );
    counts[decision] = (counts[decision] || 0) + 1;
    links[link] = (links[link] || 0) + 1;
    if (decision !== "ready" || !["compatible", "retained"].includes(link))
      issues.push({ record: i + 1, decision, link });
  });
  const start = (Number(page) - 1) * 50;
  const advice = Object.fromEntries([
    ...Object.keys(counts).map((k) => [
      "record." + k,
      reasons[k as keyof typeof reasons],
    ]),
    ...Object.keys(links).map((k) => [
      "link." + k,
      linkMessages[k as keyof typeof linkMessages],
    ]),
  ]);
  return {
    records: rows.length,
    ready: counts.ready || 0,
    counts,
    links,
    advice,
    issueCount: issues.length,
    issues: issues.slice(start, start + 50),
    nextPage: start + 50 < issues.length ? String(Number(page) + 1) : null,
    scope:
      "Export only. No live redirects or existing program records checked. Record 1 is the first data row.",
  };
}
