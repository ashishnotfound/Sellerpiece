import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Filter, Workspace } from "./domain/types";
import { mutate, loadWorkspace } from "./api";
const Context = createContext<ReturnType<typeof useWorkspaceState> | null>(
  null,
);
function useWorkspaceState(initial: Workspace) {
  const [workspace, setWorkspace] = useState(initial);
  const today =
    initial.mode === "fixture"
      ? "2026-10-13"
      : new Intl.DateTimeFormat("en-CA", {
          timeZone: initial.preferences.timezone,
        }).format(new Date());
  const [filter, setFilter] = useState<Filter>({
    start: today.slice(0, 7) + "-01",
    end: today,
    currency: initial.preferences.currency ?? "INR",
    marketplace: "all",
    search: "",
  });
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (initial.mode !== "live") return;
    let current = true;
    setBusy(true);
    void loadWorkspace({ start: filter.start, end: filter.end })
      .then((data) => {
        if (current) setWorkspace(data);
      })
      .catch((e: Error) => {
        if (current) setNotice(e.message);
      })
      .finally(() => {
        if (current) setBusy(false);
      });
    return () => {
      current = false;
    };
  }, [initial.mode, filter.start, filter.end]);
  async function save(path: string, body?: unknown, method = "POST") {
    setBusy(true);
    try {
      const next = await mutate(path, body, method, workspace.mode);
      setWorkspace(next);
      setNotice("Changes saved.");
      if (workspace.mode === "live") {
        try {
          setWorkspace(
            await loadWorkspace({ start: filter.start, end: filter.end }),
          );
        } catch {
          setNotice(
            "Changes saved, but this period could not be refreshed. Select a shorter period.",
          );
        }
      }
      return true;
    } catch (error) {
      setNotice((error as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return {
    workspace,
    setWorkspace,
    filter,
    setFilter,
    notice,
    setNotice,
    busy,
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
