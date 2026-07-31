import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X, Users, Building2, Crown, Trophy, Copy } from "lucide-react";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { toast } from "sonner";
import type { CityData } from "@/services/locationAggregator";
import type { ProvinceStat } from "@/services/provinceIntelligence";
import {
  generateTeams,
  generateBracket,
  teamsToText,
  type RegionTeam,
} from "@/services/regionTeams";

interface ProvinceDetailPanelProps {
  stat: ProvinceStat | null;
  cities: CityData[]; // all cities (filtered by province inside)
  onClose: () => void;
}

type View = "overview" | "teams" | "bracket" | "members";

const MAX_RENDER = 300; // cap DOM nodes for very large provinces

export function ProvinceDetailPanel({ stat, cities, onClose }: ProvinceDetailPanelProps) {
  const [view, setView] = useState<View>("overview");
  const [teamSize, setTeamSize] = useState(5);
  const [teams, setTeams] = useState<RegionTeam[]>([]);

  const members = useMemo(
    () =>
      stat
        ? cities.filter((c) => c.province === stat.province).flatMap((c) => c.members)
        : [],
    [stat, cities],
  );

  const reset = () => {
    setView("overview");
    setTeams([]);
  };
  const close = () => {
    reset();
    onClose();
  };

  const doGenerateTeams = () => {
    setTeams(generateTeams(members, teamSize));
    setView("teams");
  };
  const doGenerateBracket = () => {
    if (teams.length === 0) setTeams(generateTeams(members, teamSize));
    setView("bracket");
  };
  const copyTeams = () => {
    navigator.clipboard.writeText(teamsToText(stat!.province, teams));
    toast.success("Teams copied to clipboard.");
  };

  const bracket = useMemo(() => generateBracket(teams), [teams]);

  return (
    <AnimatePresence>
      {stat && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={close}
            className="fixed inset-0 z-[1000] bg-black/20"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 300 }}
            className="fixed top-0 right-0 z-[1001] flex h-full w-[90vw] max-w-md flex-col border-l border-[var(--line)] bg-[var(--surface)] shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-start justify-between border-b border-[var(--line)] p-6">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                  Province
                </p>
                <h2 className="text-2xl font-semibold tracking-tight text-[var(--ink)]">
                  {stat.province}
                </h2>
              </div>
              <button
                onClick={close}
                className="rounded-[10px] p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {/* Stats */}
              <div className="grid grid-cols-2 gap-3">
                <Stat icon={<Users className="h-4 w-4" />} label="Members" value={stat.members} />
                <Stat icon={<Building2 className="h-4 w-4" />} label="Cities" value={stat.cityCount} />
                <Stat
                  icon={<Crown className="h-4 w-4" />}
                  label="Largest City"
                  value={stat.largestCity}
                  sub={`${stat.largestCityCount} members`}
                />
                <Stat label="Coverage" value={`${stat.coverage.toFixed(0)}%`} />
              </div>

              {/* Team Splitter actions */}
              <div className="mt-6">
                <p className="mb-2 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                  Team Splitter
                </p>
                <div className="flex items-center gap-2">
                  <label className="text-sm text-[var(--ink-secondary)]">Team size</label>
                  <SoftSelect
                    value={String(teamSize)}
                    onValueChange={(v) => setTeamSize(Number(v))}
                    size="sm"
                  >
                    {[3, 4, 5, 6].map((n) => (
                      <SoftSelectItem key={n} value={String(n)}>
                        {n}
                      </SoftSelectItem>
                    ))}
                  </SoftSelect>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button onClick={doGenerateTeams} className="soft-button-secondary gap-1.5">
                    <Users className="h-4 w-4" /> Generate Teams
                  </button>
                  <button onClick={doGenerateBracket} className="soft-button-secondary gap-1.5">
                    <Trophy className="h-4 w-4" /> Generate Bracket
                  </button>
                  <button
                    onClick={() => setView("members")}
                    className="soft-button-secondary gap-1.5"
                  >
                    View Members
                  </button>
                </div>
              </div>

              {/* Results */}
              {view === "teams" && teams.length > 0 && (
                <div className="mt-6">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-sm font-semibold text-[var(--ink)]">{teams.length} teams</p>
                    <button onClick={copyTeams} className="soft-button-secondary gap-1.5">
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </button>
                  </div>
                  <div className="space-y-2">
                    {teams.map((t) => (
                      <div key={t.name} className="rounded-[12px] border border-[var(--line)] p-3">
                        <p className="text-sm font-semibold text-[var(--ink)]">
                          {t.name}{" "}
                          <span className="text-[var(--ink-muted)]">({t.members.length})</span>
                        </p>
                        <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                          {t.members.join(", ")}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {view === "bracket" && bracket.length > 0 && (
                <div className="mt-6">
                  <p className="mb-2 text-sm font-semibold text-[var(--ink)]">Round 1</p>
                  <div className="space-y-2">
                    {bracket.map((m, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between rounded-[12px] border border-[var(--line)] px-3 py-2 text-sm"
                      >
                        <span className="text-[var(--ink)]">{m.teamA}</span>
                        <span className="text-xs text-[var(--ink-muted)]">vs</span>
                        <span className="text-[var(--ink)]">{m.teamB ?? "Bye"}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {view === "members" && (
                <div className="mt-6">
                  <p className="mb-2 text-sm font-semibold text-[var(--ink)]">
                    {members.length} members
                  </p>
                  {members.length > 0 ? (
                    <>
                      <ul className="space-y-1">
                        {members.slice(0, MAX_RENDER).map((m, i) => (
                          <li
                            key={`${m}-${i}`}
                            className="rounded-[10px] px-3 py-1.5 text-sm text-[var(--ink-secondary)] odd:bg-black/[0.02]"
                          >
                            {m}
                          </li>
                        ))}
                      </ul>
                      {members.length > MAX_RENDER && (
                        <p className="mt-2 text-xs text-[var(--ink-muted)]">
                          Showing first {MAX_RENDER} of {members.length}.
                        </p>
                      )}
                    </>
                  ) : stat.members > 0 ? (
                    <p className="text-sm text-[var(--ink-muted)]">
                      Daftar member tidak tersedia untuk snapshot lama ini.
                    </p>
                  ) : (
                    <p className="text-sm text-[var(--ink-muted)]">
                      Belum ada member terpetakan di provinsi ini.
                    </p>
                  )}
                </div>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

function Stat({
  icon,
  label,
  value,
  sub,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string | number;
  sub?: string;
}) {
  return (
    <div className="rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3">
      <div className="flex items-center gap-1.5 text-[var(--ink-muted)]">
        {icon}
        <span className="text-xs">{label}</span>
      </div>
      <p className="mt-1 truncate text-lg font-semibold text-[var(--ink)] capitalize">{value}</p>
      {sub && <p className="text-xs text-[var(--ink-muted)]">{sub}</p>}
    </div>
  );
}
