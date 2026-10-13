import { anyApi } from "convex/server";
import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test } from "./fixtures";
import { createBackendE2EClient } from "./dev-convex-client";

function requiredEnvironment(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`BLOCKED: missing E2E variable ${name}`);
  return value;
}

test("reads the admin notification inbox on the verified development deployment", async () => {
  test.setTimeout(90_000);
  const { client, close } = createBackendE2EClient();
  let adminToken = "";
  try {
    const session = await client.action(anyApi.auth.loginAdmin, {
      username: requiredEnvironment("PLP_E2E_SUPERADMIN_USERNAME"),
      password: requiredEnvironment("PLP_E2E_SUPERADMIN_PASSWORD"),
    });
    adminToken = session.token;

    const unread = await client.query(anyApi.notifications.listAdminMine, {
      adminToken,
      filter: "unread",
      paginationOpts: { numItems: 8, cursor: null },
    });
    const history = await client.query(anyApi.notifications.listAdminMine, {
      adminToken,
      filter: "all",
      paginationOpts: { numItems: 20, cursor: null },
    });
    const summary = await client.query(anyApi.notifications.adminUnreadSummary, { adminToken });

    expect(Array.isArray(unread.page)).toBe(true);
    expect(Array.isArray(history.page)).toBe(true);
    expect(summary.count).toBeGreaterThanOrEqual(0);
    console.log(
      `ADMIN_INBOX_READBACK unread=${unread.page.length} history=${history.page.length} summary=${summary.count}`,
    );
  } finally {
    if (adminToken) {
      await client.mutation(anyApi.auth.revokeAdminSession, { token: adminToken });
      await expect(
        client.query(anyApi.auth.getCurrentAdminAccess, { adminToken }),
      ).resolves.toBeNull();
    }
    await close();
  }
});

test("admin shell notification subscription remains error-free in the browser", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const runtimeErrors: string[] = [];
  let observedInboxQuery = false;
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") runtimeErrors.push(message.text());
  });
  page.on("websocket", (socket) => {
    if (new URL(socket.url()).hostname !== "formal-peccary-255.convex.cloud") return;
    socket.on("framesent", (frame) => {
      let message: { modifications?: Array<{ type?: string; udfPath?: string; args?: unknown[] }> };
      try {
        const raw =
          typeof frame.payload === "string" ? frame.payload : frame.payload.toString("utf8");
        message = JSON.parse(raw) as typeof message;
      } catch {
        return;
      }
      for (const modification of message.modifications ?? []) {
        if (modification.type !== "Add" || modification.udfPath !== "notifications:listAdminMine") {
          continue;
        }
        const args = modification.args?.[0] as
          { filter?: string; paginationOpts?: { numItems?: number; cursor?: unknown } } | undefined;
        const pagination = args?.paginationOpts;
        observedInboxQuery = true;
        console.log(
          `ADMIN_INBOX_WEBSOCKET_QUERY ${JSON.stringify({
            filter: args?.filter ?? null,
            numItems: pagination?.numItems ?? null,
            cursorIsNull: pagination?.cursor === null,
            cursorType: pagination?.cursor === null ? "null" : typeof pagination?.cursor,
          })}`,
        );
      }
    });
  });

  const { client, close } = createBackendE2EClient();
  let adminToken = "";
  try {
    await setupClerkTestingToken({ page });
    await page.goto("/admin/tournaments/new");
    await page
      .getByPlaceholder("Username")
      .fill(requiredEnvironment("PLP_E2E_SUPERADMIN_USERNAME"));
    await page
      .getByPlaceholder("Password")
      .fill(requiredEnvironment("PLP_E2E_SUPERADMIN_PASSWORD"));
    await page.getByRole("button", { name: "Masuk Dashboard" }).click();
    await expect(page.getByPlaceholder("Contoh: PLP Community Cup")).toBeVisible({
      timeout: 30_000,
    });
    const rawSession = await page.evaluate(() =>
      window.sessionStorage.getItem("plp-admin-session-v1"),
    );
    adminToken = rawSession ? ((JSON.parse(rawSession) as { token?: string }).token ?? "") : "";
    expect(adminToken.length).toBeGreaterThan(0);

    await page.waitForTimeout(3_000);
    expect(observedInboxQuery).toBe(true);
    expect(runtimeErrors).toEqual([]);
  } finally {
    try {
      if (adminToken) {
        await client.mutation(anyApi.auth.revokeAdminSession, { token: adminToken });
        await expect(
          client.query(anyApi.auth.getCurrentAdminAccess, { adminToken }),
        ).resolves.toBeNull();
      }
    } finally {
      await close();
    }
  }
});
