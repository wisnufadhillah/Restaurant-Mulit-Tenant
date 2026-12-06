import { test, expect } from '@playwright/test';

test('payment return ignores forged payment status and directs customers back to their existing tab', async ({ page }) => {
  let writes = 0;
  await page.route('**/chat/orders', route => { writes++; return route.abort(); });
  await page.goto('/payment/return?transaction_status=settlement&status_code=200');
  await expect(page.getByRole('heading', { name: 'Kembali ke restoran' })).toBeVisible();
  await expect(page.getByText('Proses di halaman pembayaran telah berakhir. Status pembayaran tetap diperiksa melalui server restoran.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Buka website restoran' })).toHaveAttribute('href', '/');
  await expect(page.getByText('Pembayaran berhasil', { exact: true })).toHaveCount(0);
  expect(writes).toBe(0);
});
