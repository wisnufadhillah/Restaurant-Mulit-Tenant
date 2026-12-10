export const API_SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=()",
} as const;

const API_DOCS_CSP = "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

export function applyApiSecurityHeaders(response: { setHeader(name: string, value: string): void }, docs = false) {
  for (const [name, value] of Object.entries(API_SECURITY_HEADERS)) response.setHeader(name, name === "Content-Security-Policy" && docs ? API_DOCS_CSP : value);
}
