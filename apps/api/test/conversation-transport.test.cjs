const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ConversationTransport } = require('../dist/restaurant/chat-message.controller');

test('production assistant transport requires an HTTPS origin and forwards to the configured gateway', async () => {
  const names = ['NODE_ENV', 'ASSISTANT_ORIGIN', 'ASSISTANT_GATEWAY_TOKEN'];
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));
  const originalFetch = global.fetch;
  try {
    process.env.NODE_ENV = 'production';
    process.env.ASSISTANT_ORIGIN = 'https://assistant.internal.example';
    process.env.ASSISTANT_GATEWAY_TOKEN = 'synthetic-gateway-token-'.repeat(2);
    let requested;
    global.fetch = async (url, options) => {
      requested = { url, options };
      return new Response(JSON.stringify({ message: 'jawaban', cards: [], status: 'ok' }), { status: 200 });
    };
    const result = await new ConversationTransport().send({ message: 'tanya' });
    assert.equal(result.message, 'jawaban');
    assert.equal(requested.url, 'https://assistant.internal.example/turn');
    assert.equal(requested.options.headers['x-assistant-service-token'], process.env.ASSISTANT_GATEWAY_TOKEN);

    process.env.ASSISTANT_ORIGIN = 'http://assistant.internal.example';
    await assert.rejects(new ConversationTransport().send({ message: 'tanya' }));
  } finally {
    global.fetch = originalFetch;
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});
