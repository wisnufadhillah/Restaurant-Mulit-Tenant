import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { trustedOrigin } from "../../../staff-session";
import { proxyOrderRequest } from "../../order-proxy";

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (!trustedOrigin(request)) return NextResponse.json({ message: "Permintaan ditolak." }, { status: 403, headers });
  const values = (await cookies()).getAll("restaurant_chat");
  if (values.length !== 1 || !/^[A-Za-z0-9_-]{43}$/.test(values[0].value)) return NextResponse.json({ message: "Sesi chat berakhir." }, { status: 403, headers });
  return proxyOrderRequest(request, values[0].value, "/confirmations", { timeoutMs: 15000, fallbackMessage: "Ringkasan pesanan belum dapat disiapkan." });
}
