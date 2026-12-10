import { NextResponse } from "next/server";
import { API_ORIGIN } from "../staff-session";

const safeMessage = (payload: unknown, fallback: string) => {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return fallback;
  const value = payload as { message?: unknown; error?: { message?: unknown } };
  const message = typeof value.message === "string" ? value.message : typeof value.error?.message === "string" ? value.error.message : "";
  return message.length > 0 && message.length <= 240 ? message : fallback;
};

export async function proxyOrderRequest(request: Request, sessionToken: string, endpoint: string, options: {
  timeoutMs: number;
  fallbackMessage: string;
  retryTransport?: boolean;
}) {
  const headers = { "Cache-Control": "no-store" };
  const body = await request.text();
  const attempts = options.retryTransport ? 2 : 1;

  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(`${API_ORIGIN}/api/v1/chat/orders${endpoint}`, {
        method: "POST",
        headers: {
          cookie: `restaurant_chat=${sessionToken}`,
          origin: request.headers.get("origin") ?? "",
          "content-type": "application/json",
        },
        body,
        cache: "no-store",
        signal: AbortSignal.timeout(options.timeoutMs),
        redirect: "error",
      });
      const payload = await response.json().catch(() => null);
      const responseHeaders: Record<string, string> = { ...headers };
      const requestId = response.headers.get("x-request-id");
      if (requestId && /^[0-9a-f-]{36}$/i.test(requestId)) responseHeaders["X-Request-Id"] = requestId;
      if (!payload) {
        if (response.status >= 500 && attempt + 1 < attempts) continue;
        return NextResponse.json({ message: options.fallbackMessage }, { status: response.status >= 400 ? response.status : 503, headers: responseHeaders });
      }
      if (!response.ok) return NextResponse.json({ message: safeMessage(payload, options.fallbackMessage) }, { status: response.status, headers: responseHeaders });
      return NextResponse.json(payload, { status: response.status, headers: responseHeaders });
    } catch {
      if (attempt + 1 < attempts) continue;
      return NextResponse.json({ message: options.fallbackMessage }, { status: 503, headers });
    }
  }

  return NextResponse.json({ message: options.fallbackMessage }, { status: 503, headers });
}
