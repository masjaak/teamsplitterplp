# Checkpoint integrasi PLP Hub: email_hash, Hubungkan, writeback profil (20 Des 2026)

Branch `feat/plp-hub-link-writeback` dari `8f4cc37` (sumber production `dpl_AS98sxR8sczeXriadmqSKEgcLgfN`, dibuat 19 Des 19:54 WIB, feed `/api/hub/members` live dan membalas 401 tanpa token).
Kontrak acuan: `matimaneh/plp-hub` `docs/integrasi-web-lama.md` bagian "Menghubungkan akun" dan "Menerima profil", PDF "PLP HUB - Fitur dan Permintaan Integrasi" 20 Des 2026 bagian 3–4.

## Status sisi Hub (main `96249a2`, sudah live)
- Sidik email, link `?hubungkan=`, `diri.simpan` + antrian `g.KW`, pengirim `kirimWebLama()` sudah ada. Aktif hanya kalau `PLP_SHARED_SECRET` (+ `PLP_PROFILE_URL` untuk writeback) diisi di Cloudflare.
- Cron `*/30 * * * *` hanya jalan kalau `MODE=asli` dan `PLP_PLAYERS_URL`/`PLP_PLAYERS_TOKEN` ada. Retry writeback hanya terjadi **setelah sinkron member berhasil** (`sinkronPool` memanggil `kirimWebLama`), maksimal 40 member per siklus, timeout 8 detik per kiriman. Kalau feed web lama gagal, antrian writeback juga tidak dicoba. Gagal ditampilkan di Profil saya (`galat`).
- `updated_at` yang dikirim = waktu simpan profil di Hub (`x.diri.t`), terpisah dari `X-PLP-Time` (waktu kirim). Sesuai kontrak.
- Perbedaan kontrak: Hub mengirim role `"Gold Lane"`, TeamSplitter memakai `"Gold"`. Dipetakan di penerima.

## Yang dibuat di branch ini
| Bagian | File | Catatan |
|---|---|---|
| `email_hash` di feed | `api/plp-hub-members.ts` | Satu akun Google eksternal terverifikasi dari Clerk, lewat Clerk Backend API (`CLERK_SECRET_KEY`). Feed default tetap kompatibel. Mode identity=google menyertakan pending dengan eligible=false, ID MLBB dan penanda verified_google. Jika Clerk gagal mode ini membalas 503. `clerk_user_id` tidak dikirim. |
| `POST /api/hub/link` | `api/plp-hub-link.ts` | JWT Clerk template `convex` diverifikasi (`verifyIdentity`), profil dicari lewat `clerkUserId` + filter eligible yang sama dengan feed. Dua profil pada satu login → tolak. Link 10 menit, nonce `randomUUID`. |
| Tombol | `src/features/profile/HubLinkButton.tsx` | Di Player Passport, bagian "Hanya untuk akunmu", hanya untuk `verified_member`. Hanya membuka origin Hub. |
| `POST /api/hub/profile` | `api/plp-hub-profile.ts`, `server/plp-hub-endpoints.ts`, `server/plp-hub-integration.ts` | Body mentah dibaca sendiri (bukan `req.body`), HMAC waktu-konstan, ±5 menit, maks 4 KB, transaksi `SELECT … FOR UPDATE`. |
| Release guard | `scripts/release-guard-lib.mjs` | Tiga rewrite Hub boleh mendahului daftar rewrite; perubahan lain di `vercel.json` tetap ditolak. |

### Pemilik field (keputusan teknis, minta konfirmasi Reza)
- TeamSplitter memegang identitas: nickname, ID MLBB, server, WhatsApp **tidak pernah ditimpa** dari Hub. Nilai Hub (kecuali WA) disimpan di `profiles.payload.hubProfile`.
- Usulan 22 Des 2026: nickname, ID MLBB, dan server dari Hub masuk ke antrean `profileUpdateRequests` yang sama dengan edit profil di TeamSplitter (`proposeIdentityUpdate`). Profil baru berubah setelah admin menyetujui di `/admin/member-verification?section=updates`. Tidak membuat notifikasi admin atau event Hermes.
  - `none`: simpan role saja, edit lokal lebih baru, identitas sama dengan versi Hub terakhir (sudah pernah diajukan), atau sudah sama dengan profil.
  - `pending`: permintaan dibuat, atau digabung ke permintaan member yang masih terbuka. Field lain di permintaan itu tidak hilang.
  - `withdrawn`: member kembali ke nilai semula di Hub. Field Hub ditarik; permintaan yang jadi kosong ditutup.
  - Nickname yang dipakai profil lain dan server lebih dari 6 angka tidak ikut diajukan.
- WhatsApp dari Hub diabaikan dan tidak disimpan: nomor WA TeamSplitter dipakai verifikasi grup Hermes.
- Role utama/kedua diterapkan kalau versi Hub lebih baru dari edit lokal terakhir (`payload.updatedAt`). Hero hanya di `hubProfile` (TeamSplitter tidak punya field hero).
- Usulan 22 Des 2026: feed `identity=google` membawa `rank` (`currentRank`) dan `rank_stars` (`currentRankStars`, hanya Mythic ke atas) supaya kartu di Hub menampilkan rank terakhir. Feed lama tanpa `identity` tidak berubah.
- Tier, rating, statistik tidak dibaca dari body (key tak dikenal diabaikan, tidak ditolak, supaya Hub bisa menambah field opsional).

### State penerima profil
`401` tanda tangan/waktu salah → `413` body > 4 KB → `400` JSON/field tidak valid atau versi > 5 menit di masa depan → `404` member_id bukan profil eligible → `409` ID MLBB milik profil lain (dicek hanya kalau berbeda dari ID profil sendiri) → `200 {status:"outdated"}` versi ≤ `hubProfile.updatedAt` (duplikat atau batch lama, tanpa tulis) → `200 {status:"saved", rolesApplied, identity}`.
Catatan retry: Hub mengulang semua balasan non-2xx, jadi `404`/`409` akan dicoba lagi tiap 30 menit sampai profil diperbaiki. Terlihat di Profil saya Hub sebagai galat.

## Tes
`server/plp-hub-integration.test.ts`, `server/plp-hub-endpoints.test.ts`, `server/plp-hub-members.test.ts`, `scripts/release-guard.test.ts`, `src/features/profile/HubLinkButton.test.tsx`. Semua memakai fixture, tanpa DB/Clerk/Hub asli.

## Belum terbukti / blocker
1. Env production belum ada: `PLP_SHARED_SECRET` (Vercel, harus sama dengan Cloudflare Hub) dan `CLERK_SECRET_KEY`. Tanpa keduanya: feed tanpa `email_hash`, link/profil membalas 503.
2. SQL `api/plp-hub-profile.ts`/`api/plp-hub-link.ts` hanya dites lewat store tiruan; belum dijalankan ke Neon. Uji pertama di preview Vercel dengan DB non-production atau satu profil uji.
3. Antrian Hub `g.KW` yang tersimpan sebelum endpoint aktif akan langsung terkirim begitu `PLP_PROFILE_URL` diisi (40 per siklus). Sebelum mengisi: Reza cek jumlah dan isi antrian di Panel Tiering; jalankan dulu dengan satu akun uji.
4. Gate linking (akun Google asli auto-link, email ganda, kode kedaluwarsa, pemakaian ulang) dan gate writeback belum dijalankan dengan akun nyata.
5. Riwayat S1–S3: tabel `playerTournamentHistory` (per `profileId`, `seasonLabel`, `placement`, `achievementLabels`, `adminReviewStatus`) dan `playerMatchHistory` sudah ada. Coverage per musim belum dihitung (butuh query read-only ke DB production). Kandidat kontrak: `history: [{season, tournament, team, placement, achievements}]` opsional di feed, hanya baris `adminReviewStatus = "linked"`. Sampai ada keputusan, Hub tetap memakai lencana.

## Urutan aktivasi
Merge + deploy (setelah persetujuan) → isi `PLP_SHARED_SECRET` dan `CLERK_SECRET_KEY` di Vercel, Reza mengisi `PLP_SHARED_SECRET` di Cloudflare → sinkron manual di Hub, cek akun uji auto-link → uji tombol Hubungkan → baru isi `PLP_PROFILE_URL=https://pakloginpak.web.id/api/hub/profile` → simpan profil akun uji, cek `hubProfile` dan role di TeamSplitter → baru aktifkan Pengkinian data.
