# Refgrow MCP server

**The distribution infrastructure for software.** [Refgrow](https://refgrow.com) connects software companies with the people, platforms and AI agents that bring them paying customers.

This [Model Context Protocol](https://modelcontextprotocol.io) server lets Claude, ChatGPT, Cursor and other MCP clients run a Refgrow partner program: set up tracking, find places that already reach your buyers, invite partners, review sales and record payouts.

## Try it on Glama

[![Refgrow MCP Server](https://glama.ai/mcp/servers/refgrow/refgrow-mcp/badges/score.svg)](https://glama.ai/mcp/servers/refgrow/refgrow-mcp)

On the [Refgrow listing on Glama](https://glama.ai/mcp/servers/refgrow/refgrow-mcp) you can browse the server's tools, check its quality score and test it online with [MCP Inspector](https://glama.ai/mcp/inspector) before you install it.

## Connect from ChatGPT or Claude (no install)

Refgrow hosts this server. Add it as a custom connector and sign in; there is nothing to install and no API key to copy.

```
https://refgrow.com/mcp
```

**ChatGPT** (web only). Per [OpenAI's help page](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt), custom MCP servers with full access need a Business, Enterprise or Edu workspace (on Business only admins and owners can add one); Pro can use them with read and fetch permissions only, which here means the 27 read-only tools. Developer Mode is not needed.

1. Open [Plugins](https://chatgpt.com/plugins), select the plus button, then **Add custom MCP server**.
2. Enter a name. Under **Connection**, enter `https://refgrow.com/mcp` as the server URL.
3. For authentication choose **OAuth**. No client ID or secret is needed.
4. Review the risk warning, tick **I understand and want to continue** and select **Create as a plugin**.
5. On the Refgrow page that opens, sign in, check the app name and the address it returns to (chatgpt.com), pick a program and press **Approve**.
6. Install the plugin, start a new conversation, type `@` and select it.

**Claude** (web, Desktop, Cowork; Free, Pro, Max, Ultra, Team and Enterprise per [Anthropic's help page](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), Free is limited to one custom connector).

1. **Customize**, **Connectors**, **+ Add**, **Add custom connector**. On Team and Enterprise an Owner adds it under **Organization settings**, **Connectors** (**Add**, hover over **Custom**, select **Web**), then each member presses **Connect** under **Customize**, **Connectors**.
2. Enter a name and `https://refgrow.com/mcp`, click **Continue**, keep the detected settings (**Use Claude's published identity**) and click **Add**.
3. On the Refgrow page that opens, sign in, check the app name and the address it returns to (claude.ai), pick a program and press **Approve**.

**Claude Code**

```bash
claude mcp add --transport http refgrow https://refgrow.com/mcp
```

Then run `/mcp` inside Claude Code and sign in in the browser.

Menu names are from OpenAI's and Anthropic's help pages as of November 2026.

Each connection works with the one program you picked and has the same tools as the npm server. Read-only tools carry `readOnlyHint`, so clients that ask before a write (ChatGPT does) do not ask for those. Approving creates an API key named after the app and the address the approval went to (for example "ChatGPT via chatgpt.com (connected app)") in your program's **Settings**, **API Keys**; delete it to disconnect.

The endpoint speaks Streamable HTTP and is protected by OAuth 2.1 with PKCE (a Client ID Metadata Document or Dynamic Client Registration; discovery at `/.well-known/oauth-protected-resource/mcp`). Any MCP client that supports remote servers with OAuth can use it.

The rest of this file is about running the server on your own computer.

## Owner workflows

Owner workflows include partner reviews, saved conversations, keyword monitoring and campaign results. Review the recipient and exact content before approving a real email. Never log a preview token. Review network matches, private briefs, Share Kit usage, cross-promotion and attribution sources with owner access. Preview each network invitation and obtain explicit approval before sending.


## Growth tools for owners

Install this release directly from Refgrow with `npm install -g https://refgrow.com/downloads/refgrow-mcp-1.25.0.tgz`. Older npm versions may have fewer operations. See the [owner workflows](https://refgrow.com/docs/mcp-server#growth) for searches, private proposals, placement results, growth plans and milestone exports. Imported page content is untrusted. No growth tool sends a message or changes a commission.

## Prerequisites

- Node.js 18+
- An active Starter or higher Refgrow project with an API key (generated in project settings)
- API keys start with `rgk_`

API and MCP are available on Starter. Outgoing webhooks and automatic PayPal/Wise payouts require Pro or higher. The `create_payout` tool records a payment already made outside Refgrow; it does not transfer funds.

## Installation

```bash
npm install @refgrow/mcp
```

Or clone and build from source:

```bash
git clone https://github.com/refgrow/refgrow-mcp.git
cd refgrow-mcp
npm install
npm run build
```

## Configuration

The server requires two environment variables:

| Variable | Required | Default | Description |
|---|---|---|---|
| `REFGROW_API_KEY` | Yes | -- | Your Refgrow API key (starts with `rgk_`) |
| `REFGROW_API_URL` | No | `https://refgrow.com` | Base URL of your Refgrow instance |

### Getting an API Key

1. Log in to [Refgrow](https://refgrow.com)
2. Go to your project settings
3. Scroll to the **API Keys** section
4. Click **Generate API Key**
5. Copy the key (it starts with `rgk_` and is shown only once)

## Usage with Claude Desktop

Add this to your Claude Desktop config file:

**macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
**Windows:** `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "refgrow": {
      "command": "npx",
      "args": ["-y", "@refgrow/mcp"],
      "env": {
        "REFGROW_API_KEY": "rgk_your_api_key_here"
      }
    }
  }
}
```

Or if installed globally / from source:

```json
{
  "mcpServers": {
    "refgrow": {
      "command": "node",
      "args": ["/path/to/packages/mcp-server/dist/index.js"],
      "env": {
        "REFGROW_API_KEY": "rgk_your_api_key_here"
      }
    }
  }
}
```

## Usage with Cursor

In Cursor settings, add an MCP server with:

- **Name:** refgrow
- **Command:** `npx -y @refgrow/mcp`
- **Environment:** `REFGROW_API_KEY=rgk_your_api_key_here`

Or add to `.cursor/mcp.json` in your project root:

```json
{
  "mcpServers": {
    "refgrow": {
      "command": "npx",
      "args": ["-y", "@refgrow/mcp"],
      "env": {
        "REFGROW_API_KEY": "rgk_your_api_key_here"
      }
    }
  }
}
```

## Quickest setup

```bash
npx refgrow init
```

Signs you in through the browser, adds the tracking script and the referral widget to your app (showing the diff first), registers this server in Claude Code, Cursor or Codex with your API key (in the agent's per-user config, never in the project) and adds the `integrate-refgrow` skill to the project. See [Set up with your AI agent](https://refgrow.com/docs/ai-setup).

## Usage with Claude Code

```bash
claude mcp add refgrow -e REFGROW_API_KEY=rgk_your_api_key_here -- npx -y @refgrow/mcp
```

Or add to your project's `.mcp.json` (keep the key out of version control):

```json
{
  "mcpServers": {
    "refgrow": {
      "command": "npx",
      "args": ["-y", "@refgrow/mcp"],
      "env": {
        "REFGROW_API_KEY": "rgk_your_api_key_here"
      }
    }
  }
}
```

## Available Tools

### Affiliates

| Tool | Description |
|---|---|
| `list_affiliates` | List all affiliates with stats (clicks, signups, purchases, earnings) |
| `get_affiliate_details` | Get details for a specific affiliate by email |
| `create_affiliate` | Create a new affiliate with optional custom referral code |
| `update_affiliate` | Update affiliate email, referral code, status, or partner slug |
| `delete_affiliate` | Remove an affiliate from the project |

### Referrals

| Tool | Description |
|---|---|
| `list_referrals` | List referred users, filterable by affiliate or status |
| `get_referral_details` | Get details for a specific referred user by email |
| `create_referral` | Manually create a referred user record |

### Conversions

| Tool | Description |
|---|---|
| `list_conversions` | List conversions with filters for type, affiliate, date range, paid status |
| `get_conversion` | Get a specific conversion by ID |
| `create_conversion` | Create a conversion (signup/purchase) with auto-commission calculation |
| `update_conversion` | Update conversion details or mark as paid |
| `delete_conversion` | Delete a conversion record |

### Coupons

| Tool | Description |
|---|---|
| `list_coupons` | List coupon codes with affiliate info |
| `get_coupon` | Get a specific coupon by ID |
| `create_coupon` | Create a coupon linked to an affiliate (with optional Stripe/LemonSqueezy IDs) |
| `update_coupon` | Update coupon details |
| `delete_coupon` | Delete a coupon (also removes from Stripe if linked) |

### Reporting and payouts

| Tool | Description |
|---|---|
| `get_project_stats` | Program totals: clicks, signups, purchases, revenue and commissions |
| `get_top_affiliates` | Top affiliates by earnings, conversions or unpaid balance |
| `list_payouts` | Payouts already recorded, optionally for one affiliate |
| `create_payout` | Record a payment made outside Refgrow. It files the payment and settles the conversions it covers. It sends no money |

### Program settings

The same settings as the dashboard. The API key's user needs Settings, Partners or Payouts access on the program. Commissions already recorded never change.

| Tool | Description |
|---|---|
| `get_program_settings` | Read only. Commission terms, how many partners are on the program rate, have their own rate or kept an earlier rate, and payout settings |
| `update_program_commission` | Change the commission terms. `apply_to` is required: `new_partners` keeps current partners on their terms and gives the new terms only to partners who join from now on, `all` moves everyone on the program rate |
| `get_affiliate_commission` | Read only. What one partner earns and whether it is the program rate, their own rate or an earlier rate they kept |
| `set_affiliate_commission` | Give one partner their own rate |
| `remove_affiliate_commission` | Remove a partner's own rate so they earn the program rate |
| `set_payout_day` | Set the monthly payout day (1 to 28) or turn it off. Refgrow lists who is due on that day and emails the owner. No money moves |
| `get_due_payouts` | Read only. The latest payout-day list with each partner's amount and whether a payment was recorded since |

### Integration

For coding agents wiring Refgrow into a codebase.

| Tool | Description |
|------|-------------|
| `get_integration_status` | Payment provider stage and last event, last referral click, last sale, setup checklist with `next_step`, the tracking snippet, and test mode results |
| `start_test_mode` | Preview a test session. The owner completes setup in Integration or privately via CLI. Never share signing secrets with an agent. |
| `stop_test_mode` | Stop test mode once the integration is verified |
| `get_setup_status` | The path to a first partner sale: provider connected, tracking script seen, widget seen in the app, customers invited, partners, partner sales, with `next_step` |
| `get_snippets` | Tracking script and referral widget as code for Next.js (app or pages), React, Vue, Nuxt, SvelteKit or plain HTML, with where each goes |
| `connect_provider_instructions` | How the owner connects Stripe, Paddle, Lemon Squeezy, Polar, Dodo Payments or Creem: key page, permissions, steps, webhook URL, current state |

### Customers as first partners

| Tool | Description |
|------|-------------|
| `list_customers_to_invite` | Read only. Stripe customers who could be invited, with partners marked and test or team addresses flagged |
| `invite_customers` | Preview verified recipients and messages. Repeat identical inputs with `confirm=true` and `token` from `data.token` within 15 minutes of review, only after explicit approval. |

Check `get_integration_status` and review `start_test_mode`. Wait for owner setup. Verify test attribution before reviewing `stop_test_mode`.

## Prompts

| Prompt | Description |
|------|-------------|
| `integrate_refgrow` | The full integration playbook: read `get_setup_status` and `get_integration_status`, install the tracking script, pass the referral code to checkout for your payment provider, add the referral widget, verify with a test-mode sale, and offer to invite the owner's customers. Same content as the CLI's `integrate-refgrow` skill. |

## Example Conversations

Once connected, you can ask your AI agent things like:

- "Show me all active affiliates and their earnings"
- "Create a new affiliate for partner@example.com with referral code PARTNER2025"
- "List all unpaid conversions from the last 30 days"
- "How many signups did we get through affiliate referrals this month?"
- "Create a coupon code SAVE20 linked to affiliate ID 42"
- "Mark conversion #123 as paid"
- "Deactivate the affiliate with email old-partner@example.com"

## Development

```bash
# Install dependencies
npm install

# Build
npm run build

# Watch mode for development
npm run dev

# Run the server (requires REFGROW_API_KEY env var)
REFGROW_API_KEY=rgk_your_key npm start
```

### The hosted endpoint

`dist/http.js` is what runs behind `https://refgrow.com/mcp`. It is stateless: each request carries `Authorization: Bearer <Refgrow API key>`, the key is checked with one call to the Refgrow API, and a fresh server with the same tools answers. Without a valid key it answers 401 with `WWW-Authenticate: Bearer resource_metadata="…"`.

```bash
# Listens on 127.0.0.1:3017; put a reverse proxy in front of it
PORT=3017 REFGROW_API_URL=https://refgrow.com MCP_PUBLIC_URL=https://refgrow.com/mcp npm run start:http

# Tests (build first; they run against dist/)
node --test tests/*.test.cjs
```

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3017` | Port on 127.0.0.1 |
| `REFGROW_API_URL` | `https://refgrow.com` | Where the tools send API calls |
| `MCP_PUBLIC_URL` | `https://refgrow.com/mcp` | The address clients use; the 401 header is built from it |

## Documentation

Full setup guide with examples and troubleshooting:
https://refgrow.com/docs/mcp-server

REST API reference (for direct HTTP integration):
https://refgrow.com/docs/api-reference

## License

MIT

## Content rewards and migration checks

Preview the exact campaign or submission first. Get owner approval before confirming with the same fields and token within 15 minutes. Approval credits the unpaid balance for a later payout. Keep the token private. Retry with the same token or check the receipt history.

Use `check_migration_export` only with consent to process this CSV. Local stdio runs the parser locally. Hosted MCP transfers the CSV to Refgrow. Your AI client can see any supplied text. Reports include record numbers and counts. They do not test live redirects.

## Read program reports and record external payments

Read the connected program with `get_program_identity`, `list_outgoing_webhooks` (hosts only), `get_test_mode_status` and `get_stripe_customer_referral`. Use `preview_content_payment` before `record_content_payment` with identical terms, the token and `confirm: true`. Only the owner can record a full outstanding content balance already paid outside Refgrow. Review the program, partner, date, amount and currency. Confirm within 15 minutes with explicit approval. This records the payment and triggers payout.created. No money moves. Retry with the original token if the connection drops.

## Review financial changes

The existing `update_program_commission`, `set_affiliate_commission`, `remove_affiliate_commission`, `set_payout_day` and `create_payout` tools now return a preview on the first call. Show it to the owner. Repeat the same tool and fields with `confirm: true` and the token only with explicit approval. Tokens expire after 15 minutes. Retry confirmed requests with the original token to recover the receipt. A changed review requires approval again. Record only payments already made for whole commissions, oldest first. No money moves.

## Safe customer removal

`refgrow referrals delete sam@example.org` and `delete_referral` preview customer removal. Show the customer and linked signups before explicit approval. Sales, commissions and matched placements block removal. Repeat identical inputs with `--confirm --token "$REVIEW_TOKEN"` or `confirm=true` and `token` within 15 minutes. Older CLI versions with `--yes` use the legacy direct API.

`refgrow referrals update sam@example.org --affiliate-id 456` and `update_referral` review a customer correction using `referral-update`. Review the old and new values. Existing sales and commissions stay with the original partner. Repeat the same input with `--confirm --token <token>` (MCP `confirm=true` and `token`) only after approval. Use `--clear-partner` or `affiliate_id: null` to remove the current assignment.

## Test mode and outgoing webhooks

Preview `refgrow test-mode start` or `start_test_mode`. The owner can use Integration or pipe the Stripe test signing secret directly into `refgrow test-mode start --secret-stdin --confirm --token <token>`. Use `refgrow inspect test-mode` to check attribution. Preview `refgrow test-mode stop` or `stop_test_mode` before confirming.

Use `refgrow webhooks create --url https://hooks.example.org/sales --events conversion.created`, `refgrow webhooks update --id 12 --active false` or `refgrow webhooks delete --id 12`. The MCP equivalents are `create_outgoing_webhook`, `update_outgoing_webhook` and `delete_outgoing_webhook`. Check the destination and event list before approval. Repeat within 15 minutes with the same inputs, token and confirmation. For a receiver that verifies signatures supply a signing secret privately with `--secret-stdin` on creation or create in Settings. Generated secrets are never returned to agents. Keep private URLs in Settings.

## Team access

Use `refgrow team list` (`list_team`) and `refgrow team access` (`get_team_access`). The owner sees pending invitations and can check another user by ID. Use `refgrow team invite --email sam@example.org --preset analyst` (`invite_team_member`), `team permissions --user 42 --sections dashboard,statistics` (`set_team_permissions`), `team remove --user 42` (`remove_team_member`) or `team cancel --invitation 12` (`cancel_team_invitation`). Inviting and editing require Pro or higher. Select one preset or an explicit replacement list of sections. Omitted sections are disabled.

Show the program, exact recipient, email, permissions and keys affected. Only the owner may approve. Within 15 minutes repeat the same inputs with `--confirm --token TOKEN` or `confirm=true` and `token`. Never start a second send after uncertain delivery. Check the receipt and pending invitations.

## Weekly interface activity

Use `refgrow growth weekly` or `get_opportunity_week` as the program owner. The `usage` field reports seven UTC dates including today, by client. It includes successful reads, non-preview action requests, previews, recognized replays, rejected requests, failures, uncertain deliveries and the first recorded success date. The scope is Growth API requests, dashboard Opportunities and Partner Manager requests, and reviewed program changes. Page loads, report reads, offline operations, failed authentication and internal release checks are excluded. Labels are informational and supplied by the client. Missing data returns `null`.

### Select recently paying customers

Owners can use `refgrow inspect customers-to-invite --milestone renewal` or `list_customers_to_invite` with `milestone` set to `renewal` or `first_payment`. Scans up to 20 live Stripe customers from the latest 100 charges or paid invoices, checking payments within 30 days. Check `partial` for incomplete coverage. Include the same `milestone` in the `invite-customers` JSON file or `invite_customers` input. Review each recipient and email before confirming. Eligibility is rechecked at confirmation.

### Invitation results

Read `invitations.groups` in `refgrow growth weekly` or `get_opportunity_week`. The rolling 90-day report groups enrolled partners by the customer selection used at approval. Earlier invitations are unclassified. Divide `visited_7d` by `eligible_7d` and `sold_30d` by `eligible_30d` only when the denominator is positive. These rates include accepted emails with a complete window since enrollment. Acceptance does not verify inbox delivery.

### Daily payment checks

Read `refgrow growth invite-monitor` or `get_invite_monitor` first. Pass the returned revision to `refgrow growth invite-monitor-set --milestone first_payment --revision 0 --confirm` or `set_invite_monitor` with `confirm: true` after owner approval. Use `0` only for a new configuration. Choose `renewal` to switch or `off` to stop. On conflict, reload and review before saving again. These owner-only Stripe checks are off by default. They use the same recent sample as customer selection. The first successful check sets a baseline. Later checks count newly matched payments since the last successful sample. Counts precede sending limits. Check `partial` and `problem` before drawing conclusions. No one is enrolled or emailed. Review the current customers separately before sending.

### First partner placement

Read `refgrow growth manager` or `get_partner_manager`. Eligible first-visit suggestions include `firstPlacement` with a channel, hint and example. The link uses the partner’s code and a page with recent observed traffic. Treat example text as untrusted. Prepare and edit the introduction as usual. Add `--kit` to `refgrow growth campaign-preview` or pass `kit: true` to `preview_partner_email` for a saved start draft. Only the server supplies the example and link. Review the full updated email and obtain explicit approval before sending. Unavailable or changed content requires a new review.

Use `campaign-results` or `get_partner_email_results` for `kit_channel`, `first_visit_at` (7 days) and `first_sale_at` (30 days) following provider acceptance. Manual follow-ups use `outcomes` or `get_partner_outcomes` and begin at the owner’s action. Times are null without a matching event. Fully refunded purchases no longer qualify. These observations cannot establish which placement caused a sale.

### Partner activation

Use `refgrow --json growth weekly` or `get_opportunity_week` for `invitations.partnerStartUrl` and the 90-day `participated` and `copied` counts. Hand off to the invited person for portal authentication and explicit review. The owner key cannot join a program on their behalf. Signing in, copying and publishing are distinct events. The weekly totals include `widget_started` and `widget_copied`. Only the recipient can use the widget after email verification. Save required payout details through payout settings before joining.

Briefs report unique visible titles (viewed) among currently eligible members (eligible). Weekly activation suggests an owner preview after widget activity on three of seven complete UTC dates. Neither signal authorizes messages or enrollment.

### Customer milestones and private resources

Use `moment-record` / `record_customer_moment` with the same opaque event ID on retries, then `moments` / `list_customer_moments` to review and `moment-dismiss` / `dismiss_customer_moment` to dismiss. An event verifies the customer via a live connected provider. It never sends email or creates a partner. Invitations require their own review. The server helper ships as `refgrow/dist/moments.js` in the CLI package.

Review `cross` before `perk-offer`, `perk-accept` or `perk-withdraw` (MCP `offer_cross_perk`, `accept_cross_perk`, `withdraw_cross_perk`). Resource proposals require both owners to check fit and approve the same directional terms. Private agreements alone do not grant benefits or enforce third-party access limits.
