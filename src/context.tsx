import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { readFinancialScope } from "./ui/frontend";
import type { Filter, Workspace } from "./domain/types";
import {
  mutate,
  loadWorkspace,
  saveNormalizedEdit,
  recoverNormalizedOperations,
  emergencyStop,
  request,
} from "./api";
import {
  mergeAutomationReceipt,
  type AutomationReceipt,
} from "./domain/automation-v3";
import type { Proposal } from "./domain/automation-types";
const Context = createContext<ReturnType<typeof useWorkspaceState> | null>(
  null,
);
function useWorkspaceState(initial: Workspace) {
  const [workspace, setWorkspace] = useState(initial);
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const saving = useRef(false);
  const changeEpoch = useRef(0);
  const periodLoading = useRef(false);
  const firstPeriod = useRef(true);
  const refreshRequired = useRef(false);
  const today =
    initial.mode === "fixture"
      ? "2026-10-13"
      : new Intl.DateTimeFormat("en-CA", {
          timeZone: initial.preferences.timezone,
        }).format(new Date());
  const [filter, setFilter] = useState<Filter>(() => {
    const [route, query] = location.hash.split("?");
    const period =
      route === "#Dashboard" || route === "#Products"
        ? readFinancialScope(new URLSearchParams(query))
        : null;
    return {
      start: period?.start ?? today.slice(0, 7) + "-01",
      end: period?.end ?? today,
      currency: period?.currency ?? initial.preferences.currency ?? "INR",
      marketplace: period?.market ?? "all",
      search: "",
    };
  });
  const filterRef = useRef(filter);
  filterRef.current = filter;
  async function refreshLatestPeriod() {
    // Recovery must not reuse a read started before the mutation, or the save
    // closure's period if the user selected another range while it was pending.
    changeEpoch.current++;
    while (true) {
      const { start, end } = filterRef.current;
      const current = await loadWorkspace({ start, end }, { fresh: true });
      if (start !== filterRef.current.start || end !== filterRef.current.end)
        continue;
      workspaceRef.current = current;
      setWorkspace(current);
      return;
    }
  }
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const stoppingRef = useRef(false);
  const [stopping, setStopping] = useState(false);
  const [recovery, setRecovery] = useState<"checking" | "ready" | "error">(
    initial.automationV3?.actorId ? "checking" : "ready",
  );
  const recoveryAttempt = useRef<Promise<void> | null>(null);
  async function recoverPending(cancel = false) {
    if (recoveryAttempt.current) return recoveryAttempt.current;
    const original = workspaceRef.current,
      actor = original.automationV3?.actorId;
    if (!actor) return;
    setRecovery("checking");
    const attempt = (async () => {
      try {
        if (refreshRequired.current) {
          await refreshLatestPeriod();
          refreshRequired.current = false;
        }
        const receipts = await recoverNormalizedOperations(original, cancel);
        if (
          workspaceRef.current.tenantId !== original.tenantId ||
          workspaceRef.current.automationV3?.actorId !== actor
        )
          return;
        changeEpoch.current++;
        try {
          let next = workspaceRef.current;
          for (const receipt of receipts)
            next = mergeAutomationReceipt(next, receipt);
          workspaceRef.current = next;
          setWorkspace(next);
        } catch {
          refreshRequired.current = true;
          await refreshLatestPeriod();
          refreshRequired.current = false;
        }
        setRecovery("ready");
      } catch (error) {
        // Earlier operations may already have reconciled server-side before a
        // later recovery request failed. A retry must reload that whole state.
        refreshRequired.current = true;
        setRecovery("error");
        setNotice(
          "Pending operation needs recovery: " + (error as Error).message,
        );
      }
    })();
    recoveryAttempt.current = attempt;
    try {
      await attempt;
    } finally {
      recoveryAttempt.current = null;
    }
  }
  useEffect(() => {
    void recoverPending();
  }, [initial.tenantId, initial.automationV3?.actorId]);
  useEffect(() => {
    if (initial.mode !== "live") return;
    if (firstPeriod.current) {
      firstPeriod.current = false;
      const span = Math.max(
        30,
        Math.ceil(
          (Date.parse(filter.end) - Date.parse(filter.start)) / 86400000,
        ) + 1,
      );
      const earliest = new Date(Date.parse(filter.start) - span * 86400000)
        .toISOString()
        .slice(0, 10);
      if (
        initial.automationV3?.details === "lazy" &&
        initial.loadedPeriod &&
        initial.loadedPeriod.start <= earliest &&
        initial.loadedPeriod.end >= filter.end
      )
        return;
    }
    let current = true;
    periodLoading.current = true;
    setBusy(true);
    async function refreshPeriod() {
      let fresh = false;
      while (current) {
        const epoch = changeEpoch.current;
        const data = await loadWorkspace(
          { start: filter.start, end: filter.end },
          { fresh },
        );
        if (!current) return;
        if (epoch !== changeEpoch.current) {
          fresh = true;
          continue;
        }
        workspaceRef.current = data;
        setWorkspace(data);
        return;
      }
    }
    void refreshPeriod()
      .catch((e: Error) => {
        if (current) setNotice(e.message);
      })
      .finally(() => {
        if (current) {
          periodLoading.current = false;
          if (!saving.current) setBusy(false);
        }
      });
    return () => {
      current = false;
    };
  }, [initial.mode, filter.start, filter.end]);
  async function save(
    path: string,
    body?: unknown,
    method = "POST",
    relatedProposal?: Proposal,
  ) {
    if (
      path === "automation/actions" &&
      workspaceRef.current.automationV3?.actorId &&
      (body as { type?: string })?.type === "stop"
    ) {
      if (stoppingRef.current) return false;
      stoppingRef.current = true;
      setStopping(true);
      changeEpoch.current++;
      try {
        const receipt = await emergencyStop(workspaceRef.current);
        try {
          const next = mergeAutomationReceipt(workspaceRef.current, receipt);
          workspaceRef.current = next;
          setWorkspace(next);
        } catch {
          refreshRequired.current = true;
          await refreshLatestPeriod();
          refreshRequired.current = false;
        }
        setNotice("Emergency stop saved.");
        return true;
      } catch (error) {
        setNotice((error as Error).message);
        return false;
      } finally {
        changeEpoch.current++;
        stoppingRef.current = false;
        setStopping(false);
      }
    }
    if (
      workspace.automationV3?.actorId &&
      recovery !== "ready" &&
      path.startsWith("automation/")
    ) {
      setNotice("Resolve pending operations before making another change.");
      return false;
    }
    if (refreshRequired.current) {
      setNotice(
        "Changes are saved, but the workspace must be reloaded before another edit.",
      );
      return false;
    }
    if (saving.current) return false;
    saving.current = true;
    changeEpoch.current++;
    setBusy(true);
    try {
      if (
        [
          "automation/actions",
          "automation/offers",
          "automation/job-regenerate",
        ].includes(path) &&
        workspace.automationV3
      ) {
        const regenerate = async () => {
          const input = body as {
            jobId: string;
            checkpoint: number;
            proposalId: string;
            eventId: string;
          };
          try {
            return await request<AutomationReceipt>(
              "/api/live/automation/v3/jobs/" +
                encodeURIComponent(input.jobId) +
                "/regenerate",
              {
                checkpoint: input.checkpoint,
                proposalId: input.proposalId,
                eventId: input.eventId,
              },
              "POST",
              {
                tenantId: workspaceRef.current.tenantId,
                actorId: workspaceRef.current.automationV3!.actorId!,
              },
            );
          } catch (error) {
            throw Object.assign(
              error instanceof Error ? error : new Error("Regeneration failed"),
              { recoveryRequired: true },
            );
          }
        };
        const receipt =
          path === "automation/job-regenerate"
            ? await regenerate()
            : await saveNormalizedEdit(
                relatedProposal
                  ? {
                      ...workspaceRef.current,
                      automation: {
                        ...workspaceRef.current.automation!,
                        proposals: [
                          ...workspaceRef.current.automation!.proposals.filter(
                            (p) => p.id !== relatedProposal.id,
                          ),
                          relatedProposal,
                        ],
                      },
                    }
                  : workspaceRef.current,
                path === "automation/offers"
                  ? {
                      type: "run",
                      module: "repricer",
                      productIds: [(body as { productId: string }).productId],
                    }
                  : body,
                path === "automation/offers",
              );
        try {
          const next = mergeAutomationReceipt(workspaceRef.current, receipt);
          workspaceRef.current = next;
          setWorkspace(next);
        } catch {
          try {
            await refreshLatestPeriod();
          } catch {
            refreshRequired.current = true;
            setNotice(
              "Changes saved, but the latest workspace could not be loaded. Reload before another edit.",
            );
            return true;
          }
        }
        setNotice("Changes saved.");
        return true;
      }
      const next = await mutate(path, body, method, workspace.mode);
      setWorkspace(next);
      setNotice("Changes saved.");
      if (workspace.mode === "live") {
        try {
          await refreshLatestPeriod();
        } catch {
          setNotice(
            "Changes saved, but this period could not be refreshed. Select a shorter period.",
          );
        }
      }
      return true;
    } catch (error) {
      if ((error as { recoveryRequired?: boolean }).recoveryRequired)
        setRecovery("error");
      setNotice((error as Error).message);
      if (workspace.automationV3) {
        try {
          await refreshLatestPeriod();
        } catch {
          setNotice(
            "Workspace could not be refreshed. Reload before making further changes.",
          );
        }
      }
      return false;
    } finally {
      changeEpoch.current++;
      saving.current = false;
      setBusy(periodLoading.current);
    }
  }
  async function refreshForReview() {
    if (saving.current || stoppingRef.current || recovery !== "ready")
      return false;
    saving.current = true;
    setBusy(true);
    changeEpoch.current++;
    try {
      await refreshLatestPeriod();
      refreshRequired.current = false;
      return true;
    } catch {
      setNotice("Current workspace could not be loaded; review is paused.");
      return false;
    } finally {
      changeEpoch.current++;
      saving.current = false;
      setBusy(periodLoading.current);
    }
  }
  return {
    workspace,
    setWorkspace,
    filter,
    setFilter,
    notice,
    setNotice,
    busy: busy || recovery === "checking",
    recovery,
    stopping,
    recoverPending,
    refreshForReview,
    save,
  };
}
export function WorkspaceProvider({
  initial,
  children,
}: {
  initial: Workspace;
  children: ReactNode;
}) {
  const state = useWorkspaceState(initial);
  return <Context.Provider value={state}>{children}</Context.Provider>;
}
export function useWorkspace() {
  const state = useContext(Context);
  if (!state) throw new Error("Workspace provider missing");
  return state;
}
