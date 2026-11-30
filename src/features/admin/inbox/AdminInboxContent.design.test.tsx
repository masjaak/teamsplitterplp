// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  page: undefined as any,
  query: vi.fn(),
  markRead: vi.fn(),
  reads: [] as any[],
}));
vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "admin-token" }));
vi.mock("convex/react", () => ({
  useQuery: (_ref: unknown, args: unknown) => {
    harness.reads.push(args);
    return harness.page;
  },
  useMutation: () => harness.markRead,
  useConvex: () => ({ query: harness.query }),
}));
import { AdminInboxContent } from "./AdminInboxContent";

const row = {
  notificationId: "n1",
  title: "Roster perlu review",
  bodyPreview: "Konfirmasi peserta",
  createdAt: 1,
  readAt: null,
  resolvedAt: null,
  action: { label: "Review roster" },
};
afterEach(cleanup);
beforeEach(() => {
  harness.page = { page: [row], isDone: false, continueCursor: "next" };
  harness.query.mockReset().mockResolvedValue({
    page: [
      {
        ...row,
        notificationId: "n2",
        title: "Review kedua",
        readAt: 2,
        resolvedAt: 3,
      },
    ],
    isDone: true,
    continueCursor: "",
  });
  harness.markRead.mockReset().mockResolvedValue({ ok: true });
  harness.reads.length = 0;
});
describe("Inbox native qIJJa record workflow", () => {
  it("renders Pekerjaan Status Tujuan with response history and existing action", async () => {
    render(<AdminInboxContent />);
    expect(screen.getByRole("heading", { name: "Inbox admin" })).not.toBeNull();
    const table = screen.getByRole("table", { name: "Pekerjaan admin" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((x) => x.textContent),
    ).toEqual(["Pekerjaan", "Status", "Tujuan"]);
    expect(within(table).getByText("Belum dibaca")).not.toBeNull();
    fireEvent.click(within(table).getByRole("button", { name: "Review roster" }));
    await waitFor(() =>
      expect(harness.markRead).toHaveBeenCalledWith({
        adminToken: "admin-token",
        notificationId: "n1",
      }),
    );
    expect(screen.getByRole("note").textContent).toContain(
      "Dibaca bukan berarti pekerjaan selesai",
    );
  });
  it("preserves server filters, pagination, and terminal history", async () => {
    render(<AdminInboxContent />);
    fireEvent.click(screen.getByRole("button", { name: "Muat Lebih Banyak" }));
    await waitFor(() => expect(screen.getByText("Review kedua")).not.toBeNull());
    expect(screen.queryByRole("button", { name: "Muat Lebih Banyak" })).toBeNull();
    expect(screen.getByText("Selesai", { selector: "div[role=cell]" })).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Belum Dibaca" }));
    expect(harness.reads.at(-1)).toMatchObject({
      adminToken: "admin-token",
      filter: "unread",
    });
    expect(screen.queryByText("Review kedua")).toBeNull();
  });
  it("keeps loading and empty states in the records", () => {
    harness.page = undefined;
    const view = render(<AdminInboxContent />);
    expect(screen.getByRole("status").textContent).toBe("Memuat Inbox Admin…");
    harness.page = { page: [], isDone: true, continueCursor: "" };
    view.rerender(<AdminInboxContent />);
    expect(screen.getByText("Tidak ada notifikasi pada filter ini.")).not.toBeNull();
  });
});
