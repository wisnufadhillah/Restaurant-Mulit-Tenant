# Perbaikan Jawaban Chatbot Berbasis Sumber

## Ringkasan

Chatbot belum konsisten memilih sumber yang tepat untuk pertanyaan customer. Beberapa pertanyaan menu masuk ke fallback FAQ, sedangkan pertanyaan kebijakan atau kanal pemesanan dapat dijawab tanpa bukti yang sesuai.

## Contoh Masalah

- "Halo, rekomendasi menu masakan Padang yang pedas apa?" tidak menampilkan rekomendasi dari menu aktif.
- "Harga segitu sudah termasuk nasi apa belum?" tidak diarahkan ke sumber kebijakan restoran.
- "Apakah sudah ada di Google Maps?" tidak memakai sumber informasi restoran yang tersedia.
- "Bisa order lewat ShopeeFood atau GoFood?" mendapat fallback generik.

## Perilaku yang Diharapkan

- Rekomendasi menu membaca katalog aktif tenant terlebih dahulu.
- Jawaban rekomendasi hanya menyebut menu yang ada pada katalog dan tidak mengarang atribut, harga, atau popularitas.
- Pertanyaan tentang nasi, Google Maps, GoFood, dan ShopeeFood mencari FAQ/policy published.
- Jika sumber tidak tersedia, chatbot menyatakan informasi belum dapat dipastikan tanpa menebak.
- Jika katalog menu kosong, chatbot menjelaskan menu aktif belum tersedia, bukan menampilkan fallback FAQ.

## Batasan

- Harga, ketersediaan, nama menu, dan profil restoran tetap berasal dari API.
- Informasi Google Maps dan kanal delivery tidak boleh dibuat jika belum tercatat pada sumber resmi.
- Chatbot tidak membuat pesanan atau pembayaran.

## Pemeriksaan

- [x] Uji rekomendasi dengan katalog menu berisi item pedas.
- [x] Uji katalog kosong dan respons model yang menyebut item di luar katalog.
- [x] Uji pertanyaan tentang harga termasuk nasi.
- [x] Uji pertanyaan Google Maps.
- [x] Uji pertanyaan ShopeeFood dan GoFood.
- [x] Jalankan seluruh unit test assistant.
