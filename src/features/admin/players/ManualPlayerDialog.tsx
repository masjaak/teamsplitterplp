import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, Search, X } from "lucide-react";
import { toast } from "sonner";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import {
  addManualPlayerToRoom,
  searchManualRoomPlayerCandidates,
  RANKS,
  ROLES,
  type ManualRoomPlayerCandidate,
} from "@/lib/players";
import { cleanRankStarsValue, isMythicRank } from "@/lib/rank-stars";
import { extractErrorMessage } from "@/lib/errors";
import type { ManualAddTab, ManualPlayerDialogProps, ManualPlayerFormState } from "./types";

const DEFAULT_MANUAL_FORM: ManualPlayerFormState = {
  displayName: "",
  nickname: "",
  mlbbId: "",
  rank: "Mythic",
  rankStars: "",
  mainRole: "Jungler",
  secondaryRole: "Goldlaner",
};

export function ManualPlayerDialog({
  room,
  validCount,
  onClose,
  onAdded,
}: ManualPlayerDialogProps) {
  const [tab, setTab] = useState<ManualAddTab>("database");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ManualRoomPlayerCandidate[]>([]);
  const [selected, setSelected] = useState<ManualRoomPlayerCandidate | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<"Ready" | "Tentative" | "Cadangan">("Cadangan");
  const [roleOverride, setRoleOverride] = useState("");
  const [note, setNote] = useState("");
  const [allowQuotaOverride, setAllowQuotaOverride] = useState(false);
  const [manual, setManual] = useState<ManualPlayerFormState>(DEFAULT_MANUAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const quotaFull = validCount >= room.maxPlayers;

  useEffect(() => {
    setSelected(null);
    setError("");
  }, [tab]);

  useEffect(() => {
    if (tab === "manual") {
      setResults([]);
      setSearching(false);
      return;
    }
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = window.setTimeout(() => {
      searchManualRoomPlayerCandidates(q)
        .then((rows) => {
          if (!cancelled) setResults(rows);
        })
        .catch((err) => {
          if (!cancelled) {
            setResults([]);
            setError(extractErrorMessage(err, "Gagal cari player."));
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [query, tab]);

  const filteredResults = useMemo(() => {
    if (tab === "profile") return results.filter((row) => row.source === "profile");
    if (tab === "database") return results.filter((row) => row.source === "member_database");
    return [];
  }, [results, tab]);

  async function submit() {
    setError("");
    if (tab !== "manual" && !selected) {
      setError("Pilih satu player dulu.");
      return;
    }
    const manualRankStars = cleanRankStarsValue(manual.rankStars, manual.rank);
    if (tab === "manual") {
      if (!manual.displayName.trim() || !manual.nickname.trim()) {
        setError("Nama player dan nickname ML wajib diisi.");
        return;
      }
      if (!manual.rank.trim()) {
        setError("Rank wajib diisi.");
        return;
      }
      if (!manual.mainRole.trim()) {
        setError("Role utama wajib diisi.");
        return;
      }
      if (manual.secondaryRole && manual.secondaryRole === manual.mainRole) {
        setError("Role cadangan tidak boleh sama dengan role utama.");
        return;
      }
      if (manualRankStars === null) {
        setError("Jumlah Bintang harus angka bulat 0-9999.");
        return;
      }
    }
    setSubmitting(true);
    try {
      const role = roleOverride.trim() ? roleOverride : undefined;
      const common = {
        roomId: room.id,
        status,
        roleOverride: role,
        note: note.trim() ? note : undefined,
        allowQuotaOverride,
      };
      if (tab === "manual") {
        await addManualPlayerToRoom({
          ...common,
          source: "admin_manual",
          manual: {
            displayName: manual.displayName,
            nickname: manual.nickname,
            mlbbId: manual.mlbbId || undefined,
            rank: manual.rank,
            rankStars: manualRankStars ?? undefined,
            mainRole: manual.mainRole,
            secondaryRole: manual.secondaryRole || undefined,
          },
        });
      } else if (selected?.source === "profile") {
        await addManualPlayerToRoom({
          ...common,
          source: "profile",
          profileId: selected.id,
        });
      } else if (selected?.source === "member_database") {
        await addManualPlayerToRoom({
          ...common,
          source: "member_database",
          memberRowId: selected.id,
        });
      }
      toast.success("Player ditambahkan ke roster room.");
      onAdded();
    } catch (err) {
      setError(extractErrorMessage(err, "Gagal tambah player."));
    } finally {
      setSubmitting(false);
    }
  }

  const sourceLabel = (source: ManualRoomPlayerCandidate["source"]) =>
    source === "profile" ? "Profile App" : "Database Member";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-card p-5 md:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-[var(--ink)]">Tambah Player ke Room</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Room {room.roomCode} · {validCount}/{room.maxPlayers} player valid
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-border bg-card p-2 hover:bg-secondary"
            aria-label="Tutup modal tambah player"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-1 rounded-xl border border-border/70 bg-secondary/25 p-1">
          <TabButton active={tab === "database"} onClick={() => setTab("database")}>
            Dari Database Member
          </TabButton>
          <TabButton active={tab === "profile"} onClick={() => setTab("profile")}>
            Dari Profile App
          </TabButton>
          <TabButton active={tab === "manual"} onClick={() => setTab("manual")}>
            Manual Sementara
          </TabButton>
        </div>

        {tab !== "manual" ? (
          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="sr-only">Cari player</span>
              <div className="group flex items-center gap-2 rounded-xl border border-border/80 bg-secondary/20 px-3 py-2.5 transition focus-within:border-primary/50 focus-within:bg-card focus-within:shadow-[0_0_0_3px_rgba(30,36,48,0.08)]">
                <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-sm font-medium text-foreground outline-none placeholder:text-muted-foreground"
                  placeholder="Cari nama, nickname, atau MLBB ID"
                  autoFocus
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setSelected(null);
                    }}
                    className="rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground transition hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
                    aria-label="Bersihkan pencarian"
                  >
                    Clear
                  </button>
                ) : null}
              </div>
            </label>

            <div className="min-h-40 rounded-xl border border-border/70 bg-secondary/15 p-2">
              {query.trim().length < 2 ? (
                <div className="flex min-h-32 items-center justify-center rounded-lg border border-dashed border-border/80 bg-card/60 p-4 text-center">
                  <p className="text-sm text-muted-foreground">
                    Cari member dari database atau profile app.
                  </p>
                </div>
              ) : searching ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="rounded-lg border border-border/60 bg-card p-3">
                      <div className="h-3 w-36 animate-pulse rounded bg-secondary" />
                      <div className="mt-2 h-2.5 w-56 animate-pulse rounded bg-secondary/80" />
                    </div>
                  ))}
                </div>
              ) : filteredResults.length === 0 ? (
                <div className="flex min-h-32 items-center justify-center rounded-lg bg-card/60 p-4 text-center">
                  <p className="text-sm text-muted-foreground">Tidak ada player yang cocok.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredResults.map((row) => {
                    const active = selected?.id === row.id && selected.source === row.source;
                    return (
                      <button
                        key={`${row.source}:${row.id}`}
                        type="button"
                        onClick={() => setSelected(row)}
                        className={`group relative w-full rounded-xl border py-3 pl-4 pr-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 ${
                          active
                            ? "border-primary/35 bg-primary/10 shadow-sm"
                            : "border-border/70 bg-card hover:border-primary/25 hover:bg-secondary/35"
                        }`}
                      >
                        {active ? (
                          <span className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-primary" />
                        ) : null}
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-foreground">
                              {row.displayName || row.nickname}
                            </div>
                            <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
                              <span className="font-medium text-foreground/80">{row.nickname}</span>
                              {row.mlbbId ? <span>MLBB {row.mlbbId}</span> : null}
                              {row.role ? <span>{row.role}</span> : null}
                              {row.rank ? <span>{row.rank}</span> : null}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="rounded-full border border-border/60 bg-secondary/35 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                              {sourceLabel(row.source)}
                            </span>
                            {active ? (
                              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                <Check className="h-3 w-3" aria-hidden />
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 rounded-xl border border-border/70 bg-secondary/15 p-3 md:grid-cols-2">
            <p className="text-xs text-muted-foreground md:col-span-2">
              Untuk test fitur seleksi, sparring, dan team kompetitif.
            </p>
            <SettingField label="Nama">
              <input
                value={manual.displayName}
                onChange={(e) => setManual({ ...manual, displayName: e.target.value })}
                className="soft-input bg-card"
                maxLength={80}
                autoFocus
              />
            </SettingField>
            <SettingField label="Nickname Ingame">
              <input
                value={manual.nickname}
                onChange={(e) => setManual({ ...manual, nickname: e.target.value })}
                className="soft-input bg-card"
                maxLength={32}
              />
            </SettingField>
            <SettingField label="MLBB ID">
              <input
                value={manual.mlbbId}
                onChange={(e) => setManual({ ...manual, mlbbId: e.target.value })}
                className="soft-input bg-card"
                maxLength={32}
              />
            </SettingField>
            <SettingField label="Rank">
              <SoftSelect
                value={manual.rank}
                onValueChange={(v) =>
                  setManual({
                    ...manual,
                    rank: v,
                    rankStars: isMythicRank(v) ? manual.rankStars : "",
                  })
                }
              >
                {RANKS.map((rank) => (
                  <SoftSelectItem key={rank} value={rank}>
                    {rank}
                  </SoftSelectItem>
                ))}
              </SoftSelect>
            </SettingField>
            {isMythicRank(manual.rank) && (
              <SettingField label="Jumlah Bintang">
                <input
                  type="number"
                  min={0}
                  max={9999}
                  step={1}
                  value={manual.rankStars}
                  onChange={(e) => setManual({ ...manual, rankStars: e.target.value })}
                  className="soft-input bg-card"
                  placeholder="0"
                />
              </SettingField>
            )}
            <SettingField label="Role Utama">
              <SoftSelect
                value={manual.mainRole}
                onValueChange={(v) => setManual({ ...manual, mainRole: v })}
              >
                {ROLES.map((role) => (
                  <SoftSelectItem key={role} value={role}>
                    {role}
                  </SoftSelectItem>
                ))}
              </SoftSelect>
            </SettingField>
            <SettingField label="Role Cadangan">
              <SoftSelect
                value={manual.secondaryRole || undefined}
                onValueChange={(v) => setManual({ ...manual, secondaryRole: v })}
                placeholder="Opsional"
              >
                {ROLES.map((role) => (
                  <SoftSelectItem key={role} value={role}>
                    {role}
                  </SoftSelectItem>
                ))}
              </SoftSelect>
            </SettingField>
          </div>
        )}

        {selected && tab !== "manual" && (
          <div className="mt-3 rounded-xl border border-primary/25 bg-primary/10 p-3 text-sm">
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-primary" aria-hidden />
              <div className="font-semibold">{selected.displayName || selected.nickname}</div>
            </div>
            <div className="mt-1 pl-6 text-xs text-muted-foreground">
              {selected.nickname}
              {selected.mlbbId ? ` · MLBB ${selected.mlbbId}` : ""}
              {selected.role ? ` · ${selected.role}` : ""}
              {selected.rank ? ` · ${selected.rank}` : ""}
            </div>
          </div>
        )}

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <SettingField label="Status">
            <SoftSelect value={status} onValueChange={(v) => setStatus(v as typeof status)}>
              <SoftSelectItem value="Cadangan">Cadangan</SoftSelectItem>
              <SoftSelectItem value="Ready">Ready</SoftSelectItem>
              <SoftSelectItem value="Tentative">Tentative</SoftSelectItem>
            </SoftSelect>
          </SettingField>
          {tab !== "manual" && (
            <SettingField label="Role Override (opsional)">
              <SoftSelect
                value={roleOverride || undefined}
                onValueChange={(v) => setRoleOverride(v)}
                placeholder="Auto dari data"
              >
                {ROLES.map((role) => (
                  <SoftSelectItem key={role} value={role}>
                    {role}
                  </SoftSelectItem>
                ))}
              </SoftSelect>
            </SettingField>
          )}
          <SettingField label="Catatan (opsional)" className="md:col-span-2">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="soft-input min-h-[72px]"
              maxLength={240}
            />
          </SettingField>
        </div>

        {quotaFull && (
          <label className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-950">
            <input
              type="checkbox"
              checked={allowQuotaOverride}
              onChange={(e) => setAllowQuotaOverride(e.target.checked)}
              className="mt-1"
            />
            <span>
              Kuota room sudah penuh. Izinkan admin override untuk menambahkan player melebihi
              kuota.
            </span>
          </label>
        )}

        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg border border-border bg-card px-4 py-2 text-sm disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={submitting || (quotaFull && !allowQuotaOverride)}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Menambahkan..." : "Tambahkan ke Room"}
          </button>
        </div>
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-9 flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 sm:flex-none ${
        active
          ? "bg-primary text-primary-foreground shadow-sm"
          : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function SettingField({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
