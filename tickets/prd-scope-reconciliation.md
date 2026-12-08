# Penyelarasan scope chatbot dan order

## Tujuan

Tetapkan satu kontrak produk yang konsisten antara dokumen kebutuhan, API, assistant, widget, dashboard, dan test.

## Masalah

Dokumen dan implementasi memiliki beberapa istilah berbeda tentang:

- apakah assistant hanya membuat draft atau juga memanggil create setelah konfirmasi UI;
- apakah order berada di chatbot atau hanya kanal web privat;
- batas kewenangan assistant terhadap payment dan status order;
- runtime assistant yang aktif versus artefak eksperimen lama.

## Pekerjaan

- Tetapkan kontrak final: assistant hanya membaca data dan menyiapkan draft; mutasi hanya melalui private UI/API.
- Tetapkan apakah `create reservation` dan `create order` dilakukan oleh private UI dengan konteks konfirmasi, bukan oleh model.
- Sinkronkan action registry, schema response, API route, widget, assistant prompt, dan test.
- Hapus istilah atau contoh yang bertentangan dari dokumen produk aktif.
- Pastikan fallback read-only/form tetap tersedia melalui feature flag.

## Acceptance

- Satu tabel scope menjadi acuan API, assistant, web, dan test.
- Tidak ada tool assistant yang dapat membayar, menandai lunas, melihat/membatalkan booking privat, atau menulis bisnis tanpa private confirmation.
- Test menolak action unknown, field tambahan, `confirmed=true` dari model, dan tenant/role dari browser.
- Kontrak dapat dikembalikan ke read-only tanpa mematikan website.
