# Lengkapi bukti operasional dan kesiapan demo

## Tujuan

Mengubah status implementasi parsial menjadi bukti yang dapat diulang pada lingkungan lokal/staging yang aman.

## Pekerjaan

- Jalankan command build, typecheck, unit, integration PostgreSQL, concurrency, dan E2E dari manifest aktual.
- Nyalakan database lokal dengan secret privat tanpa mencetak nilainya.
- Rehearsal backup/restore PostgreSQL dan foto menu pada target terpisah.
- Verifikasi health API, assistant, web, migrasi, seed sintetis, dan rollback feature flag.
- Jalankan smoke test model gratis dengan data sintetis; catat model/provider/tanggal tanpa credential.
- Uji fallback ketika model, API, database, Snap, atau webhook gagal.
- Bedakan bukti lokal, staging, sandbox, dan production; jangan menyebut production siap tanpa smoke test production yang disetujui.

## Progress

- [x] Branch kerja terpisah dibuat dan perubahan diuji tanpa credential.
- [x] API build lulus.
- [x] Web typecheck dan production build lulus.
- [x] Assistant targeted tests lulus dengan data sintetis.
- [x] Reservation E2E desktop/mobile lulus setelah perbaikan stale action.
- [x] Payment return E2E desktop/mobile lulus.
- [x] PostgreSQL Docker order integration dijalankan pada environment aktif.
- [x] Reservation recovery/concurrency integration lulus dengan explicit local write approval.
- [ ] Backup/restore PostgreSQL dan foto menu direhearsal ulang.
- [ ] Smoke test provider sandbox dijalankan terpisah.

## Acceptance

- Semua command aktual terdokumentasi lewat hasil exit code dan ringkasan aman.
- Backup dapat dipulihkan dan diverifikasi tanpa mengganggu database aktif.
- Demo tetap dapat menjalankan website dan form saat assistant/provider mati.
- Tidak ada secret, PII nyata, token, atau raw payload pada laporan/tiket.
- Gap yang belum lulus tetap ditandai blocked atau pending, bukan dianggap selesai.
