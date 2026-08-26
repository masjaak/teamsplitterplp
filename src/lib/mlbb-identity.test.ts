import { describe, expect, it } from "vitest";
import { formatMlbbIdentity, parseLegacyMlbbIdentity, resolveMlbbIdentity } from "./mlbb-identity";

describe("MLBB identity compatibility", () => {
  it("parses only known legacy combined formats", () => {
    expect(parseLegacyMlbbIdentity("579604835 (8310)")).toEqual({
      mlbbId: "579604835",
      mlbbServerId: "8310",
    });
    expect(parseLegacyMlbbIdentity("579604835 (Server 8310)")).toEqual({
      mlbbId: "579604835",
      mlbbServerId: "8310",
    });
    expect(parseLegacyMlbbIdentity("579604835")).toBeNull();
    expect(parseLegacyMlbbIdentity("579604835 (unknown)")).toBeNull();
  });

  it("prefers canonical fields and formats missing server safely", () => {
    expect(
      resolveMlbbIdentity({
        mlbbId: "579604835",
        mlbbServerId: "8310",
        mobileLegendId: "legacy-id",
        mlbbServer: "legacy-server",
      }),
    ).toEqual({ mlbbId: "579604835", mlbbServerId: "8310" });
    expect(formatMlbbIdentity("579604835", undefined)).toBe("579604835");
    expect(formatMlbbIdentity("579604835", "8310")).toBe("579604835 (8310)");
    expect(formatMlbbIdentity(undefined, "8310")).toBe("-");
  });
});
