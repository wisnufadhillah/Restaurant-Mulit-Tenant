const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

function load() {
  const filename = resolve(__dirname, "../app/chat/order-proxy.ts");
  const instance = new Module(filename);
  instance.require = name => {
    if (name === "next/server") return { NextResponse: { json: Response.json } };
    if (name === "../staff-session") return { API_ORIGIN: "http://api.test" };
    throw new Error(`Unexpected import: ${name}`);
  };
  instance._compile(ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
  return instance.exports.proxyOrderRequest;
}

test("security.txt exposes a non-placeholder reporting contact and expiry", () => {
  const content = readFileSync(resolve(__dirname, "../public/.well-known/security.txt"), "utf8");
  assert.match(content, /^Contact: https:\/\/github\.com\/wisnufadhillah\/Restaurant-Mulit-Tenant\/security\/advisories\/new$/m);
  assert.match(content, /^Expires: 20\d\d-\d\d-\d\dT\d\d:\d\d:\d\dZ$/m);
  assert.doesNotMatch(content, /example\.com|placeholder/i);
});

test("order proxy preserves safe backend errors and forwards only chat session cookie", async t => {
  const original = global.fetch;
  t.after(() => { global.fetch = original; });
  const proxyOrderRequest = load();
  let calls = 0;
  global.fetch = async (url, options) => {
    calls++;
    assert.equal(url, "http://api.test/api/v1/chat/orders");
    assert.equal(options.headers.cookie, "restaurant_chat=valid-token");
    assert.equal(options.body, "{\"idempotencyKey\":\"same\"}");
    return Response.json({ error: { code: "SERVICE_UNAVAILABLE", message: "Pembayaran belum tersedia." }, request_id: "safe" }, { status: 503 });
  };
  const response = await proxyOrderRequest(new Request("http://web.test/chat/orders", { method: "POST", headers: { cookie: "restaurant_chat=valid-token; unrelated=secret", origin: "http://web.test" }, body: "{\"idempotencyKey\":\"same\"}" }), "valid-token", "", { timeoutMs: 1000, fallbackMessage: "Fallback", retryTransport: true });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { message: "Pembayaran belum tersedia." });
  assert.equal(calls, 1);
});

test("order proxy retries one invalid upstream response for the same request body", async t => {
  const original = global.fetch;
  t.after(() => { global.fetch = original; });
  const proxyOrderRequest = load();
  let calls = 0;
  global.fetch = async () => {
    calls++;
    if (calls === 1) return new Response("upstream reset", { status: 502 });
    return Response.json({ data: { id: "order" } }, { status: 200 });
  };
  const response = await proxyOrderRequest(new Request("http://web.test/chat/orders", { method: "POST", body: "same-body" }), "valid-token", "", { timeoutMs: 1000, fallbackMessage: "Fallback", retryTransport: true });
  assert.equal(response.status, 200);
  assert.equal(calls, 2);
});

test("order proxy retries one transport failure for the same request body", async t => {
  const original = global.fetch;
  t.after(() => { global.fetch = original; });
  const proxyOrderRequest = load();
  let calls = 0;
  global.fetch = async () => {
    calls++;
    if (calls === 1) throw new Error("Synthetic timeout");
    return Response.json({ data: { id: "order" } }, { status: 200 });
  };
  const response = await proxyOrderRequest(new Request("http://web.test/chat/orders", { method: "POST", body: "same-body" }), "valid-token", "", { timeoutMs: 1000, fallbackMessage: "Fallback", retryTransport: true });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: { id: "order" } });
  assert.equal(calls, 2);
});
