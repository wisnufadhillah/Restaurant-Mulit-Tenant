const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { createDatabaseClient } = require('../dist/database/client');
const { databaseUrl } = require('../dist/database/config');
const { KnowledgePublicationRepository } = require('../dist/restaurant/knowledge-publication.repository');
const { knowledgeContentHash } = require('../dist/restaurant/knowledge-publication');

async function main() {
  if (process.env.ALLOW_LOCAL_KNOWLEDGE_WRITES !== '1') throw new Error('Explicit local knowledge write approval required');
  const target = new URL(databaseUrl());
  if (target.hostname !== '127.0.0.1' || target.port !== '55432' || target.pathname !== '/restaurant') throw new Error('Unapproved knowledge target');
  const documents = JSON.parse(readFileSync(resolve('faq/documents.json'), 'utf8'));
  if (!Array.isArray(documents) || documents.length !== 15) throw new Error('Expected exactly 15 FAQ documents');
  const identities = new Set();
  for (const document of documents) {
    if (!document || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(document.documentId) || identities.has(document.documentId) ||
      document.tenantId !== 'demo-padang' || document.revision !== 1 || document.status !== 'published' || document.isDemo !== true ||
      typeof document.approvedBy !== 'string' || !document.approvedBy.trim() || !Number.isFinite(Date.parse(document.approvedAt)) ||
      !['account', 'delivery', 'facilities', 'location', 'menu', 'payment', 'policy'].includes(document.category)) throw new Error('Invalid FAQ document metadata');
    identities.add(document.documentId);
    knowledgeContentHash(document);
  }

  const db = createDatabaseClient();
  const publication = new KnowledgePublicationRepository();
  try {
    const tenant = await db.tenant.findFirst({ where: { slug: 'demo-padang', status: 'active' }, select: { id: true } });
    if (!tenant) throw new Error('Active demo-padang tenant missing');
    const pending = [];
    for (const document of documents) {
      const existing = await db.knowledgeDocument.findUnique({
        where: { tenantId_id: { tenantId: tenant.id, id: document.documentId } },
        include: { revisions: { where: { revision: document.revision }, include: { chunks: { orderBy: { position: 'asc' } } } } },
      });
      if (existing) {
        const revision = existing.revisions[0];
        const same = existing.category === document.category && existing.isDemo === document.isDemo &&
          existing.activeRevision === document.revision && revision?.status === 'published' && revision.title === document.title &&
          revision.approvedBy === document.approvedBy && revision.contentHash === knowledgeContentHash(document) &&
          revision.chunks.length === document.chunks.length && revision.chunks.every((chunk, index) => chunk.position === document.chunks[index].position && chunk.text === document.chunks[index].text);
        if (!same) throw new Error('Existing FAQ identity has different content or publication state');
      } else pending.push(document);
    }

    await db.$transaction(async tx => {
      for (const document of pending) {
        const contentHash = knowledgeContentHash(document);
        await tx.knowledgeDocument.create({ data: { id: document.documentId, tenantId: tenant.id, category: document.category, isDemo: document.isDemo, lastReviewed: new Date(`${document.lastReviewed}T00:00:00Z`) } });
        await tx.knowledgeDocumentRevision.create({ data: {
          tenantId: tenant.id, documentId: document.documentId, revision: document.revision, title: document.title,
          contentHash,
        } });
        await tx.knowledgeChunk.createMany({ data: document.chunks.map(chunk => ({ tenantId: tenant.id, documentId: document.documentId, revision: document.revision, position: chunk.position, text: chunk.text })) });
        await tx.knowledgeDocumentRevision.update({
          where: { tenantId_documentId_revision: { tenantId: tenant.id, documentId: document.documentId, revision: document.revision } },
          data: { approvedHash: contentHash, approvedBy: document.approvedBy, approvedAt: new Date(document.approvedAt), approvalReference: 'owner-demo-1 approved synthetic demo FAQ content' },
        });
      }
    }, { timeout: 10000 });

    for (const document of pending) await publication.publish(tenant.id, document.documentId, document.revision);
    console.log(JSON.stringify({ tenant: 'demo-padang', documents: documents.length, newlyPublished: pending.length, activePublished: documents.length }));
  } finally {
    await publication.onModuleDestroy();
    await db.$disconnect();
  }
}

main().catch(error => {
  console.error(`FAQ publication failed: ${error.message}`);
  process.exitCode = 1;
});
