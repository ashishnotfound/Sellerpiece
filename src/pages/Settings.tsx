import { useState } from "react";
import {
  CheckCircle2,
  Database,
  FileUp,
  LayoutGrid,
  Paintbrush,
  Plug,
  Settings2,
} from "lucide-react";
import { useWorkspace } from "../context";
import { Connections } from "../components/Connections";
import { request } from "../api";
import { RecordImport } from "../components/RecordImport";
import "./settings.css";

const sections = [
  { name: "General", icon: Settings2 },
  { name: "Connections", icon: Plug },
  { name: "Data & accuracy", icon: Database },
  { name: "Import records", icon: FileUp },
] as const;

export function Settings({ embedded = false }: { embedded?: boolean }) {
  const { workspace, save, busy } = useWorkspace();
  const [section, setSection] = useState<(typeof sections)[number]["name"]>(
    () => {
      const initial = new URLSearchParams(location.hash.split("?")[1]).get(
        "section",
      );
      return initial === "accuracy"
        ? "Data & accuracy"
        : initial === "connections"
          ? "Connections"
          : "General";
    },
  );
  return (
    <div className="sp-settings-workspace">
      <nav
        className="panel sp-settings-sections"
        aria-label="Settings sections"
      >
        {sections
          .filter(
            ({ name }) =>
              name !== "Import records" || workspace.mode === "live",
          )
          .map(({ name, icon: Icon }) => (
            <button
              key={name}
              type="button"
              aria-pressed={section === name}
              onClick={() => setSection(name)}
            >
              <Icon size={16} aria-hidden="true" />
              {name}
            </button>
          ))}
        {embedded && (
          <div className="sp-settings-links">
            <a href="#Appearance">
              <Paintbrush size={16} aria-hidden="true" />
              Appearance
            </a>
            <a href="#Overview">
              <LayoutGrid size={16} aria-hidden="true" />
              Dashboard
            </a>
          </div>
        )}
      </nav>
      {section === "Import records" ? (
        <RecordImport />
      ) : (
        <section className="panel settings-panel sp-settings-content">
          {section === "General" ? (
            <>
              <div className="panel-heading">
                <h2>General settings</h2>
              </div>
              <form
                aria-label="Workspace defaults"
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
                <fieldset className="sp-settings-defaults">
                  <legend>Regional and inventory defaults</legend>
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
                </fieldset>
                <div className="sp-settings-form-actions">
                  <button className="button primary" disabled={busy}>
                    Save settings
                  </button>
                </div>
              </form>
              {workspace.mode === "live" && (
                <div className="sp-settings-session">
                  <h3>Current session</h3>
                  <button
                    type="button"
                    className="button"
                    onClick={async () => {
                      await request("/api/auth/logout", {}, "POST");
                      sessionStorage.clear();
                      window.location.assign("/login");
                    }}
                  >
                    Sign out
                  </button>
                </div>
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
    </div>
  );
}
