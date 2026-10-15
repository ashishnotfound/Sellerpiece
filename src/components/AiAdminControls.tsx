import { useCallback, useEffect, useState } from "react";
import { request } from "../api";
type Row = Record<string, unknown>;
type Usage = {
  policy: {
    enabled: boolean;
    daily_cost_micro: number;
    test_cost_micro: number;
    test_requests: number;
  };
  workspaceLimits: Row[];
  requests: Row[];
  summary: Row[];
  total: number;
};
function Records({ rows, name }: { rows: Row[]; name: string }) {
  const [page, setPage] = useState(1),
    active = Math.min(page, Math.max(1, Math.ceil(rows.length / 50))),
    visible = rows.slice((active - 1) * 50, active * 50);
  const fields = [...new Set(rows.flatMap(Object.keys))];
  return (
    <div className="bulk-table-wrap">
      <table>
        <caption>
          {name} · {rows.length} records · page {active}
        </caption>
        <thead>
          <tr>
            {fields.map((k) => (
              <th key={k}>{k.replaceAll("_", " ")}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((r, i) => (
            <tr key={String(r.id ?? i)}>
              {fields.map((k) => (
                <td key={k}>
                  {r[k] === null
                    ? "Not observed"
                    : typeof r[k] === "object"
                      ? JSON.stringify(r[k])
                      : String(r[k] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p>No observations in this window.</p>}
      {rows.length > 50 && (
        <div className="bulk-controls">
          <button disabled={active <= 1} onClick={() => setPage(active - 1)}>
            Previous {name} page
          </button>
          <button
            disabled={active * 50 >= rows.length}
            onClick={() => setPage(active + 1)}
          >
            Next {name} page
          </button>
        </div>
      )}
    </div>
  );
}
export function AiAdminControls() {
  const [start, setStart] = useState(() =>
      new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10),
    ),
    [end, setEnd] = useState(() => new Date().toISOString().slice(0, 10)),
    [page, setPage] = useState(1),
    [usage, setUsage] = useState<Usage | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [enabled, setEnabled] = useState(false),
    [daily, setDaily] = useState("0.10"),
    [testBudget, setTestBudget] = useState("0.01"),
    [testRequests, setTestRequests] = useState(3),
    [approve, setApprove] = useState(false),
    [workspaceId, setWorkspaceId] = useState(""),
    [workspaceEnabled, setWorkspaceEnabled] = useState(false),
    [workspaceDaily, setWorkspaceDaily] = useState("0.01"),
    [workspaceTokens, setWorkspaceTokens] = useState(20000),
    [workspaceRequests, setWorkspaceRequests] = useState(5),
    [workspaceConcurrency, setWorkspaceConcurrency] = useState(1),
    [approveWorkspace, setApproveWorkspace] = useState(false),
    [provider, setProvider] = useState("nvidia"),
    [testApproval, setTestApproval] = useState(false),
    [testId, setTestId] = useState(() => crypto.randomUUID());
  const load = useCallback(async () => {
    const r = await request<Usage>(
      "/api/admin/ai/usage?" +
        new URLSearchParams({ start, end, page: String(page) }),
    );
    if (
      !r.policy ||
      !Array.isArray(r.requests) ||
      !Array.isArray(r.summary) ||
      !Array.isArray(r.workspaceLimits)
    )
      throw Error(
        "AI usage data is unavailable. Refresh after checking the server.",
      );
    setUsage(r);
    if (r.policy) {
      setEnabled(r.policy.enabled);
      setDaily(String(r.policy.daily_cost_micro / 1000000));
      setTestBudget(String(r.policy.test_cost_micro / 1000000));
      setTestRequests(r.policy.test_requests);
    }
  }, [start, end, page]);
  useEffect(() => {
    let active = true;
    void load().catch((e) => {
      if (active) setError((e as Error).message);
    });
    return () => {
      active = false;
    };
  }, [load]);
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fn();
      setNotice(JSON.stringify(r));
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const micro = (v: string) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0)
      throw Error("Enter a nonnegative USD amount");
    return Math.round(n * 1000000);
  };
  return (
    <section className="panel bulk-section">
      <h3>AI inference, budgets and usage</h3>
      <p>
        All amounts below are USD estimates or conservative reservations, not
        provider invoices. Unknown usage stays unavailable. Preview vision
        models may be replaced by the provider. Model checks are read-only;
        inference tests require your explicit approval and configured pricing.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && (
        <p role="status" style={{ overflowWrap: "anywhere" }}>
          {notice}
        </p>
      )}
      <fieldset disabled={busy}>
        <legend>Owner-approved platform allowance</legend>
        <div className="bulk-controls">
          <label>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            Enable budgeted AI requests
          </label>
          <label>
            Platform daily USD limit
            <input
              type="number"
              min="0"
              step="0.01"
              value={daily}
              onChange={(e) => setDaily(e.target.value)}
            />
          </label>
          <label>
            Owner test daily USD limit
            <input
              type="number"
              min="0"
              step="0.001"
              value={testBudget}
              onChange={(e) => setTestBudget(e.target.value)}
            />
          </label>
          <label>
            Owner daily test requests
            <input
              type="number"
              min="0"
              max="30"
              value={testRequests}
              onChange={(e) => setTestRequests(Number(e.target.value))}
            />
          </label>
        </div>
        <label>
          <input
            type="checkbox"
            checked={approve}
            onChange={(e) => setApprove(e.target.checked)}
          />
          I approve these AI limits and possible provider charges within the
          configured estimates.
        </label>
        <button
          disabled={!approve}
          onClick={() =>
            void act(async () => {
              const r = await request(
                "/api/admin/ai/policy",
                {
                  enabled,
                  dailyCostMicro: micro(daily),
                  testCostMicro: micro(testBudget),
                  testRequests,
                  confirmation: "APPROVE AI BUDGETS",
                },
                "PUT",
              );
              setApprove(false);
              return r;
            })
          }
        >
          Save approved platform AI limits
        </button>
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Workspace allowance</legend>
        <p>
          Use the workspace UUID from Organizations. An enabled provider alone
          never grants unlimited inference.
        </p>
        <div className="bulk-controls">
          <label>
            AI workspace UUID
            <input
              value={workspaceId}
              onChange={(e) => setWorkspaceId(e.target.value)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={workspaceEnabled}
              onChange={(e) => setWorkspaceEnabled(e.target.checked)}
            />
            Enable this workspace
          </label>
          <label>
            Workspace daily USD limit
            <input
              type="number"
              min="0.000001"
              step="0.001"
              value={workspaceDaily}
              onChange={(e) => setWorkspaceDaily(e.target.value)}
            />
          </label>
          <label>
            Workspace daily token limit
            <input
              type="number"
              value={workspaceTokens}
              onChange={(e) => setWorkspaceTokens(Number(e.target.value))}
            />
          </label>
          <label>
            Workspace daily request limit
            <input
              type="number"
              value={workspaceRequests}
              onChange={(e) => setWorkspaceRequests(Number(e.target.value))}
            />
          </label>
          <label>
            Workspace concurrent requests
            <input
              type="number"
              min="1"
              max="5"
              value={workspaceConcurrency}
              onChange={(e) => setWorkspaceConcurrency(Number(e.target.value))}
            />
          </label>
        </div>
        <label>
          <input
            type="checkbox"
            checked={approveWorkspace}
            onChange={(e) => setApproveWorkspace(e.target.checked)}
          />
          I approve this workspace allowance.
        </label>
        <button
          disabled={!approveWorkspace || !workspaceId}
          onClick={() =>
            void act(async () => {
              const r = await request(
                "/api/admin/ai/workspaces/" + workspaceId,
                {
                  enabled: workspaceEnabled,
                  dailyRequests: workspaceRequests,
                  dailyTokens: workspaceTokens,
                  dailyCostMicro: micro(workspaceDaily),
                  concurrency: workspaceConcurrency,
                  confirmation: "APPROVE WORKSPACE ALLOWANCE",
                },
                "PUT",
              );
              setApproveWorkspace(false);
              return r;
            })
          }
        >
          Save approved workspace AI limits
        </button>
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Provider acceptance tests</legend>
        <div className="bulk-controls">
          <label>
            AI test provider
            <select
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value);
                setTestId(crypto.randomUUID());
                setTestApproval(false);
              }}
            >
              <option value="nvidia">NVIDIA</option>
              <option value="groq">Groq</option>
            </select>
          </label>
          <button
            onClick={() =>
              void act(() =>
                request(
                  "/api/admin/ai/providers/" + provider + "/model-check",
                  { confirm: "CHECK SAVED MODEL" },
                  "POST",
                ),
              )
            }
          >
            Check exact saved model
          </button>
        </div>
        <label>
          <input
            type="checkbox"
            checked={testApproval}
            onChange={(e) => setTestApproval(e.target.checked)}
          />
          I authorize one minimal inference request within the saved owner test
          allowance (up to 64 output tokens).
        </label>
        <div className="bulk-controls">
          <button
            disabled={!testApproval || !usage?.policy?.enabled}
            onClick={() =>
              void act(() =>
                request(
                  "/api/admin/ai/providers/" + provider + "/test",
                  {
                    confirm: "RUN BUDGETED INFERENCE",
                    requestId: testId,
                    mode: "text",
                  },
                  "POST",
                ),
              )
            }
          >
            Test text inference
          </button>
          <button
            disabled={
              !testApproval || provider !== "groq" || !usage?.policy?.enabled
            }
            onClick={() =>
              void act(() =>
                request(
                  "/api/admin/ai/providers/" + provider + "/test",
                  {
                    confirm: "RUN BUDGETED INFERENCE",
                    requestId: testId,
                    mode: "vision",
                  },
                  "POST",
                ),
              )
            }
          >
            Test image understanding
          </button>
          <button
            onClick={() => {
              setTestId(crypto.randomUUID());
              setTestApproval(false);
              setNotice(
                "A fresh test identity is ready. Review prior uncertain outcomes before authorizing another request.",
              );
            }}
          >
            Prepare another explicit test
          </button>
        </div>
      </fieldset>
      <div className="bulk-controls">
        <label>
          AI usage start date (UTC)
          <input
            type="date"
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          AI usage end date (UTC)
          <input
            type="date"
            value={end}
            onChange={(e) => {
              setEnd(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <button disabled={busy} onClick={() => void act(load)}>
          Refresh AI usage
        </button>
      </div>
      <h4>Usage by provider, task and day</h4>
      <Records name="Usage summary" rows={usage?.summary ?? []} />
      {(usage?.summary.length ?? 0) >= 2202 && (
        <p>
          Narrow the date window to view the complete breakdown; this response
          reached its summary limit.
        </p>
      )}
      <h4>Workspace allowances</h4>
      <Records
        name="Workspace allowances"
        rows={usage?.workspaceLimits ?? []}
      />
      <h4>Inference request history</h4>
      <Records name="Inference history" rows={usage?.requests ?? []} />
      <p>
        {usage?.total ?? 0} requests · page {page}. Request history excludes
        prompts, images, results and credentials.
      </p>
      <div className="bulk-controls">
        <button disabled={page <= 1 || busy} onClick={() => setPage(page - 1)}>
          Previous AI usage page
        </button>
        <button
          disabled={
            (page * 50 >= (usage?.total ?? 0) &&
              (usage?.workspaceLimits?.length ?? 0) < 50) ||
            busy
          }
          onClick={() => setPage(page + 1)}
        >
          Next AI usage page
        </button>
      </div>
    </section>
  );
}
