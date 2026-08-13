import path from "path";
import fs from "fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

/**
 * Client for the standalone MCP server in mcp-server/. Spawns it over
 * stdio and reuses one connection for the life of this process — this is
 * the Next.js app acting as an MCP *client* against the same three tools
 * that lib/tools.ts implements locally, demonstrating that the tool surface
 * is portable to any MCP-speaking client, not just this app.
 */

let clientPromise: Promise<Client> | null = null;

function getServerEntryPoint(): string {
  return path.join(process.cwd(), "mcp-server", "dist", "index.js");
}

export function isMcpServerBuilt(): boolean {
  return fs.existsSync(getServerEntryPoint());
}

async function getClient(): Promise<Client> {
  if (!clientPromise) {
    clientPromise = (async () => {
      const entryPoint = getServerEntryPoint();
      if (!fs.existsSync(entryPoint)) {
        throw new Error(
          `MCP server not built. Run "npm run mcp:build" first (looked for ${entryPoint}).`,
        );
      }
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [entryPoint],
      });
      const client = new Client({ name: "social-reply-agent-web", version: "0.1.0" }, { capabilities: {} });
      await client.connect(transport);
      return client;
    })();
  }
  return clientPromise;
}

export async function callMcpTool(name: string, input: Record<string, unknown>): Promise<unknown> {
  const client = await getClient();
  const result = await client.callTool({ name, arguments: input });
  const content = result.content as Array<{ type: string; text?: string }> | undefined;
  const first = content?.[0];
  if (first && first.type === "text" && first.text) {
    try {
      return JSON.parse(first.text);
    } catch {
      return first.text;
    }
  }
  return result;
}
