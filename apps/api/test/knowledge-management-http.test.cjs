const test = require('node:test');
const assert = require('node:assert/strict');
const { KnowledgeManagementController } = require('../dist/restaurant/knowledge-management.controller');

function setup(role = 'owner', slug = 'restaurant-a') {
  const calls = [];
  const staff = { async authenticate(token, requestedSlug, roles) {
    assert.equal(token, 'A'.repeat(43));
    assert.deepEqual(roles, ['owner']);
    if (requestedSlug !== slug || role !== 'owner') throw new Error('unauthorized');
    return { id: 'staff-a', tenantId: 'tenant-a', username: 'owner-a', role };
  } };
  const repository = Object.fromEntries(['list', 'read', 'createDraft', 'approve', 'publish', 'rollback', 'unpublish'].map(method => [method, async (...args) => { calls.push([method, ...args]); return { ok: true }; }]));
  return { controller: new KnowledgeManagementController(staff, repository), calls };
}
function request(method = 'POST') { return { headers: { cookie: `restaurant_staff=${'A'.repeat(43)}`, origin: 'http://127.0.0.1:3000', 'content-type': 'application/json' }, socket: {} }; }
function response() { const headers = new Map(); return { headers, setHeader(name, value) { headers.set(name, value); } }; }

test('FAQ management derives tenant and actor from owner session for each lifecycle operation', async () => {
  const { controller, calls } = setup();
  await controller.draft('restaurant-a', { documentId: null, category: 'policy', title: 'FAQ', chunks: [] }, request(), response());
  await controller.approve('restaurant-a', 'doc', '2', { reference: 'owner review' }, request(), response());
  await controller.publish('restaurant-a', 'doc', '2', request(), response());
  await controller.rollback('restaurant-a', 'doc', '1', request(), response());
  await controller.unpublish('restaurant-a', 'doc', request(), response());
  assert.deepEqual(calls.map(call => call[0]), ['createDraft', 'approve', 'publish', 'rollback', 'unpublish']);
  assert.equal(calls[0][1], 'tenant-a');
  assert.equal(calls[0][2], 'staff-a');
  assert.equal(calls[1][1], 'tenant-a');
  assert.equal(calls[1][4].id, 'staff-a');
  assert.equal(calls[4][1], 'tenant-a');
});

test('FAQ management rejects a different tenant and non-owner before repository access', async () => {
  for (const [role, slug] of [['staff', 'restaurant-a'], ['owner', 'restaurant-b']]) {
    const { controller, calls } = setup(role, slug);
    await assert.rejects(controller.publish('restaurant-a', 'doc', '1', request(), response()));
    assert.equal(calls.length, 0);
  }
});

test('FAQ reads are owner-only, tenant-scoped, uncached and page-bounded', async () => {
  const { controller, calls } = setup();
  const res = response();
  await controller.list('restaurant-a', '2', request('GET'), res);
  await controller.read('restaurant-a', '11111111-1111-4111-8111-111111111111', request('GET'), res);
  assert.deepEqual(calls.map(call => call[0]), ['list', 'read']);
  assert.equal(calls[0][1], 'tenant-a');
  assert.equal(calls[0][2], 2);
  assert.equal(calls[1][1], 'tenant-a');
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  const { controller: staff } = setup('staff');
  await assert.rejects(staff.list('restaurant-a', '1', request('GET'), response()));
  await assert.rejects(controller.list('restaurant-a', '0', request('GET'), response()));
});
