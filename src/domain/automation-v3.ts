import type { AutomationState } from "./automation-types";
import type { Workspace } from "./types";

export const automationCollections = [
  "rules",
  "assignments",
  "models",
  "modelHistory",
  "observations",
  "campaigns",
  "adGroups",
  "targets",
  "searchTerms",
  "ppcRules",
  "proposals",
  "executions",
  "approvals",
] as const;
export type AutomationCollection = (typeof automationCollections)[number];
export type AutomationVersions = {
  details?: "lazy";
  actorId?: string;
  financialRevisions?: Record<string, number>;
  generation: number;
  configVersion: number;
  listingVersions: Record<string, number>;
};
export type AutomationReceipt = AutomationVersions & {
  version: 3;
  changes: {
    kind: AutomationCollection;
    id: string;
    version?: number;
    deleted?: boolean;
    data?: unknown;
  }[];
  changedRows: number;
  config: Partial<AutomationState> | null;
};
export type AutomationSnapshot = AutomationVersions & {
  state: AutomationState;
};
export type AutomationPage = {
  items: { id: string; version: number; sequence: string; data: unknown }[];
  nextCursor: string | null;
  configVersion: number;
};
export function mergeAutomationReceipt(
  workspace: Workspace,
  receipt: AutomationReceipt,
): Workspace {
  const current = workspace.automationV3;
  if (!current || !workspace.automation)
    throw new Error("Workspace authority changed; refresh before continuing");
  if (receipt.generation <= current.generation) return workspace;
  if (receipt.generation !== current.generation + 1)
    throw new Error("Other changes were saved; refresh before continuing");
  const state = {
    ...workspace.automation,
    ...receipt.config,
    revision: receipt.generation,
  };
  for (const kind of automationCollections) {
    const changes = receipt.changes.filter((c) => c.kind === kind);
    if (!changes.length) continue;
    const key = (value: unknown) => {
      const r = value as { id?: string; productId?: string };
      return kind === "assignments" || kind === "models" ? r.productId : r.id;
    };
    // modelHistory is append-only and its server key need not exist in the model body.
    const existing = state[kind] ?? [];
    const rows: unknown[] =
      kind === "modelHistory"
        ? [...existing]
        : existing.flatMap((r) => {
            const change = changes.find((c) => c.id === key(r));
            return change ? (change.deleted ? [] : [change.data]) : [r];
          });
    rows.push(
      ...changes
        .filter(
          (c) =>
            !c.deleted &&
            (kind === "modelHistory" || !existing.some((r) => key(r) === c.id)),
        )
        .map((c) => c.data),
    );
    Object.assign(state, { [kind]: rows });
  }
  if (current.details === "lazy") {
    const ppcProducts = new Set(state.campaigns.map((c) => c.productId));
    state.models = state.models
      .filter((m) => ppcProducts.has(m.productId))
      .map(({ financial, ...flat }) => ({
        ...flat,
        reviewedRevision: Math.max(
          flat.reviewedRevision ?? 0,
          financial?.revision ?? 0,
        ),
      }));
    state.observations = [];
    state.modelHistory = [];
    state.proposals = state.proposals.slice(-100);
    state.executions = state.executions.slice(-100);
    state.approvals = [];
  }
  return {
    ...workspace,
    automation: state,
    automationV3: {
      details: current.details,
      actorId: current.actorId,
      financialRevisions: current.financialRevisions,
      generation: receipt.generation,
      configVersion: receipt.configVersion,
      listingVersions: {
        ...current.listingVersions,
        ...receipt.listingVersions,
      },
    },
  };
}
