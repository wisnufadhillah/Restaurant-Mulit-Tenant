import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleDestroy } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { createDatabaseClient } from "../database/client";
import { knowledgeContentHash } from "./knowledge-publication";
import { KnowledgePublicationRepository } from "./knowledge-publication.repository";

const CATEGORIES = new Set(["account", "delivery", "facilities", "location", "menu", "payment", "policy"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function content(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new BadRequestException();
  const value = input as Record<string, unknown>;
  if (typeof value.title !== "string" || !value.title.trim() || value.title.length > 200 || !Array.isArray(value.chunks) || value.chunks.length < 1 || value.chunks.length > 100) throw new BadRequestException();
  const chunks = value.chunks.map((raw, position) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).sort().join() !== "position,text") throw new BadRequestException();
    const chunk = raw as Record<string, unknown>;
    if (chunk.position !== position || typeof chunk.text !== "string" || !chunk.text.trim() || chunk.text.length > 2000) throw new BadRequestException();
    return { position, text: chunk.text };
  });
  return { title: value.title as string, chunks };
}

@Injectable()
export class KnowledgeManagementRepository implements OnModuleDestroy {
  private readonly db = createDatabaseClient();
  constructor(private readonly publication: KnowledgePublicationRepository) {}

  async list(tenantId: string, page: number) {
    const pageSize = 50;
    const [total, documents] = await this.db.$transaction([
      this.db.knowledgeDocument.count({ where: { tenantId } }),
      this.db.knowledgeDocument.findMany({
        where: { tenantId }, orderBy: [{ lastReviewed: "desc" }, { id: "asc" }],
        skip: (page - 1) * pageSize, take: pageSize,
        select: { id: true, tenantId: true, activeRevision: true, category: true, isDemo: true, lastReviewed: true,
          revisions: { orderBy: { revision: "desc" }, take: 1, select: { revision: true, title: true, status: true, approvedAt: true, publishedAt: true } } },
      }),
    ]);
    return { data: documents.map(({ revisions, ...document }) => ({ ...document, latest: revisions[0] ?? null })), total, page, pageSize };
  }

  async read(tenantId: string, documentId: string) {
    if (!UUID.test(documentId)) throw new NotFoundException();
    const document = await this.db.knowledgeDocument.findUnique({
      where: { tenantId_id: { tenantId, id: documentId } },
      select: { id: true, category: true, isDemo: true, activeRevision: true, lastReviewed: true,
        revisions: { orderBy: { revision: "desc" }, select: { revision: true, title: true, status: true, approvedBy: true, approvedAt: true, approvalReference: true, publishedAt: true, chunks: { orderBy: { position: "asc" }, select: { position: true, text: true } } } } },
    });
    if (!document) throw new NotFoundException();
    return document;
  }

  async createDraft(tenantId: string, actorId: string, input: unknown) {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new BadRequestException();
    const value = input as Record<string, unknown>;
    if (Object.keys(value).sort().join() !== "category,chunks,documentId,title" || typeof value.category !== "string" || !CATEGORIES.has(value.category) || (value.documentId !== null && typeof value.documentId !== "string") || (typeof value.documentId === "string" && !UUID.test(value.documentId))) throw new BadRequestException();
    const body = content({ title: value.title, chunks: value.chunks });
    const id = typeof value.documentId === "string" ? value.documentId : randomUUID();
    return this.db.$transaction(async tx => {
      const previous = await tx.knowledgeDocument.findUnique({ where: { tenantId_id: { tenantId, id } }, select: { id: true, category: true, isDemo: true } });
      if (!previous && value.documentId !== null) throw new NotFoundException();
      if (previous?.isDemo && process.env.NODE_ENV === "production") throw new ConflictException();
      if (previous && previous.category !== value.category) throw new ConflictException("Document category cannot change in a revision");
      const revision = previous ? (await tx.knowledgeDocumentRevision.aggregate({ where: { tenantId, documentId: id }, _max: { revision: true } }))._max.revision! + 1 : 1;
      if (!previous) await tx.knowledgeDocument.create({ data: { id, tenantId, category: value.category as string, isDemo: false, lastReviewed: new Date() } });
      const contentHash = knowledgeContentHash(body);
      await tx.knowledgeDocumentRevision.create({ data: { tenantId, documentId: id, revision, title: body.title, contentHash, chunks: { create: body.chunks.map(chunk => ({ tenantId, documentId: id, revision, ...chunk })) } } });
      await tx.operationalAudit.create({ data: { tenantId, staffId: actorId, action: `knowledge.draft.created:${id}:${revision}` } });
      return { documentId: id, revision, status: "draft" };
    }, { isolationLevel: "Serializable", maxWait: 2000, timeout: 5000 });
  }

  async approve(tenantId: string, documentId: string, revision: number, actor: { id: string; username: string }, reference: unknown) {
    if (!UUID.test(documentId) || !Number.isSafeInteger(revision) || revision < 1 || typeof reference !== "string" || !reference.trim() || reference.length > 200 || /owner-demo-/i.test(reference)) throw new BadRequestException();
    return this.db.$transaction(async tx => {
      const row = await tx.knowledgeDocumentRevision.findUnique({ where: { tenantId_documentId_revision: { tenantId, documentId, revision } }, include: { chunks: { orderBy: { position: "asc" } } } });
      if (!row) throw new NotFoundException();
      if (row.status !== "draft" || row.approvedAt) throw new ConflictException();
      const hash = knowledgeContentHash(row);
      await tx.knowledgeDocumentRevision.update({ where: { tenantId_documentId_revision: { tenantId, documentId, revision } }, data: { approvedHash: hash, approvedBy: actor.username, approvedAt: new Date(), approvalReference: reference.trim() } });
      await tx.operationalAudit.create({ data: { tenantId, staffId: actor.id, action: `knowledge.approved:${documentId}:${revision}` } });
      return { documentId, revision, status: "approved" };
    }, { isolationLevel: "Serializable", maxWait: 2000, timeout: 5000 });
  }

  async publish(tenantId: string, documentId: string, revision: number, actorId: string) {
    return this.publication.publish(tenantId, documentId, revision, actorId);
  }

  async rollback(tenantId: string, documentId: string, revision: number, actorId: string) {
    return this.publication.publish(tenantId, documentId, revision, actorId, "rollback");
  }

  async unpublish(tenantId: string, documentId: string, actorId: string) {
    await this.publication.unpublish(tenantId, documentId, actorId);
    return { documentId, status: "unpublished" };
  }

  async onModuleDestroy() { await this.db.$disconnect(); }
}
