import { describe, expect, it } from "vitest";
import { runSerializable } from "../../supabase/runtime/transaction";

// Fake postgres.js: begin() runs the callback with a tx tag; a tx is "aborted" once a statement failed.
function fakeSql(script: Array<"ok" | "serialization" | "swallowed">) {
  let attempt = 0;
  const begin = async (_mode: string, fn: (tx: any) => Promise<unknown>) => {
    const step = script[attempt++] ?? "ok";
    let aborted = false;
    const tx = (strings: TemplateStringsArray) => {
      if (aborted) return Promise.reject(Object.assign(new Error("aborted"), { code: "25P02" }));
      if (strings.join("").includes("work") && step !== "ok") {
        aborted = true;
        return Promise.reject(Object.assign(new Error("could not serialize"), { code: "40001" }));
      }
      return Promise.resolve([]);
    };
    return await fn(tx);
  };
  return { sql: { begin }, attempts: () => attempt };
}

describe("runSerializable", () => {
  it("retries a serialization failure that reaches the runtime", async () => {
    const { sql, attempts } = fakeSql(["serialization", "ok"]);
    const result = await runSerializable(sql, async (tx: any) => {
      await tx`work`;
      return "saved";
    });
    expect(result).toBe("saved");
    expect(attempts()).toBe(2);
  });

  it("retries when a handler swallowed a DB error instead of reporting a silent rollback as success", async () => {
    const { sql, attempts } = fakeSql(["swallowed", "ok"]);
    const result = await runSerializable(sql, async (tx: any) => {
      try {
        await tx`work`;
      } catch {
        return "pretended"; // e.g. push:subscribePush catch-all
      }
      return "saved";
    });
    expect(result).toBe("saved");
    expect(attempts()).toBe(2);
  });

  it("gives up after the retry budget instead of looping forever", async () => {
    const { sql } = fakeSql(Array(20).fill("swallowed"));
    await expect(
      runSerializable(sql, async (tx: any) => {
        await tx`work`.catch(() => undefined);
        return "pretended";
      }),
    ).rejects.toThrow();
  });
});
