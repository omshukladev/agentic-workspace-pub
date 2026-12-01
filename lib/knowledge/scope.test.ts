import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { workspace: { findMany: vi.fn() } } }));
vi.mock("@/lib/workspace-scope", () => ({ scopeWhere: vi.fn(() => ({})) }));
vi.mock("@/lib/workspace-status", () => ({
  withLastActivity: vi.fn((workspace: { updatedAt: Date }) => ({
    ...workspace,
    lastActivity: workspace.updatedAt,
  })),
}));

import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";
import { resolveAskScope } from "./scope";

const authMock = auth as unknown as ReturnType<typeof vi.fn>;
const prismaMock = prisma as unknown as {
  workspace: { findMany: ReturnType<typeof vi.fn> };
};

beforeEach(() => {
  vi.clearAllMocks();
  authMock.mockResolvedValue({ orgId: "org_1", userId: "clerk_1" });

  const workspaces = Array.from({ length: 21 }, (_, index) => ({
    id: `w${21 - index}`,
    name: `Workspace ${21 - index}`,
    updatedAt: new Date(Date.UTC(2026, 0, 21 - index)),
    doc: null,
    canvas: null,
  }));

  prismaMock.workspace.findMany.mockResolvedValue(workspaces);
});

describe("resolveAskScope", () => {
  it("caps the indexing list at 20 but keeps every accessible workspace in the retrieval allowlist", async () => {
    const scope = await resolveAskScope({ localUserId: "u1", clerkUserId: "c1" });

    expect(scope).not.toBeNull();
    expect(scope?.workspaceIds).toHaveLength(20);
    expect(scope?.workspaces).toHaveLength(20);
    expect(scope?.allowedWorkspaceIds).toHaveLength(21);
    expect(scope?.workspaceIds).not.toContain("w1");
    expect(scope?.allowedWorkspaceIds).toContain("w1");
    expect(scope?.warnings.join(" ")).toContain("Only the 20 most recently updated");
  });

  it("returns null when a requested workspace is outside the accessible scope", async () => {
    const scope = await resolveAskScope({
      localUserId: "u1",
      clerkUserId: "c1",
      workspaceIds: ["not-accessible"],
    });

    expect(scope).toBeNull();
  });

  it("narrows both lists to a requested workspace that is in scope", async () => {
    const scope = await resolveAskScope({
      localUserId: "u1",
      clerkUserId: "c1",
      workspaceIds: ["w3"],
    });

    expect(scope?.workspaceIds).toEqual(["w3"]);
    expect(scope?.allowedWorkspaceIds).toEqual(["w3"]);
  });
});
