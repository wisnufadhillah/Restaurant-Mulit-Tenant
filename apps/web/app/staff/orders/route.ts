import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { API_ORIGIN, SESSION_COOKIE, TENANT_COOKIE, trustedOrigin } from "../../staff-session";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const fail = (status: number, message: string) => NextResponse.json({ message }, { status, headers });
  const store = await cookies(), tokens = store.getAll(SESSION_COOKIE), tenants = store.getAll(TENANT_COOKIE);
  const token = tokens.length === 1 ? tokens[0].value : "", slug = tenants.length === 1 ? tenants[0].value : "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || slug.length > 80 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return fail(401, "Sesi berakhir. Masuk kembali.");
  const params = new URL(request.url).searchParams;
  if ([...params.keys()].some(key => !["date", "paymentStatus", "page", "id"].includes(key) || params.getAll(key).length !== 1)) return fail(400, "Filter tidak valid.");
  const id = params.get("id");
  if (params.has("id") && (!id || params.size !== 1 || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))) return fail(400, "Pesanan tidak valid.");
  try {
    const response = await fetch(`${API_ORIGIN}/api/v1/staff/tenants/${slug}/orders${id ? `/${id}` : `?${params}`}`, { headers: { cookie: `restaurant_staff=${token}` }, cache: "no-store", signal: AbortSignal.timeout(6000), redirect: "error" });
    if (!response.ok) return fail([400, 401, 403, 404].includes(response.status) ? response.status : 503, response.status === 404 ? "Pesanan tidak ditemukan." : response.status === 401 ? "Sesi berakhir. Masuk kembali." : response.status === 400 ? "Periksa filter tanggal, pembayaran dan halaman." : "Data pesanan belum dapat dimuat. Coba lagi.");
    return NextResponse.json(await response.json(), { headers });
  } catch { return fail(503, "Data pesanan belum dapat dimuat. Coba lagi."); }
}

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const fail = (status: number, message: string) => NextResponse.json({ message }, { status, headers });
  if (request.headers.get("sec-fetch-site") === "cross-site" || !trustedOrigin(request)) return fail(403, "Permintaan ditolak.");
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return fail(403, "Permintaan ditolak.");
  const store = await cookies(), tokens = store.getAll(SESSION_COOKIE), tenants = store.getAll(TENANT_COOKIE);
  const token = tokens.length === 1 ? tokens[0].value : "", slug = tenants.length === 1 ? tenants[0].value : "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || slug.length > 80 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return fail(401, "Sesi berakhir. Masuk kembali.");
  let input: unknown;
  try { input = await request.json(); } catch { return fail(400, "Permintaan tidak valid."); }
  if (!input || typeof input !== "object" || Array.isArray(input)) return fail(400, "Transisi pesanan tidak valid.");
  const data = input as Record<string, unknown>;
  if (Object.keys(data).sort().join() !== "id,to" || typeof data.id !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(data.id) || !["preparing", "ready", "completed"].includes(String(data.to))) return fail(400, "Transisi pesanan tidak valid.");
  try {
    const response = await fetch(`${API_ORIGIN}/api/v1/staff/tenants/${slug}/orders/${data.id}/transitions`, { method: "POST", headers: { cookie: `restaurant_staff=${token}`, origin: request.headers.get("origin")!, "content-type": "application/json" }, body: JSON.stringify({ to: data.to }), cache: "no-store", signal: AbortSignal.timeout(6000), redirect: "error" });
    if (!response.ok) return fail([400, 401, 403, 404, 409].includes(response.status) ? response.status : 503, response.status === 404 ? "Pesanan tidak ditemukan." : response.status === 409 ? "Status pesanan berubah. Muat ulang lalu coba lagi." : response.status === 400 ? "Transisi pesanan tidak valid." : response.status === 401 ? "Sesi berakhir. Masuk kembali." : "Status pesanan belum dapat diperbarui. Coba lagi.");
    return NextResponse.json(await response.json(), { headers });
  } catch { return fail(503, "Status pesanan belum dapat diperbarui. Coba lagi."); }
}
