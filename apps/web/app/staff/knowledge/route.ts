import { forwardKnowledge } from "../knowledge-proxy";

export async function GET(request: Request) {
  const page = new URL(request.url).searchParams.get("page") ?? "1";
  if (!/^\d{1,6}$/.test(page) || Number(page) < 1) return Response.json({ message: "Halaman tidak valid." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  return forwardKnowledge(request, `documents?page=${page}`);
}

export function POST(request: Request) {
  return forwardKnowledge(request, "documents");
}
