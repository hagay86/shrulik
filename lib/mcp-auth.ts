import type { McpAuthOptions } from "@clerk/mcp-tools/next";

// Sign-in is ON once the Clerk keys are set in Vercel. Until then Shrulik runs in
// the old "?user=" mode so nothing breaks while you set up Clerk.
export const AUTH_ENABLED = !!(process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export const RESOURCE_URL = process.env.MCP_RESOURCE_URL || "https://shrulik.vercel.app/api/mcp";

export const mcpAuthOptions = {
  resourceUrl: RESOURCE_URL,
  requiredScopes: ["profile"],
} satisfies McpAuthOptions;
