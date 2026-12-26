"use client";

import { FormEvent, useState } from "react";

export interface ChatReservationAction {
  type: "reservation";
  id: string;
  label: string;
  target: "#reservasi";
  date: string;
  time: string;
  partySize: number;
}

type Details = { date: string; time: string; partySize: number; guestName: string; guestPhone: string };
type Summary = Details & { startAt: string; endAt: string; timezone?: string };
type Receipt = { referenceCode: string; startAt: string; endAt: string; timezone?: string; partySize: number; status: string };

async function reservationRequest<T>(action: string, body: unknown = {}, key?: string): Promise<T> {
  const response = await fetch(`/reservation/${action}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(key ? { "idempotency-key": key } : {}) },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const result: unknown = response.status === 204 ? {} : await response.json();
  if (!response.ok) {
    const message = result && typeof result === "object" && "message" in result && typeof result.message === "string" ? result.message : "Permintaan gagal. Coba lagi tanpa mengganti percobaan.";
    throw Object.assign(new Error(message), { status: response.status });
  }
  return (result as { data: T }).data;
}

function display(value: string, timezone?: string) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: timezone || "Asia/Jakarta" }).format(new Date(value));
}
function normalizePhone(value: string) {
  let phone = value.replace(/[\s()-]/g, "");
  if (phone.startsWith("0")) phone = `+62${phone.slice(1)}`;
  else if (phone.startsWith("62")) phone = `+${phone}`;
  return phone;
}

export default function ChatReservationForm({ action, onClose, tenantSlug }: { action: ChatReservationAction; onClose: () => void; tenantSlug: string }) {
  const [details, setDetails] = useState<Details>({ date: action.date, time: action.time, partySize: action.partySize, guestName: "", guestPhone: "" });
  const [summary, setSummary] = useState<Summary | null>(null);
  const [nonce, setNonce] = useState("");
  const [key, setKey] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [accessReady, setAccessReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      await reservationRequest("session");
      const canonical = { ...details, guestPhone: normalizePhone(details.guestPhone) };
      const proposal = await reservationRequest<{ nonce: string; summary: Summary }>("confirmations", canonical);
      setDetails(canonical);
      setNonce(proposal.nonce); setSummary(proposal.summary); setKey(crypto.randomUUID());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Ketersediaan meja belum dapat diperiksa.");
    } finally { setBusy(false); }
  }

  async function confirm() {
    if (!summary || !nonce || !key) return;
    setBusy(true); setError("");
    try {
      sessionStorage.setItem("reservation_attempt", key);
      const response = await fetch(`/chat/messages?tenantSlug=${encodeURIComponent(tenantSlug)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: `Customer mengonfirmasi reservasi ${details.date} pukul ${details.time} untuk ${details.partySize} tamu.`, reservationContext: { ...details, guestPhone: normalizePhone(details.guestPhone), idempotencyKey: key, nonce } }), cache: "no-store", signal: AbortSignal.timeout(30000) });
      const result = await response.json().catch(() => null) as { message?: string; reservation?: Receipt; idempotencyKey?: string } | null;
      if (!response.ok || !result?.reservation || result.idempotencyKey !== key) throw Object.assign(new Error(result?.message || "Booking belum dapat dipastikan. Periksa status atau gunakan form reservasi."), { status: response.status });
      const saved = result.reservation;
      setReceipt(saved); setSummary(null);
      setDetails(current => ({ ...current, guestName: "", guestPhone: "" }));
      sessionStorage.setItem("reservation_lookup", key);
      sessionStorage.removeItem("reservation_attempt");
      setAccessReady(true);
      window.dispatchEvent(new Event("restaurant-reservation-created"));
    } catch (caught) {
      const status = caught instanceof Error && "status" in caught ? Number(caught.status) : 0;
      if ([400, 403, 409].includes(status)) { setSummary(null); setNonce(""); setKey(""); sessionStorage.removeItem("reservation_attempt"); }
      setError(caught instanceof Error ? caught.message : "Hasil reservasi belum dapat dipastikan. Coba lagi dengan detail yang sama.");
    } finally { setBusy(false); }
  }

  if (receipt) return <section className="sela-chat-card" aria-label="Reservasi tersimpan"><strong>Reservasi terkonfirmasi</strong><p>{display(receipt.startAt, receipt.timezone)} · {receipt.partySize} tamu</p><p>Kode: {receipt.referenceCode}</p><small>{accessReady ? "Akses privat reservasi tersimpan pada browser ini." : "Reservasi tersimpan, tetapi akses privat belum dapat disiapkan. Jangan membuat booking baru; buka form reservasi untuk memulihkannya."}</small>{error && <p role="alert">{error}</p>}<button type="button" onClick={onClose}>Selesai</button></section>;
  if (summary) return <section className="sela-chat-card" aria-label="Periksa reservasi"><strong>Periksa reservasi</strong><p>{display(summary.startAt, summary.timezone)} · {summary.partySize} tamu · 90 menit</p><p>{summary.guestName} · {summary.guestPhone}</p><p>Meja belum dipesan. Ketersediaan bisa berubah sebelum Anda menekan tombol konfirmasi.</p><button type="button" disabled={busy} onClick={() => void confirm()}>{busy ? "Memproses…" : "Konfirmasi reservasi"}</button><button type="button" disabled={busy} onClick={() => { setSummary(null); setNonce(""); setKey(""); }}>Koreksi detail</button>{error && <p role="alert">{error}</p>}</section>;
  return <form className="sela-chat-card" onSubmit={(event) => void prepare(event)} aria-label="Form reservasi privat">
    <strong>Lanjutkan reservasi</strong><p>Kontak dikirim langsung ke sistem reservasi, bukan ke percakapan AI.</p>
    <label>Tanggal (WIB)<input name="chat-date" type="date" required value={details.date} onChange={event => setDetails({ ...details, date: event.target.value })} /></label>
    <label>Jam (WIB)<input name="chat-time" type="time" required value={details.time} onChange={event => setDetails({ ...details, time: event.target.value })} /></label>
    <label>Jumlah tamu<input name="chat-party-size" type="number" min="1" max="12" required value={details.partySize} onChange={event => setDetails({ ...details, partySize: Number(event.target.value) })} /></label>
    <label>Nama<input name="chat-guest-name" autoComplete="name" maxLength={120} required value={details.guestName} onChange={event => setDetails({ ...details, guestName: event.target.value })} /></label>
    <label>Nomor telepon<input name="chat-guest-phone" type="tel" autoComplete="tel" maxLength={40} required value={details.guestPhone} onChange={event => setDetails({ ...details, guestPhone: event.target.value })} /></label>
    <button type="submit" disabled={busy}>{busy ? "Memeriksa…" : "Periksa meja dan ringkasan"}</button>{error && <p role="alert">{error}</p>}
  </form>;
}
