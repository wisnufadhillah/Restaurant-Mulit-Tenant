import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";
const distDir = process.env.WEB_DIST_DIR;
if (distDir && !/^\.next-browser-[a-f0-9-]+$/.test(distDir)) throw new Error("Invalid browser build directory");
const scriptSource = process.env.NODE_ENV === "development" ? "'self' 'unsafe-inline' 'unsafe-eval'" : "'self' 'unsafe-inline'";
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Content-Security-Policy", value: `default-src 'self'; script-src ${scriptSource}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(), payment=()" },
];
const config: NextConfig = {
  outputFileTracingRoot: path.resolve(fileURLToPath(new URL("../..", import.meta.url))),
  async headers() { return [{ source: "/(.*)", headers: securityHeaders }]; },
  ...(distDir ? { distDir } : {})
};
export default config;
