import { test, expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';

const id = '11111111-1111-4111-8111-111111111111';

test('owner creates, approves and publishes a FAQ that appears in customer chat', async ({ page, context, request }) => {
  await request.post('http://127.0.0.1:3311/fixture/reset');
  await context.addCookies([
    { name: 'senja_staff', value: randomBytes(32).toString('base64url'), url: 'http://127.0.0.1:3100', httpOnly: true, sameSite: 'Strict' },
    { name: 'senja_staff_tenant', value: 'demo-padang', url: 'http://127.0.0.1:3100', httpOnly: true, sameSite: 'Strict' },
  ]);
  let detail: { id: string; category: string; isDemo: boolean; activeRevision: number | null; revisions: Array<Record<string, unknown>> } | null = null;
  await page.route('**/staff/knowledge**', async route => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    if (method === 'GET' && url.pathname === '/staff/knowledge') {
      const latest = detail?.revisions[0] as Record<string, unknown> | undefined;
      return route.fulfill({ json: { data: { data: detail ? [{ id, category: detail.category, isDemo: false, activeRevision: detail.activeRevision, lastReviewed: '2026-12-25', latest: latest ? { revision: latest.revision, title: latest.title, status: latest.status, approvedAt: latest.approvedAt ?? null, publishedAt: latest.publishedAt ?? null } : null }] : [], total: detail ? 1 : 0, page: 1, pageSize: 50 } } });
    }
    if (method === 'GET' && url.pathname === `/staff/knowledge/${id}`) return route.fulfill({ json: { data: detail } });
    if (method === 'POST' && url.pathname === '/staff/knowledge') {
      const input = req.postDataJSON();
      detail = { id, category: input.category, isDemo: false, activeRevision: null, revisions: [{ revision: 1, title: input.title, status: 'draft', approvedAt: null, approvedBy: null, approvalReference: null, publishedAt: null, chunks: input.chunks }] };
      return route.fulfill({ status: 201, json: { data: { documentId: id, revision: 1, status: 'draft' } } });
    }
    const action = url.pathname.match(new RegExp(`^/staff/knowledge/${id}/revisions/(\\d+)/(approve|publish|rollback)$`));
    if (method === 'POST' && action && detail) {
      const revision = detail.revisions.find(item => item.revision === Number(action[1]))!;
      if (action[2] === 'approve') Object.assign(revision, { status: 'approved', approvedAt: '2026-12-25T10:00:00.000Z', approvalReference: req.postDataJSON().reference });
      if (action[2] === 'publish' || action[2] === 'rollback') { Object.assign(revision, { status: 'published', publishedAt: '2026-12-25T10:01:00.000Z' }); detail.activeRevision = Number(action[1]); }
      return route.fulfill({ json: { data: { documentId: id, revision: Number(action[1]) } } });
    }
    return route.fulfill({ status: 404, json: { message: 'Not found' } });
  });

  await page.goto('/dashboard?tab=knowledge');
  await expect(page.getByRole('heading', { name: 'FAQ chatbot', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tambah FAQ', exact: true }).click();
  await page.getByLabel('Judul pertanyaan', { exact: true }).fill('Apakah tersedia parkir?');
  await page.getByLabel('Topik', { exact: true }).selectOption('facilities');
  await page.getByLabel('Bagian 1 (maksimal 2.000 karakter)', { exact: true }).fill('Pengunjung dapat menggunakan area parkir restoran selama jam buka.');
  await page.getByRole('button', { name: 'Simpan sebagai draft', exact: true }).click();
  await expect(page.getByText('Versi 1 · Draft · perlu diperiksa', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Lihat revisi', exact: true }).click();
  await page.getByLabel('Catatan pemeriksaan pemilik', { exact: true }).fill('Dicocokkan dengan kebijakan restoran tanggal 25 Desember.');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Setujui revisi', exact: true }).click();
  await expect(page.getByText('Disetujui · siap dipublikasikan', { exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Publikasikan', exact: true }).click();
  await expect(page.getByText('FAQ dipublikasikan dan tersedia untuk chatbot.', { exact: true })).toBeVisible();
  await expect(page.getByText('Versi 1 · Tayang di chatbot', { exact: true })).toBeVisible();

  await page.route('**/chat/session**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.route('**/chat/messages**', route => {
    const revision = detail?.revisions.find(item => item.status === 'published')!;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ input: 'Apakah ada parkir?', message: 'Pengunjung dapat menggunakan area parkir restoran selama jam buka.', cards: [{ type: 'knowledge', data: [{ documentId: id, revision: revision.revision, position: 0, title: revision.title, text: (revision.chunks as Array<{ text: string }>)[0].text }] }] }) });
  });
  await page.goto('/r/demo-padang/chat');
  await page.getByRole('button', { name: 'Chat AI', exact: true }).click();
  await page.getByLabel('Pesan untuk asisten').fill('Apakah ada parkir?');
  await page.getByRole('button', { name: 'Kirim', exact: true }).click();
  const answer = page.getByText('Pengunjung dapat menggunakan area parkir restoran selama jam buka.', { exact: true });
  await expect(answer.first()).toBeVisible();
  await page.getByText('Sumber jawaban', { exact: true }).click();
  await expect(page.getByText('Apakah tersedia parkir?', { exact: true })).toBeVisible();
  await expect(answer.nth(1)).toBeVisible();
});
