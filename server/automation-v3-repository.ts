import { z } from "zod";
import {
  automationActionSchema,
  type AutomationAction,
} from "./automation-validation";
import { executeAutomation } from "./automation-engine";
import { defaultAutomation } from "../src/domain/automation";
import type {
  Assignment,
  AutomationState,
  RepricingRule,
} from "../src/domain/automation-types";
import type { Workspace } from "../src/domain/types";

type ListingEdit = Extract<
  AutomationAction,
  { type: "assignment" | "pauseListings" | "listingBounds" }
>;
const version = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const listingEditRequest = z
  .object({
    eventId: z.uuid(),
    configVersion: version,
    listingVersions: z
      .array(
        z.object({ productId: z.string().min(1).max(200), version }).strict(),
      )
      .min(1)
      .max(100),
    action: automationActionSchema.refine(
      (a): a is ListingEdit =>
        ["assignment", "pauseListings", "listingBounds"].includes(a.type),
      "Unsupported incremental operation",
    ),
  })
  .strict()
  .superRefine((r, c) => {
    if (
      new Set(r.listingVersions.map((v) => v.productId)).size !==
      r.listingVersions.length
    )
      c.addIssue({ code: "custom", message: "Duplicate listing versions" });
    if (
      ["assignment", "pauseListings", "listingBounds"].includes(r.action.type)
    ) {
      const ids = selectedListings(r.action);
      if (
        ids.length > 100 ||
        ids.length !== r.listingVersions.length ||
        ids.some((id) => !r.listingVersions.some((v) => v.productId === id))
      )
        c.addIssue({
          code: "custom",
          message:
            "Provide versions for exactly the selected listings (maximum 100)",
        });
    }
  });
type Request = z.infer<typeof listingEditRequest>;
export type EditContext = {
  tenantId: string;
  configVersion: number;
  generation: number;
  config: Pick<AutomationState, "repricer" | "ppc" | "protections">;
  products: Workspace["products"];
  orders: Workspace["orders"];
  preferences: Workspace["preferences"];
  listingVersions: Request["listingVersions"];
  records: (
    | { kind: "rules"; id: string; version: number; data: RepricingRule }
    | { kind: "assignments"; id: string; version: number; data: Assignment }
  )[];
};
export type RecordChange = {
  kind: "assignments";
  id: string;
  expectedVersion: number;
  data: Assignment;
};
export type MutationReceipt = {
  version: 3;
  generation: number;
  configVersion: number;
  listingVersions: Record<string, number>;
  changes: {
    kind: "assignments";
    id: string;
    version: number;
    data: Assignment;
  }[];
  changedRows: number;
  config: unknown;
};
export type Rpc = <T>(
  name: string,
  args: Record<string, unknown>,
) => Promise<T>;
const conflict = (message: string): never => {
  throw Object.assign(new Error(message), { status: 409 });
};
export function selectedListings(action: AutomationAction): string[] {
  if (action.type === "listingBounds") return [action.productId];
  if (action.type === "assignment" || action.type === "pauseListings")
    return [...new Set(action.productIds)].sort();
  throw Object.assign(new Error("Unsupported incremental operation"), {
    status: 422,
  });
}
export function executeListingEdit(
  context: EditContext,
  request: Request,
  actor: string,
  now = new Date().toISOString(),
): RecordChange[] {
  const selected = selectedListings(request.action);
  if (selected.length > 100)
    throw Object.assign(
      new Error("Select at most 100 listings per operation"),
      { status: 413 },
    );
  if (context.configVersion !== request.configVersion)
    conflict("Configuration changed; reload");
  if (
    selected.length !== request.listingVersions.length ||
    selected.length !== context.products.length ||
    selected.some((id) => !context.products.some((p) => p.id === id))
  )
    conflict("Listing selection changed; reload");
  for (const id of selected) {
    const expected = request.listingVersions.find((v) => v.productId === id),
      actual = context.listingVersions.find((v) => v.productId === id);
    if (!expected || !actual || actual.version !== expected.version)
      conflict("Listing changed; reload");
  }
  const state = {
    ...defaultAutomation(),
    ...structuredClone(context.config),
    revision: context.generation,
  };
  for (const r of context.records) {
    if (r.kind === "rules") state.rules.push(structuredClone(r.data));
    else state.assignments.push(structuredClone(r.data));
  }
  const workspace: Workspace = {
    version: 1,
    mode: "live",
    tenantId: context.tenantId,
    products: structuredClone(context.products),
    orders: context.orders,
    preferences: context.preferences,
    automation: state,
    events: [],
    expenses: [],
    campaigns: [],
    purchaseOrders: [],
    dismissedAlerts: [],
    updatedAt: null,
    quality: { unmappedComponents: 0, missingCosts: 0, lastSync: null },
  };
  executeAutomation(workspace, request.action, actor, now);
  const changes: RecordChange[] = [];
  for (const id of selected) {
    const old = context.records.find(
        (r) => r.kind === "assignments" && r.id === id,
      ),
      data = state.assignments.find((a) => a.productId === id);
    if (data && JSON.stringify(data) !== JSON.stringify(old?.data))
      changes.push({
        kind: "assignments",
        id,
        expectedVersion: old?.version ?? 0,
        data,
      });
  }
  return changes;
}
export async function saveListingEdit(
  rpc: Rpc,
  tenant: string,
  actor: string,
  input: unknown,
  now = new Date().toISOString(),
) {
  const request = listingEditRequest.parse(input),
    { eventId, ...intent } = request;
  const args = {
    p_tenant: tenant,
    p_actor: actor,
    p_event: eventId,
    p_intent: intent,
  };
  const replay = await rpc<MutationReceipt | null>(
    "automation_v3_replay",
    args,
  );
  if (replay) return replay;
  const context = await rpc<EditContext>("automation_v3_edit_context", {
    p_tenant: tenant,
    p_actor: actor,
    p_products: selectedListings(request.action),
    p_now: now,
  });
  const changes = executeListingEdit(context, request, actor, now);
  return rpc<MutationReceipt>("automation_v3_commit", {
    ...args,
    p_config_version: request.configVersion,
    p_versions: request.listingVersions,
    p_changes: changes,
  });
}
