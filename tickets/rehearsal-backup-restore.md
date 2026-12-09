# Rehearsal Backup dan Restore Database

## Tujuan

Memvalidasi bahwa prosedur pencadangan (backup) dan pemulihan (restore) data operasional restoran (database PostgreSQL beserta volume berkas foto menu) dapat dieksekusi secara cepat, andal, dan tanpa kehilangan integritas relasi maupun constraint.

## Latar Belakang

Kegagalan database atau kerusakan data pada saat demonstrasi atau operasional staging memerlukan prosedur pemulihan yang telah teruji sebelumnya. Prosedur ini harus dibuktikan pada basis data terpisah tanpa menimbulkan risiko kerusakan pada basis data staging aktif.

## Ruang Lingkup

1. **Pembuatan Cadangan Data**:
   - Menghasilkan berkas dump terkompresi dari database PostgreSQL yang mencakup seluruh 21 model aplikasi, tipe data khusus, ekstensi, dan exclusion constraint.
   - Mengarsipkan direktori penyimpanan foto menu yang tersimpan di sistem berkas.
2. **Pemulihan pada Lingkungan Bersih**:
   - Menyiapkan database pengujian sementara yang bersih (misal `restaurant_restore_test`).
   - Mengeksekusi perintah pemulihan data (`pg_restore` atau `psql`) ke database pengujian tersebut.
3. **Pemeriksaan Integritas Pasca-Pemulihan**:
   - Menghitung jumlah entitas utama (tenant, outlet, meja, menu, jam buka, reservasi, pesanan) untuk memastikan tidak ada data yang hilang.
   - Menguji bahwa relasi foreign key komposit tetap valid.
   - Menguji bahwa exclusion constraint pencegah overlap reservasi tetap aktif dan berfungsi pada database hasil pemulihan.
   - Memastikan berkas foto menu dapat diakses dan cocok dengan metadata database.
4. **Pembersihan Lingkungan Pengujian**:
   - Menghapus database dan direktori sementara setelah verifikasi selesai.

## Kriteria Selesai

- [x] Perintah dump database berjalan sukses tanpa galat izin atau pemotongan skema (`pg_dump` ke `.local/backups/restaurant_*.dump`).
- [x] Perintah restore pada database sementara selesai dengan kode keluar 0 (`pg_restore` ke `restaurant_restore_test`).
- [x] Verifikasi skema mengonfirmasi 23 tabel, 28 foreign key (19 komposit), 66 index, dan exclusion constraint `reservations_confirmed_no_overlap` aktif.
- [x] Hitungan sumber dan hasil restore cocok: tenants 7, outlets 2, staff 7, menu_items 5, dining_tables 5, weekly_hours 7, reservations 8, orders 17, order_payment_events 1, chat_sessions 655, knowledge_documents 5, menu_uploads 0.
- [x] Query hitungan entitas, status migrasi dan query sampel berjalan setelah restore; tes overlap ditolak oleh exclusion constraint.
- [x] Tidak ada metadata foto menu (`menu_uploads` 0) dan direktori `.local/menu-images` tidak tersedia, jadi arsip/manifest foto tidak berlaku pada rehearsal ini.
- [x] Prosedur langkah-langkah pemulihan terdokumentasi jelas dan siap dipakai jika terjadi insiden saat demonstrasi (`scripts/rehearsal_backup_restore.ps1`).

## Prosedur Pemulihan Darurat (Runbook)

Skrip otomatis tersedia di [`scripts/rehearsal_backup_restore.ps1`](../scripts/rehearsal_backup_restore.ps1):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/rehearsal_backup_restore.ps1
```

Langkah manual darurat jika terjadi insiden saat demo:
1. Pastikan database target aktif (`docker compose up -d --wait database`).
2. Buat cadangan: `pg_dump -h 127.0.0.1 -p <port> -U restaurant -Fc -f .local/backups/restaurant.dump restaurant`.
3. Pulihkan ke database bersih: `createdb` lalu `pg_restore -h 127.0.0.1 -p <port> -U restaurant -d <target_db> --no-owner --no-privileges .local/backups/restaurant.dump`.
4. Pulihkan berkas foto menu ke `.local/menu-images/` dari arsip `.local/backups/menu-images_*.zip`.
5. Verifikasi jumlah tabel, exclusion constraint (`SELECT conname FROM pg_constraint WHERE contype = 'x';`), dan kueri sampel entitas utama sebelum mengarahkan layanan.

## Status Eksekusi

- Rehearsal dijalankan 8 Desember 2026 dengan image `pgvector/pgvector:0.8.1-pg17` (PostgreSQL 17.8); 22 migrasi terpasang, terakhir `20261207180000_order_fulfillment_status`, tanpa migrasi tertunda.
- `pg_dump` custom format menghasilkan 153.731 byte; restore ke database unik `rehearsal_20261208_k` selesai sukses. Dump kemudian dibersihkan setelah bukti dicatat.
- Verifikasi hasil restore: 23 tabel, 28 foreign key (19 komposit), 66 index, 0 enum, seluruh 22 catatan migrasi cocok, dan hitungan entitas di atas sama dengan sumber.
- Query sampel join reservasi-meja mengembalikan 8 baris yang valid.
- Negative test mencoba membuat reservasi confirmed pada meja/waktu yang sama dan ditolak oleh `reservations_confirmed_no_overlap`.
- Tidak ada arsip foto karena direktori file tidak tersedia dan `menu_uploads` kosong. Database target sementara dibersihkan otomatis; database sumber tetap `restaurant`.
- Durasi rehearsal sukses 1,97 detik (tidak termasuk migrasi Prisma yang melaporkan tidak ada migrasi tertunda). Tidak ada password, token, atau data kontak yang dicatat.

## Langkah Pengerjaan

1. Eksekusi perintah `pg_dump` dengan format custom/tar terkompresi pada database lokal sumber.
2. Buat database pengujian lokal baru menggunakan perintah pembuatan database standar.
3. Jalankan `pg_restore` ke database pengujian baru tersebut dan catat seluruh pesan keluaran.
4. Jalankan kueri validasi penghitungan baris tabel dan uji insert reservasi uji coba untuk memastikan exclusion constraint aktif.
5. Verifikasi keterbacaan berkas aset foto menu terhadap kunci penyimpanan di database.
6. Catat durasi proses dan panduan perintah pemulihan darurat.
