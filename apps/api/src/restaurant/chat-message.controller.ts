import { BadRequestException, Body, Controller, HttpCode, HttpException, Injectable, Post, Req, Res, ServiceUnavailableException } from "@nestjs/common";
import { ChatSessionsService } from "./chat-sessions.service";
import { chatCookie } from "./chat-session.controller";
import { StaffController, StaffRequest, StaffResponse } from "../auth/staff.controller";
import { StaffService } from "../auth/staff.service";
import { orderActionMatchesRequest, validatedChatActions, validatedChatCards } from "./chat-cards";
import { MenuService } from "../menu/menu.service";

export function redactChat(message: string) {
  const masked = message.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[kontak disamarkan]")
    .replace(/[A-Za-z0-9_-]{24,}/g, "[nilai privat disamarkan]");
  return masked.replace(/\+?\d[\d ()-]{6,}\d/g, (candidate: string, offset: number) => {
    const before = masked[offset - 1] ?? "";
    const after = masked[offset + candidate.length] ?? "";
    const afterNext = masked[offset + candidate.length + 1] ?? "";
    const afterIsSentenceDot = after === "." && !/[\p{L}\p{N}]/u.test(afterNext);
    const standalone = !/[\p{L}\p{N}_+./-]/u.test(before) && (!/[\p{L}\p{N}_+./-]/u.test(after) || afterIsSentenceDot);
    if (standalone && /^(?:20\d{2}-\d{2}-\d{2}|\d{1,2}-\d{1,2}-20\d{2})$/.test(candidate)) {
      const parts = candidate.split("-").map(Number);
      const [year, month, day] = parts[0] >= 2000 ? parts : [parts[2], parts[1], parts[0]];
      const date = new Date(Date.UTC(year, month - 1, day));
      if (date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) return candidate;
    }
    return "[nomor disamarkan]";
  });
}
function isReservationRequest(message: string) {
  return /\b(?:reservasi|booking|pesan\s+meja)\b/i.test(message)
    && !/\b(?:menu|makanan|minuman|harga|porsi|bungkus|pesan(?!\s+meja\b)|pesanan)\b/i.test(message);
}
@Injectable()
export class ConversationTransport {
  async send(body: unknown) {
    const token = process.env.ASSISTANT_GATEWAY_TOKEN;
    if (!token || token.length < 32) throw new ServiceUnavailableException();
    const origin = process.env.ASSISTANT_ORIGIN ?? "http://127.0.0.1:8010";
    const url = new URL(origin);
    if (url.origin !== origin || url.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.username || url.password) throw new ServiceUnavailableException();
    const response = await fetch(`${origin}/turn`, { method: "POST", headers: { "content-type": "application/json", "x-assistant-service-token": token }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000), redirect: "error" });
    if (!response.ok) throw new ServiceUnavailableException();
    const text = await response.text();
    if (Buffer.byteLength(text) > 131072) throw new ServiceUnavailableException();
    const result = JSON.parse(text);
    if (!result || typeof result.message !== "string" || !result.message.trim() || result.message.length > 8000 || !Array.isArray(result.cards) || result.cards.length > 3 || typeof result.status !== "string") throw new ServiceUnavailableException();
    const allowed = new Set(["ok", "timeout", "transport_error", "invalid_request", "authentication", "credit_or_quota", "access_denied", "endpoint_or_model_missing", "rate_limited", "upstream_error", "http_error", "redirect_rejected", "tool_http_error", "tool_timeout", "tool_invalid_response", "tool_transport_error", "budget_exhausted"]);
    const diagnostics = Array.isArray(result.diagnostics) ? result.diagnostics.slice(0, 8).flatMap((entry: unknown) => {
      if (!entry || typeof entry !== "object") return [];
      const e = entry as Record<string, unknown>;
      if (typeof e.category !== "string" || !allowed.has(e.category)) return [];
      const safe: Record<string, string | number | null> = { category: e.category, http_status: Number.isInteger(e.http_status) && Number(e.http_status) >= 100 && Number(e.http_status) <= 599 ? e.http_status as number : null };
      for (const key of ["retry_after_seconds", "rate_limit", "rate_remaining", "rate_reset"]) if (Number.isSafeInteger(e[key]) && Number(e[key]) >= 0 && Number(e[key]) <= 999999999999) safe[key] = e[key] as number;
      if (["platform", "upstream", "unknown"].includes(String(e.limit_scope))) safe.limit_scope = e.limit_scope as string;
      return [safe];
    }) : [];
    return { status: result.status, message: result.message, cards: result.cards as unknown[], actions: result.actions === undefined ? [] : validatedChatActions(result.actions), attempted_requests: Number.isInteger(result.attempted_requests) && result.attempted_requests >= 0 && result.attempted_requests <= 3 ? result.attempted_requests as number : 0, diagnostics };
  }
}
@Controller("chat/messages")
export class ChatMessageController {
  private readonly turns = new Map<string, { count: number; until: number; busy: boolean }>();
  constructor(private readonly sessions: ChatSessionsService, private readonly transport: ConversationTransport, private readonly menu: MenuService) {}
  @Post()
  @HttpCode(200)
  async send(@Body() input: unknown, @Req() request: StaffRequest, @Res({ passthrough: true }) response: StaffResponse) {
    new StaffController({} as StaffService).prepare(request, response, true);
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new BadRequestException();
    const body = input as Record<string, unknown>;
    if (Object.keys(body).join() !== "message" || typeof body.message !== "string" || !body.message.trim() || body.message.length > 2000) throw new BadRequestException();
    const token = chatCookie(request), session = await this.sessions.read(token, "demo-padang");
    const now = Date.now();
    for (const [id, entry] of this.turns) if (!entry.busy && entry.until <= now) this.turns.delete(id);
    const entry = this.turns.get(session.id) ?? { count: 0, until: now + 60000, busy: false };
    if (entry.busy || entry.count >= 5 || this.turns.size >= 1000 && !this.turns.has(session.id)) throw new HttpException("Rate limited", 429);
    entry.count++; entry.busy = true; this.turns.set(session.id, entry);
    const safeMessage = redactChat(body.message.trim());
    try {
      const context = await this.sessions.context(token, session.slug), history = await this.sessions.history(token, session.slug);
      const result = await this.transport.send({ message: safeMessage, tenantSlug: session.slug, sessionId: context.sessionId, context: context.context, history });
      await this.sessions.assertActive(session.id, session.slug);
      const cards = ["ok", "partial"].includes(result.status) ? validatedChatCards(result.cards ?? []) : [];
      let message = redactChat(result.message), actions = ["ok", "partial", "unavailable", "timeout"].includes(result.status) ? validatedChatActions(result.actions ?? []) : [];
      if (actions.some(action => action.type === "order" && !orderActionMatchesRequest(action, safeMessage, history, cards))) {
        message = "Saya belum bisa mencocokkan menu yang diminta dengan katalog aktif. Silakan pilih menu dari kartu menu.";
        actions = actions.filter(action => action.type !== "order");
      }
      await this.sessions.append(token, session.slug, [{ role: "user", content: safeMessage }, { role: "assistant", content: message }]);
      return { status: result.status, message, cards, actions, input: safeMessage, attempted_requests: result.attempted_requests, diagnostics: result.diagnostics };
    } catch {
      try {
        const catalogue = await this.menu.publicList(session.slug).catch(() => null);
        const normalized = safeMessage.toLocaleLowerCase("id-ID");
        const matches = catalogue?.data.filter(entry => normalized.includes(entry.name.toLocaleLowerCase("id-ID"))) ?? [];
        const item = matches[0];
        if (!item && isReservationRequest(safeMessage)) return { status: "partial", message: "Untuk membuat, melihat atau membatalkan reservasi, gunakan form Reservasi pada website. Isi kontak hanya pada form privat, bukan di chat.", cards: [], actions: [{ id: "reservation-form", type: "navigate", label: "Buka form reservasi", target: "#reservasi" }], input: safeMessage };
        if (!catalogue) throw new ServiceUnavailableException();
        if (item && (!item.isAvailable || /\b(?:tersedia|habis|ketersediaan)\b/i.test(safeMessage))) return { status: "partial", message: `${item.name} saat ini ${item.isAvailable ? "tersedia" : "habis"} menurut menu restoran.`, cards: [{ type: "menu", data: catalogue.data }], actions: [{ id: "menu-section", type: "navigate", label: "Lihat menu lengkap", target: "#menu" }], input: safeMessage };
        const match = normalized.match(/\b(\d+|satu|dua|tiga|empat|lima)\s*(?:porsi|bungkus|pcs|buah)?\b/);
        const words: Record<string, number> = { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5 };
        const rawQuantity = match?.[1] ?? "1";
        const quantity = Math.max(1, Math.min(20, words[rawQuantity] ?? Number(rawQuantity)));
        const orderIntent = /\b(?:pesan|memesan|order|siapkan|tambahkan|tambah)\b/i.test(safeMessage);
        if (matches.length && !orderIntent) return { status: "partial", message: matches.map(entry => `${entry.name} Rp${entry.price.toLocaleString("id-ID")}`).join(", ") + ".", cards: [{ type: "menu", data: catalogue.data }], actions: [{ id: "menu-section", type: "navigate", label: "Lihat menu lengkap", target: "#menu" }], input: safeMessage };
        if (matches.length === 1 && orderIntent && Number.isInteger(quantity)) return { status: "partial", message: `${item!.name} Rp${item!.price.toLocaleString("id-ID")}. Usulan ${quantity} porsi siap ditinjau melalui tombol pesanan; belum dibuat.`, cards: [{ type: "menu", data: catalogue.data }], actions: [{ id: `order-${item!.id}`, type: "order", label: `Tambah ${item!.name} ke pesanan`, itemId: item!.id, quantity }], input: safeMessage };
        return { status: "partial", message: "Saya tampilkan menu terbaru agar Anda bisa memilih dan melanjutkan pesanan.", cards: [{ type: "menu", data: catalogue.data }], actions: [{ id: "menu-section", type: "navigate", label: "Lihat menu lengkap", target: "#menu" }], input: safeMessage };
      } catch {
        return { status: "unavailable", message: "Asisten belum tersedia. Silakan gunakan halaman restoran atau coba lagi nanti.", cards: [], actions: [{ id: "reservation-form", type: "navigate", label: "Buka form reservasi", target: "#reservasi" }], input: safeMessage };
      }
    } finally { entry.busy = false; }
  }
}
