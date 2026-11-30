// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./components/LandingAssetEditor", () => ({
  LandingAssetEditor: ({ asset }: { asset: { slotKey: string } }) => (
    <input aria-label={`draft ${asset.slotKey}`} />
  ),
}));
vi.mock("./components/UpcomingEventAdminSection", () => ({
  UpcomingEventAdminSection: () => <p>slides</p>,
}));
import { LandingAssetsPanel } from "./components/LandingAssetsPanel";
afterEach(cleanup);

const asset = (slotKey: string) =>
  ({ slotKey, title: slotKey, section: "Community", isActive: true, hasImage: false }) as never;

describe("Landing Assets F9BJdH", () => {
  it("lists slots, shows one editor at a time and keeps unsaved input", () => {
    const assets = [asset("a"), asset("b")];
    render(
      <LandingAssetsPanel
        adminToken="t"
        assets={assets}
        upcomingEventSlides={[]}
        groupedAssets={[
          { section: "Community", helper: "", assets },
          { section: "Upcoming Event", helper: "", assets: [] },
        ]}
        initializing={false}
      />,
    );
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Aset visual",
      "Upcoming Event",
      "Status aset",
    ]);
    const table = screen.getByRole("table", { name: "Aset visual" });
    const editorOf = (key: string) => screen.getByLabelText(`draft ${key}`) as HTMLInputElement;
    expect(editorOf("a").parentElement!.hidden).toBe(false);
    expect(editorOf("b").parentElement!.hidden).toBe(true);
    fireEvent.change(editorOf("a"), { target: { value: "belum disimpan" } });
    fireEvent.click(within(table).getByRole("button", { name: "Edit aset b" }));
    expect(editorOf("b").parentElement!.hidden).toBe(false);
    fireEvent.click(within(table).getByRole("button", { name: "Edit aset a" }));
    expect(editorOf("a").value).toBe("belum disimpan");
  });
});
