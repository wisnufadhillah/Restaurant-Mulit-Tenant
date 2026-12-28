const test = require('node:test');
const assert = require('node:assert/strict');
const { KnowledgeManagementRepository } = require('../dist/restaurant/knowledge-management.repository');

function repository({ count = 1, documents = [], document = null } = {}) {
  const calls = [];
  const value = Object.create(KnowledgeManagementRepository.prototype);
  value.db = {
    $transaction: promises => Promise.all(promises),
    knowledgeDocument: {
      count: async args => { calls.push(['count', args]); return count; },
      findMany: async args => { calls.push(['list', args]); return documents; },
      findUnique: async args => { calls.push(['read', args]); return document; },
    },
  };
  return { value, calls };
}

test('owner FAQ listing pages documents inside tenant scope and presents only the newest revision summary', async () => {
  const latest = { revision: 3, title: 'Parkir', status: 'draft', approvedAt: null, publishedAt: null };
  const { value, calls } = repository({ count: 51, documents: [{ id: 'doc', tenantId: 'tenant-a', category: 'facilities', isDemo: false, activeRevision: 2, lastReviewed: '2026-12-25', revisions: [latest] }] });
  const result = await value.list('tenant-a', 2);
  assert.equal(result.total, 51); assert.equal(result.page, 2); assert.equal(result.pageSize, 50);
  assert.deepEqual(result.data[0].latest, latest);
  assert.equal('revisions' in result.data[0], false);
  assert.equal(calls[0][1].where.tenantId, 'tenant-a');
  assert.equal(calls[1][1].where.tenantId, 'tenant-a');
  assert.equal(calls[1][1].skip, 50); assert.equal(calls[1][1].take, 50);
});

test('owner FAQ detail uses a composite tenant/document lookup and returns not found for invalid or foreign IDs', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const detail = { id, category: 'facilities', isDemo: false, activeRevision: 1, revisions: [] };
  const { value, calls } = repository({ document: detail });
  assert.equal(await value.read('tenant-a', id), detail);
  assert.deepEqual(calls[0][1].where, { tenantId_id: { tenantId: 'tenant-a', id } });
  await assert.rejects(value.read('tenant-a', 'not-a-uuid'), /Not Found/);
});
