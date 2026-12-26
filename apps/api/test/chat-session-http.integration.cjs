const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { createApp } = require('../dist/create-app');
const { ChatSessionsService } = require('../dist/restaurant/chat-sessions.service');

test('chat cookie session reuses valid context and revokes without exposing bearer in JSON', async () => {
  const app = await createApp();
  try {
    await app.listen(0, '127.0.0.1'); const base = `${await app.getUrl()}/api/v1/chat/session`;
    assert.equal((await fetch(base)).status, 403);
    assert.equal((await fetch(base, { method: 'POST' })).status, 403);
    const create = await fetch(base, { method: 'POST', headers: { origin: 'http://127.0.0.1:3000', 'content-type': 'application/json' }, body: JSON.stringify({ tenantSlug: 'demo-padang' }) });
    assert.equal(create.status, 200);
    const raw = create.headers.get('set-cookie');
    assert.ok(raw.includes('HttpOnly') && raw.includes('SameSite=Strict'));
    const cookie = raw.split(';')[0], body = await create.json();
    assert.equal(body.data.token, undefined);
    assert.ok(!JSON.stringify(body).includes(cookie.slice(cookie.indexOf('=') + 1)));
    const messageBase = `${await app.getUrl()}/api/v1/chat/messages`;
    assert.equal((await fetch(messageBase, { method: 'POST' })).status, 403);
    const read = await fetch(base, { headers: { cookie } }); assert.equal(read.status, 200);
    assert.deepEqual(await read.json(), body);
    const reuse = await fetch(base, { method: 'POST', headers: { cookie, origin: 'http://127.0.0.1:3000', 'content-type': 'application/json' }, body: JSON.stringify({ tenantSlug: 'demo-padang' }) });
    assert.deepEqual(await reuse.json(), body); assert.equal(reuse.headers.get('set-cookie'), null);
    const stale = await fetch(base, { method: 'POST', headers: { cookie: `restaurant_chat=${randomBytes(32).toString('base64url')}`, origin: 'http://127.0.0.1:3000', 'content-type': 'application/json' }, body: JSON.stringify({ tenantSlug: 'demo-padang' }) });
    assert.equal(stale.status, 200); assert.ok(stale.headers.get('set-cookie')?.includes('restaurant_chat='));
    assert.equal((await fetch(base, { headers: { cookie: `${cookie}; ${cookie}` } })).status, 403);
    assert.equal((await fetch(base, { method: 'DELETE', headers: { cookie, origin: 'https://other.example' } })).status, 403);
    assert.equal((await fetch(base, { method: 'DELETE', headers: { cookie, origin: 'http://127.0.0.1:3000' } })).status, 204);
    assert.equal((await fetch(base, { headers: { cookie } })).status, 403);
    assert.equal((await fetch(base, { method: 'DELETE', headers: { cookie, origin: 'http://127.0.0.1:3000' } })).status, 204);
    assert.equal((await fetch(base, { method: 'DELETE', headers: { origin: 'http://127.0.0.1:3000' } })).status, 204);
  } finally { await app.close(); }
});

test('chat tenant selection creates public sessions but cannot reuse a session under another tenant', async () => {
  const app = await createApp();
  try {
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1/chat/session`;
    const create = async tenantSlug => fetch(base, { method: 'POST', headers: { origin: 'http://127.0.0.1:3000', 'content-type': 'application/json' }, body: JSON.stringify({ tenantSlug }) });
    const first = await create('demo-padang'), second = await create('demo-keluarga');
    assert.equal(first.status, 200); assert.equal(second.status, 200);
    const firstCookie = first.headers.get('set-cookie').split(';')[0];
    const secondCookie = second.headers.get('set-cookie').split(';')[0];
    assert.notEqual(firstCookie, secondCookie);
    const sessions = new ChatSessionsService();
    try { await assert.rejects(sessions.read(firstCookie.split('=')[1], 'demo-keluarga')); }
    finally { await sessions.onModuleDestroy(); }
    assert.equal((await fetch(base, { headers: { cookie: firstCookie } })).status, 200);
    assert.equal((await fetch(`${await app.getUrl()}/api/v1/chat/messages`, { method: 'POST', headers: { cookie: firstCookie, origin: 'http://127.0.0.1:3000', 'content-type': 'application/json' }, body: JSON.stringify({ message: 'menu?', tenantSlug: 'demo-keluarga' }) })).status, 400);
    assert.equal((await create('other-tenant-missing')).status, 404);
  } finally { await app.close(); }
});
