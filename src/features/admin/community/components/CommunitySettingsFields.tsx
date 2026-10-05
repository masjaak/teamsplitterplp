import { SOSMED_PLATFORMS, type SosmedEntry } from "../model";

export function CommunitySettingsFields({
  introText,
  onIntroTextChange,
  sosmed,
  onSosmedChange,
  whatsapp,
  onWhatsappChange,
}: {
  introText: string;
  onIntroTextChange: (value: string) => void;
  sosmed: SosmedEntry[];
  onSosmedChange: (platform: string, field: "username" | "url", value: string) => void;
  whatsapp: string;
  onWhatsappChange: (value: string) => void;
}) {
  return (
    <>
      <section className="soft-card p-5 sm:p-6">
        <label className="block">
          <h2 className="text-base font-bold text-[var(--ink)]">Intro PLP</h2>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Paragraf “Apa itu Pak Login Pak” di homepage user.
          </p>
          <textarea
            value={introText}
            onChange={(event) => onIntroTextChange(event.target.value)}
            rows={5}
            maxLength={500}
            placeholder="Pak Login Pak (PLP) adalah komunitas mabar..."
            className="soft-input mt-3 w-full resize-none"
          />
          <p className="mt-1 text-right text-[10px] text-[var(--ink-muted)]">
            {introText.length}/500
          </p>
        </label>
      </section>

      <section className="soft-card p-5 sm:p-6">
        <h2 className="text-base font-bold text-[var(--ink)]">Sosmed Links</h2>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Username + URL per platform. Kosongin URL kalau gak mau tampil di homepage user.
        </p>
        <div className="mt-4 space-y-4">
          {SOSMED_PLATFORMS.map((platform) => {
            const entry = sosmed.find((item) => item.platform === platform.id);
            return (
              <div
                key={platform.id}
                className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3"
              >
                <p className="text-xs font-bold tracking-wider text-[var(--ink)] uppercase">
                  {platform.label}
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <input
                    value={entry?.username ?? ""}
                    onChange={(event) =>
                      onSosmedChange(platform.id, "username", event.target.value)
                    }
                    placeholder="username"
                    className="soft-input"
                  />
                  <input
                    value={entry?.url ?? ""}
                    onChange={(event) => onSosmedChange(platform.id, "url", event.target.value)}
                    placeholder="https://..."
                    className="soft-input"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="soft-card p-5 sm:p-6">
        <label className="block">
          <h2 className="text-base font-bold text-[var(--ink)]">Nomor Admin (WhatsApp)</h2>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Format: +628xxxxxxxxxx. Tampil di tombol “Lapor Admin” di homepage user.
          </p>
          <input
            value={whatsapp}
            onChange={(event) => onWhatsappChange(event.target.value)}
            placeholder="+628xxxxxxxxxx"
            inputMode="tel"
            className="soft-input mt-3 w-full"
          />
        </label>
      </section>
    </>
  );
}
