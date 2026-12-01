import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";
import { scopeWhere } from "@/lib/workspace-scope";
import { withLastActivity } from "@/lib/workspace-status";
import { knowledgeConfig } from "./config";

export type ResolvedAskScope = {
  orgId: string | null;
  ownerId: string;
  workspaceIds: string[];
  allowedWorkspaceIds: string[];
  workspaces: { id: string; name: string }[];
  warnings: string[];
};

// The active organization's workspaces, or the user's personal ones when no organization is
// active. A requested filter is intersected with that exact set: an accessible workspace in a
// different organization still counts as out of scope (404).
export async function resolveAskScope(options: {
  localUserId: string;
  clerkUserId: string;
  workspaceIds?: string[];
}): Promise<ResolvedAskScope | null> {
  const { orgId } = await auth();

  // A workspace's own updatedAt only changes on rename or move, so order by the latest of the
  // workspace, its doc and its canvas. A doc edit should make an old workspace eligible again.
  const accessible = (
    await prisma.workspace.findMany({
      where: scopeWhere(orgId, options.localUserId),
      select: {
        id: true,
        name: true,
        updatedAt: true,
        doc: { select: { updatedAt: true } },
        canvas: { select: { updatedAt: true } },
      },
    })
  )
    .map(withLastActivity)
    .sort((a, b) => b.lastActivity.getTime() - a.lastActivity.getTime());

  const requested = [...new Set((options.workspaceIds ?? []).filter(Boolean))];
  let matched = accessible;

  if (requested.length) {
    const accessibleIds = new Set(accessible.map((workspace) => workspace.id));
    if (requested.some((id) => !accessibleIds.has(id))) return null;

    const requestedIds = new Set(requested);
    matched = accessible.filter((workspace) => requestedIds.has(workspace.id));
  }

  const config = knowledgeConfig();
  const warnings: string[] = [];

  if (matched.length > config.maxIndexWorkspaces) {
    warnings.push(
      `The scope has ${matched.length} workspaces. Only the ${config.maxIndexWorkspaces} most recently updated were searched.`
    );
  }

  const selected = matched.slice(0, config.maxIndexWorkspaces);

  return {
    orgId: orgId ?? null,
    ownerId: orgId ?? options.clerkUserId,
    // The 20 most recent are the per ask indexing list. Retrieval allows every accessible
    // workspace, so a one time backfill keeps older workspaces searchable.
    workspaceIds: selected.map((workspace) => workspace.id),
    allowedWorkspaceIds: matched.map((workspace) => workspace.id),
    workspaces: selected.map((workspace) => ({ id: workspace.id, name: workspace.name })),
    warnings,
  };
}
