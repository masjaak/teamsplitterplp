# Deploy & Preview Workflow

Frontend (Vercel) + backend (Convex) sekarang deploy **barengan & atomik** lewat
satu `git push`. Gak ada lagi "backend duluan, frontend ketinggalan".

## Cara kerja

`vercel.json` → `buildCommand`:

```
npx convex deploy --cmd-url-env-var-name VITE_CONVEX_URL --cmd 'npm run build'
```

`npx convex deploy` baca `CONVEX_DEPLOY_KEY` dari env Vercel, push fungsi Convex,
lalu set `VITE_CONVEX_URL` ke deployment yang benar sebelum `npm run build` jalan.

| Branch        | Frontend URL                                | Backend Convex                    |
| ------------- | ------------------------------------------- | --------------------------------- |
| `main` (prod) | domain utama (`teamsplitterplp.vercel.app`) | **Production** deployment         |
| branch lain   | URL preview unik per-branch                 | **Preview** (fresh, data sendiri) |

Halaman utama **tidak berubah** sampai PR di-merge ke `main`.

## Pre-flight (WAJIB cek di Vercel → Settings → Environment Variables)

Variabel namanya sama (`CONVEX_DEPLOY_KEY`), tapi **dua entri beda scope**:

1. **Production deploy key** → scope **Production** saja.
   (Convex Dashboard → Production deployment → Settings → _Generate Production Deploy Key_.)
2. **Preview deploy key** → scope **Preview** saja.
   (Convex Dashboard → Project Settings → _Generate Preview Deploy Key_.)

> ⚠️ Kalau key **Production-scope** belum keset, build production langsung GAGAL
> setelah perubahan `buildCommand` ini. Pastikan minimal yang Production ada
> sebelum push ke `main`.

## Workflow fitur baru

```bash
git checkout -b fitur/jadwal-baru
# ...ngoding...
git push -u origin fitur/jadwal-baru     # → Vercel bikin Preview URL + backend Convex sendiri
# tes di URL preview (di HP/laptop) — prod & data prod gak kesentuh
# kalau oke:
#   buka PR → merge ke main → naik production (FE + BE atomik)
```

## Catatan

- **Berhenti** `npx convex deploy -y` manual buat prod — sekarang otomatis pas push ke `main`.
- Local dev tetap: `npx convex dev` (+ `npm run dev`).
- (Opsional) seed data preview: tambah `--preview-run 'namaFunction'` di `buildCommand`.
- `VITE_CONVEX_SITE_URL` di `.env.local` saat ini **tidak dipakai** kode — aman diabaikan/dihapus.

## Rollback cepat

Kalau build kepipeline-baru bermasalah, balikin `vercel.json`:

```
"buildCommand": "npm run build",
```

lalu deploy Convex manual lagi (`npx convex deploy -y`) seperti sebelumnya.
