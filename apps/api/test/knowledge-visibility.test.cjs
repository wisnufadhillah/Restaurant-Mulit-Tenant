const test = require('node:test');
const assert = require('node:assert/strict');
const { publishedKnowledgeWhere } = require('../dist/restaurant/knowledge.repository');

test('production knowledge retrieval always excludes synthetic demo documents', () => {
  assert.deepEqual(publishedKnowledgeWhere({ NODE_ENV: 'production', KNOWLEDGE_INCLUDE_DEMO: 'true' }), { activeRevision: { not: null }, isDemo: false });
  assert.deepEqual(publishedKnowledgeWhere({ NODE_ENV: 'production' }), { activeRevision: { not: null }, isDemo: false });
});

test('local demo retrieval excludes synthetic documents unless explicitly enabled', () => {
  assert.deepEqual(publishedKnowledgeWhere({ NODE_ENV: 'development' }), { activeRevision: { not: null }, isDemo: false });
  assert.deepEqual(publishedKnowledgeWhere({ NODE_ENV: 'development', KNOWLEDGE_INCLUDE_DEMO: 'true' }), { activeRevision: { not: null } });
});
