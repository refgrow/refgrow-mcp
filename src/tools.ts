import {programIdentity, customerId, referralPath, referralResult, testReport, webhookReport} from "./client-reports.js";
import {migrationDiagnostics} from "./migration-diagnostics.js";
import {growthOperations} from "./growth-operations.js";
/**
 * Refgrow MCP Server - Tool Definitions
 *
 * Wraps the Refgrow REST API v1 endpoints as MCP tools.
 * Docs: https://refgrow.com/docs/mcp-server
 * API Reference: https://refgrow.com/docs/api-reference
 */

import { McpServer, type ToolCallback } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { z, type ZodRawShape } from "zod";
import type { RefgrowConfig, ApiResponse } from "./types.js";

// ---------------------------------------------------------------------------
// Tool annotations
// ---------------------------------------------------------------------------

/**
 * Tools that only read (every API call they make is a GET). Clients use this
 * to decide what needs the owner's confirmation: ChatGPT treats a tool without
 * readOnlyHint as a write action and asks before each call, and some plans
 * may only use read tools. tests/http.test.cjs checks this list against the
 * HTTP methods in this file, so a tool cannot be marked read-only by mistake.
 */
export const READ_ONLY_TOOLS: ReadonlySet<string> = new Set([
  ...growthOperations.filter(op=>op.method==="GET").map(op=>op.tool),
  "list_affiliates",
  "get_affiliate_details",
  "list_referrals",
  "get_referral_details",
  "list_conversions",
  "get_conversion",
  "list_coupons",
  "get_coupon",
  "get_project_stats",
  "get_top_affiliates",
  "list_payouts",
  "get_integration_status",
  "get_setup_status",
  "get_snippets",
  "connect_provider_instructions",
  "list_customers_to_invite",
  "get_program_settings",
  "get_affiliate_commission",
  "get_program_identity",
  "list_outgoing_webhooks",
  "list_team",
  "get_team_access",
  "get_test_mode_status",
  "get_stripe_customer_referral",
  "get_due_payouts",
]);

/**
 * Write tools that only add a record and change nothing that already exists.
 * create_conversion is not here: a purchase also raises the partner's balance.
 * start_test_mode replaces an earlier test secret of the same program, which
 * touches no program data.
 */
export const ADDITIVE_TOOLS: ReadonlySet<string> = new Set([
  "create_affiliate",
  "create_referral",
  "create_coupon",
  "start_test_mode",
]);

/**
 * Tools whose call can reach a system or a person outside Refgrow: an email,
 * the owner's payment provider account, or the webhook addresses the owner
 * set up. Every other tool only reads or writes Refgrow's own records.
 * Checked against the API routes in apps/web/app/api/v1 on 10 Dec 2026; when a
 * route gains or loses such an effect, change this list with it.
 */
export const OPEN_WORLD_TOOLS: ReadonlySet<string> = new Set([
  "invite_team_member",
  "get_stripe_customer_referral",
  ...growthOperations.filter(op=>op.external).map(op=>op.tool),
  "create_affiliate", // affiliate.created webhook; a Stripe coupon and promotion code when auto-coupons are on; a starter email later when the AI partner manager is on
  "update_affiliate", // a new Stripe coupon and promotion code when the referral code changes and auto-coupons are on
  "delete_affiliate", // deletes the partner's coupons in the owner's Stripe account
  "create_referral", // referral.created webhook
  "create_conversion", // conversion webhooks; a partner's first commission may send them a milestone email
  "update_conversion", // conversion.updated webhooks
  "create_payout", // payout.created webhook
  "delete_coupon", // also deletes the linked coupon in Stripe
  "list_customers_to_invite", // reads the customer list from the owner's Stripe account
  "invite_customers", // checks each address with the payment provider and sends invite emails
]);

/**
 * Write tools where the same call made twice leaves the program exactly as
 * one call does and sends nothing the second time, so a client may retry
 * them. Left out on purpose: every create (a second call adds a second
 * record or fails), create_payout, invite_customers, update_conversion and
 * create_* tools that fire a webhook on each call, start_test_mode (restarts
 * the 14 days), update_affiliate and reviewed writes (retry only with the original token).
 */
export const IDEMPOTENT_WRITE_TOOLS: ReadonlySet<string> = new Set([
  "record_customer_moment", "dismiss_customer_moment",
  "delete_affiliate",
  "delete_conversion",
  "update_coupon",
  "delete_coupon",
]);

/** The name a person sees for each tool in an assistant's tool list. */
export const TOOL_TITLES: Readonly<Record<string, string>> = {
  ...Object.fromEntries(growthOperations.map(op=>[op.tool,op.title])),
  list_affiliates: "List partners",
  get_affiliate_details: "Get partner details",
  create_affiliate: "Add a partner",
  update_affiliate: "Update a partner",
  update_referral: "Edit a referred customer",
  delete_referral: "Remove a referred customer",
  delete_affiliate: "Delete a partner",
  list_referrals: "List referred customers",
  get_referral_details: "Get a referred customer",
  create_referral: "Add a referred customer",
  list_conversions: "List conversions",
  get_conversion: "Get a conversion",
  create_conversion: "Record a conversion",
  update_conversion: "Update a conversion",
  delete_conversion: "Delete a conversion",
  list_coupons: "List coupons",
  get_coupon: "Get a coupon",
  create_coupon: "Create a coupon",
  update_coupon: "Update a coupon",
  delete_coupon: "Delete a coupon",
  get_project_stats: "Get program stats",
  get_top_affiliates: "Get top partners",
  list_payouts: "List recorded payouts",
  create_payout: "Record a payout",
  get_integration_status: "Check integration status",
  list_team: "List program team",
  get_team_access: "Check team access",
  invite_team_member: "Invite a team member",
  set_team_permissions: "Replace member permissions",
  remove_team_member: "Remove a team member",
  cancel_team_invitation: "Cancel a team invitation",
  start_test_mode: "Review Stripe test mode",
  create_outgoing_webhook:"Create a webhook destination",
  update_outgoing_webhook:"Update a webhook destination",
  delete_outgoing_webhook:"Delete a webhook destination",
  stop_test_mode: "Stop test mode",
  get_setup_status: "Check setup status",
  get_snippets: "Get install snippets",
  connect_provider_instructions: "Get payment provider steps",
  list_customers_to_invite: "List customers to invite",
  invite_customers: "Invite customers as partners",
  get_program_settings: "Get program settings",
  update_program_commission: "Change commission terms",
  set_affiliate_commission: "Set a partner's rate",
  remove_affiliate_commission: "Remove a partner's rate",
  get_affiliate_commission: "Get a partner's rate",
  set_payout_day: "Set the payout day",
  get_program_identity: "Get connected program",
  list_outgoing_webhooks: "List webhook destinations",
  get_test_mode_status: "Check test mode",
  get_stripe_customer_referral: "Check Stripe referral",
  get_due_payouts: "Get due payouts",
};

/**
 * Hints for the client, per the MCP specification. Every tool states all
 * four out loud (read-only, destructive, idempotent, open world) plus a
 * title, so nothing is left to a default: the Claude directory asks for a
 * title and the read-only or destructive mark on every tool, the ChatGPT one
 * for read-only, destructive and open world. Every write tool that is not in
 * ADDITIVE_TOOLS (updates, deletes, payouts, conversions, commission terms,
 * invite emails) keeps the cautious mark: it may change or remove what is
 * already there.
 */
export function toolAnnotations(name: string): ToolAnnotations {
  const title = TOOL_TITLES[name];
  const openWorldHint = OPEN_WORLD_TOOLS.has(name);
  if (READ_ONLY_TOOLS.has(name)) {
    return { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint };
  }
  return {
    title,
    readOnlyHint: false,
    destructiveHint: !ADDITIVE_TOOLS.has(name),
    idempotentHint: IDEMPOTENT_WRITE_TOOLS.has(name),
    openWorldHint,
  };
}

/**
 * What a tool needs from the caller on the hosted endpoint: an OAuth token
 * with the one scope this server has. ChatGPT reads it per tool.
 */
export const HOSTED_SECURITY_SCHEMES = [{ type: "oauth2", scopes: ["mcp"] }] as const;

// ---------------------------------------------------------------------------
// HTTP helper
// ---------------------------------------------------------------------------

async function apiRequest<T = unknown>(
  config: RefgrowConfig,
  method: string,
  path: string,
  body?: Record<string, unknown>,
  query?: Record<string, string | number | boolean | undefined>
): Promise<ApiResponse<T>> {
  const url = new URL(`/api/v1${path}`, config.baseUrl);

  if (query) {
    for (const [key, val] of Object.entries(query)) {
      if (val !== undefined && val !== null) {
        url.searchParams.set(key, String(val));
      }
    }
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.apiKey}`,
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-Refgrow-Client": config.hosted ? "mcp-hosted" : "mcp-local",
  };

  const fetchOptions: RequestInit = { method, headers };
  if (body && (method === "POST" || method === "PUT" || method === "PATCH")) {
    fetchOptions.body = JSON.stringify(body);
  }

  const response = await fetch(url.toString(), fetchOptions);

  // Handle 204 No Content (e.g. DELETE)
  if (response.status === 204) {
    return { success: true } as ApiResponse<T>;
  }

  const data = (await response.json()) as ApiResponse<T>;

  if (!response.ok) {
    throw new Error(
      data.error || `API request failed with status ${response.status}`
    );
  }

  return data;
}

// ---------------------------------------------------------------------------
// Helper to format tool output
// ---------------------------------------------------------------------------

function textResult(data: unknown) {
  return {
    content: [
      { type: "text" as const, text: JSON.stringify(data, null, 2) },
    ],
  };
}

function errorResult(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    content: [{ type: "text" as const, text: `Error: ${message}` }],
    isError: true,
  };
}

// ---------------------------------------------------------------------------
// Register all tools on the MCP server
// ---------------------------------------------------------------------------

export function registerTools(mcpServer: McpServer, config: RefgrowConfig): void {
  // Every tool below is registered through this, so each one carries its
  // title and annotations without repeating them at each call site.
  const server = {
    tool<Args extends ZodRawShape>(name: string, description: string, shape: Args, handler: ToolCallback<Args>) {
      return mcpServer.registerTool(
        name,
        {
          title: TOOL_TITLES[name],
          description,
          inputSchema: shape,
          annotations: toolAnnotations(name),
          ...(config.hosted ? { _meta: { securitySchemes: HOSTED_SECURITY_SCHEMES.map((scheme) => ({ ...scheme, scopes: [...scheme.scopes] })) } } : {}),
        },
        handler
      );
    },
  };

  // -----------------------------------------------------------------------
  // The shared growth manifest is also used to generate OpenAPI and CLI options.
  for (const op of growthOperations) {
    const shape: ZodRawShape = {};
    for (const [key, field] of Object.entries(op.fields)) {
      let schema: z.ZodTypeAny = field.bool
        ? (key === "confirm" ? z.literal(true) : z.boolean())
        : field.values ? z.enum(field.values as [string, ...string[]])
        : z.string().min(1).max(field.max!);
      schema = schema.describe(field.label);
      shape[key] = field.required ? schema : schema.optional();
    }
    server.tool(op.tool, op.description, shape, async (args) => {
      try {
        const path = "/growth/" + op.slug;
        const input = Object.fromEntries(Object.keys(op.fields).filter(key => args[key] !== undefined).map(key => [key, args[key]]));
        if(op.slug==="migration-check"&&!config.hosted){
          if(input.confirm!==true)return errorResult("Confirm local processing first.");
          return textResult({success:true,data:migrationDiagnostics(input)});
        }
        const response = op.method === "GET"
          ? await apiRequest(config, "GET", path, undefined, input)
          : await apiRequest(config, "POST", path, input);
        if (op.slug === "card") {
          const image = response.data as { mimeType: string; base64: string };
          if (image?.mimeType !== "image/png" || typeof image.base64 !== "string") return errorResult("No PNG returned.");
          return { content: [{ type: "image" as const, mimeType: "image/png", data: image.base64 }] };
        }
        return textResult(response);
      } catch (err) {
        return errorResult(err);
      }
    });
  }

  // 1. list_affiliates
  // -----------------------------------------------------------------------
  server.tool(
    "get_program_identity",
    "Show the connected program and plan without the owner's email.",
    {},
    async () => {
      try {
        const response = await apiRequest(config, "GET", "/me");
        return textResult({success: true, data: programIdentity(response.data)});
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.tool(
    "list_outgoing_webhooks",
    "List destination hosts, events and delivery health. Credentials and URL paths are omitted.",
    {},
    async () => {
      try {
        const response = await apiRequest(config, "GET", "/outgoing-webhooks");
        return textResult({success: true, data: webhookReport(response.data)});
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.tool(
    "get_test_mode_status",
    "Read provider test sessions, expiration times and recent outcomes without event payloads.",
    {},
    async () => {
      try {
        const response = await apiRequest(config, "GET", "/test-mode");
        return textResult({success: true, data: testReport(response.data)});
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.tool(
    "get_stripe_customer_referral",
    "Look up a Stripe customer in the connected program. An unavailable lookup returns an error.",
    { customer: z.string().regex(customerId).describe("Stripe customer ID (cus_...)") },
    async ({customer}) => {
      try {
        const identity = await apiRequest(config, "GET", "/me");
        const response = await apiRequest(config, "GET", referralPath(identity.data, customer));
        return textResult(referralResult(response));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.tool(
    "list_affiliates",
    "List all affiliates in your Refgrow project with their stats (clicks, signups, purchases, earnings). Supports filtering by status and pagination.",
    {
      status: z
        .enum(["active", "inactive"])
        .optional()
        .describe("Filter by affiliate status"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(500)
        .optional()
        .describe("Number of results to return (default 100, max 500)"),
      offset: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("Pagination offset (default 0)"),
    },
    async ({ status, limit, offset }) => {
      try {
        const data = await apiRequest(config, "GET", "/affiliates", undefined, {
          status,
          limit,
          offset,
        });
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 2. get_affiliate_details
  // -----------------------------------------------------------------------
  server.tool(
    "get_affiliate_details",
    "Get detailed information about a specific affiliate by their email address, including click count, signups, purchases, and earnings.",
    {
      email: z.string().email().describe("The affiliate's email address"),
    },
    async ({ email }) => {
      try {
        const encoded = encodeURIComponent(email);
        const data = await apiRequest(
          config,
          "GET",
          `/affiliates/${encoded}`
        );
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 3. create_affiliate
  // -----------------------------------------------------------------------
  server.tool(
    "create_affiliate",
    "Create a new affiliate in your Refgrow project. An affiliate receives a unique referral code and can start referring customers. If the program's AI partner manager is on, the new partner later gets one starter email with their link, so confirm the address with the owner first.",
    {
      email: z.string().email().describe("Email address for the new affiliate"),
      referral_code: z
        .string()
        .optional()
        .describe(
          "Custom referral code (auto-generated if not provided)"
        ),
      partner_slug: z
        .string()
        .optional()
        .describe("Partner slug for URL tracking"),
    },
    async ({ email, referral_code, partner_slug }) => {
      try {
        const body: Record<string, unknown> = { email };
        if (referral_code) body.referral_code = referral_code;
        if (partner_slug) body.partner_slug = partner_slug;

        const data = await apiRequest(config, "POST", "/affiliates", body);
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 4. update_affiliate
  // -----------------------------------------------------------------------
  server.tool(
    "update_affiliate",
    "Update an existing affiliate's details such as email, referral code, status, or partner slug. With auto-coupons on, a new referral code also gets a new promotion code in the program's Stripe account.",
    {
      email: z
        .string()
        .email()
        .describe("Current email of the affiliate to update"),
      new_email: z
        .string()
        .email()
        .optional()
        .describe("New email address"),
      referral_code: z.string().optional().describe("New referral code"),
      status: z
        .enum(["active", "inactive"])
        .optional()
        .describe("New status"),
      partner_slug: z.string().optional().describe("New partner slug"),
    },
    async ({ email, new_email, referral_code, status, partner_slug }) => {
      try {
        const body: Record<string, unknown> = {};
        if (new_email !== undefined) body.email = new_email;
        if (referral_code !== undefined) body.referral_code = referral_code;
        if (status !== undefined) body.status = status;
        if (partner_slug !== undefined) body.partner_slug = partner_slug;

        const encoded = encodeURIComponent(email);
        const data = await apiRequest(
          config,
          "PUT",
          `/affiliates/${encoded}`,
          body
        );
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 5. delete_affiliate
  // -----------------------------------------------------------------------
  server.tool(
    "delete_affiliate",
    "Delete an affiliate from your project for good. This also deletes their referred customers, clicks, conversions, recorded payouts and own commission rate, and deletes their coupons in the program's Stripe account. It cannot be undone, so confirm with the owner first.",
    {
      email: z
        .string()
        .email()
        .describe("Email of the affiliate to delete"),
    },
    async ({ email }) => {
      try {
        const encoded = encodeURIComponent(email);
        const data = await apiRequest(
          config,
          "DELETE",
          `/affiliates/${encoded}`
        );
        return textResult({ success: true, message: `Affiliate ${email} deleted.` });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 6. list_referrals
  // -----------------------------------------------------------------------
  server.tool(
    "list_referrals",
    "List referred users (signups tracked through affiliate links). Filter by affiliate or conversion status. Shows which affiliate referred each user.",
    {
      affiliate_id: z
        .number()
        .int()
        .optional()
        .describe("Filter by affiliate ID"),
      status: z
        .enum(["pending", "converted", "direct", "direct_signup"])
        .optional()
        .describe("Filter by conversion status"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(500)
        .optional()
        .describe("Number of results (default 20)"),
      offset: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("Pagination offset"),
    },
    async ({ affiliate_id, status, limit, offset }) => {
      try {
        const data = await apiRequest(config, "GET", "/referrals", undefined, {
          affiliate_id,
          status,
          limit,
          offset,
        });
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 7. get_referral_details
  // -----------------------------------------------------------------------
  server.tool(
    "get_referral_details",
    "Get details for a specific referred user by their email address.",
    {
      email: z
        .string()
        .email()
        .describe("Email of the referred user"),
    },
    async ({ email }) => {
      try {
        const encoded = encodeURIComponent(email);
        const data = await apiRequest(
          config,
          "GET",
          `/referrals/${encoded}`
        );
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 8. create_referral
  // -----------------------------------------------------------------------
  server.tool(
    "create_referral",
    "Manually create a referred user record, optionally linking them to a specific affiliate. Fires the referral.created webhook if the program has one.",
    {
      email: z
        .string()
        .email()
        .describe("Email of the referred user"),
      affiliate_id: z
        .number()
        .int().positive().max(2147483647)
        .optional()
        .describe("ID of the referring affiliate"),
      status: z
        .enum(["pending", "converted", "direct", "direct_signup"])
        .optional()
        .describe("Conversion status (default: pending)"),
    },
    async ({ email, affiliate_id, status }) => {
      try {
        const body: Record<string, unknown> = { email };
        if (affiliate_id !== undefined) body.affiliate_id = affiliate_id;
        if (status !== undefined) body.status = status;

        const data = await apiRequest(config, "POST", "/referrals", body);
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 9. list_conversions
  // -----------------------------------------------------------------------
  server.tool(
    "list_conversions",
    "List conversions (signups and purchases) tracked in your affiliate program. Filter by type, affiliate, date range, or paid status.",
    {
      type: z
        .enum(["signup", "purchase"])
        .optional()
        .describe("Filter by conversion type"),
      affiliate_id: z
        .number()
        .int()
        .optional()
        .describe("Filter by affiliate ID"),
      paid: z
        .boolean()
        .optional()
        .describe("Filter by paid status (true = paid out, false = pending)"),
      from: z
        .string()
        .optional()
        .describe("Start date filter (ISO 8601, e.g. 2025-01-01)"),
      to: z
        .string()
        .optional()
        .describe("End date filter (ISO 8601, e.g. 2025-12-31)"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(500)
        .optional()
        .describe("Number of results (default 50)"),
      offset: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("Pagination offset"),
    },
    async ({ type, affiliate_id, paid, from, to, limit, offset }) => {
      try {
        const query: Record<string, string | number | boolean | undefined> = {
          type,
          affiliate_id,
          from,
          to,
          limit,
          offset,
        };
        if (paid !== undefined) query.paid = String(paid);
        const data = await apiRequest(
          config,
          "GET",
          "/conversions",
          undefined,
          query
        );
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 10. get_conversion
  // -----------------------------------------------------------------------
  server.tool(
    "get_conversion",
    "Get details for a specific conversion by its ID.",
    {
      id: z.number().int().describe("Conversion ID"),
    },
    async ({ id }) => {
      try {
        const data = await apiRequest(config, "GET", `/conversions/${id}`);
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 11. create_conversion
  // -----------------------------------------------------------------------
  server.tool(
    "create_conversion",
    "Manually create a conversion (signup or purchase). For purchases, the commission is auto-calculated from project settings if value is not provided. You can identify the affiliate by ID or referral code. A partner's first commission can send them one milestone email from the program.",
    {
      type: z
        .enum(["signup", "purchase"])
        .describe("Conversion type: signup or purchase"),
      value: z
        .number()
        .optional()
        .describe(
          "Commission value (auto-calculated from project settings if omitted)"
        ),
      base_value: z
        .number()
        .optional()
        .describe("Original transaction amount before commission"),
      affiliate_id: z
        .number()
        .int()
        .optional()
        .describe("ID of the referring affiliate"),
      referral_code: z
        .string()
        .optional()
        .describe(
          "Referral code to look up the affiliate (used if affiliate_id is not provided)"
        ),
      referred_user_id: z
        .number()
        .int()
        .optional()
        .describe("ID of the referred user"),
      email: z
        .string()
        .email()
        .optional()
        .describe("Email of the customer (for webhook payloads)"),
      paid: z
        .boolean()
        .optional()
        .describe("Whether the commission has been paid out (default false)"),
      reference: z
        .string()
        .optional()
        .describe("External reference ID (e.g. invoice number)"),
      coupon_code_used: z
        .string()
        .optional()
        .describe("Coupon code used in this conversion"),
      base_value_currency: z
        .string()
        .optional()
        .describe("Currency of the base value (e.g. USD, EUR)"),
    },
    async (params) => {
      try {
        const body: Record<string, unknown> = { type: params.type };
        const optionalFields = [
          "value",
          "base_value",
          "affiliate_id",
          "referral_code",
          "referred_user_id",
          "email",
          "paid",
          "reference",
          "coupon_code_used",
          "base_value_currency",
        ] as const;

        for (const field of optionalFields) {
          if (params[field] !== undefined) {
            body[field] = params[field];
          }
        }

        const data = await apiRequest(config, "POST", "/conversions", body);
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 12. update_conversion
  // -----------------------------------------------------------------------
  server.tool(
    "update_conversion",
    "Update a conversion's details. Commonly used to mark a conversion as paid or update its value. The partner's balance follows the change, and the program's conversion webhooks fire.",
    {
      id: z.number().int().describe("Conversion ID to update"),
      value: z.number().optional().describe("New commission value"),
      base_value: z
        .number()
        .optional()
        .describe("New base transaction value"),
      type: z
        .enum(["signup", "purchase"])
        .optional()
        .describe("New conversion type"),
      paid: z
        .boolean()
        .optional()
        .describe("Mark as paid (true) or unpaid (false)"),
      reference: z.string().optional().describe("New reference ID"),
      coupon_code_used: z
        .string()
        .optional()
        .describe("New coupon code"),
      base_value_currency: z
        .string()
        .optional()
        .describe("New currency code"),
    },
    async ({ id, ...fields }) => {
      try {
        const body: Record<string, unknown> = {};
        for (const [key, val] of Object.entries(fields)) {
          if (val !== undefined) body[key] = val;
        }
        const data = await apiRequest(
          config,
          "PUT",
          `/conversions/${id}`,
          body
        );
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 13. delete_conversion
  // -----------------------------------------------------------------------
  server.tool(
    "delete_conversion",
    "Delete a conversion record by its ID. An unpaid active commission also leaves the partner's balance. It cannot be undone.",
    {
      id: z.number().int().describe("Conversion ID to delete"),
    },
    async ({ id }) => {
      try {
        await apiRequest(config, "DELETE", `/conversions/${id}`);
        return textResult({ success: true, message: `Conversion ${id} deleted.` });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 14. list_coupons
  // -----------------------------------------------------------------------
  server.tool(
    "list_coupons",
    "List coupon codes associated with affiliates in your project. Filter by status, affiliate, or coupon code search.",
    {
      status: z
        .enum(["active", "inactive"])
        .optional()
        .describe("Filter by coupon status"),
      affiliate_id: z
        .number()
        .int()
        .optional()
        .describe("Filter by affiliate ID"),
      coupon_code: z
        .string()
        .optional()
        .describe("Search by coupon code (partial match)"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(500)
        .optional()
        .describe("Number of results (default 50)"),
      offset: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("Pagination offset"),
    },
    async ({ status, affiliate_id, coupon_code, limit, offset }) => {
      try {
        const data = await apiRequest(config, "GET", "/coupons", undefined, {
          status,
          affiliate_id,
          coupon_code,
          limit,
          offset,
        });
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 15. get_coupon
  // -----------------------------------------------------------------------
  server.tool(
    "get_coupon",
    "Get details for a specific coupon by its ID.",
    {
      id: z.number().int().describe("Coupon ID"),
    },
    async ({ id }) => {
      try {
        const data = await apiRequest(config, "GET", `/coupons/${id}`);
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 16. create_coupon
  // -----------------------------------------------------------------------
  server.tool(
    "create_coupon",
    "Create a new coupon code linked to an affiliate. Optionally tie it to a Stripe coupon ID or LemonSqueezy discount code for automatic attribution.",
    {
      affiliate_id: z
        .number()
        .int()
        .describe("ID of the affiliate to link this coupon to"),
      coupon_code: z
        .string()
        .min(3)
        .describe(
          "Coupon code (min 3 chars, alphanumeric with hyphens/underscores)"
        ),
      stripe_coupon_id: z
        .string()
        .optional()
        .describe("Stripe coupon ID for automatic attribution"),
      lemonsqueezy_discount_code: z
        .string()
        .optional()
        .describe("LemonSqueezy discount code"),
      status: z
        .enum(["active", "inactive"])
        .optional()
        .describe("Coupon status (default: active)"),
    },
    async ({
      affiliate_id,
      coupon_code,
      stripe_coupon_id,
      lemonsqueezy_discount_code,
      status,
    }) => {
      try {
        const body: Record<string, unknown> = { affiliate_id, coupon_code };
        if (stripe_coupon_id) body.stripe_coupon_id = stripe_coupon_id;
        if (lemonsqueezy_discount_code)
          body.lemonsqueezy_discount_code = lemonsqueezy_discount_code;
        if (status) body.status = status;

        const data = await apiRequest(config, "POST", "/coupons", body);
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 17. update_coupon
  // -----------------------------------------------------------------------
  server.tool(
    "update_coupon",
    "Update an existing coupon's code, linked affiliate, payment provider IDs, or status.",
    {
      id: z.number().int().describe("Coupon ID to update"),
      affiliate_id: z
        .number()
        .int()
        .optional()
        .describe("New affiliate ID"),
      coupon_code: z
        .string()
        .min(3)
        .optional()
        .describe("New coupon code"),
      stripe_coupon_id: z
        .string()
        .optional()
        .describe("New Stripe coupon ID"),
      lemonsqueezy_discount_code: z
        .string()
        .optional()
        .describe("New LemonSqueezy discount code"),
      status: z
        .enum(["active", "inactive"])
        .optional()
        .describe("New status"),
    },
    async ({ id, ...fields }) => {
      try {
        const body: Record<string, unknown> = {};
        for (const [key, val] of Object.entries(fields)) {
          if (val !== undefined) body[key] = val;
        }
        const data = await apiRequest(
          config,
          "PUT",
          `/coupons/${id}`,
          body
        );
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 18. delete_coupon
  // -----------------------------------------------------------------------
  server.tool(
    "delete_coupon",
    "Delete a coupon by its ID. If linked to a Stripe coupon, it will also be deleted from Stripe.",
    {
      id: z.number().int().describe("Coupon ID to delete"),
    },
    async ({ id }) => {
      try {
        await apiRequest(config, "DELETE", `/coupons/${id}`);
        return textResult({ success: true, message: `Coupon ${id} deleted.` });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 19. get_project_stats
  // -----------------------------------------------------------------------
  server.tool(
    "get_project_stats",
    "Get program totals for a period: clicks, referrals, signups, purchases, revenue, commissions, new and earning affiliates, plus lifetime unpaid and paid-out figures. When mixed_currency is true, some total in the response adds up more than one currency: read the matching by_currency breakdown and never quote the aggregate as a single figure. lifetime.paid_out has no currency recorded at all and cannot be split.",
    {
      from: z
        .string()
        .optional()
        .describe("Start of the period (ISO 8601, default 30 days ago)"),
      to: z
        .string()
        .optional()
        .describe("End of the period (ISO 8601, default now)"),
    },
    async ({ from, to }) => {
      try {
        const data = await apiRequest(config, "GET", "/stats", undefined, {
          from,
          to,
        });
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 20. get_top_affiliates
  // -----------------------------------------------------------------------
  server.tool(
    "get_top_affiliates",
    "Get the best performing affiliates, ranked by lifetime earnings by default. Sort by unpaid balance, purchases or clicks instead when you need a payout list or a traffic ranking.",
    {
      sort_by: z
        .enum(["earnings", "unpaid", "purchases", "clicks"])
        .optional()
        .describe("Ranking metric (default earnings)"),
      status: z
        .enum(["active", "inactive"])
        .optional()
        .describe("Only rank affiliates with this status"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .describe("How many affiliates to return (default 10, max 100)"),
    },
    async ({ sort_by, status, limit }) => {
      try {
        const data = await apiRequest(config, "GET", "/affiliates", undefined, {
          sort: sort_by || "earnings",
          status,
          limit: limit ?? 10,
        });
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 21. list_payouts
  // -----------------------------------------------------------------------
  server.tool(
    "list_payouts",
    "List payouts already recorded against the program, newest first, optionally for a single affiliate. Use get_top_affiliates with sort_by 'unpaid' to find who is still owed money; this tool shows what has been paid.",
    {
      affiliate_id: z
        .number()
        .int()
        .optional()
        .describe("Only payouts for this affiliate"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(200)
        .optional()
        .describe("Number of results to return (default 50, max 200)"),
      offset: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("Pagination offset (default 0)"),
    },
    async ({ affiliate_id, limit, offset }) => {
      try {
        const data = await apiRequest(config, "GET", "/payouts", undefined, {
          affiliate_id,
          limit,
          offset,
        });
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  const approvalFields = {
    token: z.string().min(1).max(143).optional().describe("Private review token from the preview. Expires after 15 minutes."),
    confirm: z.literal(true).optional().describe("Only after the owner has approved this exact preview."),
  };
  const approvalHelp = " First call without token or confirm for a preview. Show the impact and get explicit approval. Repeat with the same fields, token and confirm=true. Reuse that token on retry.";

  // 22. create_payout
  // -----------------------------------------------------------------------
  server.tool(
    "create_payout",
    "Record a payment already made for whole active sales commissions, oldest first. Use Payouts for mixed balances. This moves money in the program's books: it files the payment, subtracts the amount from the affiliate's unpaid balance and settles the conversions it covers. It does not send any money. Confirm the affiliate and the amount with the operator before applying it." + approvalHelp,
    {
      ...approvalFields,
      affiliate_id: z
        .number()
        .int()
        .optional()
        .describe("Affiliate being paid (give this or affiliate_email)"),
      affiliate_email: z
        .string()
        .email()
        .optional()
        .describe("Affiliate being paid, by email (give this or affiliate_id)"),
      amount: z
        .number()
        .positive()
        .describe("Amount paid, in the program's currency"),
      method: z
        .enum(["manual", "paypal", "wise", "bank", "crypto", "other"])
        .optional()
        .describe("How it was paid (default manual)"),
      payment_date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .describe("UTC date already paid, YYYY-MM-DD"),
      recipient: z
        .string()
        .max(240)
        .optional()
        .describe("Optional last four characters only. Do not send bank details."),
    },
    async (args) => {
      try {
        return textResult(await apiRequest(config, "POST", "/program/changes", { ...args, action: "payout" }));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 23. get_integration_status
  // -----------------------------------------------------------------------
  server.tool(
    "get_integration_status",
    "Check how far the program's integration has got before telling the user it works: payment provider stage and last event, last referral click, last sale, the setup checklist with next_step, the tracking snippet to install, and test mode results (test_mode.recent_events). Call it first when asked to integrate Refgrow into a codebase, and again after every change you make.",
    {},
    async () => {
      try {
        const data = await apiRequest(config, "GET", "/integration-status");
        return textResult(data);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  const approval = {confirm:z.literal(true).optional(),token:z.string().min(1).optional()};
  const memberId=z.number().int().positive().max(2147483647);
  const grants={preset:z.enum(["analyst","support","full"]).optional(),sections:z.string().min(1).max(512).optional().describe("Exact comma-separated section keys or none. Omitted sections are denied.")};
  const approvalNote=" Show the owner the exact target, program, impact and changes. Require explicit approval before repeating identical arguments with confirm=true and the private token within 15 minutes.";
  server.tool(
    "list_team",
    "Show members and access presets. Only owners can see pending invitations.",
    {},
    async ()=>{
      try{
        return textResult(await apiRequest(config,"GET","/team"));
      }catch(err){return errorResult(err);}
    }
  );
  server.tool(
    "get_team_access",
    "Show my section permissions, or as owner check one member by user ID.",
    {user_id:memberId.optional()},
    async ({user_id})=>{
      try{
        return textResult(await apiRequest(config,"GET","/team",undefined,{user_id:user_id??"me"}));
      }catch(err){return errorResult(err);}
    }
  );
  server.tool(
    "invite_team_member",
    "Preview one real invitation email. Choose a preset or sections. Show the recipient, subject, message and access. Never retry with a new token when delivery is uncertain."+approvalNote,
    {email:z.string().email(),...grants,...approval},
    async ({email,preset,sections,confirm,token})=>{
      try{
        if((confirm===true)!==(token!==undefined))throw Error("Use confirm and token together after approval.");
        if((preset===undefined)===(sections===undefined))throw Error("Choose one preset or section list.");
        return textResult(await apiRequest(config,"POST","/program/changes",{action:"team-invite",email,preset,sections,confirm,token}));
      }catch(err){return errorResult(err);}
    }
  );
  server.tool(
    "set_team_permissions",
    "Preview replacing all section permissions by user ID. Choose one preset or section list. Show gains and losses."+approvalNote,
    {user_id:memberId,...grants,...approval},
    async ({user_id,preset,sections,confirm,token})=>{
      try{
        if((confirm===true)!==(token!==undefined))throw Error("Use confirm and token together after approval.");
        if((preset===undefined)===(sections===undefined))throw Error("Choose one preset or section list.");
        return textResult(await apiRequest(config,"POST","/program/changes",{action:"team-permissions",user_id,preset,sections,confirm,token}));
      }catch(err){return errorResult(err);}
    }
  );
  server.tool(
    "remove_team_member",
    "Review removing one member and revoking their API keys for this program. The owner is protected."+approvalNote,
    {user_id:memberId,...approval},
    async ({user_id,confirm,token})=>{
      try{
        if((confirm===true)!==(token!==undefined))throw Error("Use confirm and token together after approval.");
        return textResult(await apiRequest(config,"POST","/program/changes",{action:"team-remove",user_id,confirm,token}));
      }catch(err){return errorResult(err);}
    }
  );
  server.tool(
    "cancel_team_invitation",
    "Review cancelling one pending invitation by invitation ID. The link will stop working."+approvalNote,
    {invitation_id:memberId,...approval},
    async ({invitation_id,confirm,token})=>{
      try{
        if((confirm===true)!==(token!==undefined))throw Error("Use confirm and token together after approval.");
        return textResult(await apiRequest(config,"POST","/program/changes",{action:"team-cancel",invitation_id,confirm,token}));
      }catch(err){return errorResult(err);}
    }
  );
  const webhookId = z.number().int().positive().max(2147483647);
  const destination = z.string().url().max(500).refine(raw=>{
    if(!URL.canParse(raw))return false;
    const u=new URL(raw);
    return u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash;
  },"Use a public HTTPS URL. Enter private URLs only in Settings.");
  const instructions=" Show the program, destination host, fingerprint, events and impact. Use public URLs only. After explicit approval repeat the identical operation with confirm=true and the private token within 15 minutes.";
  server.tool(
    "start_test_mode",
    "Preview a 14-day Stripe test listener. Have the owner complete it privately at https://refgrow.com/integration#stripe-test or with the returned CLI instructions. Never request or transmit signing secrets. Verify activation with get_test_mode_status.",
    {},
    async ({})=>{
      try{
        return textResult(await apiRequest(config,"POST","/test-mode",{action:"test-start"}));
      }catch(err){return errorResult(err);}
    }
  );
  server.tool(
    "stop_test_mode",
    "Preview stopping Stripe test mode. After explicit approval repeat with confirm=true and the private token within 15 minutes.",
    {...approval},
    async ({confirm,token})=>{
      try{
        if((confirm===true)!==(token!==undefined)) throw Error("Use confirm and token together after approval.");
        return textResult(await apiRequest(config,"POST","/test-mode",{action:"test-stop",confirm,token}));
      }catch(err){return errorResult(err);}
    }
  );
  server.tool(
    "create_outgoing_webhook",
    "Review one subscription with comma-separated events. Refgrow generates a signing secret that the tool cannot display. For signature verification have the owner confirm via CLI with --secret-stdin or use Settings."+instructions,
    {url:destination,events:z.string().min(1),...approval},
    async ({url,events,confirm,token})=>{
      try{
        if((confirm===true)!==(token!==undefined)) throw Error("Use confirm and token together after approval.");
        return textResult(await apiRequest(config,"POST","/program/changes",{action:"webhook-create",url,events,confirm,token}));
      }catch(err){return errorResult(err);}
    }
  );
  server.tool(
    "update_outgoing_webhook",
    "Review a new URL, comma-separated event list or pause/resume a destination."+instructions,
    {webhook_id:webhookId,url:destination.optional(),events:z.string().optional(),is_active:z.boolean().optional(),...approval},
    async ({webhook_id,url,events,is_active,confirm,token})=>{
      try{
        if((confirm===true)!==(token!==undefined)) throw Error("Use confirm and token together after approval.");
        return textResult(await apiRequest(config,"POST","/program/changes",{action:"webhook-update",webhook_id,url,events,is_active,confirm,token}));
      }catch(err){return errorResult(err);}
    }
  );
  server.tool(
    "delete_outgoing_webhook",
    "Review permanently deleting one webhook and stopping its deliveries."+instructions,
    {webhook_id:webhookId,...approval},
    async ({webhook_id,confirm,token})=>{
      try{
        if((confirm===true)!==(token!==undefined)) throw Error("Use confirm and token together after approval.");
        return textResult(await apiRequest(config,"POST","/program/changes",{action:"webhook-delete",webhook_id,confirm,token}));
      }catch(err){return errorResult(err);}
    }
  );
  // 26. get_setup_status
  // -----------------------------------------------------------------------
  server.tool(
    "get_setup_status",
    "Where the program stands on the way to its first partner sale: payment provider connected, tracking script seen, referral widget seen in the app, customers invited, partners, partner sales. Returns next_step with what to do. Call it first when asked to set up Refgrow, and again after each change.",
    {},
    async () => {
      try {
        return textResult(await apiRequest(config, "GET", "/setup-status"));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 27. get_snippets
  // -----------------------------------------------------------------------
  server.tool(
    "get_snippets",
    "The tracking script and the referral widget for this program as ready code for a framework: where each goes and what to paste. The script goes in the root layout; the widget on the signed-in account or settings page with the user's email.",
    {
      framework: z
        .enum(["nextjs-app", "nextjs-pages", "react", "vue", "nuxt", "sveltekit", "html"])
        .optional()
        .describe("The app's framework. Omit to get all of them."),
    },
    async ({ framework }) => {
      try {
        return textResult(await apiRequest(config, "GET", "/snippets", undefined, { framework }));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 28. connect_provider_instructions
  // -----------------------------------------------------------------------
  server.tool(
    "connect_provider_instructions",
    "How the owner connects their payment provider (Stripe, Paddle, Lemon Squeezy, Polar, Dodo Payments, Creem): the key page, the permissions, the steps in the Refgrow dashboard, this program's webhook URL and whether it is already connected. Walk the owner through it; never ask for, store or commit their live keys.",
    {
      provider: z
        .enum(["stripe", "paddle", "lemonsqueezy", "polar", "dodo", "creem"])
        .optional()
        .describe("Provider to explain. Omit for all of them."),
    },
    async ({ provider }) => {
      try {
        return textResult(await apiRequest(config, "GET", "/provider-instructions", undefined, { provider }));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 29. list_customers_to_invite (read only)
  // -----------------------------------------------------------------------
  server.tool(
    "list_customers_to_invite",
    "Read only. The program's Stripe customers who could be invited as partners, newest first, with existing partners marked and test or team addresses flagged (suggested: false). Sends nothing. Owners may filter by first_payment or renewal for live Stripe payments in the last 30 days. Keep milestone on invite_customers for revalidation. Other providers have no list: ask the owner for their customer export instead.",
    {
      milestone: z.enum(["first_payment","renewal"]).optional().describe("Up to 20 customers from the latest 100 charges or paid invoices. Check partial for incomplete coverage."),
      limit: z.number().int().min(1).max(500).optional().describe("Most customers to return (default 500)"),
    },
    async ({ limit, milestone }) => {
      try {
        return textResult(await apiRequest(config, "GET", "/customers-to-invite", undefined, { limit, milestone }));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  server.tool(
    "update_referral",
    "Review a customer email, partner or status correction. Show the program, previous and new values and date impact. Past sales and commissions stay unchanged. Set affiliate_id to null only to clear the partner. After explicit approval repeat identical changes within 15 minutes with confirm=true and the private token.",
    {email:z.string().email(),new_email:z.string().email().optional(),affiliate_id:z.number().int().positive().max(2147483647).nullable().optional(),status:z.enum(["pending","converted","direct","direct_signup"]).optional(),confirm:z.literal(true).optional(),token:z.string().optional()},
    async ({email,new_email,affiliate_id,status,confirm,token})=>{
      try{
        if ((confirm===true)!==(token!==undefined)) throw Error("Use confirm and token together after approval.");
        if (affiliate_id===undefined && new_email===undefined && status===undefined)throw Error("Choose at least one change.");
        return textResult(await apiRequest(config,"POST","/program/changes",{action:"referral-update",email,new_email,affiliate_id,status,confirm,token}));
      }catch(err){return errorResult(err);}
    }
  );
  // Only delete an explicitly reviewed customer with no financial history.
  server.tool(
    "delete_referral",
    "Preview removing one referred customer. Show the program, customer email and signup count. Linked sales, commission history or distribution matches block removal. Only after explicit approval repeat with the identical address, confirm=true and the private token within 15 minutes. Removal cannot be undone.",
    {email:z.string().email(),confirm:z.literal(true).optional(),token:z.string().optional()},
    async ({email,confirm,token})=>{
      try{
        if ((confirm===true)!==(token!==undefined)) throw Error("Use confirm and token together after approval.");
        return textResult(await apiRequest(config,"POST","/program/changes",{action:"referral-delete",email,confirm,token}));
      }catch(err){return errorResult(err);}
    }
  );
  // 30. invite_customers
  // -----------------------------------------------------------------------
  server.tool(
    "invite_customers",
    "Verify up to 200 customers with the payment provider. Show every eligible recipient and message to the owner. After explicit approval only, repeat identical inputs with confirm=true and the private token from data.token within 15 minutes. This creates partner accounts and sends real emails. Reuse that request for uncertain results. Never automatically resend.",
    {
      milestone: z.enum(["first_payment","renewal"]).optional().describe("Repeat the selected Stripe milestone on preview and confirmation to recheck eligibility."),
      customers: z
        .array(z.object({ email: z.string().email(), name: z.string().max(255).optional() }))
        .min(1)
        .max(200)
        .describe("Customers to invite, at most 200 per call"),
      provider: z
        .enum(["stripe", "paddle", "lemonsqueezy", "polar", "dodo", "creem"])
        .optional()
        .describe("Which provider these customers belong to (default: the first connected, Stripe first)"),
      template: z.object({ subject:z.string(), body:z.string(), owner_name:z.string().optional() }).optional(),
      token: z.string().min(1).optional().describe("Private data.token from the approved review"),
      confirm: z.boolean().optional().describe("Only true after approval of every message and recipient"),
    },
    async ({ customers, provider, template, token, confirm, milestone }) => {
      try {
        if ((confirm===true)!==(token!==undefined)) throw Error("Provide confirm=true and the review token together after approval.");
        return textResult(await apiRequest(config, "POST", "/invite-customers", { customers, provider, template, token, milestone, confirm: confirm === true }));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // Program settings. These write the same settings as the dashboard and
  // need the API key's user to have that section (Settings, Partners or
  // Payouts) on the program.
  // -----------------------------------------------------------------------

  const commissionFields = {
    commission_type: z.enum(["percentage", "fixed"]).optional().describe("percentage: commission_value is a percent of each payment. fixed: an amount per payment, in the program's currency"),
    commission_value: z.number().min(0).optional().describe("The rate, e.g. 40 for 40% (at most 100 for percentage)"),
    recurring_commission_value: z.number().min(0).nullable().optional().describe("A different rate for renewals; null clears it so renewals pay commission_value"),
  };

  // -----------------------------------------------------------------------
  // 31. get_program_settings (read only)
  // -----------------------------------------------------------------------
  server.tool(
    "get_program_settings",
    "Read only. The program's commission terms (rate, renewal rate, how long partners earn), how many partners are on the program rate, have their own rate or kept an earlier rate, and payout settings (payout day and next date, minimum payout, hold period). Call it before changing commission terms.",
    {},
    async () => {
      try {
        return textResult(await apiRequest(config, "GET", "/program"));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 32. update_program_commission
  // -----------------------------------------------------------------------
  server.tool(
    "update_program_commission",
    "Change the program's commission terms. apply_to is required: \"new_partners\" keeps the current terms for every partner already in the program and gives the new terms only to partners who join from now on; \"all\" moves every partner on the program rate (and partners who kept an earlier rate) to the new terms. Partners with their own rate are never changed, and commissions already recorded never change. This changes what partners earn: confirm the new terms and apply_to with the owner before applying them." + approvalHelp,
    {
      ...approvalFields,
      ...commissionFields,
      commission_duration: z.enum(["lifetime", "period", "first_year_recurring"]).optional().describe("lifetime: for as long as the customer pays. period: only for commission_period months. first_year_recurring: first payment at commission_value, renewals at recurring_commission_value"),
      commission_period: z.number().int().min(1).max(120).optional().describe("Months partners earn from a customer, with commission_duration \"period\""),
      apply_to: z.enum(["new_partners", "all"]).describe("Who gets the new terms. new_partners: only partners who join from now on. all: every partner on the program rate"),
    },
    async (args) => {
      try {
        return textResult(await apiRequest(config, "POST", "/program/changes", { ...args, action: "program" }));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 33. set_affiliate_commission
  // -----------------------------------------------------------------------
  server.tool(
    "set_affiliate_commission",
    "Give one partner their own commission rate, which wins over the program rate (and over terms they kept when the program changed). Future commissions only. Confirm the partner and the rate with the owner before applying it." + approvalHelp,
    {
      ...approvalFields,
      email: z.string().email().describe("The partner's email"),
      commission_type: z.enum(["percentage", "fixed"]).describe("percentage or fixed amount per payment"),
      commission_value: z.number().min(0).describe("The partner's rate, e.g. 50 for 50%"),
      recurring_commission_value: z.number().min(0).nullable().optional().describe("Rate after the customer's first year; leave out to pay commission_value on every payment"),
      commission_duration: z.enum(["lifetime", "period"]).optional().describe("lifetime (default) or period"),
      commission_period: z.number().int().min(1).max(120).optional().describe("Months, with commission_duration \"period\""),
    },
    async (args) => {
      try {
        return textResult(await apiRequest(config, "POST", "/program/changes", { ...args, action: "partner" }));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 34. remove_affiliate_commission
  // -----------------------------------------------------------------------
  server.tool(
    "remove_affiliate_commission",
    "Remove a partner's own rate (or the earlier terms they kept) so they earn the current program rate on future commissions. Confirm with the owner before applying it. Use get_affiliate_commission first to see what they earn now." + approvalHelp,
    {
      ...approvalFields,
      email: z.string().email().describe("The partner's email"),
    },
    async (args) => {
      try {
        return textResult(await apiRequest(config, "POST", "/program/changes", { ...args, action: "reset" }));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 35. get_affiliate_commission (read only)
  // -----------------------------------------------------------------------
  server.tool(
    "get_affiliate_commission",
    "Read only. What one partner earns and where it comes from: program_rate, own_rate or kept_earlier_rate (terms kept when the program changed for new partners only), next to the program's terms.",
    {
      email: z.string().email().describe("The partner's email"),
    },
    async ({ email }) => {
      try {
        return textResult(await apiRequest(config, "GET", `/affiliates/${encodeURIComponent(email)}/commission`));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 36. set_payout_day
  // -----------------------------------------------------------------------
  server.tool(
    "set_payout_day",
    "Set the monthly payout day (1 to 28) or turn it off with null. On that day Refgrow lists the partners who are due and emails the owner. It moves no money: the owner pays as before and records it (create_payout). Setting a day makes payouts monthly." + approvalHelp,
    {
      ...approvalFields,
      day: z.number().int().min(1).max(28).nullable().describe("Day of the month, 1 to 28, or null to turn payout day off"),
    },
    async (args) => {
      try {
        return textResult(await apiRequest(config, "POST", "/program/changes", { ...args, action: "payout-day" }));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // -----------------------------------------------------------------------
  // 37. get_due_payouts (read only)
  // -----------------------------------------------------------------------
  server.tool(
    "get_due_payouts",
    "Read only. The latest payout-day list: who was due on the last payout day, how much, and whether a payment has been recorded since (paid, partly_paid, transfer_open, unpaid), plus the next payout date. A payment recorded with create_payout shows here as paid. For balances owed right now use get_top_affiliates with sort_by \"unpaid\".",
    {},
    async () => {
      try {
        return textResult(await apiRequest(config, "GET", "/payouts/due"));
      } catch (err) {
        return errorResult(err);
      }
    }
  );
}
