import { notFound } from "next/navigation";
import ChatbotWidget from "../../../components/ChatbotWidget";
import { API_ORIGIN } from "../../../staff-session";

export default async function RestaurantChatPage({ params }: { params: Promise<{ tenantSlug: string }> }) {
  const { tenantSlug } = await params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tenantSlug) || tenantSlug.length > 80) notFound();
  try {
    const response = await fetch(`${API_ORIGIN}/api/v1/public/tenants/${encodeURIComponent(tenantSlug)}/restaurant`, { cache: "no-store", signal: AbortSignal.timeout(5000), redirect: "error" });
    if (!response.ok) notFound();
    const result = await response.json() as { data?: { name?: unknown; outlets?: unknown } };
    if (typeof result.data?.name !== "string" || !Array.isArray(result.data.outlets) || result.data.outlets.length !== 1) notFound();
    return <main className="senja-shell"><h1>Chat dengan {result.data.name}</h1><ChatbotWidget key={tenantSlug} tenantSlug={tenantSlug} /></main>;
  } catch { notFound(); }
}
