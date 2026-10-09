// @vitest-environment happy-dom

import React, { useEffect } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminChampionShowcaseSlide } from "../../community/model";

const state = vi.hoisted(() => ({
  token: "session-a" as string | null,
  access: { status: "active", role: "superadmin", permissions: [] } as unknown,
  notificationMounts: 0,
  headerMounts: 0,
  queryFails: false,
}));

vi.mock("@/lib/admin-auth", () => ({
  ADMIN_ACCESS_CHANGED_EVENT: "plp:admin-access-changed",
  getAdminToken: () => state.token,
}));
vi.mock("convex/react", () => ({
  useQuery: () => {
    if (state.queryFails) throw new Error("temporary query failure");
    return state.access;
  },
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("./AdminSidebar", () => ({ SidebarContent: () => null }));
vi.mock("./AdminHeader", () => ({
  AdminHeaderBoundary: () => {
    useEffect(() => {
      state.headerMounts += 1;
    }, []);
    return null;
  },
}));
vi.mock("./AdminNotifications", () => ({
  AdminNotificationDataBridge: () => {
    useEffect(() => {
      state.notificationMounts += 1;
    }, []);
    return null;
  },
  AdminNotificationUnavailable: () => null,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { AdminShell } from "./AdminShell";
import { ChampionShowcaseSlideEditor } from "../../community/components/ChampionShowcaseSlideEditor";

// Same session + focus/resume/online → revalidate access, preserve editor/input.
// New/absent session → discard editor; revoked access → hide protected content.
// Failed access query + resume → retry the boundary without resetting healthy editors.
describe("AdminShell session recovery and showcase file selection", () => {
  let visibility: DocumentVisibilityState;
  beforeEach(() => {
    Object.assign(state, {
      token: "session-a",
      access: { status: "active", role: "superadmin", permissions: [] },
      notificationMounts: 0,
      headerMounts: 0,
      queryFails: false,
    });
    visibility = "visible";
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => visibility,
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function editor(
    slide: AdminChampionShowcaseSlide,
    onUpload = vi.fn(async () => "storage-fixture"),
  ) {
    return (
      <AdminShell currentPath="/admin/community-settings">
        <ChampionShowcaseSlideEditor
          slide={slide}
          isFirst
          isLast
          onSave={vi.fn()}
          onDelete={vi.fn()}
          onUpload={onUpload}
          onToggle={vi.fn()}
          onMove={vi.fn()}
        />
      </AdminShell>
    );
  }
  function slide(id: string): AdminChampionShowcaseSlide {
    return {
      id,
      seasonLabel: "Season Baru",
      championTeamName: "Tim Juara",
      title: "Juara Tim Juara",
      subtitle: null,
      imageUrl: null,
      mobileImageUrl: null,
      ctaLabel: null,
      ctaHref: null,
      isActive: false,
      sortOrder: 1,
      hasImage: false,
      hasImageStorageId: false,
      willAppearOnHomepage: false,
      warning: null,
      updatedAt: 1,
    };
  }
  function resume() {
    visibility = "hidden";
    fireEvent(document, new Event("visibilitychange"));
    visibility = "visible";
    fireEvent(document, new Event("visibilitychange"));
  }

  it.each(["existing-showcase", "newly-created-showcase"])(
    "delivers selection to the original %s input after picker focus returns",
    async (id) => {
      const upload = vi.fn(async () => "storage-fixture");
      const view = render(editor(slide(id), upload));
      const input = view.container.querySelector("input[type=file]")!;
      const title = screen.getByPlaceholderText(
        "Kosongin kalau mau auto dari nama tim",
      ) as HTMLInputElement;
      fireEvent.change(title, { target: { value: "Unsaved title" } });
      fireEvent(window, new Event("focus"));
      expect(input.isConnected).toBe(true);
      expect(title.value).toBe("Unsaved title");
      const file = new File(["png"], "winner.png", { type: "image/png" });
      fireEvent.change(input, { target: { files: [file] } });
      await waitFor(() => expect(upload).toHaveBeenCalledWith(file, "desktop", 1));
      expect(state.notificationMounts).toBe(2);
      expect(state.headerMounts).toBe(2);
    },
  );

  it("preserves the pending upload and same-file reselection through focus, resume and online", async () => {
    let resolveUpload!: (value: string) => void;
    const upload = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveUpload = resolve;
        }),
    );
    const current = slide("newly-created-showcase");
    const view = render(editor(current, upload));
    const input = view.container.querySelector("input[type=file]") as HTMLInputElement;
    const file = new File(["png"], "winner.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [file] } });
    fireEvent(window, new Event("focus"));
    resume();
    fireEvent(window, new Event("online"));
    expect(input.isConnected).toBe(true);
    expect(input.disabled).toBe(true);
    await act(async () => resolveUpload("storage-fixture"));
    view.rerender(
      editor(
        {
          ...current,
          updatedAt: 2,
          hasImageStorageId: true,
          hasImage: true,
          imageUrl: "https://image.test/winner.png",
        },
        upload,
      ),
    );
    expect(view.container.querySelector("img")?.getAttribute("src")).toBe(
      "https://image.test/winner.png",
    );
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
    await act(async () => resolveUpload("second-storage-fixture"));
  });

  it("preserves the mobile picker when focus returns", async () => {
    const upload = vi.fn(async () => "mobile-storage-fixture");
    const view = render(editor(slide("new-slide"), upload));
    const input = view.container.querySelectorAll("input[type=file]")[1];
    fireEvent(window, new Event("focus"));
    const file = new File(["png"], "mobile.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(upload).toHaveBeenCalledWith(file, "mobile", 1));
  });

  it("discards the old editor when the actual session changes", () => {
    const view = render(editor(slide("new-slide")));
    const input = view.container.querySelector("input[type=file]")!;
    state.token = "session-b";
    fireEvent(window, new Event("plp:admin-access-changed"));
    expect(input.isConnected).toBe(false);
    expect(view.container.querySelector("input[type=file]")).not.toBeNull();
  });

  it.each(["expired", "revoked"])(
    "blocks the editor after %s access is detected on resume",
    (status) => {
      const view = render(editor(slide("new-slide")));
      if (status === "expired") state.token = null;
      else state.access = { status: "active", role: "admin", permissions: [] };
      resume();
      expect(view.container.querySelector("input[type=file]")).toBeNull();
    },
  );

  it("retries a failed capability boundary when focus returns", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.queryFails = true;
    const view = render(editor(slide("new-slide")));
    expect(view.container.querySelector("input[type=file]")).toBeNull();
    state.queryFails = false;
    fireEvent(window, new Event("focus"));
    expect(view.container.querySelector("input[type=file]")).not.toBeNull();
  });
});
