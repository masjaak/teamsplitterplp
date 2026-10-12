# Tournament V2 — UI/UX Blueprint

## Evidence labels

- **CONFIRMED USER REQUIREMENT** — fixed V2 direction or behavior.
- **EXISTING CODE EVIDENCE** — current PLP token/component/route evidence.
- **RECOMMENDATION** — proposed layout and interaction.
- **OPEN DECISION** — requires product policy or implementation validation.

## Product and visual direction

**CONFIRMED USER REQUIREMENT:** This is a full workflow and interface redesign for tournament admins, bracket admins and members. Preserve Pak Login Pak identity and the current connected tournament-style bracket conventions. Do not change global typography, colors or unrelated admin layout.

```text
Visual direction: Warm, editorial competition operations grounded in real PLP events and team identities.
Typography: Existing Instrument Sans / Inter stack; strong title-to-data hierarchy, readable Indonesian copy, tabular numerals for counts and scores.
Composition: Information-led event workspace with a clear state/next-action header, task-focused content and full connected bracket board.
Spatial rhythm: Existing PLP 4px-based spacing tokens; compact lists, generous section breaks, dense data only where comparison helps.
Color/material: Warm cream background, near-white raised surfaces, near-black ink actions, PLP lime for focus/selection, semantic success/warning/error colors.
Motion: Short state transitions, no decorative motion; preserve reduced-motion behavior and give clear loading/saving feedback.
Distinctive design feature: A state-derived event readiness rail that names the next valid action and links the shared event from Management to Bracket Match.
```

### Composition concepts considered

| Concept | Structure | Assessment |
|---|---|---|
| Preserve current nested tabs | Event title with many tabs and dense settings panels. | Familiar, but retains the current hidden workflow and action grouping that V2 is replacing. |
| Dashboard card grid | Repeated metric cards and charts for every event state. | Gives little help for roster/match decisions and risks inventing generic dashboard decoration. |
| Workflow-first event workspace | Stable event header + state/readiness rail + focused Participants, Teams, Format or Lifecycle workspace; Bracket Match keeps the connected board. | **Choose this.** It aligns the surface with actual event tasks, shows the next required action and does not crowd the board with setup controls. |

**RECOMMENDATION:** Use the workflow-first composition. Keep it operational, scannable and built from real event data; no gradients, floating KPI cards, fake metrics, abstract textures or fabricated logos.

## PLP design system evidence and reuse decisions

| Token or component | Existing evidence | V2 reuse decision |
|---|---|---|
| Typography | `--font-sans` resolves to Instrument Sans, Inter, then system sans. | Keep current stack. Do not import a new family or modify global type tokens. Use hierarchy below within the admin feature. |
| Core surfaces | `--background: #f3f2ec`; `--surface: #faf9f5`; `--surface-elevated: #ffffff`; `--surface-frame: #f3f2ec`. | Use existing body/frame/card layering. Avoid new dark or glass theme. |
| Ink and action | `--ink: #121317`; `--ink-secondary: #60636a`; `--ink-muted: #8a8d92`; `--action: #121317`; `--action-hover: #2a2d33`. | Primary action uses existing dark button; secondary/tertiary keep existing surface and text treatments. |
| Accent and status | `--accent: #cbef3a`; success `#2f6b4f`; warning `#a16207`; destructive `#b42318`. | Lime is for selection/focus/small emphasis, not large page fills. Keep success, warning and destructive meanings distinct. |
| Borders | `--line: #ddddd5`; `--line-strong: #c9c9c0`. | Use thin neutral borders to group data; reserve stronger border for selected/focus/interactive rows. |
| Spacing | `--space-1/2/3/4/5/6/8/10/12/16/20/24/30` = 4/8/12/16/20/24/32/40/48/64/80/96/120px. | Reuse existing scale. Suggested page gutters 16px mobile, 24px tablet, 32px desktop; section gaps 24–32px; tight field/card gaps 8–16px. |
| Radius | `--radius-control: 12px`, `--radius-card: 18px`, `--radius-feature: 24px`; legacy base tokens also exist. | Inputs/actions 12px; standard cards 18px; use 24px only for the enclosing feature frame. |
| Shadows | `--shadow-1: 0 8px 24px rgba(18,19,23,.06)`; `--shadow-2: 0 16px 40px rgba(18,19,23,.1)`. | Use shadow-1 sparingly for raised page/card context; use shadow-2 for overlays only. Avoid stacked floating cards. |
| Buttons | `Button` has default, destructive, outline, secondary, ghost and link variants; default height is 44px, small 40px, large 48px; clear disabled opacity and focus ring. | Use those existing variants as the V2 hierarchy. Add local pending label/spinner and disable duplicate submit; do not create an unrelated button theme. |
| Select | `SoftSelect` is explicitly documented as the canonical PLP select, built on Radix and PLP `soft-input`/surface tokens. | Use for tournament/stage/type/status selectors and filters. Do not use browser `<select>` or shadcn template styling. |
| Dropdown menu | `DropdownMenu` currently uses generic popover radius/surface utilities. | Keep the Radix behavior, but provide local PLP surface, line, radius and shadow classes when used in V2 so action menus match `SoftSelect`. Do not edit global styles for this feature. |
| Inputs | Existing `Input` uses theme aliases; PLP `.soft-input` is used by `SoftSelect`. | Normalize V2 text/date/search/number controls to the PLP soft input height, padding, border, focus and error pattern at the feature layer. |
| Dialog | Existing Radix dialog gives keyboard semantics but default overlay/surface treatment is generic. | Keep the shared dialog primitive; style only V2 dialogs with warm PLP surface, moderate overlay, consistent footer actions and focus management. |
| Focus/motion | Global final focus rule is 2px PLP accent with 3px offset; CSS honors `prefers-reduced-motion`. | Retain visible focus, keyboard access and reduced motion. Every button-like row and board control gets a non-hover selected/focus state. |
| Motion timing | Buttons use short color transitions; SoftSelect animates fade/zoom; Dialog uses a 200ms transition; no shared motion-duration token is defined. | Reuse existing transitions and reduced-motion rules. Do not add a global motion token for this feature. |

**EXISTING CODE EVIDENCE:** Values come from `src/styles.css`, `src/components/ui/button.tsx`, `soft-select.tsx`, `dropdown-menu.tsx`, and `dialog.tsx`. `styles.css` contains older comments whose token values differ from the final active `:root`; use the active definitions, not stale comment examples.

## Typography hierarchy

**RECOMMENDATION:** Keep all interface text in the current Instrument Sans / Inter / system stack. Use a compact semantic hierarchy; exact utility classes can follow current Tailwind conventions during implementation.

| Role | Desktop target | Mobile behavior | Use |
|---|---|---|---|
| Event/page title | 24–28px, 600–700, line-height 1.2–1.3 | 22–24px; wrap naturally, never truncate the only event identifier | Event title, workspace page. |
| Section heading | 16–18px, 600–700, 1.35 | 16px | Main section and next action. |
| Card/list heading | 14–16px, 600 | 14–16px | Team, group, match and form-group title. |
| Body | 14–16px, 400–500, 1.45–1.6 | 14–16px | Instructions, profile and status details. |
| Label/helper | 12–13px, 500–600, 1.35–1.45 | At least 12px, maintain readable contrast | Form labels, timestamps, supporting metadata. |
| Data/score | 13–15px, 500–700, tabular numerals | Keep critical values visible; move secondary stats into detail | Capacity, rank/stars, standings and score. |

Use sentence case, short Indonesian action labels and meaningful full rank/role names. Avoid all-caps labels as a universal treatment, tiny gray data and truncation that hides team/player identity.

## Information architecture and page layout

### Shared admin frame

- Keep `AdminShell`, current route boundary, capability gate, error boundary and session-focus behavior.
- The page header identifies section and selected tournament. Place one primary action in a stable location; lifecycle and destructive actions live in a clearly labeled action menu.
- Use a 12-column content grid within the existing admin content width on desktop. Keep title/status at the top; allow the main work area to take 8 columns and a compact readiness/context rail up to 4 columns when it directly supports the active task.
- At tablet, use a single main column with a compact readiness summary above the workflow. At mobile, place event identity and next action first; collapse noncritical context into labelled disclosure sections.

### Tournament Management event list

- Use one high-density table on desktop: event identity/type, event state, registration target/eligible main, waitlist count, format, next action and updated time.
- Search and filters sit in one toolbar; filter state is named and removable. Use `SoftSelect` and a search input with clear/reset state.
- On narrow screens, replace each row with a compact event summary card containing identity, status, quota progress and one next action; do not horizontally overflow the whole admin shell.
- Empty state explains how to create the first event and offers one framed primary button. Loading state preserves header/filter structure. Error state has local retry.

### Create-event flow

- Full page or large guided dialog, not a cramped single screen with every advanced setting.
- Step 1: Name, short description/identity, 5v5 or 1vs1 type, team/player capacity.
- Step 2: Schedule, timezone, registration opening/deadline, publication visibility.
- Step 3: Match format; show concise format diagram/summary and reveal group/qualifier details only for combined formats.
- Step 4: Review summary with derived target players/entrants, registration rule, room/tournament relationship, public route and validation.
- Persistent footer: Back, Save Draft, and the one contextual primary action. Prevent accidental repeated create; clear inline field errors on correction.
- Use date/time input with explicit timezone label and accessible native keyboard entry; do not use an unstyled browser select for event type/format.

### Event overview and workflow workspaces

- Persistent header: event name, type, room code, event status, date/time, and menu for valid lifecycle actions.
- Below header, readiness rail shows registration, roster and bracket milestones from live canonical data, not user-editable counts. Highlight the next required task and disabled reason.
- Focused route/workspace for Participants, Teams, Format and Lifecycle/History. This replaces the old dense nested tab approach; the event identity and state remain visible across sections.
- Overview starts with the next required action, then a simple progress summary, key blockers and concise event facts. Avoid decorative KPIs unrelated to the next decision.

### Participant and waitlist workspace

- Main cohort and waitlist are separate labelled views with counts and ordered lists; never mix queue entries into the team-generation preview.
- Desktop row: member/avatar, nickname, main/secondary role, rank/stars, eligibility, registration timestamp, status and a restrained action menu.
- Mobile card: nickname/status first; role and rank second; eligibility reason and action under an explicit disclosure.
- Show invalid/incomplete reasons inline. Revalidate/promote buttons are disabled with a plain reason. Promotion confirmation names the selected person, current vacancy, target and next waitlist order.
- Provide empty states for no main participants, no waitlist and no eligible players, each with the relevant next action.

### Team generation and roster review

- Readiness panel reports exact eligible count vs target and each blocker before showing an active Generate Preview button.
- Preview is a comparison grid of actual branded team identities. Desktop: 2–4 team cards per row according to viewport; mobile: one card per row with a sticky roster summary only if it does not cover controls.
- Card header: approved logo/name, team number, compact strength/balance indicator and warning state. Rows: avatar, nickname, assigned role, rank/stars, primary/secondary role context and fallback marker.
- Show role coverage as the five named roles, not an abstract score alone. Show rank distribution using the same score version with readable low/high spread and a tooltip for calculation detail.
- Manual adjustments use explicit move/swap controls, not drag-only. Every change marks preview dirty, recomputes indicators and requires validation before confirmation.
- Confirmation dialog recaps exact counts, seed/version and snapshot time; button is destructive-safe framed primary and cannot imply bracket publication.
- Loading preserves card geometry; stale preview shows a blocking banner and a Regenerate action. Invalid preview keeps all draft edits visible.

### Format and lifecycle workspace

- Default controls show match format, stage outline and the most important qualification settings. Advanced tie-break, group balance and seed policy sit behind an explicit Advanced section.
- A stage timeline is a compact ordered list with stage type, entrants/groups, status and revision. Selecting a stage reveals its preview.
- Format preview explicitly lists group counts, qualifying teams, tie-break order, stage links and downstream rebuild impact. It is not a giant panel of unrelated fields.
- Lifecycle actions appear as one contextual primary action plus a menu for safe secondary actions. Archive, restore and delete have distinct status treatment. Delete preview itemizes dependent records; archive is the default.
- Audit history uses a readable timeline with actor/time/action and expandable before/after detail; avoid raw JSON as primary copy.

### Bracket Match

- Selection header: event identity, active stage, format and state in one horizontal strip on desktop; wrap into a compact event card on mobile. All selectors use `SoftSelect` and support keyboard search where lists are long.
- Below it, show a match status/schedule summary and the next valid admin action (schedule, record result, resolve tie, advance stage). Avoid duplicate event controls owned by Tournament Management.
- Keep the existing connected bracket board/card style, match connectors, round progression, upper/lower section and grand final. Do not replace with a table.
- In Double Elimination, render Grand Final 1 and the conditional Reset as separate connected match nodes. Show the reset as pending until Grand Final 1 is decided; activate it only after a Lower Champion win. A visible pending-reset state must prevent a misleading completed badge. Show any preplanned reset slot and the reset's own BO clearly.
- Round Robin shows standings above or beside round matches, with qualifier boundary and the explicit tie-break policy visible. Group filters stay close to the table/board.
- Desktop board uses existing tournament width and scroll/pan only where the full graph exceeds the content frame. Tablet keeps connections and readable cards with horizontal panning. Mobile keeps a connected graph at readable card width with deliberate horizontal scrolling and a visible round/section label; do not flatten into match rows.
- Match editor stays local to a selected match card or a focused dialog/sheet. Score inputs, winner confirmation, schedule and result correction are separate actions. Result save never appears as a scheduling action.

## Component behavior standards

| Component | Required behavior |
|---|---|
| Primary button | Existing dark `Button` default; one primary action per view, disabled with reason, loading label and spinner while awaiting server. |
| Secondary button | Existing outline/secondary treatment; visually framed when it performs an action. |
| Tertiary action | Ghost/link only for navigation or low-impact action. Icon-only buttons have accessible names and minimum 40px target. |
| Destructive action | Existing destructive semantic with explicit text; confirmation dialog and impact summary for irreversible/result-affecting work. |
| Search/filter | Labelled input, clear affordance, empty result and active filter summary. No input that silently changes data on keystroke. |
| Select | `SoftSelect`; consistent trigger, focus/open state, option highlight and disabled state. |
| Multi-select | Checkbox/listbox using PLP token surfaces, selected chips with remove buttons, keyboard support; reveal search only when option count warrants it. |
| Date/time | Explicit local timezone, readable formatted preview, validation next to field and safe DST/invalid-time handling in implementation. |
| Table/pagination | Stable column headers, sorted/filtered indication, keyboard row actions, mobile card equivalent, page-size/current-range description. |
| Dialog/confirmation | Focus trap, labelled title/description, initial focus, Escape where safe, explicit cancel/confirm, returning focus to trigger. High-impact confirmation cannot be a toast-only undo. |
| Tooltip | Supplementary only; never the only label, warning or explanation. Must be keyboard accessible. |
| Status label | Text + semantic color/icon, never color alone; lifecycle, registration, roster and stage statuses visually distinct. |
| Notice/error | Inline to affected workflow; preserve draft on server errors; conflict notice offers refresh/review rather than blindly retrying stale mutations. |
| Empty/loading | Preserve page structure and capability boundary. Loading skeletons reflect actual data shapes; empty states describe a relevant next action. |

## Responsive and interaction targets

| Viewport | Layout intent |
|---|---|
| Desktop (~1440px) | Admin shell + up to 12-column workspace; full event table and multi-team review grid; bracket board can use full content width. |
| Tablet (~768px) | Main column; secondary readiness context moves above/below content; table may scroll within its own region or recompose; bracket remains connected and pannable. |
| Mobile (~390px; inspect down to 360px) | One-column forms, participant/team cards, persistent event identity and next action, touch targets, no clipped labels; bracket board scrolls/pans horizontally without replacing graph semantics. |

Implementation visual QA should use real long event/team/player names, Indonesian labels, realistic count sizes, ranks/stars, and both full/empty/error states at those widths plus any project breakpoint where the layout changes. No visual screenshots are part of this docs-only phase.

## Visual quality criteria

- Every view answers “which event/state?” and “what should the admin do next?” without hunting.
- The workflow uses PLP surfaces, tokens and authentic team assets; no global style token changed for the feature.
- Primary, secondary, tertiary, destructive, disabled and loading actions are distinguishable.
- Dense competitive data remains comparable and readable; no low-contrast microtext.
- Bracket connectors and match cards remain the visual focus in Bracket Match; surrounding controls do not crowd or replace them.
- Mobile/tablet compositions preserve meaning and action reachability, not just a scaled desktop layout.
- Confirmation, conflict and recovery feedback makes affected records and consequences explicit.
- Keyboard, focus, reduced-motion, screen-reader labels and non-color status cues are part of implementation acceptance.

## Open decisions

- Final event workspace URL design and whether Participants/Teams/Format are nested routes or a workflow rail over one stable page.
- Exact standard for profile avatar/privacy display in admin roster review.
- Whether bracket panning uses existing scroll behavior or a new accessible pan/zoom control; decide only after visual usability evidence.
- Final column visibility and mobile row/card details after implementation with real data.

## Bracket schedule and roster popup addendum

- Keep the connected bracket graph and current match-card density. Show the real PLP logo beside each team name; use the identity snapshot rather than resolving new canonical teams by display name. Keep the 24px logo for dense match rows unless visual QA justifies a larger size.
- Make only the team row/name/logo an interactive roster trigger; score, edit and schedule controls remain independent. Label the trigger with the team name and use the stable participant ID.
- Provide a PLP-styled schedule configuration panel with event timezone, start/day windows, interval/duration, parallel capacity and stage/round controls. Preview uses an explicit time table/diff with warnings. Confirm and cancel actions are clearly framed; manual times carry a visible manual marker.
- Date/time editing uses PLP input tokens and explicitly displays WIB/WITA/WIT. A confirmed change shows saved readback; conflicts identify affected matches and require a separate confirmation.
- Roster preview uses a centered desktop dialog and a responsive mobile bottom sheet where appropriate. Show logo/name and a readable five-player list with nickname, rank/stars and assigned role. Do not show contact/private member data. Loading, missing roster, error and empty states stay within the dialog.
- Use an accessible dialog primitive: labelled title/description, focus trap, Escape close, inert background, focus restoration, keyboard-operable team trigger, and no hover-only interaction.

See [09-BRACKET-SCHEDULING-AND-ROSTER.md](09-BRACKET-SCHEDULING-AND-ROSTER.md) for interaction, responsive and assertion details.

## Implementation status — 2026-10-10

- The old room-first create form is replaced locally by a four-step event wizard using PLP controls and showing derived capacity, dates, format and registration state.
- Canonical bracket roster rows now activate a snapshot-based responsive dialog using stable participant IDs; unit tests cover duplicate display names and rank/star/role rendering.
- The rest of the Tournament Management and Bracket Match compositions have not yet been rebuilt. Responsive rendered QA is NOT VERIFIED: local Vite reached the missing `VITE_CONVEX_URL` guard, and the feature worktree has no approved staging frontend environment.
