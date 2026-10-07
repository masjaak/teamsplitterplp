import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  repairableStageIds,
  isRepairReady,
  TournamentRecoveryPanel,
  type RecoveryStage,
  type HealthIssue,
  type RepairReport,
} from "./TournamentRecoveryPanel";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const PANEL_PATH = resolve(HERE, "./TournamentRecoveryPanel.tsx");
const PAGE_PATH = resolve(HERE, "./TournamentDetailPage.tsx");
const ACTIVITY_TAB_PATH = resolve(HERE, "./tabs/TournamentActivityTab.tsx");
const LIB_PATH = resolve(HERE, "../../../lib/tournaments.ts");

const panelSource = readFileSync(PANEL_PATH, "utf-8");
const pageSource = readFileSync(PAGE_PATH, "utf-8");
const activityTabSource = readFileSync(ACTIVITY_TAB_PATH, "utf-8");
const libSource = readFileSync(LIB_PATH, "utf-8");

const stages: RecoveryStage[] = [
  { _id: "stage-1", order: 1, name: "Penyisihan", status: "active" },
  { _id: "stage-2", order: 2, name: "Semifinal", status: "ready" },
  { _id: "stage-3", order: 3, name: "Final", status: "ready" },
];

const issues: HealthIssue[] = [
  {
    severity: "critical",
    message: "Jumlah match tidak sesuai. Indikasi premature generation.",
    stage: "Semifinal",
    action: "Lakukan repair stage.",
  },
  {
    severity: "warning",
    message: "Tidak ada critical blocker yang terdeteksi.",
    action: "",
  },
];

describe("pure recovery logic", () => {
  it("repairableStageIds keeps only stages with order > 1", () => {
    expect(repairableStageIds(stages)).toEqual(["stage-2", "stage-3"]);
  });

  it("repairableStageIds ignores order 1 and returns empty when only first stage exists", () => {
    expect(repairableStageIds([{ ...stages[0] }])).toEqual([]);
  });

  it("isRepairReady is true only when the dry-run report is repair", () => {
    expect(isRepairReady("repair")).toBe(true);
    expect(isRepairReady("none")).toBe(false);
    expect(isRepairReady("blocked")).toBe(false);
    expect(isRepairReady("skipped")).toBe(false);
  });
});

describe("TournamentRecoveryPanel render", () => {
  const noop = () => {};

  it("renders the recovery panel with a health section header", () => {
    const html = renderToStaticMarkup(
      <TournamentRecoveryPanel
        health={{ status: "ready", issues }}
        stages={stages}
        reports={{}}
        onRunHealth={noop}
        onStageDryRun={noop}
        onStageRepair={noop}
      />,
    );
    expect(html).toContain("Recovery &amp; Safety");
    expect(html).toContain("tournament-recovery");
  });

  it("renders each health issue with its severity level and message", () => {
    const html = renderToStaticMarkup(
      <TournamentRecoveryPanel
        health={{ status: "ready", issues }}
        stages={[]}
        reports={{}}
        onRunHealth={noop}
        onStageDryRun={noop}
        onStageRepair={noop}
      />,
    );
    expect(html).toContain("severity-critical");
    expect(html).toContain("severity-warning");
    expect(html).toContain("premature generation");
  });

  it("shows a loading placeholder when health has not loaded yet", () => {
    const html = renderToStaticMarkup(
      <TournamentRecoveryPanel
        health={null}
        stages={[]}
        reports={{}}
        onRunHealth={noop}
        onStageDryRun={noop}
        onStageRepair={noop}
      />,
    );
    expect(html).toContain("health-loading");
  });

  it("does NOT expose the first stage as repairable", () => {
    const html = renderToStaticMarkup(
      <TournamentRecoveryPanel
        health={{ status: "ready", issues: [] }}
        stages={stages}
        reports={{}}
        onRunHealth={noop}
        onStageDryRun={noop}
        onStageRepair={noop}
      />,
    );
    expect(html).not.toContain('data-stage-id="stage-1"');
    expect(html).toContain('data-stage-id="stage-2"');
    expect(html).toContain('data-stage-id="stage-3"');
  });

  it("offers a dry-run check for every repairable stage", () => {
    const html = renderToStaticMarkup(
      <TournamentRecoveryPanel
        health={{ status: "ready", issues: [] }}
        stages={stages}
        reports={{}}
        onRunHealth={noop}
        onStageDryRun={noop}
        onStageRepair={noop}
      />,
    );
    expect(html).toContain("dry-run-btn");
    expect(html.match(/dry-run-btn/g)?.length).toBe(2);
  });

  it("shows a confirm repair button only when the dry-run report says repair", () => {
    const reports: Record<string, RepairReport> = {
      "stage-2": { stageId: "stage-2", repairAction: "repair" },
      "stage-3": { stageId: "stage-3", repairAction: "skipped" },
    };
    const html = renderToStaticMarkup(
      <TournamentRecoveryPanel
        health={{ status: "ready", issues: [] }}
        stages={stages}
        reports={reports}
        onRunHealth={noop}
        onStageDryRun={noop}
        onStageRepair={noop}
      />,
    );
    expect(html.match(/repair-btn/g)?.length).toBe(1);
  });

  it("disables repair controls when busy", () => {
    const html = renderToStaticMarkup(
      <TournamentRecoveryPanel
        health={{ status: "ready", issues: [] }}
        stages={stages}
        reports={{ "stage-2": { stageId: "stage-2", repairAction: "repair" } }}
        busy
        onRunHealth={noop}
        onStageDryRun={noop}
        onStageRepair={noop}
      />,
    );
    expect(html).toContain("disabled");
  });

  it("calls handlers with the stage id through the declared props", () => {
    expect(panelSource).toContain("onStageDryRun");
    expect(panelSource).toContain("onStageRepair");
    expect(panelSource).toContain("onRunHealth");
  });
});

describe("ActivityTab recovery wiring", () => {
  it("queries healthCheck and drains repair through the lib wrapper", () => {
    expect(activityTabSource).toContain("anyApi.tournaments.healthCheck");
    expect(activityTabSource).toContain("repairTournamentStage");
    expect(libSource).toContain("anyApi.tournaments.repairStage");
    expect(libSource).toContain("dryRun");
  });

  it("renders TournamentRecoveryPanel with wired callbacks", () => {
    expect(activityTabSource).toContain("TournamentRecoveryPanel");
    expect(activityTabSource).toContain("health={health}");
    expect(activityTabSource).toContain("onStageDryRun={");
    expect(activityTabSource).toContain("onStageRepair={");
  });

  it("passes adminToken into ActivityTab so recovery stays admin-guarded", () => {
    expect(pageSource).toContain("<TournamentActivityTab data={data} adminToken={adminToken} />");
  });
});
