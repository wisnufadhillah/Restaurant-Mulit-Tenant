# Lengkapi acceptance alur reservasi chatbot

## Tujuan

Membuktikan customer sintetis dapat menyelesaikan reservasi dari chat sampai receipt tanpa melewati batas keamanan.

## Pekerjaan

- Tetapkan keputusan UI: form privat inline atau section reservasi yang sudah ada.
- Pastikan tanggal, waktu, jumlah tamu dinormalisasi ke waktu outlet dan diklarifikasi bila ambigu.
- Pastikan availability selalu berasal dari API dan menyatakan slot belum ditahan.
- Pastikan proposal memiliki expiry, request hash, nonce, tenant/session binding, dan invalidasi saat detail berubah.
- Pastikan kontak hanya dikirim dari form privat.
- Pastikan confirm, cancel, recovery, double click, refresh, dan response terputus memakai idempotency yang sama.
- Tambahkan E2E desktop/mobile/keyboard serta skenario AI offline, slot berubah, session expired, dan conflict.

## Progress

- [x] Form privat inline dipakai untuk kontak dan konfirmasi.
- [x] Normalisasi tanggal/jam/jumlah tamu serta availability tenant-scoped diuji pada assistant.
- [x] API menolak input privat invalid, payload berubah, nonce expired, dan authority field.
- [x] Internal reservation tool membutuhkan signed active chat context.
- [x] Web typecheck dan build lulus.
- [x] E2E desktop/mobile sampai receipt lulus.
- [x] Reservation recovery, concurrent confirmation, audit rollback, dan lost response diuji pada PostgreSQL lokal.
- [ ] Browser E2E retry, double click, refresh, session expired, response terputus, dan conflict dibuktikan penuh.

## Acceptance

- Tanpa klik kontrol UI tidak ada reservasi.
- Retry payload sama mengembalikan receipt yang sama.
- Payload berbeda dengan key sama ditolak.
- Concurrency satu meja menghasilkan maksimal satu booking confirmed.
- Receipt dan management session tidak masuk transcript, prompt, URL, atau log mentah.
- Form reservasi tetap berfungsi saat assistant/provider gagal.
