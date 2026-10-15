import { listingError } from "./listing-errors";
export const MAX_ROWS = 5000;
const fail = (message: string): never => {
  throw listingError(message, 400);
};
export function blankListing(marketplace: "IN" | "US") {
  return {
    name: "Imported listing",
    sku: "",
    marketplace,
    productType: "",
    creationType: "new" as const,
    asin: "",
    parentSku: "",
    attributes: {},
    keywords: [],
    notes: "",
    images: [],
    archived: false,
  };
}
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else value += c;
    } else if (c === '"' && !value && !closed) quoted = true;
    else if (c === "," || c === "\n" || c === "\r") {
      row.push(value);
      value = "";
      closed = false;
      if (c !== ",") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        rows.push(row);
        row = [];
      }
    } else {
      if (closed || c === '"') fail("Malformed CSV quoting");
      value += c;
    }
    if (value.length > 20000 || row.length > 200 || rows.length > MAX_ROWS + 10)
      fail("File exceeds row, column or cell limits");
  }
  if (quoted) fail("CSV contains an unterminated quoted field");
  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }
  return rows;
}
export const safeCell = (s: unknown) =>
  /^[\s]*[=+@-]/.test(String(s ?? ""))
    ? "'" + String(s ?? "")
    : String(s ?? "");
export function csvExport(rows: unknown[][]) {
  return (
    "\ufeff" +
    rows
      .map((r) =>
        r.map((v) => '"' + safeCell(v).replaceAll('"', '""') + '"').join(","),
      )
      .join("\r\n")
  );
}
