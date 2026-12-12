import { useMemo, useState } from "react";
import { Download, FileSpreadsheet, Save, Trash2 } from "lucide-react";
import { useWorkspace } from "../context";
import { buildReport, reportKinds, reportMetrics } from "../domain/reports";
import type { ReportKind, SavedReport } from "../domain/types";
import { exportCsv, Modal, DataTable } from "../components/Shared";
import { request } from "../api";
import { formatDate } from "../ui/frontend";
import "./reports.css";

export function Reports() {
  const { workspace, filter, setFilter, save, busy, setNotice } =
    useWorkspace();
  const [metrics, setMetrics] = useState(["sales", "netProfit", "margin"]);
  const [kind, setKind] = useState<ReportKind>("products");
  const [format, setFormat] = useState("CSV");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState("");
  const report = useMemo(
    () => buildReport(workspace, filter, kind, metrics),
    [workspace, filter, kind, metrics],
  );
  const savedReports = workspace.savedReports ?? [];
  const matchingReports = savedReports.filter(({ name }) =>
    name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  async function download(type = kind) {
    setExporting(true);
    try {
      if (workspace.mode === "live")
        await request(
          "/api/live/report-exports",
          { kind: type, filter },
          "POST",
        );
      const data =
        type === kind ? report : buildReport(workspace, filter, type, metrics);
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
    <div className="sp-reports-workspace">
      <section
        className="panel sp-report-builder"
        aria-labelledby="report-builder-heading"
      >
        <header className="sp-report-heading">
          <div>
            <h2 id="report-builder-heading">Reports &amp; exports</h2>
            <p>Configure a report for the current workspace filters.</p>
          </div>
        </header>
        <div className="sp-report-fields">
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
        {kind === "products" && (
          <fieldset className="sp-report-metrics">
            <legend>Product report columns</legend>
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
          </fieldset>
        )}
        <div className="sp-report-preview" aria-live="polite">
          <strong>
            {report.rows.length.toLocaleString()}{" "}
            {report.rows.length === 1 ? "row" : "rows"}
          </strong>
          <span>
            {report.scope}{" "}
            {workspace.mode === "fixture"
              ? "Explicit test fixtures."
              : "Imported and entered records; ledger may include estimates."}
          </span>
        </div>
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
        <p className="sp-report-note">
          Amounts use major currency units unless labeled otherwise. Excel and
          PDF include the filters and data sources.
        </p>
      </section>
      <div className="sp-report-shelf">
        <section
          className="panel sp-report-library"
          aria-labelledby="saved-reports-heading"
        >
          <header className="sp-report-heading">
            <div>
              <h2 id="saved-reports-heading">Saved reports</h2>
              <p>
                Reopen saved filters and columns with the latest workspace data.
              </p>
            </div>
            {!!savedReports.length && (
              <label>
                Search saved reports
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
            )}
          </header>
          {matchingReports.length ? (
            <DataTable
              key={search.trim().toLocaleLowerCase()}
              rows={matchingReports}
              rowKey={(r) => r.id}
              ariaLabel="Saved reports table"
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
                  value: (r) =>
                    reportKinds.find((k) => k.key === r.kind)?.label ?? r.kind,
                  render: (r) =>
                    reportKinds.find((k) => k.key === r.kind)?.label,
                },
                {
                  key: "period",
                  label: "Saved period",
                  value: (r) => r.filter.start,
                  render: (r) => (
                    <>
                      <time dateTime={r.filter.start} title={r.filter.start}>
                        {formatDate(r.filter.start, {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </time>
                      {" – "}
                      <time dateTime={r.filter.end} title={r.filter.end}>
                        {formatDate(r.filter.end, {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </time>
                    </>
                  ),
                },
                {
                  key: "currency",
                  label: "Currency",
                  value: (r) => r.filter.currency,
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
          ) : (
            <p className="sp-report-empty" role="status">
              {search.trim()
                ? "No saved reports match your search."
                : "Save a report to reuse its configuration here."}
            </p>
          )}
        </section>
        <section
          className="sp-report-shortcuts"
          aria-labelledby="report-shortcuts-heading"
        >
          <h2 id="report-shortcuts-heading">Quick exports</h2>
          {(["daily", "ledger"] as const).map((type) => (
            <div key={type} className="panel sp-report-export">
              <FileSpreadsheet size={21} aria-hidden="true" />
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
        </section>
      </div>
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
    </div>
  );
}
