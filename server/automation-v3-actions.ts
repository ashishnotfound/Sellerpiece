import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import {
  automationActionSchema,
  type AutomationAction,
} from "./automation-validation";
import { executeAutomation } from "./automation-engine";
import {
  automationCollections,
  type AutomationCollection,
  type AutomationReceipt,
} from "../src/domain/automation-v3";
import type { Workspace } from "../src/domain/types";
import type { Observation } from "../src/domain/automation-types";
import type { Rpc } from "./automation-v3-repository";

const version = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const normalizedActionRequest = z
  .object({
    eventId: z.uuid(),
    generation: version,
    configVersion: version,
    listingVersions: z
      .array(
        z.object({ productId: z.string().min(1).max(200), version }).strict(),
      )
      .max(100),
    action: automationActionSchema,
  })
  .strict()
  .superRefine((r, c) => {
    if (
      new Set(r.listingVersions.map((v) => v.productId)).size !==
      r.listingVersions.length
    )
      c.addIssue({ code: "custom", message: "Duplicate listing versions" });
    if (r.action.type === "seedSimulation")
      c.addIssue({
        code: "custom",
        message: "Simulation seeding is unavailable in live workspaces",
      });
  });
export type DecisionContext = {
  workspace: Workspace;
  generation: number;
  configVersion: number;
  listingVersions: { productId: string; version: number }[];
  usedRules?: string[];
  records: {
    kind: AutomationCollection;
    id: string;
    version: number;
    data: unknown;
  }[];
};
type Envelope = z.infer<typeof normalizedActionRequest>;
const conflict = (message: string): never => {
  throw Object.assign(new Error(message), { status: 409 });
};
export function actionProducts(
  workspace: Workspace,
  action: AutomationAction,
): string[] {
  if (action.type === "financialModel" || action.type === "listingBounds")
    return [action.productId];
  if (action.type === "model") return [action.model.productId];
  if (
    action.type === "assignment" ||
    action.type === "pauseListings" ||
    action.type === "rule"
  )
    return [...new Set(action.productIds ?? [])].sort();
  if (action.type === "run" && action.module === "repricer")
    return [
      ...new Set(action.productIds ?? workspace.products.map((p) => p.id)),
    ].sort();
  const s = workspace.automation!;
  if (
    action.type === "approve" ||
    action.type === "reject" ||
    action.type === "rollback"
  ) {
    const ids =
      action.type === "approve"
        ? action.proposalIds
        : action.type === "reject"
          ? [action.proposalId]
          : [s.executions.find((e) => e.id === action.executionId)?.proposalId];
    return [
      ...new Set(
        ids.map((id) => {
          const p = s.proposals.find((p) => p.id === id);
          if (!p) return conflict("Proposal unavailable; refresh");
          return p.module === "repricer"
            ? p.entityId
            : (s.campaigns.find((c) => c.id === (p.campaignId ?? p.entityId))
                ?.productId ?? conflict("Campaign unavailable"));
        }),
      ),
    ].sort();
  }
  if (
    (action.type === "run" && action.module === "ppc") ||
    ["manualChange", "bulkChange"].includes(action.type)
  )
    return [...new Set(s.campaigns.map((c) => c.productId))].sort();
  if (action.type === "campaign") return [action.campaign.productId];
  return [];
}
export function executeNormalizedAction(
  context: DecisionContext,
  request: Envelope,
  actor: string,
  now: string,
  observation?: Observation,
) {
  if (
    context.generation !== request.generation ||
    context.configVersion !== request.configVersion
  )
    conflict("Decision inputs changed; refresh");
  if (
    !isDeepStrictEqual(
      [...context.listingVersions].sort((a, b) =>
        a.productId.localeCompare(b.productId),
      ),
      [...request.listingVersions].sort((a, b) =>
        a.productId.localeCompare(b.productId),
      ),
    )
  )
    conflict("Listing changed; refresh");
  const w = structuredClone(context.workspace);
  if (
    request.action.type === "deleteRule" &&
    context.usedRules?.includes(request.action.ruleId)
  )
    conflict(
      "Unassign products and reject pending proposals before deleting this profile",
    );
  const ids = actionProducts(w, request.action),
    selected = request.listingVersions.map((v) => v.productId).sort();
  if (!observation && JSON.stringify(ids) !== JSON.stringify(selected))
    conflict("Provide versions for exactly the affected listings");
  if (observation) {
    if (selected.length !== 1 || observation.productId !== selected[0])
      conflict("Observation listing changed");
    w.automation!.observations.push(structuredClone(observation));
    w.automation!.revision++;
  } else executeAutomation(w, request.action, actor, now);
  if (JSON.stringify(w.products) !== JSON.stringify(context.workspace.products))
    conflict("Live price changes are unavailable");
  const state = w.automation!;
  const changes: {
    kind: AutomationCollection;
    id: string;
    expectedVersion: number;
    data?: unknown;
    deleted?: boolean;
  }[] = [];
  for (const kind of automationCollections) {
    const before = context.records.filter((r) => r.kind === kind);
    const rows = state[kind] ?? [];
    if (kind === "modelHistory") {
      for (const [i, data] of rows.slice(before.length).entries())
        changes.push({
          kind,
          id: `${request.eventId}:${i}`,
          expectedVersion: 0,
          data,
        });
      continue;
    }
    const key = (data: unknown) => {
      const d = data as { id?: string; productId?: string };
      return (
        kind === "models" || kind === "assignments" ? d.productId : d.id
      )!;
    };
    for (const data of rows) {
      const id = key(data),
        old = before.find((r) => r.id === id);
      if (!isDeepStrictEqual(old?.data, data))
        changes.push({ kind, id, expectedVersion: old?.version ?? 0, data });
    }
    for (const old of before)
      if (!rows.some((r) => key(r) === old.id))
        changes.push({
          kind,
          id: old.id,
          expectedVersion: old.version,
          deleted: true,
        });
  }
  const config = {
    repricer: state.repricer,
    ppc: state.ppc,
    protections: state.protections,
  };
  const old = context.workspace.automation!;
  return {
    changes,
    config: isDeepStrictEqual(config, {
      repricer: old.repricer,
      ppc: old.ppc,
      protections: old.protections,
    })
      ? null
      : config,
  };
}
export async function saveNormalizedAction(
  rpc: Rpc,
  tenant: string,
  actor: string,
  input: unknown,
  now = new Date().toISOString(),
  observation?: Observation,
) {
  const request = normalizedActionRequest.parse(input),
    { eventId, ...intent } = request;
  const args = {
    p_tenant: tenant,
    p_actor: actor,
    p_event: eventId,
    p_intent: observation ? { ...intent, operation: "observation" } : intent,
  };
  const replay = await rpc<AutomationReceipt | null>(
    "automation_v3_replay",
    args,
  );
  if (replay) return replay;
  const context = await rpc<DecisionContext>("automation_v3_decision_context", {
    p_tenant: tenant,
    p_actor: actor,
    p_products: request.listingVersions.map((v) => v.productId),
    p_now: now,
    p_config_only: ["stop", "controls", "protection"].includes(
      request.action.type,
    ),
  });
  const { changes, config } = executeNormalizedAction(
    context,
    request,
    actor,
    now,
    observation,
  );
  return rpc<AutomationReceipt>("automation_v3_decision_commit", {
    ...args,
    p_generation: request.generation,
    p_config_version: request.configVersion,
    p_versions: request.listingVersions,
    p_changes: changes,
    p_config: config,
  });
}
