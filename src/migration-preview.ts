// Generated from apps/web/lib by check-interfaces.cjs --write.
import {
  fromFields,
  linkStatus,
  type ProgramProof,
  type LinkStatus,
} from "./migration-links.js";
import { isSendableEmail } from "./affiliate-email.js";
export type Candidate = {
  email: string;
  name: string;
  code: string;
  path?: boolean;
  // Local only. Never include these fields in an import or analytics request.
  legacy?: string;
  final?: string;
  generated?: boolean;
  problem?: string;
  status?: string;
  extra?: boolean;
};
export const reasons = {
  ready: "Ready",
  invalid: "Invalid email",
  missing: "Missing code",
  mismatch: "Link and code disagree",
  multiple: "Multiple codes or links. Choose one pair per partner",
  unsupported: "Unsupported code",
  malformed: "Column mismatch",
  duplicate: "Duplicate email",
  repeated: "Duplicate code",
  existing: "Already in this project",
  conflict: "Code or slug taken",
  status: "Review status",
  failed: "Insert failed",
};
export type Decision = keyof typeof reasons;
export function decisions(
  rows: Candidate[],
  existing = new Set<string>(),
  taken = new Set<string>(),
): Decision[] {
  const owners = new Map<string, Set<string>>(),
    codes = new Map<string, Set<string>>();
  for (const r of rows) {
    const e = r.email.trim().toLowerCase(),
      c = r.code.trim().toUpperCase();
    if (!isSendableEmail(e) || !c || r.problem) continue;
    if (!owners.has(c)) owners.set(c, new Set());
    if (!codes.has(e)) codes.set(e, new Set());
    owners.get(c)!.add(e);
    codes.get(e)!.add(c);
  }
  const seen = new Set<string>();
  return rows.map((r) => {
    const e = r.email.trim().toLowerCase(),
      c = r.code.trim().toUpperCase();
    if (r.problem === "malformed") return "malformed";
    if (!isSendableEmail(e)) return "invalid";
    if (r.problem === "multiple") return "multiple";
    if (r.problem === "mismatch") return "mismatch";
    if (r.problem === "status") return "status";
    if (r.problem || !/^[a-zA-Z0-9_-]{1,50}$/.test(r.code.trim()))
      return r.problem || c ? "unsupported" : "missing";
    if ((codes.get(e)?.size || 0) > 1 || seen.has(e)) return "duplicate";
    seen.add(e);
    if ((owners.get(c)?.size || 0) > 1) return "repeated";
    if (existing.has(e)) return "existing";
    if (taken.has(c)) return "conflict";
    return "ready";
  });
}
function parse(text: string) {
  text = text.replace(/^\uFEFF/, "");
  const first = text.split(/[\r\n]/, 1)[0].replace(/"[^"]*"/g, "");
  const separator = [",", ";", "\t"].sort(
    (a, b) => first.split(b).length - first.split(a).length,
  )[0];
  const records: string[][] = [];
  let row: string[] = [],
    field = "",
    quoted = false,
    after = false;
  for (let i = 0; i <= text.length; i++) {
    const c = i === text.length ? "\n" : text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          after = true;
        }
      } else field += c;
    } else if (c === separator || c === "\r" || c === "\n") {
      if (row.length >= 256)
        throw Error("Too many columns. Keep only affiliate details.");
      row.push(field.trim());
      field = "";
      after = false;
      if (c !== separator) {
        if (c === "\r" && text[i + 1] === "\n") i++;
        if (row.some(Boolean)) records.push(row);
        if (records.length > 2001)
          throw Error(
            "Split this file into batches of at most 2,000 data rows.",
          );
        row = [];
      }
    } else if (after && !/\s/.test(c))
      throw Error("Unexpected text after a closing quote.");
    else if (c === '"') {
      if (field.trim()) throw Error("Check quotation marks in this CSV.");
      quoted = true;
    } else field += c;
  }
  if (quoted) throw Error("Unclosed quote. Check the CSV before continuing.");
  if (records.length < 2)
    throw Error("Include a header and at least one affiliate.");
  return records;
}
export function readMigration(text: string, parameter = "ref") {
  const [head, ...body] = parse(text);
  const headers = head.map((v) =>
    v
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .replace(/[_-]/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
  const find = (...names: string[]) => {
    for (const name of names) {
      const index = headers.indexOf(name);
      if (index < 0) continue;
      if (headers.lastIndexOf(name) !== index)
        throw Error("Duplicate column. Keep one " + name + " column.");
      return index;
    }
    return -1;
  };
  const mail = find(
    "email",
    "e mail",
    "promoter email",
    "affiliate email",
    "partner email",
    "email address",
    "promoter e mail address",
    "promoter email address",
    "affiliate email address",
    "partner email address",
  );
  if (mail < 0) throw Error("Add an Email column with one affiliate per row.");
  const token = find(
    "referral code",
    "affiliate code",
    "ref id",
    "referral link token",
    "token",
    "code",
    "param",
    "referral id",
    "slug",
    "referral token",
    "partner key",
    "link key",
    "partner code",
    "promoter code",
    "affiliate slug",
    "tokens",
  );
  const link = find(
    "referral link",
    "original url",
    "old url",
    "affiliate url",
    "partner url",
    "short url",
    "link",
    "affiliate link",
    "referral url",
    "partner link",
    "promoter link",
    "short link",
    "links",
  );
  const destination = find(
    "final url",
    "resolved url",
    "destination url",
    "landing url",
  );
  const fullname = find(
      "name",
      "full name",
      "promoter name",
      "partner name",
      "affiliate name",
    ),
    first = find("first name", "firstname"),
    last = find("last name", "lastname"),
    status = find(
      "status",
      "state",
      "affiliate status",
      "partner status",
      "promoter status",
    );
  const rows: Candidate[] = body.map((cols) => {
    const name =
      [cols[first], cols[last]].filter(Boolean).join(" ") ||
      cols[fullname] ||
      "";
    // Rewardful exports use plural columns even for a single published link.
    // Multiple values cannot safely be assigned to one affiliate automatically.
    const rawCode = cols[token] || "";
    const rawLink = cols[link] || "";
    const multiple =
      (headers[token] === "tokens" && /[,;|\s]/.test(rawCode.trim())) ||
      (headers[link] === "links" &&
        (rawLink.match(/https?:\/\//gi)?.length || 0) > 1);
    const r: Candidate = {
      email: cols[mail] || "",
      name,
      ...(multiple
        ? { code: "", problem: "multiple" }
        : fromFields(rawCode, rawLink, cols[destination] || "", parameter)),
    };
    if (cols.length !== head.length) r.problem = "malformed";
    else if (cols[status] && !/^(active|approved|enabled)$/i.test(cols[status]))
      r.problem = "status";
    return r;
  });
  return {
    rows,
    columns: {
      email: head[mail],
      code: head[token] || head[link] || "None detected",
    },
  };
}
// Only fill gaps. Do not choose between duplicate owners or overwrite any
// existing token, name or status with a second export's data.
export function attachPublishedLinks(base: Candidate[], links: Candidate[]) {
  const key = (r: Candidate) => r.email.trim().toLowerCase();
  const byEmail = new Map<string, Candidate | null>();
  const seen = new Set<string>(),
    repeated = new Set<string>();
  for (const r of base) {
    if (seen.has(key(r))) repeated.add(key(r));
    seen.add(key(r));
  }
  for (const link of links) {
    const email = key(link);
    if (isSendableEmail(email))
      byEmail.set(email, byEmail.has(email) ? null : link);
  }
  let matched = 0,
    ambiguous = 0;
  const rows = base.map((r) => {
    if (r.code || r.problem || r.legacy || r.final || !byEmail.has(key(r)))
      return r;
    const link = byEmail.get(key(r));
    if (!link || repeated.has(key(r))) {
      ambiguous++;
      return { ...r, problem: "multiple" };
    }
    if (link.problem) return { ...r, problem: link.problem };
    if (!link.code) return r;
    matched++;
    return {
      ...r,
      code: link.code,
      legacy: link.legacy,
      final: link.final,
      path: link.path,
    };
  });
  return { rows, matched, ambiguous };
}

export function reviewCsv(
  list: Decision[],
  rows: Candidate[],
  proof?: ProgramProof,
  results?: LinkStatus[],
  redirects?: string[],
) {
  return (
    [
      "record,decision,link_review,url_check,partner_check,redirect_check" +
        (proof?.activity ? ",code_activity_30d" : ""),
      ...list.map((d, i) =>
        [
          i + 1,
          d,
          d !== "ready"
            ? "check_source"
            : rows[i]?.generated
              ? "replace_link"
              : rows[i]?.path &&
                  results?.[i] !== "retained" &&
                  redirects?.[i] !== "kept"
                ? "redirect_needed"
                : "test_original_link",
          results?.[i] ?? (rows[i] ? linkStatus(rows[i], d) : "missing_url"),
          proof?.mappings[i] ?? "not_checked",
          redirects?.[i] ?? "not_checked",
          ...(proof?.activity ? [proof.activity[i] || "not_checked"] : []),
        ].join(","),
      ),
    ].join("\r\n") + "\r\n"
  );
}

// Use a positive list so free-form URL fields and future local annotations
// cannot leak into the authenticated preview.
export function importFields({
  email,
  name,
  code,
  generated,
  problem,
  path,
}: Candidate) {
  if (code && !/^[a-zA-Z0-9_-]{1,50}$/.test(code))
    return {
      email,
      name,
      code: "",
      generated,
      problem: problem || "unsupported",
      path,
    };
  return { email, name, code, generated, problem, path };
}
