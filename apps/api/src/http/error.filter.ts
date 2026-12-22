import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { ReservationRateLimitException } from "../restaurant/reservation-limiter";
import { PaymentsDisabledException } from "../restaurant/payments";
import { RequestAlertTracker } from "./request-alerts";

const errors: Record<number, [string, string]> = {
  400: ["INVALID_REQUEST", "Permintaan tidak valid."],
  401: ["UNAUTHORIZED", "Akses tidak terverifikasi."],
  403: ["FORBIDDEN", "Akses ditolak."],
  404: ["NOT_FOUND", "Informasi tidak ditemukan."],
  405: ["METHOD_NOT_ALLOWED", "Metode tidak diizinkan."],
  409: ["CONFLICT", "Permintaan bertentangan dengan kondisi saat ini."],
  413: ["PAYLOAD_TOO_LARGE", "Data terlalu besar."],
  422: ["VALIDATION_FAILED", "Data permintaan tidak valid."],
  429: ["RATE_LIMITED", "Terlalu banyak permintaan."],
  503: ["SERVICE_UNAVAILABLE", "Layanan belum tersedia. Silakan coba lagi."],
};

@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiErrorFilter.name);
  private readonly alerts = new RequestAlertTracker();

  catch(exception: unknown, host: ArgumentsHost) {
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    const details = exception instanceof HttpException ? exception.getResponse() : null;
    const conflictDetails = details && typeof details === "object" && !Array.isArray(details) ? details as Record<string, unknown> : null;
    const specificConflict = status === 409 && conflictDetails && typeof conflictDetails.code === "string" && typeof conflictDetails.message === "string" && conflictDetails.message.length <= 240;
    const [code, message] = specificConflict
      ? [conflictDetails.code as string, conflictDetails.message as string]
      : exception instanceof PaymentsDisabledException
      ? ["PAYMENTS_DISABLED", "Pembayaran belum tersedia."]
      : errors[status] ?? ["INTERNAL_ERROR", "Terjadi gangguan layanan."];
    const logCode = /^[A-Z0-9_]{1,64}$/.test(code) ? code : "HTTP_ERROR";
    const http = host.switchToHttp();
    const response = http.getResponse();
    const request = typeof http.getRequest === "function" ? http.getRequest<{ method?: string; path?: string; url?: string }>() : undefined;
    const requestId = typeof response.getHeader === "function" && response.getHeader("X-Request-Id")
      ? String(response.getHeader("X-Request-Id"))
      : randomUUID();
    const path = request?.path ?? request?.url?.split("?")[0] ?? "unknown";
    const expectedReceiptProbe = status === 403 && /^\/api\/v1\/public\/tenants\/[a-z0-9]+(?:-[a-z0-9]+)*\/reservations\/receipt$/.test(path);
    if (!expectedReceiptProbe && status >= 500) this.logger.error(JSON.stringify({ event: "api.request.error", request_id: requestId, method: request?.method ?? "unknown", path, status }));
    else if (!expectedReceiptProbe && status >= 400) this.logger.warn(JSON.stringify({ event: "api.request.rejected", request_id: requestId, method: request?.method ?? "unknown", path, status, code: logCode }));
    const alert = expectedReceiptProbe ? undefined : this.alerts.observe(status, path, requestId);
    if (alert) this.logger.error(JSON.stringify(alert));
    if (exception instanceof PaymentsDisabledException) response.setHeader("Cache-Control", "no-store");
    if (exception instanceof ReservationRateLimitException) {
      response.setHeader("Retry-After", String(exception.retryAfterSeconds));
      response.setHeader("Cache-Control", "no-store");
    }
    response.status(status).json({ error: { code, message }, request_id: requestId });
  }
}
