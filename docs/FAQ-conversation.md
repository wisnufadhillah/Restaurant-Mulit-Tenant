# Spesifikasi v0.2 — FAQ Knowledge Resource (Demo Restaurant)

**Status:** Rancangan pekerjaan berikutnya; belum diimplementasikan
**Batas implementasi:** knowledge_response.py saat ini menyediakan knowledge_question(), general_conversation_question(), NO_KNOWLEDGE, dan validated_knowledge(). Retrieval, pemilihan maksimal tiga excerpt, pemeriksaan published, tenant filtering, penyimpanan resource, serta approval dan pengelolaan revision masih merupakan scope rencana.
---

## Ringkasan Rancangan (belum diimplementasikan)

| # | Topik | Keputusan |
|---|---|---|
| 1 | Bahasa | **ID only** untuk MVP. EN ditambah hanya jika ada kebutuhan user yang jelas. |
| 2 | Penyimpanan | **Rencana:** DB menjadi source of truth. JSON/spreadsheet hanya untuk authoring/import, bukan runtime. |
| 3 | Retrieval | **Rencana:** keyword/lexical dulu. Embedding/hybrid hanya jika evaluasi menunjukkan lexical kurang. |
| 4 | Author | **Rencana:** developer menyiapkan dan menerbitkan setelah owner approve. Tidak ada editor FAQ di dashboard. |
| 5 | Demo marker | `isDemo` di **metadata**, penanda di **UI**. **Tidak** menambah “(demo)” di teks chunk. |
| 6 | Data demo | Fakta **sintetis & konsisten**, jelas ditandai demo. **Tidak** mengarang harga/kebijakan. Data belum pasti → “silakan hubungi staf”. |
| 7 | Cakupan | **Target rancangan: 10–20 FAQ inti**, mencakup 14 topik regex. Reservasi punya alur sendiri. Birthday/kids area opsional jika ada kebijakan. |
| 8 | Approval | **Rencana:** owner approval wajib sebelum publish, termasuk demo. |
| 9 | Batas 3 excerpt | **Rencana:** sistem memilih maksimal 3 hasil retrieval. Validator saat ini hanya membatasi jumlah excerpt pada input yang divalidasi; ia tidak melakukan pemilihan. |
| 10 | questionVariants | **Tidak dipakai di MVP.** Uji lexical dulu; alias/varian ditambah hanya jika ada pertanyaan umum yang gagal ditemukan. |

---

## 1. Background

Kode yang sudah ada di agno-v2/app/core/knowledge_response.py:

- knowledge_question() mendeteksi pertanyaan bertopik kebijakan/FAQ.
- general_conversation_question() mendeteksi sebagian sapaan dan obrolan umum.
- NO_KNOWLEDGE menyediakan jawaban fallback ketika informasi tidak cukup.
- validated_knowledge() memvalidasi envelope knowledge, maksimal tiga excerpt yang diterima, field, UUID, revision, posisi, batas teks, dan duplikat.

validated_knowledge() hanya memvalidasi respons yang diberikan kepadanya; fungsi itu tidak mengambil atau memilih excerpt. Kode yang dirujuk belum menyediakan resource FAQ runtime, retrieval, pemfilteran tenant atau status published, penyimpanan dokumen, maupun workflow approval/revision. Bagian selanjutnya menetapkan rencana untuk pekerjaan tersebut.
Restoran **masih demo** → konten fiktif tapi plausible, konsisten, dan tidak mengklaim hal yang bisa disalahartikan sebagai janji nyata.

---

## 2. Target hasil pekerjaan

- Cover minimal **14 topik** yang di-trigger `knowledge_question()`.
- Tiap excerpt **self-contained**, ≤ 2000 char, lolos `validated_knowledge()`.
- Model bisa jawab dengan cek **judul + revision** sesuai `KNOWLEDGE_GUIDANCE`.
- Resource **mudah di-update** via revision bump.
- **Lexical retrieval** bekerja baik dengan `title` + `text` sebagai searchable field.
- **Owner approval** tercatat sebelum publish.

## 3. Batas pekerjaan yang direncanakan

- Bukan chatbot baru / perubahan validator / perubahan regex.
- Bukan konten marketing/promo.
- Bukan editor FAQ di dashboard.
- Bukan multibahasa.
- Bukan embedding/hybrid retrieval di MVP.
- Bukan `questionVariants` / alias index di MVP.

---

## 4. Scope pekerjaan yang direncanakan

**Target rancangan: 10–20 FAQ inti**, mencakup 14 topik regex:

| # | Kategori | Prioritas |
|---|---|---|
| 1 | Parkir | Wajib |
| 2 | Halal | Wajib |
| 3 | Alergen | Wajib |
| 4 | Hewan peliharaan | Wajib |
| 5 | Dekorasi | Wajib |
| 6 | Fasilitas (wifi, toilet, kursi roda, mushola) | Wajib |
| 7 | Makanan dari luar | Wajib |
| 8 | Barang tertinggal | Wajib |
| 9 | Akun / kode referensi / pemulihan | Wajib |
| 10 | Pembayaran (kartu, QRIS) | Wajib |
| 11 | Rokok / smoking area | Wajib |
| 12 | Google Maps / alamat | Wajib |
| 13 | Delivery (GoFood, ShopeeFood, diantar) | Wajib |
| 14 | Termasuk nasi | Wajib |
| 15 | Reservasi | **Alur terpisah** — tidak masuk FAQ ini kecuali ada bagian kebijakan yang perlu dijawab |
| 16 | Birthday / kids area | **Opsional** — hanya jika ada kebijakan restoran yang perlu dijawab |

**Target volume:** 14–20 dokumen, masing-masing 1–3 chunk. Total ~25–45 excerpt.

---

## 5. Persyaratan implementasi berikutnya

### FR-1 Authoring format (usulan — tanpa questionVariants)

Rencana: resource disimpan sebagai **dokumen knowledge per tenant** di DB. JSON/spreadsheet untuk **import**, bukan runtime.

```json
{
  "documentId": "uuid-v4",
  "tenantId": "demo-resto-1",
  "revision": 1,
  "title": "Kebijakan Parkir",
  "category": "fasilitas",
  "owner": "ops",
  "lastReviewed": "2026-12-23",
  "isDemo": true,
  "approvedBy": "<owner-id>",
  "approvedAt": "2026-12-23T10:00:00Z",
  "sections": [
    {
      "position": 0,
      "title": "Parkir: ketersediaan dan jam gratis",
      "text": "..."
    }
  ]
}
```

**Tidak ada `questionVariants` di MVP.** Author menulis `title` + `text` yang mengandung istilah user alami agar lexical retrieval menemukan.

### FR-2 Chunking rules (usulan)

- 1 chunk = 1 jawaban self-contained, fokus.
- `text` ≤ 2000 char, non-empty.
- `title` chunk ≤ 200 char, **deskriptif dan mengandung istilah user** (misal “Parkir gratis 2 jam pertama”).
- `position` 0–99, unik per `(documentId, revision)`.
- Author **tidak perlu** membatasi total FAQ jadi 3 excerpt — sistem (sesudah retrieval diimplementasikan) yang memilih maksimal 3 hasil.

### FR-3 Validator compliance (memakai validator yang sudah ada)

Setiap excerpt yang nantinya dikirim ke model harus lolos `validated_knowledge()`:
- `source == "restaurant_knowledge"`
- `documentId` UUID valid
- `revision` int ≥ 1
- `position` int 0–99
- `title` & `text` non-empty, dalam batas panjang
- tidak ada duplikat `(documentId, revision, position)`

### FR-4 Revision & update (rencana)

- Update konten = bump `revision`, bukan edit in-place.
- `lastReviewed` wajib.
- Tidak reuse `position` lama untuk konten baru di revision sama.

### FR-5 Retrieval (rencana — lexical)

- Rencana: retrieval **keyword/lexical** atas `title` + `text` (dan metadata kategori bila perlu).
- Embedding/hybrid = backlog, hanya jika evaluasi menunjukkan lexical gagal.
- Alias/varian pencarian ditambah **hanya** jika ada pertanyaan umum yang gagal ditemukan (berdasarkan golden set).

### FR-6 Demo safety (usulan)

- `isDemo: true` di metadata dokumen.
- **Tidak** menambahkan “(demo)” ke `text` chunk — teks sumber harus bersih.
- Penanda demo ditampilkan di **UI** jika perlu.
- Fakta demo harus **sintetis dan konsisten** antar dokumen.
- **Jangan** mengarang harga/kebijakan seolah nyata.
- Untuk data yang belum dipastikan: gunakan jawaban seperti **“silakan hubungi staf”**.
- Hindari klaim legal/resmi (sertifikasi halal, izin edar, nomor telepon nyata).

### FR-7 Golden set (usulan)

- Tiap kategori minimal **3 pertanyaan uji** (total ≥ 42).
- Format: `{ question, expectedDocumentId, expectedPosition, expectedTitle }`.
- Akan dipakai untuk regresi lexical retrieval & jawaban setelah retrieval tersedia.

### FR-8 Approval workflow (rencana)

- Developer menyiapkan dokumen → status `draft`.
- Owner memeriksa isi → status `approved` + catat `approvedBy`, `approvedAt`.
- Rencana: setelah approved → developer publish (set `revision`, aktif di DB).
- **Berlaku juga untuk konten demo.**
- Tidak ada editor FAQ di dashboard; approval bisa via review JSON/PR/spreadsheet.

---

## 6. Target non-fungsional (belum diverifikasi)

- **Konsistensi:** semua excerpt lolos validator.
- **Maintainability:** author update tanpa sentuh kode; DB sebagai source of truth.
- **Traceability:** `documentId`, `revision`, `lastReviewed`, `approvedBy`, `approvedAt`, `isDemo`.
- **Performance:** lexical retrieval < 200ms untuk 14–20 dokumen.
- **Bahasa:** ID only.

---

## 7. Data Model (rencana)

```
Document
  documentId (uuid, PK)
  tenantId (str)
  revision (int)
  title (str, ≤200)
  category (enum)
  owner (str)
  lastReviewed (date)
  isDemo (bool)
  approvedBy (str)
  approvedAt (timestamp)
  status (draft | approved | published)
  sections[]

Section
  position (int, 0-99)
  title (str, ≤200)   ← searchable, deskriptif, mengandung istilah user
  text (str, ≤2000)   ← searchable, self-contained
```

Mapping ke response validator: `section.title` → `excerpt.title`, `document.revision` → `excerpt.revision`.

---

## 8. Pedoman authoring yang diusulkan

- Self-contained, tanpa pronoun menggantung.
- Eksplisit: jam, syarat, pengecualian.
- Netral, tidak promosi.
- Demo-safe: sintetis, konsisten, tanpa klaim legal; “silakan hubungi staf” untuk yang belum pasti.
- **Tidak ada “(demo)” di teks** — cukup `isDemo` di metadata.
- 1 chunk = 1 topik fokus.
- **Judul = jawaban singkat + istilah user**, `text` = detail. Ini penting karena lexical retrieval mengandalkan keduanya.
- Konsistensi lintas dokumen: nama fasilitas, jam operasional, kebijakan pembayaran harus sama di semua chunk.

Contoh chunk parkir (revisi — tanpa “(demo)” di teks):

```
title: "Parkir: ketersediaan dan jam gratis"
text:  "Parkir tersedia di basement restoran. Gratis 2 jam pertama untuk
        tamu yang makan. Setelah itu dikenakan tarif per jam; silakan
        hubungi staf untuk tarif terbaru. Valet tersedia jam 17.00–22.00.
        Parkir bus tidak tersedia."
```

---

## 9. Kriteria penerimaan yang diusulkan

| Metrik | Target |
|---|---|
| Cakupan kategori | 14/14 topik regex punya ≥1 dokumen |
| Validator pass rate | 100% excerpt lolos `validated_knowledge` |
| Golden set retrieval accuracy (lexical) | ≥ 90% match documentId+position |
| Fallback rate untuk topik domain | ≤ 10% di golden set |
| Approval tercatat | 100% dokumen published punya `approvedBy` |
| Waktu authoring per dokumen | ≤ 20 menit |

---

## 10. Risiko pekerjaan dan mitigasi yang diusulkan

| Risk | Mitigasi |
|---|---|
| Konten demo disalahartikan janji nyata | `isDemo` metadata + penanda UI + bahasa hati-hati + “hubungi staf” |
| Lexical retrieval gagal match pertanyaan user | Judul & teks mengandung istilah user; evaluasi golden set; alias ditambah hanya jika perlu |
| Chunk kepanjangan/ambigu | Checklist review + validator lokal |
| Revision bentrok | Bump revision, jangan edit in-place |
| Konten belum di-approve terpublish | Status workflow + cek `approvedBy` sebelum publish |
| Inkonsistensi fakta antar dokumen | Satu sumber fakta demo (misal file facts.json) sebagai referensi author |

---

## 11. Urutan kerja yang diusulkan

| Hari | Deliverable |
|---|---|
| 1 | Finalisasi skema DB + format import JSON + daftar 14–20 FAQ + fakta demo bersama |
| 2 | Tulis 7 dokumen prioritas (parkir, halal, fasilitas, pembayaran, delivery, alergen, hewan) |
| 3 | Tulis 7 dokumen sisanya + reservasi/birthday/kids area jika relevan |
| 4 | Golden set ≥ 42 pertanyaan + tes lexical retrieval + validator |
| 5 | Owner review & approve + perbaikan + publish + dokumentasi authoring |

---

## 12. Definition of Done pekerjaan berikutnya

- [ ] 14–20 dokumen tersimpan di DB dengan skema final
- [ ] Semua excerpt lolos `validated_knowledge()`
- [ ] Golden set ≥ 42 pertanyaan, lexical retrieval accuracy ≥ 90%
- [ ] `isDemo` di metadata, penanda UI (jika perlu), **tidak ada “(demo)” di teks**
- [ ] Semua dokumen published punya `approvedBy` + `approvedAt`
- [ ] Fakta demo konsisten lintas dokumen
- [ ] Dokumentasi authoring + alur approval untuk update revision
- [ ] Tidak ada `questionVariants` di resource MVP

---

## 13. Backlog (di luar MVP)

- Embedding / hybrid retrieval (jika lexical kurang).
- Alias / varian pencarian (jika golden set menemukan gap).
- Editor FAQ di dashboard.
- Versi EN.
- Topik birthday/kids area jika ada kebijakan.
- Integrasi reservasi ke FAQ jika diperlukan.

---

## Langkah berikutnya (saran gue)

Urutan pekerjaan berikutnya yang diusulkan:

1. **Skema DB final + contoh file import JSON** (1 dokumen contoh, misal Parkir) — supaya developer bisa langsung bikin loader.
2. **Daftar 14–20 FAQ final** dengan `documentId` (UUID) + `category` + `owner` + `isDemo`.
3. **Fakta demo bersama** (satu file referensi: jam buka, fasilitas, metode bayar, kebijakan parkir) supaya konsisten.
4. **Golden set** 42+ pertanyaan dengan `expectedDocumentId` + `expectedPosition`.
5. **Checklist approval owner** (format review JSON/PR).