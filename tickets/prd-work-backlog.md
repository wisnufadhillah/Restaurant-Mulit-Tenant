# Backlog pekerjaan berbasis kebutuhan produk

Branch kerja saat ini: `chore/backup-restore-rehearsal`

## Urutan kerja

1. `prd-scope-reconciliation.md` — tetapkan kontrak scope chatbot/order.
2. `complete-chatbot-reservation-acceptance.md` — buktikan alur reservasi end-to-end.
3. `harden-order-payment-proof.md` — hardening order, idempotency, dan webhook payment.
4. `verify-rag-tenant-privacy.md` — verifikasi RAG, isolasi tenant, privacy, dan injection.
5. `demo-operations-proof.md` — verifikasi build, database, backup/restore, fallback, dan demo.
6. `rehearse-current-backup-restore.md` — ulangi backup/restore pada schema dan migration terbaru.

## Catatan

Implementasi existing sudah mencakup sebagian reservasi chatbot, order confirmation, Snap, dashboard order, knowledge retrieval, dan audit. Tiket ini memprioritaskan gap kontrak dan bukti acceptance; tidak mengklaim fitur lulus sebelum verifikasi ulang dijalankan.

Fitur ekstensi seperti billing SaaS, kanal eksternal, multi-agent, A2A, fine-tuning, delivery, POS, voucher, dan refund otomatis tetap di luar backlog ini.
