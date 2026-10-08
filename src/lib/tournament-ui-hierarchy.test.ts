import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const button = read("src/components/ui/button.tsx");
const badge = read("src/components/ui/badge.tsx");
const list = read("src/features/admin/tournaments/TournamentListPage.tsx");
const rooms = read("src/features/admin/tournaments/RoomManagementPage.tsx");
const detail = read("src/features/admin/tournaments/TournamentDetailPage.tsx");
const lifecycle = read("src/features/admin/tournaments/components/TournamentLifecycleHeader.tsx");
const formatControls = read("src/features/admin/tournaments/tabs/format/TournamentFormatControls.tsx");
const stageTimeline = read("src/features/admin/tournaments/tabs/format/TournamentStageTimeline.tsx");
const bracketPreview = read("src/features/admin/tournaments/tabs/format/TournamentBracketPreview.tsx");

describe("Tournament Admin action hierarchy", () => {
  it("uses PLP action tokens with distinct pressed, focus, and disabled states", () => {
    expect(button).toContain("bg-[var(--action)]");
    expect(button).toContain("hover:bg-[var(--action-hover)]");
    expect(button).toContain("active:translate-y-px");
    expect(button).toContain("focus-visible:ring-2");
    expect(button).toContain("disabled:cursor-not-allowed");
  });

  it("keeps status badges visibly separate from interactive controls", () => {
    expect(badge).toContain("bg-[var(--surface-frame)]");
    expect(badge).toContain("border-[var(--line-strong)]");
  });

  it("marks the canonical Tournament section and detail tabs with active semantics", () => {
    expect(list).toContain('data-ui-role="tournament-section-nav"');
    expect(list).toContain('data-ui-state="active"');
    expect(detail).toContain('aria-current={tab === item.key ? "page" : undefined}');
    expect(detail).toContain('variant={tab === item.key ? "default" : "ghost"}');
  });

  it("gives every Room card one predictable primary-to-tertiary footer", () => {
    expect(rooms).toContain('data-ui-role="room-card-actions"');
    expect(rooms).toContain('data-ui-role="room-primary-action"');
    expect(rooms).toContain('data-ui-role="room-secondary-action"');
    expect(rooms).toContain('data-ui-role="room-tertiary-action"');
    expect(rooms).toContain("mt-auto flex flex-wrap items-center gap-2 border-t");
  });

  it("keeps lifecycle hierarchy and derived controls explicit", () => {
    expect(lifecycle).toContain('variant={action ? "outline" : "default"}');
    expect(stageTimeline).toContain("const stageAvailableNow =");
    expect(stageTimeline).toContain("!stageAvailableNow");
    expect(formatControls).toContain("readOnly={balancedGroups}");
    expect(formatControls).toContain("aria-readonly={balancedGroups}");
  });

  it("groups Format actions and Preview commit action intentionally", () => {
    expect(formatControls).toContain('data-ui-role="format-actions"');
    expect(formatControls).toContain('data-ui-role="format-preview-action"');
    expect(formatControls).toContain('data-ui-role="format-save-action"');
    expect(bracketPreview).toContain('data-ui-role="preview-actions"');
    expect(bracketPreview).toContain("Terapkan");
  });
});
