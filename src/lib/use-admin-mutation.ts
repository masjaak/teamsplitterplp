import { useMutation } from "convex/react";
import type { FunctionReference } from "convex/server";
import { useCallback } from "react";
import {
  AdminSessionExpiredError,
  getAdminToken,
} from "./admin-auth";

/**
 * Same shape as `useMutation` from `convex/react`, but auto-injects
 * the current admin session token into `adminToken` arg before the
 * Convex mutation fires.
 *
 * Usage:
 *
 *   const archiveRoom = useAdminMutation(anyApi.rooms.archiveRoom);
 *   await archiveRoom({ id: room.id });
 *
 * If the local admin session is missing or expired, the call rejects
 * with `AdminSessionExpiredError` BEFORE hitting the network. The UI
 * should catch + redirect to PinGate.
 *
 * The hook does NOT silently log the user out on rejection — that
 * decision belongs to the caller, since some flows want to retry
 * (e.g. show a re-auth modal) rather than route away.
 */
export function useAdminMutation<Mutation extends FunctionReference<"mutation">>(
  name: Mutation,
): (args: Omit<Mutation["_args"], "adminToken">) => Promise<Mutation["_returnType"]> {
  const mutate = useMutation(name);
  return useCallback(
    async (args: Omit<Mutation["_args"], "adminToken">) => {
      const token = getAdminToken();
      if (!token) throw new AdminSessionExpiredError();
      return await mutate({
        ...args,
        adminToken: token,
      } as Mutation["_args"]);
    },
    [mutate],
  );
}
