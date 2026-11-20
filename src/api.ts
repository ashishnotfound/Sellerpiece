import type { Workspace } from "./domain/types";
import { analyticsVisitor } from "./privacy-analytics";
import type { AutomationReceipt } from "./domain/automation-v3";
import {
  createRecoveryTransport,
  type RecoveryScope,
} from "./automation-recovery";
function recoveryTransport() {
  return createRecoveryTransport({
    storage: localStorage,
    request,
    uuid: () => crypto.randomUUID(),
    digest: async (value) =>
      Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(value),
          ),
        ),
      )
        .map((v) => v.toString(16).padStart(2, "0"))
        .join(""),
    lock: async (key, fn) => {
      if (!navigator.locks)
        throw new Error(
          "Secure operation coordination unavailable; use a supported secure browser",
        );
      return navigator.locks.request(key, fn);
    },
  });
}
export async function recoverNormalizedOperations(
  workspace: Workspace,
  cancel = false,
) {
  const actorId = workspace.automationV3?.actorId;
  if (!actorId) return [];
  return recoveryTransport().recover(
    { tenantId: workspace.tenantId, actorId },
    cancel,
  );
}
const stoppingOperations = new Map<string, string>();
export async function emergencyStop(workspace: Workspace) {
  const actorId = workspace.automationV3?.actorId;
  if (!actorId) throw new Error("Authenticated stop authority unavailable");
  const scope = { tenantId: workspace.tenantId, actorId },
    key = JSON.stringify(scope);
  const eventId = stoppingOperations.get(key) ?? crypto.randomUUID();
  stoppingOperations.set(key, eventId);
  try {
    const receipt = await request<AutomationReceipt>(
      "/api/live/automation/v3/operations/emergency-stop",
      { eventId },
      "POST",
      scope,
    );
    stoppingOperations.delete(key);
    return receipt;
  } catch (error) {
    const code = Number((error as { status?: number }).status);
    if (code >= 400 && code < 500 && code !== 401 && code !== 403)
      stoppingOperations.delete(key);
    throw error;
  }
}
const pendingAutomation = new Map<
  string,
  { path: string; envelope: unknown }
>();
const ambiguousAutomationError = (error: unknown) =>
  error instanceof TypeError ||
  error instanceof SyntaxError ||
  (typeof error === "object" &&
    error !== null &&
    "status" in error &&
    Number(error.status) >= 500);
export async function saveNormalizedEdit(
  workspace: Workspace,
  action: unknown,
  offers = false,
) {
  const a =
    action as import("../server/automation-validation").AutomationAction;
  const simple = ["assignment", "pauseListings", "listingBounds"].includes(
    a.type,
  );
  const s = workspace.automation!;
  let ids: string[] = [];
  if (a.type === "listingBounds" || a.type === "financialModel")
    ids = [a.productId];
  else if (a.type === "model") ids = [a.model.productId];
  else if (
    a.type === "rule" ||
    a.type === "assignment" ||
    a.type === "pauseListings"
  )
    ids = a.productIds ?? [];
  else if (a.type === "run" && a.module === "repricer")
    ids = a.productIds ?? workspace.products.map((p) => p.id);
  else if (
    a.type === "approve" ||
    a.type === "reject" ||
    a.type === "rollback"
  ) {
    const proposals =
      a.type === "approve"
        ? a.proposalIds
        : a.type === "reject"
          ? [a.proposalId]
          : [s.executions.find((e) => e.id === a.executionId)?.proposalId];
    ids = proposals.map((id) => {
      const p = s.proposals.find((p) => p.id === id);
      if (!p)
        throw new Error("Proposal unavailable; refresh before continuing");
      return p.module === "repricer"
        ? p.entityId
        : (s.campaigns.find((c) => c.id === (p.campaignId ?? p.entityId))
            ?.productId ?? "");
    });
  } else if (
    (a.type === "run" && a.module === "ppc") ||
    a.type === "manualChange" ||
    a.type === "bulkChange"
  )
    ids = s.campaigns.map((c) => c.productId);
  else if (a.type === "campaign") ids = [a.campaign.productId];
  ids = [...new Set(ids)].sort();
  if (ids.length > 100 || (simple && !ids.length))
    throw new Error("Select at most 100 listings per operation");
  const versions = workspace.automationV3!;
  const proposedEnvelope = {
    eventId: crypto.randomUUID(),
    ...(!simple ? { generation: versions.generation } : {}),
    configVersion: versions.configVersion,
    listingVersions: ids.map((productId) => {
      const version = versions.listingVersions[productId];
      if (version === undefined)
        throw new Error(
          "Listing version unavailable; refresh before continuing",
        );
      return { productId, version };
    }),
    action:
      a.type === "run" && a.module === "repricer"
        ? { ...a, productIds: ids }
        : action,
  };
  if (versions.actorId) {
    try {
      return await recoveryTransport().save(
        { tenantId: workspace.tenantId, actorId: versions.actorId },
        proposedEnvelope,
        offers,
        action,
      );
    } catch (error) {
      throw Object.assign(
        error instanceof Error ? error : new Error(String(error)),
        { recoveryRequired: true },
      );
    }
  }
  const pendingKey = JSON.stringify([
    workspace.tenantId,
    versions.actorId,
    offers,
    action,
  ]);
  const endpoint = offers
    ? "/api/live/automation/v3/offers"
    : "/api/live/automation/v3/actions";
  const pending = pendingAutomation.get(pendingKey) ?? {
    path: endpoint,
    envelope: proposedEnvelope,
  };
  pendingAutomation.set(pendingKey, pending);
  // Retry only an ambiguous transport failure, with the exact original intent.
  try {
    const receipt = await request<AutomationReceipt>(
      pending.path,
      pending.envelope,
      "POST",
    );
    pendingAutomation.delete(pendingKey);
    return receipt;
  } catch (error) {
    if (ambiguousAutomationError(error))
      try {
        const receipt = await request<AutomationReceipt>(
          pending.path,
          pending.envelope,
          "POST",
        );
        pendingAutomation.delete(pendingKey);
        return receipt;
      } catch (retryError) {
        if (!ambiguousAutomationError(retryError))
          pendingAutomation.delete(pendingKey);
        throw retryError;
      }
    pendingAutomation.delete(pendingKey);
    throw error;
  }
}
export type AppConfig = {
  staging?: boolean;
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
  scope?: RecoveryScope,
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const generation = sessionGeneration;
  const selected =
    scope?.tenantId ?? sessionStorage.getItem("ledgerboard_workspace");
  if (scope) headers["X-Expected-Actor"] = scope.actorId;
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
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw Object.assign(
      new Error(response.ok ? "Invalid server response" : "Request failed"),
      { status: response.status },
    );
  }
  if (scope && generation !== sessionGeneration)
    throw new TypeError(
      "Signed-in session changed; recover the original operation after signing in",
    );
  if (!response.ok) {
    const error =
      data && typeof data === "object"
        ? (data as {
            error?: unknown;
            details?: unknown;
            code?: unknown;
            retryAfter?: unknown;
          })
        : {};
    const details = Array.isArray(error.details)
      ? error.details.filter((item): item is string => typeof item === "string")
      : [];
    throw Object.assign(
      new Error(
        (typeof error.error === "string" ? error.error : "Request failed") +
          (details.length ? ": " + details.join("; ") : ""),
      ),
      {
        status: response.status,
        code: error.code,
        retryAfter: error.retryAfter,
      },
    );
  }
  if (
    method !== "GET" &&
    /^\/api\/auth\/(login|logout|confirm|verify)/.test(path)
  ) {
    sessionGeneration++;
    pendingAutomation.clear();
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
export async function loadWorkspace(
  period?: { start: string; end: string },
  options?: { fresh?: boolean },
) {
  const query =
    period && config.mode === "live" ? `?${new URLSearchParams(period)}` : "";
  const key = JSON.stringify([
    config.mode,
    sessionStorage.getItem("ledgerboard_workspace"),
    sessionGeneration,
    query,
  ]);
  const existing = workspaceReads.get(key);
  if (existing && !options?.fresh) return existing;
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
