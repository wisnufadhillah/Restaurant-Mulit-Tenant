# Onboarding FAQ restoran

Panduan ini untuk pemilik restoran yang mengelola jawaban chatbot dari Owner Dashboard. Tidak perlu command, akses database, atau data demo.

## Sebelum mulai

1. Masuk ke dashboard menggunakan akun **Pemilik restoran** untuk tenant restoran yang benar.
2. Siapkan fakta yang telah dikonfirmasi: jam/lokasi, fasilitas, kebijakan, metode pembayaran, menu, alergi, dan layanan yang memang tersedia.
3. Jangan memasukkan data pelanggan, nomor rahasia, password, klaim sertifikasi/izin, atau fakta yang belum dikonfirmasi. Informasi harga, ketersediaan menu, dan reservasi tetap berasal dari katalog/API operasional, bukan FAQ.

## Membuat dan memublikasikan FAQ

1. Buka **FAQ chatbot** lalu pilih **Tambah FAQ**.
2. Tulis judul berupa pertanyaan yang mungkin diajukan pelanggan. Pilih topik yang sesuai dan tulis jawaban dengan konteks yang cukup agar bisa dipahami tanpa pertanyaan sebelumnya.
3. Simpan sebagai draft. Draft belum digunakan chatbot.
4. Buka **Lihat revisi**, baca seluruh judul dan bagian jawaban, lalu isi catatan pemeriksaan. Catatan sebaiknya menyebut sumber internal atau tanggal pengecekan, tanpa memasukkan data rahasia.
5. Pilih **Setujui revisi** setelah memastikan fakta dan redaksinya benar. Persetujuan tercatat pada akun pemilik dan mengikat isi revisi tersebut.
6. Pilih **Publikasikan**. Versi baru menjadi sumber aktif; versi sebelumnya tersimpan untuk histori dan rollback.
7. Coba pertanyaan dari halaman chat restoran. Buka bagian **Sumber jawaban** dan pastikan judul/isi excerpt sesuai dengan FAQ yang baru dipublikasikan.

## Mengubah dan mengembalikan jawaban

- Gunakan **Buat revisi baru**. Versi yang sedang tayang tetap aktif sampai draft baru disetujui dan dipublikasikan.
- Gunakan **Rollback ke versi ini** untuk mengaktifkan ulang revision terdahulu yang sudah disetujui. Periksa chatbot setelah rollback.
- Gunakan **Unpublish FAQ** jika jawaban tidak lagi berlaku atau belum bisa diverifikasi. Chatbot akan berhenti mengambil dokumen tersebut.
- Simpan perubahan satu topik per dokumen bila memungkinkan supaya pemeriksaan dan rollback tetap mudah.

## Konten yang tidak pasti

Jangan mengisi dugaan untuk melengkapi daftar. Tinggalkan topik tanpa jawaban sampai pemilik dapat memeriksanya; chatbot seharusnya memakai fallback dan mengarahkan pelanggan untuk menghubungi staf.

## Jika ada kendala

- Draft atau revision tidak muncul: muat ulang daftar dan pastikan akun masih masuk sebagai pemilik tenant yang sama.
- Tombol aksi ditolak: pastikan sesi owner aktif. Staff operasional tidak berwenang menyetujui atau memublikasikan FAQ.
- Chat masih memberi fallback: pastikan revision tampil sebagai **Tayang di chatbot**, lalu cek bahwa tenant pada halaman chat adalah tenant yang sama.
- Jangan mengirim token/session atau data pelanggan lewat catatan FAQ. Laporkan error dengan waktu kejadian dan tenant slug saja.
