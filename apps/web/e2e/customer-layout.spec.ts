import { test, expect, Locator } from '@playwright/test';

async function reachable(control: Locator) {
  await control.scrollIntoViewIfNeeded();
  await expect(control).toBeVisible();
  expect(await control.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    const hit = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    return hit === element || element.contains(hit);
  })).toBe(true);
}

test('reservation action and private form stay usable on a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.route('**/reservation/*', route => route.fulfill({ status: 403, contentType: 'application/json', body: '{}' }));
  await page.route('**/chat/session**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.route('**/chat/messages**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    message: 'Slot tersedia untuk 4 orang.',
    actions: [{ id: 'reservation', type: 'reservation', target: '#reservasi', label: 'Lanjutkan reservasi', date: '2026-12-04', time: '13:30', partySize: 4 }],
  }) }));
  await page.goto('/');
  await expect(page.locator('.senja-footer address')).not.toBeEmpty();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Chat AI', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const input = dialog.getByLabel('Pesan untuk asisten');
  await input.fill('Reservasi Jumat pukul 13.30 untuk 4 orang');
  await input.press('Enter');
  await dialog.getByRole('button', { name: 'Lanjutkan reservasi', exact: true }).click();
  const date = dialog.getByLabel('Tanggal (WIB)');
  const time = dialog.getByLabel('Jam (WIB)');
  const party = dialog.getByLabel('Jumlah tamu');
  await expect(date).toHaveValue('2026-12-04');
  await expect(time).toHaveValue('13:30');
  await expect(party).toHaveValue('4');
  for (const control of [date, time, party, dialog.getByLabel('Nama'), dialog.getByLabel('Nomor telepon')]) {
    await reachable(control);
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  const bounds = (await dialog.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(321);
});

test('mobile fallback and chat controls remain reachable after two assistant failures', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.route('**/chat/session**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.route('**/chat/messages**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    status: 'unavailable', message: 'Asisten belum tersedia. Silakan gunakan halaman restoran.', cards: [], actions: [],
  }) }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Chat AI', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const input = dialog.getByLabel('Pesan untuk asisten');
  for (const message of ['Reservasi besok', 'Reservasi pukul 15.00']) {
    await input.fill(message);
    await input.press('Enter');
    await expect(dialog.getByText('Asisten belum tersedia. Silakan gunakan halaman restoran.', { exact: true }).last()).toBeVisible();
  }
  const manual = dialog.getByRole('link', { name: 'Isi form manual', exact: true });
  await reachable(input);
  await expect(dialog.getByRole('button', { name: 'Kirim', exact: true })).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Form reservasi manual', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const bounds = (await dialog.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(321);
  await manual.focus();
  await expect(manual).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).not.toBeVisible();
});
