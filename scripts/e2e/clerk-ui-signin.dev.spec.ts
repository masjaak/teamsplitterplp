import { anyApi } from "convex/server";
import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test } from "./fixtures";
import { createBackendE2EClient } from "./dev-convex-client";

type ClerkWindow = Window & {
  Clerk?: {
    user?: { id?: string };
    session?: {
      id?: string;
      getToken: (options?: { template?: string }) => Promise<string | null>;
    };
    signOut: () => Promise<void>;
  };
};

function requiredEnvironment(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`BLOCKED: missing E2E variable ${name}`);
  return value;
}

function redactMessage(message: string) {
  return message
    .replace(/__clerk_testing_token=[^&\s]*/gi, "__clerk_testing_token=[redacted]")
    .replace(/sk_(?:test|live)_[a-z0-9_-]+/gi, "[redacted-clerk-secret]");
}

test("Clerk development sign-in UI establishes a persistent member session", async ({ page }) => {
  test.setTimeout(120_000);
  const email = requiredEnvironment("PLP_E2E_MEMBER_A_EMAIL");
  const expectedUserId = requiredEnvironment("PLP_E2E_MEMBER_A_CLERK_USER_ID");
  const pageErrors: string[] = [];

  page.on("pageerror", (error) => pageErrors.push(redactMessage(error.message)));
  page.on("console", (message) => {
    if (message.type() === "error") pageErrors.push(redactMessage(message.text()));
  });
  await setupClerkTestingToken({ page });
  await page.goto("/sign-in", { waitUntil: "domcontentloaded" });
  const identifierInput = page.getByPlaceholder("Masukkan email atau username");
  await expect(identifierInput).toBeVisible({ timeout: 30_000 });
  await identifierInput.fill(email);
  await page.getByRole("button", { name: "Lanjut", exact: true }).click();

  const useAnotherMethod = page.getByRole("link", { name: /use another method/i });
  await expect(useAnotherMethod).toBeVisible({ timeout: 30_000 });
  await useAnotherMethod.click();

  const emailCodeButton = page.getByRole("button", { name: /email.*code|code.*email/i });
  const emailCodeLink = page.getByRole("link", { name: /email.*code|code.*email/i });
  if (await emailCodeButton.count()) {
    await emailCodeButton.first().click();
  } else if (await emailCodeLink.count()) {
    await emailCodeLink.first().click();
  } else {
    throw new Error("Clerk sign-in UI did not offer an email-code strategy.");
  }

  const emailVerificationInput = page.getByRole("textbox", { name: /verification code/i });
  await expect(emailVerificationInput).toBeVisible({ timeout: 30_000 });
  const resendEmailCodeButton = page.getByRole("button", {
    name: /Didn't receive a code\? Resend/i,
  });
  await expect(resendEmailCodeButton).toBeVisible();
  await resendEmailCodeButton.click();
  await expect(resendEmailCodeButton).toBeDisabled({ timeout: 15_000 });

  await emailVerificationInput.pressSequentially("424242");
  const enteredCode = await emailVerificationInput.inputValue();
  if (enteredCode !== "424242") {
    throw new Error(`Clerk test verification field received ${enteredCode.length} of 6 digits.`);
  }
  await page.waitForTimeout(500);
  if (await emailVerificationInput.isVisible().catch(() => false)) {
    const verificationContinueButton = page.getByRole("button", {
      name: "Lanjut",
      exact: true,
    });
    if (await verificationContinueButton.isEnabled()) await verificationContinueButton.click();
  }
  await page.waitForFunction(
    (userId) =>
      (window as ClerkWindow).Clerk?.user?.id === userId &&
      Boolean((window as ClerkWindow).Clerk?.session?.id),
    expectedUserId,
    { timeout: 30_000 },
  );

  const convexToken = await page.evaluate(
    async () => (window as ClerkWindow).Clerk?.session?.getToken({ template: "convex" }) ?? null,
  );
  if (!convexToken) throw new Error("Clerk development UI did not return a Convex JWT.");

  const { client, close } = createBackendE2EClient();
  try {
    client.setAuth(convexToken);
    await expect(
      client.query(anyApi.profiles.getMyProfile, { clerkUserId: expectedUserId }),
    ).resolves.toBeNull();
  } finally {
    client.clearAuth();
    await close();
  }

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    (userId) =>
      (window as ClerkWindow).Clerk?.user?.id === userId &&
      Boolean((window as ClerkWindow).Clerk?.session?.id),
    expectedUserId,
    { timeout: 30_000 },
  );

  await page.evaluate(async () => (window as ClerkWindow).Clerk?.signOut());
  await page.waitForFunction(() => !(window as ClerkWindow).Clerk?.session?.id, undefined, {
    timeout: 15_000,
  });
  await page.goto("/profile", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Daftar dulu Pak" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole("heading", { name: "Lengkapi Profil" })).not.toBeVisible();
  expect(pageErrors).toEqual([]);
  console.log(
    "CLERK_UI_SIGNIN PASS; email-code UI, session persistence, Convex subject, sign-out, protected profile gate verified",
  );
});
