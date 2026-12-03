const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ConflictException } = require('@nestjs/common');
const { ApiErrorFilter } = require('../dist/http/error.filter');
const { reservationConflict } = require('../dist/restaurant/reservation-conflict');

test('reservation availability conflicts preserve a specific customer code and guidance', () => {
  const expected = {
    hours_unconfigured: ['HOURS_UNCONFIGURED', 'Jam operasional restoran belum dikonfigurasi. Silakan hubungi restoran untuk memilih waktu.'],
    closed: ['OUTSIDE_OPERATING_HOURS', 'Restoran tutup pada tanggal tersebut. Pilih tanggal lain.'],
    outside_hours: ['OUTSIDE_OPERATING_HOURS', 'Waktu kunjungan berada di luar jam operasional. Pilih jam yang tercantum pada halaman restoran.'],
    no_table: ['SLOT_UNAVAILABLE', 'Meja untuk jumlah tamu tersebut tidak tersedia pada waktu itu. Coba waktu lain.'],
  };
  for (const [reason, [code, message]] of Object.entries(expected)) {
    const error = reservationConflict(reason);
    assert.ok(error instanceof ConflictException);
    assert.deepEqual(error.getResponse(), { code, message });
  }
});

test('API error filter returns specific reservation conflict details', () => {
  let status, body;
  const response = { status(value) { status = value; return this; }, json(value) { body = value; } };
  const host = { switchToHttp: () => ({ getRequest: () => ({ method: 'POST', url: '/confirmations' }), getResponse: () => response }) };
  new ApiErrorFilter().catch(reservationConflict('hours_unconfigured'), host);
  assert.equal(status, 409);
  assert.equal(body.error.code, 'HOURS_UNCONFIGURED');
  assert.match(body.error.message, /jam operasional/i);
  assert.equal(typeof body.request_id, 'string');
});
