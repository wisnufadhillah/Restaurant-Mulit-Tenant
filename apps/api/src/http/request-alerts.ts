export type AlertSignal = {
  event: "api.alert";
  alert: "http_error_rate" | "order_confirmation_503";
  window_seconds: number;
  count: number;
  threshold: number;
  status_class: "4xx" | "5xx";
  path_group: string;
  status: number;
  request_id: string;
};

const WINDOW_MS = 5 * 60_000;
const ERROR_THRESHOLD = 5;
const ORDER_CONFIRMATION_503_THRESHOLD = 3;

type Bucket = { startedAt: number; count: number; alerted: boolean };

export class RequestAlertTracker {
  private readonly buckets = new Map<string, Bucket>();

  observe(status: number, path: string, requestId: string, now = Date.now()): AlertSignal | null {
    if (status < 400) return null;
    const statusClass = status >= 500 ? "5xx" : "4xx";
    const special = status === 503 && path.endsWith("/chat/orders/confirmations");
    const signals: AlertSignal[] = [];
    const keys = [`${statusClass}:http`];
    if (special) keys.push("5xx:order_confirmation");
    for (const key of keys) {
      const pathGroup = key.endsWith(":order_confirmation") ? "order_confirmation" : "http";
      const current = this.buckets.get(key);
      const bucket = !current || now - current.startedAt >= WINDOW_MS
        ? { startedAt: now, count: 0, alerted: false }
        : current;
      bucket.count += 1;
      this.buckets.set(key, bucket);
      const threshold = pathGroup === "order_confirmation" ? ORDER_CONFIRMATION_503_THRESHOLD : ERROR_THRESHOLD;
      if (!bucket.alerted && bucket.count >= threshold) {
        bucket.alerted = true;
        signals.push({
          event: "api.alert",
          alert: pathGroup === "order_confirmation" ? "order_confirmation_503" : "http_error_rate",
          window_seconds: WINDOW_MS / 1000,
          count: bucket.count,
          threshold,
          status_class: statusClass,
          path_group: pathGroup,
          status,
          request_id: requestId,
        });
      }
    }
    return signals[0] ?? null;
  }
}
