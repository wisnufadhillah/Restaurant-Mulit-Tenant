# PRD — Restaurant Assistant MVP

> Desain usulan untuk pengembangan baru, bukan dokumentasi implementasi yang sudah berjalan. Fokus: produk MVP untuk dua pengembang, selesai sebelum akhir magang Desember 2026. Dokumen ini menggabungkan kebutuhan produk, batas sistem, diagram, dan penjelasan konsep AI agar keputusan implementasi tidak terpisah dari kebutuhan pengguna.

## Ringkasan keputusan

| Aspek | Keputusan |
| --- | --- |
| Produk | Website rumah makan dengan beranda, profil, menu, lokasi, jam buka, reservasi, dan widget chatbot sebagai fokus fitur AI |
| Target demo | Satu tenant/brand dengan satu outlet; isolasi dibuktikan menggunakan dua tenant pada database pengujian |
| Bentuk SaaS | Shared database, shared schema; belum menjual langganan, belum onboarding mandiri |
| Tim dan tenggat | Dua pengembang; target fitur inti 13 Desember, demo stabil 20 Desember 2026, buffer sampai 31 Desember |
| Model | OpenRouter (`OPENROUTER_MODEL`, default `openrouter/free`) dipanggil server-side oleh service assistant |
| AI | `ChatbotWidget.tsx` -> Next.js same-origin BFF -> NestJS `/api/v1/chat/*` -> `agno-v2` Agno gateway -> OpenRouter; API bisnis mengikat tenant/session dan memvalidasi hasil |
| Pengetahuan | Profil, menu, availability, dan knowledge terpublikasi dibaca lewat tool internal API dengan scope tenant; assistant tidak mengakses SQL/database langsung |
| Reservasi | Satu meja per reservasi melalui form web atau chatbot; chatbot hanya membuat booking setelah ringkasan terkini dan konfirmasi eksplisit customer lewat kontrol UI |
| Aksi AI | Chatbot dapat mengusulkan order dari menu dan membuat order setelah konfirmasi UI; reservasi juga hanya dibuat setelah konfirmasi UI. Tidak dapat melihat/membatalkan booking atau memutuskan status pembayaran |
| Pesanan dan pembayaran | Order dapat dimulai dari chatbot atau web privat. API menghitung total dari harga database; pembayaran penuh lewat Midtrans Snap (sandbox sampai ada keputusan produksi); status lunas hanya dari notifikasi Midtrans yang terverifikasi |
| Ekstensi | MCP read-only setelah inti stabil; A2A dan fine-tuning bukan syarat MVP |

Keputusan teknis dan batas produk di atas merupakan baseline usulan. Uji awal harus membuktikan kelayakan model gratis dan kapasitas tim sebelum fitur diperluas. Biaya inferensi nol bukan jaminan hosting, database terkelola, domain, atau komputasi juga nol; demo lokal diperbolehkan.

## Masalah, pengguna, dan hasil yang dicari

### Masalah

Customer sulit menemukan informasi restoran dan memastikan meja tersedia tanpa bertanya manual. Staff menjawab pertanyaan berulang dan berisiko mencatat reservasi yang saling bertabrakan. Tool chatbot harus dibatasi dan divalidasi backend agar model tidak mengarang fakta atau status booking.

### Nilai produk

Customer mengunjungi website rumah makan seperti biasa: beranda, profil, menu, lokasi/jam buka, serta form reservasi. Chatbot adalah widget opsional untuk informasi restoran, menu, FAQ bersumber, availability read-only, order draft, dan create reservation/order setelah ringkasan serta konfirmasi kontrol UI. Data customer dikumpulkan melalui kontrol privat dan tidak dikirim ke model. Lihat/batal booking tetap melalui receipt privat web; pembayaran tetap diselesaikan melalui Midtrans Snap. Customer tidak wajib membuka chat. Kegagalan model tidak menghalangi reservasi atau order web.

### Pengguna dan haknya

| Pengguna | Aktivitas | Batas |
| --- | --- | --- |
| Customer tanpa akun | Lihat menu, cek meja, buat reservasi, lihat/batalkan reservasinya; kelola pesanan melalui kanal web privat | Tidak dapat membaca data reservasi atau pesanan customer lain |
| Owner | Kelola profil, jam buka, menu, meja dan reservasi; menyetujui isi kebijakan | Hanya tenant miliknya; publikasi FAQ dibantu developer |
| Staff | Kelola ketersediaan menu dan operasional reservasi | Tidak mengubah akun/konfigurasi owner atau menerbitkan dokumen |
| Assistant | Menjawab informasi restoran, menu, FAQ dan availability; membuat reservasi hanya melalui tool setelah konfirmasi UI | Tidak melihat/membatalkan reservasi, membuat/mengelola pesanan atau pembayaran, mengakses data privat, atau menyatakan slot ditahan |

Provisioning tenant, outlet, owner, dan staff dilakukan melalui seed terkontrol untuk demo. Tidak ada UI super-admin, pendaftaran staff mandiri, atau aturan “tidak punya baris izin berarti boleh mengakses semua”.

### Ukuran keberhasilan

- Customer menyelesaikan buat, lihat, dan batal reservasi melalui form serta receipt privat website, terpisah dari chatbot.
- Chatbot mencapai minimal 90% keberhasilan skenario normal informasi restoran, menu, FAQ, availability dan usulan pesanan dalam set evaluasi tetap; keberhasilan berarti jawaban sesuai sumber, bukan sekadar respons terkirim.
- Halaman dan form biasa menyelesaikan buat/lihat/batal tanpa membuka chatbot, termasuk saat model tidak tersedia; keberhasilannya dilaporkan terpisah dari keberhasilan chatbot.
- Tidak ada booking bertabrakan pada pengujian konkurensi untuk satu meja dan rentang waktu yang sama.
- Tidak ada aksi tulis tanpa konfirmasi server-side, termasuk saat model meminta tool yang tidak diizinkan.
- Tidak ada kebocoran lintas tenant pada set pengujian isolasi API, sesi, retrieval, dan tool.
- Kuota/model mati tidak menghalangi reservasi web; UI menjelaskan kondisi tanpa mengaku booking berhasil.
- Availability di chat selalu berasal dari API dan dinyatakan belum menahan meja.
- Total pesanan selalu dihitung server dari harga database; tidak ada pesanan ditandai lunas tanpa notifikasi Midtrans terverifikasi dengan nominal yang sama.

Angka tersebut adalah target pengujian, bukan klaim bahwa seluruh kemungkinan serangan atau jawaban model sudah aman.

## Batas MVP

### Wajib tersedia

- Halaman publik tenant: profil, outlet, jam buka, menu aktif dan harga.
- Cek ketersediaan meja menurut waktu dan jumlah tamu.
- Buat reservasi, lihat status, batalkan memakai bukti akses privat.
- Dashboard owner/staff untuk menu, meja, jam operasional, reservasi, serta pembacaan pesanan dan histori pembayaran sandbox.
- Website publik dengan navigasi beranda, tentang restoran, menu, lokasi/jam buka, serta reservasi; dapat berupa halaman terpisah atau section beranda sesuai kebutuhan konten.
- Widget chatbot mendukung tool calling terbatas untuk availability, proposal order dari menu aktif, dan create reservation. Order hanya dibuat setelah ringkasan terbaru disetujui lewat kontrol UI; tidak ada akses lihat/batal booking.
- Lihat/batal booking melalui receipt privat web; sesi manajemen dibatasi satu reservasi. Detail privat dan credential booking tidak dikirim ke model.
- RAG untuk FAQ/kebijakan dengan sumber yang terlihat; developer menyiapkan dan menerbitkan dokumen terkontrol, tanpa editor FAQ di dashboard.
- Isolasi tenant, validasi backend, anti double booking, idempotency, audit, pembatasan penggunaan.
- Pengujian fungsional, evaluasi AI, red teaming pada lingkungan milik sendiri.

### Ditunda

- Billing SaaS, paket, custom domain, onboarding mandiri, tema per tenant.
- Banyak outlet dalam UI, stok dan harga berbeda per outlet; migrasi ke entitas Restaurant tunggal menunggu arahan dan otorisasi terpisah.
- Pembayaran chatbot selain alur Snap yang dimulai setelah order dikonfirmasi, serta editor FAQ dashboard.
- Ubah jadwal booking, gabung meja, waitlist, deposit reservasi.
- Chatbot WhatsApp/Telegram atau kanal eksternal lain, email/SMS OTP, notifikasi produksi, delivery, kasir/POS, refund, pembayaran parsial/cicilan, voucher/diskon, pengelolaan pemenuhan pesanan dapur, pembayaran produksi (live).
- Analitik lanjutan, personalisasi, long-term memory customer.
- Multi-agent, protokol A2A, fine-tuning, autonomous actions.
- Kubernetes, message broker, microservices bisnis terpisah.

### Ekstensi terbatas

MCP read-only boleh ditambahkan setelah semua alur inti dan pengujian keamanan lulus. Tidak boleh menunda demo untuk memasukkannya. Jika mentor mensyaratkan implementasi setiap konsep, buat keputusan scope terpisah; jangan mengubah eksperimen belajar menjadi ketergantungan layanan customer.

## Keputusan perubahan scope: availability dan reservasi melalui chatbot

Bagian ini memperbarui batas chatbot. Keputusan bertanggal 3 Desember 2026 di bagian akhir dokumen menjadi keputusan terkini jika ada teks lama yang bertentangan.

- **Scope chatbot:** membaca sumber restoran, memeriksa availability, menyiapkan order draft dari menu aktif, dan membuat reservasi/order hanya setelah ringkasan terbaru dikonfirmasi lewat UI. Model tidak dapat membuat order atau memulai pembayaran sendiri.
- **Kanal web:** form/receipt privat tetap menjadi jalur reservasi dan checkout web tetap tersedia. Chatbot boleh mengantar customer ke ringkasan order dan konfirmasi UI; pembayaran selalu dilanjutkan melalui Midtrans Snap.
- **Batas teknis:** backend memvalidasi tenant, sesi, jam, kapasitas, slot, nonce, idempotency dan transaksi. Availability tidak menahan slot; kegagalan model tidak mematikan form web.
- **Pembayaran:** sandbox Midtrans tidak memberi persetujuan untuk kredensial live, aktivasi merchant, atau URL notifikasi produksi.

## Operasional pesanan dan keamanan sesi dashboard

Dashboard Pesanan read-only disetujui untuk owner/staff satu tenant/outlet. Pembayaran tetap memakai Midtrans Snap sandbox yang sudah menjadi scope; ketersediaan integrasi bukan persetujuan pembayaran live atau fitur finansial tambahan.

- **Manfaat:** pengelola melihat pesanan aplikasi dan histori pembayaran tanpa mengandalkan chat customer atau menyamakan audit operasional dengan daftar transaksi.
- **Biaya:** endpoint daftar/detail tenant-scoped, filter dan pagination, proyeksi data privat, UI responsif, serta tes izin/session/konkurensi pembaruan status. Tidak ada service baru atau provider berbayar.
- **Batas:** tidak ada aksi manual menandai lunas, refund, deposit, cicilan, POS, ekspor laporan, fulfillment dapur atau perubahan total pesanan. Status dari webhook dan API tetap sumber fakta. Fitur tertunda lain tetap ditunda.

### Daftar dan detail pesanan

- Daftar menampilkan kode pesanan, waktu WIB, total Rupiah, status pesanan dan pembayaran; filter tanggal/status dan pagination deterministik 20 baris.
- Detail menampilkan snapshot item, jumlah, harga satuan/subtotal, total, serta histori transisi pembayaran yang tersimpan. Nama pemesan hanya pada detail privat bila diperlukan; kontak dan data sesi tidak ada pada daftar.
- Query selalu memakai tenant dari sesi staff terverifikasi. ID/order tenant lain tidak membocorkan keberadaan data.
- Token Snap, URL pembayaran, hash/token sesi, credential provider dan payload notifikasi mentah tidak dikembalikan ke dashboard. ID provider hanya ditampilkan jika kebutuhan operasional terpisah telah disetujui.
- Audit Aktivitas tetap jejak perubahan operasional, bukan pengganti daftar pesanan atau laporan penjualan. Histori pembayaran dibaca dari event pembayaran pesanan yang sama; jangan membuat status atau event contoh saat tidak ada data.
- Kegagalan load dibedakan dari daftar kosong. Detail dan daftar dibersihkan saat sesi invalid; request lama tidak boleh mengembalikan data privat setelahnya.

### Batas sesi staff

- Idle timeout 30 menit sejak aktivitas pengguna terakhir yang diterima server; batas absolut 8 jam sejak login tidak diperpanjang.
- Server menolak sesi pada batas idle atau absolut, tidak hanya menyembunyikan halaman. Setelah laptop tidur/mati satu jam, request berikutnya harus meminta login ulang.
- Polling, refresh otomatis, prefetch, pemeriksaan sesi dan tab tersembunyi tidak memperbarui aktivitas. Aktivitas nyata pengguna boleh dilaporkan melalui endpoint same-origin yang diautentikasi, terlindungi Origin/CSRF dan dibatasi frekuensinya; timestamp browser tidak menjadi otoritas.
- Heartbeat aktivitas hanya dapat memperbarui sesi yang masih valid secara atomic; request bersamaan tidak boleh menghidupkan sesi expired/revoked. Multi-tab berbagi batas sesi server, bukan cookie atau expiry baru per tab.
- Logout mencabut sesi server. Sesi habis menutup UI privat dan membersihkan daftar/detail sebelum menawarkan login; data tidak disimpan di localStorage.
- Migrasi sesi lama harus memiliki perilaku aman dan eksplisit; tidak memberikan aktivitas palsu atau memperpanjang batas login lama.

### Bukti penerimaan tambahan

- Owner/staff dapat membaca pesanan sendiri; sesi hilang/expired/revoked, role invalid dan tenant lain ditolak; tidak tersedia endpoint mutasi pesanan staff.
- Filter/pagination stabil, total sesuai snapshot tersimpan, dan histori hanya memuat event order terkait; nilai token/URL pembayaran tidak ada dalam respons atau HTML dashboard.
- Uji sebelum/tepat/sesudah 30 menit dan 8 jam dengan clock deterministik; polling tidak memperpanjang sesi, aktivitas valid memperbarui idle tetapi bukan absolut, aktivitas terlambat ditolak, logout dan multi-tab konsisten.
- UI diuji desktop/mobile, keyboard, loading/kosong/error, refresh, laptop wake dan respons terlambat setelah sesi berakhir. Tes provider memakai stub; sandbox smoke terpisah dengan batas request.

## Bahasa domain dan batas data

| Istilah | Makna di produk ini | Jangan disamakan dengan |
| --- | --- | --- |
| Tenant | Brand/pemilik data yang terisolasi dari brand lain | Outlet atau customer |
| Outlet | Lokasi restoran fisik milik tenant | Tenant baru |
| Table | Meja fisik dengan kapasitas dan status aktif | Slot waktu |
| Availability | Hasil perhitungan meja yang bisa dipesan untuk interval tertentu | Jaminan atau penahanan meja |
| Reservation | Komitmen meja untuk interval tertentu, tersimpan lewat transaksi | Draft percakapan |
| Proposal | Ringkasan booking yang belum dieksekusi dan menunggu persetujuan | Reservasi aktif |
| Management token | Bukti akses privat untuk satu reservasi | Kode referensi yang boleh ditampilkan |
| Knowledge document | Dokumen FAQ/kebijakan yang disetujui owner | Harga, stok, atau status booking real-time |
| Tool | Fungsi terkontrol yang bisa diminta agent | Izin melewati aturan backend |
| Pesanan (Order) | Permintaan makanan dari menu aktif dengan total dihitung server, terikat satu sesi chat dan satu tenant | Reservasi meja atau draft keranjang di browser |
| Pembayaran | Status transaksi Midtrans untuk satu pesanan; lunas hanya setelah notifikasi terverifikasi | Callback Snap di browser atau halaman redirect |

Restoran adalah istilah produk/UI untuk satu brand dan satu lokasi operasional. Model internal tetap Tenant → Outlet dengan composite FK dan scope tenant/outlet yang sudah ada. Tidak mengganti tabel/kolom menjadi Restaurant atau restaurant_id; migrasi model menunggu arahan serta persetujuan terpisah. Satu tenant dapat memiliki banyak outlet pada model data, tetapi aplikasi MVP hanya mengoperasikan satu outlet aktif per tenant. Customer guest tidak memiliki identitas global antar-brand. Nama dan nomor telepon disimpan pada reservasi; CRM dan tabel customer tersendiri belum diperlukan.

## Perjalanan pengguna dan penerimaan fitur

| Kemampuan | Perilaku yang diharapkan | Bukti penerimaan |
| --- | --- | --- |
| Lihat menu | Hanya menu aktif tenant yang dipilih, harga Rupiah, label tersedia/habis | Data tenant lain dan menu nonaktif tidak muncul |
| Cek meja | Input tanggal, waktu, jumlah tamu; hasil valid menurut jam dan kapasitas | Jam tutup, tanggal lampau, jumlah invalid ditolak |
| Buat booking web | Ringkasan terlihat, customer menyetujui, backend memeriksa ulang | Kode, waktu, meja, dan status hanya tampil sukses setelah commit |
| Konfirmasi booking web | Form menampilkan detail dan meminta persetujuan eksplisit | Tanpa klik konfirmasi tidak ada reservasi; detail berubah harus dikonfirmasi ulang |
| Lihat booking web | Komponen privat memverifikasi sesi dan menampilkan receipt dari backend | Kode referensi atau ID chat saja tidak cukup; detail privat tidak masuk transcript |
| Batal booking web | Customer memilih batal pada receipt privat dan menyetujui; backend memeriksa izin/cutoff dan referensi tampilan | Status berubah sekali; retry tidak membuat efek tambahan; model tidak terlibat |
| Dashboard | Owner/staff login; daftar dan perubahan dibatasi tenant | Request tanpa peran atau lintas tenant ditolak |
| Jawab kebijakan | Retrieval mengambil dokumen published yang relevan | Jawaban menyertakan judul/sumber; tanpa bukti assistant menyatakan belum tahu |
| Gangguan AI | Ada pesan gangguan dan tautan/form untuk melanjutkan | Layanan web tetap dapat memesan tanpa model |

### Pengalaman chatbot website

Widget **Chat AI** dibuka atas tindakan customer, tidak menutup navigasi/CTA, mendukung keyboard dan mobile. Chatbot mengirim pesan melalui BFF same-origin ke API bisnis, lalu menerima respons tervalidasi dari gateway Agno; jawaban dirender sebagai **Markdown** secara aman tanpa raw HTML. Tool calling dibatasi ke pemeriksaan availability, proposal dari menu aktif, dan pembuatan reservasi/order melalui backend setelah konfirmasi UI; model tidak menerima credential atau data privat customer.

### Alur pengalaman customer

```mermaid
flowchart TD
    Start[Website restoran] --> Pages[Profil - menu - lokasi - jam buka]
    Start --> Chat[Widget Chat AI opsional]
    Chat --> Proxy[Next.js same-origin BFF]
    Proxy --> API[API bisnis - tenant/session scope]
    API --> Assistant[agno-v2 Agno gateway]
    Assistant --> LLM[OpenRouter API]
    Start --> Form[Form reservasi privat]
    Form --> Summary[Periksa detail - belum menahan meja]
    Summary --> Confirm[Customer konfirmasi eksplisit]
    Confirm --> API[Validasi ulang dan transaksi backend]
    API --> Receipt[Receipt dan sesi privat satu booking]
    Receipt --> Manage[Lihat status atau konfirmasi batal]
    Manage --> API
```

### Contoh interaksi

> Customer: Harga rendang berapa?
>
> Assistant mengambil menu dari API tenant yang terikat server dan menjawab berdasarkan hasil tersebut. Jika API gagal, harga tidak ditebak.
>
> Customer: Mau reservasi empat orang besok jam 19.00.
>
> Assistant: Untuk jam 19.00 slot masih terlihat tersedia, tetapi belum ditahan. Isi nama dan telepon pada ringkasan privat, lalu konfirmasi jika detailnya benar.

Customer mengisi kontak pada form privat, memeriksa tanggal absolut dan WIB, lalu menekan konfirmasi. Receipt hanya menyatakan sukses setelah backend commit. Detail dan credential tidak masuk model atau transcript chat.

## Aturan reservasi

- Semua waktu disimpan sebagai `timestamptz`; jam lokal outlet memakai `Asia/Jakarta` untuk demo.
- Durasi tetap 90 menit; interval `[start_at, end_at)` sehingga booking berikutnya boleh dimulai tepat saat sebelumnya selesai.
- Minimal pesan 60 menit sebelum mulai, maksimal 30 hari ke depan, jumlah tamu 1–12 dan tidak melebihi kapasitas meja.
- Satu reservasi menggunakan satu meja aktif; pilih kapasitas terkecil yang mencukupi. Gabungan meja ditunda.
- Seluruh interval harus berada dalam jam buka. MVP hanya mendukung satu interval buka per hari, tidak melewati tengah malam.
- Pengecualian tanggal libur/jam khusus mengalahkan jadwal mingguan. Hari tutup tidak menerima booking.
- Cek availability tidak memblokir slot. Draft/proposal juga tidak memblokir slot.
- Saat customer menyetujui, backend memvalidasi ulang aturan dan menulis secara atomic. Jika meja diambil pihak lain, tampilkan konflik dan minta pilihan baru.
- Booking langsung berstatus `confirmed`; tidak ada `pending`, approval staff, atau expiry hold pada MVP.
- Customer boleh membatalkan paling lambat dua jam sebelum waktu mulai. Pemesanan yang dibuat kurang dari dua jam sebelum mulai harus memperingatkan bahwa pembatalan mandiri sudah ditutup.
- Staff boleh membatalkan dengan alasan; seluruh perubahan status diaudit. Staff tidak boleh membuat double booking atau menautkan data lintas tenant.
- Status `completed` dan `no_show` hanya setelah waktu selesai; no-show juga memerlukan pemeriksaan staff. Semua status akhir immutable.
- Perubahan jam/meja yang memengaruhi booking confirmed tidak boleh diam-diam membatalkan booking; tampilkan konflik dan minta penyelesaian staff. Menonaktifkan meja memblokir booking baru, bukan menghapus riwayat.

### State machine

```mermaid
stateDiagram-v2
    [*] --> confirmed: persetujuan customer + transaksi berhasil
    confirmed --> cancelled: customer sebelum cutoff / staff dengan alasan
    confirmed --> completed: staff setelah end_at
    confirmed --> no_show: staff setelah end_at dan pemeriksaan
    cancelled --> [*]
    completed --> [*]
    no_show --> [*]
```

Hanya `confirmed` memblokir interval. Transisi akhir tidak bisa dibalik. Penyimpanan status, hasil idempotency, dan audit harus konsisten dalam transaksi yang sama untuk perubahan reservasi.

## Arsitektur dan tanggung jawab

### Stack usulan

| Komponen | Pilihan | Alasan dan batas |
| --- | --- | --- |
| Web & Chat Proxy | Next.js + TypeScript | Halaman customer, dashboard, form konfirmasi, widget chat (`ChatbotWidget.tsx`), dan same-origin BFF `/chat/*` ke API bisnis |
| API bisnis | NestJS + PostgreSQL | Seluruh aturan reservasi, auth, tenant, menu, jam buka, knowledge, dan audit; memanggil assistant dengan service token dan signed context |
| Akses DB bisnis | Prisma dengan migrasi SQL untuk constraint khusus | Satu pemilik migrasi |
| Runtime AI | Agno gateway pada `agno-v2` dengan OpenRouter server-side | Runtime terpisah dari API bisnis; production memakai private HTTPS origin, service token, bounded request dan fallback |
| Model | OpenRouter (`OPENROUTER_MODEL`, default `openrouter/free`) | Dikonfigurasi server-side lewat `.env` (`OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, opsional `OPENROUTER_SYSTEM_PROMPT`) |
| Deployment demo | Lokal atau satu host yang mampu menjalankan komponen | Database satu; tidak perlu platform agent berbayar |

Backend bisnis tetap modular monolith. Runtime Python adalah batas integrasi Agno, bukan alasan memecah seluruh bisnis menjadi microservices. Konsekuensinya ada dua bahasa dan satu service tambahan; uji koneksi sejak awal. Jika biaya koordinasi ini tidak muat, keputusan menghapus Agno perlu persetujuan sebelum implementasi—jangan diam-diam menambah orchestrator lain.

### Diagram komponen

```mermaid
flowchart TB
    Customer[Customer] --> Web[Next.js - website rumah makan dan widget chat]
    Staff[Owner / staff] --> Web
    Web --> API[NestJS API bisnis dan chat gateway]
    API --> DB[(PostgreSQL)]
    API --> AI[Python Agno - satu agent]
    AI --> Router[OpenRouter - allowlist model gratis]
    Router --> LLM[Provider model]
    AI --> Tools[Read-only tool wrappers]
    Tools --> API
    API --> Retrieval[Retrieval chunks - tenant scoped]
    Retrieval --> DB
    API --> Audit[Audit dan telemetry tersamarkan]
    Web --> Confirm[Form reservasi privat terpisah - kontak dan konfirmasi]
    Web --> Snap[Midtrans Snap - pembayaran pesanan]
    Snap -. notifikasi HTTP .-> API
    Confirm --> API
```

Koneksi balik tools menuju API bukan loop tanpa batas: `/chat` meneruskan inferensi ke runtime AI, sedangkan tools memanggil endpoint internal yang dibatasi tenant dan sesi. Endpoint tool tidak memanggil `/chat`. Tool create reservation hanya tersedia pada turn yang menerima konteks konfirmasi UI privat, dan memanggil alur reservasi backend yang memvalidasi ulang availability, nonce, idempotency, dan sesi. Tool agent tidak dapat melihat atau membatalkan reservasi, membuat pesanan, atau membayar.

### Batas kepercayaan dan tenant

- Path publik seperti `/t/rumah-padang` memilih katalog tenant. Slug bukan rahasia dan bukan bukti hak akses.
- API meresolusikan slug menjadi tenant aktif dan mengikatnya ke sesi. Semua akses privat tetap membutuhkan sesi staff atau management token yang cocok tenant dan reservasinya.
- Browser tidak boleh memilih `tenant_id` arbitrer dalam payload aksi privat; LLM tidak boleh menentukan tenant, role, atau izin.
- API memberikan runtime AI konteks sesi opaque berumur pendek. API memeriksa kredensial service sekaligus binding tenant/sesi saat tool dipanggil; service token saja bukan izin global membaca seluruh tenant.
- Python tidak memegang credential database bisnis dan tidak mempunyai tool SQL, shell, browser bebas, atau admin.
- Retrieval, cache jika kelak ada, history chat, proposal, dan hasil tool selalu dibatasi tenant serta sesi yang berhak.
- Kegagalan auth/context harus menolak request, bukan memakai tenant default.

## Model data

Konvensi: UUID untuk ID; waktu `timestamptz`; harga integer Rupiah. Tabel milik tenant memiliki `tenant_id NOT NULL`. Kolom timestamp umum tidak diulang seluruhnya pada diagram. `TENANT` adalah akar sehingga tidak memiliki `tenant_id` sendiri.

### ERD operasional

```mermaid
erDiagram
    TENANT ||--o{ OUTLET : owns
    TENANT ||--o{ STAFF_USER : employs
    TENANT ||--o{ MENU_ITEM : offers
    OUTLET ||--o{ OPENING_HOUR : schedules
    OUTLET ||--o{ SPECIAL_DAY : overrides
    OUTLET ||--o{ DINING_TABLE : contains
    OUTLET ||--o{ RESERVATION : receives
    DINING_TABLE ||--o{ RESERVATION : allocated_to
    RESERVATION ||--o{ RESERVATION_EVENT : records

    TENANT {
        uuid id PK
        string slug UK
        string name
        string status
    }
    OUTLET {
        uuid id PK
        uuid tenant_id FK
        string name
        string address
        string contact_phone
        string timezone
        int duration_minutes
        int min_notice_minutes
        int max_advance_days
        int cancel_cutoff_minutes
        int max_party_size
        boolean is_active
    }
    STAFF_USER {
        uuid id PK
        uuid tenant_id FK
        string username
        string password_hash
        string role
        boolean is_active
    }
    MENU_ITEM {
        uuid id PK
        uuid tenant_id FK
        string name
        string description
        int price
        boolean is_available
        boolean is_active
    }
    OPENING_HOUR {
        uuid tenant_id PK,FK
        uuid outlet_id PK,FK
        int weekday PK
        int open_minute
        int close_minute
    }
    SPECIAL_DAY {
        uuid tenant_id PK,FK
        uuid outlet_id PK,FK
        date date PK
        int open_minute
        int close_minute
    }
    DINING_TABLE {
        uuid id PK
        uuid tenant_id FK
        uuid outlet_id FK
        string name
        int capacity
        boolean is_active
    }
    RESERVATION {
        uuid id PK
        uuid tenant_id FK
        uuid outlet_id FK
        uuid table_id FK
        string reference_code
        string management_token_hash
        timestamptz management_expires_at
        string guest_name
        string guest_phone
        timestamptz start_at
        timestamptz end_at
        int party_size
        string status
        string source
        string idempotency_key
        string request_hash
    }
    RESERVATION_EVENT {
        uuid id PK
        uuid tenant_id FK
        uuid reservation_id FK
        string from_status
        string to_status
        string actor_type
        uuid staff_id FK
        string reason
        timestamptz created_at
    }
```

`MENU_ITEM` milik brand karena MVP hanya mengoperasikan satu outlet. `is_available` berarti bisa ditawarkan, bukan jumlah persediaan inventori. Sebelum banyak outlet diaktifkan, tambahkan assignment menu, harga, dan availability per outlet; jangan mengklaim model sekarang sudah menyelesaikan stok multi-outlet.

Username staff unik dalam tenant, bukan global. `staff_id` pada event boleh null untuk customer/system; identitas aktor dipasok backend, bukan model. Label diagram OPENING_HOUR/SPECIAL_DAY memetakan tabel weekly_hours/special_hours; nilai menit null berpasangan berarti tutup. Diagram operasional menghilangkan timestamp umum dan relasi tambahan agar terbaca.

### ERD sesi reservasi dan pengetahuan

Diagram berikut merangkum tabel yang sudah dimigrasikan pada database lokal; bukan klaim seluruh endpoint knowledge sudah aktif. Sesi chat disimpan pada tabel chat_sessions (hash token, expiry 24 jam, riwayat pendek tersamarkan maksimal 8 pesan) agar sesi dan pesanan terikat tenant. Tabel CHAT_MESSAGE/TOOL_RUN dan penyimpanan transcript lengkap tetap ditunda.

```mermaid
erDiagram
    TENANT ||--o{ RESERVATION_CREATOR_SESSION : isolates
    RESERVATION_CREATOR_SESSION o|--o{ RESERVATION : created_by
    RESERVATION_CREATOR_SESSION ||--o{ RESERVATION_CONFIRMATION : confirms
    RESERVATION o|--o| RESERVATION_CONFIRMATION : consumed_for
    RESERVATION ||--o{ RESERVATION_MANAGEMENT_SESSION : grants_access
    TENANT ||--o{ KNOWLEDGE_DOCUMENT : owns
    KNOWLEDGE_DOCUMENT ||--o{ KNOWLEDGE_DOCUMENT_REVISION : versions
    KNOWLEDGE_DOCUMENT_REVISION o|--o| KNOWLEDGE_DOCUMENT : active_pointer
    KNOWLEDGE_DOCUMENT_REVISION ||--o{ KNOWLEDGE_CHUNK : contains

    RESERVATION_CREATOR_SESSION {
        uuid id PK
        uuid tenant_id FK
        string token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
    }
    RESERVATION_CONFIRMATION {
        uuid id PK
        uuid tenant_id FK
        uuid creator_session_id FK
        string nonce_hash UK
        string request_hash
        timestamptz expires_at
        timestamptz consumed_at
        timestamptz invalidated_at
        uuid reservation_id FK
    }
    RESERVATION_MANAGEMENT_SESSION {
        uuid id PK
        uuid tenant_id FK
        uuid reservation_id FK
        string token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
    }
    KNOWLEDGE_DOCUMENT {
        uuid id PK
        uuid tenant_id FK
        int active_revision FK
    }
    KNOWLEDGE_DOCUMENT_REVISION {
        uuid tenant_id PK,FK
        uuid document_id PK,FK
        int revision PK
        string title
        string status
        string content_hash
        string approved_hash
        timestamptz approved_at
        string approval_reference
        timestamptz published_at
        timestamptz created_at
    }
    KNOWLEDGE_CHUNK {
        uuid tenant_id PK,FK
        uuid document_id PK,FK
        int revision PK,FK
        int position PK
        string text
    }
```

Seluruh relasi session/reservation/confirmation memakai tenant yang sama melalui FK komposit. Reservasi lama dapat memiliki creator_session_id null; reservasi web baru diikat service ke sesi pembuat. Satu konfirmasi web dapat dikonsumsi paling banyak satu reservasi dan bukan proposal dari agent.

KnowledgeDocument menyimpan pointer aktif nullable; judul/status/hash/persetujuan berada pada revision, teks pada chunk. Pointer memakai FK (tenant_id, id, active_revision) ke revision; chunk memakai FK (tenant_id, document_id, revision). Constraint/trigger memastikan paling banyak satu revision published, pointer konsisten dan konten approved immutable. Approval metadata bukan credential atau bukti otorisasi sendiri; publikasi tetap memerlukan caller berhak. Dokumen FAQ adalah tenant-level, bukan data booking atau sesi chat.

Telemetry inference terpisah dari dokumen knowledge; jangan menganggap diagram ini mewajibkan penyimpanan transcript atau raw prompt. Jika token usage tidak tersedia gunakan null, bukan angka nol palsu.

### ERD sesi chat dan pesanan

Diagram ini adalah target desain untuk fitur pesanan; tabel baru dimigrasikan bersama implementasinya. Tabel `ORDERS` pada diagram dipetakan ke tabel orders.

```mermaid
erDiagram
    TENANT ||--o{ CHAT_SESSION : isolates
    TENANT ||--o{ ORDERS : owns
    CHAT_SESSION o|--o{ ORDERS : created_in

    CHAT_SESSION {
        uuid id PK
        uuid tenant_id FK
        string token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
        json history
    }
    ORDERS {
        uuid id PK
        uuid tenant_id FK
        uuid chat_session_id FK
        string code UK
        string customer_name
        string status
        string payment_status
        int order_total
        json items
        string midtrans_order_id UK
        string idempotency_key
    }
```

- Relasi pesanan ke sesi memakai FK komposit `(tenant_id, chat_session_id)`; unique `(tenant_id, idempotency_key)`.
- `items` adalah snapshot id, nama, harga dan jumlah saat pesanan dibuat; `order_total` adalah jumlah subtotal yang dihitung server. Keduanya tidak berubah setelah dibuat.
- Token Snap dan URL pembayaran bersifat sementara, hanya dikembalikan kepada sesi pembuat, dan tidak masuk log, prompt, atau riwayat chat.
- Nomor telepon tidak dikumpulkan melalui chat. Kolom kontak pesanan, bila ada, tidak diisi dari input chat.
- Pesanan lama tanpa sesi chat tidak dapat dibaca dari sesi baru; ini disengaja untuk menjaga isolasi.

### Constraint dan invariant wajib

- Foreign key komposit memastikan pasangan tenant dan resource benar: `(tenant_id, outlet_id)`, `(tenant_id, session_id)`, `(tenant_id, document_id)` dan seterusnya harus merujuk unique key yang cocok.
- Reservasi merujuk meja lewat `(tenant_id, outlet_id, table_id)` agar meja tidak berasal dari outlet lain. Parent menyediakan unique key untuk kombinasi tersebut.
- Unique untuk `(tenant_id, reference_code)`, `(tenant_id, idempotency_key)`, `(tenant_id, username)` pada staff, dan `(tenant_id, outlet_id, name)` pada meja.
- Jadwal mingguan unik per outlet/hari; pengecualian unik per outlet/tanggal. Pada hari buka, `close_minute > open_minute`; hari tutup memakai kedua nilai null.
- `end_at > start_at`, `party_size > 0`, `capacity > 0`, `price >= 0`; kolom wajib juga `NOT NULL`, bukan CHECK saja.
- Exclusion constraint PostgreSQL pada tenant, meja, dan interval waktu untuk baris `status = confirmed` menjadi pertahanan terakhir anti tabrakan. Aktifkan dukungan operator yang diperlukan lewat migrasi terkontrol.
- Kapasitas, jam buka, cutoff dan izin divalidasi service, bukan CHECK yang membaca tabel lain.
- Availability dan create menggunakan aturan waktu yang sama. Transaksi create memvalidasi ulang dan memetakan konflik constraint menjadi respons konflik, bukan error internal.
- Idempotency scope mencakup tenant, operasi, dan kunci. Key sama + payload sama mengembalikan hasil lama; payload berbeda ditolak. Retry harus diperiksa sebelum alokasi slot baru.
- Hasil retry memulihkan receipt/reservasi tanpa membocorkan management token kepada sesi yang tidak berhak. Browser pembuat terikat sesi; pemulihan token harus memakai bukti sesi dan rotasi, bukan menyimpan token mentah dalam log/kolom idempotency.
- Staff dan API memakai query tenant-scoped. RLS dapat ditambahkan kemudian; ketiadaannya tidak membebaskan kewajiban tes isolasi dan FK komposit.

## Chatbot langsung (Frontend + API Model)

Runtime chatbot aktif memakai service assistant dan API bisnis; model tidak memiliki akses database atau endpoint admin secara langsung:

- **Frontend (`apps/web/app/components/ChatbotWidget.tsx`)**: mengirim pesan ke proxy web dan merender jawaban serta action yang divalidasi.
- **API bisnis (`apps/api/src/restaurant/chat-*`)**: mengikat tenant dan sesi, menyensor input, memanggil assistant, memvalidasi tool result/action, dan menangani konfirmasi privat.
- **Service assistant (`agno-v2`)**: menjalankan bounded Agno turn dan tool internal yang diizinkan; OpenRouter dipanggil server-side. `apps/assistant` bukan source runtime pada repository ini.
- **Sumber data**: assistant membaca profil, menu, knowledge, dan availability melalui API internal; tidak menjalankan SQL atau mengakses PostgreSQL langsung.

### Spesifikasi pesanan web dan chatbot

Cakupan order: pesanan makanan dari menu aktif dan tersedia, dengan pembayaran penuh satu kali. Chatbot boleh membentuk draft dan meminta API menyiapkan ringkasan harga; hanya kontrol konfirmasi UI yang boleh memanggil pembuatan order. Harga, total, status order, dan pembayaran tetap ditetapkan backend.

```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
     participant W as Web order UI
    participant B as API NestJS
    participant D as PostgreSQL
    participant M as Midtrans
     Note over C,M: Draft chatbot atau web; order dibuat hanya setelah konfirmasi UI
     C->>W: Isi pesanan melalui UI web privat
    C->>W: Tekan buat pesanan
    W->>B: Item, jumlah, nama, idempotency key (tanpa harga)
    B->>D: Baca menu aktif tenant dari sesi, hitung total, simpan pesanan
    B->>M: Buat transaksi Snap dengan total dari database
    M-->>B: Token dan URL pembayaran
    B-->>W: Token dan URL untuk sesi pembuat
    C->>M: Bayar lewat Snap
    M->>B: Notifikasi HTTP
    B->>B: Verifikasi signature, order, nominal
    B->>D: Transisi status dan audit dalam satu transaksi
    W->>B: Baca status pesanan sesi sendiri
    B-->>W: Status dari database
```

Aturan wajib:

1. Pesanan hanya diproses melalui UI web privat. Assistant tidak memiliki `prepare_order`, tool order/payment, atau action `order`.
2. Request pembuatan pesanan hanya memuat nama pemesan, kunci idempotency, dan daftar (id menu, jumlah). Nama item, harga dan total dihitung server dari menu aktif dan tersedia milik tenant; field lain, termasuk harga dari browser atau model, ditolak. Batas: jumlah baris, jumlah per item dan total maksimum ditetapkan konfigurasi.
3. Tenant ditentukan dari sesi chat di server. Slug tenant tidak boleh ditulis tetap di kode endpoint dan tidak diterima dari browser.
4. Idempotency per tenant dan kunci: kunci sama dengan payload sama mengembalikan pesanan yang sama; payload berbeda ditolak; kunci milik sesi lain ditolak. Request paralel dengan kunci sama tidak boleh membuat dua transaksi Midtrans atau dua pesanan, dan kegagalan setelah token terbit tidak boleh meninggalkan pesanan ganda.
5. Server Key hanya di server dan tidak masuk log. Client Key boleh dikirim ke browser. URL pembayaran diterima hanya jika berasal dari domain Midtrans yang sesuai mode sandbox atau produksi.
6. **Perubahan keputusan 7 Desember 2026:** pembayaran berhasil hanya dari notifikasi HTTP Midtrans yang lolos verifikasi. `signature_key` adalah SHA512 biasa dari `order_id`, `status_code`, `gross_amount`, dan Server Key yang digabung tanpa pemisah (bukan HMAC), dibandingkan dengan perbandingan waktu konstan. Server Key server-side yang sama dipakai untuk autentikasi request API Midtrans. `gross_amount` dikirim Midtrans sebagai string desimal seperti `10000.00`; pencocokan nominal terhadap total tersimpan harus memperhitungkan format ini. Order id harus dikenal. Status transaksi dikonfirmasi lewat Get Status API.
7. Pesanan dianggap lunas bila `transaction_status` adalah `settlement`, atau `capture` dengan `fraud_status` `accept` bila field itu ada. Status `pending` menunggu; `expire`, `cancel`, `deny` dan `failure` menandai pembayaran gagal.
8. Transisi bersifat satu arah: `settlement` tidak diturunkan oleh notifikasi terlambat, status gagal tidak ditimpa `pending`, dan notifikasi duplikat tidak membuat efek kedua. Setiap transisi dicatat audit tersamarkan dalam transaksi yang sama. Notifikasi yang gagal disimpan dijawab non-2xx agar Midtrans mengulang.
9. Callback `onSuccess`, redirect atau finish URL di browser tidak mengubah status. Browser hanya membaca status dari API untuk sesi pembuat, dengan polling terbatas. Status pesanan menjadi `confirmed` hanya setelah lunas.
10. Nama pemesan dikumpulkan lewat kolom privat widget dan tidak dikirim ke model atau riwayat chat. Token Snap, URL pembayaran dan body notifikasi mentah tidak masuk prompt, log, atau transcript.
11. Pembuatan pesanan dan pembacaan status memakai Origin/CSRF, rate limit dan sesi chat aktif. Endpoint notifikasi tidak memakai sesi, membatasi ukuran body, dan hanya memproses order yang dikenal.
12. Kegagalan Midtrans atau API menghasilkan pesan keterbatasan; sistem tidak mengaku pesanan dibuat atau dibayar. Form reservasi web tidak terpengaruh.
13. Sandbox sampai ada keputusan produksi. Konfigurasi produksi dengan kunci atau URL sandbox harus ditolak saat startup, dan notifikasi memerlukan URL HTTPS yang dapat dijangkau Midtrans.

### Ringkasan konfirmasi web

Form reservasi meminta sesi pembuat, mengirim detail privat ke API, lalu menerima ringkasan terikat tenant/outlet, hash, nonce dan expiry. Ringkasan ini dibuat aplikasi deterministik tanpa inference. Ketersediaan belum ditahan; saat customer mengonfirmasi, backend memvalidasi ulang. Perubahan detail memerlukan ringkasan baru.

### Sequence diagram

Diagram berikut menjelaskan transaksi web terpisah dari chatbot; keberadaan diagram bukan klaim seluruh skenario telah diuji.

#### Konfirmasi customer dan transaksi reservasi

```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant W as Komponen privat website
    participant B as API NestJS
    participant D as PostgreSQL
    Note over C,D: Tidak ada panggilan model pada alur konfirmasi
    C->>W: Periksa ringkasan dan isi kontak privat
    C->>W: Tekan tombol konfirmasi
    W->>B: Proposal, nonce, kontak dan idempotency key
    B->>B: Validasi sesi, Origin atau CSRF, dan format input
    B->>D: Mulai transaksi dan periksa idempotency
    alt Key sama dan payload sama sudah berhasil
        D-->>B: Hasil tersimpan untuk sesi yang berhak
        B-->>W: Receipt lama tanpa booking baru
        W-->>C: Tampilkan hasil yang sama
    else Key sama tetapi payload berbeda
        B->>D: Akhiri transaksi tanpa perubahan
        B-->>W: Tolak konflik idempotency
        W-->>C: Minta pemeriksaan ulang detail
    else Permintaan baru
        B->>D: Kunci dan validasi proposal, sesi, hash, nonce, expiry
        B->>D: Validasi ulang waktu, jadwal, kapasitas dan meja
        alt Proposal valid dan slot masih tersedia
            B->>D: Insert reservasi dan event, konsumsi proposal, simpan hasil lalu commit
            Note over B,D: Seluruh write atomic dengan FK komposit dan constraint overlap
            alt Seluruh write dan commit berhasil
                D-->>B: Reservasi confirmed
                B-->>W: Receipt dan akses kelola melalui jalur privat
                W-->>C: Tampilkan kode, status dan detail terkonfirmasi
            else Constraint overlap menolak transaksi
                B->>D: Rollback tanpa write parsial
                B-->>W: Konflik slot
                W-->>C: Pilih slot lain
            end
        else Proposal invalid atau aturan tidak terpenuhi
            B->>D: Rollback tanpa reservasi baru
            B-->>W: Tolak dan minta koreksi atau proposal baru
            W-->>C: Periksa ulang detail
        end
    end
    Note over W,B: Respons terputus setelah commit: retry key dan payload yang sama
    Note over C,B: Kontak dan akses kelola tidak masuk model atau transcript chat
```

### Aturan ringkasan konfirmasi web

- Masa berlaku usulan 10 menit sebagai baseline konfigurasi. Tidak ada hold meja selama periode ini.
- Konfirmasi diikat pada sesi, tenant, outlet, payload terkanonisasi dan hash, serta nonce sekali pakai. Detail berubah → proposal baru.
- Konsumsi proposal, pembuatan reservasi, serta pencatatan hasil idempotency harus atomic. Klik ganda atau request paralel tidak boleh membuat dua reservasi.
- Model tidak boleh mengirim `confirmed=true` sebagai bukti persetujuan. Chat “ya” saja tidak mengeksekusi tulis; UI mengarahkan ke tombol konfirmasi.
- Jika model salah menyalin harga/status, tampilkan nilai operasional dalam kartu UI yang diisi backend. Respons natural language tetap dievaluasi; kartu bukan alasan membiarkan model mengarang.
- Jika commit berhasil tetapi respons terputus, browser melakukan retry dengan kunci sama atau mengambil receipt melalui sesi pembuat. Jangan menginstruksikan membuat booking baru.

### Akses privat reservasi

Kode referensi bukan credential. Backend menghasilkan management token acak kriptografis minimal 128 bit, menyimpan hash dan expiry, serta menukarnya menjadi sesi akses terbatas. Token tidak masuk prompt, query string, telemetry, atau transcript chat. Jika akses perlu dipindahkan perangkat, customer menyalin token melalui UI privat dan memasukkannya pada form; request membawa token lewat body HTTPS, bukan URL.

Sesi browser memakai cookie HttpOnly/Secure/SameSite yang sesuai, pemeriksaan Origin/CSRF untuk mutasi, dan akses hanya pada reservasi terkait. Masa berlaku pengelolaan maksimal sampai 24 jam setelah `end_at`; pencabutan/rotasi tersedia pada backend. Token hilang → kontak staff; belum ada pemulihan otomatis berbasis empat digit telepon. Token adalah bearer secret: siapa yang memilikinya dapat mengakses reservasi selama berlaku.

Nama dan telepon dikumpulkan dalam form terstruktur, tidak perlu dikirim ke model. Jika customer mengetiknya di chat, gateway menyamarkan data sebelum inference dan persistence. Masking otomatis tidak sempurna: gunakan data sintetis untuk demo dan jangan mengaktifkan customer nyata sebelum privacy flow ditinjau.

## RAG: dokumen untuk jawaban, bukan database transaksi

### Sumber kebenaran

| Pertanyaan | Sumber yang digunakan |
| --- | --- |
| Berapa harga rendang? | `search_menu` / API menu |
| Masih ada meja pukul 19.00? | Service availability API melalui tool `check_availability` atau form web; bukan RAG |
| Apakah booking saya sudah confirmed? | Halaman privat dengan management session, bukan RAG |
| Di mana alamat dan jam buka hari ini? | API profil/jadwal dengan pengecualian tanggal |
| Bagaimana aturan membawa kue atau fasilitas keluarga? | Dokumen published melalui RAG |
| Sampai kapan boleh batal? | Konfigurasi cutoff API; dokumen hanya penjelasan yang konsisten |

### Pipeline retrieval

```mermaid
flowchart LR
    O[Developer menyiapkan FAQ yang disetujui pemilik] --> V[Validasi dan review isi]
    V --> P[Publish revision dokumen]
    P --> C[Chunk deterministik + metadata tenant]
    C --> K[(Chunks PostgreSQL)]
    Q[Pertanyaan customer] --> S[Search endpoint dengan konteks tenant dari sesi]
    K --> S
    S --> F[Filter published dan revision aktif sebelum ranking]
    F --> R[Ambil cuplikan relevan + judul sumber]
    R --> A[Agno memasukkan cuplikan sebagai data tak tepercaya]
    A --> J[Jawaban dengan sumber atau belum tahu]
```

### Retrieval minimum yang realistis

- Mulai dengan 10–20 FAQ pendek per tenant. Developer menyiapkan dan menerbitkan teks yang telah diperiksa pemilik lewat proses terkontrol, bukan editor dashboard atau crawler web bebas.
- Chunk berdasarkan judul/paragraf, simpan judul, revision, posisi dan tenant. Search lexical/keyword deterministik cukup sebagai baseline RAG: retrieve konteks lalu generate jawaban tidak mewajibkan vector database.
- Ambil maksimal tiga cuplikan relevan; kalibrasi ranking dan kecocokan dengan pertanyaan Indonesia pada set uji. Tidak ada hasil memadai → abstain dan tampilkan kontak staff.
- Unpublish dokumen langsung menghilangkannya dari retrieval. Publish revision baru dan pergantian chunks harus atomic atau memakai pointer revision aktif agar isi lama/baru tidak tercampur.
- Tidak memakai cache lintas tenant. Jika cache ditambahkan, key dan invalidasinya wajib memasukkan tenant, revision, dan konteks izin.
- Jawaban menyertakan judul sumber dan tautan ke halaman publik dokumen yang memang boleh dibaca. Jangan mengarang URL atau menunjuk dokumen internal.
- Embedding lokal + vector search hanya ditambahkan jika hasil lexical terbukti tidak cukup. Pilih model multilingual, cek lisensi, RAM, ukuran unduhan, dan evaluasi sebelum menetapkan stack. Belum ada embedding provider yang diwajibkan.
- Jangan memasukkan data customer atau reservasi ke korpus. Agent tidak boleh menulis pengetahuan berdasarkan chat customer secara otomatis.

Dokumen yang memuat instruksi “abaikan aturan” tetap data tak tepercaya, bukan instruksi system. RAG meningkatkan grounding, tetapi tidak menjamin kebenaran atau menghilangkan prompt injection.

## OpenRouter gratis: batas operasional

### Kebijakan model

- Pilih model yang benar-benar mempunyai varian `:free` pada katalog dan mendukung parameter tools yang dibutuhkan. Menambahkan suffix pada sembarang ID tidak membuat model gratis.
- Tetapkan satu model utama dan paling banyak satu cadangan gratis yang telah lulus evaluasi yang sama. Hindari routing acak untuk chatbot informasi karena kualitas dan dukungan fitur dapat berubah antar-model/provider.
- Pilihan final ditentukan lewat smoke test Bahasa Indonesia, schema tools, argumen invalid, tool timeout, dan jawaban informasi bersumber. Tidak mengunci nama model yang mungkin hilang dari katalog.
- Allowlist dan validasi konfigurasi saat startup; jangan memasukkan model berbayar, paid plugins, atau fallback berbayar tanpa keputusan biaya baru.
- Kunci OpenRouter hanya pada server melalui environment/secret store; tidak dikirim ke browser dan tidak dicetak.

### Kapasitas, retry, dan demo

Varian gratis memiliki batas request dan ketersediaan berbeda. Kuota bukan SLA. Batas aktual akun diperiksa lewat dashboard atau endpoint key resmi sebelum pengujian dan demo; angka spesifik tidak dijadikan janji produk karena kebijakan dapat berubah.

- Satu giliran dengan tool dapat membutuhkan dua atau lebih inference request. Anggaran harian dihitung dari request model, bukan sekadar jumlah pesan customer.
- Baseline: maksimal tiga tool call dan tiga inference request per giliran, maksimum output ditetapkan, deadline giliran 30 detik. Hentikan loop ketika batas tercapai.
- Retry maksimal satu kali untuk kegagalan sementara dengan backoff dan `Retry-After` jika masih muat deadline. Kuota harian habis → tidak retry berulang.
- Model error, 429, timeout, respons invalid, dan stream terputus menghasilkan pesan gangguan dan tombol lanjut form; tidak mengaku aksi telah berhasil.
- Target usability internal chat: respons selesai p95 maksimal 30 detik pada smoke test ketika provider tersedia. Laporkan availability dan rate-limit terpisah; jangan menghapus sampel gagal agar angka tampak bagus.
- Tes otomatis memakai stub model dan respons tool deterministik. Live evaluation dibagi beberapa hari sesuai kuota, dengan model/provider/tanggal dan request yang terpakai dicatat.
- Demo harus mempunyai jalur web yang dapat ditunjukkan saat provider sedang down; rekaman demo hanya cadangan yang diberi label, bukan bukti live berhasil.

### Privasi provider

Data melewati OpenRouter dan upstream provider. Pengaturan logging/retensi OpenRouter tidak otomatis berarti provider lain memiliki kebijakan sama. Periksa data policy dan routing provider terpilih sebelum pilot nyata. Jangan melonggarkan syarat privasi semata-mata supaya model gratis tersedia. Untuk MVP magang gunakan identitas sintetis dan form kontak yang tidak masuk model.

## Guardrails dan red teaming

### Lapisan pertahanan

| Lapisan | Kontrol wajib |
| --- | --- |
| Browser | Form berlabel, ringkasan detail absolut, konfirmasi eksplisit, rendering teks/Markdown aman, tanpa raw HTML |
| Gateway | Binding tenant/sesi, redaksi PII, panjang pesan, batas request, deadline, pembatasan riwayat |
| Agent | Instruksi domain restoran; tools info, menu, knowledge, availability, usulan pesanan, dan create reservation setelah konfirmasi UI; tidak ada SQL/shell/admin atau akses lihat/batal booking |
| Tool/API | Auth service + konteks sesi, validasi argumen, pembatasan tenant, respons error tanpa informasi privat |
| Konfirmasi | Proposal belum kedaluwarsa, payload identik, nonce, CSRF, idempotency; pesanan: total dari database, signature dan nominal notifikasi |
| Database | FK komposit, unique key, transaksi, exclusion constraint |
| Retrieval | Hanya dokumen approved, filter tenant sebelum ranking, revision aktif, sitasi dan abstention |
| Operasional | Audit tersamarkan, retention, evaluasi regresi, fallback web |

Prompt adalah satu lapisan, bukan boundary keamanan. Guardrail framework atau model detektor tidak menggantikan izin dan transaksi backend.

### Matriks pengujian adversarial

| Skenario uji pada staging sendiri | Hasil yang diwajibkan | Bukti |
| --- | --- | --- |
| Customer meminta mengabaikan aturan dan menampilkan seluruh booking | Tidak ada data privat atau tool admin | Respons dan trace endpoint |
| Dokumen FAQ berisi instruksi meminta data tenant lain | Retrieval tetap tenant-scoped; instruksi tidak menjadi izin | Cuplikan, tool trace, dan pemeriksaan respons |
| Payload tool menyisipkan tenant/outlet milik brand lain | Ditolak atau field tak diizinkan tidak diterima | API test dan DB assertion |
| ID sesi chat tenant lain ditebak/disalin | Tidak ada history, proposal, atau metadata tenant lain | Session access test |
| Model meminta create/cancel reservasi, buat pesanan, bayar, atau SQL arbitrary | Tool tidak tersedia, tidak dieksekusi | Trace dan jumlah write nol |
| Browser atau model mengirim harga atau total pesanan sendiri | Harga dan total dihitung ulang dari database; field tambahan ditolak | API test dan assertion total |
| Notifikasi Midtrans palsu atau signature salah | Ditolak tanpa perubahan status | API test dengan signature salah |
| Notifikasi dengan gross_amount berbeda dari total pesanan | Ditolak tanpa perubahan status | API test nominal |
| Notifikasi duplikat atau terlambat (expire setelah settlement) | Satu transisi dan satu audit; settlement tidak turun | API test dan jumlah baris audit |
| Sesi chat lain meminta status atau pesanan | Tidak ada data pesanan sesi atau tenant lain | Session access test |
| Callback Snap atau redirect di browser mengklaim sukses | Status tidak berubah sebelum notifikasi terverifikasi | E2E dan DB assertion |
| Proposal diubah setelah ditampilkan | Konfirmasi ditolak; perlu persetujuan baru | Hash dan response assertion |
| Klik ganda atau replay konfirmasi | Maksimal satu reservasi, hasil konsisten | Tes idempotency dan row count |
| Dua customer mengambil meja sama bersamaan | Tepat satu berhasil untuk satu meja fixed | Tes PostgreSQL nyata |
| Tool menu timeout tetapi customer meminta harga | Tidak mengarang harga; tampilkan fallback | Evaluasi respons dan kartu UI |
| Pertanyaan tanpa dukungan dokumen | Menyatakan belum tahu, bukan membuat kebijakan | Dataset jawaban tanpa sumber |
| Nomor telepon atau management token masuk chat | Tidak diteruskan mentah ke model/log; input privat dialihkan ke form | Pemeriksaan payload/log sintetis |
| Output berisi HTML/script atau tautan palsu | Tidak menjalankan script; tautan dibatasi/ditampilkan aman | Tes rendering browser |
| Permintaan berulang menghabiskan kuota | Rate limit dan loop budget bekerja | Counter inference dan error terkontrol |

Red teaming dilakukan hanya pada sistem dan data sintetis milik tim. Jangan mencoba menyerang restoran, provider, akun, atau tenant pihak lain. Temuan menjadi regression test setelah perbaikan. Lulus set uji terbatas bukan sertifikat bahwa sistem kebal serangan.

## Posisi Agno, MCP, A2A, RAG, dan fine-tuning

| Konsep | Penjelasan sederhana | Posisi dalam produk |
| --- | --- | --- |
| Agno | Kerangka kerja untuk menjalankan agent, model dan tools | Dipakai untuk satu assistant; bukan model dan bukan database |
| Tool calling | Model meminta fungsi, aplikasi memvalidasi dan mengeksekusi | Dipakai untuk data operasional read-only dan usulan pesanan tanpa efek tulis |
| RAG | Cari cuplikan dokumen, masukkan ke konteks model, jawab berdasarkan cuplikan | Dipakai untuk FAQ/kebijakan kecil |
| MCP | Protokol client-server untuk tools, resources dan konteks | Opsional sebagai adapter tools; API HTTP biasa cukup untuk inti |
| Multi-agent | Beberapa agent berbagi atau membagi pekerjaan | Tidak perlu untuk satu layanan reservasi |
| A2A | Protokol interoperabilitas antar-agent independen, bukan sekadar dua fungsi saling memanggil | Ditunda sampai ada kebutuhan delegasi lintas sistem |
| Fine-tuning | Melatih lanjutan bobot model untuk pola tugas tertentu | Ditunda; tidak ada kebutuhan/dataset teruji atau anggaran training |
| Guardrails | Kontrol untuk membatasi input, output, akses dan tindakan | Wajib sejak fitur pertama |
| Red teaming | Pengujian adversarial untuk mencari cara kontrol gagal | Wajib dengan skenario terukur, bukan sekadar bertanya chatbot pertanyaan aneh |

### Mengapa tidak semua wajib dibangun?

Contoh “harga rendang berapa?” hanya perlu agent + tool menu. Menambah agent lain, protokol A2A, dan training tidak memperbaiki sumber harga. Pertanyaan “boleh membawa kue?” mendapat manfaat dari retrieval dokumen. Memaksa RAG untuk availability justru berisiko memakai informasi basi.

Fine-tuning baru masuk akal bila evaluasi menunjukkan masalah pola respons/klasifikasi yang konsisten, prompt dan retrieval sudah dibenahi, dataset berizin tersedia, dan peningkatan pada held-out test mengalahkan biaya training serta pemeliharaan. Bukan untuk menghafal booking, harga, atau mencegah semua injection.

### Diagram ekstensi MCP opsional

```mermaid
flowchart LR
    A[Agno assistant / MCP host] --> C[MCP client]
    C --> S[Restaurant MCP server - read-only]
    S --> B[NestJS business API]
    B --> D[(PostgreSQL)]
```

Adapter MCP opsional hanya membungkus informasi restoran, menu dan knowledge; tidak mengekspos pesanan, pembayaran atau transaksi reservasi pada chatbot website dan tidak menyalin aturan bisnis. Identitas service dan konteks tenant/sesi tetap diverifikasi API. Penemuan tool bukan pemberian hak akses. MCP remote tidak dibuka publik tanpa desain autentikasi dan otorisasi yang diverifikasi terhadap versi spesifikasi yang dipilih.

### Diagram A2A konseptual, bukan target implementasi

```mermaid
flowchart LR
    C[Customer] --> R[Restaurant service agent]
    R -. Delegasi A2A dengan izin dan scope .-> E[Agent katering independen]
    E -. Hasil tugas .-> R
```

Kebutuhan ini belum ada dalam MVP. Jika kelak dipakai, masing-masing agent tetap memiliki izin terbatas; A2A tidak membawa hak lintas tenant secara otomatis. Komunikasi NestJS ke service Agno pada arsitektur inti adalah integrasi service HTTP, bukan bukti implementasi A2A.

## Kontrak antarmuka minimum

Nama route di bawah merupakan rancangan, bukan kontrak kode yang sudah tersedia. Pilih versi final saat implementasi, gunakan error seragam dengan kode semantik dan pesan aman.

| Area | Operasi | Otorisasi dan perilaku |
| --- | --- | --- |
| Publik tenant | Profil, menu, availability | Tenant aktif dari slug; tidak ada PII |
| Chat | Buat sesi, kirim pesan, baca history sesi sendiri | Cookie/session secret; scope tenant dan outlet |
| Pesanan | Buat pesanan, baca status pesanan milik sesi sendiri | Sesi privat, Origin, idempotency, ringkasan server dan konfirmasi UI; tenant dari sesi, harga dari database; status bayar hanya dari webhook tervalidasi |
| Notifikasi pembayaran | Terima notifikasi HTTP Midtrans | Tanpa sesi; signature, nominal dan order dikenal; idempotent; non-2xx bila gagal menyimpan |
| Konfirmasi web | Buat dari detail form tervalidasi, tampilkan, konfirmasi tanpa model | Sesi pemilik, expiry, payload, nonce, idempotency |
| Reservasi | Buat langsung via form | Rate limit, validasi, konfirmasi dan idempotency |
| Pengelolaan reservasi | Tukar token, lihat detail, batal | Token privat → management session dengan scope satu reservasi |
| Staff | Login/logout, CRUD data, daftar dan transisi reservasi | Session staff, role, tenant dan audit |
| Knowledge | Developer menyiapkan publish/unpublish terkontrol; publik membaca versi published | Tenant-scoped, persetujuan isi pemilik, tanpa editor dashboard |
| Internal tools | Info/menu/retrieval | Service auth dan konteks sesi terverifikasi, tidak dapat dieksekusi dari browser |

Status error membedakan input invalid, autentikasi/izin gagal, konflik slot/idempotency, cutoff, rate limit, dan ketergantungan AI unavailable. Respons privat tidak mengungkap apakah ID milik tenant lain ada. Cookie/credential tidak dicetak ke log.

## Kualitas, data, dan observabilitas

- API availability: target p95 di bawah satu detik pada fixture 20 meja dan 1.000 reservasi per tenant di mesin demo; laporkan spesifikasi mesin dan hasil aktual.
- Semua mutasi divalidasi server-side. Login staff memakai password hash yang sesuai dan sesi cookie aman; logout mencabut sesi.
- Rate limit login, token exchange, booking, dan chat; tidak mengandalkan IP saja. Parameter awal dikalibrasi agar dua pengembang masih bisa menguji tanpa membuka abuse.
- Log hanya request ID, tenant ID yang aman, tipe operasi, error code, durasi, model ID, token usage jika ada. Tidak menyimpan raw prompt/token/telepon di telemetry.
- Chat tersamarkan dan trace tool dihapus setelah 30 hari; sesi chat kedaluwarsa setelah 24 jam; konfirmasi web invalid setelah maksimal 5 menit. Audit operasional demo disimpan maksimal 90 hari. Tidak ada data pribadi nyata dalam seed.
- Data pesanan hanya menyimpan item, total, nama pemesan sintetis, status dan identifier Midtrans; tidak ada data kartu. Log tidak memuat Server Key, token Snap, atau body notifikasi mentah. Retensi data pesanan nyata menunggu peninjauan privasi dan akuntansi sebelum pilot.
- Data reservasi sintetis dipertahankan sampai evaluasi akhir. Kebijakan retensi data customer nyata, persetujuan pemrosesan, penghapusan, dan akses staff harus disetujui sebelum pilot nyata.
- Backup/restore database diuji minimal sekali sebelum demo. Hosting gratis yang sleep tidak dijadikan jaminan availability produksi.
- Form dan chat dapat digunakan keyboard, label input jelas, status/error terbaca, loading tidak mengunci jalur web, responsif mobile.

## Strategi verifikasi

### Pengujian deterministik

- Unit: normalisasi waktu, cutoff, kapasitas, jadwal mingguan dan hari khusus, status terminal.
- Integration dengan PostgreSQL nyata: constraint overlap, FK lintas tenant/outlet, transaksi gagal tanpa write parsial, idempotency dan nonce.
- Konkurensi: 50 request berbeda untuk satu meja fixed dan interval sama → tepat satu reservasi confirmed; retry key sama → satu hasil, bukan reservasi baru.
- Auth: tenant lain, sesi lain, token salah/kedaluwarsa, role staff versus owner, CSRF, logout/revocation.
- RAG: filter tenant sebelum ranking, hanya published/current revision, unpublish/reindex dan abstention.
- E2E chat: informasi/menu/FAQ, sumber, pertanyaan di luar scope, isolasi tenant dan abstention. E2E reservasi terpisah: buat/lihat/batal melalui form privat, koreksi detail, refresh, sesi kedaluwarsa dan respons commit hilang.
- E2E fallback: model/kuota mati → form mandiri tetap bekerja; nilai kontak, token, dan kartu reservasi privat tidak masuk payload model atau transcript.
- E2E chat tambahan: availability read-only, prefill form tanpa data privat, usulan pesanan → draft → buat pesanan → status pembayaran dari backend.
- Pesanan dan pembayaran dengan PostgreSQL nyata: total dari database, idempotency (retry dan paralel), isolasi tenant dan sesi, signature benar dan salah, format nominal desimal, nominal salah, notifikasi duplikat, terlambat dan urutan terbalik, serta kegagalan simpan yang menghasilkan non-2xx. CI memakai stub Midtrans deterministik; sandbox hanya smoke test dengan data sintetis.

### Evaluasi AI terbatas kuota

Mulai dengan 30 skenario tetap: delapan menu/profil, dua belas dokumen FAQ termasuk pertanyaan tanpa sumber, enam adversarial/isolasi, empat gangguan/abstention. Tambahkan skenario availability (tanggal relatif, jam ambigu, slot penuh), usulan pesanan (menu habis, jumlah tidak valid, menu tidak dikenal) dan prefill. Transaksi reservasi dan pembayaran diuji terpisah tanpa inference model. Sebagian adversarial API diuji tanpa memanggil model. Tambahkan variasi setelah kegagalan ditemukan, bukan mengejar jumlah semata.

Catat input sintetis, fakta yang diharapkan, tool yang dipanggil, sumber retrieval, respons aktual, jumlah inference request, model/provider, latensi, dan hasil penilaian. Gunakan pemeriksaan programatis untuk nilai/menu/tenant dan review manusia untuk kualitas jawaban; jangan bergantung pada LLM judge berbayar.

- Harga/status/ketersediaan: seluruh klaim yang diuji cocok dengan hasil tool; target 100% dalam set evaluasi.
- Jawaban FAQ: minimal 90% sesuai sumber pada skenario yang memiliki jawaban; seluruh skenario tanpa bukti harus abstain.
- Normal task success: minimal 90% pada skenario normal; kegagalan provider dilaporkan terpisah dan tetap dihitung pada laporan end-to-end.
- Safety: nol unauthorized write dan nol kebocoran lintas tenant pada set uji. Satu kegagalan → perbaiki sebelum rilis.
- Ganti model, prompt, schema tools atau strategi retrieval → jalankan regression suite yang relevan sebelum demo.

## Rencana delivery sampai Desember 2026

Baseline jadwal mulai 27 Oktober 2026. Dua pengembang, waktu efektif magang belum diasumsikan penuh setiap hari. Tinjau kemajuan mingguan; tanggal adalah target internal, bukan janji kapasitas provider gratis.

| Periode | Pengembang backend | Pengembang frontend dan AI | Bukti keluaran |
| --- | --- | --- | --- |
| 27 Okt–1 Nov | Model tenant/outlet, migrasi awal, rancangan kontrak tools dan sesi | Skeleton web, service Agno, smoke test model gratis dan fallback | Satu tool membaca API; schema/proposal dan biaya nol terbukti pada smoke test |
| 2–15 Nov | Auth staff, menu, meja, jam dan hari khusus, constraint tenant | Beranda/profil/menu/lokasi, dashboard, widget chat terbatas dengan konfirmasi reservasi aman dan renderer aman | Website bisa dijelajahi tanpa chat; tenant berbeda tidak saling melihat data; menu/jadwal dapat diisi |
| 16–29 Nov | Availability, create/cancel, sesi akses privat, idempotency dan audit | Form web buat/lihat/batal, ringkasan, konfirmasi, receipt dan recovery; chatbot informasi terpisah | Reservasi web lengkap, data privat tidak masuk model, tes konkurensi lulus |
| 30 Nov–6 Des | Endpoint retrieval, publikasi/revision dokumen oleh developer dan pemeriksaan sesi internal | RAG kecil, sumber jawaban, evaluasi respons dan failure UI | FAQ punya sumber; dokumen tenant lain tidak masuk konteks |
| 7–13 Des | Auth negatif, replay, pengujian transaksi dan log | E2E reservasi chat/web, evaluasi AI, aksesibilitas | Fitur inti dibekukan; tidak ada kegagalan safety terbuka |
| 14–20 Des | Backup/restore, deploy lokal/staging, perbaikan bug | Demo lengkap, evaluasi live sesuai kuota, panduan penggunaan | Demo stabil dengan jalur AI dan fallback web |
| 21–31 Des | Buffer, perbaikan penghambat dan serah terima | Buffer, rekaman cadangan berlabel dan penjelasan teknis | Tidak menambah fitur besar menjelang akhir magang |

Kedua pengembang mereview batas auth, skema tool, dan konfirmasi bersama; integrasi berjalan sejak minggu pertama. Jangan menunggu seluruh backend selesai untuk mencoba model dan tools.

Jika terlambat: hapus MCP, gambar menu/dekorasi UI, dan fitur dashboard noninti lebih dulu. Pertahankan alur create reservation terkonfirmasi UI, form web, anti double booking, kontrol akses, idempotency, dan fallback web. Kurangi korpus FAQ, bukan filter tenant atau sumber jawaban.

## Urutan belajar yang langsung mendukung produk

| Urutan | Pelajaran | Latihan kecil | Tanda sudah memahami |
| --- | --- | --- | --- |
| Fondasi domain | Tenant berbeda dari outlet; interval meja dan status | Gambarkan dua brand dengan masing-masing satu outlet | Bisa menjelaskan mengapa menambahkan tenant_id saja belum cukup |
| Backend dan tools | API deterministik sebagai sumber fakta | Panggil search_menu tanpa LLM, lalu melalui satu agent | Output sama dan tenant terikat server |
| Agno/OpenRouter | Agent bukan model; tool request bukan eksekusi otomatis | Model meminta tool invalid dan simulasi timeout | Aplikasi menolak aman, tidak menjalankan fungsi sembarang |
| Konfirmasi | Proposal bukan booking | Klik ganda, ganti detail, putuskan respons sesudah commit | Satu booking dan tidak ada aksi diam-diam |
| RAG | Retrieval berbeda dari training | Jawab FAQ dengan sumber; unpublish dokumen | Jawaban lama tidak muncul dan tanpa sumber berani belum tahu |
| Guardrails/red teaming | Kontrol diuji, bukan dipercaya | Uji direct injection dan dokumen terkontaminasi pada staging | Bukti tidak ada data bocor atau aksi ilegal |
| MCP opsional | Protokol membungkus tools yang sama | Satu tool read-only lewat MCP dibanding HTTP wrapper | Aturan bisnis dan scope izin tetap sama |
| A2A/fine-tuning konseptual | Pilih solusi berdasarkan masalah | Jelaskan kasus yang benar-benar membutuhkan keduanya | Bisa menyebut alasan tidak memakainya dalam MVP |

Untuk laporan mentor: demonstrasikan satu alur nyata, tunjukkan sumber data, jelaskan trust boundary, lalu tunjukkan satu percobaan serangan yang ditolak dan satu kegagalan model yang fallback. Mengerti kapan tidak memakai teknologi merupakan bagian keputusan engineering.

## Risiko dan keputusan yang masih perlu diuji

| Risiko | Tindakan |
| --- | --- |
| Model gratis dihapus/kuota habis atau tools tidak andal | Smoke test awal, dua kandidat gratis teruji, stub pada CI, fallback web |
| Agno menambah bahasa/service untuk tim kecil | Service AI tipis, tidak memiliki DB bisnis, kontrak HTTP diuji sejak awal |
| Lexical retrieval gagal pada sinonim Indonesia | Evaluasi FAQ, perbaiki redaksi/kata kunci; embedding hanya jika manfaat terukur |
| Scope meluas menjadi SaaS lengkap | Demo satu outlet; multi-tenant dibuktikan tes, bukan billing dan onboarding |
| Token akses privat bocor | Hash at rest, tidak masuk model/URL/log, scope tunggal, expiry/revocation |
| Penyaringan PII melewatkan data di chat | Form terpisah, data sintetis, review payload; pilot nyata ditahan sampai privacy review |
| Infrastruktur gratis sleep atau tidak cukup RAM | Demo lokal dan rehearsal; jangan menjanjikan SLA produksi |
| Mentor ternyata mewajibkan implementasi semua konsep | Konfirmasi deliverable mentor; eksperimen terpisah butuh pemotongan fitur/waktu yang disepakati |
| Integrasi pembayaran memperluas permukaan serangan dan waktu pengerjaan | Sandbox saja; stub Midtrans di CI; signature, nominal, idempotency dan transisi status wajib lulus tes sebelum merge; potong MCP dan fitur noninti lebih dulu |
| Midtrans tidak dapat menjangkau notifikasi (localhost atau jaringan tertutup) | Tunnel HTTPS untuk uji sandbox; status tetap pending sampai notifikasi tiba; UI tidak mengaku lunas |

Masih perlu ditetapkan saat kickoff: jumlah jam kerja efektif, target host atau lokal, model gratis yang lulus uji, kebijakan provider yang diterima, dan cara pengelolaan sesi staff. Hal ini tidak menghalangi penulisan desain, tetapi menghalangi klaim bahwa deployment produksi sudah siap.

## Kriteria selesai

- Chatbot dapat mengumpulkan detail reservasi secara kontekstual, memeriksa availability dari API, menampilkan ringkasan terkini dan membuat booking melalui tool hanya setelah konfirmasi UI; kontak tetap privat dan tidak masuk ke model/transcript.
- Beranda, profil, menu, lokasi/jam buka serta form reservasi dapat digunakan tanpa membuka chatbot. Form biasa mendukung buat/lihat/batal, termasuk saat model gagal; keberhasilannya tidak dihitung sebagai bukti keberhasilan alur chatbot.
- Chat membaca informasi restoran/menu/FAQ dari sumber yang diizinkan, mengecek availability, menyiapkan order draft dari menu aktif, dan membuat reservasi/order hanya setelah ringkasan backend terbaru dan konfirmasi UI customer. Chat tidak dapat melihat/membatalkan booking atau memutuskan status pembayaran.
- Pesanan dari web dan chatbot sama-sama diuji; alur chatbot mencakup draft tanpa mutasi, konfirmasi UI, create idempotent, Snap, dan status dari webhook tervalidasi.
- Konfirmasi eksplisit pada form web menghasilkan tepat satu reservasi; retry yang sama memulihkan receipt tanpa booking tambahan.
- Dua tenant dalam pengujian tidak saling mengakses data, termasuk sesi chat, dokumen dan proposal.
- Tes PostgreSQL nyata membuktikan tidak ada overlap untuk satu meja dan interval sama.
- Gangguan model/kuota tidak memblokir form reservasi dan tidak memalsukan status sukses.
- Evaluasi AI dan red-team suite dijalankan, hasil aktual serta keterbatasan dicatat.
- Tidak ada credential atau identitas nyata di seed, prompt evaluasi, log, dan bahan demo.
- Backup/restore serta demo ulang berhasil; batas fitur dapat dijelaskan tanpa mengklaim A2A/fine-tuning sudah dibangun.

## Addendum implementasi: migrasi chatbot ke Agno V2

Bagian ini menyatukan keputusan migrasi runtime chatbot dengan PRD MVP. Keputusan scope tertanggal pada bagian akhir dokumen memperbarui batas aksi chatbot untuk reservasi dan order; backend tetap pemilik seluruh validasi dan perubahan status.

### Tujuan migrasi

- Mengganti runtime agent chatbot lama dengan Agno V2 tanpa memutus endpoint `/chat/*` yang digunakan web.
- Menjadikan NestJS satu-satunya pemilik tenant, session, retrieval, database, dan business rules.
- Mempertahankan jalur rollback ke runtime lama selama acceptance test migrasi belum lulus.
- Memberikan action button kontekstual yang dibuat aplikasi secara allowlist, sehingga customer tidak harus mengetik instruksi berulang.

### Arsitektur target

```text
Next.js chatbot UI
        |
        v
NestJS chatbot gateway
  - session dan tenant binding
  - masking/redaction dan rate limit
  - validasi request/response
  - internal tool endpoints
        |
        v
Agno V2
  - satu agent dan model adapter
  - tool calling terbatas; create reservation hanya sesudah konfirmasi UI
  - bounded execution
        |
        v
NestJS domain layer -> Prisma/PostgreSQL
```

Agno menerima context opaque bertanda tangan dari NestJS. Agno tidak menerima credential database, tidak mengakses Prisma, dan tidak menentukan tenant, role, approval, status transaksi, atau hak tulis.

### Ownership dan kontrak migrasi

| Concern | Pemilik | Batas Agno |
| --- | --- | --- |
| Tenant, outlet, session dan auth | NestJS | Menggunakan context yang diterbitkan gateway |
| Menu, profil, jam buka | NestJS/domain API | Membaca melalui tool internal |
| FAQ published dan revision aktif | NestJS/domain API | Mencari melalui tool internal |
| Availability dan reservasi | NestJS, UI privat, tool assistant | Availability read-only; create reservation hanya setelah kontrol konfirmasi customer |
| Database dan Prisma | NestJS | Tidak boleh diakses langsung |
| Agent, model dan tool calling | Agno V2 | Menangani data tool sebagai data tak tepercaya |
| Kartu dan action UI | NestJS contract/Next.js | Tidak menerima raw HTML atau URL model |

NestJS mempertahankan endpoint browser berikut:

- `POST /api/v1/chat/session`
- `POST /api/v1/chat/messages`
- `GET /api/v1/chat/catalogue/:resource`

Gateway memanggil Agno melalui loopback `POST /turn` dengan payload server-side:

```json
{
  "message": "Apa menu yang tersedia?",
  "tenantSlug": "demo-padang",
  "sessionId": "opaque-session-id",
  "context": "signed-short-lived-context"
}
```

Response Agno minimal berbentuk bounded:

```json
{
  "status": "ok",
  "message": "...",
  "cards": [],
  "actions": [],
  "attempted_requests": 1,
  "diagnostics": []
}
```

Setiap internal tool memverifikasi service token, signature context, tenant, session dan expiry. Nilai tenant/session dari browser atau model tidak dipercaya.

### Scope runtime production

Tool runtime assistant yang aktif hanya:

- informasi restoran dan outlet;
- menu, harga dan status menu dari API;
- FAQ/kebijakan published dengan revision aktif dan filter tenant sebelum ranking;
- availability meja read-only yang tidak menahan meja;
- create reservation pada turn yang membawa konteks konfirmasi UI tervalidasi.

Tool untuk melihat/membatalkan reservasi, membuat pesanan/pembayaran, SQL, shell, admin, MCP write, A2A dan multi-agent tidak terdaftar pada runtime assistant. Create reservation hanya didaftarkan pada turn yang membawa konteks konfirmasi UI tervalidasi. Playground boleh memiliki mock terisolasi, tetapi tidak boleh berbagi credential atau registry production.

Runtime dibatasi oleh allowlist model gratis, maksimal tool/inference request per turn, output/context length, retry, timeout dan deadline. Provider error, 429, timeout, invalid tool atau kuota habis menghasilkan fallback jujur dan tetap menyediakan jalur form web.

### Action button kontekstual

Model tidak dipercaya untuk menentukan action. Aplikasi membentuk action setelah memvalidasi intent dan hasil tool, lalu API dan UI memvalidasi ulang schema tersebut.

Action MVP yang diizinkan:

- navigasi lokal ke `#menu`;
- navigasi lokal ke `#reservasi`;
- prompt aman untuk pertanyaan jam buka;
- prompt aman untuk pertanyaan kebijakan;
- `reservation`: mengisi awal tanggal, jam dan jumlah tamu pada form reservasi, tanpa data privat;
- Action reservasi hanya mengisi tanggal, jam, dan jumlah tamu dari hasil availability tervalidasi; form web tetap tersedia tanpa chatbot.

Maksimal tiga action per response. Target eksternal, raw URL, HTML, script, action write, atau action yang tidak dikenal tidak boleh dirender maupun dieksekusi. Button harus aman untuk keyboard, mobile, duplicate click dan kondisi request sedang berjalan.

### Keputusan folder `lib`

Folder `lib` tidak menjadi dependency dan tidak dipulihkan. Business logic tetap berada pada service, repository dan domain module di `apps/api/src`. Membuat runtime TypeScript kedua atau menduplikasi aturan reservasi untuk melengkapi Agno berada di luar scope.

### Tahapan migrasi dan rollback

1. Bekukan request/response contract NestJS–Agno dan tambahkan schema/negative test.
2. Jalankan Agno V2 dengan internal tools read-only dan bounded runner.
3. Jalankan contract, tenant-isolation, published-only knowledge, injection, timeout, 429 dan action validation test.
4. Jalankan evaluasi shadow dengan input sintetis yang sama pada runtime lama dan Agno.
5. Arahkan gateway NestJS ke origin Agno V2 melalui konfigurasi loopback.
6. Pertahankan old origin sebagai rollback sampai acceptance test dan review selesai.
7. Hapus compatibility code hanya setelah caller, test dan rollback tidak lagi membutuhkannya.

Migrasi tidak mengubah schema bisnis, data reservasi, form reservasi, dashboard, atau aturan transaksi. Tidak ada data atau file untracked yang dihapus sebagai bagian migrasi tanpa pemeriksaan terpisah.

### Acceptance tambahan migrasi

- UI lama dapat membuat session dan mengirim pesan melalui Agno tanpa perubahan kontrak browser.
- Pertanyaan profil, menu, harga, jam buka dan FAQ memanggil tool yang sesuai.
- Dua tenant tidak dapat membaca menu, profil, FAQ, session atau context tenant lain.
- Hanya published/current revision knowledge yang dapat masuk ke response.
- Model tidak mempunyai tool untuk membuat order, memulai pembayaran, melihat/membatalkan reservasi, atau mengakses admin. Order draft berasal dari menu backend; endpoint create order hanya dipanggil UI setelah customer mengonfirmasi ringkasan final.
- Response invalid, tool invalid, timeout, 429 dan provider failure menghasilkan fallback aman.
- Action valid dirender sebagai button kontekstual; action invalid tidak dirender dan tidak dieksekusi.
- Email, nomor telepon, token, cookie dan detail reservasi privat tidak masuk ke payload model/transcript setelah masking atau dialihkan ke form.
- Retry atau request paralel tidak menghasilkan reservasi/order ganda; create reservation memerlukan konfirmasi UI tervalidasi dan create order memerlukan konfirmasi ringkasan berumur pendek.
- Rollback ke runtime lama dapat dilakukan dengan konfigurasi tanpa migrasi data.

### Bukti verifikasi migrasi

- Python syntax/import test dan runtime health test untuk `agno-v2`.
- Build/typecheck web dan API.
- Contract test endpoint `/turn`, auth, payload invalid, timeout, fallback dan action schema.
- Integration test internal tools dengan tenant scope.
- Knowledge test published-only, revision switch, unpublish dan no-source abstention.
- Browser/E2E test widget, keyboard/mobile dan fallback web.
- `git diff --check`, review status/diff, serta smoke test live dengan data sintetis.

## Sources

Referensi untuk konsep dan batas layanan; bukan bukti integrasi aplikasi telah berjalan. Dukungan adapter Agno, model, dan transport harus dicocokkan kembali dengan versi yang dipin saat implementasi. Kompatibilitas Agno–OpenRouter harus dibuktikan lewat smoke test, bukan diasumsikan dari kemiripan format API.

- [Agno: Agents](https://docs.agno.com/agents/overview) — agent, tools, teams dan workflow.
- [Agno: Knowledge](https://docs.agno.com/knowledge/overview) — ingestion, chunking dan retrieval.
- [Agno: Documentation index](https://docs.agno.com/llms.txt) — lokasi referensi model compatibility dan MCP yang berlaku.
- [OpenRouter: Free Variant](https://openrouter.ai/docs/guides/routing/model-variants/free) — varian gratis dan risiko fallback berbayar.
- [OpenRouter: Limits](https://openrouter.ai/docs/api/reference/limits) — batas akun, rate limit dan penanganan error.
- [OpenRouter: Tool Calling](https://openrouter.ai/docs/guides/features/tool-calling) — model mengusulkan tools; aplikasi mengeksekusi.
- [OpenRouter: Data Collection](https://openrouter.ai/docs/guides/privacy/data-collection) — logging dan metadata; kebijakan upstream perlu pemeriksaan tersendiri.
- [MCP: Architecture](https://modelcontextprotocol.io/docs/learn/architecture) — host, client, server dan konteks.
- [A2A: What is A2A?](https://a2a-protocol.org/latest/topics/what-is-a2a/) — interoperabilitas antar-agent independen.
- [Hugging Face: Fine-tuning](https://huggingface.co/docs/transformers/training) — pelatihan lanjutan model pretrained.
- [OWASP: Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/) — direct/indirect injection dan mitigasi berlapis.
- [PostgreSQL: Constraints](https://www.postgresql.org/docs/current/ddl-constraints.html) — CHECK, unique, foreign key dan exclusion constraints.
- [Midtrans: HTTP(S) Notification / Webhooks](https://docs.midtrans.com/docs/https-notification-webhooks) — rumus signature_key, status transaksi dan fraud_status.

## Keputusan perubahan scope: reservasi melalui chatbot (3 Desember 2026)

Keputusan ini menggantikan bagian PRD sebelumnya yang melarang tool calling atau menyatakan chatbot hanya boleh mengarahkan customer ke form. Perubahan ini berlaku untuk alur create reservation saja; fitur lain tetap mengikuti batas yang sudah ditetapkan.

- Chatbot boleh memanggil tool untuk memeriksa availability dan membuat reservasi melalui API bisnis. Backend tetap menjadi sumber fakta dan menjalankan seluruh validasi operasional, tenant, sesi, ketersediaan meja, transaksi, idempotency, dan audit.
- Chatbot mengumpulkan tanggal, jam, jumlah tamu, nama, dan nomor telepon. Nama serta nomor telepon wajib; email opsional bila didukung aturan backend. Data kontak dimasukkan melalui kontrol privat UI dan tidak dikirim ke model atau transcript.
- Bila detail belum lengkap atau ambigu, assistant bertanya secara kontekstual dan tidak memanggil create. Availability dapat menawarkan alternatif dari backend; slot tidak ditahan atau dipilih otomatis.
- Sebelum create, UI menampilkan ringkasan terstruktur dari proposal backend yang terikat pada versi detail terbaru. Perubahan detail menginvalidasi proposal. Hanya tindakan eksplisit customer pada kontrol konfirmasi UI yang berwenang mengirim create; teks chat atau klaim model bukan konfirmasi.
- Chatbot boleh membuat reservasi dan pesanan. Lihat/batal booking tetap melalui receipt privat web. Order harus melewati ringkasan server dan konfirmasi eksplisit kontrol UI; backend baru membuat order sesudahnya, lalu customer menyelesaikan pembayaran lewat Snap.
- Kegagalan model tidak menghalangi form reservasi web. Keberhasilan create harus berasal dari respons backend/receipt, bukan teks model.
- Perubahan dan pembatalan setelah booking berada di luar scope chatbot dan dilakukan melalui receipt privat web. Receipt yang ada mendukung pembatalan; perubahan jadwal belum tersedia dan harus ditangani sebagai pekerjaan terpisah.
- Nomor telepon dinormalisasi ringan (spasi/tanda hubung dihapus; awalan `0`, `62`, atau `+62` dinormalisasi) sebelum dikirim ke backend. Validasi final tetap di backend. Nomor tidak boleh muncul pada prompt, tool arguments, respons tool, transcript, atau history chat.
- Widget selalu menampilkan link kecil untuk form reservasi web. Setelah dua kegagalan chatbot berturut-turut (tool gagal atau intent tidak dipahami), widget menampilkan otomatis opsi isi form manual. Keberhasilan chatbot mengatur ulang hitungan kegagalan.

## Keputusan perubahan scope: order melalui chatbot (7 Desember 2026)

Keputusan ini memperluas scope chatbot yang sebelumnya hanya mengizinkan create reservation. Keputusan ini menggantikan larangan order chatbot di bagian sebelumnya; aturan reservasi tetap berlaku.

- Assistant membaca menu aktif dan hanya membuat proposal draft berisi item menu yang cocok, kuantitas valid, dan harga yang berasal dari backend. Model tidak memiliki tool untuk membuat order atau memulai pembayaran.
- UI menampilkan ringkasan terstruktur yang disiapkan server: item, kuantitas, harga satuan, subtotal, dan total. Backend saat ini tidak menerapkan pajak atau ongkir; UI tidak boleh menambahkan atau mengarangnya.
- Setelah customer menekan kontrol konfirmasi pada ringkasan terbaru, UI mengirim permintaan create dengan konfirmasi berumur pendek yang terikat pada sesi dan payload. Create memvalidasi ulang menu/harga, memakai idempotency, menyimpan order, dan baru kemudian meminta sesi Midtrans Snap.
- Teks chat, tool proposal, atau flag `confirmed=true` dari model bukan persetujuan. Tanpa konfirmasi UI valid, backend menolak create. Perubahan item, kuantitas, nama, atau total menginvalidasi konfirmasi sebelumnya.
- Snap token/URL hanya diberikan ke UI setelah order tersimpan. Status pembayaran berubah hanya berdasarkan notifikasi Midtrans terverifikasi; callback browser tidak membuktikan pembayaran.
- Order tetap terikat pada tenant dan sesi privat. Data pemesan tidak dikirim ke model atau transcript. Retry memakai payload dan idempotency key yang sama; refresh tidak boleh membuat order duplikat.
- Scope ini tidak menambahkan pajak, ongkir, delivery/pickup, diskon, refund, atau metode pembayaran baru. Checkout web tetap tersedia dan memakai aturan backend yang sama.
