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
        const hours = { openMinute: 600, closeMinute: 1320 };
        await tx.weeklyHours.upsert({
          where: { tenantId_outletId_weekday: { tenantId: tenant.id, outletId, weekday } },
          create: { tenantId: tenant.id, outletId, weekday, ...hours },
          update: hours,
        });
      }

      await tx.diningTable.updateMany({ where: { tenantId: tenant.id, outletId, name: 'Demo fixture 2 orang' }, data: { name: 'Meja A1' } });
      await tx.diningTable.updateMany({ where: { tenantId: tenant.id, outletId, name: 'codex-e2e-reservation-capacity-4' }, data: { name: 'Meja B1' } });
      for (const [name, capacity] of [['Meja A1', 2], ['Meja A2', 2], ['Meja B1', 4], ['Meja B2', 4], ['Meja C1', 6]] as const) {
        await tx.diningTable.upsert({
          where: { tenantId_outletId_name: { tenantId: tenant.id, outletId, name } },
          create: { tenantId: tenant.id, outletId, name, capacity, isActive: true },
          update: { capacity, isActive: true },
        });
      }
    });
    console.info("Local demo reservation fixture ensured: daily 10:00–22:00 WIB; tables A1/A2 (2), B1/B2 (4), C1 (6).");
  } finally {
    await db.$disconnect();
  }
}

void seedReservationDemo().catch(() => {
  console.error("Reservation demo seed failed; only the guarded local database is allowed.");
  process.exitCode = 1;
});
