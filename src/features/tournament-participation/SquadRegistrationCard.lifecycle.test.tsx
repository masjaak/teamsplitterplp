// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
const state = vi.hoisted(() => ({
  mine: {} as unknown,
  options: [] as unknown,
  submit: vi.fn(),
  upload: vi.fn(),
}));
vi.mock("@clerk/tanstack-react-start", () => ({
  useUser: () => ({ user: { id: "captain" }, isLoaded: true }),
  useClerk: () => ({ openSignIn: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useQuery: (ref: unknown) =>
    getFunctionName(ref as never).endsWith("getMine") ? state.mine : state.options,
  useMutation: (ref: unknown) =>
    getFunctionName(ref as never).endsWith("submit") ? state.submit : vi.fn(),
}));
vi.mock("@/lib/community-image-upload", () => ({ uploadCommunityImage: state.upload }));
import { toast } from "sonner";
import { waitFor } from "@testing-library/react";
import { SquadRegistrationCard } from "./SquadRegistrationCard";

const base = {
  eligible: true,
  myProfileId: "me",
  rules: { activePlayers: 5, maxSubstitutes: 2 },
  capacity: 8,
  approvedCount: 3,
  canEdit: true,
};
afterEach(cleanup);

describe("member squad registration", () => {
  it("explains ineligibility instead of showing the form", () => {
    state.mine = { eligible: false };
    render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
    expect(screen.getByText(/member PLP terverifikasi/)).toBeTruthy();
  });

  it("blocks submit until name, logo, full roster and consent are present", () => {
    state.mine = { ...base, squad: null };
    state.options = [{ _id: "p2", ingameNickname: "Two", mainRole: "Mid", currentRank: "Epic" }];
    render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
    const submit = screen.getByRole("button", { name: "Kirim pendaftaran" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(screen.getByText("Isi nama squad.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Nama squad"), { target: { value: "Kopi" } });
    expect(screen.getByText("Upload logo squad.")).toBeTruthy();
    expect(screen.getByText(/Pemain utama 1\/5/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Two sebagai pemain utama" }));
    expect(screen.getByText(/Pemain utama 2\/5/)).toBeTruthy();
  });

  it("shows status, roster and remaining slots for a pending squad", () => {
    state.mine = {
      ...base,
      squad: {
        _id: "s",
        name: "Kopi",
        status: "pending",
        logoUrl: null,
        logoStorageId: "x",
        captain: { _id: "me", ingameNickname: "Cap" },
        players: [{ _id: "me", ingameNickname: "Cap" }],
        substitutes: [],
        disputedCount: 0,
        isCaptain: true,
      },
    };
    render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
    expect(screen.getByText("Menunggu review admin")).toBeTruthy();
    expect(screen.getByText(/Slot tersisa: 5 dari 8/)).toBeTruthy();
    expect(screen.getByRole("img", { name: "Logo Kopi" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit squad" })).toBeTruthy();
  });

  describe("logo upload (2 MB = 2,097,152 bytes)", () => {
    const file = (size: number, type = "image/png") =>
      new File([new Uint8Array(size)], "logo", { type });
    const pick = (f: File) =>
      fireEvent.change(screen.getByLabelText("Pilih logo", { selector: "input" }), {
        target: { files: [f] },
      });
    const open = () => {
      state.mine = { ...base, squad: null };
      state.options = [];
      URL.createObjectURL = () => "blob:preview";
      // Decoding is stubbed: name "corrupt" fails like a broken image would in a real browser.
      globalThis.createImageBitmap = (async (f: File) => {
        if (f.name === "corrupt") throw new Error("decode");
        return { close() {} };
      }) as never;
      render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
      expect(screen.getByText(/Maksimal 2 MB/)).toBeTruthy();
    };

    it.each([512 * 1024, 1_500_000, 2_097_152])("uploads a %i-byte PNG", async (size) => {
      state.upload.mockReset().mockResolvedValue("storage-1");
      open();
      pick(file(size));
      await waitFor(() => expect(state.upload).toHaveBeenCalledTimes(1));
      await screen.findByRole("img", { name: /Logo/ });
    });

    it("rejects a file over 2 MB and an unsupported format without uploading", () => {
      state.upload.mockReset();
      open();
      pick(file(2_097_153));
      expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/maksimal 2 MB/));
      pick(file(100, "image/gif"));
      expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/PNG, JPG, atau WebP/));
      expect(state.upload).not.toHaveBeenCalled();
    });

    it("rejects a corrupted image before uploading", async () => {
      state.upload.mockReset();
      open();
      pick(new File([new Uint8Array(10)], "corrupt", { type: "image/png" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/rusak/)));
      expect(state.upload).not.toHaveBeenCalled();
    });

    it("keeps the form usable after a failed upload so the member can retry", async () => {
      state.upload
        .mockReset()
        .mockRejectedValueOnce(new Error("Upload gambar gagal."))
        .mockResolvedValue("storage-2");
      open();
      pick(file(1000));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Upload gambar gagal."));
      expect(screen.queryByRole("img", { name: /Logo/ })).toBeNull();
      pick(file(1000));
      await screen.findByRole("img", { name: /Logo/ });
    });
  });
});
