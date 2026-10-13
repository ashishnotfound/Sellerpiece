import type { ReportData } from "./reports";
export async function xlsxReport(report: ReportData): Promise<Uint8Array> {
  const Excel = (await import("exceljs")).default;
  const book = new Excel.Workbook();
  book.creator = "Ledgerboard";
  const sheet = book.addWorksheet("Report");
  sheet.columns = report.headers.map((header) => ({
    header,
    width: Math.min(48, Math.max(18, header.length + 2)),
  }));
  sheet.addRows(report.rows);
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF344B69" },
  };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: {
      row: Math.max(1, report.rows.length + 1),
      column: report.headers.length,
    },
  };
  const info = book.addWorksheet("Context");
  info.columns = [{ width: 24 }, { width: 100 }];
  info.addRows([
    ["Report", report.title],
    ["Mode", report.mode],
    ["Date range", report.filter.start + " to " + report.filter.end],
    ["Currency", report.filter.currency],
    ["Marketplace", report.filter.marketplace],
    ["Product search", report.filter.search],
    ["Scope", report.scope],
    [
      "Money",
      "Major currency units unless the column says minor units. Percentages are percentage points.",
    ],
    [
      "Accuracy",
      "Source completeness and estimates are described by the ledger status; cash is separate from profit.",
    ],
  ]);
  // User strings remain literal cells, never formula objects.
  return new Uint8Array(await book.xlsx.writeBuffer());
}
export async function pdfReport(report: ReportData): Promise<Uint8Array> {
  if (report.rows.length > 10000)
    throw new Error(
      "PDF supports up to 10,000 rows. Narrow the date range or download Excel/CSV.",
    );
  const content = [
    report.title,
    report.scope,
    report.filter.search,
    ...report.headers,
    ...report.rows.flat().filter((v) => typeof v === "string"),
  ].join("");
  if (/[\u0100-\u{10ffff}]/u.test(content))
    throw new Error(
      "PDF currently supports Latin text. Use Excel or CSV for multilingual product names.",
    );
  const { jsPDF } = await import("jspdf"),
    { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  doc.setFontSize(16);
  doc.text("Ledgerboard | " + report.title, 14, 16);
  doc.setFontSize(9);
  doc.text(
    `${report.mode.toUpperCase()} | ${report.filter.start} to ${report.filter.end} | ${report.filter.currency} | Marketplace: ${report.filter.marketplace}`,
    14,
    23,
  );
  const contextLines = doc.splitTextToSize(
    `Product filter: ${report.filter.search || "All products"}. ${report.scope}`,
    265,
  );
  doc.text(contextLines, 14, 29);
  autoTable(doc, {
    head: [report.headers],
    body: report.rows.map((r) =>
      r.map((v) =>
        v === null
          ? ""
          : typeof v === "number"
            ? new Intl.NumberFormat("en-US", {
                maximumFractionDigits: 4,
              }).format(v)
            : v,
      ),
    ),
    startY: 33 + contextLines.length * 4,
    margin: { left: 14, right: 14, bottom: 16 },
    styles: {
      fontSize: report.headers.length > 8 ? 7 : 8,
      cellPadding: 2,
      overflow: "linebreak",
    },
    headStyles: { fillColor: [52, 75, 105] },
    didDrawPage: () => {
      doc.setFontSize(8);
      doc.text(
        "Monetary values: major currency units unless labeled otherwise. Cash and accounting profit are separate.",
        14,
        201,
      );
      doc.text("Page " + doc.getNumberOfPages(), 260, 201);
    },
  });
  return new Uint8Array(doc.output("arraybuffer"));
}
