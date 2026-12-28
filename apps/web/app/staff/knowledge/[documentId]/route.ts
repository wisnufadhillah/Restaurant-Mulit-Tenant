import { forwardKnowledge } from "../../knowledge-proxy";

type Context = { params: Promise<{ documentId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request, { params }: Context) {
  const { documentId } = await params;
  if (!UUID.test(documentId)) return Response.json({ message: "FAQ tidak ditemukan." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return forwardKnowledge(request, `documents/${documentId}`);
}

export async function DELETE(request: Request, { params }: Context) {
  const { documentId } = await params;
  if (!UUID.test(documentId)) return Response.json({ message: "FAQ tidak ditemukan." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return forwardKnowledge(request, `documents/${documentId}`);
}
