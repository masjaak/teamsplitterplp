# Member onboarding ownership

`/complete-profile` is a thin route shell. `CompleteProfilePage` owns Clerk session
loading, the canonical profile read, create-versus-update selection, submission, and safe
post-submit navigation. The create path delegates to `OnboardingFlow`; update mode uses
the same `ProfileForm` with the existing profile as its initial values.

| Owner | Responsibility | Data/API boundary |
| --- | --- | --- |
| `src/routes/complete-profile.tsx` | URL registration and page metadata | `/complete-profile` |
| `src/features/onboarding/CompleteProfilePage.tsx` | Authenticated profile read, create/update selection, submission, redirect retry | `profiles.getMyProfile`, `profiles.submitOnboarding`, Clerk |
| `src/features/onboarding/OnboardingFlow.tsx` | Eligibility and member-match state machine, connect/claim actions, manual form, success state | `memberLink.getMyMemberLinkStatus`, `memberLink.linkMyMemberRow`, `memberLink.requestMemberClaim`, `community.getCommunitySettings` |
| `src/features/onboarding/EligibilityStep.tsx` | Self-attested eligibility interaction | `onboarding-eligibility` options and labels |
| `src/features/onboarding/OnboardingSuccess.tsx` | Optional public social links and continue action | Community settings projection; guarded route navigation callback |
| `src/features/onboarding/OnboardingMemberCards.tsx` | Safe member-row preview and status cards | `SafeRow` only; no raw database row |
| `src/components/ProfileForm.tsx` | Compatibility entry for the shared member form | Used by onboarding and `/profile` |

The create path checks eligibility before showing member matching. Member-link status only
returns safe row previews and a masked email; private phone values and raw imported records
stay in the backend. A confirmed existing profile takes update mode and does not enter the
member-claim flow. The form owns validation and local retry behavior; its caller owns which
backend mutation receives valid values.

Keep route URLs, query and mutation names, eligibility ordering, claim normalization, safe
redirect handling, form field defaults, and success/error behavior stable during structural
changes. The source-contract tests aggregate the route and feature owners so those contracts
remain executable after the split.
