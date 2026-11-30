// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  rows: [] as Array<{ _id: string; nicknameNorm: string; label: string; tier: string }>,
  add: vi.fn(), remove: vi.fn(), auto: vi.fn(), success: vi.fn(), error: vi.fn(), confirm: vi.fn(),
}));
vi.mock("convex/react", () => ({ useQuery: () => harness.rows }));
vi.mock("@/lib/use-admin-mutation", () => ({
  useAdminMutation: (reference: unknown) => {
    const name = getFunctionName(reference as never);
    if (name.endsWith(":addPlayerBadge")) return harness.add;
    if (name.endsWith(":removePlayerBadge")) return harness.remove;
    if (name.endsWith(":autoAwardChampionBadges")) return harness.auto;
    throw new Error(`Unexpected mutation ${name}`);
  },
}));
vi.mock("sonner", () => ({ toast: { success: harness.success, error: harness.error } }));
vi.mock("@/components/ui/soft-select", () => ({
  SoftSelect: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: ReactNode }) =>
    <select aria-label="Tier" value={value} onChange={event => onValueChange(event.target.value)}>{children}</select>,
  SoftSelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));

import { BadgeManagement } from "./BadgeManagement";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
beforeEach(() => {
  harness.rows = [];
  harness.add.mockReset().mockResolvedValue({ id: "badge-new" });
  harness.remove.mockReset().mockResolvedValue(null);
  harness.auto.mockReset().mockResolvedValue({ derived: 5, inserted: 3, skipped: 2 });
  harness.success.mockReset(); harness.error.mockReset();
  harness.confirm.mockReset().mockReturnValue(true);
  vi.stubGlobal("confirm", harness.confirm);
});

function fillManual() {
  fireEvent.change(screen.getByPlaceholderText("SenjataRahasia"), { target: { value: "  Pak Login  " } });
  fireEvent.change(screen.getByPlaceholderText("William"), { target: { value: "  Member PLP  " } });
  fireEvent.change(screen.getByPlaceholderText("MVP Season 1"), { target: { value: "  MVP S4  " } });
  fireEvent.change(screen.getByRole("combobox", { name: "Tier" }), { target: { value: "mvp" } });
  fireEvent.change(screen.getByPlaceholderText("1"), { target: { value: "4" } });
}

describe("Player Badges independent form lifetimes", () => {
  it("follows V01.1 PcFN5: heading, Cari/Filter over real rows, Player/Badge/Tier columns, award sections", () => {
    harness.rows = [
      { _id: "a", nicknameNorm: "alpha", label: "Juara S3", tier: "champion" },
      { _id: "b", nicknameNorm: "beta", label: "MVP S3", tier: "mvp" },
    ];
    render(<BadgeManagement />);
    expect(screen.getByRole("heading", { level: 2, name: "Player Badges" })).not.toBeNull();
    const table = screen.getByRole("table", { name: "Badge terdaftar" });
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Player",
      "Badge",
      "Tier",
      "Aksi",
    ]);
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    fireEvent.change(screen.getByRole("textbox", { name: "Cari" }), { target: { value: "bet" } });
    expect(within(table).getAllByRole("row")).toHaveLength(2);
    expect(within(table).getByText("beta")).not.toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "Cari" }), { target: { value: "" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Filter" }), { target: { value: "champion" } });
    expect(within(table).getAllByRole("row")).toHaveLength(2);
    expect(within(table).getByText("alpha")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 3, name: "Pemberian badge" })).not.toBeNull();
    expect(screen.getByRole("heading", { level: 3, name: "Auto-award champion" })).not.toBeNull();
  });

  it("preserves both drafts on reactive row readback and resets only successful manual fields", async () => {
    const view = render(<BadgeManagement />);
    fillManual();
    fireEvent.change(screen.getByPlaceholderText("pakloginpakseason2"), { target: { value: "room-4" } });
    fireEvent.change(screen.getByPlaceholderText("2"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("checkbox"));
    harness.rows = [{ _id: "existing", nicknameNorm: "other", label: "Juara S3", tier: "champion" }];
    view.rerender(<BadgeManagement />);
    expect(screen.getByText("Badge Terdaftar (1)")).not.toBeNull();
    expect((screen.getByPlaceholderText("SenjataRahasia") as HTMLInputElement).value).toBe("  Pak Login  ");
    fireEvent.click(screen.getByRole("button", { name: "Tambah Badge" }));
    await waitFor(() => expect(harness.success).toHaveBeenCalled());
    expect(harness.add).toHaveBeenCalledWith({ nickname: "Pak Login", displayName: "Member PLP", label: "MVP S4", tier: "mvp", season: 4 });
    for (const placeholder of ["SenjataRahasia", "William", "MVP Season 1", "1"]) {
      expect((screen.getByPlaceholderText(placeholder) as HTMLInputElement).value).toBe("");
    }
    expect((screen.getByRole("combobox", { name: "Tier" }) as HTMLSelectElement).value).toBe("mvp");
    expect((screen.getByPlaceholderText("pakloginpakseason2") as HTMLInputElement).value).toBe("room-4");
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
    expect(harness.auto).not.toHaveBeenCalled();
  });

  it("retains manual fields on rejection and uses the safe domain error", async () => {
    harness.add.mockRejectedValue({ data: "Nickname ditolak." });
    render(<BadgeManagement />); fillManual();
    fireEvent.click(screen.getByRole("button", { name: "Tambah Badge" }));
    await waitFor(() => expect(harness.error).toHaveBeenCalledWith("Nickname ditolak."));
    expect((screen.getByPlaceholderText("SenjataRahasia") as HTMLInputElement).value).toBe("  Pak Login  ");
    expect((screen.getByPlaceholderText("MVP Season 1") as HTMLInputElement).value).toBe("  MVP S4  ");
    expect(harness.success).not.toHaveBeenCalled();
  });

  it("confirms auto award, retains failed inputs, then resets only its own successful form", async () => {
    render(<BadgeManagement />); fillManual();
    fireEvent.change(screen.getByPlaceholderText("pakloginpakseason2"), { target: { value: "  room-4  " } });
    fireEvent.change(screen.getByPlaceholderText("2"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("checkbox"));
    harness.confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "Auto-Award Sekarang" }));
    expect(harness.auto).not.toHaveBeenCalled();
    harness.auto.mockRejectedValueOnce({ data: "Tournament belum Finished." });
    fireEvent.click(screen.getByRole("button", { name: "Auto-Award Sekarang" }));
    await waitFor(() => expect(harness.error).toHaveBeenCalledWith("Tournament belum Finished."));
    expect((screen.getByPlaceholderText("pakloginpakseason2") as HTMLInputElement).value).toBe("  room-4  ");
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
    await waitFor(() => expect((screen.getByRole("button", { name: "Auto-Award Sekarang" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Auto-Award Sekarang" }));
    await waitFor(() => expect(harness.success).toHaveBeenCalledWith("Auto-award beres: 3 badge baru, 2 udah ada."));
    expect(harness.auto).toHaveBeenLastCalledWith({ roomCode: "room-4", season: 4, includeFinalists: true });
    expect((screen.getByPlaceholderText("pakloginpakseason2") as HTMLInputElement).value).toBe("");
    expect((screen.getByPlaceholderText("2") as HTMLInputElement).value).toBe("");
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
    expect((screen.getByPlaceholderText("SenjataRahasia") as HTMLInputElement).value).toBe("  Pak Login  ");
    expect(harness.add).not.toHaveBeenCalled();
  });

  it("requires confirmation before deleting the selected badge", async () => {
    harness.rows = [{ _id: "selected", nicknameNorm: "pak login", label: "MVP S4", tier: "mvp" }];
    render(<BadgeManagement />);
    harness.confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
    expect(harness.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
    await waitFor(() => expect(harness.remove).toHaveBeenCalledWith({ id: "selected" }));
    expect(harness.success).toHaveBeenCalledWith("Badge dihapus.");
  });
});
