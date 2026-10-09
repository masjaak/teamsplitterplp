/** @vitest-environment happy-dom */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ProfileForm } from "./ProfileForm";

describe("ProfileForm submit errors", () => {
  it("keeps staged field owners connected through review and submit", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <ProfileForm
        initial={{
          displayName: "Pak Login",
          whatsappName: "628123456789",
          ingameNickname: "PakLogin",
          mlbbId: "12345678",
          mlbbServerId: "1234",
          mainRole: "EXP",
          secondaryRole: "Mid",
          currentRank: "Epic",
          province: "Jawa Barat",
          cityOrRegency: "Bandung",
          reasonToJoin: "Mabar",
          cultureConsent: true,
          notificationConsent: true,
          alreadyJoinedCommunityGroup: "no",
          maritalStatus: "married",
          eligibilityAttested: true,
        }}
        staged
        onSubmit={onSubmit}
      />,
    );
    const form = container.querySelector("form");

    fireEvent.change(screen.getByPlaceholderText("Contoh: Reza"), {
      target: { value: "Pak Baru" },
    });
    fireEvent.submit(form!);
    expect(screen.getByText("Biar Admin lebih kenal")).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("Tulis singkat aja pak..."), {
      target: { value: "Mabar Bareng" },
    });
    fireEvent.submit(form!);
    expect(screen.getByText("Cek sekali lagi, pak")).toBeTruthy();
    expect(screen.getByText("Pak Baru")).toBeTruthy();
    expect(screen.getByText("Mabar Bareng")).toBeTruthy();

    fireEvent.submit(form!);
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ displayName: "Pak Baru", reasonToJoin: "Mabar Bareng" }),
      ),
    );
  });

  it("keeps backend errors local and allows a retry", async () => {
    const onSubmit = vi.fn().mockRejectedValue({ data: "Nickname sudah digunakan." });
    const { container } = render(
      <ProfileForm
        initial={{
          displayName: "Pak Login",
          whatsappName: "628123456789",
          ingameNickname: "PakLogin",
          mlbbId: "12345678",
          mlbbServerId: "1234",
          mainRole: "EXP",
          secondaryRole: "Mid",
          currentRank: "Epic",
          province: "Jawa Barat",
          cityOrRegency: "Bandung",
          reasonToJoin: "Mabar",
          cultureConsent: true,
          notificationConsent: true,
          alreadyJoinedCommunityGroup: "no",
        }}
        onSubmit={onSubmit}
      />,
    );
    const form = container.querySelector("form");

    expect(form).not.toBeNull();
    fireEvent.submit(form!);

    const error = await screen.findByRole("alert");
    expect(error.textContent).toContain("Nickname sudah digunakan.");
    expect(onSubmit).toHaveBeenCalledTimes(1);

    fireEvent.submit(form!);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
  });
});
