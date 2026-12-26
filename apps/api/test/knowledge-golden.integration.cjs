const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { databaseUrl } = require('../dist/database/config');
const { KnowledgeRepository } = require('../dist/restaurant/knowledge.repository');

test('local demo FAQ golden set meets retrieval and fallback thresholds without writes', async () => {
  const target = new URL(databaseUrl());
  assert.ok(target.hostname === '127.0.0.1' && target.port === '55432' && target.pathname === '/restaurant', 'Only local demo database permitted');
  const oldNodeEnv = process.env.NODE_ENV, oldInclude = process.env.KNOWLEDGE_INCLUDE_DEMO;
  process.env.NODE_ENV = 'test'; process.env.KNOWLEDGE_INCLUDE_DEMO = 'true';
  const corpus = JSON.parse(readFileSync(resolve(__dirname, '..', '..', '..', 'faq', 'golden_set.json'), 'utf8'));
  const repository = new KnowledgeRepository();
  let matched = 0, fallbacks = 0, fallbackCorrect = 0;
  const misses = [];
  try {
    for (const item of corpus) {
      const { data } = await repository.search('demo-padang', item.question);
      const hit = item.expectedDocumentId && data.some(source => source.documentId === item.expectedDocumentId && source.position === item.expectedPosition && source.title === item.expectedTitle);
      if (item.should_fallback) { fallbacks++; if (!data.length) fallbackCorrect++; else misses.push(`${item.question} unexpectedly -> ${data.map(source => source.title).join(', ')}`); }
      else if (hit) matched++;
      else misses.push(`${item.question} -> ${data.map(source => `${source.title}#${source.position}`).join(', ')}`);
    }
    assert.ok(matched / (corpus.length - fallbacks) >= 0.9, `top-3 retrieval ${matched}/${corpus.length - fallbacks}; misses: ${misses.join(' | ')}`);
    assert.equal(fallbackCorrect, fallbacks, `fallback ${fallbackCorrect}/${fallbacks}; unexpected: ${misses.filter(value => value.includes('unexpectedly')).join(' | ')}`);
  } finally {
    await repository.onModuleDestroy();
    if (oldNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldNodeEnv;
    if (oldInclude === undefined) delete process.env.KNOWLEDGE_INCLUDE_DEMO; else process.env.KNOWLEDGE_INCLUDE_DEMO = oldInclude;
  }
});
