import type { Workspace } from "./domain/types";
import { analyticsVisitor } from "./privacy-analytics";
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
const workspaceReads = new Map<string, Promise<Workspace>>();
let sessionGeneration = 0;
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
  const selected = sessionStorage.getItem("ledgerboard_workspace");
  if (path === "/api/auth/signup") {
    const visitor = analyticsVisitor();
    if (visitor) {
      headers["X-Analytics-Visitor"] = visitor;
      headers["X-Analytics-Consent"] = "yes";
    }
  }
  if (selected) headers["X-Tenant-ID"] = selected;
  const response = await fetch(path, {
    // The server validates this selection against the signed-in memberships.
    credentials: "same-origin",
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(
      new Error(
        (data.error ?? "Request failed") +
          (data.details?.length ? ": " + data.details.join("; ") : ""),
      ),
      { status: response.status, code: data.code, retryAfter: data.retryAfter },
    );
  if (
    method !== "GET" &&
    /^\/api\/auth\/(login|logout|confirm|verify)/.test(path)
  ) {
    sessionGeneration++;
    workspaceReads.clear();
    window.dispatchEvent(new Event("sellerpiece-session-changed"));
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel("sellerpiece-session");
      channel.postMessage("changed");
      channel.close();
    }
  }
  return data as T;
}
export async function loadWorkspace(period?: { start: string; end: string }) {
  const query =
    period && config.mode === "live" ? `?${new URLSearchParams(period)}` : "";
  const key = JSON.stringify([
    config.mode,
    sessionStorage.getItem("ledgerboard_workspace"),
    sessionGeneration,
    query,
  ]);
  const existing = workspaceReads.get(key);
  if (existing) return existing;
  const pending = request<Workspace>(
    `/api/${config.mode}/workspace${query}`,
  ).finally(() => {
    if (workspaceReads.get(key) === pending) workspaceReads.delete(key);
  });
  workspaceReads.set(key, pending);
  return pending;
}
export async function mutate(
  path: string,
  body?: unknown,
  method = "POST",
  mode = config.mode,
) {
  if (mode === "fixture" && config.mode === "live")
    throw new Error(
      "The public demo is read-only. Open your own workspace to save changes.",
    );
  return request<Workspace>(`/api/${config.mode}/${path}`, body, method);
}
