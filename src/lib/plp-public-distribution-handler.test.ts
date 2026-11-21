import { describe, expect, it, vi } from "vitest";
import { createPublicDistributionHandler } from "../../supabase/functions/plp-public-distribution/handler";

const env = {
  SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service_role_test_key",
};

const source = {
  signedUsers: [],
  profiles: [
    {
      _id: "profiles:private-one",
      clerkUserId: "user_private_one",
      ingameNickname: "Alpha",
      displayName: "private@example.com",
      plpUsername: "alpha",
      memberStatus: "verified_member",
      province: "Jawa Barat",
      cityOrRegency: "Bandung",
      updatedAt: 1,
    },
    {
      _id: "profiles:private-two",
      clerkUserId: "user_private_two",
      ingameNickname: "",
      displayName: "person@example.com",
      plpUsername: "",
      memberStatus: "verified_member",
      province: "Jawa Barat",
      cityOrRegency: "Bandung",
      updatedAt: 2,
    },
    {
      _id: "profiles:pending",
      clerkUserId: "user_pending",
      ingameNickname: "Pending",
      memberStatus: "pending_review",
      province: "Jawa Barat",
      cityOrRegency: "Bandung",
      updatedAt: 3,
    },
  ],
  memberRows: [],
  previousData: {
    cities: [
      {
        city: "Bandung",
        province: "Jawa Barat",
        count: 4,
        lat: -6.9175,
        lng: 107.6191,
        members: ["private@example.com"],
        profileId: "profiles:private-one",
      },
    ],
    provinces: [{ province: "Jawa Barat", count: 4, profileId: "profiles:private-one" }],
  },
};

describe("Supabase public distribution Edge contract", () => {
  it("returns only live aggregates, safe city names, and sanitized previous data", async () => {
    const sourceFetch = vi.fn(async () => source);
    const handler = createPublicDistributionHandler({ env, source: sourceFetch });
    const summaryResponse = await handler(
      new Request("https://edge.test/plp-public-distribution?view=summary"),
    );
    expect(summaryResponse.status).toBe(200);
    const summary = await summaryResponse.json();
    expect(summary.live.totalMembers).toBe(2);
    expect(summary.live.totalCities).toBe(1);
    expect(summary.live.cities[0].members).toEqual([]);
    expect(summary.previousData.cities[0].members).toEqual([]);
    expect(JSON.stringify(summary)).not.toContain("profiles:private-one");
    expect(JSON.stringify(summary)).not.toContain("user_private_one");
    expect(JSON.stringify(summary)).not.toContain("private@example.com");
    expect(JSON.stringify(summary)).not.toContain("profileId");

    const locationId = summary.live.cities[0].locationId;
    const cityResponse = await handler(
      new Request(
        `https://edge.test/plp-public-distribution?view=city&locationId=${encodeURIComponent(locationId)}`,
      ),
    );
    expect(cityResponse.status).toBe(200);
    const city = await cityResponse.json();
    expect(city).toMatchObject({
      city: "Bandung",
      province: "Jawa Barat",
      aggregateCount: 2,
      visibleMemberCount: 2,
      members: ["Alpha", "Member PLP"],
    });
    expect(JSON.stringify(city)).not.toContain("profiles:private-one");
    expect(JSON.stringify(city)).not.toContain("user_private_one");
    expect(JSON.stringify(city)).not.toContain("private@example.com");
    expect(sourceFetch).toHaveBeenCalledTimes(2);
  });

  it("fails closed for wrong project, missing service key, malformed input, and source errors", async () => {
    const sourceFetch = vi.fn(async () => source);
    const wrongProject = createPublicDistributionHandler({
      env: { ...env, SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co" },
      source: sourceFetch,
    });
    expect((await wrongProject(new Request("https://edge.test/?view=summary"))).status).toBe(503);

    const missingKey = createPublicDistributionHandler({
      env: { SUPABASE_URL: env.SUPABASE_URL },
      source: sourceFetch,
    });
    expect((await missingKey(new Request("https://edge.test/?view=summary"))).status).toBe(503);

    const handler = createPublicDistributionHandler({ env, source: sourceFetch });
    expect((await handler(new Request("https://edge.test/?view=unknown"))).status).toBe(400);
    expect((await handler(new Request("https://edge.test/?view=city"))).status).toBe(400);
    expect((await handler(new Request("https://edge.test/", { method: "POST" }))).status).toBe(405);

    const failed = createPublicDistributionHandler({
      env,
      source: async () => {
        throw new Error("private database detail");
      },
    });
    const response = await failed(new Request("https://edge.test/?view=summary"));
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("private database detail");

    const tooManyRows = createPublicDistributionHandler({
      env,
      source: async () => ({
        ...source,
        memberRows: Array.from({ length: 5_001 }, (_, index) => ({ id: `row-${index}` })),
      }),
    });
    expect((await tooManyRows(new Request("https://edge.test/?view=summary"))).status).toBe(502);

    const badPreviousData = createPublicDistributionHandler({
      env,
      source: async () => ({ ...source, previousData: { cities: [null], provinces: [] } }),
    });
    const liveStillAvailable = await badPreviousData(
      new Request("https://edge.test/?view=summary"),
    );
    expect(liveStillAvailable.status).toBe(200);
    expect((await liveStillAvailable.json()).previousData).toEqual({ cities: [], provinces: [] });
  });
});
