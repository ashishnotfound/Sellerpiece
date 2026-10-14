import { useState } from "react";
import { Download, FileSpreadsheet, Save, Trash2 } from "lucide-react";
import { useWorkspace } from "../context";
import { buildReport, reportKinds, reportMetrics } from "../domain/reports";
import type { ReportKind, SavedReport } from "../domain/types";
import { exportCsv, Modal, DataTable } from "../components/Shared";
import { request } from "../api";

export function Reports() {
  const { workspace, filter, setFilter, save, busy, setNotice } =
    useWorkspace();
  const [metrics, setMetrics] = useState(["sales", "netProfit", "margin"]);
  const [kind, setKind] = useState<ReportKind>("products");
  const [format, setFormat] = useState("CSV");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const report = buildReport(workspace, filter, kind, metrics);
  async function download(type = kind) {
    setExporting(true);
    try {
      if (workspace.mode === "live")
        await request(
          "/api/live/report-exports",
          { kind: type, filter },
          "POST",
        );
      const data = buildReport(workspace, filter, type, metrics);
      const name =
        type === "products"
          ? "custom-product-report"
          : type === "daily"
            ? "daily-performance"
            : type === "ledger"
              ? "financial-ledger"
              : type + "-report";
      if (format === "CSV") exportCsv(name, data.headers, data.rows);
      else {
        const files = await import("../domain/report-files");
        const bytes =
          format === "XLSX"
            ? await files.xlsxReport(data)
            : await files.pdfReport(data);
        const url = URL.createObjectURL(
          new Blob([bytes as Uint8Array<ArrayBuffer>], {
            type:
              format === "XLSX"
                ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                : "application/pdf",
          }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = name + "." + format.toLowerCase();
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setExporting(false);
    }
  }
  function load(saved: SavedReport) {
    setKind(saved.kind);
    setMetrics(saved.metrics);
    setFilter(saved.filter);
    setNotice("Saved report filters loaded.");
  }
  return (
    <section className="panel reports">
      <div className="panel-heading">
        <h2>Reports & exports</h2>
        <label>
          File format
          <select
            aria-label="Report format"
            value={format}
            onChange={(e) => setFormat(e.target.value)}
          >
            {["CSV", "XLSX", "PDF"].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="panel-note">
        Exports are generated from your workspace records. Monetary values use
        major currency units unless labeled otherwise. Excel and PDF include
        filter and source context. Saved reports preserve filters and columns;
        they do not freeze source data.
      </p>
      <div className="report-options">
        <h3>Custom report</h3>
        <label>
          Report type
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as ReportKind)}
          >
            {reportKinds.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        {kind === "products" && (
          <div className="metric-selection">
            {reportMetrics.map((m) => (
              <label key={m.key} className="check">
                <input
                  type="checkbox"
                  checked={metrics.includes(m.key)}
                  onChange={(e) =>
                    setMetrics(
                      e.target.checked
                        ? [...metrics, m.key]
                        : metrics.filter((x) => x !== m.key),
                    )
                  }
                />
                {m.label}
              </label>
            ))}
          </div>
        )}
        <p className="hint">
          {report.scope} {report.rows.length.toLocaleString()} rows.{" "}
          {workspace.mode === "fixture"
            ? "Explicit test fixtures."
            : "Imported and entered records; ledger may include estimates."}
        </p>
        <div className="actions">
          <button
            className="button primary"
            disabled={(kind === "products" && !metrics.length) || exporting}
            onClick={() => download()}
          >
            <Download size={15} />
            {exporting ? "Generating report…" : "Download custom report"}
          </button>
          <button
            className="button"
            disabled={(kind === "products" && !metrics.length) || busy}
            onClick={() => setSaving(true)}
          >
            <Save size={14} />
            Save report
          </button>
        </div>
      </div>
      <div className="report-options">
        <h3>Saved reports</h3>
        <DataTable
          rows={workspace.savedReports ?? []}
          rowKey={(r) => r.id}
          columns={[
            {
              key: "name",
              label: "Report",
              value: (r) => r.name,
              render: (r) => (
                <button className="row-link" onClick={() => load(r)}>
                  {r.name}
                </button>
              ),
            },
            {
              key: "type",
              label: "Type",
              render: (r) => reportKinds.find((k) => k.key === r.kind)?.label,
            },
            {
              key: "period",
              label: "Saved period",
              render: (r) => `${r.filter.start} – ${r.filter.end}`,
            },
            {
              key: "currency",
              label: "Currency",
              render: (r) => r.filter.currency,
            },
            {
              key: "actions",
              label: "Actions",
              render: (r) => (
                <button
                  className="icon-button"
                  aria-label={`Remove report ${r.name}`}
                  disabled={busy}
                  onClick={() =>
                    save(`saved-reports/${r.id}`, undefined, "DELETE")
                  }
                >
                  <Trash2 size={14} />
                </button>
              ),
            },
          ]}
        />
      </div>
      {(["daily", "ledger"] as const).map((type) => (
        <div key={type} className="report-row">
          <FileSpreadsheet size={24} />
          <div>
            <h3>{reportKinds.find((r) => r.key === type)?.label}</h3>
            <p>
              {type === "daily"
                ? "Daily sales, profit, ad spend and units."
                : "Event-level records for reconciliation and review."}
            </p>
          </div>
          <button
            className="button"
            disabled={exporting}
            onClick={() => download(type)}
          >
            <Download size={14} />
            Download {format}
          </button>
        </div>
      ))}
      {saving && (
        <Modal
          title="Save report configuration"
          onClose={() => setSaving(false)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (
                await save("saved-reports", {
                  name: String(f.get("name")),
                  kind,
                  metrics: metrics.length ? metrics : ["sales"],
                  filter,
                })
              )
                setSaving(false);
            }}
          >
            <label>
              Report name
              <input name="name" required maxLength={100} />
            </label>
            <p className="hint">
              Stores this report type, columns and current filters. Load it
              later to generate a report from updated records.
            </p>
            <button className="button primary" disabled={busy}>
              Save configuration
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
