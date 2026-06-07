import { getConvexClient } from "./convex";
import { anyApi } from "convex/server";
import { adminMutation } from "./admin-auth";

const api = anyApi;

function client() {
  const c = getConvexClient();
  if (!c) throw new Error("Missing Convex environment variable: VITE_CONVEX_URL");
  return c;
}

/** Enable/disable a branded team CODE in the global catalog. */
export async function setTeamDisabled(
  code: string,
  disabled: boolean,
): Promise<{ disabledCodes: string[] }> {
  return (await adminMutation(api.teams.setTeamDisabled, {
    code,
    disabled,
  })) as { disabledCodes: string[] };
}
