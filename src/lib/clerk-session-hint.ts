/**
 * Whether Clerk last left this browser signed in, readable before clerk-js has loaded.
 * `__client_uat` is a timestamp while signed in and 0 when signed out. A hint only, never proof.
 */
export function hasClerkSessionHint(cookie: string): boolean {
  return /(?:^|;\s*)__client_uat(?:_[\w-]+)?=[1-9]/.test(cookie);
}
