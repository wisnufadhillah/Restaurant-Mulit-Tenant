# Audit Lanjutan Chatbot — 30 November 2026

## Update Improvement — 30 November 2026

### Perubahan

- Chat sekarang dapat menyiapkan usulan sampai tiga menu dalam satu pesan, menggabungkan item yang sama, dan menampilkan total gabungan dari harga menu API.
- Follow-up seperti “Kalau saya ambil dua porsi, berapa totalnya?” menyebut subtotal/total dalam jawaban.
- Shortcut pesanan memakai nama menu yang cocok persis dan jumlah yang jelas. Near-match seperti “Ayam Pop” tidak boleh berubah menjadi Gulai ayam. Konteks lama juga tidak dipakai bila customer menyebut menu baru yang berbeda.
- Action order divalidasi lagi oleh API terhadap menu yang disebut atau satu item konteks yang jelas, dan item yang sudah tidak tersedia ditolak.
- Widget menampilkan subtotal tiap item dan total draft setelah beberapa action dipilih. Draft tetap lokal; pembuatan order memerlukan tindakan customer yang terpisah.
- Auditor browser menunggu composer benar-benar aktif setelah pemeriksaan capability, bukan berhenti setelah jeda tetap yang terlalu singkat.

### Verifikasi

- Assistant: uv run --project . python -m unittest test_conversation_runner — 23 tes lulus.
- API: build lulus; node --test test/chat-cards.test.cjs test/chat-message.test.cjs — 7 tes lulus.
- Browser UI: 2 tes Playwright lulus untuk subtotal satu item dan penyusunan dua item ke draft lokal. Kedua tes memakai response mock dan memastikan tidak ada POST order.
- node --check scripts/audit-chatbot.mjs dan git diff --check lulus.
- Tidak ada order, pembayaran, atau reservasi yang dibuat dalam tes.

### Status live

- Pada 30 November 2026 pukul 14:34 UTC, `pnpm qa:chatbot` terhubung ke Chrome CDP dan UI lokal. Skenario multi-item berjalan di runtime aktif: dua item menghasilkan total Rp108.000 dan dua action draft. Tidak ada request mutasi order/reservasi atau JavaScript error. Laporan dan screenshot: `.local/chatbot-audit/2026-11-30T14-34-41Z/report.md`.
- Pengujian live tambahan dengan frasa pengguna persis: `saya ingin pesen dendeng balado 2` menghasilkan HTTP `/chat/session` 200 dan `/chat/messages` 200, tetapi assistant `unavailable`; diagnosis inference mencatat `rate_limited` HTTP 429. UI menjawab “Informasi belum tersedia…” serta menampilkan action “Buka form reservasi”.
- Pembanding `Saya ingin pesan 2 porsi Rendang sapi` berhasil lewat jalur deterministik (0 request model), menawarkan 2 × Rp35.000 = Rp70.000 sebagai draft. `Pesan 2 porsi Dendeng balado` juga berhasil (0 request model), 2 × Rp38.000 = Rp76.000. Jadi contoh Dendeng gagal karena variasi frasa yang tidak cocok dengan parser, bukan karena menu/harganya tidak ada.
- Follow-up `ubah jadi 1 porsi saja` sesudah usulan Rendang tidak dikenali oleh jalur deterministik; ia masuk ke inference, lalu mendapat diagnosis 429 dan menampilkan fallback generik. Rekomendasi `Rekomendasikan menu yang tidak pedas.` juga terkena 429. Keberhasilan/kualitas jawaban model bebas belum dapat dinilai selama limit inference ini aktif.
- Skenario otomatis saat itu: 4 lulus, 3 terblokir, 0 gagal. Menu harga, konteks harga, dan availability reservasi terblokir 429. Latensi 253–626 ms yang tercatat adalah latensi UI end-to-end pada request tersebut, bukan ukuran latensi model murni.

## Ringkasan Temuan

| No | Temuan | Area | Prioritas | Bukti source |
| --- | --- | --- | --- | --- |
| 1 | Setelah refresh, state order dan kunci idempotensi hilang; pengiriman ulang dapat membuat order kedua. | Sesi dan order | Tinggi | `ChatbotWidget.tsx:56-60,64-76,118-124`; `orders.controller.ts:118-130` |
| 2 | Pemulihan riwayat hanya menyimpan teks dan keranjang; kartu dan action interaktif hilang. Tombol sesi baru juga tidak tampil saat sesi sehat. | Sesi percakapan | Sedang | `ChatbotWidget.tsx:64-76,220-222,249-255` |
| 3 | Respons fallback chatbot tidak ditambahkan ke history server. | Sesi percakapan | Sedang | `chat-message.controller.ts:76-81,82-95` |
| 4 | Port default assistant berbeda dari port yang dijalankan pada mode development. | Integrasi API–assistant | Sedang | `chat-message.controller.ts:36`; `dev.cjs:25`; `.env.example:9` |

## Status Temuan Baseline

Baseline diringkas dari enam area pada `chabot-improving.md` dan `chatbot-update.md`.

| No | Temuan baseline | Status | Bukti |
| --- | --- | --- | --- |
| 1 | Keterangan reservasi perlu berbentuk kalimat yang jelas. | Belum | `ReservationSection.tsx:133` masih memakai fragmen `Tanpa akun · Durasi 90 menit · Pesan minimal 60 menit sebelumnya, maksimal 30 hari ke depan.` |
| 2 | Navigasi kembali ke menu utama dan pilihan informasi. | Selesai | `ChatbotWidget.tsx:210-212` menangani `menu utama`/`kembali`; `:237` menampilkan shortcut Menu utama, Menu, Info restoran, dan Jam buka. |
| 3 | Satu transaksi dapat berisi beberapa item. | Selesai | `ChatbotWidget.tsx:105-113,243` menambah baris keranjang berbeda dan menghitung total; `orders.controller.ts:102-128` menerima hingga 30 baris dan menghitung harga dari database. |
| 4 | Perintah chat dapat menyiapkan item dengan jumlah tertentu. | Satu item dan multi-item terbukti live untuk pola parser yang didukung; variasi bahasa alami belum konsisten | Live: Rendang 2 × Rp35.000, Dendeng 2 × Rp38.000, serta multi-item Rp108.000. Parser membaca jumlah sebelum nama menu dan hanya mengenali kata kerja tertentu; lihat temuan QA live di bawah. |
| 5 | Riwayat, keranjang, dan sesi baru pulih dengan benar setelah refresh. | Sebagian | `ChatbotWidget.tsx:64-76` menyimpan teks pesan dan keranjang; serialisasi tidak menyertakan `cards`/`actions` atau state `order`/`orderAttempt`. Tombol sesi baru hanya dirender ketika `!ready` pada `:249-255`. Lihat temuan 1–2. |
| 6 | Customer mendapat pembaruan status pembayaran/pesanan. | Sebagian | `ChatbotWidget.tsx:85-96,148-155,246-247` memeriksa status tiap 5 detik dan menampilkan status di widget selama state order tersedia. Tidak ada bukti notifikasi keluar pada jalur yang diaudit; notifikasi email/WhatsApp perlu keputusan scope tersendiri. |

## Temuan QA Live: Keluwesan Percakapan dan Batas Inference

Pengujian berikut dilakukan melalui UI Chrome yang berjalan pada `http://127.0.0.1:3000`; endpoint chat dan runtime assistant yang aktif memberi respons. Skenario aman: tidak menekan tombol pembuatan order, tidak mengonfirmasi reservasi, dan tidak memulai pembayaran.

### 1. Variasi bahasa pesanan jatuh ke fallback, padahal item ada

**Bukti live**

| Pesan | Hasil browser |
| --- | --- |
| `saya ingin pesen dendeng balado 2` | Session 200, pesan 200; status assistant `unavailable`; satu request model gagal `rate_limited` HTTP 429. Teks: “Informasi belum tersedia. Silakan gunakan halaman atau form web restoran.” UI action: “Buka form reservasi”. |
| `Saya ingin pesan 2 porsi Rendang sapi` | Status `ok`, nol request model. Usulan 2 porsi Rendang sapi, Rp70.000; action draft tersedia. |
| `Pesan 2 porsi Dendeng balado` | Status `ok`, nol request model. Usulan 2 porsi Dendeng balado, Rp76.000; action draft tersedia. |

Harga live pada kartu menu: Rendang sapi Rp35.000 dan Dendeng balado Rp38.000 per porsi. Tidak ada order dibuat pada skenario tersebut.

**Akar masalah yang didukung source**

`apps/assistant/conversation_runner.py:124–135` memakai parser pola tetap: kata kerja harus cocok dengan daftar `pesan|memesan|pesankan|order|siapkan|susun|buatkan|tambahkan|tambah|ambil|ambilkan`; jumlah harus muncul sebelum nama menu. Ejaan percakapan `pesen` tidak ada di daftar, dan kuantitas di belakang nama (`dendeng balado 2`) tidak cocok dengan pola. Ketika fast path tidak cocok, permintaan dilempar ke model. Pada pengujian ini model kena 429, lalu UI tidak bisa menyiapkan proposal.

**Dampak**

Perbedaan kecil dalam ejaan dan urutan kata mengubah hasil dari “siapkan draft order” menjadi jawaban generik plus CTA reservasi yang tidak relevan. Ini bukti langsung bahwa kesan statis berasal dari parser intent yang sempit dan ketergantungan fallback pada inference; kegagalan inference memperlihatkan masalah tersebut, tetapi bukan penyebab tunggal mismatch frasa.

### 2. Koreksi jumlah pada proposal belum menjadi alur deterministik

**Bukti live**

Sesudah `Saya ingin pesan 2 porsi Rendang sapi` sukses, follow-up `ubah jadi 1 porsi saja` menghasilkan status `unavailable`, satu request model dengan HTTP 429, dan fallback “Informasi belum tersedia…”/“Buka form reservasi”. Tidak ada mutasi.

**Akar masalah yang didukung source**

`conversation_runner.py:158–172` hanya menangani konteks order ketika pesan baru juga memiliki kata kerja order/konteks eksplisit dan kuantitas. Frasa “ubah jadi …” tidak memenuhi kondisi itu. Jalur koreksi draft kemudian bergantung pada model; sementara widget memaparkan action penambahan item ke draft, bukan kontrol koreksi jumlah percakapan yang terbukti pada audit ini.

**Dampak dan batas bukti**

Customer tidak dapat mengandalkan koreksi singkat dalam percakapan ini. Karena inference 429, belum dapat disimpulkan bagaimana model merespons koreksi tersebut ketika limit teratasi; yang terverifikasi adalah tidak ada fallback deterministik dan pengalaman pada kondisi gangguan buruk.

### 3. Rekomendasi berbasis preferensi hanya dapat diuji lewat model

**Bukti live**

`Rekomendasikan menu yang tidak pedas.` menghasilkan status `unavailable`, satu request model gagal `rate_limited` HTTP 429, jawaban generik “Informasi belum tersedia…”, serta action “Lihat menu lengkap”.

**Akar masalah / dampak**

Instruksi model meminta rekomendasi dari menu aktual (`conversation_runner.py:201`), tetapi tidak ada jalur deterministik rekomendasi/preferensi yang terlihat di handler order. Saat inference terkena rate limit, assistant tidak dapat memakai daftar menu untuk menjawab rekomendasi sederhana secara percakapan. Akurasi rekomendasi ketika inference tersedia belum tervalidasi; jangan menyatakan rekomendasi mengarang atau salah berdasarkan percobaan yang diblokir ini.

### 4. Near-match menjaga agar tidak mengarang item, tetapi recovery tidak membantu

Skenario otomatis `Saya mau pesan 1 porsi Ayam Pop.` tidak menawarkan Gulai ayam sebagai pengganti otomatis, jadi tidak ada usulan menu salah. Namun status runtime `partial` dan respons hanya menyatakan assistant terganggu lalu menampilkan kartu menu serta action “Lihat menu lengkap”; ia tidak menyebut dengan jelas bahwa Ayam Pop tidak ditemukan atau meminta customer memilih alternatif. Pemeriksaan otomatis sebelumnya hanya memeriksa tidak adanya Gulai ayam dan menandainya lulus, sehingga melewatkan mutu recovery. Ini temuan UX baru, bukan bukti hallucination.

### 5. Temuan yang bukan bug AI: data jam belum dikonfigurasi

`Jam buka hari ini?` mendapat status `ok`, nol request model, dan jawaban `Jam buka hari ini belum tersedia.` Ini konsisten dengan jalur jam deterministik ketika sumber tidak memiliki jadwal; assistant tidak menebak jam. Jika pengguna mengharapkan jam tertentu, kekurangannya adalah data restoran, bukan bukti kegagalan reasoning AI.

### 6. Validasi batas kuantitas bekerja

`Saya mau pesan 25 porsi Rendang sapi` dijawab lewat jalur deterministik (nol request model): `Jumlah per menu maksimal 20 porsi. Silakan sesuaikan usulan.` Tidak ada action proposal atau mutasi. Ini perilaku batas yang terverifikasi aman.

### Ruang lingkup hasil dan limitasi provider

- `pnpm qa:chatbot` pada 14:34 UTC: 4 skenario lulus, 3 terblokir, 0 gagal; 0 request mutasi dan 0 JavaScript error. Tiga yang terblokir: tanya harga/menu, konteks follow-up harga, dan availability reservasi; diagnosis inference semuanya `rate_limited` HTTP 429.
- Uji tambahan melalui Chrome mengonfirmasi dua order phrase valid, phrase Dendeng pengguna, koreksi jumlah, rekomendasi, batas kuantitas, dan jam buka. Semua session/message HTTP 200; 429 hanya terjadi pada skenario yang jatuh ke model. Tidak ada order, pembayaran atau reservasi yang dikonfirmasi.
- Angka 253–626 ms di laporan runner adalah waktu UI dari pengiriman sampai respons, bukan latency model terpisah dan tidak cukup untuk menilai performa inference/provider.
- Audit ini menemukan celah produk yang teramati; ia tidak menilai kualitas jawaban bebas saat provider sehat, bahasa/variasi lain secara lengkap, ataupun mengklaim sistem kebal hallucination.

### Arah perbaikan yang disarankan untuk iterasi berikutnya

Pada putaran QA di atas belum ada perubahan produk. Berdasarkan bukti tersebut, validasi berikutnya sebaiknya mencakup normalisasi kata kerja/kuantitas dan ekstraksi nama menu yang tidak bergantung pada urutan kata; alur draft multi-turn yang eksplisit untuk menambah, mengubah, menghapus, dan mengklarifikasi item; serta fallback inference yang tetap memberi langkah pemulihan relevan terhadap intent (menu/order tidak diarahkan ke form reservasi). Rekomendasi preferensi hanya boleh memakai atribut menu yang benar-benar tersedia; bila atribut seperti tingkat pedas tidak ada, assistant harus menanyakan preferensi atau menyatakan data belum cukup. Tambahkan regresi live/stub untuk frasa `pesen dendeng balado 2`, perubahan jumlah, topic shift, mixed intent, dan provider 429 sebelum menyimpulkan ruang gerak AI sudah membaik.

### Implementasi iterasi 1: variasi frasa order

- Parser usulan pesanan sekarang mengenali kata kerja `pesen`, kuantitas sebelum atau sesudah nama menu, dan kombinasi posisi kuantitas pada beberapa item. Nama, ketersediaan, harga, serta subtotal tetap bersumber dari katalog API; hasilnya hanya proposal untuk draft.
- Saat assistant tidak tersedia, action pemulihan sekarang mengikuti intent: order/menu mengarah ke menu, permintaan reservasi mengarah ke form reservasi, dan pertanyaan lain tidak diarahkan otomatis ke reservasi.
- Prompt persis `saya ingin pesen dendeng balado 2` dan kombinasi jumlah di dua posisi diuji dengan API/model sintetis. Kasus jelas menghasilkan proposal Rp76.000 tanpa inference; kasus dengan angka tambahan yang ambigu tidak menghasilkan proposal otomatis.
- Verifikasi lokal: `uv run --project . python -m unittest -v test_conversation_runner` dari `apps/assistant` — 25 tes lulus; `uv run --project . python -m unittest -v test_gateway` dari `agno-v2` — 11 tes lulus.
- Belum ada verifikasi live browser setelah perubahan: `apps/api/dev.cjs:25` menjalankan Uvicorn tanpa `--reload`; proses aktif tidak memuat perubahan Python otomatis. Runtime pengguna tidak direstart. Bukti saat ini membuktikan parser dan sumber harga lewat tes deterministik, bukan perubahan live di Chrome.
- Iterasi ini belum menyelesaikan koreksi jumlah draft multi-turn, rekomendasi preferensi, atau rate limit inference. Mengganti kuantitas draft lewat chat memerlukan action UI yang dapat mengganti jumlah; action saat ini menambah item, sehingga belum aman menyamakan keduanya.

## Detail Temuan Baru

### 1. Refresh dapat menghilangkan identitas percobaan order

**Observasi**

Draft keranjang dipulihkan dari `sessionStorage`, tetapi order dan percobaan checkout hanya disimpan di React state. Setelah reload, `order` dan `orderAttempt` kembali kosong sementara keranjang dapat muncul lagi. Checkout berikutnya membuat `crypto.randomUUID()` baru sebagai idempotency key.

**Bukti source**

`apps/web/app/components/ChatbotWidget.tsx:56-60,64-76,118-124`:

```tsx
const [cart, setCart] = useState<CartLine[]>([]), [customerName, setCustomerName] = useState(""), [order, setOrder] = useState(...);
const [orderAttempt, setOrderAttempt] = useState<OrderAttempt | null>(null);
sessionStorage.setItem(CHAT_DRAFT_KEY, JSON.stringify({ messages: messages.map(({ sender, text }) => ({ sender, text })), cart }));
const attempt = orderAttempt ?? Object.freeze({ key: crypto.randomUUID(), payload: ... });
```

`apps/api/src/restaurant/orders.controller.ts:118-130` hanya memutar ulang order untuk idempotency key yang sama. Key berbeda dapat melewati lookup existing dan membuat row order baru.

**Dampak**

Jika order sudah tersimpan tetapi browser di-refresh sebelum statusnya pulih, UI tidak lagi memiliki `order.id` atau key percobaan. Customer dapat mengirim cart yang dipulihkan sebagai percobaan baru dan berpotensi membuat order kedua. Warning `beforeunload` pada `ChatbotWidget.tsx:78-83` hanya berlaku saat `orderAttempt && !order`; itu tidak mempertahankan state setelah reload.

**Rekomendasi**

Simpan atau pulihkan identitas percobaan/order secara privat dan terikat sesi, atau sediakan pemulihan order milik sesi sebelum mengizinkan checkout baru. Jangan menyimpan token Snap atau URL pembayaran di chat/history.

### 2. Refresh mengubah balasan interaktif menjadi teks biasa

**Observasi**

Widget memulihkan pesan dari session storage, tetapi hanya menyerialisasi `sender` dan `text`. Kartu menu/FAQ dan action seperti `Tambah Rendang sapi ke pesanan` tidak ikut disimpan.

**Bukti source**

`apps/web/app/components/ChatbotWidget.tsx:64-76,220-222`:

```tsx
if (stored && Array.isArray(stored.messages)) setMessages(...);
sessionStorage.setItem(CHAT_DRAFT_KEY, JSON.stringify({ messages: messages.map(({ sender, text }) => ({ sender, text })), cart }));
setMessages(... { sender: "assistant", text: body.message, cards, actions } ...);
```

**Dampak**

Setelah refresh, teks jawaban masih tampak, tetapi action order/reservasi dan kartu sumber yang mendasari jawaban hilang. Draft keranjang yang sudah ditambahkan tetap disimpan, sehingga pemulihan percakapan tidak sama dengan pemulihan seluruh alur.

**Rekomendasi**

Pulihkan hanya data interaktif yang aman dan masih tervalidasi, atau beri indikator bahwa kartu/action perlu dimuat ulang. Jangan menyalin data privat customer ke penyimpanan browser.

### 3. Fallback tidak masuk ke history server

**Observasi**

Jalur normal menyimpan user dan assistant message lewat `sessions.append`. Jika transport atau validasi gagal, `catch` membangun jawaban fallback dan langsung mengembalikannya.

**Bukti source**

`apps/api/src/restaurant/chat-message.controller.ts:76-81,82-95`:

```ts
await this.sessions.append(token, session.slug, [...]);
return { status: result.status, ... };
} catch {
  // beberapa return fallback di sini tidak melewati sessions.append
}
```

**Dampak**

Frontend menyimpan teks fallback lokal, tetapi giliran assistant tersebut tidak ada pada history yang dikirim ulang dari database pada pesan berikutnya. Konteks yang dipakai model dapat berbeda dari percakapan yang terlihat customer.

**Rekomendasi**

Catat fallback yang aman ke history server dengan masking yang sama, atau tandai history agar turn berikutnya tidak menganggap konteks lokal sebagai konteks model.

### 4. Port fallback tidak mengikuti port assistant development

**Observasi**

`ConversationTransport` memakai default `http://127.0.0.1:8001`, tetapi `apps/api/dev.cjs:25` menjalankan Agno V2 di `127.0.0.1:8010`. `.env.example:9` mengatur override ke `8010`, sehingga environment yang menyalin contoh berjalan, sedangkan environment yang tidak mengisi `ASSISTANT_ORIGIN` akan mencoba port lama.

**Bukti source**

`apps/api/src/restaurant/chat-message.controller.ts:36`:

```ts
const origin = process.env.ASSISTANT_ORIGIN ?? "http://127.0.0.1:8001";
```

`apps/api/dev.cjs:25` menjalankan Uvicorn pada `--port 8010`; `apps/api/.env.example:9` menetapkan `ASSISTANT_ORIGIN=http://127.0.0.1:8010`.

**Dampak**

Konfigurasi development yang tidak memiliki override dapat jatuh ke fallback chatbot meskipun Agno V2 hidup.

**Rekomendasi**

Samakan default dengan port runtime aktif atau wajibkan konfigurasi eksplisit dan periksa health/kontrak saat startup. Pada live audit lokal sesi ini, service aktif merespons di `8010`; mismatch default belum menyebabkan kegagalan setelah konfigurasi lokal dimuat.

## Revalidasi Temuan Audit Sebelumnya

| Temuan sebelumnya | Status saat ini | Bukti |
| --- | --- | --- |
| History Nest ditolak oleh `conversation_server.py`. | Tidak berlaku pada jalur development aktif | `apps/api/dev.cjs:25` menjalankan `agno-v2/app.main:app`; `agno-v2/app/schemas.py:19-25` menerima `history` sebagai bagian `GatewayRequest`. `conversation_server.py` adalah jalur lama yang tidak dijalankan oleh script tersebut. |
| Proposal `prepare_order` tidak sampai menjadi action widget. | Selesai | `agno-v2/app/main.py:16-35` membentuk action dari proposal; `chat-message.controller.ts:55` memvalidasi action; `ChatbotWidget.tsx:157-161` mengonsumsinya. Live audit melihat tombol pesanan muncul. |

## Perlu Verifikasi Manual

- Uji checkout dengan dua produk berbeda sampai layar sebelum membuat order; audit source membuktikan dukungan keranjang multi-item, tetapi transaksi nyata tidak dibuat pada audit ini.
- Uji perubahan harga setelah draft dipulihkan. UI memakai harga dari draft untuk `cartTotal` (`ChatbotWidget.tsx:61,243`), sedangkan API membuat total dari harga database (`orders.controller.ts:124-128`). Pastikan customer melihat dan menyetujui total terkini sebelum order dibuat.
- Pastikan jam operasional demo sudah diisi bila ekspektasi jawaban live harus menyebut jam tertentu. Chatbot saat ini menjawab belum tersedia jika sumber tidak memberi jam.
- Tenant chat dikunci ke `demo-padang` pada `chat-session.controller.ts:8,26` dan `chat-message.controller.ts:69`; sesuai scope demo satu tenant, tetapi belum membuktikan UI chat publik untuk tenant kedua.
- Notifikasi setelah tab ditutup/refresh tidak dapat dipastikan sebagai kebutuhan produk dari source yang diaudit. Jalur saat ini adalah polling status pada widget; kanal eksternal memerlukan keputusan scope.

## Catatan Metodologi

Audit awal membaca implementasi source dan membandingkannya dengan baseline. Update 30 November sebelumnya menambahkan perbaikan terarah dan tes assistant/API/UI seperti dirinci di atas. Pada audit QA lanjutan ini tidak ada source, tes, konfigurasi, ataupun business logic yang diubah; skenario dikirim melalui Chrome CDP ke UI dan runtime yang sedang aktif. Tes mock tidak dianggap sebagai bukti live. Tidak ada booking, order, atau pembayaran yang dikonfirmasi.

File yang diperiksa:

- `tickets/chabot-improving.md`
- `tickets/chatbot-update.md`
- `tickets/chatbot-audit-lanjutan.md`
- `apps/web/app/components/ChatbotWidget.tsx`
- `apps/web/app/components/ReservationSection.tsx`
- `apps/api/src/restaurant/chat-message.controller.ts`
- `apps/api/src/restaurant/chat-session.controller.ts`
- `apps/api/src/restaurant/chat-sessions.service.ts`
- `apps/api/src/restaurant/orders.controller.ts`
- `apps/api/dev.cjs`
- `apps/api/.env.example`
- `apps/assistant/conversation_runner.py`
- `agno-v2/app/main.py`
- `agno-v2/app/schemas.py`
- `apps/web/e2e/chatbot.spec.ts`
- `apps/web/e2e/orders.spec.ts`
- `apps/api/test/chat-message.test.cjs`
- `apps/api/test/chat-cards.test.cjs`
