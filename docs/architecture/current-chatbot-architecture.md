# Arsitektur Chatbot Saat Ini (As-Is)

## 1. Overview

Implementasi chatbot yang terhubung ke widget menggunakan Next.js sebagai UI/BFF, NestJS sebagai gateway sesi dan bisnis, service Python `apps/assistant` untuk orkestrasi percakapan, dan provider model OpenRouter melalui Agno. API internal NestJS menyediakan data restoran/menu/availability/knowledge dan operasi reservasi; proposal pesanan berakhir sebagai action UI dan checkout dilakukan endpoint privat terpisah. Dasar jalur aktif dapat ditelusuri dari widget ke `/chat/messages`, BFF ke `/api/v1/chat/messages`, `ChatMessageController` ke `ConversationTransport` `/turn`, lalu service assistant melalui `run_conversation` (referensi [R1–R8]).

`agno-v2` juga ada, tetapi keberadaannya sendiri tidak membuktikan dipakai oleh jalur aplikasi. API default memanggil `http://127.0.0.1:8010/turn`, cocok dengan server legacy `apps/assistant`; V2 juga menyediakan `/turn`. Pemilihan proses yang berjalan dan nilai konfigurasi deployment saat runtime **Belum Terverifikasi**. Karena itu diagram utama menandai target sebagai gateway `/turn`, dengan implementasi legacy sebagai jalur terbukti dari kode default; detail V2 dicatat terpisah (R3, R9–R11).

## 2. Architecture Scope

Analisis mengikuti source yang menghubungkan widget, session, message gateway, orkestrasi/model/tool, serta tindakan reservasi/order yang dipicu dari widget. PRD dibaca hanya sebagai konteks dan tidak dianggap bukti implementasi. Status implementasi aktual dibuktikan dari source, bukan dokumen lama.

Tidak dilakukan inference live, koneksi database, pemeriksaan deployment, ataupun pengujian. Flow payment gateway tidak dianggap bagian dari jawaban chatbot: UI dapat memulai checkout order melalui API privat, tetapi integrasi Midtrans yang terjadi setelahnya berada di luar percakapan dan belum ditelusuri end-to-end di dokumen ini. Data persisten conversation server, bila disimpan di database eksternal, **Belum Terverifikasi**; session/history yang terlihat di `ChatSessionsService` berada pada memory proses (R4).

## 3. System Components

| Lapisan | Tanggung jawab terbukti | Bukti |
|---|---|---|
| Widget | state dialog/input/message/action, local history/order draft, request sesi/pesan/checkout | `ChatbotWidget` (R1) |
| Next BFF | cookie chat, validasi origin, forward request privat ke API | route messages dan session (R2) |
| Nest chat gateway | validasi payload, masking, rate limit per session proses, ambil context/history, panggil assistant, validasi response | controller (R3) |
| Session manager | menerbitkan/memeriksa session dan mengelola context/history | `ChatSessionsService` (R4) |
| Python assistant | menyusun tools, prompt, memanggil model, bounded execution, fallback | `run_conversation` (R6) |
| Internal tools | endpoint API restoran yang dibatasi service/context/session/tenant | controller (R5) |
| Data layer | service/repository menu, availability, knowledge, reservation | masing-masing internal tool/service (R5, R7) |
| Agno V2 | kandidat runtime tambahan berbasis FastAPI, wrapper reuse core lama | V2 files (R9–R11); keterhubungan runtime deployment belum pasti |

## 4. Repository & Source Mapping

Rujukan rinci dengan nomor baris disajikan pada bagian 13. Entry points utama: `ChatbotWidget`, Next `/chat/session` dan `/chat/messages`, Nest `ChatSessionController` dan `ChatMessageController`, Python `conversation_server` dan `conversation_runner`. Jalur bisnis dari internal tool menuju data dibatasi controller/service di Nest; nama operasi spesifik yang tersedia dikonfirmasi pada R5 dan R7.

## 5. Architecture Diagram

```mermaid
sequenceDiagram
    actor C as Customer
    participant W as ChatbotWidget (Next)
    participant B as Next /chat/messages
    participant N as Nest ChatMessageController
    participant S as ChatSessionsService
    participant A as Assistant /turn (Python)
    participant M as OpenRouter model via Agno
    participant T as Nest internal tools
    participant D as Domain services/repositories
    C->>W: Submit message
    W->>B: POST /chat/messages + message/context UI
    B->>N: POST /api/v1/chat/messages + HttpOnly session cookie
    N->>S: validate/read session, context, history
    N->>A: POST /turn + message, tenant/session context, history
    A->>T: HTTP calls for restaurant/menu/availability/knowledge
    T->>D: domain function/database access
    D-->>T: sourced business data
    T-->>A: validated tool result
    A->>M: agent inference/tool decision
    M-->>A: text and/or tool call
    A-->>N: bounded status/message/cards/actions
    N->>S: assert active and append conversation history
    N-->>B: JSON response and optional scoped cookies
    B-->>W: JSON response
    W-->>C: render text/cards/actions
```

Tool/model order dapat berulang sesuai pemanggilan tool dalam agent; batas request inference/tool ada pada runner. Diagram tidak menyatakan bahwa Agno V2 pasti menjadi proses target karena konfigurasi aktual belum diverifikasi.

## 6. End-to-End Communication Flow

1. **UI dan sesi.** Widget memulihkan state/history lokal, dan sebelum mengirim pesan memastikan sesi lewat `POST /chat/session`; state React serta penyimpanan browser berada di `ChatbotWidget` (R1), sedangkan BFF session route meneruskan cookie ke API (R2). Bentuk history lokal dan apakah semua riwayat lokal dikirim ke server perlu dibaca bersama R1/R3.
2. **Submit ke BFF.** Widget mengirim JSON pesan ke `/chat/messages` (R1). Route memeriksa origin, cookie `restaurant_chat`, ukuran body 8192 byte, cookie session reservasi bila ada, meneruskan payload ke API dengan `no-store`, redirect ditolak, timeout 31 detik (R2). Cookie tidak diteruskan ke model.
3. **Validasi Nest.** `ChatMessageController.send` menyiapkan kebijakan request, menerima hanya `message` dan `reservationContext`, membatasi pesan 2000 karakter, membaca session tenant `demo-padang`, lalu menerapkan batas lima turn per menit dan satu request aktif per session dalam map proses (R3).
4. **Privasi dan konteks.** Input pesan dimasking melalui `redactChat`; saat reservationContext hadir, pesan model diganti dengan kalimat ringkas reservasi dan context terstruktur dibawa terpisah. Service memberi `sessionId`, signed/opaque `context`, serta history untuk request assistant (R3–R4). Detail nama/telepon dalam reservationContext tetap diteruskan ke gateway menurut schema Python, tetapi prompt/model harus dipastikan tidak menerima data tersebut dari bagian implementasi runner; validasi source runner diperlukan untuk klaim lebih rinci.
5. **Gateway AI.** Nest `ConversationTransport.send` mengirim JSON ke origin loopback `/turn` dengan service token, timeout 30 detik, membatasi response 128 KiB dan memvalidasi status/message/cards/actions/diagnostics (R3). Origin/token berasal konfigurasi server.
6. **Orkestrasi dan tool.** Python memvalidasi request turn, lalu `run_conversation` membangun tool registry dan agent; tool memanggil endpoint internal Nest dengan context/session headers. Tool result kembali sebagai data; agent menyusun jawaban dan kartu (R6, R8). Bila model memilih tool, fungsi tool dijalankan oleh runtime agent, lalu hasil tersedia pada langkah inference berikut.
7. **Validasi hasil dan persistence.** Nest menguji session masih aktif, memvalidasi kartu/action dan memeriksa proposal order terhadap permintaan, menyamarkan response, lalu menambahkan user/assistant message pada history session (R3–R4). Bila respons reservation sukses, receipt dan token cookie diperiksa dan hanya data receipt noncredential yang dikembalikan ke UI; token dipasang sebagai HttpOnly cookie.
8. **Kembali ke browser.** BFF memetakan error API ke pesan aman dan memasang cookie reservation yang diizinkan pada path terbatas; widget mengubah state, merender respons dan action (R1–R2).

## 7. Detailed Execution Flows

### Greeting / pertanyaan biasa

Tidak ditemukan router greeting terpisah. Pesan dikirim ke agent seperti turn biasa; prompt meminta jawaban Bahasa Indonesia, singkat, sesuai sumber, dan menghindari fakta restoran tanpa sumber. Bila tidak ada kartu/sumber yang valid, runner dapat mengembalikan jawaban abstain. Bukti: `run_conversation` dan instructions (R6).

### Menu dan info restoran

Model dapat memilih tool restoran/menu berdasarkan instruksi dan registry tool. Tool memanggil endpoint internal API, yang memvalidasi otorisasi/context/tenant lalu menggunakan domain service. Jawaban/kartu dibentuk dari hasil API; harga/ketersediaan tidak boleh bersumber dari ingatan model (R5–R7). Trigger tepat merupakan keputusan model berdasarkan prompt, bukan routing deterministik universal.

### FAQ/knowledge

Instruksi agent mensyaratkan `search_knowledge` untuk pertanyaan kebijakan. Tool internal mencari knowledge melalui service dan hasil disisipkan sebagai data tak tepercaya; tanpa bukti relevan runner menghasilkan abstain/fallback. Pastikan tenant/published filter dari implementation `knowledge` (R6–R7). Ranking detail dan bentuk query yang tepat **Belum Terverifikasi** pada rujukan yang tersedia.

### Reservasi

Availability adalah pembacaan tool dan tidak menahan meja. Untuk create, jalur UI mengirim reservationContext terstruktur setelah kontrol konfirmasi; Nest dan Python memvalidasi schema, dan runner hanya meneruskan operasi melalui tool API bisnis. Respons sukses membutuhkan hasil API, lalu Nest mengeluarkan receipt serta cookie privat (R3, R6–R7). Nama/telepon diproses sebagai context privat; pastikan payload inference tidak memuat keduanya dari implementasi penuh R6 sebelum menyimpulkan masking menyeluruh.

### Pesanan

Agent diminta menyusun draft/proposal dari menu; action order yang dikembalikan diverifikasi Nest dengan `orderActionMatchesRequest`. Widget menyimpan draft, mengirim permintaan quote/confirmation dan create order lewat route privat setelah customer mengonfirmasi; token/payment checkout tidak menjadi tool model dalam prompt yang diperiksa. Endpoint lengkap dan provider pembayaran berada di luar alur message (R1, R3). Model tidak membuat transaksi order langsung.

### Gagal / timeout / tidak ada sumber

Timeout request BFF 31s dan assistant 30s. Nest memetakan status/error transport ke 503/429/403, dan catch pada controller dapat menyajikan fallback menu dari `MenuService` atau unavailable. Runner memiliki bounded timeout/request budget, dan jawaban berbasis kartu hanya dipertahankan untuk kegagalan transient tertentu; detail kategori diagnostics dikembalikan terbatas (R2–R3, R6, R8). Retry provider dan key rotation dikendalikan `model_failover`; jumlah percobaan dibatasi (R12).

## 8. AI Orchestration & Tool Calling

Legacy core membangun Agno `Agent` dengan OpenRouter model, daftar tools, batas tool call tiga, tanpa history internal Agno; history dikomposisikan aplikasi ke prompt. Instruksi panjang membatasi fakta, penggunaan FAQ, privasi, reservasi dan order (R6). Provider/model ID yang benar saat runtime dan daftar allowlist bergantung env config, nilainya tidak dibaca dalam analisis.

Tool yang dibuktikan dalam registry/source meliputi info restoran/outlet, menu, availability, search knowledge, serta kemampuan create reservation yang hanya tersedia dengan konteks konfirmasi UI; proposal order berupa action, bukan write tool model (R6–R7). Nama argumen/schema dan endpoint masing-masing tercantum pada source tool dan controller (R7). Pemanggilan adalah HTTP server-to-server, bukan akses DB oleh Python.

Agno V2 `/turn` mengautentikasi service key dan memanggil wrapper `run_turn`, yang reuse `apps/assistant/conversation_runner.py`; `/v2/chat` mengembalikan 410. Ini menunjukkan adanya entry point V2, tetapi tidak membuktikan proses produksi menggunakannya (R9–R11).

## 9. Data Flow & Persistence

- Browser menyimpan history/draft order secara lokal dengan key `chatbot_history_v1` dan `chatbot_order_draft_v1`; percakapan server dikelola `ChatSessionsService` (R1, R4).
- `ChatSessionsService` menyimpan session/history dalam struktur proses (cek implementasi R4); durability lintas restart atau multi-instance belum terlihat dan **Belum Terverifikasi**.
- API domain menyediakan fakta restoran, menu, availability, knowledge dan reservasi. Python memegang context opaque serta payload turn, bukan credential database bisnis (R5–R7).
- History yang dipasok gateway dibatasi/ditata di runner; agent tidak menyalakan history management internal (R6).
- Tidak ada payment/token Snap yang masuk tool registry conversational yang diperiksa; lifecycle order/payment terpisah pada endpoint UI privat (R1).

## 10. External Integrations

| Integrasi | Pemakaian | Bukti / status |
|---|---|---|
| OpenRouter | Model Agno di core assistant, transport/failover | R6, R12; model aktif dari environment |
| Nest internal tools | HTTP dari assistant ke API bisnis | R5–R7 |
| Database | Dibaca/ditulis melalui service/repository Nest | Source domain (R7); engine dan live DB tidak diverifikasi |
| Midtrans | Tidak dipanggil oleh alur percakapan yang ditelusuri | Checkout UI terpisah; integrasi transaksi belum dianalisis |
| Agno V2 | FastAPI `/turn`, reuse core | R9–R11; deployment connection belum diverifikasi |

## 11. Error Handling & Security

Terbukti: origin request divalidasi di BFF; chat memakai cookie HttpOnly/session; pesan, ukuran body, tenant/session context, rate limit, dan response AI divalidasi; service token dan internal context/session headers digunakan; redirect ditolak; timeout dibatasi; hasil tool/LLM dianggap data; response action/card divalidasi; error ke browser digeneralisasi (R2–R7, R9). Rate limit controller adalah map in-memory sehingga cakupan antarproses tidak terbukti bersama (R3).

Masking regex mencakup pola email, rangkaian token panjang, dan nomor telepon; sifatnya bukan jaminan penghapusan semua PII. Logging request/model dinonaktifkan/ditahan pada server assistant tertentu (R3, R8). Klaim keamanan lengkap perlu audit source dan konfigurasi deployment yang lebih luas.

## 12. Architecture Findings & Limitations

1. Ada dua paket runtime (`apps/assistant`, `agno-v2`) yang menggunakan core percakapan bersama. Default Nest origin adalah loopback port 8010 `/turn`; proses mana yang benar-benar bind port tersebut **Belum Terverifikasi**.
2. Session/history dan throttling yang tampak di Nest memakai state proses; konsistensi multi-instance/restart **Belum Terverifikasi**.
3. PRD mencakup rancangan lebih luas; hanya behavior yang dirujuk source dalam dokumen ini diklaim aktif.
4. Tidak dilakukan uji live atau pembacaan nilai secret. Ketersediaan model, kuota, runtime deployment, dan provider yang aktif **Belum Terverifikasi**.
5. Payment lifecycle, skema database lengkap, migration constraints, serta seluruh endpoint order belum dipetakan end-to-end.

## 13. Source References

| Ref | Path — simbol/baris | Bukti utama |
|---|---|---|
| R1 | `apps/web/app/components/ChatbotWidget.tsx` — `ChatbotWidget` L35–103, L162–215, L231–278 | state UI, local storage, order flow, submit/session |
| R2 | `apps/web/app/chat/messages/route.ts` — `POST` L1–24; `apps/web/app/chat/session/route.ts` — `POST` (lihat file) | origin/cookie/body checks, forwarding dan timeout |
| R3 | `apps/api/src/restaurant/chat-message.controller.ts` — `redactChat` L10–25, `ConversationTransport.send` L32–60, `ChatMessageController.send` L61–akhir | validasi, masking, gateway, fallback, append, receipt |
| R4 | `apps/api/src/restaurant/chat-sessions.service.ts` — `ChatSessionsService` L1–akhir; `apps/api/src/restaurant/chat-session.controller.ts` — controller | session/context/history |
| R5 | `apps/api/src/restaurant/internal-tools.controller.ts` — `authorizeInternalTool` L10–18, `InternalToolsController` L19–akhir | autentikasi internal dan routes tool |
| R6 | `apps/assistant/conversation_runner.py` — `run_conversation` L346–akhir; `apps/assistant/agent_factory.py` — `create_restaurant_agent` L28–akhir | agent, prompt, tools, context, hasil/fallback |
| R7 | `apps/assistant/restaurant_tool.py` — `make_restaurant_tool` L16–akhir; `apps/api/src/restaurant/{availability,knowledge,menu,restaurant,reservation}*` | pemanggilan internal dan domain data |
| R8 | `apps/assistant/conversation_server.py` — `validate_turn`, `ConversationHandler`; `apps/assistant/execution_gateway.py` — `execute_offline` | turn validation, HTTP server, timeout/budget |
| R9 | `agno-v2/app/main.py` — `build_actions` L16–45, `run_gateway` L54–64, routes L66–akhir | auth `/turn`, actions, `/v2/chat` gone |
| R10 | `agno-v2/app/runtime.py` — `model_settings` L16–19, `run_turn` L21–27 | wrapper ke core assistant |
| R11 | `agno-v2/app/agent.py`, `agno-v2/app/tools.py`, `agno-v2/app/backend.py` | implementasi adapter/tools V2; hubungan live belum terbukti |
| R12 | `apps/assistant/model_failover.py` — `run_failover` L16–akhir; `apps/assistant/private_config.py` | rotasi model dan konfigurasi allowlist |

Catatan: line reference selain titik symbol perlu dicocokkan ulang bila source berubah. Untuk route/session dan file domain, tabel memberi simbol/file dengan rentang “akhir” karena entry-point yang relevan tersebar dalam implementasi; gunakan nama simbol sebagai anchor ketika menavigasi source.
