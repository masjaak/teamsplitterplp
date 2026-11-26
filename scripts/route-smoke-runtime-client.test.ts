import { expect, it } from "vitest";
import * as offlineClient from "../qa/tournament-v2/fixture-client";

it("provides the current RootApp client interface in the isolated frontend fixture", () => {
  const runtimeClient = Reflect.get(offlineClient, "getRuntimeClient");
  expect(runtimeClient).toBeTypeOf("function");
  expect(runtimeClient()).toBe(offlineClient.getConvexClient());
});
