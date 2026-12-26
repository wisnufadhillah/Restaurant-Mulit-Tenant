import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { API_ORIGIN, trustedOrigin } from "../../staff-session";
import { chatTenantSlug } from "../session-cookie";

async function forward(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (request.method !== "GET" && !trustedOrigin(request)) return NextResponse.json({ message: "Permintaan ditolak." }, { status: 403, headers });
  let slug = chatTenantSlug(request);
  if (request.method === "POST") {
    try {
      const input = await request.json() as { tenantSlug?: unknown };
      if (typeof input.tenantSlug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.tenantSlug) || input.tenantSlug.length > 80) throw new Error();
      slug = input.tenantSlug;
    } catch { return NextResponse.json({ message: "Restoran tidak valid." }, { status: 400, headers }); }
  }
  if (!slug) return NextResponse.json({ message: "Restoran tidak valid." }, { status: 400, headers });
  const cookieName = `restaurant_chat_${slug}`;
  const values = (await cookies()).getAll(cookieName);
  const token = values.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(values[0].value) ? values[0].value : "";
  if (values.length && !token && request.method !== "DELETE") return NextResponse.json({ message: "Sesi tidak valid. Pilih Mulai sesi baru untuk melanjutkan." }, { status: 403, headers });
  try {
    const response = await fetch(`${API_ORIGIN}/api/v1/chat/session`, { method: request.method, headers: { ...(token ? { cookie: `restaurant_chat=${token}` } : {}), ...(request.method !== "GET" ? { origin: request.headers.get("origin")! } : {}), ...(request.method === "POST" ? { "content-type": "application/json" } : {}) }, ...(request.method === "POST" ? { body: JSON.stringify({ tenantSlug: slug }) } : {}), cache: "no-store", signal: AbortSignal.timeout(5000), redirect: "error" });
    if (!response.ok) return NextResponse.json({ message: response.status === 403 ? "Sesi chat berakhir atau tidak valid." : "Chat belum tersedia. Gunakan halaman restoran dan coba lagi nanti." }, { status: response.status === 403 ? 403 : 503, headers });
    const result = response.status === 204 ? new NextResponse(null, { status: 204, headers }) : NextResponse.json(await response.json(), { headers });
    const raw = response.headers.get("set-cookie");
    if (raw) {
      const match = raw.match(/^restaurant_chat=([A-Za-z0-9_-]{43}|);/);
      if (!match) throw new Error("Invalid cookie response");
      result.cookies.set(cookieName, match[1], { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: match[1] ? 86400 : 0 });
    }
    return result;
  } catch { return NextResponse.json({ message: "Chat belum tersedia. Gunakan halaman restoran dan coba lagi nanti." }, { status: 503, headers }); }
}
export const GET = forward;
export const POST = forward;
export const DELETE = forward;
