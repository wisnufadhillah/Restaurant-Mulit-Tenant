import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { API_ORIGIN, trustedOrigin } from "../../staff-session";
const SLUG = process.env.RESERVATION_TENANT_SLUG ?? "demo-padang";
if (SLUG.length > 80 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(SLUG)) throw new Error("Invalid reservation tenant configuration");
const CREATOR = `restaurant_reservation_${SLUG}`;
export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (!trustedOrigin(request)) return NextResponse.json({ message: "Permintaan ditolak." }, { status: 403, headers });
  const values = (await cookies()).getAll("restaurant_chat");
  if (values.length !== 1 || !/^[A-Za-z0-9_-]{43}$/.test(values[0].value)) return NextResponse.json({ message: "Sesi chat berakhir. Mulai sesi baru." }, { status: 403, headers });
  try {
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return NextResponse.json({ message: "Pesan tidak valid." }, { status: 400, headers });
    const text = await request.text();
    if (Buffer.byteLength(text) > 8192) return NextResponse.json({ message: "Pesan terlalu panjang." }, { status: 400, headers });
    const store = await cookies();
    const creator = store.getAll(CREATOR);
    if (creator.length > 1 || (creator.length === 1 && !/^[A-Za-z0-9_-]{43}$/.test(creator[0].value))) return NextResponse.json({ message: "Sesi reservasi tidak valid." }, { status: 403, headers });
    const response = await fetch(`${API_ORIGIN}/api/v1/chat/messages`, { method: "POST", headers: { origin: request.headers.get("origin")!, cookie: `restaurant_chat=${values[0].value}`, ...(creator.length ? { "x-reservation-session": creator[0].value } : {}), "content-type": "application/json" }, body: text, cache: "no-store", signal: AbortSignal.timeout(31000), redirect: "error" });
    if (!response.ok) return NextResponse.json({ message: response.status === 429 ? "Terlalu banyak pesan. Tunggu sebentar lalu coba lagi." : response.status === 403 ? "Sesi chat berakhir. Mulai sesi baru." : "Pesan belum dapat diproses. Gunakan halaman restoran atau coba lagi." }, { status: [400, 403, 429].includes(response.status) ? response.status : 503, headers });
    const result = NextResponse.json(await response.json(), { headers });
    for (const raw of response.headers.getSetCookie()) {
      const match = raw.match(/^([a-z0-9_-]+)=([A-Za-z0-9_-]{43});/i);
      if (!match || ![CREATOR, `${CREATOR}_management`].includes(match[1])) return NextResponse.json({ message: "Receipt privat belum dapat disiapkan." }, { status: 503, headers });
      result.cookies.set(match[1], match[2], { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: match[1] === CREATOR ? "/" : "/reservation", maxAge: match[1] === CREATOR ? 2764800 : 1800 });
    }
    return result;
  } catch { return NextResponse.json({ message: "Asisten belum tersedia. Gunakan halaman restoran atau coba lagi nanti." }, { status: 503, headers }); }
}
