import { useMutation } from "convex/react";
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
 * should catch + redirect to the Admin login gate.
 *
 * The hook does NOT silently log the user out on rejection — that
 * decision belongs to the caller, since some flows want to retry
 * (e.g. show a re-auth modal) rather than route away.
 */
// Convex's `useMutation` types are intentionally narrow (route-typed
// FunctionReference). Until we wire the Convex `_generated/api`
// types into this hook, we accept `unknown` and pass through.
export function useAdminMutation<TArgs extends object = object, TResult = unknown>(
  name: unknown,
): (args: TArgs) => Promise<TResult> {
  const mutate = useMutation(name as never);
  return useCallback(
    async (args: TArgs) => {
      const token = getAdminToken();
      if (!token) throw new AdminSessionExpiredError();
      return (await mutate({
        ...args,
        adminToken: token,
      } as never)) as TResult;
    },
    [mutate],
  );
}
