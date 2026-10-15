import { clerk } from "@clerk/testing/playwright";
import { anyApi } from "convex/server";
import { expect, test } from "./fixtures";
import { createBackendE2EClient } from "./dev-convex-client";

type ClerkWindow = Window & {
  Clerk?: {
    user?: { id?: string };
    session?: {
      id?: string;
      getToken: (options?: { template?: string }) => Promise<string | null>;
    };
  };
};

function requiredEnvironment(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`BLOCKED: missing E2E variable ${name}`);
  return value;
}

test("authenticates and signs out one Clerk development test member", async ({ page }) => {
  test.setTimeout(90_000);
  const memberEmail = requiredEnvironment("PLP_E2E_MEMBER_A_EMAIL");
  const expectedUserId = requiredEnvironment("PLP_E2E_MEMBER_A_CLERK_USER_ID");

  page.on("requestfailed", (request) => {
    let origin = "unknown-origin";
    try {
      origin = new URL(request.url()).origin;
    } catch {
      // Keep diagnostic output free of full request URLs and query values.
    }
    console.log(
      `MEMBER_AUTH_REQUEST_FAILED ${origin} ${request.failure()?.errorText ?? "unknown"}`,
    );
  });
  await page.goto("/sign-in");
  await clerk.signIn({
    page,
    signInParams: { strategy: "email_code", identifier: memberEmail },
  });

  await page.waitForFunction(
    () =>
      Boolean(
        (window as ClerkWindow).Clerk?.user?.id && (window as ClerkWindow).Clerk?.session?.id,
      ),
    undefined,
    { timeout: 30_000 },
  );
  const userId = await page.evaluate(() => (window as ClerkWindow).Clerk?.user?.id ?? null);
  expect(userId).toBe(expectedUserId);
  console.log("MEMBER_AUTH_SESSION_ESTABLISHED");

  const convexToken = await page.evaluate(async () => {
    const session = (window as ClerkWindow).Clerk?.session;
    return session ? session.getToken({ template: "convex" }) : null;
  });
  if (!convexToken) throw new Error("Clerk development session did not return a Convex JWT.");
  const { client, close } = createBackendE2EClient();
  try {
    client.setAuth(convexToken);
    await expect(
      client.query(anyApi.profiles.getMyProfile, { clerkUserId: expectedUserId }),
    ).resolves.toBeNull();
    console.log("MEMBER_AUTH_CONVEX_IDENTITY_VERIFIED");
  } finally {
    client.clearAuth();
    await close();
  }

  await clerk.signOut({ page });
  await page.waitForFunction(() => !(window as ClerkWindow).Clerk?.session?.id, undefined, {
    timeout: 15_000,
  });
  console.log("MEMBER_AUTH_SESSION_REVOKED");
});
