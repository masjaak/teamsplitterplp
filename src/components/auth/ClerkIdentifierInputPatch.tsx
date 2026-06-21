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
import {
  isIdentifierEmailInput,
  shouldPatchIdentifierRoute,
} from "@/lib/clerk-identifier-patch";

function relaxIdentifierInputs(root: ParentNode) {
  // 1) Kill native form validation — this is what actually triggers the
  //    "Please match the requested format" popup. Setting noValidate on
  //    the form neutralises it regardless of input type/pattern. We set
  //    BOTH the property and the attribute; Clerk doesn't manage
  //    noValidate, so once set it sticks across re-renders.
  const forms = root.querySelectorAll("form");
  forms.forEach((form) => {
    form.noValidate = true;
    form.setAttribute("novalidate", "");
  });

  // 2) Relax the identifier input to text (semantics + keyboard). Set
  //    the PROPERTY too (not just the attribute) because React/Clerk
  //    controls the input via the property and would otherwise revert
  //    our attribute change. Password / code inputs never match.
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
    input.type = "text";
    input.setAttribute("type", "text");
    input.setAttribute("inputmode", "text");
    input.setAttribute("autocomplete", "username");
    input.setAttribute("autocapitalize", "none");
    input.setAttribute("spellcheck", "false");
    input.removeAttribute("pattern");
    input.setCustomValidity("");
  });
}

export function ClerkIdentifierInputPatch() {
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") {
      return;
    }
    // Only on the sign-in route — never relax the sign-up email field.
    if (!shouldPatchIdentifierRoute(window.location.pathname)) return;

    const shell = document.querySelector(".auth-shell");
    if (!shell) return;

    // Immediate pass + a few timed retries, because Clerk mounts its
    // form asynchronously and may not have rendered the input on the
    // first effect tick. The observer below also catches re-renders.
    relaxIdentifierInputs(shell);
    const raf = requestAnimationFrame(() => relaxIdentifierInputs(shell));
    const timers = [150, 500, 1200].map((ms) =>
      window.setTimeout(() => relaxIdentifierInputs(shell), ms),
    );

    // Re-apply whenever Clerk re-renders the form (it can reset type
    // back to "email"). The `type==="email"` guard makes our own
    // mutation a no-op on the next pass, so there's no loop.
    const observer = new MutationObserver(() => relaxIdentifierInputs(shell));
    observer.observe(shell, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["type"],
    });

    return () => {
      cancelAnimationFrame(raf);
      timers.forEach((t) => window.clearTimeout(t));
      observer.disconnect();
    };
  }, []);

  return null;
}
