const { test } = require("node:test");
const assert = require("node:assert/strict");
const { API_SECURITY_HEADERS, applyApiSecurityHeaders } = require("../dist/http/security-headers");

test("API security headers are applied with restrictive defaults", () => {
  const response = { headers: {}, setHeader(name, value) { this.headers[name] = value; } };
  applyApiSecurityHeaders(response);
  assert.deepEqual(response.headers, API_SECURITY_HEADERS);
  assert.equal(response.headers["X-Content-Type-Options"], "nosniff");
  assert.match(response.headers["Content-Security-Policy"], /frame-ancestors 'none'/);
  assert.equal(response.headers["X-Frame-Options"], "DENY");
  assert.equal(response.headers["Referrer-Policy"], "no-referrer");
  assert.match(response.headers["Permissions-Policy"], /payment=\(\)/);
});
