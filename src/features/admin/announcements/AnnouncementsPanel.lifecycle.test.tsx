// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  broadcast: vi.fn(),
  selfTest: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
}));
vi.mock("convex/react", () => ({
  useQuery: (ref: unknown) =>
    getFunctionName(ref as never).endsWith("getAnnouncementAudienceStats")
      ? {
          totalProfiles: 2,
          targetMembers: 2,
          inboxEligibleProfiles: 2,
          activePushDevices: 1,
          pushActiveMembers: 1,
        }
      : [],
  useMutation: () => vi.fn(),
  useConvex: () => ({ query: vi.fn() }),
  useAction: (ref: unknown) =>
    getFunctionName(ref as never).endsWith("sendPushToAllMembers") ? h.broadcast : h.selfTest,
}));
vi.mock("@clerk/tanstack-react-start", () => ({
  useUser: () => ({ user: { id: "fixture-user" } }),
}));
vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "fixture-admin" }));
vi.mock("@/components/PushSubscriptionLifecycle", () => ({
  usePushSubscriptionLifecycle: () => null,
}));
vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error, info: vi.fn() } }));

import { AnnouncementsPanel } from "./AnnouncementsPanel";

beforeEach(() => {
  h.broadcast.mockReset().mockResolvedValue({ inboxCreated: 2, subscriptionsFound: 1 });
  h.selfTest.mockReset().mockResolvedValue({ configured: true, sent: 1 });
  h.error.mockReset();
  h.success.mockReset();
});
afterEach(cleanup);
function fillDraft() {
  fireEvent.change(screen.getByRole("textbox", { name: /Judul/ }), {
    target: { value: "Fixture title" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: /Pesan/ }), {
    target: { value: "Fixture message" },
  });
}

describe("Pencil broadcast review transitions", () => {
  // editing -> review -> cancelled (draft retained), or sending -> success (reset).
  // sending -> failure retains the draft/idempotency key for an explicit retry.
  it("requires a real confirmation and preserves the draft on cancel", () => {
    render(<AnnouncementsPanel />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const choose = vi.spyOn(fileInput, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: /Pilih gambar/ }));
    expect(choose).toHaveBeenCalledOnce();
    choose.mockRestore();
    fillDraft();
    fireEvent.click(screen.getByRole("button", { name: "Tinjau broadcast" }));
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText("Fixture title")).not.toBeNull();
    expect(within(dialog).getByText("Fixture message")).not.toBeNull();
    expect(within(dialog).getByText(/2 Inbox.*1 perangkat/)).not.toBeNull();
    expect(h.broadcast).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect((screen.getByRole("textbox", { name: /Judul/ }) as HTMLInputElement).value).toBe(
      "Fixture title",
    );
    expect(h.broadcast).not.toHaveBeenCalled();
  });

  it("retries a failed send with the same key and resets only after success", async () => {
    h.broadcast.mockRejectedValueOnce(new Error("Temporary failure"));
    render(<AnnouncementsPanel />);
    fillDraft();
    fireEvent.click(screen.getByRole("button", { name: "Tinjau broadcast" }));
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Kirim broadcast" }),
    );
    await waitFor(() => expect(h.error).toHaveBeenCalled());
    expect(screen.getByRole("alertdialog")).not.toBeNull();
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Kirim broadcast" }),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(h.broadcast).toHaveBeenCalledTimes(2);
    expect(h.broadcast.mock.calls[1][0].idempotencyKey).toBe(
      h.broadcast.mock.calls[0][0].idempotencyKey,
    );
    expect((screen.getByRole("textbox", { name: /Judul/ }) as HTMLInputElement).value).toBe("");
  });

  it("keeps self-test separate from broadcast and rejects an empty review", async () => {
    render(<AnnouncementsPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Tinjau broadcast" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(h.error).toHaveBeenCalledWith("Judul + pesan wajib diisi.");
    fillDraft();
    fireEvent.click(screen.getByRole("button", { name: "Tes ke perangkat sendiri" }));
    await waitFor(() => expect(h.selfTest).toHaveBeenCalledTimes(1));
    expect(h.broadcast).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
