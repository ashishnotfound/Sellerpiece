import ExcelJS from "exceljs";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { inflateRawSync } from "node:zlib";
import { listingDataSchema } from "./listing-domain";
import { listingError } from "./listing-repository";
import type { BulkRow } from "../src/domain/bulk-types";
export const MAX_UPLOAD = 8 * 1024 * 1024;
export const MAX_ROWS = 5000;
const fail = (m: string) => {
  throw listingError(m, 400);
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
export async function importListings(
  buffer: Buffer,
  filename: string,
  marketplace: "IN" | "US",
) {
  if (!buffer.length || buffer.length > MAX_UPLOAD)
    fail("Upload must contain 1 byte to 8 MiB");
  const ext = filename.split(".").pop()?.toLowerCase();
  let table: string[][] = [];
  if (ext === "csv")
    table = parseCsv(buffer.toString("utf8").replace(/^\ufeff/, ""));
  else if (ext === "xlsx") {
    // Streaming reader bounds retained cells; formula, hyperlinks and non-scalar cells are rejected.
    // Inspect ZIP central directory sizes before decompression to bound ZIP bombs.
    let expanded = 0,
      entries = 0,
      directory = -1;
    for (
      let i = buffer.length - 22;
      i >= Math.max(0, buffer.length - 65557);
      i--
    )
      if (buffer.readUInt32LE(i) === 0x06054b50) {
        directory = i;
        break;
      }
    if (directory < 0) fail("Invalid XLSX archive");
    let position = buffer.readUInt32LE(directory + 16);
    const count = buffer.readUInt16LE(directory + 10);
    if (count > 300 || position >= directory)
      fail("Unsupported XLSX archive directory");
    for (let entry = 0; entry < count; entry++) {
      const i = position;
      if (i + 46 > directory || buffer.readUInt32LE(i) !== 0x02014b50)
        fail("Malformed XLSX archive directory");
      const nameLen = buffer.readUInt16LE(i + 28),
        extra = buffer.readUInt16LE(i + 30),
        comment = buffer.readUInt16LE(i + 32);
      const size = buffer.readUInt32LE(i + 24),
        name = buffer.subarray(i + 46, i + 46 + nameLen).toString();
      const compressed = buffer.readUInt32LE(i + 20),
        offset = buffer.readUInt32LE(i + 42),
        method = buffer.readUInt16LE(i + 10);
      if (
        offset + 30 > buffer.length ||
        buffer.readUInt32LE(offset) !== 0x04034b50 ||
        buffer.readUInt16LE(i + 8) & 1 ||
        ![0, 8].includes(method)
      )
        fail("Unsupported XLSX archive entry");
      const start =
        offset +
        30 +
        buffer.readUInt16LE(offset + 26) +
        buffer.readUInt16LE(offset + 28);
      if (
        start + compressed > buffer.length ||
        size === 0xffffffff ||
        compressed === 0xffffffff ||
        size > 40 * 1024 * 1024
      )
        fail("Workbook archive exceeds size limits");
      let actual: Buffer;
      try {
        actual =
          method === 8
            ? inflateRawSync(buffer.subarray(start, start + compressed), {
                maxOutputLength: 40 * 1024 * 1024 - expanded,
              })
            : buffer.subarray(start, start + compressed);
      } catch {
        fail("Invalid or oversized compressed workbook entry");
      }
      if (actual!.length !== size) fail("Workbook archive size mismatch");
      expanded += actual!.length;
      entries++;
      if (
        size === 0xffffffff ||
        expanded > 40 * 1024 * 1024 ||
        entries > 300 ||
        /vbaProject|externalLinks|\.bin$/i.test(name)
      )
        fail(
          "Workbook contains macros, external links or exceeds expanded size limits",
        );
      position = i + 46 + nameLen + extra + comment;
    }
    if (!entries) fail("Invalid XLSX archive");
    try {
      const reader = new ExcelJS.stream.xlsx.WorkbookReader(
        Readable.from(buffer),
        {
          sharedStrings: "cache",
          hyperlinks: "cache",
          styles: "ignore",
          worksheets: "emit",
        },
      );
      let sheets = 0;
      for await (const sheet of reader) {
        if (++sheets > 1) fail("Upload one worksheet at a time");
        for await (const row of sheet) {
          if (row.number > MAX_ROWS + 1 || row.cellCount > 200)
            fail("Workbook exceeds 5,000 rows or 200 columns");
          const values: string[] = [];
          for (let c = 1; c <= row.cellCount; c++) {
            const cell = row.getCell(c),
              v = cell.value;
            if (v !== null && typeof v === "object")
              fail(
                `Row ${row.number}, column ${c}: formulas, links and rich objects are not supported`,
              );
            const s = String(v ?? "");
            if (s.length > 20000)
              fail(
                `Row ${row.number}, column ${c}: cell exceeds 20,000 characters`,
              );
            values.push(s);
          }
          table[row.number - 1] = values;
        }
      }
    } catch (e) {
      if ((e as { status?: number }).status) throw e;
      fail("Malformed or unsupported XLSX workbook");
    }
  } else if (ext === "json") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(buffer.toString("utf8"));
    } catch {
      fail("Malformed JSON export");
    }
    const items = Array.isArray(parsed) ? parsed : [parsed];
    if (items.length > MAX_ROWS) fail("JSON export exceeds row limit");
    const rows: BulkRow[] = items.map((item, i) => {
      const data = listingDataSchema.parse(
        (item as { data?: unknown })?.data ?? item,
      );
      if (data.marketplace !== marketplace)
        fail(`Row ${i + 1}: marketplace differs from import`);
      return {
        row: i + 2,
        source: {},
        data,
        definitionId: null,
        issues: [],
        provenance: { attributes: "SellerPiece JSON import" },
        status: "draft" as const,
      };
    });
    return {
      columns: [],
      rows,
      checksum: createHash("sha256").update(buffer).digest("hex"),
    };
  } else fail("Supported formats: XLSX, CSV and SellerPiece JSON");
  const nonempty = table
    .map((r, index) => ({ values: r, row: index + 1 }))
    .filter((r) => r.values.some((v) => v.trim()));
  if (nonempty.length < 2)
    fail("File needs a header and at least one product row");
  const columns = nonempty[0].values.map((s) => s.trim());
  if (
    columns.some(
      (s) =>
        !s ||
        s.length > 200 ||
        ["__proto__", "constructor", "prototype"].includes(s),
    ) ||
    new Set(columns).size !== columns.length
  )
    fail("Headers must be unique, nonempty and safe");
  const rows: BulkRow[] = nonempty.slice(1).map(({ values: r, row }) => ({
    row,
    source: Object.fromEntries(columns.map((c, j) => [c, r[j] ?? ""])),
    data: blankListing(marketplace),
    definitionId: null,
    issues:
      r.length > columns.length
        ? [
            {
              path: "source",
              code: "EXTRA_CELLS",
              message: `Row ${row}: more values than headers`,
            },
          ]
        : [],
    provenance: {},
    status: "draft",
  }));
  return {
    columns,
    rows,
    checksum: createHash("sha256").update(buffer).digest("hex"),
  };
}
