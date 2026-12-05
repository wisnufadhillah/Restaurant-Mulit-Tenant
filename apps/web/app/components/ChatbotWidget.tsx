"use client";

import { useEffect, useRef, useState } from "react";
import ChatMarkdown from "./ChatMarkdown";
import ChatReservationForm, { type ChatReservationAction } from "./ChatReservationForm";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  action?: ChatAction;
}

interface NavigateAction {
  type: "navigate";
  id: string;
  label: string;
  target: "#reservasi";
}

type ChatAction = ChatReservationAction | NavigateAction;

const CHAT_HISTORY_KEY = "chatbot_history_v1";
const MAX_STORED_MESSAGES = 40;
function safeChatText(value: string) {
  return value.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[kontak disamarkan]").replace(/\+?\d[\d ()-]{6,}\d/g, candidate => /^\d{4}-\d{2}-\d{2}$/.test(candidate) ? candidate : "[nomor disamarkan]");
}

function chatAction(value: unknown): ChatAction | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const action = value as Record<string, unknown>;
  if (action.target !== "#reservasi" || typeof action.id !== "string" || typeof action.label !== "string") return undefined;
  if (action.type === "navigate") return { type: "navigate", id: action.id, label: action.label, target: "#reservasi" };
  if (action.type !== "reservation") return undefined;
  if (typeof action.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(action.date) || typeof action.time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(action.time)) return undefined;
  if (!Number.isInteger(action.partySize) || Number(action.partySize) < 1 || Number(action.partySize) > 12) return undefined;
  return { type: "reservation", id: action.id, label: action.label, target: "#reservasi", date: action.date, time: action.time, partySize: Number(action.partySize) };
}

function readStoredHistory(): ChatMessage[] {
  try {
    const raw = JSON.parse(sessionStorage.getItem(CHAT_HISTORY_KEY) ?? "null");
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

export default function ChatbotWidget() {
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

  useEffect(() => {
    if (wasOpen.current && !open) trigger.current?.focus();
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    setMessages(readStoredHistory());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const completed = messages.filter((item) => item.content.trim().length > 0).slice(-MAX_STORED_MESSAGES);
    sessionStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(completed));
  }, [hydrated, messages]);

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
    sessionStorage.removeItem(CHAT_HISTORY_KEY);
    setMessages([]);
    setReservationAction(null);
    setPending(false);
    setError("");
    composer.current?.focus();
  }

  function useAction(action: ChatAction) {
    if (action.type === "reservation") { setReservationAction(action); return; }
    document.querySelector("#reservasi")?.scrollIntoView({ behavior: "smooth", block: "start" });
    close();
  }

  async function send() {
    if (pending || !input.trim()) return;

    const text = safeChatText(input.trim());
    const requestMessages: ChatMessage[] = [...messages.map(item => item.action?.type === "reservation" ? { ...item, action: undefined } : item), { role: "user" as const, content: text }].slice(-MAX_STORED_MESSAGES);

    setInput("");
    setError("");
    setReservationAction(null);
    setPending(true);
    setMessages([...requestMessages, { role: "assistant", content: "" }]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const session = await fetch("/chat/session", { method: "POST" });
      if (!session.ok) throw new Error("Sesi chat belum tersedia.");
      const response = await fetch("/chat/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(payload?.message || "Gagal mendapatkan respons dari asisten.");
      }
      const payload = (await response.json()) as { message?: string; actions?: unknown[] };
      if (!payload.message?.trim()) throw new Error("Respons asisten kosong.");
      const diagnostics = Array.isArray((payload as { diagnostics?: unknown }).diagnostics) ? (payload as { diagnostics: { category?: string }[] }).diagnostics : [];
      const failed = ["partial", "unavailable", "timeout"].includes(String((payload as { status?: unknown }).status)) || diagnostics.some(item => typeof item.category === "string" && item.category.startsWith("tool_")) || /(?:belum|tidak) (?:bisa )?(?:memahami|paham)|maksud(?:nya)? belum jelas/i.test(payload.message);
      consecutiveFailures.current = failed ? consecutiveFailures.current + 1 : 0;
      setShowManualFallback(consecutiveFailures.current >= 2);
      const action = Array.isArray(payload.actions) ? payload.actions.map(chatAction).find((item): item is ChatAction => item !== undefined) : undefined;
      setMessages([...requestMessages, { role: "assistant", content: payload.message, action }]);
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
        className="senja-dialog sela-chat-panel"
        ref={dialog}
        onClose={() => { setOpen(false); setReservationAction(null); }}
        aria-labelledby="assistant-heading"
      >
        <header className="sela-chat-header">
          <span className="sela-chat-avatar" aria-hidden="true">
            AI
          </span>
          <div>
            <h2 id="assistant-heading">Asisten AI</h2>
            <p>Asisten restoran</p>
          </div>
          {messages.length > 0 && (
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
              <p>Tanyakan informasi restoran atau reservasi. Jangan kirim data kontak melalui chat.</p>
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
                {item.action && (
                  <div className="sela-chat-actions">
                    <button type="button" onClick={() => useAction(item.action!)}>
                      {item.action.label}
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {pending && !messages[messages.length - 1]?.content && (
            <div className="sela-chat-bubble sela-chat-assistant sela-chat-loading">
              <span>Sedang mengetik…</span>
            </div>
          )}
        </div>

        {reservationAction && <ChatReservationForm key={`${reservationAction.date}-${reservationAction.time}-${reservationAction.partySize}`} action={reservationAction} onClose={close} />}
        <footer className="sela-chat-footer">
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
