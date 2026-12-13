import type { Category, Product, Settings } from "../../shared/types";
export type PublicData = {
  brand: Settings;
  categories: Category[];
  products: Product[];
  demo: boolean;
  auth: { url: string; key: string } | null;
};
let access: () => Promise<string> = async () => "";
export async function authClient(config: NonNullable<PublicData["auth"]>) {
  const { createClient } = await import("@supabase/supabase-js");
  if (!client) client = createClient(config.url, config.key);
  access = async () =>
    (await client!.auth.getSession()).data.session?.access_token || "";
  return client;
}
let client: import("@supabase/supabase-js").SupabaseClient | undefined;
export async function api<T = any>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (/^\/(owner|account|admin)(\/|$)/.test(path))
    headers.Authorization = "Bearer " + (await access());
  const upload = body instanceof Blob;
  if (body !== undefined && !(body instanceof FormData))
    headers["Content-Type"] = upload ? body.type : "application/json";
  const response = await fetch("/api" + path, {
    method,
    headers,
    body:
      body === undefined
        ? undefined
        : upload || body instanceof FormData
          ? body
          : JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw Object.assign(
      Error(detail?.error || "Service unavailable. Please try again."),
      { status: response.status },
    );
  }
  return response.json();
}
export async function logout() {
  sessionStorage.removeItem("practice-access");
  if (client) await client.auth.signOut();
}
