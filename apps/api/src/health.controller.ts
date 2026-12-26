import { Controller, Get, OnModuleDestroy, ServiceUnavailableException } from "@nestjs/common";
import { createDatabaseClient } from "./database/client";

@Controller("health")
export class HealthController implements OnModuleDestroy {
  private readonly db = createDatabaseClient();

  @Get()
  check() {
    return { status: "ok", service: "restaurant-api" };
  }

  @Get("ready")
  async ready() {
    try {
      await this.db.$queryRaw`SELECT 1`;
      return { status: "ready", service: "restaurant-api", checks: { database: "ok" } };
    } catch {
      throw new ServiceUnavailableException({ status: "not_ready", service: "restaurant-api" });
    }
  }

  async onModuleDestroy() { await this.db.$disconnect(); }
}
