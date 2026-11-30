// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
const state = vi.hoisted(() => ({
  mine: {} as unknown,
  options: [] as unknown,
  submit: vi.fn(),
  upload: vi.fn(),
  optimize: vi.fn(),
  respond: vi.fn(),
  finalize: vi.fn(),
}));
vi.mock("@clerk/tanstack-react-start", () => ({
  useUser: () => ({ user: { id: "captain" }, isLoaded: true }),
  useClerk: () => ({ openSignIn: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useQuery: (ref: unknown) =>
    getFunctionName(ref as never).endsWith("getMine") ? state.mine : state.options,
  useMutation: (ref: unknown) => {
    const name = getFunctionName(ref as never);
    if (name.endsWith("submit")) return state.submit;
    if (name.endsWith("respondInvitation")) return state.respond;
    if (name.endsWith("finalize")) return state.finalize;
    return vi.fn();
  },
}));
vi.mock("@/lib/community-image-upload", () => ({ uploadCommunityImage: state.upload }));
vi.mock("@/lib/compress-image", () => ({ optimizeLogoImage: state.optimize }));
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
  invitations: [],
};
const readiness = (over = {}) => ({
  accepted: 1,
  pending: 0,
  rejected: 0,
  expired: 0,
  total: 1,
  ready: true,
  ...over,
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe("member squad registration", () => {
  it("explains ineligibility instead of showing the form", () => {
    state.mine = { eligible: false };
    render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
    expect(screen.getByText(/member PLP terverifikasi/)).toBeTruthy();
  });

  it("blocks sending invitations until name, logo and full roster are present", () => {
    state.mine = { ...base, squad: null };
    state.options = [{ _id: "p2", ingameNickname: "Two", mainRole: "Mid", currentRank: "Epic" }];
    render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
    const submit = screen.getByRole("button", { name: "Kirim Undangan" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(screen.getByText("Isi nama squad.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Nama squad"), { target: { value: "Kopi" } });
    expect(screen.getByText("Upload logo squad.")).toBeTruthy();
    expect(screen.getByText(/Pemain utama 1\/5/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Two sebagai pemain utama" }));
    expect(screen.getByText(/Pemain utama 2\/5/)).toBeTruthy();
  });

  it("restores an unsent squad draft per event after the form remounts", async () => {
    state.mine = { ...base, squad: null };
    state.options = [{ _id: "p2", ingameNickname: "Two", mainRole: "Mid", currentRank: "Epic" }];
    const first = render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
    fireEvent.change(screen.getByLabelText("Nama squad"), { target: { value: "Kopi" } });
    fireEvent.click(screen.getByRole("button", { name: "Two sebagai pemain utama" }));
    first.unmount();
    render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
    expect((screen.getByLabelText("Nama squad") as HTMLInputElement).value).toBe("Kopi");
    expect(screen.getByText(/Pemain utama 2\/5/)).toBeTruthy();
    cleanup();
    render(<SquadRegistrationCard roomId="room" tournamentId="other" />);
    expect((screen.getByLabelText("Nama squad") as HTMLInputElement).value).toBe("");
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
        consentModel: "invitation",
        readiness: readiness(),
        invitations: [],
      },
    };
    render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
    expect(screen.getByText("Menunggu review admin")).toBeTruthy();
    expect(screen.getByText(/Slot tersisa: 5 dari 8/)).toBeTruthy();
    expect(screen.getByRole("img", { name: "Logo Kopi" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit squad" })).toBeTruthy();
  });

  it("shows per-member invitation status and enables finalize only when everyone accepted", () => {
    const squad = {
      _id: "s",
      name: "Kopi",
      status: "draft",
      logoUrl: null,
      logoStorageId: "x",
      captain: { _id: "me", ingameNickname: "Cap" },
      players: [
        { _id: "me", ingameNickname: "Cap" },
        { _id: "p2", ingameNickname: "Two" },
      ],
      substitutes: [{ _id: "p3", ingameNickname: "Three" }],
      disputedCount: 0,
      isCaptain: true,
      consentModel: "invitation",
      readiness: readiness({ accepted: 1, pending: 1, rejected: 1, total: 3, ready: false }),
      invitations: [
        { profileId: "me", role: "player", status: "accepted", expiresAt: 0, displayName: "Cap" },
        { profileId: "p2", role: "player", status: "pending", expiresAt: 0, displayName: "Two" },
        { profileId: "p3", role: "substitute", status: "rejected", expiresAt: 0, displayName: "Three" },
      ],
    };
    state.mine = { ...base, squad };
    render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
    expect(screen.getByText("Menunggu konfirmasi pemain")).toBeTruthy();
    expect(screen.getByText("Pemain Cadangan")).toBeTruthy();
    expect(screen.getByTestId("squad-readiness").textContent).toMatch(/1 dari 3.*1 menunggu.*1 menolak/);
    const finalize = screen.getByRole("button", { name: "Finalisasi pendaftaran" }) as HTMLButtonElement;
    expect(finalize.disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Ganti pemain" })).toBeTruthy();
    cleanup();
    state.mine = { ...base, squad: { ...squad, readiness: readiness({ total: 3, accepted: 3 }) } };
    render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
    fireEvent.click(screen.getByRole("button", { name: "Finalisasi pendaftaran" }));
    expect(state.finalize).toHaveBeenCalledWith({ squadId: "s" });
  });

  it("lets an invited member accept or decline without filling a form", async () => {
    state.mine = {
      ...base,
      squad: null,
      invitations: [
        {
          squadId: "s9",
          squadName: "Kopi",
          logoUrl: null,
          captainName: "Cap",
          eventName: "Squad Clash",
          matchAt: null,
          role: "substitute",
          status: "pending",
          expiresAt: Date.now() + 1000,
        },
      ],
    };
    render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
    expect(
      screen.getByText(/Kamu diundang oleh Cap untuk bergabung dengan Kopi sebagai Pemain Cadangan di Squad Clash/),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Nama squad")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Terima Undangan" }));
    expect(state.respond).toHaveBeenCalledWith({ squadId: "s9", accept: true });
    const decline = screen.getByRole("button", { name: "Tolak Undangan" }) as HTMLButtonElement;
    await waitFor(() => expect(decline.disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Tolak Undangan" }));
    expect(state.respond).toHaveBeenCalledWith({ squadId: "s9", accept: false });
  });

  describe("logo upload (automatic optimization)", () => {
    const file = (size: number, type = "image/png", name = "logo") =>
      new File([new Uint8Array(size)], name, { type });
    const pick = (f: File) =>
      fireEvent.change(screen.getByLabelText("Pilih logo", { selector: "input" }), {
        target: { files: [f] },
      });
    const open = () => {
      state.mine = { ...base, squad: null };
      state.options = [];
      URL.createObjectURL = () => "blob:preview";
      state.optimize.mockReset().mockImplementation(async (f: File) => {
        if (f.name === "corrupt") throw new Error("File ini bukan gambar yang bisa dibaca browser.");
        return new File([new Uint8Array(100)], "logo.webp", { type: "image/webp" });
      });
      render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
      expect(screen.getByText(/disesuaikan otomatis/)).toBeTruthy();
    };

    it.each([
      ["a 3 MB phone JPG with an uppercase extension", file(3_000_000, "image/jpeg", "IMG_01.JPG")],
      ["a file with no MIME type", file(1000, "", "logo")],
      ["a 2 MB PNG", file(2_097_152)],
    ])("optimizes and uploads %s", async (_label, source) => {
      state.upload.mockReset().mockResolvedValue("storage-1");
      open();
      pick(source);
      await waitFor(() => expect(state.upload).toHaveBeenCalledTimes(1));
      expect(state.optimize).toHaveBeenCalledWith(source);
      expect((state.upload.mock.calls[0][0] as File).type).toBe("image/webp");
      await screen.findByRole("img", { name: /Logo/ });
    });

    it("rejects an undecodable file before uploading", async () => {
      state.upload.mockReset();
      open();
      pick(file(10, "image/png", "corrupt"));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/bukan gambar/)));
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
