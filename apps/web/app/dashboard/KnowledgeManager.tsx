"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { staffFetch } from "./staff-fetch";

type Category = "account" | "delivery" | "facilities" | "location" | "menu" | "payment" | "policy";
type Summary = { revision: number; title: string; status: string; approvedAt: string | null; publishedAt: string | null };
type DocumentSummary = { id: string; category: Category; isDemo: boolean; activeRevision: number | null; lastReviewed: string; latest: Summary | null };
type Revision = Summary & { approvedBy: string | null; approvalReference: string | null; chunks: { position: number; text: string }[] };
type Detail = { id: string; category: Category; isDemo: boolean; activeRevision: number | null; revisions: Revision[] };
type Page = { data: DocumentSummary[]; total: number; page: number; pageSize: number };
const categories: { value: Category; label: string }[] = [
  { value: "account", label: "Akun dan kode referensi" }, { value: "delivery", label: "Pesan antar" }, { value: "facilities", label: "Fasilitas" },
  { value: "location", label: "Lokasi dan jam buka" }, { value: "menu", label: "Menu dan bahan makanan" }, { value: "payment", label: "Pembayaran" }, { value: "policy", label: "Kebijakan restoran" },
];
const statuses: Record<string, string> = { draft: "Draft · perlu diperiksa", approved: "Disetujui · siap dipublikasikan", published: "Tayang di chatbot", unpublished: "Tidak tayang" };

export default function KnowledgeManager() {
  const [page, setPage] = useState(1), [result, setResult] = useState<Page | null>(null), [failed, setFailed] = useState(false), [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<Detail | null>(null), [editing, setEditing] = useState(false), [documentId, setDocumentId] = useState<string | null>(null);
  const [title, setTitle] = useState(""), [category, setCategory] = useState<Category>("policy"), [chunks, setChunks] = useState([""]), [approvalReference, setApprovalReference] = useState("");
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState("");

  const load = useCallback(async (targetPage = page) => {
    setLoading(true); setFailed(false);
    try { const response = await staffFetch(`/staff/knowledge?page=${targetPage}`, { cache: "no-store" }); const body = await response.json(); if (!response.ok || !Array.isArray(body.data?.data)) throw new Error(); setResult(body.data); }
    catch { setFailed(true); }
    finally { setLoading(false); }
  }, [page]);
  useEffect(() => { void load(page); }, [page, load]);

  async function readDocument(id: string) {
    setNotice(""); setEditing(false);
    try { const response = await staffFetch(`/staff/knowledge/${id}`, { cache: "no-store" }); const body = await response.json(); if (!response.ok || !Array.isArray(body.data?.revisions)) throw new Error(); setDetail(body.data); }
    catch { setNotice("Rincian FAQ gagal dimuat. Coba lagi."); }
  }
  function startNew() { setDetail(null); setDocumentId(null); setTitle(""); setCategory("policy"); setChunks([""]); setApprovalReference(""); setEditing(true); setNotice(""); }
  function startRevision(item: Detail) {
    const latest = item.revisions[0];
    setDocumentId(item.id); setTitle(latest?.title ?? ""); setCategory(item.category); setChunks(latest?.chunks.map(chunk => chunk.text) ?? [""]); setApprovalReference(""); setEditing(true); setNotice("");
  }
  async function request(path: string, method: string, body?: unknown) {
    const response = await staffFetch(path, { method, ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
    const data = method === "DELETE" ? {} : await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Perubahan FAQ gagal disimpan.");
    return data;
  }
  async function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setNotice("");
    try {
      await request("/staff/knowledge", "POST", { documentId, category, title: title.trim(), chunks: chunks.map((text, position) => ({ position, text: text.trim() })) });
      setEditing(false); setNotice("Revisi tersimpan sebagai draft. Periksa isinya, lalu setujui sebelum dipublikasikan."); setDetail(documentId ? detail : null); await load(page);
      if (documentId) await readDocument(documentId);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Draft gagal disimpan."); }
    finally { setBusy(false); }
  }
  async function lifecycle(path: string, method: string, body?: unknown, success = "Perubahan FAQ tersimpan.") {
    if (busy) return;
    setBusy(true); setNotice("");
    try { await request(path, method, body); setNotice(success); await load(page); if (detail) await readDocument(detail.id); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Perubahan FAQ gagal disimpan."); }
    finally { setBusy(false); }
  }

  return <section className="sela-knowledge-manager" aria-labelledby="knowledge-heading">
    <div className="sela-admin-surface sela-knowledge-intro"><header><div><h2 id="knowledge-heading">Jawaban chatbot</h2><p>Masukkan fakta yang sudah dicek oleh pemilik restoran. FAQ hanya tayang setelah disetujui dan dipublikasikan.</p></div><button className="senja-button" type="button" onClick={startNew}>Tambah FAQ</button></header>
      <p className="senja-note">Hindari data pelanggan, klaim yang belum diverifikasi, atau informasi sementara. Untuk hal yang belum pasti, jangan menebak.</p>
    </div>
    {notice && <p className="sela-admin-notice" role="status">{notice}</p>}
    {editing && <form className="sela-admin-surface sela-knowledge-editor" onSubmit={saveDraft}>
      <header><div><h2>{documentId ? "Buat revisi FAQ" : "FAQ baru"}</h2><p>Isi jawaban dengan kalimat lengkap agar chatbot dapat menggunakannya tanpa konteks tambahan.</p></div></header>
      <div className="senja-field"><label htmlFor="faq-title">Judul pertanyaan</label><input id="faq-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={200} required placeholder="Contoh: Apakah tersedia parkir?" /></div>
      <div className="senja-field"><label htmlFor="faq-category">Topik</label><select id="faq-category" value={category} disabled={Boolean(documentId)} onChange={event => setCategory(event.target.value as Category)}>{categories.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>{documentId && <p className="senja-note">Topik dokumen tidak dapat diubah dalam revisi.</p>}</div>
      <h3>Jawaban</h3>{chunks.map((chunk, index) => <div className="senja-field" key={index}><label htmlFor={`faq-chunk-${index}`}>Bagian {index + 1} <span>(maksimal 2.000 karakter)</span></label><textarea id={`faq-chunk-${index}`} value={chunk} onChange={event => setChunks(current => current.map((value, i) => i === index ? event.target.value : value))} maxLength={2000} rows={5} required placeholder="Tulis fakta yang sudah dipastikan oleh pemilik restoran." />{chunks.length > 1 && <button className="senja-text-button" type="button" onClick={() => setChunks(current => current.filter((_, i) => i !== index))}>Hapus bagian {index + 1}</button>}</div>)}
      {chunks.length < 100 && <button className="senja-text-button" type="button" onClick={() => setChunks(current => [...current, ""])}>Tambah bagian jawaban</button>}
      <div className="sela-knowledge-actions"><button className="senja-button" disabled={busy}>{busy ? "Menyimpan…" : "Simpan sebagai draft"}</button><button className="senja-text-button" type="button" disabled={busy} onClick={() => setEditing(false)}>Batal</button></div>
    </form>}
    <div className="sela-admin-table-wrap" role="region" aria-label="Daftar FAQ, geser horizontal jika diperlukan" tabIndex={0}><table className="sela-admin-table sela-knowledge-table"><caption className="sela-table-caption">FAQ per tenant dan status publikasi</caption><thead><tr><th scope="col">Pertanyaan / topik</th><th scope="col">Versi aktif</th><th scope="col">Revisi terbaru</th><th scope="col">Tindakan</th></tr></thead><tbody>{result?.data.map(item => <tr key={item.id}><th scope="row"><strong>{item.latest?.title ?? "Dokumen tanpa revisi"}</strong><p>{categories.find(option => option.value === item.category)?.label ?? item.category}{item.isDemo ? " · Data demo" : ""}</p></th><td>{item.activeRevision ? `Versi ${item.activeRevision}` : "Tidak tayang"}</td><td>{item.latest ? `Versi ${item.latest.revision} · ${statuses[item.latest.status] ?? item.latest.status}` : "Belum ada revisi"}</td><td><button className="senja-text-button" type="button" disabled={busy} onClick={() => void readDocument(item.id)}>Lihat revisi</button></td></tr>)}</tbody></table></div>
    {loading && <p role="status">Memuat FAQ…</p>}{failed && <div className="sela-admin-recovery"><p role="alert">Daftar FAQ gagal dimuat. Coba lagi.</p><button className="sela-button-outline" onClick={() => void load(page)}>Coba lagi</button></div>}
    {!loading && !failed && result?.total === 0 && <div className="sela-admin-empty"><h3>Belum ada FAQ</h3><p>Tambahkan jawaban dari informasi restoran yang sudah diverifikasi.</p><button className="senja-button" type="button" onClick={startNew}>Tambah FAQ pertama</button></div>}
    {result && result.total > result.pageSize && <nav className="sela-knowledge-pagination" aria-label="Halaman FAQ"><button className="sela-button-outline" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Sebelumnya</button><span>Halaman {page} dari {Math.ceil(result.total / result.pageSize)}</span><button className="sela-button-outline" disabled={page * result.pageSize >= result.total} onClick={() => setPage(value => value + 1)}>Berikutnya</button></nav>}
    {detail && <section className="sela-admin-surface sela-knowledge-detail" aria-labelledby="faq-history-heading"><header><div><h2 id="faq-history-heading">Riwayat revisi</h2><p>{detail.isDemo ? "Dokumen demo · tidak masuk pencarian production" : "Perubahan tersimpan sebagai versi terpisah."}</p></div><button className="sela-button-outline" type="button" onClick={() => startRevision(detail)}>Buat revisi baru</button></header>
      {detail.revisions.map(revision => <article className="sela-knowledge-revision" key={revision.revision}><div><h3>Versi {revision.revision}: {revision.title}</h3><p>{statuses[revision.status] ?? revision.status}{detail.activeRevision === revision.revision ? " · versi aktif untuk chatbot" : ""}</p>{revision.approvedAt && <p>Disetujui {new Date(revision.approvedAt).toLocaleString("id-ID")} · {revision.approvalReference}</p>}</div>
        <ul>{revision.chunks.map(chunk => <li key={chunk.position}>{chunk.text}</li>)}</ul>
        <div className="sela-knowledge-actions">
          {revision.status === "draft" && <><label className="senja-field" htmlFor={`approval-${revision.revision}`}>Catatan pemeriksaan pemilik<input id={`approval-${revision.revision}`} value={approvalReference} onChange={event => setApprovalReference(event.target.value)} maxLength={200} placeholder="Contoh: sudah dicocokkan dengan kebijakan restoran" /></label><button className="sela-button-outline" type="button" disabled={busy || approvalReference.trim().length < 1} onClick={() => { if (window.confirm("Saya sudah memeriksa fakta dan isi revisi ini. Setujui revisi?")) void lifecycle(`/staff/knowledge/${detail.id}/revisions/${revision.revision}/approve`, "POST", { reference: approvalReference.trim() }, "Revisi disetujui. Pemilik dapat memublikasikannya."); }}>Setujui revisi</button></>}
          {revision.status === "approved" && <button className="senja-button" type="button" disabled={busy} onClick={() => { if (window.confirm("Publikasikan jawaban ini agar dapat digunakan chatbot?")) void lifecycle(`/staff/knowledge/${detail.id}/revisions/${revision.revision}/publish`, "POST", {}, "FAQ dipublikasikan dan tersedia untuk chatbot."); }}>Publikasikan</button>}
          {revision.status === "unpublished" && revision.approvedAt && <button className="sela-button-outline" type="button" disabled={busy} onClick={() => { if (window.confirm(`Kembalikan chatbot ke versi ${revision.revision}?`)) void lifecycle(`/staff/knowledge/${detail.id}/revisions/${revision.revision}/rollback`, "POST", {}, `Chatbot kembali ke versi ${revision.revision}.`); }}>Rollback ke versi ini</button>}
          {detail.activeRevision === revision.revision && <button className="senja-text-button" type="button" disabled={busy} onClick={() => { if (window.confirm("Hentikan publikasi FAQ ini? Chatbot tidak akan memakai jawaban ini.")) void lifecycle(`/staff/knowledge/${detail.id}`, "DELETE", {}, "FAQ sudah tidak tayang di chatbot."); }}>Unpublish FAQ</button>}
        </div>
      </article>)}
    </section>}
  </section>;
}
