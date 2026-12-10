import { metadataCorsHandler, protectedResourceMetadataHandler } from "@clerk/mcp-tools/next";
import { AUTH_ENABLED, mcpAuthOptions } from "../../../../../lib/mcp-auth";

const off = () => new Response("Sign-in is not enabled yet", { status: 404 });
const handler = AUTH_ENABLED ? protectedResourceMetadataHandler(mcpAuthOptions) : off;
const corsHandler = metadataCorsHandler();

export { handler as GET, corsHandler as OPTIONS };
