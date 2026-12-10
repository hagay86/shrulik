import { authorizationServerMetadataHandler, metadataCorsHandler } from "@clerk/mcp-tools/next";
import { AUTH_ENABLED } from "../../../lib/mcp-auth";

const off = async () => new Response("Sign-in is not enabled yet", { status: 404 });
const handler = AUTH_ENABLED ? authorizationServerMetadataHandler() : off;
const corsHandler = metadataCorsHandler();

export { handler as GET, corsHandler as OPTIONS };
