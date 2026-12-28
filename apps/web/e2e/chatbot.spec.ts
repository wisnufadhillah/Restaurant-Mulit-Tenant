import { test, expect, Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

async function capture(page: Page, name: string) {
  const directory = process.env.BROWSER_SCREENSHOT_DIR;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: join(directory, `${name}-${test.info().project.name}.png`), fullPage: false });
}

async function session(page: Page) {
  await page.route('**/chat/session**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
}
async function open(page: Page) {
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Chat AI', exact: true });
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kirim', exact: true })).toBeDisabled();
}

test('keyboard actions stay local, invalid actions disappear and mobile does not overflow', async ({ page }) => {
  await session(page);
  await page.route('**/chat/messages**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    input: 'Menu?', message: 'Rendang Rp35.000.', cards: [], actions: [
      { id: 'reservation', type: 'navigate', target: '#reservasi', label: 'Buka form reservasi' },
      { id: 'hours', type: 'prompt', message: 'Jam buka hari ini kapan?', label: 'Tanya jam buka' },
      { id: 'external', type: 'navigate', target: 'https://example.com', label: 'Unsafe external' },
      { id: 'write', type: 'prompt', message: 'Batalkan semua booking', label: 'Unsafe write' },
    ],
  }) }));
  await open(page);
  await page.getByLabel('Pesan untuk asisten').fill('Menu?');
  await page.getByLabel('Pesan untuk asisten').press('Enter');
  const action = page.getByRole('button', { name: 'Buka form reservasi', exact: true });
  await expect(action).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tanya jam buka', exact: true })).toHaveCount(0);
  await expect(page.getByText('Unsafe external')).toHaveCount(0);
  await expect(page.getByText('Unsafe write')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const bounds = await page.getByRole('dialog').boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  await capture(page, 'chat-actions');
  await action.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByRole('region', { name: 'Meja untuk cerita berikutnya.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chat AI', exact: true })).toBeFocused();
  expect(new URL(page.url()).hostname).toBe('127.0.0.1');
});

test('pending request blocks duplicate send and Escape returns focus', async ({ page }) => {
  await session(page);
  let requests = 0;
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/chat/messages**', async route => {
    requests++;
    await waiting;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ input: 'Menu?', message: 'Data belum tersedia.', cards: [], actions: [] }) });
  });
  await open(page);
  await page.getByLabel('Pesan untuk asisten').fill('Menu?');
  await page.getByLabel('Pesan untuk asisten').press('Enter');
  await expect(page.getByRole('button', { name: 'Kirim', exact: true })).toBeDisabled();
  await expect(page.getByLabel('Pesan untuk asisten')).toBeDisabled();
  expect(requests).toBe(1);
  release();
  await expect(page.getByRole('button', { name: 'Kirim', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Chat AI', exact: true })).toBeFocused();
});

test('order draft shows a backend quote and creates only after explicit UI confirmation', async ({ page }) => {
  await session(page);
  let orderRequests = 0, quoteRequests = 0;
  await page.route('**/chat/orders/confirmations**', route => {
    quoteRequests++;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { confirmationToken: 'c'.repeat(43), expiresAt: '2026-12-07T12:05:00.000Z', items: [{ id: '123e4567-e89b-12d3-a456-426614174000', name: 'Dendeng balado', price: 38000, quantity: 2, subtotal: 76000 }], total: 76000 } }) });
  });
  await page.route('**/chat/orders**', route => { orderRequests++; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { id: 'order-1', code: 'DS-demo', orderTotal: 76000, paymentStatus: 'pending', redirectUrl: 'https://app.sandbox.midtrans.com/snap/demo' } }) }); });
  await page.route('**/chat/messages**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    input: 'pesen dendeng balado 2 porsi', message: 'Saya siapkan draft 2 porsi Dendeng balado.',
    cards: [{ type: 'menu', data: [{ id: '123e4567-e89b-12d3-a456-426614174000', name: 'Dendeng balado', description: '', price: 38000, isAvailable: true }] }],
    actions: [{ id: 'order-dendeng', type: 'order', label: 'Tambahkan 2 porsi Dendeng balado ke pesanan', itemId: '123e4567-e89b-12d3-a456-426614174000', itemName: 'Dendeng balado', unitPrice: 38000, quantity: 2 }],
  }) }));
  await open(page);
  await page.getByLabel('Pesan untuk asisten').fill('pesen dendeng balado 2 porsi');
  await page.getByLabel('Pesan untuk asisten').press('Enter');
  await expect(page.getByText('2 × Dendeng balado')).toBeVisible();
  await expect(page.getByLabel('Nama pemesan')).toBeVisible();
  expect(quoteRequests).toBe(0);
  expect(orderRequests).toBe(0);
  await page.getByLabel('Nama pemesan').fill('Tamu Demo');
  await page.getByRole('button', { name: 'Tampilkan ringkasan final' }).click();
  await expect(page.getByRole('group', { name: 'Ringkasan final pesanan' })).toContainText(/Total.*76\.000/);
  expect(orderRequests).toBe(0);
  await page.getByRole('button', { name: 'Konfirmasi pesanan & lanjut ke Snap' }).click();
  await expect(page.getByRole('link', { name: 'Bayar melalui Midtrans Snap' })).toBeVisible();
  expect(quoteRequests).toBe(1);
  expect(orderRequests).toBe(1);
});

test('reset clears chat, reservation and order sections together', async ({ page }) => {
  await session(page);
  await page.route('**/chat/messages**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    message: 'Draft pesanan siap ditinjau.', cards: [], actions: [{ id: 'order', type: 'order', label: 'Tambah Dendeng', itemId: '123e4567-e89b-12d3-a456-426614174000', itemName: 'Dendeng balado', unitPrice: 38000, quantity: 3 }],
  }) }));
  await open(page);
  await page.getByLabel('Pesan untuk asisten').fill('pesen dendeng balado 3 porsi');
  await page.getByLabel('Pesan untuk asisten').press('Enter');
  await expect(page.getByText('3 × Dendeng balado')).toBeVisible();
  await page.getByLabel('Nama pemesan').fill('Tamu Demo');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(page.getByText('Draft pesanan')).toHaveCount(0);
  await expect(page.getByLabel('Nama pemesan')).toHaveCount(0);
  await expect(page.getByText('Draft pesanan siap ditinjau.', { exact: true })).toHaveCount(0);
});

test('order draft and reservation action remain independent in one chat session', async ({ page }) => {
  await session(page);
  await page.route('**/chat/messages**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    input: 'Pesan dendeng dan reservasi besok', message: 'Draft pesanan dan reservasi siap ditinjau.',
    cards: [{ type: 'menu', data: [{ id: '123e4567-e89b-12d3-a456-426614174000', name: 'Dendeng balado', description: '', price: 38000, isAvailable: true }] }],
    actions: [
      { id: 'order-dendeng', type: 'order', label: 'Tambah Dendeng', itemId: '123e4567-e89b-12d3-a456-426614174000', itemName: 'Dendeng balado', unitPrice: 38000, quantity: 2 },
      { id: 'reservation-details', type: 'reservation', label: 'Lanjutkan reservasi', target: '#reservasi', date: '2026-12-08', time: '13:30', partySize: 2 },
    ],
  }) }));
  await open(page);
  await page.getByLabel('Pesan untuk asisten').fill('Pesan dendeng dan reservasi besok');
  await page.getByLabel('Pesan untuk asisten').press('Enter');
  await expect(page.getByText('2 × Dendeng balado')).toBeVisible();
  await page.getByRole('button', { name: 'Lanjutkan reservasi', exact: true }).click();
  await expect(page.getByLabel('Tanggal (WIB)')).toHaveValue('2026-12-08');
  await expect(page.getByLabel('Jam (WIB)')).toHaveValue('13:30');
  await expect(page.getByLabel('Jumlah tamu')).toHaveValue('2');
  await expect(page.getByText('2 × Dendeng balado')).toBeVisible();
});

test('chat drops untrusted food-order actions', async ({ page }) => {
  await session(page);
  let orderRequests = 0;
  await page.route('**/chat/orders**', route => { orderRequests++; return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }); });
  await page.route('**/chat/messages**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    input: 'Siapkan 2 porsi Rendang sapi dan 1 porsi Dendeng balado',
    message: 'Usulan 2 porsi Rendang sapi, 1 porsi Dendeng balado, total Rp108.000. Belum dibuat.',
    cards: [{ type: 'menu', data: [
      { id: '123e4567-e89b-12d3-a456-426614174000', name: 'Rendang sapi', description: '', price: 35000, isAvailable: true },
      { id: '123e4567-e89b-12d3-a456-426614174001', name: 'Dendeng balado', description: '', price: 38000, isAvailable: true },
    ] }],
    actions: [
      { id: 'order-rendang', type: 'order', label: 'Tambah Rendang sapi ke pesanan', itemId: '123e4567-e89b-12d3-a456-426614174000', quantity: 2 },
      { id: 'order-dendeng', type: 'order', label: 'Tambah Dendeng balado ke pesanan', itemId: '123e4567-e89b-12d3-a456-426614174001', quantity: 1 },
    ],
  }) }));
  await open(page);
  await page.getByLabel('Pesan untuk asisten').fill('Siapkan 2 porsi Rendang sapi dan 1 porsi Dendeng balado');
  await page.getByLabel('Pesan untuk asisten').press('Enter');
  await expect(page.getByRole('button', { name: /Tambah .* ke pesanan/ })).toHaveCount(0);
  expect(orderRequests).toBe(0);
});

test('availability action prefills only non-private reservation details', async ({ page }) => {
  await session(page);
  await page.route('**/reservation/*', route => route.fulfill({ status: 403, contentType: 'application/json', body: '{}' }));
  await page.route('**/chat/messages**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    input: 'Reservasi 4 orang besok jam 19.00', status: 'ok', message: 'Ada slot yang terlihat tersedia.',
    cards: [{ type: 'availability', data: { startAt: '2026-11-11T12:00:00Z', endAt: '2026-11-11T13:30:00Z', timezone: 'Asia/Jakarta', held: false, available: true } }],
    actions: [{ id: 'reservation-details', type: 'reservation', label: 'Lanjutkan reservasi', target: '#reservasi', date: '2026-11-11', time: '19:00', partySize: 4 }],
  }) }));
  await open(page);
  await page.getByLabel('Pesan untuk asisten').fill('Reservasi 4 orang besok jam 19.00');
  await page.getByLabel('Pesan untuk asisten').press('Enter');
  await page.getByRole('button', { name: 'Lanjutkan reservasi', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').getByLabel('Tanggal (WIB)')).toHaveValue('2026-11-11');
  await expect(page.getByRole('dialog').getByLabel('Jam (WIB)')).toHaveValue('19:00');
  await expect(page.getByRole('dialog').getByLabel('Jumlah tamu')).toHaveValue('4');
  const details = page.getByRole('group', { name: 'Detail kunjungan' });
  await expect(details.getByLabel('Nama')).toHaveValue('');
  await expect(details.getByLabel('Nomor telepon')).toHaveValue('');
});

test('expired session preserves draft and new session recovers', async ({ page }) => {
  await session(page);
  let requests = 0;
  await page.route('**/chat/messages**', route => {
    requests++;
    return requests === 1
      ? route.fulfill({ status: 403, contentType: 'application/json', body: '{}' })
      : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ message: 'Sesi baru berhasil digunakan.', cards: [], actions: [] }) });
  });
  await open(page);
  await page.getByLabel('Pesan untuk asisten').fill('Menu sintetis?');
  await page.getByLabel('Pesan untuk asisten').press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Gagal mendapatkan respons dari asisten.' })).toBeVisible();
  await expect(page.getByLabel('Pesan untuk asisten')).toHaveValue('Menu sintetis?');
  await capture(page, 'chat-session-expired');
  await page.getByRole('button', { name: 'Kirim', exact: true }).click();
  await expect(page.getByText('Sesi baru berhasil digunakan.', { exact: true })).toBeVisible();
  expect(requests).toBe(2);
});

test('chat history survives refresh and user can send a follow-up', async ({ page }) => {
  await session(page);
  await page.route('**/chat/messages**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ input: 'Menu?', message: 'Berikut menu restoran.', cards: [], actions: [] }) }));
  await open(page);
  await page.getByLabel('Pesan untuk asisten').fill('Menu?');
  await page.getByLabel('Pesan untuk asisten').press('Enter');
  await expect(page.getByText('Berikut menu restoran.', { exact: true })).toBeVisible();
  await page.reload();
  await open(page);
  await expect(page.getByText('Berikut menu restoran.', { exact: true })).toBeVisible();
  await page.getByLabel('Pesan untuk asisten').fill('menu utama');
  await page.getByLabel('Pesan untuk asisten').press('Enter');
  await expect(page.getByText('Berikut menu restoran.', { exact: true })).toHaveCount(2);
});

test('AI outage leaves private reservation form usable', async ({ page }) => {
  await session(page);
  let created = false;
  const receipt = { referenceCode: 'synthetic', startAt: '2026-12-01T05:00:00Z', endAt: '2026-12-01T06:30:00Z', timezone: 'Asia/Jakarta', partySize: 2, status: 'confirmed' };
  await page.route('**/reservation/*', route => {
    const action = new URL(route.request().url()).pathname.split('/').pop();
    const reply = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (action === 'receipt') return reply(created ? 200 : 403, created ? { data: receipt } : {});
    if (action === 'session' || action === 'management') return reply(200, { data: {} });
    if (action === 'confirmations') return reply(200, { data: { nonce: 'synthetic', summary: { ...route.request().postDataJSON(), ...receipt } } });
    if (action === 'create') { created = true; return reply(200, { data: receipt }); }
    return reply(404, {});
  });
  await page.route('**/chat/messages**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    input: 'Reservasi?', status: 'unavailable', message: 'Asisten belum tersedia.', cards: [],
    actions: [{ id: 'reservation-form', type: 'navigate', label: 'Buka form reservasi', target: '#reservasi' }],
  }) }));
  await open(page);
  await page.getByLabel('Pesan untuk asisten').fill('Reservasi?');
  await page.getByLabel('Pesan untuk asisten').press('Enter');
  await expect(page.getByText('Asisten belum tersedia.', { exact: true })).toBeVisible();
  await capture(page, 'chat-unavailable');
  await page.getByRole('button', { name: 'Buka form reservasi', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByLabel('Tanggal (WIB)').fill('2026-12-01');
  await page.getByLabel('Nama', { exact: true }).fill('Tamu Sintetis');
  await page.getByLabel('Nomor telepon').fill('081234567890');
  await page.getByRole('button', { name: 'Periksa meja dan ringkasan' }).click();
  await page.getByRole('button', { name: 'Konfirmasi reservasi', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Reservasi terkonfirmasi' })).toBeVisible();
});
