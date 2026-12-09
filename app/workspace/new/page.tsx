import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CreateWorkspaceForm } from "@/components/workspaces/create-workspace-form";
import { auth } from "@/lib/auth";

export default async function CreateWorkspacePage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  return (
    <CreateWorkspaceForm
      githubConfigured={Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET)}
    />
  );
}
