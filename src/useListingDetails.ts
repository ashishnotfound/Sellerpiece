import { useEffect, useState } from "react";
import { request } from "./api";
import type { Workspace } from "./domain/types";
import type { CostModel, Observation } from "./domain/automation-types";
export type ListingDetails = {
  actorId: string;
  tenantId: string;
  generation: number;
  configVersion: number;
  listingVersions: Record<string, number>;
  financialRevisions: Record<string, number>;
  state: { models: CostModel[]; observations: Observation[] };
};
const pending = new Map<string, Promise<ListingDetails>>();
export function useListingDetails(base: Workspace, ids: string[]) {
  const enabled = base.automationV3?.details === "lazy" && ids.length > 0;
  const scope = JSON.stringify([
    base.tenantId,
    base.automationV3?.actorId,
    base.repricerAccount,
    base.automationV3?.generation,
    base.automationV3?.configVersion,
    ids,
    ids.map((id) => base.automationV3?.listingVersions[id]),
  ]);
  const [loaded, setLoaded] = useState<{
    scope: string;
    data?: ListingDetails;
    error?: string;
  }>({ scope: "" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    const key = scope + ":" + attempt;
    let work = pending.get(key);
    if (!work) {
      const [
        tenantId,
        actorId,
        ,
        generation,
        configVersion,
        requested,
        versions,
      ] = JSON.parse(scope) as [
        string,
        string,
        unknown,
        number,
        number,
        string[],
        number[],
      ];
      work = request<ListingDetails>(
        "/api/live/automation/v3/details?" +
          new URLSearchParams({ ids: JSON.stringify(requested) }),
      );
      work = work.then((data) => {
        if (data.tenantId !== tenantId || data.actorId !== actorId)
          throw new Error("Listing authority changed; reload your workspace");
        if (
          data.generation !== generation ||
          data.configVersion !== configVersion
        )
          throw new Error(
            "Decision inputs changed; reload your workspace before reviewing details",
          );
        if (requested.some((id, i) => data.listingVersions[id] !== versions[i]))
          throw new Error(
            "Listing changed; reload your workspace before reviewing details",
          );
        return data;
      });
      pending.set(key, work);
      void work
        .finally(() => {
          if (pending.get(key) === work) pending.delete(key);
        })
        .catch(() => {});
    }
    void work.then(
      (data) => {
        if (current) setLoaded({ scope, data });
      },
      (e: Error) => {
        if (current) setLoaded({ scope, error: e.message });
      },
    );
    return () => {
      current = false;
    };
  }, [scope, enabled, attempt]);
  const result = loaded.scope === scope ? loaded : undefined;
  const data = result?.data;
  const requested = new Set(ids);
  const workspace = data
    ? {
        ...base,
        automation: {
          ...base.automation!,
          models: [
            ...base.automation!.models.filter(
              (m) => !requested.has(m.productId),
            ),
            ...data.state.models,
          ],
          observations: [
            ...base.automation!.observations.filter(
              (o) => !requested.has(o.productId),
            ),
            ...data.state.observations,
          ],
        },
        automationV3: {
          ...base.automationV3!,
          financialRevisions: {
            ...base.automationV3?.financialRevisions,
            ...data.financialRevisions,
          },
        },
      }
    : base;
  return {
    workspace,
    busy: enabled && !result,
    error: result?.error,
    retry: () => {
      setLoaded({ scope: "" });
      setAttempt((a) => a + 1);
    },
  };
}
