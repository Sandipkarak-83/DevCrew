import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { db, workspaces, workspaceSwitchTrustConnections } from "@/db";
import { auth } from "@/lib/auth";
import {
  encryptSwitchTrustApiKey,
  getSwitchTrustIdentity,
  getWorkspaceSwitchTrustApiKey,
} from "@/lib/switch-trust";

async function getOwnedWorkspace(workspaceId: string, userId: string) {
  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.ownerUserId, userId)))
    .limit(1);
  return workspace;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ workspaceId: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Please sign in to view Switch Trust settings." }, { status: 401 });
  }

  const { workspaceId } = await params;
  const workspace = await getOwnedWorkspace(workspaceId, session.user.id);
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  try {
    return NextResponse.json({
      connected: Boolean(await getWorkspaceSwitchTrustApiKey(workspaceId)),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Switch Trust settings could not be loaded." },
      { status: 503 },
    );
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ workspaceId: string }> },
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Please sign in to connect Switch Trust." }, { status: 401 });
  }

  const { workspaceId } = await params;
  const workspace = await getOwnedWorkspace(workspaceId, session.user.id);
  if (!workspace) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("apiKey" in payload) ||
    typeof payload.apiKey !== "string" ||
    !payload.apiKey.trim() ||
    payload.apiKey.trim().length > 4096
  ) {
    return NextResponse.json({ error: "Enter a valid Switch Trust API key." }, { status: 400 });
  }

  const apiKey = payload.apiKey.trim();
  try {
    await getSwitchTrustIdentity(apiKey);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Switch Trust API key could not be verified." },
      { status: 502 },
    );
  }

  let encryptedApiKey: string;
  try {
    encryptedApiKey = encryptSwitchTrustApiKey(apiKey);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Switch Trust API key could not be encrypted." },
      { status: 503 },
    );
  }

  try {
    await db
      .insert(workspaceSwitchTrustConnections)
      .values({
        workspaceId,
        encryptedApiKey,
      })
      .onConflictDoUpdate({
        target: workspaceSwitchTrustConnections.workspaceId,
        set: {
          encryptedApiKey,
          updatedAt: new Date(),
        },
      });
    return NextResponse.json({ connected: true });
  } catch {
    return NextResponse.json(
      { error: "Switch Trust connection could not be saved." },
      { status: 500 },
    );
  }
}
