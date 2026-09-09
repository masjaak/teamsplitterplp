import { describe, expect, it } from "vitest";
import {
  getHermesFeatureControlState,
  getHermesFeatureControlText,
  type HermesOpsFeature,
} from "./hermes-ops";

const feature = (overrides: Partial<HermesOpsFeature> = {}): HermesOpsFeature => ({
  featureKey: "admin_bridge",
  category: "Operations",
  label: "Admin Bridge",
  description: "Mengirim event operasional Pakloginpakintern ke grup admin (Guardian).",
  availabilityReason: "Worker belum melaporkan capability Admin Bridge.",
  available: true,
  defaultEnabled: true,
  configuredEnabled: true,
  enabled: true,
  updatedAt: null,
  ...overrides,
});
describe("Hermes feature control state machine", () => {
  it.each([
    [feature(), "on", "Aktif", true],
    [feature({ enabled: false, configuredEnabled: false }), "off", "Nonaktif", true],
    [feature({ available: false, enabled: false }), "unavailable", "Tidak tersedia", false],
  ] as const)("resolves %s to %s", (current, state, label, interactive) => {
    expect(getHermesFeatureControlState(current, false)).toBe(state);
    expect(getHermesFeatureControlText(current, false)).toMatchObject({ label, interactive });
  });

  it("keeps saving explicit and non-interactive until the canonical mutation settles", () => {
    const current = feature({ enabled: false, configuredEnabled: false });
    expect(getHermesFeatureControlState(current, true)).toBe("saving");
    expect(getHermesFeatureControlText(current, true)).toMatchObject({
      label: "Menyimpan…",
      interactive: false,
    });
  });

  it("keeps Admin Bridge meaning tied to the Intern → Guardian route", () => {
    expect(feature().description).toContain("Pakloginpakintern");
    expect(feature().description).toContain("Guardian");
  });
});
