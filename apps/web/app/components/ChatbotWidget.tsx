"use client";

import { useEffect, useRef, useState } from "react";
import ChatMarkdown from "./ChatMarkdown";
import ChatReservationForm, { type ChatReservationAction } from "./ChatReservationForm";

interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  isAvailable: boolean;
}
interface MenuCard { type: "menu"; data: MenuItem[]; }
interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  actions?: ChatAction[];
  cards?: MenuCard[];
  sources?: KnowledgeExcerpt[];
}
interface KnowledgeExcerpt { documentId: string; revision: number; position: number; title: string; text: string; }

interface NavigateAction {
  type: "navigate";
  id: string;
  label: string;
  target: "#reservasi";
}

interface OrderAction {
  type: "order";
  id: string;
  label: string;
  itemId: string;
  itemName: string;
  unitPrice: number;
  quantity: number;
}

type ChatAction = ChatReservationAction | NavigateAction | OrderAction;
interface OrderLine { id: string; name: string; price: number; quantity: number; }
interface OrderQuote { confirmationToken: string; expiresAt: string; items: (OrderLine & { subtotal: number })[]; total: number; }
interface OrderRecord { id: string; code: string; orderTotal: number; paymentStatus: string; redirectUrl?: string; }

const MAX_STORED_MESSAGES = 40;
const tenantPath = (tenantSlug: string, path: string) => `${path}?tenantSlug=${encodeURIComponent(tenantSlug)}`;
const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
function safeChatText(value: string) {
  return value.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[kontak disamarkan]").replace(/\+?\d[\d ()-]{6,}\d/g, candidate => /^\d{4}-\d{2}-\d{2}$/.test(candidate) ? candidate : "[nomor disamarkan]");
}

function chatCard(value: unknown): MenuCard | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const card = value as Record<string, unknown>;
  if (card.type !== "menu" || !Array.isArray(card.data) || card.data.length > 100) return undefined;
  const data = card.data.filter((item): item is MenuItem => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const value = item as Record<string, unknown>;
    return typeof value.id === "string" && /^[0-9a-f-]{36}$/i.test(value.id)
      && typeof value.name === "string" && value.name.length <= 120
      && typeof value.description === "string" && value.description.length <= 1000
      && Number.isSafeInteger(value.price) && Number(value.price) >= 0
      && typeof value.isAvailable === "boolean";
  }).map(item => ({
    id: item.id,
    name: item.name,
    description: item.description,
    price: Number(item.price),
    isAvailable: item.isAvailable,
  }));
  return data.length ? { type: "menu", data } : undefined;
}

function chatAction(value: unknown): ChatAction | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const action = value as Record<string, unknown>;
  if (typeof action.id !== "string" || typeof action.label !== "string") return undefined;
  if (action.type === "order" && typeof action.itemId === "string" && /^[0-9a-f-]{36}$/i.test(action.itemId) && typeof action.itemName === "string" && Number.isSafeInteger(action.unitPrice) && Number(action.unitPrice) >= 0 && Number.isInteger(action.quantity) && Number(action.quantity) >= 1 && Number(action.quantity) <= 20) {
    return { type: "order", id: action.id, label: action.label, itemId: action.itemId, itemName: action.itemName, unitPrice: Number(action.unitPrice), quantity: Number(action.quantity) };
  }
  if (action.target !== "#reservasi") return undefined;
  if (action.type === "navigate") return { type: "navigate", id: action.id, label: action.label, target: "#reservasi" };
  if (action.type !== "reservation") return undefined;
  if (typeof action.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(action.date) || typeof action.time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(action.time)) return undefined;
  if (!Number.isInteger(action.partySize) || Number(action.partySize) < 1 || Number(action.partySize) > 12) return undefined;
  return { type: "reservation", id: action.id, label: action.label, target: "#reservasi", date: action.date, time: action.time, partySize: Number(action.partySize) };
}

function knowledgeExcerpts(value: unknown): KnowledgeExcerpt[] {
  if (!Array.isArray(value)) return [];
  const cards = value.filter(card => card && typeof card === "object" && (card as Record<string, unknown>).type === "knowledge");
  if (!cards.length) return [];
  const data = (cards[0] as Record<string, unknown>).data;
  if (!Array.isArray(data)) return [];
  return data.slice(0, 3).flatMap(raw => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
    const item = raw as Record<string, unknown>;
    if (Object.keys(item).sort().join() !== "documentId,position,revision,text,title" || typeof item.documentId !== "string" || !/^[a-f0-9-]{36}$/i.test(item.documentId) || !Number.isSafeInteger(item.revision) || Number(item.revision) < 1 || !Number.isInteger(item.position) || Number(item.position) < 0 || Number(item.position) > 99 || typeof item.title !== "string" || !item.title.trim() || item.title.length > 200 || typeof item.text !== "string" || !item.text.trim() || item.text.length > 2000) return [];
    return [{ documentId: item.documentId, revision: Number(item.revision), position: Number(item.position), title: item.title, text: item.text }];
  });
}

function readStoredHistory(key: string): ChatMessage[] {
  try {
    const raw = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (item): item is ChatMessage =>
          Boolean(
            item &&
              typeof item === "object" &&
              ((item as ChatMessage).role === "user" || (item as ChatMessage).role === "assistant") &&
              typeof (item as ChatMessage).content === "string" &&
              (item as ChatMessage).content.trim().length > 0,
          ),
      )
      .slice(-MAX_STORED_MESSAGES);
  } catch {
    return [];
  }
}

export default function ChatbotWidget({ tenantSlug }: { tenantSlug: string }) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tenantSlug) || tenantSlug.length > 80) throw new Error("Invalid restaurant slug");
  const historyKey = `chatbot_history_v1_${tenantSlug}`;
  const orderDraftKey = `chatbot_order_draft_v1_${tenantSlug}`;
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const wasOpen = useRef(false);
  const consecutiveFailures = useRef(0);

  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [reservationAction, setReservationAction] = useState<ChatReservationAction | null>(null);
  const [showManualFallback, setShowManualFallback] = useState(false);
  const [orderLines, setOrderLines] = useState<OrderLine[]>([]);
  const [orderKey, setOrderKey] = useState("");
  const [orderLocked, setOrderLocked] = useState(false);
  const [orderName, setOrderName] = useState("");
  const [orderQuote, setOrderQuote] = useState<OrderQuote | null>(null);
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderNotice, setOrderNotice] = useState("");

  useEffect(() => {
    if (wasOpen.current && !open) trigger.current?.focus();
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    setMessages(readStoredHistory(historyKey));
    try {
      const stored = JSON.parse(sessionStorage.getItem(orderDraftKey) ?? "null");
      if (stored && typeof stored.idempotencyKey === "string" && Array.isArray(stored.items)) {
        const lines = stored.items.filter((line: unknown): line is OrderLine => Boolean(line && typeof line === "object" && typeof (line as OrderLine).id === "string" && typeof (line as OrderLine).name === "string" && Number.isSafeInteger((line as OrderLine).price) && Number.isInteger((line as OrderLine).quantity) && (line as OrderLine).quantity >= 1 && (line as OrderLine).quantity <= 20));
        if (lines.length) { setOrderLines(lines); setOrderKey(stored.idempotencyKey); setOrderLocked(stored.locked === true); }
      }
    } catch { sessionStorage.removeItem(orderDraftKey); }
    setHydrated(true);
  }, [historyKey, orderDraftKey]);

  useEffect(() => {
    if (!hydrated) return;
    const completed = messages.filter((item) => item.content.trim().length > 0).map(({ role, content }) => ({ role, content })).slice(-MAX_STORED_MESSAGES);
    sessionStorage.setItem(historyKey, JSON.stringify(completed));
  }, [hydrated, historyKey, messages]);

  useEffect(() => {
    if (!hydrated) return;
    if (orderLines.length && orderKey) sessionStorage.setItem(orderDraftKey, JSON.stringify({ idempotencyKey: orderKey, items: orderLines, locked: orderLocked }));
    else sessionStorage.removeItem(orderDraftKey);
  }, [hydrated, orderDraftKey, orderLines, orderKey, orderLocked]);

  useEffect(() => {
    if (!order?.id || order.paymentStatus === "settlement") return;
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch(tenantPath(tenantSlug, `/chat/orders/${order.id}`), { cache: "no-store", signal: AbortSignal.timeout(5000) });
        const body = await response.json();
        if (active && response.ok && body.data && typeof body.data.paymentStatus === "string") setOrder(current => current ? { ...current, paymentStatus: body.data.paymentStatus } : current);
      } catch { /* The backend remains the payment status source. */ }
    };
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [tenantSlug, order?.id, order?.paymentStatus]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, pending]);

  useEffect(() => {
    if (!composer.current) return;
    composer.current.style.height = "auto";
    const height = composer.current.scrollHeight;
    composer.current.style.height = `${Math.min(height, 112)}px`;
    composer.current.style.overflowY = height > 112 ? "auto" : "hidden";
  }, [input, open]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const close = () => {
    dialog.current?.close();
  };

  function resetChat() {
    abortRef.current?.abort();
    abortRef.current = null;
    sessionStorage.removeItem(historyKey);
    sessionStorage.removeItem(orderDraftKey);
    setMessages([]);
    setInput("");
    setReservationAction(null);
    setShowManualFallback(false);
    setOrderLines([]);
    setOrderKey("");
    setOrderLocked(false);
    setOrderName("");
    setOrderQuote(null);
    setOrder(null);
    setOrderBusy(false);
    setOrderNotice("");
    consecutiveFailures.current = 0;
    setPending(false);
    setError("");
    composer.current?.focus();
  }

  function useAction(action: ChatAction) {
    if (action.type === "reservation") { setReservationAction(action); return; }
    if (action.type === "order") { addOrderActions([action]); return; }
    document.querySelector("#reservasi")?.scrollIntoView({ behavior: "smooth", block: "start" });
    close();
  }

  function addOrderActions(actions: OrderAction[]) {
    if (orderLocked || orderBusy) { setOrderNotice("Selesaikan atau pulihkan order yang sudah dikunci sebelum menambah item baru."); return; }
    const tooMany = actions.find(action => (orderLines.find(line => line.id === action.itemId)?.quantity ?? 0) + action.quantity > 20);
    if (tooMany) { setOrderNotice(`Maksimal 20 porsi ${tooMany.itemName} per pesanan.`); return; }
    setOrderKey(current => current || crypto.randomUUID());
    setOrderLines(current => {
      const next = [...current];
      for (const action of actions) {
        const found = next.find(line => line.id === action.itemId);
        if (found) {
          found.quantity += action.quantity;
        } else next.push({ id: action.itemId, name: action.itemName, price: action.unitPrice, quantity: action.quantity });
      }
      return next;
    });
    setOrderQuote(null);
    setOrderNotice("Draft pesanan diperbarui. Belum ada order atau pembayaran yang dibuat.");
  }

  function removeOrderLine(itemId: string) {
    if (orderLocked || orderBusy) return;
    const remaining = orderLines.filter(line => line.id !== itemId);
    setOrderLines(remaining);
    if (!remaining.length) setOrderKey("");
    setOrderQuote(null);
    setOrderNotice("Perubahan draft membatalkan ringkasan sebelumnya.");
  }

  async function reviewOrder() {
    if (orderBusy) return;
    if (!orderLines.length || !orderName.trim()) { setOrderNotice("Isi nama pemesan dan pilih menu terlebih dahulu."); return; }
    const key = orderKey || crypto.randomUUID();
    setOrderKey(key);
    setOrderBusy(true); setOrderNotice(""); setOrderQuote(null);
    try {
      const response = await fetch(tenantPath(tenantSlug, "/chat/orders/confirmations"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ customerName: orderName.trim(), idempotencyKey: key, items: orderLines.map(({ id, quantity }) => ({ id, quantity })) }), signal: AbortSignal.timeout(12000) });
      const body = await response.json();
      if (!response.ok || !body.data || typeof body.data.confirmationToken !== "string" || !Array.isArray(body.data.items) || !Number.isSafeInteger(body.data.total)) throw new Error(body.message || "Ringkasan pesanan belum dapat disiapkan.");
      setOrderQuote({ confirmationToken: body.data.confirmationToken, expiresAt: body.data.expiresAt, items: body.data.items, total: body.data.total });
      setOrderNotice("Periksa ringkasan final di bawah ini. Order belum dibuat.");
    } catch (err) { setOrderNotice(err instanceof Error ? err.message : "Ringkasan pesanan belum dapat disiapkan."); }
    finally { setOrderBusy(false); }
  }

  async function confirmOrder() {
    if (orderBusy || order || !orderQuote || !orderKey || !orderName.trim()) return;
    setOrderBusy(true); setOrderLocked(true); setOrderNotice("Mengirim order dan menyiapkan pembayaran Snap…");
    try {
      const response = await fetch(tenantPath(tenantSlug, "/chat/orders"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ customerName: orderName.trim(), idempotencyKey: orderKey, confirmationToken: orderQuote.confirmationToken, items: orderLines.map(({ id, quantity }) => ({ id, quantity })) }), signal: AbortSignal.timeout(20000) });
      const body = await response.json();
      if (!response.ok || !body.data || typeof body.data.id !== "string" || typeof body.data.code !== "string" || !Number.isSafeInteger(body.data.orderTotal) || typeof body.data.paymentStatus !== "string") throw new Error(body.message || "Order belum dapat dibuat. Draft dikunci untuk mencegah pesanan ganda; coba pulihkan dengan detail yang sama.");
      setOrder(body.data as OrderRecord);
      setOrderQuote(null);
      setOrderNotice(`Order ${body.data.code} tersimpan. Lanjutkan pembayaran melalui Snap.`);
    } catch (err) {
      setOrderLocked(true);
      setOrderQuote(null);
      setOrderNotice(err instanceof Error ? err.message : "Order belum dapat dipastikan. Draft dikunci agar tidak membuat duplikat.");
    } finally { setOrderBusy(false); }
  }

  async function send() {
    if (pending || !input.trim()) return;

    const text = safeChatText(input.trim());
    const priorMessages = messages.map(message => {
      const actions = message.actions?.filter(action => action.type !== "reservation");
      return actions?.length ? { ...message, actions } : { role: message.role, content: message.content };
    });
    const requestMessages: ChatMessage[] = [...priorMessages, { role: "user" as const, content: text }].slice(-MAX_STORED_MESSAGES);

    setInput("");
    setError("");
    setPending(true);
    setMessages([...requestMessages, { role: "assistant", content: "" }]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const session = await fetch(tenantPath(tenantSlug, "/chat/session"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tenantSlug }) });
      if (!session.ok) throw new Error("Sesi chat belum tersedia.");
      const response = await fetch(tenantPath(tenantSlug, "/chat/messages"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(payload?.message || "Gagal mendapatkan respons dari asisten.");
      }
      const payload = (await response.json()) as { message?: string; actions?: unknown[]; cards?: unknown[] };
      if (!payload.message?.trim()) throw new Error("Respons asisten kosong.");
      const diagnostics = Array.isArray((payload as { diagnostics?: unknown }).diagnostics) ? (payload as { diagnostics: { category?: string }[] }).diagnostics : [];
      const failed = ["partial", "unavailable", "timeout"].includes(String((payload as { status?: unknown }).status)) || diagnostics.some(item => typeof item.category === "string" && item.category.startsWith("tool_")) || /(?:belum|tidak) (?:bisa )?(?:memahami|paham)|maksud(?:nya)? belum jelas/i.test(payload.message);
      consecutiveFailures.current = failed ? consecutiveFailures.current + 1 : 0;
      setShowManualFallback(consecutiveFailures.current >= 2);
      const actions = Array.isArray(payload.actions) ? payload.actions.map(chatAction).filter((item): item is ChatAction => item !== undefined) : [];
      const cards = Array.isArray(payload.cards) ? payload.cards.map(chatCard).filter((item): item is MenuCard => item !== undefined) : [];
      addOrderActions(actions.filter((action): action is OrderAction => action.type === "order"));
      setMessages([...requestMessages, { role: "assistant", content: payload.message, actions: actions.filter(action => action.type !== "order"), cards, sources: knowledgeExcerpts(payload.cards) }]);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setMessages(messages);
      setInput(text);
      setError(err instanceof Error ? err.message : "Pesan belum terkirim. Coba lagi.");
      consecutiveFailures.current++;
      setShowManualFallback(consecutiveFailures.current >= 2);
    } finally {
      abortRef.current = null;
      setPending(false);
    }
  }

  const orderDraft = orderLines.length > 0 && (
    <section className="sela-chat-bubble sela-chat-assistant sela-order-draft" aria-label="Ringkasan pesanan">
      <h3>Draft pesanan</h3>
      {orderLines.map(line => <div className="sela-order-line" key={line.id}>
        <span>{line.quantity} × {line.name}</span><strong>{rupiah.format(line.price * line.quantity)}</strong>
        {!orderLocked && <button type="button" aria-label={`Hapus ${line.name} dari draft`} disabled={orderBusy} onClick={() => removeOrderLine(line.id)}>Hapus</button>}
      </div>)}
      {!orderQuote && <p>Total sementara: {rupiah.format(orderLines.reduce((sum, line) => sum + line.price * line.quantity, 0))}. Pajak/ongkir tidak diterapkan oleh checkout saat ini.</p>}
      {!order && <>
        <label className="sela-order-name" htmlFor="chat-order-customer-name">Atas nama siapa?</label>
        <span className="sela-order-name-hint">Nama ini dipakai untuk pesananmu.</span>
        <input id="chat-order-customer-name" autoComplete="name" maxLength={120} placeholder="Contoh: Rina" value={orderName} onChange={event => { setOrderName(event.target.value); if (orderQuote) { setOrderQuote(null); setOrderNotice("Nama berubah; periksa ringkasan final kembali."); } }} disabled={orderBusy} />
        {orderQuote && <div className="sela-order-confirmation" role="group" aria-label="Ringkasan final pesanan">
          <h4>Periksa ringkasan final</h4>
          {orderQuote.items.map(line => <p key={line.id}>{line.quantity} × {line.name} · {rupiah.format(line.price)} · subtotal {rupiah.format(line.subtotal)}</p>)}
          <p>Pajak: tidak diterapkan · Ongkir: tidak diterapkan</p>
          <p><strong>Total {rupiah.format(orderQuote.total)}</strong></p>
          <small>Konfirmasi berlaku sampai {new Date(orderQuote.expiresAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })} WIB.</small>
        </div>}
        <button type="button" disabled={orderBusy || !orderName.trim()} onClick={() => void (orderQuote ? confirmOrder() : reviewOrder())}>
          {orderBusy ? "Menyiapkan…" : orderQuote ? "Konfirmasi & lanjut bayar" : "Lihat ringkasan pesanan"}
        </button>
      </>}
      {order && <div role="status"><p>Order {order.code} tersimpan · Total {rupiah.format(order.orderTotal)} · Pembayaran: {order.paymentStatus}</p>{order.redirectUrl && order.paymentStatus !== "settlement" && <a className="sela-payment-button" href={order.redirectUrl} target="_blank" rel="noopener noreferrer"><span>Bayar sekarang</span><small>Checkout aman melalui Midtrans</small></a>}</div>}
      <p className="sela-chat-error" role="status">{orderNotice}</p>
    </section>
  );

  return (
    <>
      <button
        ref={trigger}
        className="senja-text-button senja-assistant-trigger sela-chat-launcher"
        type="button"
        hidden={open}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="ai-chatbot-dialog"
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
          composer.current?.focus();
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-2 2V11.5A8.5 8.5 0 0 1 10.5 3h2a8.5 8.5 0 0 1 8.5 8.5Z" />
          <path d="M7 11h10M7 15h6" />
        </svg>
        Chat AI
      </button>

      <dialog
        id="ai-chatbot-dialog"
        className={`senja-dialog sela-chat-panel${reservationAction ? " sela-chat-panel-reservation" : ""}`}
        ref={dialog}
        onClose={() => { setOpen(false); setReservationAction(null); }}
        aria-labelledby="assistant-heading"
      >
        <header className="sela-chat-header">
          <span className="sela-chat-avatar" aria-hidden="true">
            AI
          </span>
          <div>
            <h2 id="assistant-heading">{reservationAction ? "Reservasi meja" : "Asisten AI"}</h2>
            <p>{reservationAction ? "Isi data kunjungan secara privat" : "Asisten restoran"}</p>
          </div>
          {messages.length > 0 && !reservationAction && (
            <button type="button" className="sela-chat-reset" onClick={resetChat}>
              Reset
            </button>
          )}
          <button type="button" className="sela-chat-close" aria-label="Tutup chat" onClick={close}>
            ×
          </button>
        </header>

        <div className="sela-chat-log" ref={log} role="log" aria-live="polite" aria-label="Percakapan AI" aria-busy={pending}>
          {messages.length === 0 && (
            <div className="sela-chat-bubble sela-chat-assistant sela-chat-welcome">
              <p className="sela-chat-welcome-kicker">AI Chatbot</p>
              <p>Tanyakan informasi restoran, buat reservasi, atau susun pesanan menu. Jangan kirim data kontak melalui chat.</p>
            </div>
          )}

          {messages.map((item, index) => {
            if (item.role === "assistant" && !item.content && pending) return null;
            return (
              <div key={index} className={`sela-chat-bubble sela-chat-${item.role}`}>
                <span className="sela-chat-sr-only">{item.role === "user" ? "Kamu" : "Asisten"}:</span>
                {item.role === "assistant" ? (
                  <ChatMarkdown content={item.content} />
                ) : (
                  <p>{item.content}</p>
                )}
                {item.cards?.map(card => (
                  <section className="sela-chat-card sela-chat-menu-card" aria-label="Menu aktif" key={card.type}>
                    <h3>Menu aktif</h3>
                    {card.data.map(menuItem => (
                      <div className="sela-chat-menu-item" key={menuItem.id}>
                        <p><strong>{menuItem.name}</strong></p>
                        {menuItem.description && <p>{menuItem.description}</p>}
                        <p>{rupiah.format(menuItem.price)} · {menuItem.isAvailable ? "Tersedia" : "Habis"}</p>
                        <button type="button" disabled={!menuItem.isAvailable || orderLocked || orderBusy} onClick={() => addOrderActions([{
                          type: "order",
                          id: menuItem.id,
                          label: `Tambah 1 porsi ${menuItem.name}`,
                          itemId: menuItem.id,
                          itemName: menuItem.name,
                          unitPrice: menuItem.price,
                          quantity: 1,
                        }])}>
                          {menuItem.isAvailable ? "Tambah 1 porsi" : "Habis"}
                        </button>
                      </div>
                    ))}
                  </section>
                ))}
                {item.sources?.length ? <details className="sela-chat-sources" role="group" aria-label="Sumber jawaban"><summary>Sumber jawaban</summary><ul>{item.sources.map(source => <li key={`${source.documentId}:${source.revision}:${source.position}`}><strong>{source.title}</strong><small>Versi sumber {source.revision}</small><p>{source.text}</p></li>)}</ul></details> : null}
                {item.actions?.map(action => (
                  <div className="sela-chat-actions" key={action.id}>
                    <button type="button" onClick={() => useAction(action)}>
                      {action.label}
                    </button>
                  </div>
                ))}
              </div>
            );
          })}

          {pending && !messages[messages.length - 1]?.content && (
            <div className="sela-chat-bubble sela-chat-assistant sela-chat-loading">
              <span>Sedang mengetik…</span>
            </div>
          )}
          {orderDraft}
        </div>

        {reservationAction && <ChatReservationForm key={`${reservationAction.date}-${reservationAction.time}-${reservationAction.partySize}`} action={reservationAction} onClose={close} tenantSlug={tenantSlug} />}
        <footer className="sela-chat-footer" hidden={Boolean(reservationAction)}>
          {showManualFallback && <p className="sela-chat-fallback" role="status">Chat sedang kesulitan membantu reservasi. <a href="#reservasi" onClick={close}>Isi form manual</a></p>}
          <p className="sela-chat-error" role="status">
            {error}
          </p>
          <a className="sela-chat-manual-link" href="#reservasi" onClick={close}>Form reservasi manual</a>
          <form
            className="sela-chat-composer"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <label className="sela-chat-sr-only" htmlFor="chat-message">
              Pesan untuk asisten
            </label>
            <textarea
              disabled={pending}
              ref={composer}
              id="chat-message"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              maxLength={2000}
              required
              autoComplete="off"
              rows={1}
              placeholder="Tulis pesan…"
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button type="submit" disabled={pending || !input.trim()}>
              Kirim
            </button>
          </form>
        </footer>
      </dialog>
    </>
  );
}
