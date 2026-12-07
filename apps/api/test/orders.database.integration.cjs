const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const net = require('node:net');
const { createApp } = require('../dist/create-app');
const { createDatabaseClient } = require('../dist/database/client');
const { databaseUrl } = require('../dist/database/config');
const { OrdersController } = require('../dist/restaurant/orders.controller');

test('local chat order confirmation creates one PostgreSQL order and verified payment status through HTTP', async t => {
  const database = new URL(databaseUrl());
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(database.hostname), 'integration writes are limited to local PostgreSQL');
  const db = createDatabaseClient(), tenant = await db.tenant.findUnique({ where: { slug: 'demo-padang' }, select: { id: true } });
  assert.ok(tenant, 'demo-padang seed is required');
  const menuItem = await db.menuItem.findFirst({ where: { tenantId: tenant.id, name: 'Dendeng balado', isActive: true, isAvailable: true }, select: { id: true } });
  assert.ok(menuItem, 'Dendeng balado must be active and available');
  const probe = net.createServer();
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const originalEnv = { ...process.env }, originalFetch = global.fetch;
  const serverKey = `test-${randomUUID()}`, signatureSecret = `test-${randomUUID()}`;
  process.env.NODE_ENV = 'test';
  process.env.STAFF_ORIGIN = origin;
  process.env.API_ALLOWED_ORIGINS = origin;
  process.env.PAYMENTS_ENABLED = 'true';
  process.env.MIDTRANS_IS_PRODUCTION = 'false';
  process.env.MIDTRANS_SERVER_KEY = serverKey;
  process.env.MIDTRANS_SIGNATURE_SECRET = signatureSecret;
  let snapCalls = 0;
  global.fetch = async (url, options) => {
    if (String(url).startsWith(origin)) return originalFetch(url, options);
    if (url === 'https://app.sandbox.midtrans.com/snap/v1/transactions') {
      snapCalls++;
      const payload = JSON.parse(options.body);
      return Response.json({ token: `snap-${randomUUID()}`, redirect_url: 'https://app.sandbox.midtrans.com/snap/demo' }, { status: 201 });
    }
    if (String(url).startsWith('https://api.sandbox.midtrans.com/v2/')) {
      const order = await db.order.findUnique({ where: { midtransOrderId: decodeURIComponent(String(url).split('/').at(-2)) } });
      return Response.json({ order_id: order.midtransOrderId, gross_amount: `${order.orderTotal}.00`, currency: 'IDR', status_code: '200', transaction_status: 'settlement' });
    }
    throw new Error('Unexpected outbound request in local integration test');
  };

  const app = await createApp();
  const orderLogs = [];
  app.get(OrdersController).logger = { log: value => orderLogs.push(JSON.parse(value)) };
  await app.listen(port, '127.0.0.1');
  const base = `${origin}/api/v1`;
  let cookie = '', sessionId = '', orderId = '';
  try {
    const sessionResponse = await fetch(`${base}/chat/session`, { method: 'POST', headers: { origin, 'content-type': 'application/json' } });
    assert.equal(sessionResponse.status, 200);
    const setCookie = sessionResponse.headers.getSetCookie?.() ?? [];
    cookie = setCookie.find(value => value.startsWith('restaurant_chat='))?.split(';', 1)[0] ?? '';
    assert.ok(cookie);
    sessionId = (await sessionResponse.json()).data.id;

    const input = { customerName: 'E2E local chatbot', idempotencyKey: randomUUID(), items: [{ id: menuItem.id, quantity: 2 }] };
    const before = await db.order.count({ where: { tenantId: tenant.id } });
    const preview = await fetch(`${base}/chat/orders/confirmations`, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: JSON.stringify(input) });
    assert.equal(preview.status, 201);
    const quote = (await preview.json()).data;
    assert.equal(quote.items[0].quantity, 2);
    assert.equal(quote.total, quote.items[0].price * 2);
    assert.equal(await db.order.count({ where: { tenantId: tenant.id } }), before, 'reviewing a quote must not create an order');

    const response = await fetch(`${base}/chat/orders`, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: JSON.stringify({ ...input, confirmationToken: quote.confirmationToken }) });
    assert.equal(response.status, 201);
    const receipt = (await response.json()).data;
    const traceId = response.headers.get('x-trace-id');
    assert.match(traceId, /^[a-f0-9-]{36}$/i);
    assert.deepEqual(orderLogs.filter(event => event.trace_id === traceId).map(event => event.event), ['order.create.started', 'order.create.finished']);
    assert.equal(snapCalls, 1);
    assert.ok(receipt.snapToken);
    assert.match(receipt.redirectUrl, /^https:\/\/app\.sandbox\.midtrans\.com\//);
    orderId = receipt.id;
    const created = await db.order.findUnique({ where: { id: orderId } });
    assert.equal(created.paymentStatus, 'pending');
    assert.equal(created.status, 'pending');
    assert.equal(created.orderTotal, quote.total);

    const amount = `${created.orderTotal}.00`;
    const notification = { order_id: created.midtransOrderId, status_code: '200', gross_amount: amount, transaction_status: 'settlement' };
    notification.signature_key = createHash('sha512').update(`${notification.order_id}${notification.status_code}${notification.gross_amount}${signatureSecret}`).digest('hex');
    const callback = await fetch(`${base}/chat/orders/notification`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(notification) });
    assert.equal(callback.status, 200);
    const settled = await db.order.findUnique({ where: { id: orderId } });
    assert.equal(settled.paymentStatus, 'settlement');
    assert.equal(settled.status, 'confirmed');
    assert.equal(await db.orderPaymentEvent.count({ where: { orderId } }), 1);
    t.diagnostic(JSON.stringify({ trace_id: traceId, orderLogs: orderLogs.filter(event => event.trace_id === traceId), row: { id: settled.id, status: settled.status, paymentStatus: settled.paymentStatus, orderTotal: settled.orderTotal, sessionId }, receipt: { id: receipt.id, code: receipt.code }, midtransOrderId: settled.midtransOrderId, providerMode: 'stubbed Midtrans sandbox contract' }));
  } finally {
    if (orderId) {
      await db.orderPaymentEvent.deleteMany({ where: { orderId } });
      await db.order.deleteMany({ where: { id: orderId, tenantId: tenant.id } });
    }
    if (sessionId) {
      await db.orderConfirmation.deleteMany({ where: { tenantId: tenant.id, chatSessionId: sessionId } });
      await db.chatSession.deleteMany({ where: { id: sessionId, tenantId: tenant.id } });
    }
    await app.close();
    await db.$disconnect();
    global.fetch = originalFetch;
    process.env = originalEnv;
  }
});
