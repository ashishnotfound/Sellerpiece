import {
  listingEditRequest,
  saveListingEdit,
  type Rpc,
} from "./automation-v3-repository";
import {
  normalizedActionRequest,
  saveNormalizedAction,
  type DecisionContext,
} from "./automation-v3-actions";
export async function emergencyStopOperation(
  rpc: Rpc,
  tenant: string,
  actor: string,
  eventId: string,
) {
  const args = { p_tenant: tenant, p_actor: actor, p_event: eventId };
  const current = await rpc<Operation>("automation_v325_operation", {
    ...args,
    p_resume: true,
  });
  if (current.status === "missing") {
    const context = await rpc<DecisionContext>(
      "automation_v3_decision_context",
      {
        p_tenant: tenant,
        p_actor: actor,
        p_products: [],
        p_now: new Date().toISOString(),
        p_config_only: true,
      },
    );
    await prepareOperation(
      rpc,
      tenant,
      actor,
      {
        eventId,
        generation: context.generation,
        configVersion: context.configVersion,
        listingVersions: [],
        action: { type: "stop" },
      },
      false,
    );
  } else if (current.actionType !== "stop") {
    throw Object.assign(new Error("Idempotency intent changed"), {
      status: 409,
    });
  }
  return resumeOperation(rpc, tenant, actor, eventId, async () => {
    throw new Error("Emergency stop cannot read offers");
  });
}
import type { AutomationReceipt } from "../src/domain/automation-v3";

export type Operation = {
  actionType?: string;
  eventId: string;
  status: "pending" | "completed" | "cancelled" | "expired" | "missing";
  offers?: boolean;
  createdAt?: string;
  payload?: unknown;
  receipt?: AutomationReceipt;
};
export function operationPayload(payload: unknown, offers: boolean) {
  const input =
    offers || Object.hasOwn(payload ?? {}, "generation")
      ? normalizedActionRequest.parse(payload)
      : listingEditRequest.parse(payload);
  if (
    offers &&
    (input.action.type !== "run" ||
      input.action.module !== "repricer" ||
      input.listingVersions.length !== 1 ||
      input.action.productIds?.length !== 1 ||
      input.action.productIds[0] !== input.listingVersions[0].productId)
  )
    throw Object.assign(new Error("Select exactly one listing for offers"), {
      status: 400,
    });
  return input;
}
export async function prepareOperation(
  rpc: Rpc,
  tenant: string,
  actor: string,
  payload: unknown,
  offers: boolean,
) {
  const input = operationPayload(payload, offers);
  const result = await rpc<Operation>("automation_v325_prepare", {
    p_tenant: tenant,
    p_actor: actor,
    p_event: input.eventId,
    p_payload: input,
    p_offers: offers,
  });
  const { payload: _, ...publicResult } = result;
  void _;
  return publicResult;
}
export async function resumeOperation(
  rpc: Rpc,
  tenant: string,
  actor: string,
  eventId: string,
  readOffers: (payload: unknown) => Promise<AutomationReceipt>,
) {
  const args = { p_tenant: tenant, p_actor: actor, p_event: eventId };
  const current = await rpc<Operation>("automation_v325_operation", {
    ...args,
    p_resume: true,
  });
  if (current.status === "completed" && current.receipt) return current.receipt;
  if (current.status !== "pending")
    throw Object.assign(new Error(`Operation ${current.status}`), {
      status: 409,
    });
  const input = operationPayload(current.payload, !!current.offers);
  if (input.eventId !== eventId) throw new Error("Recovery event mismatch");
  try {
    if (current.offers) return await readOffers(input);
    return await (
      Object.hasOwn(input, "generation")
        ? saveNormalizedAction
        : saveListingEdit
    )(rpc, tenant, actor, input);
  } catch (error) {
    const code = Number((error as { status?: number }).status);
    if (code >= 400 && code < 500 && code !== 401 && code !== 403) {
      // Fence a definitive rejection; a competing successful attempt wins instead.
      const terminal = await rpc<Operation>("automation_v325_cancel", args);
      if (terminal.status === "completed" && terminal.receipt)
        return terminal.receipt;
    }
    throw error;
  }
}
