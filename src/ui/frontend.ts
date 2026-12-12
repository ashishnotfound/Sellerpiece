import { useEffect, useState } from "react";
import type {
  FrontendError,
  FrontendResponse,
} from "../domain/frontend-contract";

export type Scope = { tenantId: string; actorId: string };
export type Currency = "INR" | "USD";
export type Market = "IN" | "US" | "all";
export type Dates = { start: string; end: string };

export function endpoint(path: string, params: Record<string, string> = {}) {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, value]) => value !== ""),
  );
  return path + (query.size ? `?${query}` : "");
}

class ReadError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export type Read<T> =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "ready"; data: T; next: string | null };

type PendingRead = {
  controller: AbortController;
  result: Promise<FrontendResponse<unknown>>;
  consumers: number;
};

const pendingReads = new Map<string, PendingRead>();
const unavailable = "SellerPiece could not load this information.";

export async function fetchRead(
  path: string,
  { tenantId, actorId }: Scope,
  signal: AbortSignal,
) {
  const response = await fetch(`/api/live/frontend/v1${path}`, {
    credentials: "same-origin",
    headers: { "X-Tenant-ID": tenantId, "X-Expected-Actor": actorId },
    cache: "no-store",
    signal,
  });
  const body = (await response.json()) as
    FrontendResponse<unknown> | FrontendError;
  if (!response.ok || "error" in body) {
    throw new ReadError(
      "error" in body ? body.error.code : "",
      "error" in body ? body.error.message : unavailable,
    );
  }
  if (body.meta?.source !== "live" || !("data" in body))
    throw new Error(unavailable);
  return body;
}

function subscribeRead(path: string, scope: Scope) {
  const key = JSON.stringify([scope.tenantId, scope.actorId, path]);
  let pending = pendingReads.get(key);
  if (!pending) {
    const controller = new AbortController();
    const result = fetchRead(path, scope, controller.signal).finally(() => {
      if (pendingReads.get(key)?.controller === controller)
        pendingReads.delete(key);
    });
    pending = { controller, result, consumers: 0 };
    pendingReads.set(key, pending);
  }
  const read = pending;
  read.consumers++;
  return {
    result: read.result,
    release() {
      read.consumers--;
      if (read.consumers === 0 && pendingReads.get(key) === read) {
        pendingReads.delete(key);
        read.controller.abort();
      }
    },
  };
}

export function useRead<T>(path: string | null, { tenantId, actorId }: Scope) {
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([path, tenantId, actorId, attempt]);
  const [result, setResult] = useState<{ key: string; read: Read<T> }>();
  useEffect(() => {
    if (!path) return;
    let current = true;
    const pending = subscribeRead(path, { tenantId, actorId });
    void pending.result
      .then(({ data, meta }) => {
        if (current)
          setResult({
            key,
            read: {
              state: "ready",
              data: data as T,
              next: meta.nextCursor ?? null,
            },
          });
      })
      .catch((error: unknown) => {
        if (!current) return;
        const message =
          error instanceof ReadError
            ? error.code === "RANGE_TOO_LARGE"
              ? "This range exceeds the financial aggregation limit of 10,000 records. Choose a shorter range or one marketplace."
              : error.message
            : unavailable;
        setResult({ key, read: { state: "error", message } });
      });
    return () => {
      current = false;
      pending.release();
    };
  }, [path, key, tenantId, actorId]);
  const read: Read<T> =
    result?.key === key ? result.read : { state: "loading" };
  return { read, retry: () => setAttempt((current) => current + 1) };
}

const day = 86_400_000;
export const dateKey = (date: Date) => date.toISOString().slice(0, 10);
export const shiftDate = (date: string, amount: number) =>
  dateKey(new Date(Date.parse(date) + amount * day));
export const spanDays = ({ start, end }: Dates) =>
  Math.round((Date.parse(end) - Date.parse(start)) / day) + 1;
export function readFinancialScope(
  params: URLSearchParams,
): (Dates & { currency: Currency; market: Market }) | null {
  const start = params.get("start") ?? "";
  const end = params.get("end") ?? "";
  const currency = params.get("currency");
  const market = params.get("market");
  const isDate = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    dateKey(new Date(value)) === value;
  if (
    isDate(start) &&
    isDate(end) &&
    spanDays({ start, end }) >= 1 &&
    spanDays({ start, end }) <= 366 &&
    (currency === "INR" || currency === "USD") &&
    (market === "all" || market === "IN" || market === "US")
  )
    return { start, end, currency, market };
  return null;
}

export const formatDate = (
  date: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
) =>
  new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(
    new Date(date),
  );

export function money(
  amount: number | null,
  currency: Currency,
  precision?: 2,
) {
  if (amount === null) return "—";
  const cents = Math.abs(amount % 100);
  const formatter = new Intl.NumberFormat(
    currency === "INR" ? "en-IN" : "en-US",
    {
      style: "currency",
      currency,
      minimumFractionDigits: precision ?? (cents ? 2 : 0),
    },
  );
  const whole = Math.trunc(amount / 100);
  return cents
    ? formatter
        .formatToParts(whole)
        .map((part) =>
          part.type === "fraction"
            ? String(cents).padStart(2, "0")
            : part.value,
        )
        .join("")
    : formatter.format(whole);
}

export function financeEndpoint(
  { start, end }: Dates,
  currency: Currency,
  market: Market,
) {
  return endpoint("/finance", {
    start,
    end,
    currency,
    marketplace: market === "all" ? "" : market,
  });
}
