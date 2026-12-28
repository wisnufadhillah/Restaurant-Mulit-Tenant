const { test } = require('node:test');
const assert = require('node:assert/strict');
const { KnowledgeRepository } = require('../dist/restaurant/knowledge.repository');

function boundary(rows, tenant = { id: 'tenant-a' }) {
  let rawCalls = 0;
  const repository = Object.create(KnowledgeRepository.prototype);
  repository.db = { $transaction: (callback, options) => {
    assert.equal(options.isolationLevel, 'RepeatableRead');
    return callback({ tenant: { findFirst: async args => { assert.deepEqual(args.where, { slug: 'restaurant-a', status: 'active' }); return tenant; } }, $queryRaw: async (query, ...values) => {
      rawCalls++;
      assert.match(query.join(' '), /d\.active_revision = c\.revision/);
      assert.match(query.join(' '), /r\.status = 'published'/);
      assert.match(query.join(' '), /c\.tenant_id =  ::uuid/);
      assert.deepEqual(values[1], ['kue', 'ulang', 'tahun']);
      assert.equal(values[2], 'tenant-a');
      assert.equal(values[3], false);
      assert.match(values[0], /'kue' \| 'ulang' \| 'tahun'/);
      assert.equal(values[5], 2);
      return rows;
    } });
  } };
  return { repository, rawCalls: () => rawCalls };
}
const row = (overrides = {}) => ({ documentId: 'doc-a', revision: 2, position: 0, title: 'FAQ sintetis', text: 'Kue ulang tahun policy.', rank: 0.2, ...overrides });

test('knowledge search scopes tenant and active published revisions in PostgreSQL, returns only excerpt fields', async () => {
  const db = boundary([row()]);
  const result = await db.repository.search('restaurant-a', 'Kue ulang tahun?');
  assert.equal(db.rawCalls(), 1);
  assert.equal(result.source, 'restaurant_knowledge');
  assert.deepEqual(result.data, [{ documentId: 'doc-a', revision: 2, position: 0, title: 'FAQ sintetis', text: 'Kue ulang tahun policy.' }]);
  assert.equal('tenantId' in result.data[0], false);
});

test('knowledge search returns no evidence below threshold or when query has only stop words', async () => {
  const below = boundary([row({ rank: 0.099 })]);
  assert.deepEqual((await below.repository.search('restaurant-a', 'kue ulang tahun?')).data, []);
  const stop = boundary([]);
  assert.deepEqual((await stop.repository.search('restaurant-a', 'Apa ada di restoran?')).data, []);
  assert.equal(stop.rawCalls(), 0);
});

test('unknown tenant does not run full text query', async () => {
  const db = boundary([], null);
  await assert.rejects(db.repository.search('restaurant-a', 'kue ulang tahun'), /Not Found/);
  assert.equal(db.rawCalls(), 0);
});
