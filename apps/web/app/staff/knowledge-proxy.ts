import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { API_ORIGIN, SESSION_COOKIE, TENANT_COOKIE, trustedOrigin } from "../staff-session";

export async function forwardKnowledge(request: Request, path: string) {
  const headers = { "Cache-Control": "no-store" };
  const mutation = request.method !== "GET";
  if (mutation && !trustedOrigin(request)) return NextResponse.json({ message: "Permintaan ditolak." }, { status: 403, headers });
  const store = await cookies(), tokens = store.getAll(SESSION_COOKIE), tenants = store.getAll(TENANT_COOKIE);
  const token = tokens.length === 1 ? tokens[0].value : "", slug = tenants.length === 1 ? tenants[0].value : "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) return NextResponse.json({ message: "Sesi berakhir. Masuk kembali." }, { status: 401, headers });
  try {
    let body: string | undefined;
    if (mutation) {
      if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return NextResponse.json({ message: "Gunakan data JSON." }, { status: 400, headers });
      body = await request.text();
      if (Buffer.byteLength(body) > 256_000) return NextResponse.json({ message: "Isi FAQ terlalu besar." }, { status: 413, headers });
    }
    const upstream = await fetch(`${API_ORIGIN}/api/v1/staff/tenants/${slug}/knowledge/${path}`, {
      method: request.method, headers: { cookie: `restaurant_staff=${token}`, ...(body !== undefined ? { "content-type": "application/json", origin: request.headers.get("origin")! } : {}) },
      body, cache: "no-store", signal: AbortSignal.timeout(7000), redirect: "error",
    });
    if (!upstream.ok) {
      const status = [400, 401, 403, 404, 409, 413].includes(upstream.status) ? upstream.status : 503;
      const messages: Record<number, string> = { 400: "Periksa kembali isi FAQ dan batas panjangnya.", 401: "Sesi berakhir. Masuk kembali.", 403: "Pengelolaan FAQ hanya tersedia untuk pemilik restoran.", 404: "FAQ atau revisi tidak ditemukan.", 409: "Status FAQ berubah. Muat ulang sebelum melanjutkan.", 413: "Isi FAQ terlalu besar." };
      return NextResponse.json({ message: messages[status] ?? "Layanan FAQ belum tersedia. Coba lagi." }, { status, headers });
    }
    if (upstream.status === 204) return new NextResponse(null, { status: 204, headers });
    return NextResponse.json(await upstream.json(), { status: upstream.status, headers });
  } catch {
    return NextResponse.json({ message: "Layanan FAQ belum tersedia. Periksa koneksi lalu coba lagi." }, { status: 503, headers });
  }
}
