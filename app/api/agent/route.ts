import { NextRequest, NextResponse } from "next/server";
import mockComments from "@/data/mock-comments.json";
import { runAgent, isLiveModeAvailable } from "@/lib/agent";
import { isMcpServerBuilt } from "@/lib/mcp-client";
import type { MockComment, ToolTransport } from "@/lib/types";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { commentId, ragEnabled, transport } = body as {
    commentId: string;
    ragEnabled: boolean;
    transport?: ToolTransport;
  };

  const comment = (mockComments as MockComment[]).find((c) => c.id === commentId);
  if (!comment) {
    return NextResponse.json({ error: `Unknown comment id: ${commentId}` }, { status: 404 });
  }

  const requestedTransport: ToolTransport = transport === "mcp" ? "mcp" : "local";
  if (requestedTransport === "mcp" && !isMcpServerBuilt()) {
    return NextResponse.json(
      { error: "MCP server not built. Run `npm run mcp:build` first, then retry." },
      { status: 400 },
    );
  }

  try {
    const decision = await runAgent(comment, { ragEnabled: Boolean(ragEnabled), transport: requestedTransport });
    return NextResponse.json(decision);
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Agent run failed" },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({
    liveModeAvailable: isLiveModeAvailable(),
    mcpServerBuilt: isMcpServerBuilt(),
  });
}
