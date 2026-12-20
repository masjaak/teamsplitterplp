// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { HubLinkButton } from "./HubLinkButton";

const getToken = vi.hoisted(() => vi.fn());
vi.mock("@clerk/tanstack-react-start", () => ({ useAuth: () => ({ getToken }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("requests a signed link with the runtime token and opens PLP Hub", async () => {
  getToken.mockResolvedValue("jwt-fixture");
  const assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign });
  const fetcher = vi.fn(async () =>
    Response.json({ url: "https://plp-hub.pakloginpak.workers.dev/?hubungkan=a.b" }),
  );
  vi.stubGlobal("fetch", fetcher);
  render(<HubLinkButton />);
  fireEvent.click(screen.getByRole("button", { name: "Hubungkan ke PLP HUB" }));
  await waitFor(() =>
    expect(assign).toHaveBeenCalledWith("https://plp-hub.pakloginpak.workers.dev/?hubungkan=a.b"),
  );
  expect(getToken).toHaveBeenCalledWith({ template: "convex" });
  expect(fetcher).toHaveBeenCalledWith(
    "/api/hub/link",
    expect.objectContaining({ method: "POST", headers: { Authorization: "Bearer jwt-fixture" } }),
  );
});

it("shows the server message and re-enables the button when linking is refused", async () => {
  getToken.mockResolvedValue("jwt-fixture");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ error: "Akun ini belum menjadi member PLP terverifikasi." }, { status: 404 }),
    ),
  );
  render(<HubLinkButton />);
  const button = screen.getByRole("button", { name: "Hubungkan ke PLP HUB" });
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "Akun ini belum menjadi member PLP terverifikasi.",
  );
  expect((button as HTMLButtonElement).disabled).toBe(false);
});

it("refuses to open anything but the PLP Hub origin", async () => {
  getToken.mockResolvedValue("jwt-fixture");
  const assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ url: "https://evil.example/?hubungkan=a.b" })),
  );
  render(<HubLinkButton />);
  fireEvent.click(screen.getByRole("button", { name: "Hubungkan ke PLP HUB" }));
  await screen.findByRole("alert");
  expect(assign).not.toHaveBeenCalled();
});
