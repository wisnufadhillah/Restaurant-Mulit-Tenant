import { cookies } from "next/headers";

export function chatTenantSlug(request: Request) {
  const slug = new URL(request.url).searchParams.get("tenantSlug") ?? "";
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 80 ? slug : "";
}

export async function chatSessionToken(request: Request) {
  const slug = chatTenantSlug(request);
  if (!slug) return { slug: "", token: "" };
  const values = (await cookies()).getAll(`restaurant_chat_${slug}`);
  return { slug, token: values.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(values[0].value) ? values[0].value : "" };
}
