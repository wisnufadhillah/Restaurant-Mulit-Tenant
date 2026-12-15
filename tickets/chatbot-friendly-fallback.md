# Perbaikan Fallback Rekomendasi Menu

## Ringkasan

Pertanyaan rekomendasi menu yang gagal diproses model menampilkan pesan generik “Informasi belum tersedia” dan dapat mengarahkan customer ke alur yang tidak relevan. Pada perangkat mobile, beberapa variasi pertanyaan rekomendasi mengalami hasil yang sama.

## Contoh Masalah

- “rekomendasikan menu yang memiliki cita rasa pedas”
- “rekomendasi makanan yang pedas apa?”
- “halo, rekomendasi menu masakan padang yang pedas apa?”

## Perilaku yang Diharapkan

- Pertanyaan pedas dijawab langsung dari katalog tanpa menunggu inference model.
- Jika nama/deskripsi menu mengandung petunjuk seperti balado atau cabai, tampilkan kandidat dengan harga dari API dan jelaskan bahwa tingkat kepedasan belum terverifikasi.
- Jika tidak ada atribut rasa, jelaskan keterbatasan data dengan bahasa yang mudah dipahami.
- Saat katalog atau inference gagal, fallback menyebut bahwa rekomendasi menu sedang gagal dimuat.
- Customer diarahkan ke menu lengkap atau diminta mencoba lagi.
- Fallback rekomendasi tidak mengarahkan customer ke form reservasi.
- Pesan tetap singkat, sopan, dan mudah dipahami di mobile.
- Detail error provider tidak ditampilkan ke customer.

## Batasan

- Fallback tidak mengarang menu, rasa, harga, atau ketersediaan.
- Jika inference gagal, tidak ada order, reservasi, atau pembayaran yang dibuat.
- Jalur normal tetap memakai data menu dari API.

## Pemeriksaan

- [x] Uji rekomendasi pedas hanya dari item yang benar-benar ada di katalog.
- [x] Uji preferensi gurih tanpa atribut rasa yang tersedia.
- [x] Uji kegagalan provider pada pertanyaan rekomendasi menu.
- [x] Pastikan respons memuat pemulihan ke menu lengkap.
- [x] Pastikan respons tidak menyebut form reservasi.
- [x] Pastikan error internal tidak bocor.
- [x] Jalankan seluruh unit test assistant.
