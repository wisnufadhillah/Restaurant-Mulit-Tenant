import { createDatabaseClient } from "./client";
import { databaseUrl } from "./config";

async function seedReservationDemo() {
  const target = new URL(databaseUrl());
  if (target.hostname !== "127.0.0.1" || target.port !== "55432" || target.pathname !== "/restaurant" || target.username !== "restaurant") {
    throw new Error("Local demo database required");
  }

  const db = createDatabaseClient();
  try {
    const tenant = await db.tenant.findFirst({ where: { slug: "demo-padang", status: "active" }, select: { id: true } });
    if (!tenant) throw new Error("Active demo-padang tenant required");
    const outlets = await db.outlet.findMany({ where: { tenantId: tenant.id, isActive: true }, select: { id: true }, take: 2 });
    if (outlets.length !== 1) throw new Error("Exactly one active demo-padang outlet required");
    const outletId = outlets[0].id;

    await db.$transaction(async tx => {
      for (let weekday = 0; weekday < 7; weekday++) {
        const open = weekday === 2 || weekday === 5;
        const hours = { openMinute: open ? 600 : null, closeMinute: open ? 1320 : null };
        await tx.weeklyHours.upsert({
          where: { tenantId_outletId_weekday: { tenantId: tenant.id, outletId, weekday } },
          create: { tenantId: tenant.id, outletId, weekday, ...hours },
          update: hours,
        });
      }

      for (const capacity of [2, 4]) {
        const existing = await tx.diningTable.findFirst({ where: { tenantId: tenant.id, outletId, isActive: true, capacity }, select: { id: true } });
        if (existing) continue;
        const name = `Demo fixture ${capacity} orang`;
        await tx.diningTable.upsert({
          where: { tenantId_outletId_name: { tenantId: tenant.id, outletId, name } },
          create: { tenantId: tenant.id, outletId, name, capacity, isActive: true },
          update: { capacity, isActive: true },
        });
      }
    });
    console.info("Local demo reservation fixture ensured: Tuesday and Friday 10:00–22:00 WIB; other weekdays explicitly closed; active tables for 2 and 4 guests.");
  } finally {
    await db.$disconnect();
  }
}

void seedReservationDemo().catch(() => {
  console.error("Reservation demo seed failed; only the guarded local database is allowed.");
  process.exitCode = 1;
});
