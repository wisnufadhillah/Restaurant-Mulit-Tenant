import { expect, test } from "@playwright/test";

test("chat reservation collects contact privately and confirms through reservation API", async ({ page }) => {
  let createCalls = 0;
  const receipt = { referenceCode: "chat-booking", startAt: "2026-12-03T07:00:00.000Z", endAt: "2026-12-03T08:30:00.000Z", timezone: "Asia/Jakarta", partySize: 2, status: "confirmed" };
  await page.route("**/chat/session**", route => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
  await page.route("**/chat/messages**", route => {
    const body = route.request().postDataJSON();
    if (body.reservationContext) {
      createCalls++;
      expect(route.request().headers().cookie).toContain("restaurant_reservation_demo-padang=CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC");
      expect(body.message).not.toContain("081234567890");
      expect(body.reservationContext.guestPhone).toBe("+6281234567890");
      expect(body.reservationContext.date).toBe("2026-12-04");
      expect(body.reservationContext.time).toBe("15:00");
      expect(body.reservationContext.partySize).toBe(3);
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok", message: "Reservasi berhasil dibuat.", reservation: receipt, idempotencyKey: body.reservationContext.idempotencyKey, diagnostics: [] }) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok", message: "Saya sudah menyiapkan detail kunjungan Anda.", actions: [{ id: "reservation-details", type: "reservation", label: "Lanjutkan reservasi", target: "#reservasi", date: "2026-12-03", time: "14:00", partySize: 2 }], diagnostics: [] }) });
  });
  await page.route("**/reservation/*", route => {
    const action = new URL(route.request().url()).pathname.split("/").pop();
    const reply = (data: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data }) });
    if (action === "receipt") return route.fulfill({ status: 403, contentType: "application/json", body: "{}" });
    if (action === "session") return route.fulfill({ status: 200, contentType: "application/json", headers: { "set-cookie": "restaurant_reservation_demo-padang=CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC; Path=/; HttpOnly; SameSite=Strict" }, body: JSON.stringify({ data: {} }) });
    if (action === "management") return reply({});
    if (action === "confirmations") return reply({ nonce: "chat-nonce", summary: { ...route.request().postDataJSON(), startAt: receipt.startAt, endAt: receipt.endAt, timezone: receipt.timezone, held: false } });
    if (action === "create") return reply(receipt);
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Chat AI", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Pesan untuk asisten").fill("Reservasi 2 orang besok jam 2 siang");
  await dialog.getByLabel("Pesan untuk asisten").press("Enter");
  await dialog.getByRole("button", { name: "Lanjutkan reservasi", exact: true }).click();
  await dialog.getByLabel("Nama").fill("Tamu Sintetis");
  await dialog.getByLabel("Nomor telepon").fill("0812 3456-7890");
  await dialog.getByRole("button", { name: "Periksa meja dan ringkasan", exact: true }).click();
  await expect(dialog.getByText("Periksa reservasi", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Tamu Sintetis · +6281234567890", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Koreksi detail" }).click();
  await dialog.getByLabel("Tanggal (WIB)").fill("2026-12-04");
  await dialog.getByLabel("Jam (WIB)").fill("15:00");
  await dialog.getByLabel("Jumlah tamu").fill("3");
  await dialog.getByRole("button", { name: "Periksa meja dan ringkasan" }).click();
  await expect(dialog.getByText("3 tamu · 90 menit")).toBeVisible();
  await dialog.getByRole("button", { name: "Konfirmasi reservasi", exact: true }).click();
  await expect(dialog.getByText("Reservasi terkonfirmasi", { exact: true })).toBeVisible();
  expect(createCalls).toBe(1);
  expect(await page.evaluate(() => sessionStorage.getItem("chatbot_history_v1_demo-padang")?.includes("081234567890") ?? false)).toBe(false);
  await dialog.getByRole("button", { name: "Selesai", exact: true }).click();
  await page.getByRole("button", { name: "Chat AI", exact: true }).click();
  await expect(dialog.getByRole("link", { name: "Form reservasi manual" })).toBeVisible();
});

test("chat shows manual form after two consecutive assistant failures", async ({ page }) => {
  let calls = 0;
  await page.route("**/chat/session**", route => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
  await page.route("**/chat/messages**", route => { calls++; return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "unavailable", message: "Asisten belum tersedia.", diagnostics: [{ category: "tool_transport_error" }] }) }); });
  await page.goto("/");
  await page.getByRole("button", { name: "Chat AI", exact: true }).click();
  const input = page.getByLabel("Pesan untuk asisten");
  await input.fill("Reservasi untuk besok"); await input.press("Enter");
  await input.fill("Jam 19"); await input.press("Enter");
  await expect(page.getByText("Isi form manual", { exact: true })).toBeVisible();
  expect(calls).toBe(2);
});

test("a new reservation request removes the previous slot action", async ({ page }) => {
  let calls = 0;
  const confirmations: Record<string, unknown>[] = [];
  const actions = [
    { id: "old-slot", type: "reservation", label: "Lanjutkan reservasi", target: "#reservasi", date: "2026-12-04", time: "14:30", partySize: 1 },
    { id: "current-slot", type: "reservation", label: "Lanjutkan reservasi", target: "#reservasi", date: "2026-12-04", time: "13:30", partySize: 4 },
  ];
  await page.route("**/chat/session**", route => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
  await page.route("**/chat/messages**", route => {
    const action = actions[calls++];
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok", message: "Slot tersedia.", actions: [action] }) });
  });
  await page.route("**/reservation/*", route => {
    const action = new URL(route.request().url()).pathname.split("/").pop();
    if (action === "session") return route.fulfill({ status: 200, headers: { "set-cookie": "restaurant_reservation_demo-padang=fixture; Path=/; HttpOnly; SameSite=Strict" }, contentType: "application/json", body: JSON.stringify({ data: {} }) });
    if (action === "confirmations") {
      const body = route.request().postDataJSON();
      confirmations.push(body);
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: { nonce: "fixture-nonce", summary: { ...body, startAt: "2026-12-04T06:30:00.000Z", endAt: "2026-12-04T08:00:00.000Z", timezone: "Asia/Jakarta", held: false } } }) });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Chat AI", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByLabel("Pesan untuk asisten");
  await input.fill("reservasi slot pertama"); await input.press("Enter");
  await expect(dialog.getByRole("button", { name: "Lanjutkan reservasi", exact: true })).toHaveCount(1);
  await input.fill("mau reservasi Jumat jam 13.30 siang buat 4 orang"); await input.press("Enter");
  const action = dialog.getByRole("button", { name: "Lanjutkan reservasi", exact: true });
  await expect(action).toHaveCount(1);
  await action.click();
  await expect(dialog.getByLabel("Tanggal (WIB)")).toHaveValue("2026-12-04");
  await expect(dialog.getByLabel("Jam (WIB)")).toHaveValue("13:30");
  await expect(dialog.getByLabel("Jumlah tamu")).toHaveValue("4");
  await dialog.getByLabel("Nama").fill("Tamu Sintetis");
  await dialog.getByLabel("Nomor telepon").fill("081234567890");
  await dialog.getByRole("button", { name: "Periksa meja dan ringkasan", exact: true }).click();
  await expect(dialog.getByText("Periksa reservasi", { exact: true })).toBeVisible();
  expect(confirmations).toHaveLength(1);
  expect(confirmations[0]).toMatchObject({ date: actions[1].date, time: actions[1].time, partySize: actions[1].partySize });
});
