import { randomUUID } from "node:crypto";
import type { Proposal } from "../src/domain/automation-types";
import type { AutomationReceipt } from "../src/domain/automation-v3";
import type { Rpc } from "./automation-v3-repository";
import {
  executeNormalizedAction,
  normalizedActionRequest,
  type DecisionContext,
} from "./automation-v3-actions";
import {
  prepareOperation,
  resumeOperation,
  type Operation,
} from "./automation-v325-operations";
import { reprice } from "../src/domain/repricer";
export type JobReview = Awaited<ReturnType<typeof reviewJobResults>>;
const fail = (message: string): never => {
  throw Object.assign(new Error(message), { status: 409 });
};
async function saved(
  rpc: Rpc,
  tenant: string,
  actor: string,
  id: string,
  checkpoint: number,
) {
  const result = await rpc<{
    id: string;
    checkpoint: number;
    totalCheckpoints: number;
    receipt: AutomationReceipt;
  }>("recommendation_job_results", {
    p_tenant: tenant,
    p_actor: actor,
    p_id: id,
    p_checkpoint: checkpoint,
  });
  const proposals = result.receipt.changes
    .filter((x) => x.kind === "proposals")
    .map((x) => x.data as Proposal);
  if (
    !proposals.length ||
    proposals.length > 25 ||
    proposals.some((p) => p.module !== "repricer" || p.field !== "price")
  )
    fail("Saved listing recommendations unavailable");
  return { result, proposals };
}
function assess(
  context: DecisionContext,
  p: Proposal,
  actor: string,
  now: string,
): { assessment: "held" | "stale" | "blocked" | "current"; reason: string } {
  if (p.status !== "Recommended")
    return {
      assessment: "held",
      reason: p.rejection ?? "Recommendation is no longer pending",
    };
  if (p.revision !== context.generation)
    return {
      assessment: "stale",
      reason:
        "A later workspace revision requires explicit regeneration of this listing",
    };
  const product = context.workspace.products.find((x) => x.id === p.entityId);
  if (!product)
    return { assessment: "blocked", reason: "Listing is unavailable" };
  const candidate = reprice(context.workspace, product, now);
  if (candidate.rejection)
    return { assessment: "blocked", reason: candidate.rejection };
  if (candidate.after !== p.after || candidate.ruleId !== p.ruleId)
    return {
      assessment: "stale",
      reason: "Current pricing decision differs; regenerate this listing",
    };
  try {
    const versions = context.listingVersions.filter(
      (x) => x.productId === p.entityId,
    );
    const result = executeNormalizedAction(
      { ...context, listingVersions: versions },
      {
        eventId: randomUUID(),
        generation: context.generation,
        configVersion: context.configVersion,
        listingVersions: versions,
        action: { type: "approve", proposalIds: [p.id], confirm: true },
      },
      actor,
      now,
    );
    const changed = result.changes.find(
      (x) => x.kind === "proposals" && x.id === p.id,
    )?.data as Proposal | undefined;
    if (
      changed?.rejection &&
      !changed.rejection.startsWith("Live execution unavailable:")
    )
      return { assessment: "blocked", reason: changed.rejection };
    return {
      assessment: "current",
      reason:
        "Current manual review checks pass; approval revalidates again. Live execution remains disabled.",
    };
  } catch {
    return {
      assessment: "blocked",
      reason:
        context.workspace.automation?.repricer.mode !== "Manual approval"
          ? "Choose Manual approval mode before recording approval"
          : "Current approval checks could not be satisfied; regenerate or correct inputs",
    };
  }
}
/** Read-only inspection runs the existing approval engine on a clone, never commits. */
export async function reviewJobResults(
  rpc: Rpc,
  tenant: string,
  actor: string,
  id: string,
  checkpoint: number,
  now = new Date().toISOString(),
) {
  const { result, proposals } = await saved(rpc, tenant, actor, id, checkpoint);
  const context = await rpc<DecisionContext>("automation_v3_decision_context", {
    p_tenant: tenant,
    p_actor: actor,
    p_products: proposals.map((p) => p.entityId),
    p_now: now,
  });
  const rows = proposals.map((p) => {
    const current = context.workspace
      .automation!.proposals.filter(
        (x) => x.module === "repricer" && x.entityId === p.entityId,
      )
      .sort(
        (a, b) =>
          b.revision - a.revision ||
          b.createdAt.localeCompare(a.createdAt) ||
          b.id.localeCompare(a.id),
      )[0];
    return {
      savedProposalId: p.id,
      productId: p.entityId,
      current: current ?? null,
      ...(current
        ? assess(context, current, actor, now)
        : {
            assessment: "unavailable" as const,
            reason: "Current recommendation unavailable",
          }),
    };
  });
  return {
    id: result.id,
    checkpoint: result.checkpoint,
    totalCheckpoints: result.totalCheckpoints,
    rows,
  };
}
/** Explicit one-listing regeneration, using existing durable operation recovery.
 * Retry identity describes the exact run action/product, not an archived job restart.
 */
export async function regenerateJobResult(
  rpc: Rpc,
  tenant: string,
  actor: string,
  id: string,
  checkpoint: number,
  proposalId: string,
  eventId: string,
  now = new Date().toISOString(),
): Promise<AutomationReceipt> {
  const { proposals } = await saved(rpc, tenant, actor, id, checkpoint);
  const proposal =
    proposals.find((p) => p.id === proposalId) ??
    fail("Saved proposal unavailable");
  const scope = { p_tenant: tenant, p_actor: actor, p_event: eventId };
  const operation = await rpc<Operation>("automation_v325_operation", {
    ...scope,
    p_resume: true,
  });
  if (operation.status === "completed" && operation.receipt) {
    const changes = operation.receipt.changes;
    if (
      operation.actionType !== "run" ||
      changes.length !== 2 ||
      changes.filter((c) => c.kind === "executions").length !== 1 ||
      changes.filter(
        (c) =>
          c.kind === "proposals" &&
          (c.data as Proposal).entityId === proposal.entityId &&
          (c.data as Proposal).module === "repricer",
      ).length !== 1
    )
      fail("Regeneration intent changed");
    return operation.receipt;
  }
  if (operation.status === "missing") {
    const context = await rpc<DecisionContext>(
      "automation_v3_decision_context",
      {
        p_tenant: tenant,
        p_actor: actor,
        p_products: [proposal.entityId],
        p_now: now,
      },
    );
    if (context.workspace.automation!.repricer.emergencyStop)
      fail("Emergency stop active");
    await prepareOperation(
      rpc,
      tenant,
      actor,
      {
        eventId,
        generation: context.generation,
        configVersion: context.configVersion,
        listingVersions: context.listingVersions,
        action: {
          type: "run",
          module: "repricer",
          productIds: [proposal.entityId],
        },
      },
      false,
    );
  } else if (operation.status === "pending") {
    const payload = normalizedActionRequest.parse(operation.payload),
      action = payload.action;
    if (
      operation.offers ||
      action.type !== "run" ||
      action.module !== "repricer" ||
      action.productIds?.length !== 1 ||
      action.productIds[0] !== proposal.entityId
    )
      fail("Regeneration intent changed");
  }
  // Above checks permit only normalized repricer run intents, never legacy edits.
  return (await resumeOperation(rpc, tenant, actor, eventId, async () =>
    fail("Regeneration cannot read providers"),
  )) as AutomationReceipt;
}
