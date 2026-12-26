import { NextResponse } from "next/server";
import { trustedOrigin } from "../../../staff-session";
import { proxyOrderRequest } from "../../order-proxy";
import { chatSessionToken } from "../../session-cookie";

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (!trustedOrigin(request)) return NextResponse.json({ message: "Permintaan ditolak." }, { status: 403, headers });
  const { slug, token } = await chatSessionToken(request);
  if (!slug || !token) return NextResponse.json({ message: "Sesi chat berakhir." }, { status: 403, headers });
  return proxyOrderRequest(request, token, "/confirmations", { timeoutMs: 15000, fallbackMessage: "Ringkasan pesanan belum dapat disiapkan." });
}
