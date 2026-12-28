const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

function controller(query) {
  const filename = require.resolve('../dist/health.controller');
  delete require.cache[filename];
  const original = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === './database/client' && parent?.filename.endsWith('health.controller.js')) return { createDatabaseClient: () => ({ $queryRaw: query, $disconnect: async () => {} }) };
    return original.call(this, request, parent, isMain);
  };
  try { return new (require(filename).HealthController)(); }
  finally { Module._load = original; }
}

test('API health separates process liveness from database readiness', async () => {
  const live = controller(async () => [{ '?column?': 1 }]);
  assert.deepEqual(live.check(), { status: 'ok', service: 'restaurant-api' });
  assert.deepEqual(await live.ready(), { status: 'ready', service: 'restaurant-api', checks: { database: 'ok' } });
  const down = controller(async () => { throw new Error('database unavailable'); });
  await assert.rejects(down.ready(), error => error.status === 503);
  await live.onModuleDestroy(); await down.onModuleDestroy();
});
