import { z } from "zod";

export const recordKinds = [
  "products",
  "orders",
  "financial_events",
  "campaigns",
] as const;
export type RecordKind = (typeof recordKinds)[number];

const cursorColumns = {
  products: ["id"],
  orders: ["marketplace", "id"],
  financial_events: ["marketplace", "source", "id"],
  campaigns: ["id"],
} as const satisfies Record<RecordKind, readonly string[]>;

export function recordCursorColumns(kind: RecordKind): readonly string[] {
  return cursorColumns[kind];
}

export function quotePostgrestValue(value: string) {
  return '"' + value.replaceAll("\\", "\\\\").replaceAll('"', '\\"') + '"';
}

const cursorPayload = z.tuple([
  z.literal(1),
  z.string(),
  z.array(z.string()).min(1).max(3),
]);

export function encodeRecordCursor(
  scope: string,
  columns: readonly string[],
  row: Record<string, string>,
) {
  return Buffer.from(
    JSON.stringify([1, scope, columns.map((column) => row[column])]),
    "utf8",
  ).toString("base64url");
}

export function recordCursorFilter(
  cursor: string,
  scope: string,
  columns: readonly string[],
  descendingColumn?: string,
) {
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(cursor)) throw new Error();
    const [, actualScope, values] = cursorPayload.parse(
      JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")),
    );
    if (
      actualScope !== scope ||
      values.length !== columns.length ||
      values.some((value) => value.includes("\0"))
    )
      throw new Error();
    return columns
      .map((column, index) => {
        const comparator = column === descendingColumn ? "lt" : "gt";
        const comparison = `${column}.${comparator}.${quotePostgrestValue(values[index])}`;
        if (index === 0) return comparison;
        const prefix = columns
          .slice(0, index)
          .map((key, i) => `${key}.eq.${quotePostgrestValue(values[i])}`);
        return `and(${[...prefix, comparison].join(",")})`;
      })
      .join(",");
  } catch {
    throw Object.assign(new Error("Invalid records cursor for this query"), {
      status: 400,
    });
  }
}
