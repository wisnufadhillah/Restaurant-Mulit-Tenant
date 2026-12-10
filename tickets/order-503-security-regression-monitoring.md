# Perbaiki order confirmation, security baseline, dan monitoring

## Tujuan

Memulihkan alur konfirmasi order yang dapat merespons 503, memperkuat baseline keamanan HTTP, menjaga isolasi dan idempotency reservation/order, serta menyediakan sinyal monitoring tanpa mencatat data sensitif.

## Ruang Lingkup

1. Order confirmation dan dependensi backend.
2. Security headers pada web/API sesuai boundary deployment.
3. `/.well-known/security.txt` dengan kontak pelaporan keamanan yang disetujui.
4. Regresi reservation/order pada session, authorization, replay, cancel, dan validasi input.
5. Alert error dan sanitasi log operasional.

## Pekerjaan

### Order confirmation 503

- [ ] Reproduksi 503 pada alur order confirmation dengan data sintetis.
- [ ] Telusuri backend menu, database, order/payment service, proxy, dan error log.
- [ ] Identifikasi root cause, bukan hanya menambah fallback.
- [x] Tambahkan graceful error dengan respons aman dan jalur pemulihan yang jelas.
- [x] Tambahkan retry terbatas hanya untuk kegagalan transient dan operasi yang aman diulang.
- [x] Pastikan retry, double-click, timeout, dan response terputus tidak membuat order ganda melalui idempotency key yang sama.
- [ ] Pertahankan validasi server-side untuk tenant, session, item, harga, total, confirmation, dan idempotency.

### Security headers

- [x] Tambahkan `X-Content-Type-Options: nosniff`.
- [x] Tambahkan `Content-Security-Policy` sesuai asset, API, chat, dan payment return yang benar-benar dipakai.
- [x] Tambahkan `frame-ancestors` dalam CSP dan `X-Frame-Options` sebagai fallback.
- [x] Tambahkan `Referrer-Policy` yang membatasi kebocoran URL.
- [x] Tambahkan `Permissions-Policy` dengan izin minimum.
- [ ] Uji header pada halaman publik, endpoint API, error response, dan deployment proxy yang relevan.
- [ ] Pastikan kebijakan tidak mematahkan chatbot, checkout, payment return, atau navigasi normal.

### Security contact

- [ ] Tambahkan `/.well-known/security.txt` pada origin web yang benar.
- [ ] Isi `Contact` memakai alamat pelaporan keamanan yang disetujui Owner; jangan memakai placeholder pada hasil akhir.
- [ ] Tambahkan `Expires` yang valid dan kebijakan disclosure bila sudah disetujui.
- [x] Tambahkan file publik tanpa secret atau data pribadi; validitas endpoint deployment masih perlu smoke test.

### Regresi reservation/order

- [ ] Uji session isolation antar customer, reservation, order, tenant, dan staff.
- [ ] Uji authorization receipt, management, dan recovery.
- [ ] Uji replay idempotency key dengan payload sama mengembalikan hasil lama.
- [ ] Uji idempotency key sama dengan payload berbeda ditolak.
- [ ] Uji cancel authorization untuk customer, staff, reservation lain, tenant lain, dan batas waktu.
- [ ] Uji validasi input server-side untuk tipe, rentang, tanggal, waktu, jumlah tamu, item, quantity, harga, dan total.
- [ ] Uji kegagalan database/provider dan request paralel tanpa efek ganda.

### Monitoring dan logging

- [x] Tambahkan alert log terstruktur untuk kenaikan 4xx/5xx dengan threshold 5 dalam window 5 menit.
- [x] Tambahkan alert khusus untuk order confirmation 503 dengan threshold 3 dalam window 5 menit; satu alert per window.
- [x] Sertakan route, status, dan correlation/request ID tanpa payload privat pada structured error log.
- [x] Pastikan nomor telepon, token, nonce, credential, header auth, dan data reservasi mentah tidak masuk log perubahan ini.
- [ ] Uji sanitasi log pada success, validation error, timeout, retry, dan failure provider.
- [ ] Dokumentasikan dashboard/alert yang tersedia dan cara membedakan error aplikasi dari error dependency.

## Kriteria Selesai

- [ ] Order confirmation tidak lagi gagal pada kasus reproduksi; kasus transient memiliki graceful error dan retry terbatas.
- [ ] Satu logical order menghasilkan paling banyak satu order/payment attempt sesuai kontrak idempotency.
- [ ] Semua security headers aktif pada response yang relevan tanpa merusak alur web.
- [ ] `/.well-known/security.txt` dapat diakses publik dengan kontak keamanan yang valid.
- [ ] Regresi reservation/order lulus untuk isolation, authorization, replay, cancel, input validation, dan failure path.
- [ ] Alert 4xx/5xx serta order 503 teruji dengan event sintetis.
- [ ] Log verification membuktikan nomor telepon, token, nonce, dan data reservasi mentah tidak tercetak.
- [x] Tidak ada credential, PII nyata, raw payment payload, atau secret dalam artifact perubahan ini.

## Verifikasi Minimum

- Test unit untuk retry, graceful error, idempotency, header, dan sanitasi log.
- Integration PostgreSQL untuk session/tenant isolation, authorization, cancel, dan idempotency.
- Test HTTP untuk response headers dan `security.txt`.
- Test order dengan provider/payment stub deterministik.
- Test alert menggunakan event/error sintetis secara unit test; integrasi ke alert provider masih pending.
- Build/typecheck/lint memakai command dari manifest aktual.
- Catat hasil lokal/staging/sandbox secara terpisah; jangan menyebut production siap tanpa bukti production yang disetujui.

## Status

- Branch kerja: `fix/order-503-security-hardening`
- Status: implementasi parsial; live/staging smoke test, integrasi alert provider, dan kontak keamanan Owner masih pending.
- Bukti lokal: API build/typecheck, web build/typecheck, targeted order/security tests lulus.
