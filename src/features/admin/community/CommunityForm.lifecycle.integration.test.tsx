// @vitest-environment happy-dom

import React, { useSyncExternalStore } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { convexTest } from "convex-test";
import { anyApi, getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "../../../../convex/schema";
import { convexModules } from "../../../../convex/test.setup";
import { createTestSuperadmin } from "../../../../convex/test_admin_helpers";
import { api } from "../../../../convex/_generated/api";

const createTest = () => convexTest(schema, convexModules);

const harness = vi.hoisted(() => ({
  token: "",
  snapshot: undefined as unknown,
  listeners: new Set<() => void>(),
  mutate: vi.fn(),
  query: vi.fn(),
}));
vi.mock("@/lib/admin-auth", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAdminToken: () => harness.token,
}));
vi.mock("convex/react", () => ({
  useQuery: (reference: Parameters<typeof getFunctionName>[0]) => {
    const snapshot = useSyncExternalStore(
      (listener) => {
        harness.listeners.add(listener);
        return () => {
          harness.listeners.delete(listener);
        };
      },
      () => harness.snapshot,
    );
    return getFunctionName(reference) === "auth:getCurrentAdminAccess"
      ? { status: "active", role: "superadmin", permissions: [] }
      : snapshot;
  },
  useMutation: (reference: unknown) => (args: unknown) => harness.mutate(reference, args),
  useConvex: () => ({ query: harness.query }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("../shared/shell/AdminSidebar", () => ({ SidebarContent: () => null }));
vi.mock("../shared/shell/AdminHeader", () => ({ AdminHeaderBoundary: () => null }));
vi.mock("../shared/shell/AdminNotifications", () => ({
  AdminNotificationDataBridge: () => null,
  AdminNotificationUnavailable: () => null,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { CommunityForm } from "./CommunityForm";
import { AdminShell } from "../shared/shell/AdminShell";

// Create acknowledgment → persisted UUID → subscription → picker focus → storage
// → exact-ID update → fresh authenticated read → remounted UI from database.
// The storage HTTP transport is isolated; registered Convex mutations/storage are real.
describe("Community creation and upload through the admin shell", () => {
  let t: ReturnType<typeof createTest>;
  let protectedId: string;
  let protectedImage: string;
  const app = () => (
    <AdminShell currentPath="/admin/community-settings">
      <CommunityForm />
    </AdminShell>
  );

  async function publishReadback() {
    harness.snapshot = await t.query(api.community.getAdminCommunitySettings, {
      adminToken: harness.token,
    });
    harness.listeners.forEach((listener) => listener());
  }
  beforeEach(async () => {
    t = createTest();
    harness.token = await t.run((ctx) => createTestSuperadmin(ctx, "isolated-community-lifecycle"));
    const original = await t.mutation(anyApi.community.createChampionShowcaseSlide, {
      adminToken: harness.token,
      seasonLabel: "Season 3",
      championTeamName: "Original Winner",
    });
    protectedId = original.id;
    protectedImage = await t.run((ctx) =>
      ctx.storage.store(new Blob(["original"], { type: "image/png" })),
    );
    await t.mutation(anyApi.community.updateChampionShowcaseSlide, {
      adminToken: harness.token,
      id: protectedId,
      imageStorageId: protectedImage,
    });
    harness.mutate.mockReset();
    harness.mutate.mockImplementation(async (reference, args) => {
      const result = await t.mutation(reference, args);
      await publishReadback();
      return result;
    });
    harness.query.mockImplementation((reference, args) => t.query(reference, args));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, init) => {
        const image = await t.run((ctx) => ctx.storage.store(init.body));
        return new Response(JSON.stringify({ storageId: image }), { status: 200 });
      }),
    );
    await publishReadback();
  });
  afterEach(() => {
    cleanup();
    harness.listeners.clear();
    vi.unstubAllGlobals();
  });

  it("keeps sequentially created IDs and uploads immediately after creation, then renders fresh database readback", async () => {
    const view = render(app());
    const ids: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      fireEvent.click(screen.getByRole("button", { name: "Tambah Showcase" }));
      await waitFor(() =>
        expect(view.container.querySelectorAll("article")).toHaveLength(index + 2),
      );
      const rows = await t.run((ctx) => ctx.db.query("communitySettings").collect());
      expect(rows).toHaveLength(1);
      const created = rows[0].championShowcases!.at(-1)!;
      expect(created.id).toEqual(expect.any(String));
      expect(ids).not.toContain(created.id);
      ids.push(created.id);
      const card = view.container.querySelectorAll("article")[index + 1];
      const fileInput = card.querySelector("input[type=file]")!;
      fireEvent(window, new Event("focus"));
      expect(fileInput.isConnected).toBe(true);
      fireEvent.change(fileInput, {
        target: { files: [new File(["isolated-png"], "winner.png", { type: "image/png" })] },
      });
      await waitFor(() => expect(card.querySelector("img")).not.toBeNull());
      const updateCall = harness.mutate.mock.calls.find(
        ([ref, args]) =>
          getFunctionName(ref) === "community:updateChampionShowcaseSlide" &&
          args.id === created.id,
      );
      expect(updateCall?.[1]).toMatchObject({
        id: created.id,
        imageStorageId: expect.any(String),
        adminToken: harness.token,
      });
      expect(
        harness.mutate.mock.calls.some(
          ([ref, args]) =>
            getFunctionName(ref) === "community:generateCommunityImageUploadUrl" &&
            args.adminToken === harness.token,
        ),
      ).toBe(true);
      const persisted = await t.run(
        async (ctx) => (await ctx.db.query("communitySettings").first())!.championShowcases!,
      );
      expect(persisted.find((row) => row.id === created.id)?.imageStorageId).toBe(
        updateCall![1].imageStorageId,
      );
      expect(persisted.find((row) => row.id === protectedId)?.imageStorageId).toBe(protectedImage);
    }
    // Hard refresh equivalent: discard all local component state and query database again.
    view.unmount();
    await publishReadback();
    const refreshed = render(app());
    expect(refreshed.container.querySelectorAll("article")).toHaveLength(4);
    expect(refreshed.container.querySelectorAll("article img")).toHaveLength(4);
    const readback = await t.query(api.community.getAdminCommunitySettings, {
      adminToken: harness.token,
    });
    expect(new Set(readback.championShowcases.map((row) => row.id)).size).toBe(4);
    expect(
      readback.championShowcases
        .filter((row) => ids.includes(row.id))
        .every((row) => row.hasImageStorageId && row.imageUrl),
    ).toBe(true);
    expect(
      harness.mutate.mock.calls.filter(
        ([ref]) => getFunctionName(ref) === "community:createChampionShowcaseSlide",
      ),
    ).toHaveLength(3);
  });

  it("shows storage failure without losing the new row or changing the original image", async () => {
    const view = render(app());
    fireEvent.click(screen.getByRole("button", { name: "Tambah Showcase" }));
    await waitFor(() => expect(view.container.querySelectorAll("article")).toHaveLength(2));
    const card = view.container.querySelectorAll("article")[1];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("failure", { status: 503 })),
    );
    fireEvent.change(card.querySelector("input[type=file]")!, {
      target: { files: [new File(["png"], "winner.png", { type: "image/png" })] },
    });
    await waitFor(() =>
      expect(within(card).getByRole("alert").textContent).toContain("Upload gambar gagal"),
    );
    await act(publishReadback);
    const persisted = await t.run(
      async (ctx) => (await ctx.db.query("communitySettings").first())!.championShowcases!,
    );
    expect(persisted).toHaveLength(2);
    expect(persisted[0]).toMatchObject({ id: protectedId, imageStorageId: protectedImage });
    expect(persisted[1].imageStorageId).toBeUndefined();
  });

  it("keeps unsaved text when any showcase changes in the database", async () => {
    const view = render(app());
    const winner = () =>
      within(view.container.querySelector("article")!).getByLabelText(
        "Champion Team",
      ) as HTMLInputElement;
    fireEvent.change(winner(), { target: { value: "Belum disimpan" } });
    await t.mutation(anyApi.community.createChampionShowcaseSlide, {
      adminToken: harness.token,
      seasonLabel: "Season 4",
      championTeamName: "Pemenang Lain",
    });
    await act(publishReadback);
    expect(view.container.querySelectorAll("article")).toHaveLength(2);
    expect(winner().value).toBe("Belum disimpan");
  });
});
