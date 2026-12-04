const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { HTTP_CODE_METADATA } = require('@nestjs/common/constants');
const { InternalToolsController } = require('../dist/restaurant/internal-tools.controller');
const { signInternalContext } = require('../dist/restaurant/internal-context');

test('reservation tool requires signed active chat context and creates only its supplied private booking', async () => {
  assert.equal(Reflect.getMetadata(HTTP_CODE_METADATA, InternalToolsController.prototype.createReservation), 200);
  const old = { service: process.env.INTERNAL_TOOL_SERVICE_TOKEN, secret: process.env.INTERNAL_CONTEXT_SECRET };
  const serviceToken = randomBytes(32).toString('base64url'), secret = randomBytes(32).toString('base64url');
  process.env.INTERNAL_TOOL_SERVICE_TOKEN = serviceToken; process.env.INTERNAL_CONTEXT_SECRET = secret;
  try {
    const calls = [];
    const sessions = { assertActive: async (...args) => calls.push(['active', ...args]) };
    const reservations = {
      session: async (...args) => { calls.push(['session', ...args]); return { token: 'S'.repeat(43) }; },
      create: async (...args) => { calls.push(['create', ...args]); return { referenceCode: 'private-ref', status: 'confirmed' }; },
      managementSession: async (...args) => { calls.push(['management', ...args]); return { token: 'M'.repeat(43) }; },
    };
    const controller = new InternalToolsController({}, {}, sessions, {}, reservations);
    const sessionId = 'synthetic-session', headers = { service: serviceToken, context: signInternalContext({ tenantSlug: 'demo-padang', sessionId, expiresAt: Date.now() + 60000 }, secret), session: sessionId };
    const reservation = { date: '2026-12-20', time: '19:00', partySize: 2, guestName: 'Tamu Uji', guestPhone: '+6281234567890' };
    const result = await controller.createReservation('demo-padang', { idempotencyKey: 'attempt-key-12345678', creatorToken: 'C'.repeat(43), nonce: 'N'.repeat(43), reservation }, headers.service, headers.context, headers.session, { setHeader() {} });
    assert.equal(result.data.status, 'confirmed');
    assert.equal(calls.find(call => call[0] === 'active')[1], sessionId);
    assert.deepEqual(calls.find(call => call[0] === 'create').slice(1), ['demo-padang', 'C'.repeat(43), { reservation, nonce: 'N'.repeat(43) }, 'attempt-key-12345678', 'chatbot']);
    assert.equal(result.creatorToken, 'C'.repeat(43));
    assert.equal(result.managementToken, 'M'.repeat(43));
    await assert.rejects(controller.createReservation('demo-padang', { reservation }, headers.service, headers.context, headers.session, { setHeader() {} }));
  } finally {
    if (old.service === undefined) delete process.env.INTERNAL_TOOL_SERVICE_TOKEN; else process.env.INTERNAL_TOOL_SERVICE_TOKEN = old.service;
    if (old.secret === undefined) delete process.env.INTERNAL_CONTEXT_SECRET; else process.env.INTERNAL_CONTEXT_SECRET = old.secret;
  }
});
