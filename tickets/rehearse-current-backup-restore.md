# Rehearse backup dan restore pada schema terkini

## Tujuan

Membuktikan backup/restore PostgreSQL dan aset foto menu masih valid setelah migrasi order, confirmation, fulfillment, dan perubahan terbaru lainnya.

## Batas keamanan

- Hanya database lokal Docker atau target sementara.
- Tidak memakai staging/production.
- Tidak menjalankan `drop`, `reset`, atau menghapus volume aktif.
- Credential tetap dibaca dari environment/secret lokal dan tidak dicatat.
- Target restore harus terpisah dari database sumber.

## Pekerjaan

- Jalankan migrasi terbaru pada database lokal sumber.
- Buat custom-format dump PostgreSQL ke direktori backup lokal yang di-ignore Git.
- Arsipkan direktori foto menu dan catat manifest path/hash tanpa membuka isi secret.
- Restore ke database sementara dengan nama unik.
- Verifikasi tabel, enum, index, foreign key komposit, exclusion constraint, dan migration history.
- Bandingkan jumlah row tenant, outlet, staff, menu, meja, jam, reservasi, order, payment event, chat session, dan knowledge.
- Jalankan query sampel dan satu negative test overlap reservasi pada database hasil restore.
- Verifikasi metadata foto menu memiliki file yang dapat dibaca.
- Bersihkan database dan artefak sementara setelah bukti tersimpan aman.
- Perbarui runbook hanya dengan command yang benar-benar berhasil.

## Acceptance

- [ ] Dump selesai tanpa error dan ukurannya masuk akal.
- [ ] Restore ke target terpisah selesai dengan exit code 0.
- [ ] Schema serta migration history sesuai database sumber.
- [ ] Foreign key komposit dan exclusion constraint aktif.
- [ ] Row count entitas utama cocok dengan sumber.
- [ ] Query sampel berhasil setelah restore.
- [ ] Overlap reservasi tetap ditolak pada database restore.
- [ ] Foto menu dapat dibaca dan cocok dengan metadata.
- [ ] Target sementara dibersihkan tanpa menyentuh database sumber.
- [ ] Bukti tidak berisi password, token, PII nyata, atau raw credential.

## Output

Catat tanggal, versi image PostgreSQL, migration terakhir, durasi dump/restore, hasil pemeriksaan, dan residual risk. Jangan menganggap production siap hanya karena rehearsal lokal lulus.
