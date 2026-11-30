import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runtime = vi.hoisted(() => ({ invalidate: vi.fn(), invalidateTable: vi.fn() }));
const realtime = vi.hoisted(() => ({
  channel: { on: vi.fn(), subscribe: vi.fn() },
  client: { channel: vi.fn() },
  createClient: vi.fn(),
}));
vi.mock("./plp-runtime-client", () => ({ PlpRuntimeClient: class {
  invalidate = runtime.invalidate;
  invalidateTable = runtime.invalidateTable;
} }));
vi.mock("convex/react", () => ({ ConvexReactClient: vi.fn() }));
vi.mock("convex/browser", () => ({ ConvexHttpClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: realtime.createClient }));

let visibility: string;
let focus: () => void;

async function connect() {
  const { getRuntimeClient } = await import("./convex");
  getRuntimeClient();
  await vi.dynamicImportSettled();
  const onStatus = realtime.channel.subscribe.mock.calls[0]?.[0];
  expect(onStatus).toEqual(expect.any(Function));
  return onStatus as (status: string) => void;
}

describe("runtime realtime fallback", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.stubEnv("VITE_SUPABASE_URL", "https://rlbyswuwtbhssbicgeao.supabase.co");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_fixture");
    visibility = "visible";
    focus = () => {};
    vi.stubGlobal("document", { get visibilityState() { return visibility; } });
    vi.stubGlobal("window", {
      setInterval: globalThis.setInterval,
      addEventListener: (event: string, callback: () => void) => {
        if (event === "focus") focus = callback;
      },
    });
    realtime.channel.on.mockReturnValue(realtime.channel);
    realtime.channel.subscribe.mockReturnValue(realtime.channel);
    realtime.client.channel.mockReturnValue(realtime.channel);
    realtime.createClient.mockReturnValue(realtime.client);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("polls while connecting and stops only after a confirmed subscription", async () => {
    const onStatus = await connect();
    vi.advanceTimersByTime(30_000);
    expect(runtime.invalidate).toHaveBeenCalledTimes(1);
    onStatus("SUBSCRIBED");
    expect(runtime.invalidate).toHaveBeenCalledTimes(2);
    onStatus("SUBSCRIBED");
    vi.advanceTimersByTime(90_000);
    expect(runtime.invalidate).toHaveBeenCalledTimes(2);
  });

  it.each(["CHANNEL_ERROR", "CLOSED", "TIMED_OUT"])(
    "resumes fallback after %s and reconciles once on reconnect",
    async (status) => {
      const onStatus = await connect();
      onStatus("SUBSCRIBED");
      runtime.invalidate.mockClear();
      onStatus(status);
      vi.advanceTimersByTime(30_000);
      expect(runtime.invalidate).toHaveBeenCalledTimes(1);
      onStatus("SUBSCRIBED");
      expect(runtime.invalidate).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(60_000);
      expect(runtime.invalidate).toHaveBeenCalledTimes(2);
    },
  );

  it("preserves hidden-tab suppression and focus recovery even while subscribed", async () => {
    const onStatus = await connect();
    visibility = "hidden";
    vi.advanceTimersByTime(30_000);
    expect(runtime.invalidate).not.toHaveBeenCalled();
    visibility = "visible";
    focus();
    expect(runtime.invalidate).toHaveBeenCalledTimes(1);
    onStatus("SUBSCRIBED");
    runtime.invalidate.mockClear();
    focus();
    expect(runtime.invalidate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30_000);
    expect(runtime.invalidate).toHaveBeenCalledTimes(1);
  });

  it("keeps table-aware invalidation and the unknown-table recovery path", async () => {
    const onStatus = await connect();
    onStatus("SUBSCRIBED");
    runtime.invalidate.mockClear();
    const onChange = realtime.channel.on.mock.calls[0][2];
    onChange({ new: { table_name: "profiles" } });
    expect(runtime.invalidateTable).toHaveBeenCalledWith("profiles");
    expect(runtime.invalidate).not.toHaveBeenCalled();
    onChange({ new: {} });
    expect(runtime.invalidate).toHaveBeenCalledTimes(1);
  });
});
