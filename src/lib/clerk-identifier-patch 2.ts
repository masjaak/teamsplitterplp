// Pure helper for the Clerk identifier-input patch.
//
// Clerk's prebuilt sign-in renders the identifier field as type="email"
// when only email is an enabled sign-in identifier, so the browser
// blocks usernames with native email-format validation before Clerk
// receives the request. The patch component relaxes that input to
// type="text"; this helper decides WHICH input to relax so we never
// touch password / verification-code / unrelated fields.

export type InputAttrs = {
  type: string | null;
  name?: string | null;
  placeholder?: string | null;
  autocomplete?: string | null;
  ariaLabel?: string | null;
};

const HINT = /(email|username|identifier)/i;

/**
 * True only for an `type="email"` input that looks like the sign-in
 * identifier (name/placeholder/autocomplete/aria-label hints at email,
 * username, or identifier). Pure — no DOM access.
 */
export function isIdentifierEmailInput(attrs: InputAttrs): boolean {
  if (attrs.type !== "email") return false;
  const haystack = [attrs.name, attrs.placeholder, attrs.autocomplete, attrs.ariaLabel];
  return haystack.some((v) => !!v && HINT.test(v));
}

/**
 * Native validation should only be disabled for the form that owns the
 * identifier input. OAuth/social forms must keep Clerk's default behavior.
 */
export function shouldDisableNativeValidationForInput(attrs: InputAttrs): boolean {
  return isIdentifierEmailInput(attrs);
}

/**
 * Only patch the identifier input on the SIGN-IN route. The sign-up
 * page has its own email field that genuinely needs email format, so
 * we must not relax it. Pure — caller passes `window.location.pathname`.
 */
export function shouldPatchIdentifierRoute(pathname: string): boolean {
  return pathname === "/sign-in" || pathname.startsWith("/sign-in/");
}
