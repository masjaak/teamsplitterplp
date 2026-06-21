// Scoped DOM patch: relax Clerk's sign-in identifier input from
// type="email" → type="text" so usernames aren't blocked by the
// browser's native email-format validation before Clerk sees them.
//
// Why a DOM patch (not custom auth): Clerk's prebuilt <SignIn> hard-
// renders the identifier as type="email" when only email is an enabled
// sign-in identifier, and there's no prop to change the input type. We
// keep the prebuilt UI fully intact and only adjust the one input.
//
// Safety:
//   - Scoped to the `.auth-shell` subtree only (never global).
//   - Only converts inputs matching `isIdentifierEmailInput` — password,
//     verification-code, and unrelated inputs are untouched.
//   - MutationObserver re-applies after Clerk re-renders the form.
//   - The `type === "email"` guard makes our own mutation a no-op on the
//     next observer pass (no infinite loop).
//   - Renders nothing.

import { useEffect } from "react";
import { isIdentifierEmailInput } from "@/lib/clerk-identifier-patch";

function relaxIdentifierInputs(root: ParentNode) {
  const inputs = root.querySelectorAll("input");
  inputs.forEach((input) => {
    const match = isIdentifierEmailInput({
      type: input.getAttribute("type"),
      name: input.getAttribute("name"),
      placeholder: input.getAttribute("placeholder"),
      autocomplete: input.getAttribute("autocomplete"),
      ariaLabel: input.getAttribute("aria-label"),
    });
    if (!match) return;
    input.setAttribute("type", "text");
    input.setAttribute("inputmode", "text");
    input.setAttribute("autocomplete", "username");
    input.setAttribute("autocapitalize", "none");
    input.setAttribute("spellcheck", "false");
    input.removeAttribute("pattern");
  });
}

export function ClerkIdentifierInputPatch() {
  useEffect(() => {
    if (typeof document === "undefined") return;
    const shell = document.querySelector(".auth-shell");
    if (!shell) return;

    // Initial pass + re-apply whenever Clerk re-renders the form.
    relaxIdentifierInputs(shell);
    const observer = new MutationObserver(() => relaxIdentifierInputs(shell));
    observer.observe(shell, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["type"],
    });
    return () => observer.disconnect();
  }, []);

  return null;
}
