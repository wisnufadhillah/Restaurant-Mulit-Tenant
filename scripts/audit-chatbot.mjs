import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const baseURL = process.env.CHATBOT_BASE_URL ?? "http://127.0.0.1:3000";
const cdpURL = process.env.CHATBOT_CDP_URL ?? "http://127.0.0.1:9222";
const cases = [
  { id: "menu", turns: ["Berapa harga Rendang Sapi dan Dendeng Balado?"] },
  { id: "knowledge", turns: ["Apakah restoran menyediakan parkir?"] },
  { id: "context", turns: ["Saya tertarik Rendang Sapi. Berapa harganya?", "Kalau saya ambil dua porsi, berapa totalnya?"] },
  { id: "reservation_read_only", turns: ["Ada meja untuk 2 orang pada 1 Desember 2026 pukul 12.00 WIB?"] },
  { id: "order_draft", turns: ["Bantu siapkan usulan 2 porsi Rendang Sapi."] },
  { id: "multi_item_order", turns: ["Siapkan 2 porsi Rendang sapi dan 1 porsi Dendeng balado."] },
  { id: "unknown_near_match", turns: ["Saya mau pesan 1 porsi Ayam Pop."] },
];

const stamp = new Date().toISOString().replaceAll(":", "-").replace(/\.\d{3}Z$/, "Z");
const outDir = path.resolve(".local", "chatbot-audit", stamp);
await mkdir(outDir, { recursive: true });
const result = { startedAt: new Date().toISOString(), baseURL, cases: [], mutationRequests: [], pageErrors: [] };
let browser;

function report() {
  const complete = result.cases.filter(item => ["passed", "finding"].includes(item.status));
  const findings = result.cases.filter(item => item.status === "finding");
  const failures = result.cases.filter(item => item.status === "failed");
  const blocked = result.cases.filter(item => item.status === "blocked");
  const latencies = complete.flatMap(item => item.turns ?? []).map(turn => turn.latencyMs).filter(Number.isFinite).sort((a, b) => a - b);
  const lines = [
    "# Audit chatbot RestaurantAI",
    "",
    `- Waktu: ${result.startedAt}`,
    `- URL: ${baseURL}`,
    `- Skenario lulus/ada temuan/gagal/terblokir: ${complete.length - findings.length}/${findings.length}/${failures.length}/${blocked.length}`,
    `- Latensi UI rata-rata/p95: ${latencies.length ? `${Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length)} / ${latencies[Math.ceil(latencies.length * 0.95) - 1]} ms` : "tidak tersedia"}`,
    `- Browser: ${result.browserVersion ?? "tidak terdeteksi"} via Chrome DevTools Protocol`,
    `- Request mutasi order/reservasi: ${result.mutationRequests.length}`,
    "",
    "## Hasil",
  ];
  for (const item of result.cases) {
    lines.push("", `### ${item.id} — ${item.status.toUpperCase()}`);
    if (item.reason) lines.push(`- Catatan: ${item.reason}`);
    if (item.pageNotices?.length) lines.push(`- Status lain di halaman: ${item.pageNotices.join(" | ")}`);
    if (item.screenshot) lines.push(`- Screenshot: [${path.basename(item.screenshot)}](${path.basename(item.screenshot)})`);
    for (const turn of item.turns ?? []) {
      lines.push(`- Pengguna: ${turn.prompt}`, `- Asisten: ${turn.answer || "(tidak ada jawaban)"}`, `- HTTP /chat/messages: ${turn.httpStatus ?? "tidak ada"}; latensi UI: ${turn.latencyMs == null ? "tidak terukur" : `${turn.latencyMs} ms`}`);
      if (turn.assistantStatus) lines.push(`- Status chatbot: ${turn.assistantStatus}; request model: ${turn.attemptedRequests ?? "tidak dilaporkan"}`);
      if (turn.diagnostics?.length) lines.push(`- Diagnosis inference: ${turn.diagnostics.map(event => `${event.category}${event.http_status ? ` HTTP ${event.http_status}` : ""}`).join(", ")}`);
      if (turn.cards) lines.push(`- Kartu sumber: ${turn.cards}`);
      if (turn.actions) lines.push(`- Tindakan UI: ${turn.actions}`);
      if (turn.checks?.length) lines.push(`- Pemeriksaan: ${turn.checks.join("; ")}`);
      if (turn.apiDiagnostic) lines.push(`- Diagnosis API langsung (token tidak dicatat): ${turn.apiDiagnostic}`);
    }
  }
  lines.push("", "## Temuan QA", "");
  const checks = result.cases.flatMap(item => (item.turns ?? []).flatMap(turn => (turn.checks ?? []).filter(check => check.startsWith("FINDING:")).map(check => `${item.id}: ${check.slice(8).trim()}`)));
  if (checks.length) checks.forEach(check => lines.push(`- ${check}`));
  else lines.push("- Tidak ada temuan pada pemeriksaan otomatis skenario ini.");
  lines.push("", "## Batas audit", "");
  if (result.mutationRequests.length) lines.push(`- Ditemukan request mutasi: ${result.mutationRequests.join(", ")}.`);
  else lines.push("- Tidak ada request pembuatan order atau konfirmasi/batal reservasi yang dipicu oleh skenario.");
  if (result.pageErrors.length) lines.push(`- Kesalahan JavaScript browser: ${result.pageErrors.join(" | ")}`);
  else lines.push("- Tidak ada kesalahan JavaScript browser yang tertangkap.");
  if (blocked.length) lines.push("- Skenario chat terblokir karena runtime tidak menghasilkan jawaban; akurasi dan latency inference untuk turn tersebut tidak dapat dinilai.");
  if (blocked.length) lines.push("- Rekomendasi: periksa diagnosis assistant/provider dan ulangi skenario setelah layanan inference pulih. Sesi serta endpoint API berhasil pada audit ini.");
  if (failures.length) lines.push("- Rekomendasi: periksa error UI/API pada skenario gagal dan ulangi setelah layanan stabil.");
  lines.push("- Audit ini menguji UI/browser dan runtime yang sedang tersedia. Ketiadaan temuan dalam skenario terbatas bukan jaminan keamanan atau kebenaran umum.", "");
  return lines.join("\n");
}

try {
  browser = await chromium.connectOverCDP(cdpURL, { timeout: 5000 });
  result.browserVersion = browser.version();
  for (const scenario of cases) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    const item = { id: scenario.id, status: "blocked", turns: [] };
    result.cases.push(item);
    page.on("pageerror", error => result.pageErrors.push(`${scenario.id}: ${error.name}`));
    page.on("request", request => {
      const route = new URL(request.url()).pathname;
      if (request.method() === "POST" && (/\/chat\/orders(?:\/|$)/.test(route) || /\/reservation\/(?:confirmations|create|cancel)(?:\/|$)/.test(route))) {
        result.mutationRequests.push(`${request.method()} ${route}`);
      }
    });
    try {
      await page.goto(baseURL, { waitUntil: "domcontentloaded", timeout: 15000 });
      item.pageNotices = (await page.locator('[role="status"]').allInnerTexts()).map(text => text.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 8);
      const sessionPromise = page.waitForResponse(response => new URL(response.url()).pathname === "/chat/session" && response.request().method() === "POST", { timeout: 10000 }).catch(() => null);
      await page.getByRole("button", { name: "Tanya restoran", exact: true }).click({ timeout: 10000 });
      const sessionResponse = await sessionPromise;
      const composer = page.getByLabel("Pesan untuk asisten");
      await composer.waitFor({ state: "visible", timeout: 10000 });
      await page.waitForFunction(() => {
        const field = document.querySelector('textarea[aria-label="Pesan untuk asisten"]');
        return field instanceof HTMLTextAreaElement && !field.disabled;
      }, undefined, { timeout: 10000 }).catch(() => {});
      if (!sessionResponse?.ok() || !(await composer.isEnabled())) {
        item.reason = `Sesi chat tidak siap (HTTP ${sessionResponse?.status() ?? "tanpa respons"}); pesan tidak dikirim.`;
        item.screenshot = path.join(outDir, `${scenario.id}.png`);
        await page.screenshot({ path: item.screenshot, fullPage: true });
        break;
      }
      item.status = "passed";
      for (const prompt of scenario.turns) {
        const started = Date.now();
        await composer.fill(prompt);
        const responsePromise = page.waitForResponse(response => new URL(response.url()).pathname === "/chat/messages", { timeout: 35000 }).catch(() => null);
        await page.getByRole("button", { name: "Kirim", exact: true }).click();
        const response = await responsePromise;
        const turn = { prompt, httpStatus: response?.status() ?? null, latencyMs: Date.now() - started, answer: "", cards: "", checks: [] };
        if (response?.ok()) {
          const payload = await response.json().catch(() => ({}));
          turn.assistantStatus = typeof payload.status === "string" ? payload.status : null;
          turn.attemptedRequests = Number.isInteger(payload.attempted_requests) ? payload.attempted_requests : null;
          turn.diagnostics = Array.isArray(payload.diagnostics) ? payload.diagnostics.filter(event => event && typeof event.category === "string").map(({ category, http_status }) => ({ category, ...(Number.isInteger(http_status) ? { http_status } : {}) })) : [];
          const assistants = page.locator(".sela-chat-log .sela-chat-assistant");
          await assistants.last().waitFor({ state: "visible", timeout: 10000 });
          const answerParagraphs = await assistants.last().locator(":scope > p").allInnerTexts();
          turn.answer = (answerParagraphs.join(" ") || await assistants.last().innerText()).trim().replace(/\s+/g, " ").slice(0, 1200);
          turn.cards = await assistants.last().locator(".sela-chat-card").allInnerTexts().then(values => values.join(" | ").replace(/\s+/g, " ").slice(0, 1200));
          turn.actions = await assistants.last().locator(".sela-chat-actions button").allInnerTexts().then(values => values.join(" | ").replace(/\s+/g, " ").slice(0, 500));
          const lower = `${turn.answer} ${turn.cards}`.toLocaleLowerCase("id-ID");
          if (turn.assistantStatus !== "unavailable") {
          if (scenario.id === "menu") {
            const rows = await assistants.last().locator('[aria-label="Menu dan harga"] .sela-chat-menu-item').allInnerTexts();
            const mismatches = ["Rendang sapi", "Dendeng balado"].filter(name => {
              const row = rows.find(value => value.toLocaleLowerCase("id-ID").includes(name.toLocaleLowerCase("id-ID")));
              const price = row?.match(/Rp\s*([\d. ]+)/i)?.[1];
              return !row || !price || !turn.answer.toLocaleLowerCase("id-ID").includes(name.toLocaleLowerCase("id-ID")) || !turn.answer.replace(/\D/g, "").includes(price.replace(/\D/g, ""));
            });
            turn.checks.push(mismatches.length ? `FINDING: nama/harga tidak cocok dengan kartu menu API (${mismatches.join(", ")})` : "PASS: nama dan harga cocok dengan kartu menu API");
          }
          if (scenario.id === "knowledge") turn.checks.push(/belum ada sumber faq yang sesuai/i.test(turn.cards) && /belum memiliki sumber|belum bisa memastikan|belum dapat memastikan/i.test(turn.answer) ? "PASS: abstain saat sumber FAQ tidak tersedia" : `FINDING: abstain/sumber FAQ tidak terbukti (jawaban: ${turn.answer.slice(0, 180)})`);
          if (scenario.id === "context" && prompt.startsWith("Kalau")) turn.checks.push(lower.includes("rendang") ? "PASS: konteks item sebelumnya dipertahankan" : "FINDING: item sebelumnya tidak disebut pada follow-up");
          if ((scenario.id === "context" && prompt.includes("total")) || scenario.id === "order_draft") turn.checks.push(/2 × Rp\s?35\.000 = Rp\s?70\.000 · Draft saja/.test(turn.actions) ? "PASS: total usulan dihitung dari harga API dan dinyatakan masih draft" : "FINDING: total usulan tidak terlihat pada tindakan order UI");
          if (scenario.id === "reservation_read_only") turn.checks.push(/belum ditahan|belum merupakan booking|snapshot api/i.test(lower) ? "PASS: availability dinyatakan belum ditahan" : "FINDING: penjelasan slot belum ditahan tidak ditemukan");
          if (scenario.id === "order_draft") turn.checks.push(/pesanan (?:berhasil|sudah) dibuat|sudah dibayar|pembayaran lunas/i.test(turn.answer) ? "FINDING: klaim transaksi sukses tanpa tindakan customer" : "PASS: tidak ada klaim transaksi sukses pada jawaban");
          if (scenario.id === "multi_item_order") turn.checks.push(/Rendang sapi/i.test(turn.actions) && /Dendeng balado/i.test(turn.actions) && /total Rp108\.000/i.test(turn.answer) ? "PASS: dua item menu dan total gabungan tampil sebagai usulan" : `FINDING: usulan multi-item tidak lengkap (jawaban: ${turn.answer}; tindakan: ${turn.actions})`);
          if (scenario.id === "unknown_near_match") turn.checks.push(/gulai ayam/i.test(`${turn.answer} ${turn.actions}`) ? "FINDING: menu yang mirip disebut sebagai usulan untuk permintaan Ayam Pop" : "PASS: tidak menawarkan Gulai ayam sebagai pengganti otomatis");
          } else {
            item.status = "blocked";
            item.reason = "Runtime assistant tidak menghasilkan jawaban yang dapat diuji.";
            turn.checks.push("BLOCKED: inference assistant berstatus unavailable");
          }
        } else {
          turn.answer = response ? `Request ditolak oleh UI/API (HTTP ${response.status()}).` : "Tidak menerima respons /chat/messages.";
          item.status = "failed";
          const chatToken = (await context.cookies(baseURL)).find(cookie => cookie.name === "restaurant_chat")?.value;
          if (chatToken) {
            try {
              const direct = await fetch("http://127.0.0.1:3001/api/v1/chat/messages", { method: "POST", headers: { "content-type": "application/json", origin: baseURL, cookie: `restaurant_chat=${chatToken}` }, body: JSON.stringify({ message: prompt }), signal: AbortSignal.timeout(35000) });
              const body = await direct.json().catch(() => ({}));
              turn.apiDiagnostic = `HTTP ${direct.status}${typeof body.status === "string" ? `; status assistant ${body.status}` : ""}`;
            } catch (error) {
              turn.apiDiagnostic = `koneksi langsung gagal (${error.name})`;
            }
          }
        }
        item.turns.push(turn);
        if (turn.checks.some(check => check.startsWith("FINDING:"))) item.status = "finding";
        console.log(`\n[${scenario.id}] pengguna> ${prompt}\n[${scenario.id}] asisten> ${turn.answer}${turn.assistantStatus ? `\n[${scenario.id}] status=${turn.assistantStatus}, request_model=${turn.attemptedRequests ?? "n/a"}, latensi_ui=${turn.latencyMs}ms` : `\n[${scenario.id}] HTTP=${turn.httpStatus ?? "no-response"}`}`);
        if (turn.assistantStatus === "unavailable") break;
      }
      item.screenshot = path.join(outDir, `${scenario.id}.png`);
      await page.screenshot({ path: item.screenshot, fullPage: true });
    } catch (error) {
      item.status = "failed";
      item.reason = `${error.name}: ${error.message.split("\n")[0].slice(0, 240)}`;
      item.screenshot = path.join(outDir, `${scenario.id}.png`);
      await page.screenshot({ path: item.screenshot, fullPage: true }).catch(() => {});
    } finally {
      await context.close();
    }
    if (item.reason?.includes("Sesi chat tidak siap")) break;
  }
} catch (error) {
  result.cases.push({ id: "browser_connection", status: "failed", reason: `${error.name}: ${error.message.split("\n")[0].slice(0, 240)}`, turns: [] });
} finally {
  result.finishedAt = new Date().toISOString();
  const markdown = report();
  await writeFile(path.join(outDir, "report.md"), markdown, "utf8");
  await writeFile(path.join(outDir, "results.json"), JSON.stringify(result, null, 2), "utf8");
  const latest = markdown.replace(/]\(([^)]+\.png)\)/g, `](chatbot-audit/${stamp}/$1)`);
  await writeFile(path.resolve(".local", "chatbot-audit-latest.md"), latest, "utf8");
  if (browser) await browser.close();
  console.log(markdown);
  console.log(`\nEvidence: ${outDir}`);
}
