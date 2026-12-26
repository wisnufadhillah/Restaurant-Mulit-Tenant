import { forwardKnowledge } from "../../../../../knowledge-proxy";

type Context = { params: Promise<{ documentId: string; revision: string; action: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: Context) {
  const { documentId, revision, action } = await params;
  if (!UUID.test(documentId) || !/^\d{1,9}$/.test(revision) || Number(revision) < 1 || !["approve", "publish", "rollback"].includes(action)) return Response.json({ message: "Aksi revisi tidak valid." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return forwardKnowledge(request, `documents/${documentId}/revisions/${revision}/${action}`);
}
