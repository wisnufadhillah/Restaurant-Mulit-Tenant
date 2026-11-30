"use client";

import { useEffect, useRef, useState } from "react";
import { maskedChatPreview, menuDescription } from "./chat-presentation";
interface MenuItem { id: string; name: string; description: string; price: number; isAvailable: boolean; }
interface CartLine { item: MenuItem; quantity: number; }
type OrderAttempt = Readonly<{ key: string; payload: Readonly<{ customerName: string; items: readonly Readonly<{ id: string; quantity: number }>[] }> }>;
interface Profile { name: string; outlets: { name: string; address: string; contactPhone: string }[]; }
interface Hours { weekday: number; openMinute: number | null; closeMinute: number | null; }
interface KnowledgeExcerpt { documentId: string; revision: number; position: number; title: string; text: string; }
type Availability = { startAt: string; endAt: string; timezone: "Asia/Jakarta"; held: false; available: boolean; reason?: string };
type Card = { type: "knowledge"; data: KnowledgeExcerpt[] } | { type: "menu"; data: MenuItem[] } | { type: "restaurant"; data: Profile } | { type: "hours"; data: Hours[] } | { type: "availability"; data: Availability };
type Action = { id: string; type: "navigate"; label: string; target: "#menu" | "#reservasi" } | { id: string; type: "prompt"; label: string; message: "Jam buka hari ini kapan?" | "Apa kebijakan restoran lain yang perlu saya tahu?" } | { id: string; type: "reservation"; label: string; target: "#reservasi"; date: string; time: string; partySize: number } | { id: string; type: "order"; label: string; itemId: string; quantity: number };
interface Message { sender: "user" | "assistant"; text: string; cards?: Card[]; actions?: Action[]; }
const CHAT_DRAFT_KEY = "restaurant_chat_draft";
const days = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const time = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}.${String(n % 60).padStart(2, "0")}`;
const currency = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
function isChatAction(value: unknown): value is Action {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const action = value as Record<string, unknown>;
  if (typeof action.id !== "string" || typeof action.label !== "string") return false;
  if (action.type === "navigate") return action.target === "#menu" || action.target === "#reservasi";
  if (action.type === "prompt") return action.message === "Jam buka hari ini kapan?" || action.message === "Apa kebijakan restoran lain yang perlu saya tahu?";
  if (action.type === "order") return typeof action.itemId === "string" && /^[0-9a-f-]{36}$/i.test(action.itemId) && typeof action.quantity === "number" && Number.isInteger(action.quantity) && action.quantity >= 1 && action.quantity <= 20;
  return action.type === "reservation" && action.target === "#reservasi" && typeof action.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(action.date) && typeof action.time === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(action.time) && typeof action.partySize === "number" && Number.isInteger(action.partySize) && action.partySize >= 1 && action.partySize <= 12;
}

function ChatCard({ card, onAdd }: { card: Card; onAdd?: (item: MenuItem) => void }) {
  if (card.type === "knowledge") return <div className="sela-chat-card" role="group" aria-label="Sumber jawaban"><p className="senja-note">Sumber jawaban</p>{card.data.length ? card.data.map(item => <div key={`${item.documentId}-${item.revision}-${item.position}`}><strong>{item.title}</strong><p>{item.text}</p><small>Versi sumber {item.revision}</small></div>) : <p>Belum ada sumber FAQ yang sesuai.</p>}</div>;
  if (card.type === "availability") return <div className="sela-chat-card" role="group" aria-label="Ketersediaan meja"><strong>{card.data.available ? "Ada slot yang terlihat tersedia" : "Belum ada meja yang tersedia"}</strong><p>{card.data.available ? "Slot belum ditahan. Lanjutkan ke form untuk mengisi kontak dan memeriksa ulang sebelum konfirmasi." : "Coba pilih waktu lain melalui form reservasi."}</p><small>Snapshot API · belum merupakan booking</small></div>;
  return <div className="sela-chat-card" role="group" aria-label={card.type === "menu" ? "Menu dan harga" : card.type === "hours" ? "Jadwal mingguan" : "Info restoran"}>
    {card.type === "menu" ? (card.data.length ? card.data.map(item => <div className="sela-chat-menu-item" key={item.id}><strong>{item.name}</strong><span>{currency.format(item.price)} · {item.isAvailable ? "Tersedia" : "Habis"}</span>{menuDescription(item.description) && <p>{menuDescription(item.description)}</p>}{item.isAvailable && onAdd && <button type="button" onClick={() => onAdd(item)}>Tambah ke Pesanan</button>}</div>) : <p>Belum ada menu aktif.</p>) : card.type === "restaurant" ? <><strong>{card.data.name}</strong>{card.data.outlets.map(outlet => <div key={outlet.name}><p>{outlet.name}</p><p>{outlet.address}</p>{outlet.contactPhone && <p>{outlet.contactPhone}</p>}</div>)}</> : <><dl>{[1, 2, 3, 4, 5, 6, 0].map(day => { const row = card.data.find(item => item.weekday === day); return <div key={day}><dt>{days[day]}</dt><dd>{!row ? "Belum diatur" : row.openMinute === null || row.closeMinute === null ? "Tutup" : `${time(row.openMinute)}–${time(row.closeMinute)} WIB`}</dd></div>; })}</dl><p>Jadwal reguler; hari khusus bisa berbeda.</p></>}
    <small>Data restoran</small>
  </div>;
}

function ChatActions({ actions, menuItems, onAction, disabled }: { actions: Action[]; menuItems: MenuItem[]; onAction: (action: Action) => void; disabled: boolean }) {
  if (!actions.length) return null;
  return <div className="sela-chat-actions" role="group" aria-label="Pilihan tindakan">{actions.map(action => { const item = action.type === "order" ? menuItems.find(menuItem => menuItem.id === action.itemId) : undefined; return <button key={action.id} type="button" disabled={disabled} onClick={() => onAction(action)}>{action.label}{item && action.type === "order" && <small>{action.quantity} × {currency.format(item.price)} = {currency.format(item.price * action.quantity)} · Draft saja</small>}</button>; })}</div>;
}

export default function ChatbotWidget() {
  const dialog = useRef<HTMLDialogElement>(null), trigger = useRef<HTMLButtonElement>(null), log = useRef<HTMLDivElement>(null), composer = useRef<HTMLTextAreaElement>(null);
  const busy = useRef(false);
  const [ready, setReady] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState("");
  const [input, setInput] = useState("");
  const [cartNotice, setCartNotice] = useState("");
  const [open, setOpen] = useState(false);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) trigger.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]), [customerName, setCustomerName] = useState(""), [order, setOrder] = useState<{ id: string; code: string; orderTotal: number; paymentStatus: string; redirectUrl?: string } | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [orderAttempt, setOrderAttempt] = useState<OrderAttempt | null>(null);
  const [paymentsEnabled, setPaymentsEnabled] = useState<boolean | null>(null);
  const orderLocked = orderAttempt !== null || order !== null;
  const cartTotal = cart.reduce((sum, line) => sum + line.item.price * line.quantity, 0);
  useEffect(() => {
    try {
      const stored = JSON.parse(sessionStorage.getItem(CHAT_DRAFT_KEY) ?? "null");
      if (stored && Array.isArray(stored.messages)) setMessages(stored.messages.filter((item: unknown): item is Message => Boolean(item && typeof item === "object" && (item as Message).sender && typeof (item as Message).text === "string")).slice(-20));
      if (stored && Array.isArray(stored.cart)) setCart(stored.cart.filter((line: unknown): line is CartLine => {
        if (!line || typeof line !== "object") return false;
        const value = line as CartLine;
        return Number.isInteger(value.quantity) && value.quantity >= 1 && value.quantity <= 20 && Boolean(value.item) && typeof value.item.id === "string" && typeof value.item.name === "string" && typeof value.item.description === "string" && Number.isSafeInteger(value.item.price) && typeof value.item.isAvailable === "boolean";
      }));
    } catch { /* Ignore a malformed browser draft and start clean. */ }
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    sessionStorage.setItem(CHAT_DRAFT_KEY, JSON.stringify({ messages: messages.map(({ sender, text }) => ({ sender, text })), cart }));
  }, [hydrated, messages, cart]);
  useEffect(() => {
    if (!orderAttempt || order) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [orderAttempt, order]);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [messages, pending]);
  useEffect(() => {
    if (!order || order.paymentStatus === "settlement") return;
    const refreshOnReturn = () => { if (document.visibilityState === "visible") void refreshOrder(); };
    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    const timer = window.setInterval(() => { void refreshOrder(); }, 5000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [order?.id, order?.paymentStatus]);
  useEffect(() => {
    if (!composer.current) return;
    composer.current.style.height = "auto";
    const height = composer.current.scrollHeight;
    composer.current.style.height = `${Math.min(height, 112)}px`;
    composer.current.style.overflowY = height > 112 ? "auto" : "hidden";
  }, [input, open]);
  const close = () => { dialog.current?.close(); };
  const addToCart = (item: MenuItem, quantity = 1) => {
    if (orderLocked || busy.current) return;
    setCartNotice(`${item.name} ditambahkan ke pilihan pesanan. Pesanan belum dibuat dan belum dibayar.`);
    setCart(lines => { const found = lines.find(line => line.item.id === item.id); return found ? lines.map(line => line.item.id === item.id ? { ...line, quantity: Math.min(20, line.quantity + quantity) } : line) : [...lines, { item, quantity: Math.min(20, quantity) }]; });
  };
  function reduceCartItem(id: string) {
    if (orderLocked || busy.current) return;
    setCartNotice("");
    setCart(lines => lines.flatMap(line => line.item.id !== id ? [line] : line.quantity > 1 ? [{ ...line, quantity: line.quantity - 1 }] : []));
  }
  const paymentLabel = (status: string) => ({ pending: "Menunggu pembayaran", unpaid: "Belum dibayar", settlement: "Pembayaran berhasil", expire: "Pembayaran kedaluwarsa", cancel: "Pembayaran dibatalkan", deny: "Pembayaran ditolak" }[status] ?? "Status belum dikenal; hubungi restoran");
  const scrollToSection = (target: string) => document.querySelector(target)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
  const showMainMenu = () => setMessages(previous => [...previous, { sender: "assistant" as const, text: "Menu utama: pilih Menu, Info restoran, atau Jam buka di bawah." }].slice(-20));
  async function createOrder() {
    if (busy.current || order || paymentsEnabled !== true) return;
    if (!orderAttempt && (!customerName.trim() || !cart.length)) return setError("Isi nama dan pilih menu terlebih dahulu.");
    const attempt = orderAttempt ?? Object.freeze({ key: crypto.randomUUID(), payload: Object.freeze({ customerName, items: Object.freeze(cart.map(line => Object.freeze({ id: line.item.id, quantity: line.quantity }))) }) });
    const retrying = orderAttempt !== null;
    setCartNotice("");
    setOrderAttempt(attempt);
    busy.current = true; setPending(true); setError("");
    try {
      const response = await fetch("/chat/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...attempt.payload, idempotencyKey: attempt.key }), signal: AbortSignal.timeout(20000) });
      // Only a first, definitive validation rejection proves no intent was created.
      if (response.status === 400 && !retrying) { setOrderAttempt(null); setError("Detail pesanan ditolak. Periksa nama dan menu sebelum mencoba lagi."); return; }
      if (response.status === 503) {
        const rejected = await response.json();
        if (rejected.error?.code === "PAYMENTS_DISABLED") {
          setPaymentsEnabled(false);
          if (!retrying) setOrderAttempt(null);
          setError(retrying ? "Pembayaran belum tersedia. Hasil percobaan sebelumnya belum pasti; hubungi restoran untuk pemeriksaan manual." : "Pembayaran belum tersedia. Pesanan tidak dibuat; draft masih bisa diubah.");
          return;
        }
        throw new Error();
      }
      if (!response.ok) throw new Error();
      const body = await response.json();
      if (!body.data || typeof body.data.id !== "string" || typeof body.data.code !== "string" || typeof body.data.orderTotal !== "number" || typeof body.data.paymentStatus !== "string") throw new Error();
      setOrder(body.data);
    } catch {
      setError("Hasil pesanan belum pasti. Coba ulang hanya percobaan yang sama. Jika tetap belum tersedia, hubungi restoran untuk pemeriksaan manual; jangan membuat pesanan baru.");
    } finally { busy.current = false; setPending(false); }
  }
  async function refreshOrder() {
    if (!order) return;
    try {
      const response = await fetch(`/chat/orders/${order.id}`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
      const body = await response.json();
      if (!response.ok || !body.data) throw new Error();
      setOrder(current => current ? { ...current, ...body.data } : current);
    } catch { setError("Status pembayaran belum dapat diperiksa. Pesanan tetap tersimpan; jangan membuat pesanan baru. Hubungi restoran bila akses tidak pulih."); }
  }
  function runAction(action: Action) {
    if (action.type === "order") {
      const item = [...messages].reverse().flatMap(message => message.cards ?? []).find(card => card.type === "menu" && card.data.some(menuItem => menuItem.id === action.itemId));
      if (item?.type === "menu") { const menuItem = item.data.find(menuEntry => menuEntry.id === action.itemId); if (menuItem) addToCart(menuItem, action.quantity); }
      return;
    }
    if (action.type === "reservation") {
      window.dispatchEvent(new CustomEvent("restaurant-reservation-prefill", { detail: { date: action.date, time: action.time, partySize: action.partySize } }));
      scrollToSection(action.target);
      close();
      return;
    }
    if (action.type === "navigate") {
      scrollToSection(action.target);
      close();
      return;
    }
    setInput(action.message);
    composer.current?.focus();
  }
  async function initialize() {
    if (busy.current || ready || orderLocked) return;
    busy.current = true; setPending(true); setError("");
    setPaymentsEnabled(null);
    try {
      const response = await fetch("/chat/session", { method: "POST" });
      if (!response.ok) throw new Error();
      setReady(true);
      try {
        const capability = await fetch("/chat/orders/capabilities", { cache: "no-store", signal: AbortSignal.timeout(5000) });
        const body = await capability.json();
        if (capability.ok && typeof body.data?.paymentsEnabled === "boolean") setPaymentsEnabled(body.data.paymentsEnabled);
      } catch { /* Catalogue and chat remain available when checkout cannot be checked. */ }
    }
    catch { setReady(false); setError("Chat belum tersambung. Coba mulai sesi baru."); }
    finally { busy.current = false; setPending(false); }
  }
  async function load(resource: "menu" | "restaurant" | "hours") {
    if (busy.current || !ready) return;
    busy.current = true; setPending(true); setError("");
    try {
      const response = await fetch(`/chat/catalogue/${resource}`, { cache: "no-store" }); const body = await response.json();
      if (!response.ok) { if (response.status === 403) setReady(false); throw new Error(); }
      const card = { type: resource, data: body.data } as Card;
      const label = resource === "menu" ? "Lihat menu" : resource === "hours" ? "Jam buka" : "Info restoran";
      setMessages(previous => [...previous, { sender: "user" as const, text: label }, { sender: "assistant", text: resource === "menu" ? "Ini beberapa pilihan menu. Pilih Tambah ke Pesanan untuk menyusun pilihanmu. Pesanan belum dibuat dan belum dibayar." : resource === "hours" ? "Berikut jadwal reguler restoran. Hari khusus bisa berbeda." : "Berikut informasi restoran untuk kunjunganmu.", cards: [card] } as Message].slice(-20));
    } catch { setError("Informasi belum bisa dimuat. Coba lagi atau buka halaman menu."); }
    finally { busy.current = false; setPending(false); }
  }
  async function send() {
    if (!ready || busy.current || !input.trim()) return;
    const submitted = input;
    busy.current = true; setPending(true); setError("");
    if (/^(?:menu utama|kembali(?: ke menu utama)?)$/i.test(submitted.trim())) {
      setMessages(previous => [...previous, { sender: "user" as const, text: maskedChatPreview(submitted) }, { sender: "assistant" as const, text: "Menu utama: pilih Menu, Info restoran, atau Jam buka di bawah." }].slice(-20));
      setInput(""); busy.current = false; setPending(false); return;
    }
    setMessages(previous => [...previous, { sender: "user" as const, text: maskedChatPreview(submitted) }].slice(-19));
    setInput("");
    try {
      const response = await fetch("/chat/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: submitted }) });
      const body = await response.json();
      if (!response.ok) { if (response.status === 403) setReady(false); throw new Error(); }
      const actions: Action[] = (Array.isArray(body.actions) ? body.actions : []).filter(isChatAction);
      const cards = (body.cards ?? []).filter((card: Card) => card.type === "menu" || card.type === "knowledge" || card.type === "restaurant" || card.type === "availability");
      setMessages(previous => [...previous.slice(0, -1), { sender: "user" as const, text: body.input }, { sender: "assistant", text: body.message, cards, actions } as Message].slice(-20));
    } catch {
      setMessages(previous => previous.slice(0, -1));
      setInput(submitted);
      setError("Pesan belum terkirim. Coba lagi; pesanmu tetap ada di kolom ketik.");
    }
    finally { busy.current = false; setPending(false); }
  }
  return <>
    <button ref={trigger} className="senja-text-button senja-assistant-trigger sela-chat-launcher" type="button" hidden={open} aria-haspopup="dialog" aria-expanded={open} aria-controls="restaurant-chat" onClick={() => { dialog.current?.showModal(); setOpen(true); void initialize(); }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-2 2V11.5A8.5 8.5 0 0 1 10.5 3h2a8.5 8.5 0 0 1 8.5 8.5Z" /><path d="M7 11h10M7 15h6" /></svg>Tanya restoran</button>
    <dialog id="restaurant-chat" className="senja-dialog sela-chat-panel" ref={dialog} onClose={() => setOpen(false)} aria-labelledby="assistant-heading" aria-describedby="assistant-description">
      <header className="sela-chat-header"><span className="sela-chat-avatar" aria-hidden="true">DS</span><div><h2 id="assistant-heading">Asisten Dapur Sela</h2><p>Menu, jam buka, dan info kunjungan</p></div><button type="button" className="sela-chat-close" aria-label="Tutup chat" onClick={close}>×</button></header>
      <div className="sela-chat-log" ref={log} role="log" aria-live="polite" aria-label="Percakapan restoran" aria-busy={pending}>
        {messages.length === 0 && <div className="sela-chat-bubble sela-chat-assistant sela-chat-welcome"><p className="sela-chat-welcome-kicker">Selamat datang di Dapur Sela</p><p>Butuh rekomendasi menu, jam buka, atau info kunjungan? Saya siap bantu.</p></div>}
        {messages.map((item, index) => <div key={index} className={`sela-chat-bubble sela-chat-${item.sender}`}><span className="sela-chat-sr-only">{item.sender === "user" ? "Kamu" : "Asisten"}:</span><p>{item.text}</p>{item.cards?.map((card, cardIndex) => <ChatCard key={cardIndex} card={card} onAdd={card.type === "menu" && !orderLocked && !pending ? addToCart : undefined} />)}{item.sender === "assistant" && <ChatActions actions={item.actions ?? []} menuItems={item.cards?.flatMap(card => card.type === "menu" ? card.data : []) ?? []} onAction={runAction} disabled={pending || orderLocked} />}</div>)}
        <div id="chat-shortcuts" className="sela-chat-shortcuts" role="group" aria-label="Pilihan informasi"><button type="button" disabled={!ready || pending} onClick={showMainMenu}>Menu utama</button><button type="button" disabled={!ready || pending} onClick={() => void load("menu")}>Menu</button><button type="button" disabled={!ready || pending} onClick={() => void load("restaurant")}>Info restoran</button><button type="button" disabled={!ready || pending} onClick={() => void load("hours")}>Jam buka</button></div>
        {pending && <div className="sela-chat-bubble sela-chat-assistant sela-chat-loading"><span>{ready ? "Sedang mengetik…" : "Menyambungkan chat…"}</span></div>}
      </div>
      <footer className="sela-chat-footer">
        <div className="sela-chat-order-area">
        <p className="sela-chat-cart-notice" role="status">{cartNotice}</p>
        {cart.length > 0 && <div className="sela-chat-card sela-order-draft"><div className="sela-order-heading"><strong>Pilihan pesanan · {cart.length} item</strong><strong>{currency.format(cartTotal)}</strong></div>{cart.map(line => <div key={line.item.id} className="sela-order-line"><p>{line.item.name} × {line.quantity} · {currency.format(line.item.price * line.quantity)}</p>{!orderLocked && !pending && <button type="button" aria-label={`${line.quantity === 1 ? "Hapus" : "Kurangi satu"} ${line.item.name}`} onClick={() => reduceCartItem(line.item.id)}>{line.quantity === 1 ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6" /></svg> : "−"}</button>}</div>)}{!order && paymentsEnabled === true && <><label className="sela-order-name" htmlFor="order-customer-name">Nama pemesan</label><input id="order-customer-name" name="customerName" autoComplete="off" placeholder="Nama untuk pesanan ini" value={customerName} disabled={pending || orderLocked} onChange={event => { if (!orderLocked && !busy.current) setCustomerName(event.target.value); }} /><button type="button" disabled={pending} onClick={() => void createOrder()}>{orderAttempt ? "Coba ulang percobaan yang sama" : "Lanjut ke pembayaran"}</button></>}</div>}
        {ready && paymentsEnabled !== true && <p role="status">{paymentsEnabled === false ? "Pembayaran belum tersedia. Menu dan draft tetap bisa dilihat; pesanan belum dapat dibuat atau dibayar." : "Ketersediaan pembayaran belum dapat diperiksa. Pesanan belum dapat dibuat atau dibayar."}</p>}
        {orderAttempt && !order && <p role="status">Hasil pesanan belum pasti. Nama dan menu dikunci untuk percobaan ini. Jangan muat ulang atau tutup halaman: detail hanya tersimpan selama halaman ini terbuka. Coba ulang dengan detail yang sama tidak menjamin pemulihan; hubungi restoran jika tetap belum pasti.</p>}
        {paymentsEnabled === true && order?.redirectUrl && order.paymentStatus !== "settlement" && <button type="button" disabled={pending} onClick={() => { window.open(order.redirectUrl, "_blank", "noopener,noreferrer"); void refreshOrder(); }}>Bayar Sekarang</button>}
        {order && <p role="status">Pesanan {order.code} · Total {currency.format(order.orderTotal)}. Status pembayaran: {paymentLabel(order.paymentStatus)}</p>}
        <p className="sela-chat-error" role="status">{error}</p>
        {!ready && !pending && <button className="senja-text-button" onClick={async () => {
          if (busy.current || orderLocked) return;
          busy.current = true; setPending(true);
          try { const response = await fetch("/chat/session", { method: "DELETE" }); if (!response.ok) throw new Error(); sessionStorage.removeItem(CHAT_DRAFT_KEY); setMessages([]); setInput(""); setCart([]); setCustomerName(""); setCartNotice(""); busy.current = false; await initialize(); }
          catch { setError("Sesi baru belum bisa dimulai. Coba lagi nanti."); }
          finally { busy.current = false; setPending(false); }
        }} disabled={orderLocked}>Mulai sesi baru</button>}
        </div>
        <form className="sela-chat-composer" onSubmit={event => { event.preventDefault(); void send(); }}>
          <label className="sela-chat-sr-only" htmlFor="chat-message">Pesan untuk asisten</label>
          <textarea disabled={pending} ref={composer} id="chat-message" value={input} onChange={event => setInput(event.target.value)} maxLength={2000} required autoComplete="off" rows={1} placeholder="Tulis pertanyaan…" aria-describedby="assistant-description" onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
          <button type="submit" disabled={!ready || pending}>Kirim</button>
        </form>
        <p id="assistant-description" className="sela-chat-privacy">Jangan kirim kontak atau kode akses. <a href="#menu" onClick={close}>Buka halaman menu</a></p>
      </footer>
    </dialog>
  </>;
}
