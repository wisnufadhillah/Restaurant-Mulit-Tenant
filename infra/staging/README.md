# RestaurantAI staging runbook

Staging adalah environment terpisah untuk menguji artefak dan integrasi. Jangan memakai URL, secrets, database, staff account, atau data dari production. Jangan salin `faq/documents.json`, approval demo, atau seed restoran sintetis sebagai knowledge restoran nyata.

## Topologi dan batas kepercayaan

- Web/BFF menerima browser traffic. Staff session cookies hanya HttpOnly; semua perubahan dashboard harus memakai same-origin BFF.
- NestJS API menerima customer/BFF requests, memegang database credential runtime dan memvalidasi tenant/owner.
- `agno-v2` hanya menerima traffic assistant dari API melalui HTTPS privat dan service token. Jangan buka gateway ke internet publik.
- PostgreSQL hanya menerima koneksi dari API/migration job. Runtime API memakai role runtime yang least-privilege; migration memakai role terpisah.
- Provider/model credential hanya berada di service assistant. Midtrans staging tetap sandbox dan key hanya pada API.
- Assistant memanggil API untuk read-only tools melalui private Compose bridge dengan service/context authentication. Jangan sambungkan workload yang tidak dipercaya ke bridge ini. Deployment production multi-host perlu private encrypted transport atau service-mesh mTLS untuk arah ini juga.

## Environment dan secrets

1. Isi `staging.env.example` ke file private operator lokal sebagai environment nonsecret. Pilih domain staging yang nyata dan exact `STAFF_ORIGIN`; jangan gunakan wildcard origin.
2. Sediakan file secret mount yang dibutuhkan entrypoint staging: database administrator/runtime password, `ASSISTANT_GATEWAY_TOKEN`, `INTERNAL_TOOL_SERVICE_TOKEN`, `INTERNAL_CONTEXT_SECRET`, Midtrans sandbox server key, dan OpenRouter key. File harus berada dalam direktori secret yang dibatasi aksesnya; jangan taruh nilainya di compose interpolation, image, repo, log, atau browser env.
3. Buat `ASSISTANT_ORIGIN` sebagai exact HTTPS origin untuk service assistant pada private network. Set `KNOWLEDGE_INCLUDE_DEMO=false`, `NODE_ENV=production`, `MIDTRANS_IS_PRODUCTION=false`, dan `PAYMENTS_ENABLED=false` kecuali sandbox payment benar-benar sedang diuji dengan izin yang sesuai.
4. Gunakan model gratis yang sudah allowlisted dan smoke-tested; isi `AGNO_MODEL_ID`/`AGNO_ALLOWED_MODELS` secara eksplisit. Pastikan provider key aktif tanpa mencetak nilainya.
5. Tetapkan backup dan retensi database staging, TLS termination, network ACL, resource limits, dan log retention sesuai platform deployment yang dipilih tim.

> Repository ini tidak menyertakan credential staging. Tes lokal tidak membuktikan secret mount atau aturan network pada platform target.

## Health dan pemeriksaan release

- API liveness: `GET /api/v1/health` mengonfirmasi proses berjalan.
- API readiness: `GET /api/v1/health/ready` mencoba query database dan mengembalikan 503 bila database belum siap.
- Assistant liveness: `GET /health` pada jaringan internal. Ini tidak membuktikan model/provider tersedia; lakukan smoke test terkontrol dari API tanpa data pelanggan.
- Gunakan `scripts/wait-for-api.cjs` hanya untuk startup lokal. Orchestrator staging perlu memasang liveness/readiness probe sendiri berdasarkan endpoint di atas.
- Sebelum mengalihkan traffic, build image API dan assistant, jalankan migration sebagai job terpisah, lalu cek API readiness, assistant health dari private network, dan chat request dengan data sintetis fixture.
- Verifikasi sesi owner lintas tenant, draft tidak terlihat customer, publish/rollback/unpublish, fallback pertanyaan tanpa sumber, dan log tanpa token, cookie, request body FAQ sensitif, atau prompt pelanggan.
- Simpan tag image sebelumnya dan gunakan mekanisme rollback platform jika rollout staging gagal. Jangan menjalankan bootstrap demo sebagai langkah deployment reguler.

## Operator commands

Jalankan pada host staging dari direktori release setelah env nonsecret dan secret files tersedia dengan permission terbatas. Gunakan `config --quiet` agar nilai hasil interpolasi tidak dicetak.

```sh
docker compose --env-file .local/staging/compose.env -f compose.staging.yaml config --quiet
docker compose --env-file .local/staging/compose.env -f compose.staging.yaml build api assistant
docker compose --env-file .local/staging/compose.env -f compose.staging.yaml up -d database
docker compose --env-file .local/staging/compose.env -f compose.staging.yaml run --rm migrate
docker compose --env-file .local/staging/compose.env -f compose.staging.yaml up -d api assistant caddy
docker compose --env-file .local/staging/compose.env -f compose.staging.yaml ps
```

Jangan jalankan bootstrap profile sebagai langkah release rutin; bootstrap membuat tenant contoh sintetis dan credential owner privat. Sebelum mengambil log, pastikan rentang log tidak memuat request body atau nilai secret.

## Verifikasi lokal yang tersedia

Tes API, PostgreSQL, browser dan staging wrapper dapat dijalankan dari workspace sesuai script test package. Tes staging wrapper memeriksa secret-file path, environment fail-closed, database URL, dan larangan live payment. Tes tersebut tidak membuat koneksi ke deployment staging dan bukan bukti konfigurasi cloud.

Sebelum staging dapat dinyatakan terverifikasi, tim deployment harus menyediakan domain, network, secret mounts, database staging khusus, image registry, dan akses log/health target. Setelah itu jalankan smoke suite terhadap staging, bukan production.
