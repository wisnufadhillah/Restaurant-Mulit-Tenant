const { test } = require('node:test');
const assert = require('node:assert/strict');
const spec = require('../../../docs/api/openapi.json');

test('OpenAPI documents implemented routes, session security and schema references', () => {
  assert.equal(spec.openapi, '3.1.1');
  assert.deepEqual(Object.keys(spec.paths).filter(path => !path.startsWith('/public/tenants/{slug}/reservations')).sort(), ['/chat/catalogue/{resource}', '/chat/messages', '/chat/orders/capabilities', '/chat/session', '/health', '/internal/tenants/{slug}/menu', '/internal/tenants/{slug}/restaurant', '/public/tenants/{slug}/availability', '/public/tenants/{slug}/hours', '/public/tenants/{slug}/menu', '/public/tenants/{slug}/menu/catalogue', '/public/tenants/{slug}/menu/images/{key}', '/public/tenants/{slug}/restaurant', '/staff/login', '/staff/tenants/{slug}/activity', '/staff/tenants/{slug}/audit', '/staff/tenants/{slug}/hours', '/staff/tenants/{slug}/knowledge/documents', '/staff/tenants/{slug}/knowledge/documents/{documentId}', '/staff/tenants/{slug}/knowledge/documents/{documentId}/revisions/{revision}/approve', '/staff/tenants/{slug}/knowledge/documents/{documentId}/revisions/{revision}/publish', '/staff/tenants/{slug}/knowledge/documents/{documentId}/revisions/{revision}/rollback', '/staff/tenants/{slug}/logout', '/staff/tenants/{slug}/menu', '/staff/tenants/{slug}/menu/images', '/staff/tenants/{slug}/menu/images/{key}', '/staff/tenants/{slug}/menu/{id}', '/staff/tenants/{slug}/menu/{id}/availability', '/staff/tenants/{slug}/orders', '/staff/tenants/{slug}/orders/{id}', '/staff/tenants/{slug}/profile', '/staff/tenants/{slug}/reservations', '/staff/tenants/{slug}/reservations/{id}', '/staff/tenants/{slug}/reservations/{id}/transitions', '/staff/tenants/{slug}/session', '/staff/tenants/{slug}/special-hours', '/staff/tenants/{slug}/special-hours/{date}', '/staff/tenants/{slug}/tables', '/staff/tenants/{slug}/tables/{id}']);
  for (const suffix of ['', '/session', '/confirmations', '/recovery', '/management-session', '/receipt', '/cancel', '/management-session/logout']) assert.ok(spec.paths['/public/tenants/{slug}/reservations' + suffix].post);
  const recovery = spec.paths['/public/tenants/{slug}/reservations/recovery'].post;
  for (const [status, response] of Object.entries(recovery.responses)) if (Number(status) >= 400) {
    const example = response.content['application/json'].example;
    assert.equal(typeof example.error.message, 'string');
    assert.match(example.request_id, /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/);
  }
  const availability = spec.paths['/public/tenants/{slug}/availability'].get;
  assert.deepEqual(availability.parameters.map(parameter => parameter.name), ['slug', 'date', 'time', 'partySize']);
  assert.equal(availability.responses['200'].headers['Cache-Control'].schema.const, 'no-store');
  assert.equal(availability.responses['200'].content['application/json'].schema.properties.data.oneOf[0].properties.held.const, false);
  for (const status of ['400', '404', '409', '500', '503']) assert.ok(availability.responses[status]);
  const ids = new Set();
  for (const path of Object.values(spec.paths)) {
    for (const operation of Object.values(path)) {
      assert.ok(!ids.has(operation.operationId));
      ids.add(operation.operationId);
      assert.ok(operation.responses['500'], 'Unexpected server errors must be documented');
      for (const [status, response] of Object.entries(operation.responses)) {
        if (Number(status) >= 400) {
          assert.equal(response.content['application/json'].schema.$ref, '#/components/schemas/ApiError');
          assert.ok(response.content['application/json'].example.error.code);
        }
      }
    }
  }
  assert.deepEqual(spec.paths['/staff/tenants/{slug}/session'].get.security, [{ staffCookie: [] }]);
  assert.equal(spec.components.securitySchemes.staffCookie.in, 'cookie');
  function check(value) {
    if (!value || typeof value !== 'object') return;
    if (value.$ref) {
      const name = value.$ref.replace('#/components/schemas/', '');
      assert.ok(spec.components.schemas[name]);
    }
    for (const child of Object.values(value)) check(child);
  }
  check(spec);
  const menu = spec.components.schemas.MenuInput;
  assert.deepEqual(menu.required, ['name', 'description', 'price', 'isActive', 'isAvailable']);
  assert.equal(menu.additionalProperties, false);
  assert.ok(menu.properties.imageKey.anyOf[0].enum.includes(null));
  assert.ok(menu.properties.imageKey.anyOf[0].enum.includes('ayam-pop.jpg'));
  assert.ok(spec.paths['/staff/login'].post.responses['429']);
  assert.ok(spec.paths['/staff/tenants/{slug}/tables'].post.responses['201']);
  assert.equal(spec.paths['/staff/tenants/{slug}/tables'].post.responses['200'], undefined);
  assert.ok(spec.paths['/staff/tenants/{slug}/tables/{id}'].patch.responses['404']);
  assert.ok(spec.paths['/staff/tenants/{slug}/logout'].post.responses['204']);
  assert.equal(spec.paths['/staff/tenants/{slug}/logout'].post.responses['204'].content, undefined);
});
