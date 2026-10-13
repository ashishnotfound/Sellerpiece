import type { Workspace } from "./domain/types";
export type AppConfig = {
  mode: "fixture" | "live";
  supabaseUrl: string | null;
  publishableKey: string | null;
};
export let config: AppConfig = {
  mode: "fixture",
  supabaseUrl: null,
  publishableKey: null,
};
export async function initialize() {
  config = await request<AppConfig>("/api/config");
  return config;
}
export async function request<T>(
  path: string,
  body?: unknown,
  method = "GET",
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const response = await fetch(path, {
    credentials: "same-origin",
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      (data.error ?? "Request failed") +
        (data.details?.length ? ": " + data.details.join("; ") : ""),
    );
  return data as T;
}
export async function loadWorkspace() {
  return request<Workspace>(`/api/${config.mode}/workspace`);
}
export async function mutate(path: string, body?: unknown, method = "POST") {
  return request<Workspace>(`/api/${config.mode}/${path}`, body, method);
}
