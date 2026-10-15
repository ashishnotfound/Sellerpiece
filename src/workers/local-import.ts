import ExcelJS from "exceljs";
import { blankListing, parseCsv } from "../domain/bulk-file-text";
import { listingDataSchema } from "../domain/listing-validation";
import type { BulkRow } from "../domain/bulk-types";
export async function parseLocalImport(
  data: ArrayBuffer,
  filename: string,
  marketplace: "IN" | "US",
) {
  if (!data.byteLength || data.byteLength > 8388608)
    throw Error("File must be between 1 byte and 8 MiB");
  let values: string[][] = [];
  const bytes = new Uint8Array(data),
    ext = filename.split(".").pop()?.toLowerCase();
  if (ext === "csv")
    values = parseCsv(
      new TextDecoder("utf-8", { fatal: true })
        .decode(data)
        .replace(/^\ufeff/, ""),
    );
  else if (ext === "json") {
    const raw = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(data),
      ),
      items = Array.isArray(raw) ? raw : [raw];
    if (items.length > 5000) throw Error("Maximum 5,000 rows");
    const rows: BulkRow[] = items.map((v, i) => {
      const d = listingDataSchema.parse(v.data ?? v);
      if (d.marketplace !== marketplace) throw Error("Marketplace mismatch");
      return {
        row: i + 2,
        source: {},
        data: d,
        definitionId: null,
        issues: [],
        provenance: { import: "SellerPiece JSON import" },
        status: "draft",
      };
    });
    return { columns: [], rows };
  } else if (ext === "xlsx") {
    const view = new DataView(data);
    let end = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
      if (view.getUint32(i, true) === 0x06054b50) {
        end = i;
        break;
      }
    if (end < 0) throw Error("Invalid XLSX archive");
    let pos = view.getUint32(end + 16, true),
      total = 0;
    const count = view.getUint16(end + 10, true);
    if (count > 300 || pos >= end) throw Error("Unsupported XLSX archive");
    for (let n = 0; n < count; n++) {
      if (pos + 46 > end || view.getUint32(pos, true) !== 0x02014b50)
        throw Error("Malformed XLSX archive");
      const size = view.getUint32(pos + 24, true),
        compressed = view.getUint32(pos + 20, true),
        offset = view.getUint32(pos + 42, true),
        nameLength = view.getUint16(pos + 28, true),
        name = new TextDecoder().decode(
          bytes.subarray(pos + 46, pos + 46 + nameLength),
        ),
        method = view.getUint16(pos + 10, true);
      if (
        size === 0xffffffff ||
        offset + 30 > bytes.length ||
        view.getUint32(offset, true) !== 0x04034b50 ||
        view.getUint16(pos + 8, true) & 1 ||
        ![0, 8].includes(method) ||
        /vbaProject|externalLinks|\.bin$/i.test(name)
      )
        throw Error(
          "Macros, external links and unsupported archives are not allowed",
        );
      const start =
        offset +
        30 +
        view.getUint16(offset + 26, true) +
        view.getUint16(offset + 28, true);
      if (start + compressed > bytes.length || total + size > 41943040)
        throw Error("Workbook expanded size limit is 40 MiB");
      let actual = 0;
      if (method === 8) {
        const stream = new Blob([bytes.slice(start, start + compressed)])
          .stream()
          .pipeThrough(new DecompressionStream("deflate-raw"));
        const reader = stream.getReader();
        try {
          for (;;) {
            const r = await reader.read();
            if (r.done) break;
            actual += r.value.length;
            if (total + actual > 41943040)
              throw Error("Expanded workbook exceeds 40 MiB");
          }
        } finally {
          await reader.cancel();
        }
      } else actual = compressed;
      if (actual !== size) throw Error("Workbook archive size mismatch");
      total += actual;
      pos +=
        46 +
        nameLength +
        view.getUint16(pos + 30, true) +
        view.getUint16(pos + 32, true);
    }
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(data);
    if (book.worksheets.length !== 1)
      throw Error("Upload one worksheet at a time");
    const sheet = book.worksheets[0];
    if (sheet.rowCount > 5001 || sheet.columnCount > 200)
      throw Error("Maximum 5,000 rows and 200 columns");
    sheet.eachRow((row, num) => {
      const line: string[] = [];
      for (let i = 1; i <= row.cellCount; i++) {
        const v = row.getCell(i).value;
        if (v !== null && typeof v === "object")
          throw Error(
            `Row ${num}, column ${i}: formulas, links and rich objects are not supported`,
          );
        const text = String(v ?? "");
        if (text.length > 20000) throw Error("Cell exceeds 20,000 characters");
        line.push(text);
      }
      values[num - 1] = line;
    });
  } else throw Error("Use XLSX, comma-delimited CSV or SellerPiece JSON");
  const nonempty = values
    .map((value, index) => ({ value, row: index + 1 }))
    .filter((r) => r.value.some((v) => v.trim()));
  if (nonempty.length < 2) throw Error("File needs a header and product rows");
  const columns = nonempty[0].value.map((v) => v.trim());
  if (
    new Set(columns).size !== columns.length ||
    columns.some(
      (c) =>
        !c ||
        c.length > 200 ||
        ["__proto__", "constructor", "prototype"].includes(c),
    )
  )
    throw Error("Headers must be unique, nonempty and safe");
  return {
    columns,
    rows: nonempty
      .slice(1)
      .map(({ value, row }): BulkRow => ({
        row,
        source: Object.fromEntries(columns.map((c, i) => [c, value[i] ?? ""])),
        data: blankListing(marketplace),
        definitionId: null,
        issues:
          value.length > columns.length
            ? [
                {
                  path: "source",
                  code: "EXTRA_CELLS",
                  message: `Row ${row}: extra cells`,
                },
              ]
            : [],
        provenance: {},
        status: "draft",
      })),
  };
}
