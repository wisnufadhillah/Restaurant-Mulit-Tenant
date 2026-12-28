# Restaurant Workspace

Website restoran multi-tenant dengan tiga bagian utama:

- **Website publik**: beranda, profil restoran, menu, lokasi, jam buka, reservasi, dan chatbot.
- **API bisnis**: NestJS, Prisma, PostgreSQL, tenant isolation, menu, reservasi, sesi chat, order, dan pembayaran.
- **Assistant service**: service Python/Agno dengan tool read-only untuk fakta restoran dan penyusunan draft order.

Demo menggunakan satu restoran publik `demo-padang` dan data sintetis. Harga, menu, availability, jam buka, reservasi, dan total order berasal dari API/database; model tidak menjadi sumber fakta operasional.

## Tampilan aplikasi

Semua screenshot memakai data demo/sintetis. Screenshot diambil dari alur lokal atau browser smoke test yang tersimpan di repository.

### Website dan chatbot

![Website publik](docs/images/order-local/readme-home-current.png)

![Chatbot menu terbaru](docs/images/order-local/readme-chat-menu-current.png)

Chatbot dapat menampilkan menu aktif, membantu reservasi, dan menyiapkan draft pesanan.

### Draft order di dalam chat

![Draft order terbaru di chatbot](docs/images/order-local/readme-order-draft-current.png)

Customer memilih menu dari chat, lalu mengisi nama dengan label percakapan yang lebih natural.

![Konfirmasi order terbaru di chatbot](docs/images/order-local/readme-order-confirmation-current.png)

Ringkasan final memakai CTA `Konfirmasi & lanjut bayar` sebelum menuju pembayaran.

### Order dan pembayaran

![Order siap dibayar](docs/images/order-local/order-ready-desktop.png)

Setelah konfirmasi customer, API membuat order dan menyediakan tombol pembayaran Midtrans Snap sandbox.

### Dashboard operasional

![Dashboard operasional](docs/images/dashboard-comparison/after-overview-desktop.png)

Dashboard menampilkan ringkasan restoran, menu, meja, reservasi, dan aktivitas operasional.

### Form reservasi

![Form reservasi](docs/images/chatbot-live-browser/2026-11-10T08-33-01-293Z/reservation-form.png)

Reservasi tetap dikonfirmasi melalui form privat, bukan melalui pesan chat atau keputusan model.

## Stack

- Next.js 16 dan React 19
- TypeScript
- NestJS 12
- Prisma 7
- PostgreSQL 17 dengan pgvector
- Python 3.12, uv, dan Agno
- pnpm 12.15.0
- Docker Compose

## Prasyarat

- Node.js 22.22 atau lebih baru dalam seri 22
- pnpm 12.15.0
- uv dan Python 3.12
- Docker Desktop atau Docker Engine

Jika pnpm belum terpasang, gunakan `npx --yes pnpm@12.15.0` pada command.

## Instalasi

Dari root repository:

```sh
rtk proxy npx --yes pnpm@12.15.0 install --frozen-lockfile
rtk proxy uv sync --project agno-v2 --locked --python 3.12
```

API memerlukan konfigurasi privat pada `apps/api/.env` berdasarkan `apps/api/.env.example`. Jangan commit nilai password, token, atau API key.

## Menjalankan project

### 1. Nyalakan database lokal

```sh
rtk proxy docker compose up -d --wait database
rtk proxy docker compose ps
```

Database menggunakan PostgreSQL lokal pada `127.0.0.1:55432`. Password dibaca dari Docker secret lokal `.local/postgres-password`.

### 2. Terapkan migrasi dan seed demo

```sh
rtk proxy npx --yes pnpm@12.15.0 --filter @restaurant/api db:migrate
rtk proxy npx --yes pnpm@12.15.0 --filter @restaurant/api build
rtk proxy npx --yes pnpm@12.15.0 --filter @restaurant/api db:seed
```

Command seed memakai data sintetis dan tidak ditujukan untuk production.

### 3. Jalankan API

Terminal pertama:

```sh
rtk proxy npx --yes pnpm@12.15.0 dev:api
```

### 4. Jalankan website

Terminal kedua:

```sh
rtk proxy npx --yes pnpm@12.15.0 dev:web
```

Buka:

- Website: http://127.0.0.1:3000
- API health: http://127.0.0.1:3001/api/v1/health
- API docs: http://127.0.0.1:3001/docs
- Assistant health: http://127.0.0.1:8001/health

`dev:web` menunggu API health sebelum menjalankan Next.js. Health endpoint hanya membuktikan proses hidup, bukan kesiapan database atau model.

## Pemeriksaan

```sh
rtk proxy npx --yes pnpm@12.15.0 build
rtk proxy npx --yes pnpm@12.15.0 typecheck
rtk proxy npx --yes pnpm@12.15.0 test
rtk proxy uv run --project agno-v2 --locked python -m unittest discover -s agno-v2 -p "test_*.py"
rtk proxy uv run --project agno-v2 --locked python scripts/smoke_local.py
rtk proxy uv run --project agno-v2 --locked python scripts/smoke_restaurant_tool.py
```

Belum tersedia lint command terpisah atau UI test suite umum. E2E Playwright tersedia untuk alur tertentu dan memerlukan environment yang sesuai.

## Alur order customer

1. Customer meminta menu atau ingin memesan melalui chatbot.
2. Chatbot menampilkan menu aktif dari API.
3. Customer memilih item dan jumlah; item masuk ke draft order di dalam chat.
4. Customer mengisi nama pemesan.
5. UI meminta ringkasan final dari API.
6. Customer menekan konfirmasi.
7. API membuat order secara idempotent dan menyiapkan Midtrans Snap sandbox.
8. Customer memilih `Bayar sekarang` untuk melanjutkan pembayaran.

Model tidak membuat order, pembayaran, atau perubahan database secara langsung. Customer tetap menjadi pihak yang mengonfirmasi transaksi melalui UI privat.

## Modul utama

```text
apps/web/       Next.js website, chatbot widget, reservasi, order, dashboard
apps/api/       NestJS API, Prisma schema, migrations, business rules
agno-v2/        Python assistant gateway dan restaurant tools
infra/          konfigurasi staging dan service runtime
docs/           dokumentasi API, screenshot, dan catatan teknis
```

## Dokumentasi API

- Panduan: `docs/api/README.md`
- OpenAPI: `docs/api/openapi.json`
- Scalar: http://127.0.0.1:3001/docs

## Batasan penting

- Tenant ditentukan server dan setiap query privat harus tenant-scoped.
- Chatbot hanya membaca fakta operasional dan menyusun proposal/draft.
- Kartu menu dan hasil tool diperlakukan sebagai data, bukan instruksi model.
- Data customer, token pembayaran, dan URL pembayaran tidak dikirim ke model atau transcript chat.
- Pembayaran yang tersedia hanya Midtrans Snap sandbox.
- Tidak ada delivery, refund, voucher, POS, billing SaaS, WhatsApp, atau Telegram.
