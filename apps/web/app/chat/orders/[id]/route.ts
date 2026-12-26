import { NextResponse } from "next/server";
import { API_ORIGIN, trustedOrigin } from "../../../staff-session";
import { chatSessionToken } from "../../session-cookie";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "Cache-Control": "no-store" };
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin !== null && !trustedOrigin(request))) return NextResponse.json({ message: "Permintaan ditolak." }, { status: 403, headers });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ message: "Order tidak ditemukan." }, { status: 404, headers });
  const { slug, token } = await chatSessionToken(request);
  if (!slug || !token) return NextResponse.json({ message: "Sesi chat berakhir." }, { status: 403, headers });
  try {
    const response = await fetch(`${API_ORIGIN}/api/v1/chat/orders/${id}/status`, { method: "GET", headers: { cookie: `restaurant_chat=${token}`, ...(origin !== null ? { origin } : {}) }, cache: "no-store", signal: AbortSignal.timeout(5000), redirect: "error" });
    return NextResponse.json(await response.json(), { status: response.status, headers });
  } catch { return NextResponse.json({ message: "Status pembayaran belum tersedia." }, { status: 503, headers }); }
}
