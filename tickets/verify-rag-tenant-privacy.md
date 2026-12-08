# Verifikasi RAG, tenant isolation, dan privacy chatbot

## Tujuan

Membuktikan assistant hanya menerima data yang diizinkan untuk tenant dan sesi yang benar.

## Pekerjaan

- Uji retrieval hanya mengambil dokumen published dan revision aktif.
- Uji pergantian revision, unpublish, no-source abstention, dan sumber jawaban.
- Uji cache/session/history/proposal/tool result lintas tenant dan lintas sesi.
- Uji masking nomor telepon, email, token, cookie, dan detail reservasi sebelum inference serta persistence.
- Uji prompt injection langsung dan tidak langsung dari dokumen/tool result.
- Uji output raw HTML, script, external URL, action unknown, field tambahan, timeout, 429, dan loop limit.
- Periksa log API, assistant, reverse proxy, browser telemetry, dan test artifact.

## Progress

- [x] Retrieval tenant/publication filter dan active revision diuji.
- [x] Unpublish, revision replacement, no-source abstention, dan ranking deterministic diuji.
- [x] Source text berisi instruksi berbahaya diperlakukan sebagai data tak tepercaya.
- [x] Chat action/card schema menolak private/unknown action dan field tambahan.
- [x] Assistant knowledge tests: 3 lulus.
- [x] Chat message privacy dan knowledge HTTP integration lulus setelah PostgreSQL aktif.
- [x] Chat session privacy suite lulus setelah assertion diselaraskan dengan route aktif.
- [ ] Pemeriksaan log API, assistant, reverse proxy, browser telemetry, dan artifact.

## Acceptance

- Tidak ada data tenant lain dalam retrieval, response, history, atau dashboard.
- Dokumen berisi instruksi berbahaya tetap diperlakukan sebagai data, bukan system instruction.
- Tanpa sumber relevan assistant menyatakan belum tahu dan menawarkan jalur web.
- PII, credential, token, dan raw payload tidak muncul pada artefak observability.
- Semua temuan menjadi regression test deterministik.
