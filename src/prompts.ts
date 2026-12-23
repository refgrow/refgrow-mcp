import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { INTEGRATION_PLAYBOOK } from "./integration-playbook.js";

/** Prompts the client can offer the user, e.g. as a slash command. */
export function registerPrompts(server: Pick<McpServer, "registerPrompt">): void {
  server.registerPrompt(
    "integrate_refgrow",
    {
      title: "Integrate Refgrow",
      description:
        "Wire Refgrow into the open codebase: tracking script, referral code at checkout, " +
        "and a dry-run test sale that proves attribution works.",
    },
    () => ({
      messages: [{ role: "user", content: { type: "text", text: INTEGRATION_PLAYBOOK } }],
    })
  );
}
