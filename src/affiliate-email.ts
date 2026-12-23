// Generated from apps/web/lib by check-interfaces.cjs --write.
/**
 * Is this actually an email address we can send to.
 *
 * Twenty-nine affiliates in the database have a value here that no mail server
 * will ever accept, and they are not all typos. Several are bare UUIDs, which
 * is an integration passing its own internal user id where the address belongs.
 * One is the literal string "{{user.email}}", from an owner who pasted the
 * widget into a template and never saw the placeholder fail to fill in.
 *
 * What that costs the programme owner is worse than a bounced email. That
 * affiliate never receives their link, their coupon, an invitation, or a word
 * about a commission they have earned, and nothing anywhere says so. The owner
 * believes they have a partner. They have a row.
 *
 * The check is deliberately permissive about what a real address can look like,
 * because the job is to catch values that are obviously not addresses at all,
 * not to adjudicate the more exotic corners of the spec.
 */

const SHAPE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[A-Za-z]{2,}$/;

/** A bare UUID, which is what an integration sends when it sends the wrong field. */
const BARE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An unfilled template placeholder: {{user.email}}, {email}, %EMAIL%, $email. */
const PLACEHOLDER = /[{}%$]|^<.*>$/;

export function isSendableEmail(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const email = value.trim();
  if (!email || email.length > 254) return false;
  if (BARE_UUID.test(email)) return false;
  if (PLACEHOLDER.test(email)) return false;
  return SHAPE.test(email);
}

/** Lowercased and trimmed, or null when it is not an address at all. */
export function normalizeAffiliateEmail(value: unknown): string | null {
  if (!isSendableEmail(value)) return null;
  return String(value).trim().toLowerCase();
}

/**
 * Why it was rejected, for a message the person can act on. Kept separate from
 * the boolean so the common path stays a single call.
 */
export function affiliateEmailProblem(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) {
    return "An email address is required.";
  }
  const email = value.trim();
  if (BARE_UUID.test(email)) {
    return "That looks like an internal user id rather than an email address. Check which field your integration is sending.";
  }
  if (PLACEHOLDER.test(email)) {
    return `"${email}" looks like an unfilled template placeholder. The value never got substituted before it reached us.`;
  }
  if (!SHAPE.test(email)) {
    return `"${email}" is not a valid email address.`;
  }
  return null;
}
