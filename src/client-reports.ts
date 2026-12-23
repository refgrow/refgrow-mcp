// Generated from apps/web/lib by check-interfaces.cjs --write.
// Shared CLI and MCP response allowlists. Webhook URLs can contain credentials.
type Identity = {
  project?: {
    id: number | string;
    name: string;
    tracking_domain: string | null;
  };
  account?: { plan: string };
};
export function programIdentity(data: unknown) {
  const { project, account } = (data || {}) as Identity;
  if (!project || !/^[1-9]\d*$/.test(String(project.id)))
    throw Error("Could not identify the connected program.");
  return {
    project: {
      id: project.id,
      name: project.name,
      tracking_domain: project.tracking_domain,
    },
    plan: account?.plan,
  };
}
export const customerId = /^cus_[a-zA-Z0-9]{1,128}$/;
export function referralPath(identity: unknown, customer: string) {
  if (!customerId.test(customer))
    throw Error("Provide a Stripe customer ID starting with cus_.");
  return `/projects/${programIdentity(identity).project.id}/stripe-customer-referral-info/${customer}`;
}
export function referralResult(response: { error?: string }) {
  if (
    response.error ||
    typeof (response as { isReferral?: unknown }).isReferral !== "boolean"
  )
    throw Error("Stripe lookup unavailable. Referral status is unknown.");
  return response;
}
export function webhookReport(data: unknown) {
  if (!Array.isArray(data)) throw Error("Webhook status unavailable.");
  return data.map(
    ({ id, url, events, is_active, last_triggered_at, failure_count }) => {
      let hostname: string | null = null;
      try {
        hostname = new URL(url).hostname;
      } catch {
        /* Omit invalid endpoints. */
      }
      return {
        id,
        hostname,
        events,
        is_active,
        last_triggered_at,
        failure_count,
      };
    },
  );
}
export function testReport(data: unknown) {
  const { available, providers, recent_events } = (data || {}) as {
    available: boolean;
    providers: Record<
      string,
      { active: boolean; started_at: string | null; expires_at: string | null }
    >;
    recent_events: { provider: string; outcome: string; received_at: string }[];
  };
  if (!providers || !Array.isArray(recent_events))
    throw Error("Test status unavailable.");
  return {
    available,
    providers: Object.fromEntries(
      Object.entries(providers).map(
        ([name, { active, started_at, expires_at }]) => [
          name,
          { active, started_at, expires_at },
        ],
      ),
    ),
    recent_events: recent_events.map(({ provider, outcome, received_at }) => ({
      provider,
      outcome,
      received_at,
    })),
  };
}
