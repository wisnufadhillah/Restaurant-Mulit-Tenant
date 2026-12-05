const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { ChatMessageController, redactChat } = require('../dist/restaurant/chat-message.controller');
const { ChatSessionsService } = require('../dist/restaurant/chat-sessions.service');

test('chat turn binds server context, redacts input and fails safely without retries', async () => {
  const old = process.env.INTERNAL_CONTEXT_SECRET;
  process.env.INTERNAL_CONTEXT_SECRET = randomBytes(32).toString('base64url');
  try {
    assert.ok(!redactChat('Kontak synthetic@example.test +6281234567890').includes('synthetic@example.test'));
    const sessions = new ChatSessionsService(), session = await sessions.create('demo-padang');
    const request = { headers: { origin: 'http://127.0.0.1:3000', cookie: `restaurant_chat=${session.token}` }, socket: {} }, response = { setHeader() {} };
    let calls = 0;
    const transport = { async send(body) { calls++; assert.equal(body.tenantSlug, 'demo-padang'); assert.ok(!body.message.includes('synthetic@example.test')); return { status: 'ok', message: 'Info dari tool', cards: [] }; } };
    const controller = new ChatMessageController(sessions, transport, { publicList: async () => { throw new Error('Synthetic menu failure'); } });
    const result = await controller.send({ message: 'Alamat? Kontak synthetic@example.test' }, request, response);
    assert.equal(result.status, 'ok'); assert.equal(calls, 1); assert.ok(!result.input.includes('synthetic@example.test'));
    transport.send = async () => ({ status: 'partial', message: 'Data API; jawaban terganggu.', cards: [{ type: 'menu', data: [{ id: 'synthetic', name: 'Rendang', description: 'Demo', price: 35000, isAvailable: false }] }] });
    const partial = await controller.send({ message: 'Menu yang tersedia?' }, request, response);
    assert.equal(partial.status, 'partial');
    assert.equal(partial.cards[0].data[0].price, 35000);
    transport.send = async () => { calls++; throw new Error('Synthetic dependency failure'); };
    assert.equal((await controller.send({ message: 'Info?' }, request, response)).status, 'unavailable');
    assert.equal(calls, 2);
    await assert.rejects(controller.send({ message: 'Info?', tenantSlug: 'other' }, request, response));
    await sessions.revoke(session.token, 'demo-padang');
    await assert.rejects(controller.send({ message: 'Info?' }, request, response));
  } finally { if (old === undefined) delete process.env.INTERNAL_CONTEXT_SECRET; else process.env.INTERNAL_CONTEXT_SECRET = old; }
});

test('confirmed reservation context stays out of chat history and returns receipt cookies', async () => {
  const old = process.env.INTERNAL_CONTEXT_SECRET; process.env.INTERNAL_CONTEXT_SECRET = randomBytes(32).toString('base64url');
  try {
    const sessions = new ChatSessionsService(), session = await sessions.create('demo-padang');
    const request = { headers: { origin: 'http://127.0.0.1:3000', cookie: `restaurant_chat=${session.token}`, 'x-reservation-session': 'C'.repeat(43) }, socket: {} }, headers = {};
    const response = { setHeader(name, value) { headers[name] = value; } };
    const phone = '+6281234567890';
    const transport = { async send(body) {
      assert.ok(!JSON.stringify(body.message).includes(phone));
      assert.equal(body.reservationContext.guestPhone, phone);
      assert.equal(body.reservationContext.creatorToken, 'C'.repeat(43));
      assert.equal(body.reservationContext.nonce, 'N'.repeat(43));
      return { status: 'ok', message: 'Reservasi berhasil dibuat.', cards: [], reservation: { referenceCode: 'synthetic-ref', startAt: '2026-12-20T12:00:00.000Z', endAt: '2026-12-20T13:30:00.000Z', timezone: 'Asia/Jakarta', partySize: 2, status: 'confirmed', creatorToken: 'C'.repeat(43), managementToken: 'B'.repeat(43), idempotencyKey: body.reservationContext.idempotencyKey }, attempted_requests: 2, diagnostics: [] };
    } };
    const controller = new ChatMessageController(sessions, transport, {});
    const result = await controller.send({ message: `Customer mengonfirmasi reservasi 2026-12-20 pukul 19:00 untuk 2 tamu.`, reservationContext: { date: '2026-12-20', time: '19:00', partySize: 2, guestName: 'Tamu Uji', guestPhone: phone, idempotencyKey: 'reservation-attempt-1234', nonce: 'N'.repeat(43) } }, request, response);
    assert.equal(result.reservation.referenceCode, 'synthetic-ref');
    assert.ok(!JSON.stringify(await sessions.history(session.token, 'demo-padang')).includes(phone));
    assert.equal(headers['Set-Cookie'].length, 2);
    assert.ok(!JSON.stringify(result).includes('C'.repeat(43)));
  } finally { if (old === undefined) delete process.env.INTERNAL_CONTEXT_SECRET; else process.env.INTERNAL_CONTEXT_SECRET = old; }
});

test('assistant outage reports reservation failure for widget fallback without creating a booking', async () => {
  const old = process.env.INTERNAL_CONTEXT_SECRET;
  process.env.INTERNAL_CONTEXT_SECRET = randomBytes(32).toString('base64url');
  try {
    const sessions = new ChatSessionsService(), session = await sessions.create('demo-padang');
    const request = { headers: { origin: 'http://127.0.0.1:3000', cookie: `restaurant_chat=${session.token}` }, socket: {} }, response = { setHeader() {} };
    const transport = { async send() { throw new Error('Synthetic assistant outage'); } };
    const menu = { publicList: async () => ({ data: [{ id: 'synthetic', name: 'Dendeng balado', description: 'Demo', price: 38000, isAvailable: true }] }) };
    const controller = new ChatMessageController(sessions, transport, menu);
    const result = await controller.send({ message: 'Saya ingin reservasi' }, request, response);
    assert.equal(result.status, 'unavailable');
    assert.match(result.message, /reservasi manual/i);
    assert.deepEqual(result.actions, []);
    assert.deepEqual(result.cards, []);
  } finally { if (old === undefined) delete process.env.INTERNAL_CONTEXT_SECRET; else process.env.INTERNAL_CONTEXT_SECRET = old; }
});

test('assistant outage answers menu prices without creating an order proposal', async () => {
  const old = process.env.INTERNAL_CONTEXT_SECRET;
  process.env.INTERNAL_CONTEXT_SECRET = randomBytes(32).toString('base64url');
  try {
    const sessions = new ChatSessionsService(), session = await sessions.create('demo-padang');
    const request = { headers: { origin: 'http://127.0.0.1:3000', cookie: 'restaurant_chat=' + session.token }, socket: {} }, response = { setHeader() {} };
    const menu = { publicList: async () => ({ data: [
      { id: '11111111-1111-4111-8111-111111111111', name: 'Rendang sapi', description: '', price: 35000, isAvailable: true },
      { id: '22222222-2222-4222-8222-222222222222', name: 'Dendeng balado', description: '', price: 38000, isAvailable: true },
    ] }) };
    const controller = new ChatMessageController(sessions, { async send() { throw new Error('Synthetic assistant outage'); } }, menu);
    const both = await controller.send({ message: 'Berapa harga Rendang sapi dan Dendeng balado?' }, request, response);
    assert.match(both.message, /Rendang sapi Rp35\.000/);
    assert.match(both.message, /Dendeng balado Rp38\.000/);
    assert.equal(both.actions.some(action => action.type === 'order'), false);
    const one = await controller.send({ message: 'Berapa harga Rendang sapi?' }, request, response);
    assert.match(one.message, /Rp35\.000/);
    assert.equal(one.actions.some(action => action.type === 'order'), false);
    const order = await controller.send({ message: 'Saya mau pesan 2 porsi Rendang sapi' }, request, response);
    assert.match(order.message, /Pesanan makanan tidak diproses lewat chatbot/);
    assert.deepEqual(order.actions, []);
    assert.deepEqual(order.cards, []);
  } finally { if (old === undefined) delete process.env.INTERNAL_CONTEXT_SECRET; else process.env.INTERNAL_CONTEXT_SECRET = old; }
});

test('food order requests are kept out of assistant and order actions', async () => {
  const old = process.env.INTERNAL_CONTEXT_SECRET;
  process.env.INTERNAL_CONTEXT_SECRET = randomBytes(32).toString('base64url');
  try {
    const sessions = new ChatSessionsService(), session = await sessions.create('demo-padang');
    const request = { headers: { origin: 'http://127.0.0.1:3000', cookie: `restaurant_chat=${session.token}` }, socket: {} }, response = { setHeader() {} };
    let assistantCalls = 0, menuCalls = 0;
    const controller = new ChatMessageController(sessions, { async send() { assistantCalls++; throw new Error('Must not reach assistant'); } }, { publicList: async () => { menuCalls++; throw new Error('Must not read menu'); } });
    const result = await controller.send({ message: 'Saya mau pesan 2 porsi Rendang sapi' }, request, response);
    assert.match(result.message, /Pesanan makanan tidak diproses lewat chatbot/);
    assert.deepEqual(result.actions, []);
    assert.deepEqual(result.cards, []);
    assert.equal(assistantCalls, 0);
    assert.equal(menuCalls, 0);
  } finally { if (old === undefined) delete process.env.INTERNAL_CONTEXT_SECRET; else process.env.INTERNAL_CONTEXT_SECRET = old; }
});

test('redactChat masks phone variants, emails and long tokens while preserving valid calendar dates', () => {
  const sample = [
    'Hubungi +62 812-3456-7890 atau (021) 555-1234',
    'atau 0812 3456 7890',
    'email saya synthetic.user@example.test',
    'token abcdefghijklmnopqrstuvwxyz123456',
    'untuk tanggal 2026-11-25 dan 25-11-2026.',
  ].join(' ');
  const redacted = redactChat(sample);
  assert.ok(!redacted.includes('812'));
  assert.ok(!redacted.includes('555-1234'));
  assert.ok(!redacted.includes('synthetic.user@example.test'));
  assert.ok(!redacted.includes('abcdefghijklmnopqrstuvwxyz123456'));
  assert.ok(redacted.includes('[nomor disamarkan]'));
  assert.ok(redacted.includes('[kontak disamarkan]'));
  assert.ok(redacted.includes('[nilai privat disamarkan]'));
  assert.ok(redacted.includes('2026-11-25'));
  assert.ok(redacted.includes('25-11-2026'));
});
