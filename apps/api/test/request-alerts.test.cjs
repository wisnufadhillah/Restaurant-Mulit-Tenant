const { test } = require("node:test");
const assert = require("node:assert/strict");
const { RequestAlertTracker } = require("../dist/http/request-alerts");

test("request alerts emit once per window without request data", () => {
  const tracker = new RequestAlertTracker();
  const path = "/api/v1/chat/orders/confirmations";
  const now = 1_000_000;
  assert.equal(tracker.observe(503, path, "req-1", now), null);
  assert.equal(tracker.observe(503, path, "req-2", now + 1), null);
  assert.equal(tracker.observe(503, path, "req-3", now + 2).alert, "order_confirmation_503");
  assert.equal(tracker.observe(503, path, "req-4", now + 3), null);
  const nextWindowStart = now + 5 * 60_000 + 1;
  assert.equal(tracker.observe(503, path, "req-5", nextWindowStart), null);
  assert.equal(tracker.observe(503, path, "req-6", nextWindowStart + 1), null);
  const nextWindow = tracker.observe(503, path, "req-7", nextWindowStart + 2);
  assert.equal(nextWindow.alert, "order_confirmation_503");
  assert.deepEqual(Object.keys(nextWindow).sort(), ["alert", "count", "event", "path_group", "request_id", "status", "status_class", "threshold", "window_seconds"].sort());
});

test("general 4xx and 5xx alerts use separate bounded counters", () => {
  const tracker = new RequestAlertTracker();
  const now = 2_000_000;
  for (let i = 0; i < 4; i++) assert.equal(tracker.observe(400, "/api/v1/menu", `req-${i}`, now + i), null);
  assert.equal(tracker.observe(400, "/api/v1/menu", "req-4", now + 4).alert, "http_error_rate");
  for (let i = 0; i < 4; i++) assert.equal(tracker.observe(500, "/api/v1/menu", `req-5-${i}`, now + 10 + i), null);
  assert.equal(tracker.observe(500, "/api/v1/menu", "req-5-4", now + 14).alert, "http_error_rate");
});
