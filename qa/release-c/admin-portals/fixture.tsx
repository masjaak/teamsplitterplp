import { createRoot } from "react-dom/client";
import { ManualMatchSchedule } from "@/features/admin/bracket/ManualMatchSchedule";
import "@/styles.css";
import "@/features/admin/shared/shell/adminDesign.css";
createRoot(document.getElementById("root")!).render(
  <main className="plp-admin min-h-screen p-4">
    <h1>Fixture jadwal — data sintetis</h1>
    <ManualMatchSchedule
      match={{
        _id: "m1",
        stageId: "s1",
        matchKey: "M1",
        bestOf: 3,
        status: "scheduled",
        scheduledAt: Date.parse("2099-01-10T13:00:00Z"),
        scheduleRevision: 4,
      }}
      tournamentId="fixture"
      timezone="WIB"
      editable
      selectedForReplacement={false}
      onReplacementChange={() => {}}
      onSaved={() => {}}
    />
  </main>,
);
