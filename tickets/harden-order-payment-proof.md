# Lengkapi proof order dan pembayaran

## Tujuan

Membuktikan order dihitung server, pembayaran tidak dapat dipalsukan browser, dan retry provider aman.

## Pekerjaan

- Verifikasi total, item, harga, tenant, session, dan idempotency selalu berasal dari backend.
- Verifikasi confirmation token/quote expiry dan invalidasi saat ringkasan berubah.
- Uji paralel create dengan key sama dan payload berbeda.
- Uji signature Midtrans salah, nominal berbeda, order tidak dikenal, duplicate webhook, webhook terlambat, dan database failure.
- Pastikan `settlement` bersifat monotonic dan hanya webhook valid yang mengubah status lunas.
- Pastikan callback browser, redirect, dan `onSuccess` hanya memuat ulang status backend.
- Pastikan token Snap, URL pembayaran, Server Key, raw webhook, dan header auth tidak masuk response/log/transcript.
- Tetapkan sandbox smoke test dan gate konfigurasi production tanpa mengaktifkan credential live.

## Progress

- [x] Quote harga dihitung backend tanpa membuat order atau memanggil Snap.
- [x] Confirmation token expired dan perubahan harga/menu ditolak.
- [x] Idempotency retry dan parallel same-key claim diuji.
- [x] Harga tambahan dari browser, key kosong, quantity invalid, dan payload invalid ditolak.
- [x] Signature SHA512 Server Key, nominal, currency, order identity, dan status provider divalidasi.
- [x] Duplicate, parallel, dan out-of-order webhook menjaga status monotonic serta satu audit.
- [x] Callback/redirect browser tidak mengubah status pembayaran.
- [x] API order test: 30 lulus.
- [x] E2E payment return desktop/mobile: 2 lulus.
- [x] PostgreSQL order integration dijalankan pada database lokal dengan provider stub.
- [ ] Sandbox smoke test provider dijalankan terpisah.

## Acceptance

- Harga dari browser/model diabaikan atau ditolak.
- Satu logical order menghasilkan maksimal satu transaksi provider.
- Duplicate notification tidak menggandakan event atau audit.
- Status gagal terlambat tidak menurunkan settlement.
- Semua test memakai stub deterministik kecuali smoke test sandbox terpisah.
