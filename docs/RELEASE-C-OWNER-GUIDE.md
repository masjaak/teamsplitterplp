# Panduan operasi PLP — checkpoint Release C

Panduan ini menjelaskan kontrol yang sudah ada. Release C belum diterima penuh;
acceptance DEV A/B dan bagian yang ditandai belum tersedia tetap wajib diselesaikan.
Gunakan event dummy terisolasi untuk latihan, bukan Squad Clash aktif atau arsip asli.

## Casual Room

1. Dari Admin buka pengelolaan Room Pendaftaran. Buat/konfigurasi room, jadwal,
   kuota dan periode pendaftaran melalui form room yang tersedia.
2. Bagikan URL utama `/room/<kode>`. Member mendaftar melalui halaman itu.
3. Tinjau peserta dan validitasnya sebelum pembagian tim. Gunakan alat pembagian
   yang tersedia pada room tersebut; alur casual lama berbeda dari turnamen canonical.
4. Setelah kegiatan selesai, tandai room selesai melalui pengelolaan room.

Alur casual ujung-ke-ujung belum dijalankan ulang pada checkpoint ini. Jangan
menganggap publikasi tim turnamen dan pembagian tim casual sebagai satu operasi.

## Turnamen individual

1. Buka **Turnamen → Buat event**, pilih 5v5 atau 1vs1, format, kapasitas dan jadwal.
   Pendaftaran individual dan squad memiliki satuan kuota berbeda; periksa Review.
2. Gunakan workspace event untuk membuka pendaftaran, lalu bagikan satu link event.
3. Setelah pendaftaran ditutup, review dan finalisasi peserta yang memenuhi syarat.
4. Untuk 5v5, gunakan board Team Splitter. **Auto Balance** mengisi hasil generator;
   **Acak** mengacak pembagian; **Kosongkan** mengembalikan draft kosong.
5. Ketuk pemain lalu tim tujuan untuk memindahkannya. Ketuk pemain lain untuk
   menukar. **Keluarkan ke pool** mengembalikan pemain dari tim. Isi nama tim dan
   gunakan tombol mahkota untuk memilih kapten.
6. Simpan draft sebelum meninggalkan halaman. Draft boleh belum lengkap. Sebelum
   publikasi, selesaikan daftar validasi: jumlah tim/pemain, pool, kapten dan aturan role.
7. Publikasikan tim secara eksplisit. Peserta kompetisi memakai record tim yang sama;
   tidak perlu mengetik ulang nama tim untuk membuat bracket.
8. Gunakan Format/Bracket Match untuk preview, generate dan publikasi pertandingan.
   Penjadwalan dan pencatatan hasil adalah operasi terpisah. Isi skor menurut BO
   pertandingan; gunakan alur koreksi resmi bila hasil perlu diperbaiki.
9. Selesaikan stage dan turnamen sesuai readiness/progres yang disediakan sistem.

1vs1 tidak membutuhkan Team Splitter. Upload logo khusus tim belum diimplementasikan
oleh workstream ini. Rangkaian 40 pemain sampai champion belum diterima melalui E2E.

## Turnamen squad

1. Pada **Buat event**, gunakan preset Squad Clash atau konfigurasi 5v5 dengan
   registrasi squad. Periksa kapasitas dalam satuan squad dan jumlah cadangan.
2. Bagikan URL event. Kapten mengisi nama/logo squad, roster utama, cadangan yang
   diizinkan, dan konfirmasi persetujuan anggota. Logo memakai upload pendaftaran;
   tidak perlu unggahan kedua untuk kartu squad.
3. Admin meninjau squad pada workspace peserta. Persetujuan tunduk pada kuota,
   kelayakan anggota dan konflik roster; penolakan memerlukan alasan.
4. Setelah delapan squad disetujui untuk preset Squad Clash, review kelompok dan
   preview pertandingan sebelum publikasi. Target preset: dua pool berisi empat,
   12 pertandingan BO1, semifinal silang BO3, final BO5.
5. Kelola jadwal/skor melalui pertandingan canonical. Jangan membuat bracket kedua
   untuk menyamakan data secara manual.

Target preset mempunyai coverage engine sebelumnya; run authenticated delapan squad
sampai champion belum dijalankan pada checkpoint ini.

## Member

Buka satu URL event untuk mendaftar dan melihat status. Gunakan informasi partisipasi,
squad/tim dan pertandingan yang sudah dipublikasikan pada halaman itu. Hub/card lengkap
Release C masih dalam pengembangan; draft tim atau bracket bukan informasi publik.
Redirect URL tournament lama dan pengalaman nonpeserta masih memerlukan acceptance DEV.

## Event dummy dan Trash

Pilih **Event uji (dummy)** saat membuat event latihan. Untuk membuangnya, gunakan
Hapus/Trash pada event yang memenuhi kebijakan, lalu buka filter **Trash**.
**Pulihkan** tidak otomatis membuka pendaftaran atau memublikasikan ulang event.
Hapus permanen hanya tersedia untuk dummy yang memenuhi syarat setelah di-Trash.
Event asli dan hasil historis tidak boleh dijadikan bahan latihan hapus permanen.

## Tim dan Moderasi Review baru

Halaman Tim baru menjelaskan katalog identitas, kode dan ketersediaan. Mengubah
ketersediaan katalog tidak mengganti identitas tim turnamen yang sudah tersimpan.
Halaman Moderasi Review baru menyediakan pencarian, filter status, isi review,
role label serta aksi persetujuan/penolakan dan visibilitas yang terpisah.
Kedua perubahan tersedia pada kandidat/Preview 6731af1, belum dirilis ke frontend produksi.
