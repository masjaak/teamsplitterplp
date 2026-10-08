import type { Dispatch, FormEvent, SetStateAction } from "react";
import type { CurrentAdmin } from "@/lib/admin-auth";

type ProfileForm = { username: string; displayName: string };
type PasswordForm = { currentPassword: string; newPassword: string; confirmPassword: string };

type Props = {
  myProfile: CurrentAdmin | null;
  profileError: boolean;
  profileForm: ProfileForm;
  setProfileForm: Dispatch<SetStateAction<ProfileForm>>;
  profileBusy: boolean;
  onSaveProfile: (event: FormEvent<HTMLFormElement>) => void | Promise<void>;
  passwordForm: PasswordForm;
  setPasswordForm: Dispatch<SetStateAction<PasswordForm>>;
  passwordBusy: boolean;
  onSavePassword: (event: FormEvent<HTMLFormElement>) => void | Promise<void>;
};

export function AdminProfileSecuritySection(props: Props) {
  const {
    myProfile,
    profileError,
    profileForm,
    setProfileForm,
    profileBusy,
    onSaveProfile: saveProfile,
    passwordForm,
    setPasswordForm,
    passwordBusy,
    onSavePassword: savePassword,
  } = props;

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-[var(--ink)]">PENGATURAN SUPERADMIN</h2>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Kelola identitas dan keamanan akun Superadmin yang sedang digunakan.
        </p>
      </div>
      <div className="soft-card grid gap-6 p-5 sm:p-6 lg:grid-cols-2">
        {myProfile ? (
          <>
            <form onSubmit={saveProfile} className="space-y-4">
              <div>
                <label className="text-sm font-semibold text-[var(--ink)]">
                  Username
                  <input
                    value={profileForm.username}
                    onChange={(event) =>
                      setProfileForm((current) => ({
                        ...current,
                        username: event.target.value,
                      }))
                    }
                    className="soft-input mt-1 w-full"
                    autoComplete="username"
                    required
                  />
                </label>
              </div>
              <div>
                <label className="text-sm font-semibold text-[var(--ink)]">
                  Nama Tampilan
                  <input
                    value={profileForm.displayName}
                    onChange={(event) =>
                      setProfileForm((current) => ({
                        ...current,
                        displayName: event.target.value,
                      }))
                    }
                    className="soft-input mt-1 w-full"
                    required
                  />
                </label>
              </div>
              <div className="grid gap-2 text-sm text-[var(--ink-secondary)] sm:grid-cols-2">
                <p>
                  <span className="block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                    Role
                  </span>
                  Superadmin
                </p>
                <p>
                  <span className="block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                    Status
                  </span>
                  Active
                </p>
              </div>
              <button type="submit" disabled={profileBusy} className="soft-button-primary">
                {profileBusy ? "Menyimpan…" : "Simpan Profil"}
              </button>
            </form>

            <form
              onSubmit={savePassword}
              className="space-y-4 border-t border-[var(--line)] pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0"
            >
              <div>
                <h3 className="font-semibold text-[var(--ink)]">Ubah Password</h3>
                <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                  Sesi lain untuk akun ini akan dikeluarkan setelah perubahan berhasil.
                </p>
              </div>
              <label className="block text-sm font-semibold text-[var(--ink)]">
                Password Saat Ini
                <input
                  type="password"
                  value={passwordForm.currentPassword}
                  onChange={(event) =>
                    setPasswordForm((current) => ({
                      ...current,
                      currentPassword: event.target.value,
                    }))
                  }
                  className="soft-input mt-1 w-full"
                  autoComplete="current-password"
                  required
                />
              </label>
              <label className="block text-sm font-semibold text-[var(--ink)]">
                Password Baru
                <input
                  type="password"
                  value={passwordForm.newPassword}
                  onChange={(event) =>
                    setPasswordForm((current) => ({
                      ...current,
                      newPassword: event.target.value,
                    }))
                  }
                  className="soft-input mt-1 w-full"
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </label>
              <label className="block text-sm font-semibold text-[var(--ink)]">
                Konfirmasi Password Baru
                <input
                  type="password"
                  value={passwordForm.confirmPassword}
                  onChange={(event) =>
                    setPasswordForm((current) => ({
                      ...current,
                      confirmPassword: event.target.value,
                    }))
                  }
                  className="soft-input mt-1 w-full"
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </label>
              <button type="submit" disabled={passwordBusy} className="soft-button-secondary">
                {passwordBusy ? "Menyimpan…" : "Ubah Password"}
              </button>
            </form>
          </>
        ) : (
          <p className="text-sm text-[var(--ink-muted)]">
            {profileError ? "Pengaturan akun belum berhasil dimuat." : "Memuat…"}
          </p>
        )}
      </div>
    </section>
  );
}
