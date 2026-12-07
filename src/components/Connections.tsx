import { useEffect, useState } from "react";
import { Link2, RefreshCw, ShieldCheck } from "lucide-react";
import { useWorkspace } from "../context";
import { request, loadWorkspace } from "../api";
import { DataTable } from "./Shared";
import { OwnerAmazonConnection } from "./OwnerAmazonConnection";
type ConnectionStatus = {
  connections: {
    provider: string;
    connected: boolean;
    marketplace: string | null;
    authorizedAt: string | null;
  }[];
  jobs: {
    id: string;
    provider: string;
    status: string;
    created_at: string;
    finished_at: string | null;
    error_code: string | null;
    checkpoint?: { unmapped?: number };
  }[];
};
export function Connections() {
  const { workspace, setWorkspace, setNotice, filter } = useWorkspace();
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [marketplace, setMarketplace] = useState("IN");
  const [profile, setProfile] = useState("");
  const [pending, setPending] = useState(false);
  async function refresh() {
    if (workspace.mode === "fixture") return;
    try {
      setStatus(await request<ConnectionStatus>("/api/live/amazon/status"));
      setWorkspace(await loadWorkspace());
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  useEffect(() => {
    if (workspace.mode === "live")
      void request<ConnectionStatus>("/api/live/amazon/status")
        .then(setStatus)
        .catch((e) => setNotice(e.message));
  }, [workspace.mode, setNotice]);
  async function connect(provider: string) {
    if (workspace.mode === "fixture") {
      setNotice(
        "Amazon authorization is unavailable in this demo. Open your SellerPiece workspace to connect an Amazon account.",
      );
      return;
    }
    setPending(true);
    try {
      const result = await request<{ url: string }>(
        "/api/live/amazon/authorize",
        { provider, marketplace },
        "POST",
      );
      window.location.assign(result.url);
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function synchronize(provider: string) {
    if (workspace.mode === "fixture") {
      setNotice(
        "The demo cannot synchronize seller data. Open your own workspace.",
      );
      return;
    }
    setPending(true);
    try {
      const job = await request<{ jobId: string }>(
        "/api/live/amazon/sync",
        {
          provider,
          start: filter.start,
          end: filter.end,
          ...(provider === "ads" ? { profileId: profile } : {}),
        },
        "POST",
      );
      setNotice("Synchronization queued: " + job.jobId.slice(0, 8));
      await refresh();
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      {workspace.mode === "live" && (
        <OwnerAmazonConnection onImported={refresh} />
      )}
      <div className="panel-heading">
        <h2>Amazon connections</h2>
        {workspace.mode === "live" && (
          <button className="button" onClick={refresh}>
            <RefreshCw size={14} /> Refresh status
          </button>
        )}
      </div>
      <div className="local-filters">
        <label>
          Authorization marketplace
          <select
            value={marketplace}
            onChange={(e) => setMarketplace(e.target.value)}
          >
            <option value="IN">India</option>
            <option value="US">United States</option>
          </select>
        </label>
        {workspace.mode === "live" && (
          <label>
            Amazon Ads profile ID
            <input
              placeholder="Authorized numeric profile ID"
              value={profile}
              onChange={(e) => setProfile(e.target.value)}
            />
          </label>
        )}
      </div>
      {(["sp", "ads"] as const)
        .filter((provider) => workspace.mode !== "live" || provider !== "sp")
        .map((provider) => {
          const connected = status?.connections.find(
            (c) => c.provider === provider,
          );
          return (
            <div className="connection" key={provider}>
              <span className="connection-icon">
                <Link2 size={24} />
              </span>
              <div>
                <h3>
                  {provider === "sp"
                    ? "Amazon Selling Partner API"
                    : "Amazon Advertising API"}
                </h3>
                <p>
                  {provider === "sp"
                    ? "Orders, finances, listings and inventory"
                    : "Separate authorization for sponsored campaign reporting"}
                </p>
                {workspace.mode === "live" && (
                  <p>
                    Public application authorization is pending approval. Use
                    the private owner connection above for read-only SP-API
                    access.
                  </p>
                )}
                <span
                  className={"badge " + (connected?.connected ? "good" : "")}
                >
                  {workspace.mode === "fixture"
                    ? "Not connected · fixture workspace"
                    : connected?.connected
                      ? "Authorized · " + connected.marketplace
                      : "Authorization required"}
                </span>
                {connected?.authorizedAt && (
                  <small>
                    Authorized{" "}
                    {new Date(connected.authorizedAt).toLocaleString()}
                  </small>
                )}
              </div>
              <div className="actions">
                <button
                  className="button primary"
                  disabled={pending || workspace.mode === "live"}
                  onClick={() => connect(provider)}
                >
                  {connected?.connected ? "Reconnect" : "Connect"}{" "}
                  {provider === "sp" ? "Amazon" : "Ads"}
                </button>
                {connected?.connected && workspace.mode !== "live" && (
                  <button
                    className="button"
                    disabled={
                      pending || (provider === "ads" && !/^\d+$/.test(profile))
                    }
                    onClick={() => synchronize(provider)}
                  >
                    Sync selected period
                  </button>
                )}
              </div>
            </div>
          );
        })}
      <div className="connection-foot">
        <ShieldCheck size={18} />
        <p>
          Credentials are encrypted on the server. Financial records can lag 48
          hours; sync completion does not imply settlement reconciliation.
        </p>
      </div>
      {status && (
        <>
          <div className="panel-heading">
            <h2>Synchronization history</h2>
          </div>
          <DataTable
            rows={status.jobs}
            rowKey={(j) => j.id}
            columns={[
              {
                key: "provider",
                label: "Source",
                render: (j) =>
                  j.provider === "sp" ? "Selling Partner" : "Advertising",
              },
              {
                key: "status",
                label: "Status",
                render: (j) => <span className="badge">{j.status}</span>,
              },
              {
                key: "updated",
                label: "Last completion",
                render: (j) =>
                  j.finished_at
                    ? new Date(j.finished_at).toLocaleString()
                    : "—",
              },
              {
                key: "review",
                label: "Review",
                render: (j) =>
                  j.error_code ??
                  (j.checkpoint?.unmapped
                    ? `${j.checkpoint.unmapped} unmapped components`
                    : "—"),
              },
            ]}
          />
        </>
      )}
    </>
  );
}
