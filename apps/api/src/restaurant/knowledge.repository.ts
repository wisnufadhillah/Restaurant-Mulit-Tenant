import { Injectable, NotFoundException, OnModuleDestroy } from "@nestjs/common";
import { createDatabaseClient } from "../database/client";
import { KnowledgeRevision } from "./knowledge-search";

export function demoKnowledgeEnabled(environment = process.env) {
  return environment.NODE_ENV !== "production" && environment.KNOWLEDGE_INCLUDE_DEMO === "true";
}
export function publishedKnowledgeWhere(environment = process.env) {
  const includeDemo = demoKnowledgeEnabled(environment);
  return { activeRevision: { not: null }, ...(includeDemo ? {} : { isDemo: false }) };
}

@Injectable()
export class KnowledgeRepository implements OnModuleDestroy {
  private readonly db = createDatabaseClient();
  search(slug: string, query: string) {
    return this.db.$transaction(async tx => {
      const tenant = await tx.tenant.findFirst({ where: { slug, status: "active" }, select: { id: true } });
      if (!tenant) throw new NotFoundException();
      const stopWords = new Set(["ada", "adalah", "apa", "apakah", "bagaimana", "berapa", "boleh", "dan", "di", "dengan", "dari", "ini", "itu", "ke", "kapan", "mana", "mau", "nya", "restoran", "saya", "untuk", "yang"]);
      const terms = [...new Set((query.normalize("NFKC").toLocaleLowerCase("id-ID").match(/[\p{L}\p{N}]+/gu) ?? []).filter(term => term.length > 1 && !stopWords.has(term)))].slice(0, 32);
      const tsQuery = terms.map(term => `'${term.replace(/'/g, "''")}'`).join(" | ");
      const minimumMatches = terms.length === 1 ? 1 : Math.max(2, Math.ceil(terms.length / 2));
      const includeDemo = demoKnowledgeEnabled();
      const rows = tsQuery ? await tx.$queryRaw<(KnowledgeRevision["chunks"][number] & { documentId: string; revision: number; title: string; rank: number })[]>`
        SELECT c.document_id AS "documentId", c.revision, r.title, c.position, c.text,
          ts_rank_cd(to_tsvector('simple', c.text), to_tsquery('simple', ${tsQuery})) AS rank
        FROM knowledge_chunks c
        JOIN knowledge_documents d ON d.tenant_id = c.tenant_id AND d.id = c.document_id AND d.active_revision = c.revision
        JOIN knowledge_document_revisions r ON r.tenant_id = c.tenant_id AND r.document_id = c.document_id AND r.revision = c.revision AND r.status = 'published'
        CROSS JOIN LATERAL (SELECT count(*) AS matched FROM unnest(${terms}::text[]) AS token(term)
          WHERE to_tsvector('simple', c.text) @@ plainto_tsquery('simple', token.term)) coverage
        WHERE c.tenant_id = ${tenant.id}::uuid AND (${includeDemo}::boolean OR d.is_demo = FALSE)
          AND to_tsvector('simple', c.text) @@ to_tsquery('simple', ${tsQuery})
          AND coverage.matched >= ${minimumMatches}
        ORDER BY rank DESC, c.document_id, c.position LIMIT 3` : [];
      const result = { data: rows.filter(row => row.rank >= 0.1).map(({ documentId, revision, position, title, text }) => ({ documentId, revision, position, title, text })), source: "restaurant_knowledge" as const };
      if (Buffer.byteLength(JSON.stringify(result), "utf8") > 24000) throw new Error("Knowledge response limit exceeded");
      return result;
    }, { isolationLevel: "RepeatableRead", maxWait: 2000, timeout: 5000 });
  }
  async onModuleDestroy() { await this.db.$disconnect(); }
}
