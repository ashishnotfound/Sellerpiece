import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useWorkspace } from "../context";
import { Connections } from "../components/Connections";
import { request } from "../api";
import { RecordImport } from "../components/RecordImport";
export function Settings() {
  const { workspace, save, busy } = useWorkspace();
  const [section, setSection] = useState("General");
  return (
    <>
      <div className="subtabs">
        {[
          "General",
          "Connections",
          "Data & accuracy",
          ...(workspace.mode === "live" ? ["Import records"] : []),
        ].map((s) => (
          <button
            key={s}
            className={section === s ? "active" : ""}
            onClick={() => setSection(s)}
          >
            {s}
          </button>
        ))}
      </div>
      {section === "Import records" ? (
        <RecordImport />
      ) : (
        <section className="panel settings-panel">
          {section === "General" ? (
            <>
              <div className="panel-heading">
                <h2>General settings</h2>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  save(
                    "preferences",
                    {
                      businessName: String(f.get("businessName")),
                      timezone: String(f.get("timezone")),
                      lowStockDays: Number(f.get("lowStockDays")),
                    },
                    "PATCH",
                  );
                }}
              >
                <label>
                  Business name
                  <input
                    name="businessName"
                    required
                    maxLength={100}
                    defaultValue={workspace.preferences.businessName}
                  />
                </label>
                <div className="form-grid">
                  <label>
                    Time zone
                    <select
                      name="timezone"
                      defaultValue={workspace.preferences.timezone}
                    >
                      <option>Asia/Calcutta</option>
                      <option>UTC</option>
                      <option>America/New_York</option>
                    </select>
                  </label>
                  <label>
                    Inventory alert threshold (days)
                    <input
                      name="lowStockDays"
                      type="number"
                      min="1"
                      max="365"
                      required
                      defaultValue={workspace.preferences.lowStockDays}
                    />
                  </label>
                </div>
                <button className="button primary" disabled={busy}>
                  Save settings
                </button>
              </form>
              {workspace.mode === "live" && (
                <button
                  className="button"
                  onClick={async () => {
                    await request("/api/auth/logout", {}, "POST");
                    sessionStorage.clear();
                    window.location.assign("/login");
                  }}
                >
                  Sign out
                </button>
              )}
            </>
          ) : section === "Connections" ? (
            <Connections />
          ) : (
            <>
              <div className="panel-heading">
                <h2>Data & accuracy</h2>
              </div>
              <div className="accuracy">
                <CheckCircle2 size={20} />
                <div>
                  <h3>
                    {workspace.mode === "fixture"
                      ? "Fixture data is isolated"
                      : "Live workspace"}
                  </h3>
                  <p>
                    {workspace.mode === "fixture"
                      ? "All displayed orders, products and campaigns are deterministic examples. Edits persist locally. No Amazon synchronization has occurred."
                      : "Financial event status indicates estimated or actual amounts. Actual does not by itself mean settlement reconciled."}
                  </p>
                  <p>
                    Profit = sales − promotions − refunds − Amazon fees − COGS −
                    shipping − non-recoverable taxes − advertising − indirect
                    expenses + reimbursements.
                  </p>
                  <p>
                    Margin = net profit / net sales. ROI = net profit / COGS.
                    Recoverable GST, collected tax, COD receipts and settlement
                    transfers are not counted as revenue.
                  </p>
                  <p>
                    Amazon financial data can lag by 48 hours. Settlement and
                    GST reconciliation need source documents and local
                    verification.
                  </p>
                </div>
              </div>
              <p className="panel-note">
                Last local save:{" "}
                {workspace.updatedAt
                  ? new Date(workspace.updatedAt).toLocaleString()
                  : "No edits yet"}
              </p>
            </>
          )}
        </section>
      )}
    </>
  );
}
