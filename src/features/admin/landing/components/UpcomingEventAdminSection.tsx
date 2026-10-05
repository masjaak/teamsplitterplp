import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import type { UpcomingEventSlideRow } from "../model";
import { UpcomingEventSlideEditor } from "./UpcomingEventSlideEditor";

export function UpcomingEventAdminSection({
  adminToken,
  slides,
  initializing,
}: {
  adminToken: string | null;
  slides: UpcomingEventSlideRow[] | undefined;
  initializing: boolean;
}) {
  const createSlide = useMutation(api.landingAssets.createUpcomingEventSlide);
  const reorderSlides = useMutation(api.landingAssets.reorderUpcomingEventSlides);
  const [creating, setCreating] = useState(false);
  const [reordering, setReordering] = useState(false);
  const safeSlides = slides ?? [];

  async function addSlide() {
    if (!adminToken) return toast.error("Sesi admin tidak valid.");
    setCreating(true);
    try {
      const result = await createSlide({ adminToken });
      if (result.ok !== true) throw new Error("Slide baru tidak berhasil dibuat.");
      toast.success("Draft slide baru ditambahkan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal menambah slide Upcoming Event."));
    } finally {
      setCreating(false);
    }
  }

  async function moveSlide(index: number, direction: -1 | 1) {
    if (!adminToken) return toast.error("Sesi admin tidak valid.");
    const target = index + direction;
    if (target < 0 || target >= safeSlides.length) return;
    const ids = safeSlides.map((slide) => slide.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setReordering(true);
    try {
      const result = await reorderSlides({ adminToken, ids });
      if (result.ok !== true) throw new Error("Urutan slide tidak berubah.");
      toast.success("Urutan slide disimpan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal mengubah urutan slide."));
    } finally {
      setReordering(false);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="eyebrow">Landing Section</p>
          <h3 className="mt-1 text-base font-bold text-[var(--ink)]">Upcoming Event</h3>
          <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
            Banner event untuk carousel Upcoming Event di homepage.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void addSlide()}
          disabled={creating || initializing}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-4 text-sm font-semibold text-white disabled:opacity-60 sm:w-auto"
        >
          {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Tambah Slide Baru
        </button>
      </div>

      {slides === undefined || initializing ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-secondary)]">
          Memuat slide Upcoming Event...
        </div>
      ) : safeSlides.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-frame)] p-5 text-sm text-[var(--ink-muted)]">
          Belum ada slide Upcoming Event.
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {safeSlides.map((slide, index) => (
            <UpcomingEventSlideEditor
              key={slide.id}
              adminToken={adminToken}
              slide={slide}
              disableMoveLeft={index === 0 || reordering}
              disableMoveRight={index === safeSlides.length - 1 || reordering}
              onMoveLeft={() => void moveSlide(index, -1)}
              onMoveRight={() => void moveSlide(index, 1)}
            />
          ))}
        </div>
      )}
    </>
  );
}
