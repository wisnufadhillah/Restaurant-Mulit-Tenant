# Panduan Membaca Log Reservasi dan Order Chatbot

Dokumen ini mendeskripsikan log yang ada di repository saat ini. Contoh ID, nama, dan nominal di bawah adalah sintetis. Tidak ada perubahan pada kode atau format log.

## Peta cepat

| Sumber | Lokasi | Format | Contoh baris | Kapan muncul |
|---|---|---|---|---|
| Terminal API | stdout proses `apps/api` atau container `api` | JSON satu baris untuk order/payment; teks untuk startup/gagal start | `{"event":"order.notification.accepted","trace_id":"7f...","order_id":"mid...","payment_status":"settlement"}` | Saat create order, menerima webhook, menolak signature, startup gagal |
| Terminal assistant | stderr proses `apps/assistant` atau container `assistant` | JSON Lines, satu event tool per baris | `{"event":"assistant.tool.search_menu.finished","tool":"search_menu","result":{"ok":true,"items":3},"trace_id":"a1..."}` | Setelah satu percakapan selesai; event tool ditulis sekaligus |
| Terminal assistant stdout | stdout assistant | Tidak ada audit percakapan normal; output SDK ditahan | Tidak ada baris audit yang diharapkan | stdout/stderr SDK diarahkan ke buffer dan tidak diteruskan |
| File log aplikasi | Tidak ada path file log aplikasi di repository | — | — | Tidak ada writer file yang ditemukan |
| Docker staging | Docker logging driver `json-file`; lokasi fisik dikelola Docker | JSON wrapper Docker yang berisi stdout/stderr | Isi payload sama dengan baris API/assistant | Container staging; rotasi max 10 MB, 3 file |
| `reservation_events` | PostgreSQL, tabel `reservation_events` | Row terstruktur | `from_status=NULL, to_status=confirmed, actor_type=customer` | Reservasi dibuat/dibatalkan customer atau ditransisi staff |
| `operational_audits` | PostgreSQL, tabel `operational_audits` | Row terstruktur | `action=menu.updated, staff_id=...` | Perubahan operasional oleh owner/staff |
| `order_payment_events` | PostgreSQL, tabel `order_payment_events` | Row terstruktur | `from_status=pending, to_status=settlement` | Status pembayaran order berubah secara atomic |
| Midtrans webhook | Tidak ada file/raw-payload table terpisah; masuk ke API stdout | API JSONL + row payment event jika status berubah | `order.notification.received` lalu `order.notification.accepted` | Notifikasi masuk; setelah signature/nominal/status diverifikasi |

Pada staging, semua service memakai driver Docker `json-file` dengan rotasi `10m` dan `3` file. Pada lokal, `compose.yaml` terutama mendefinisikan database; API dan assistant biasanya dijalankan oleh launcher development sehingga output berada di terminal launcher.

## Cara membaca tiap sumber

### 1. API stdout: order dan payment

Event yang relevan:

- `order.create.started`: request create order mulai. Field `item_count` adalah jumlah jenis item, bukan total porsi.
- `order.create.finished`: order selesai dibuat atau dikembalikan sebagai replay. Perhatikan `order_id`, `transaction_id`, dan `replay`.
- `order.notification.received`: webhook diterima dan `order_id` berhasil dibaca.
- `order.notification.rejected`: signature tidak valid. `reason` saat ini `invalid_signature`.
- `order.notification.accepted`: verifikasi provider dan update status berhasil. Perhatikan `payment_status`.

Field kunci: `event`, `trace_id`, `order_id`, `transaction_id`, `payment_status`, `replay`. `trace_id` API dibuat per request dan dikirim juga sebagai header `X-Trace-Id` pada create order. Abaikan urutan antar-request jika tidak memakai timestamp dari runtime/container; cocokkan berdasarkan ID.

| Sehat | Bermasalah / perlu diperiksa |
|---|---|
| `{"event":"order.create.started","trace_id":"11111111-1111-4111-1111-111111111111","item_count":2}` lalu `order.create.finished` dengan `replay:false` | Ada `order.create.started` tetapi tidak ada `order.create.finished`; cek timeout provider, crash, atau state `snap_creation_state=creating` |
| `order.notification.received` lalu `order.notification.accepted` dengan `payment_status":"settlement"` | Ada `received` lalu `rejected`; signature memang ditolak. Jika payload provider seharusnya sah, cek endpoint/key/status nominal, jangan menonaktifkan verifikasi |
| `order.create.finished` dengan `replay:true` pada retry key yang sama | Dua order berbeda untuk retry customer yang seharusnya sama; cek idempotency dan jangan menggabungkan manual sebelum DB diperiksa |

Kegagalan HTTP biasa dikembalikan sebagai `request_id`, tetapi tidak semua error request ditulis ke stdout. `request_id` bukan `trace_id`; gunakan keduanya hanya jika memang tersedia pada respons dan terminal.

### 2. Assistant stderr: audit tool percakapan

Formatnya JSONL. Bentuk event: `event=assistant.tool.<phase>`, `tool`, optional `arguments`, optional `result`, optional `category`, dan `trace_id`.

Tool yang tercatat: `get_restaurant_info`, `search_menu`, `search_knowledge`, `check_availability`, `prepare_order`, dan `create_reservation`. Phase normal adalah `started` lalu `finished`; kegagalan memakai `failed` dan `category` biasanya `tool_error`, `tool_http_error`, atau `tool_transport_error`. `check_availability.finished` memuat `held:false`; availability tidak berarti meja ditahan.

| Sehat | Bermasalah / perlu diperiksa |
|---|---|
| `{"event":"assistant.tool.search_knowledge.finished","tool":"search_knowledge","result":{"ok":true,"matches":1},"trace_id":"222222222222222222222222"}` | `assistant.tool.search_knowledge.failed` dengan `"category":"tool_error"`; jawaban kebijakan harus dianggap tidak terverifikasi |
| `check_availability.finished` dengan `result":{"available":true,"held":false}` | `check_availability.finished` dianggap sebagai booking/hold; itu indikasi pembacaan UI atau interpretasi yang salah |
| `prepare_order.finished` dengan `status":"proposal"` dan `total` | `prepare_order.finished` dengan `status":"unavailable"`, `quantity_invalid`, atau `not_found`; jangan menyimpulkan order sudah dibuat |
| `create_reservation.finished` dengan `created:true` dan `status":"confirmed"` | `create_reservation.failed` dengan `confirmation_mismatch`; customer harus kembali ke form/ringkasan privat, bukan mengulang “ya” di chat |

Assistant juga mengembalikan `status` (`ok`, `partial`, atau fallback), `attempted_requests`, dan `diagnostics` ke caller. `diagnostics` bukan baris log terpisah; bila terlihat pada respons, field yang berguna adalah `category`, `http_status`, `limit_scope`, dan `retry_after_seconds`. Status `partial` berarti hanya data tervalidasi yang tersedia, bukan jawaban lengkap.

Catatan korelasi: `trace_id` assistant dibuat sendiri setelah percakapan dijalankan. Ia bukan otomatis sama dengan `trace_id` API order. Jangan mencari kecocokan literal lintas service tanpa bukti dari gateway/request yang menghubungkannya.

### 3. Tabel `reservation_events`

Kolom penting: `tenant_id`, `reservation_id`, `from_status`, `to_status`, `actor_type`, `staff_id`, `reason`, `created_at`.

Baris sehat saat dibuat: `from_status=NULL`, `to_status=confirmed`, `actor_type=customer`. Pembatalan customer: `confirmed -> cancelled`, `actor_type=customer`. Aksi staff memakai `actor_type=staff`, `staff_id`, dan bisa memiliki `reason`.

| Sehat | Bermasalah / perlu diperiksa |
|---|---|
| `NULL -> confirmed`, customer, lalu row reservasi berstatus `confirmed` | Status row berubah tetapi event tidak ada; cek transaksi/migrasi, karena perubahan seharusnya atomic |
| `confirmed -> cancelled`, actor sesuai pelaku | Ada `cancelled -> confirmed`, atau event berulang untuk idempotency key yang sama; itu bukan transisi normal |
| `tenant_id` event sama dengan tenant reservasi | `tenant_id` berbeda atau `staff_id` milik tenant lain; ini indikasi isolasi data yang serius |

Tabel ini tidak menyimpan `trace_id`. Untuk “session_id”, bedakan `reservation_creator_sessions.id` dari `chat_sessions.id`; event reservasi hanya menunjuk `reservation_id`.

### 4. Tabel `operational_audits`

Kolom penting: `tenant_id`, `staff_id`, `action`, `created_at`. Action yang saat ini dipakai antara lain `menu.created`, `menu.updated`, `menu.availability_changed`, `profile.updated`, `table.created`, `table.updated`, `weekly_hours.saved`, `special_hours.saved`, dan `special_hours.removed`.

| Sehat | Bermasalah / perlu diperiksa |
|---|---|
| Aksi dashboard menghasilkan satu row dengan `staff_id` dan `tenant_id` yang benar | Mutasi dashboard sukses tetapi audit tidak ada; transaksi seharusnya rollback, jadi cek apakah yang dilihat hanya respons cache/UI |
| `action` sesuai operasi yang dilakukan | `staff_id`/`tenant_id` tidak cocok atau action tidak dikenal; perlakukan sebagai anomali data |

Audit operasional bukan log semua request dan bukan audit chatbot. UI dashboard menggabungkannya dengan `reservation_events` untuk tampilan audit aktivitas.

### 5. Tabel `order_payment_events`

Kolom penting: `tenant_id`, `order_id`, `from_status`, `to_status`, `created_at`. Tabel ini adalah histori transisi pembayaran yang sudah diterima aplikasi, bukan salinan payload Midtrans.

| Sehat | Bermasalah / perlu diperiksa |
|---|---|
| `unpaid -> pending`, lalu `pending -> settlement`; order menjadi `confirmed` saat settlement | UI menunjukkan lunas tetapi tidak ada `pending -> settlement`; cek webhook stdout dan status provider |
| Duplikat webhook tidak menambah row/efek kedua | Banyak row settlement identik atau order terkonfirmasi dua kali; cek retry/idempotent transition dan tenant/order binding |
| `tenant_id` sama dengan order | Event menunjuk order tenant lain atau nominal tidak tercatat di histori; jangan menyimpulkan lunas dari event saja |

### 6. Midtrans webhook

Urutan normal yang perlu dicari: `received` -> verifikasi signature dan Get Status -> `accepted` -> row `order_payment_events`. `received` saja bukan bukti pembayaran. `accepted` berarti aplikasi menerima status terverifikasi dan, jika status berubah, menyimpan transisi.

Tidak ada raw webhook yang disimpan sebagai log aplikasi. Payload sensitif/provider tidak dicetak lengkap. Jika webhook “tidak masuk”, ketiadaan `received` adalah bukti dari sisi API saja; periksa juga dashboard/HTTP delivery Midtrans dan endpoint publik.

## Cheatsheet komplain umum

| Komplain | Cari | Perhatikan |
|---|---|---|
| Reservasi gagal | `reservation_events`, lalu respons API dan audit assistant stderr | Apakah ada `create_reservation.failed`, `confirmation_mismatch`, `stale_proposal`, `invalid_state`, `cancellation_window_closed`; jika tidak ada event, reservasi mungkin gagal sebelum commit |
| Order tidak terbayar padahal customer merasa sudah bayar | API `order.notification.*`, `order_payment_events`, row `orders` | `order_id` Midtrans vs order internal, `received`/`accepted`, `payment_status`, nominal, dan apakah event terakhir sudah `settlement` |
| Webhook tidak masuk | API stdout dan delivery log/dashboard Midtrans | Tidak ada `order.notification.received` berarti belum terlihat oleh API; `received` tanpa `accepted` mengarah ke signature, nominal, status provider, atau lookup order |
| Chatbot jawab aneh/fallback | assistant stderr dan response `status`/`diagnostics` | `tool.*.failed`, `rate_limited`, `timeout`, `tool_invalid_response`, `partial`; cek apakah jawaban membuat klaim tanpa card/tool result |
| Harga/menu chatbot salah | assistant `search_menu.finished`, API menu response, bukan memory model | `items`, `price`, `isAvailable`, `trace_id`; `prepare_order` memakai `proposal` dan `total`, bukan create order |
| Availability terlihat ada tetapi reservasi gagal | assistant `check_availability` lalu `reservation_events` | `held:false` normal; create harus validasi ulang dan dapat gagal karena slot sudah diambil, jam, kapasitas, atau constraint overlap |
| Order “stuck di preparing” | `orders`, `order_payment_events`, API payment log | Status `preparing` belum ditulis oleh alur saat ini. Jika UI menampilkannya, itu berasal dari fixture/UI lain atau kontrak yang belum diimplementasikan; jangan mencari webhook fulfillment yang belum ada |

## Command praktis PowerShell

Command di bawah aman untuk observasi dan tidak mencetak secret. Jalankan dari root repository. `docker compose logs` menampilkan stdout dan stderr container; `Select-String` hanya memfilter teks lokal.

### Log reservasi terakhir untuk satu `session_id`

Untuk sesi pembuat reservasi (`reservation_creator_sessions.id`):

```powershell
$sessionId = '00000000-0000-4000-8000-000000000000'
docker compose exec database psql -U restaurant -d restaurant -c "SELECT r.id, r.reference_code, r.status, r.start_at, r.end_at, r.created_at, e.from_status, e.to_status, e.actor_type, e.reason, e.created_at AS event_at FROM reservations r LEFT JOIN reservation_events e ON e.reservation_id = r.id AND e.tenant_id = r.tenant_id WHERE r.creator_session_id = '$sessionId' ORDER BY e.created_at DESC NULLS LAST LIMIT 20;"
```

Untuk `chat_sessions.id`, gunakan query order di bawah; event reservasi tidak memiliki foreign key langsung ke chat session.

### Log order + payment untuk satu `order_id` internal

```powershell
$orderId = '00000000-0000-4000-8000-000000000000'
docker compose exec database psql -U restaurant -d restaurant -c "SELECT id, code, status, payment_status, order_total, snap_creation_state, created_at, updated_at FROM orders WHERE id = '$orderId'; SELECT order_id, from_status, to_status, created_at FROM order_payment_events WHERE order_id = '$orderId' ORDER BY created_at;"
```

Jika yang dimiliki adalah `transaction_id`/Midtrans order ID, ganti klausa pertama menjadi `WHERE midtrans_order_id = '...'`, lalu gunakan ID internal hasil query untuk query event.

### Filter `trace_id` lintas API + assistant

Untuk terminal lokal yang sedang berjalan:

```powershell
$traceId = '11111111-1111-4111-1111-111111111111'
# Tempel output yang sudah disimpan operator; command ini tidak membaca secret.
Get-Content .\api.log, .\assistant.log -ErrorAction SilentlyContinue | Select-String -SimpleMatch $traceId
```

Repository tidak membuat `api.log`/`assistant.log` secara otomatis. Jika output hanya ada di terminal, gunakan fitur scroll/search terminal atau jalankan proses dengan redirect yang disetujui operator. Pada staging:

```powershell
$traceId = '11111111-1111-4111-1111-111111111111'
docker compose -f compose.staging.yaml logs --no-color api assistant | Select-String -SimpleMatch $traceId
```

### Cek event log DB untuk satu `order_id`

```powershell
$orderId = '00000000-0000-4000-8000-000000000000'
docker compose exec database psql -U restaurant -d restaurant -c "SELECT e.id, e.tenant_id, e.order_id, o.code, e.from_status, e.to_status, e.created_at FROM order_payment_events e JOIN orders o ON o.id = e.order_id AND o.tenant_id = e.tenant_id WHERE e.order_id = '$orderId' ORDER BY e.created_at ASC;"
```

Jika database memakai Compose staging, tambahkan `-f compose.staging.yaml` pada setiap command `docker compose` dan pastikan operator sudah memilih project Compose yang benar. Jangan menempelkan password, token, cookie, atau nilai environment ke command/history.

## Yang tidak boleh dilihat atau dibagikan

Log yang ada sengaja meminimalkan data privat:

- Nama dan nomor telepon customer tidak ditulis ke event assistant/API order log. Bila muncul pada UI atau query DB, perlakukan sebagai data privat dan jangan dibagikan.
- Token session, creator token, management token, nonce, Snap token, URL privat, cookie, dan idempotency/confirmation secret tidak boleh dicetak atau ditempel ke tiket/chat. Database menyimpan hash untuk token akses tertentu; hash tetap data sensitif.
- `MIDTRANS_SERVER_KEY`, API key OpenRouter/provider, internal service token, password database, header Authorization, dan secret environment tidak boleh dilihat/dicopy dari output.
- Signature webhook, raw payload lengkap, dan credential provider jangan disalin. Untuk diagnosis cukup gunakan `event`, `trace_id`, order ID yang sudah diizinkan, `reason`, status, dan timestamp.
- `[redacted]`, `***`, atau pesan `details suppressed` berarti detail sengaja disembunyikan untuk mencegah kebocoran; jangan mencoba membuka dengan menaikkan logging tanpa perubahan keamanan yang direview.

ID UUID/order ID dan timestamp bukan otomatis publik. Bagikan hanya ID sintetis atau ID yang sudah disetujui, dengan tenant/customer tetap disamarkan.

## Noise dan batas interpretasi

Noise yang biasanya bisa diabaikan untuk diagnosis transaksi: pesan startup sehat, output seed/test, `API siap`, pesan launcher, serta hasil smoke/e2e seperti `request-failed` ketika memang sedang menjalankan test negatif. Pesan `logging.disable(...)` pada fixture/test juga bukan audit runtime.

Ketiadaan baris log tidak selalu berarti request tidak terjadi: assistant menahan stdout/stderr SDK, sebagian error API hanya menjadi respons HTTP, dan log container dapat sudah ter-rotasi. Selalu cocokkan tiga bukti untuk pembayaran: log webhook, status order saat ini, dan `order_payment_events`.
