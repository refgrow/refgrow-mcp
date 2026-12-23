/**
 * The "integrate Refgrow" playbook, served as the MCP prompt
 * `integrate_refgrow`. It is the body of the CLI's skill
 * (packages/cli/skills/integrate-refgrow/SKILL.md); tests/tools.test.cjs
 * fails when the two drift apart, so edit the skill and copy it here.
 */
export const INTEGRATION_PLAYBOOK = `# Integrate Refgrow

Refgrow credits a sale to an affiliate only when three things are true:

1. The tracking script runs on the pages a referred visitor lands on. It stores the affiliate's code from \`?ref=CODE\` in a first-party cookie.
2. The checkout carries that code to the payment provider.
3. The provider's webhook reaches Refgrow. The user connects this in the Refgrow dashboard; you never handle their live keys.

Most broken integrations miss step 2: the script is installed, but checkout never receives the code, so sales arrive with no affiliate. Treat step 2 as the core of the job and finish with a test that proves it.

## 0. Read the current state

Call the Refgrow MCP tools \`get_setup_status\` (the path to a first partner sale, with \`next_step\`) and \`get_integration_status\`. Note:

- \`project.id\` - the Refgrow project ID (public, safe to put in code)
- \`tracking.snippet\` - the exact script tag to install
- \`providers\` - which payment provider is connected and whether events arrive
- \`next_step\`, \`steps\` - what is still missing
- \`test_mode\` - dry-run state and recent test results

If the Refgrow tools are missing, ask the user to run \`npx refgrow init\` in this project and restart the agent. Without the tools you can call the REST API instead: \`GET https://refgrow.com/api/v1/integration-status\` with \`Authorization: Bearer $REFGROW_API_KEY\` (the key starts with \`rgk_\`; never write it into the codebase).

## 1. Look at the codebase before changing anything

Find out:

- The framework and where the global layout or \`<head>\` lives (Next.js App Router \`app/layout.tsx\`, Pages Router \`pages/_app.tsx\` or \`pages/_document.tsx\`, Remix \`app/root.tsx\`, Nuxt \`nuxt.config\` or \`app.vue\`, SvelteKit \`src/app.html\`, Rails \`application.html.erb\`, Django/Laravel base template, plain HTML).
- The payment provider and every place checkout starts. Search for \`checkout.sessions.create\`, \`buy.stripe.com\`, \`paymentIntents.create\`, \`lemonsqueezy\`, \`createCheckout\`, \`Paddle.Checkout.open\`, \`@paddle/\`, \`polar\`, \`checkouts.create\`, \`dodopayments\`.
- Whether the marketing site and the app are separate domains or separate repos. The cookie is set on the root domain, so \`example.com\` and \`app.example.com\` share it. Different root domains need the script on both, and the user adds the second domain under Additional Tracking Domains in the Refgrow project settings.
- Whether a Content Security Policy is configured.

Follow the repo's conventions and keep the diff small. Do not change prices, discounts, checkout behavior or copy.

## 2. Install the tracking script

Use \`tracking.snippet\` exactly as returned. Load it on every public page, marketing and app, not only the pricing page.

Next.js App Router, in the root \`app/layout.tsx\`:

\`\`\`tsx
import Script from "next/script";

// inside <body>
<Script
  src="https://scripts.refgrowcdn.com/latest.js"
  data-project-id="PROJECT_ID"
  strategy="afterInteractive"
/>
\`\`\`

Anything else: put the snippet in the base layout's \`<head>\`.

With a CSP, allow \`https://scripts.refgrowcdn.com\` and \`https://refgrow.com\` in \`script-src\`, and \`https://refgrow.com\` in \`connect-src\`.

## 3. Pass the referral code to checkout

The script stores the code in the cookie \`refgrow_ref_code_<PROJECT_ID>\` (older installs: \`refgrow_ref_code\`) and in \`localStorage\` under the same key. Read it where checkout is created:

\`\`\`ts
// server: Next.js route handler / server action
import { cookies } from "next/headers";
const jar = await cookies();
const referralCode =
  jar.get(\`refgrow_ref_code_\${PROJECT_ID}\`)?.value ?? jar.get("refgrow_ref_code")?.value ?? null;

// server: Express
const referralCode = req.cookies[\`refgrow_ref_code_\${PROJECT_ID}\`] ?? req.cookies.refgrow_ref_code ?? null;

// browser
const referralCode =
  document.cookie.match(new RegExp(\`(?:^|; )refgrow_ref_code_\${PROJECT_ID}=([^;]*)\`))?.[1] ??
  localStorage.getItem(\`refgrow_ref_code_\${PROJECT_ID}\`);
\`\`\`

If checkout is created on a different origin than the one the visitor landed on, send the code from the browser in the request that starts checkout.

Then attach it in the field Refgrow's webhook reads. Only add the field when a code exists, and keep every existing field as it is.

| Provider | Where the code goes |
|---|---|
| Stripe Checkout Session | \`metadata: { referral_code }\`. If the app does not already use \`client_reference_id\`, \`client_reference_id: referralCode\` works too. Never replace an existing \`client_reference_id\` (apps often store a user ID there). For subscriptions you can also set \`subscription_data.metadata.referral_code\`; Refgrow copies the code onto the subscription itself, so renewals are credited either way. |
| Stripe Payment Links | Add \`class="refgrow-stripe-payment-link"\` to the \`<a href="https://buy.stripe.com/...">\`; the script appends \`client_reference_id\`. For links rendered later (React, Vue), call \`window.Refgrow?.processStripePaymentLinks()\` after they render, or redirect with \`window.Refgrow.redirectToStripePaymentLink(url)\`. |
| Stripe PaymentIntent (custom flow) | \`metadata: { referral_code }\` on the PaymentIntent. |
| LemonSqueezy | API checkout: \`checkout_data: { custom: { referral_code } }\`. Checkout links: add \`class="refgrow-lemonsqueezy-link"\` (the script appends \`checkout[custom][referral_code]\`), or call \`window.Refgrow?.processLemonSqueezyLinks()\` for links rendered later. |
| Paddle | Paddle.js: \`Paddle.Checkout.open({ ..., customData: { referral_code } })\`. API: \`custom_data: { referral_code }\`. Links: \`class="refgrow-paddle-link"\`. |
| Polar | \`metadata: { referral_code }\` on the checkout. |
| Dodo Payments | \`metadata: { referral_code }\` on the payment, subscription or checkout session. |
| No provider / custom billing | After a confirmed payment, record it from the server with \`POST https://refgrow.com/api/v1/conversions\` (see https://refgrow.com/llms.txt), or from the browser with \`window.Refgrow?.(amount, "purchase", email)\`. |

The referral code is only an attribution label. Never let it change prices, unlock discounts or skip validation.

## 4. Record signups (recommended)

Right after a successful signup, in the browser:

\`\`\`ts
window.Refgrow?.(0, "signup", user.email);
\`\`\`

This links the buyer's email to the affiliate, so a later sale is still credited when checkout loses the code. Add a type declaration if the project uses TypeScript, for example \`declare global { interface Window { Refgrow?: (value: number, type: string, email?: string) => void } }\`.

## 5. Add the referral widget for signed-in users

The widget is where the app's own users find their referral link. Call \`get_snippets\` with the app's framework and:

- render the widget on a page only signed-in users see (account, settings, billing or a new "Refer and earn" page), as a small component;
- pass the signed-in user's email as \`data-project-email\` (the snippet's \`email\` prop), taken from the app's own auth, so users skip the partner login;
- load \`page.js\` once; it notices a widget mounted after client-side navigation.

If \`npx refgrow init\` already added the component, only wire the email. \`get_setup_status\` marks the widget done after it first loads on the user's site.

## 6. Connect the payment provider (the user does this)

If \`providers\` shows nothing configured, call \`connect_provider_instructions\` for the user's provider and walk them through it: they create a key with the listed permissions and paste it on the Integration page (\`next_step.href\`); Refgrow creates the webhook itself.

Never ask the user to paste live secret keys into this chat, and never write them into code, config or \`.env\` files you commit.

## 7. Prove it with a dry run (Stripe)

Test mode checks what the integration sends without creating conversions, commissions or emails.

1. Get a real referral code with \`list_affiliates\`. If the program has no affiliates, ask the user before calling \`create_affiliate\`: it creates a real record.
2. Preview with \`start_test_mode\`. Never request a secret or put one in chat. Let the owner start the listener at https://refgrow.com/integration#stripe-test or pipe a test signing secret privately into the CLI as directed.
3. Verify activation with \`get_test_mode_status\` before proceeding.
4. Forward test events with \`stripe listen --forward-to https://refgrow.com<webhook_path>\` in the owner’s terminal. Keep terminal output private.
5. Make a test sale that carries the code. Prefer the real flow: run the app with Stripe test keys, open it with \`?ref=<CODE>\`, and pay with card \`4242 4242 4242 4242\`. This exercises the code you changed (and records one click for that affiliate). Quick format check: \`stripe trigger checkout.session.completed --add checkout_session:client_reference_id=<CODE>\`.
6. Call \`get_integration_status\` and read \`test_mode.recent_events\`:
   - \`attributed\` - done; the affiliate would be credited.
   - \`no_referral\` - checkout did not carry the code. Read \`detail\`, fix step 3, and test again.
   - \`unknown_referral\` - a code arrived but matches no affiliate; check where it comes from.
   - \`not_a_sale\` - that event type never creates a sale; it is expected for other events in the stream.
7. Preview \`stop_test_mode\`, obtain approval and confirm with the token. Stop the local listener.

Other providers have no dry run yet. After the user connects one, a purchase in the provider's test or sandbox mode goes through the live webhook and appears on the Integration page as a real conversion, which the user can delete afterwards.

## 8. Offer the owner's customers as first partners

Most partner sales come from partners the owner invited, and the best first partners are people who already pay for the product. Once a provider is connected, offer this; never do it unasked.

1. Stripe: call \`list_customers_to_invite\`. Customers with \`suggested: false\` are tests, the owner's team or already partners. Other providers have no list: ask the user for their customer export and use its emails. Never invent or guess addresses.
2. Call \`invite_customers\` without \`confirm\`. It sends nothing and returns the recipients and the email they would get.
3. Show the user how many people, a few of the addresses and the email. Ask whether to send.
4. After explicit approval of every recipient and message, repeat invite_customers with identical inputs, confirm=true and the private token from data.token within 15 minutes. Separate partners created from emails accepted, rejected, not sent or unconfirmed. Retry only that exact request to retrieve a receipt.

## 9. Report back

Tell the user:

- which files changed and why, one line each
- what they still have to do (connect the provider, deploy, add an extra domain, wire the widget email)
- the test result (\`attributed\`, or what failed and what you tried)
- whether customers were invited, and how many

Checklist:

- [ ] Tracking script on every public page
- [ ] Referral code reaches every checkout path
- [ ] Signup call added (if the app has signups)
- [ ] Referral widget on a signed-in page, with the user's email
- [ ] Provider connected by the user
- [ ] Dry run returned \`attributed\`, or the reason it could not run is reported
- [ ] Customers invited only after the user approved the list and the email
- [ ] No API keys or secrets added to the repository
`;
