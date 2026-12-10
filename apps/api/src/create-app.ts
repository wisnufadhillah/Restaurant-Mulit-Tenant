import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { ApiErrorFilter } from "./http/error.filter";
import { registerApiDocs } from "./api-docs";
import { randomUUID } from "node:crypto";
import { applyApiSecurityHeaders } from "./http/security-headers";

export async function createApp() {
  const app = await NestFactory.create(AppModule, { logger: ["error", "warn", "log"] });
  app.use((request: { url?: string }, response: { setHeader(name: string, value: string): void }, next: () => void) => {
    const path = request.url?.split("?")[0];
    applyApiSecurityHeaders(response, path === "/docs" || path === "/openapi.json" || path === "/api/v1/docs" || path === "/api/v1/openapi.json");
    response.setHeader("X-Request-Id", randomUUID());
    next();
  });
  app.setGlobalPrefix("api/v1");
  const origins = (process.env.API_ALLOWED_ORIGINS ?? "http://127.0.0.1:3000,http://localhost:3000").split(",").map(value => value.trim()).filter(Boolean);
  if (process.env.NODE_ENV === "production" && origins.some(origin => origin.startsWith("http://"))) throw new Error("Production CORS must use HTTPS origins");
  app.enableCors({ origin: origins, credentials: true });
  app.useGlobalFilters(new ApiErrorFilter());
  registerApiDocs(app);
  return app;
}
