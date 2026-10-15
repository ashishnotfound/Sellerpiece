import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { serviceClient, type Identity } from "./supabase";
import { listingError } from "./listing-repository";
import type {
  BulkJob,
  BulkTemplate,
  BulkSummary,
} from "../src/domain/bulk-types";
export type OriginalFile = {
  filename: string;
  content: string;
  checksum: string;
};
type Local = {
  jobs: BulkJob[];
  files: Record<string, OriginalFile>;
  templates: BulkTemplate[];
};
export class BulkLocal {
  private static queues = new Map<string, Promise<unknown>>();
  constructor(private file: string) {}
  async read(): Promise<Local> {
    try {
      return JSON.parse(await readFile(this.file, "utf8"));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      return { jobs: [], files: {}, templates: [] };
    }
  }
  async update<T>(fn: (s: Local) => T): Promise<T> {
    const key = path.resolve(this.file);
    const task = (BulkLocal.queues.get(key) ?? Promise.resolve()).then(
      async () => {
        const s = await this.read(),
          result = fn(s);
        await mkdir(path.dirname(this.file), { recursive: true });
        await writeFile(this.file + ".tmp", JSON.stringify(s));
        await rename(this.file + ".tmp", this.file);
        return structuredClone(result);
      },
    );
    BulkLocal.queues.set(
      key,
      task.catch(() => {}),
    );
    return task;
  }
}
const unpack = (r: {
  id: string;
  revision: number;
  data: BulkJob;
  updated_at: string;
}): BulkJob => ({
  ...r.data,
  id: r.id,
  revision: r.revision,
  updatedAt: r.updated_at,
});
export function summary(j: BulkJob): BulkSummary {
  const { rows, history, redo, report, ...rest } = j;
  void history;
  void redo;
  void report;
  return {
    ...rest,
    total: rows.length,
    valid: rows.filter((r) => r.status === "valid").length,
    invalid: rows.filter((r) => r.status === "invalid").length,
    submitted: rows.filter((r) =>
      ["submitted", "processed", "failed", "uncertain"].includes(r.status),
    ).length,
    successful: rows.filter((r) => r.status === "processed").length,
    failed: rows.filter((r) => r.status === "failed").length,
  };
}
const dbError = (e: { message?: string; code?: string }) => {
  throw listingError(
    e.message?.includes("Writer")
      ? "Writer access required"
      : "Bulk job changed or unavailable. Reload before trying again.",
    e.message?.includes("Writer")
      ? 403
      : e.code === "23505" || e.message?.includes("changed")
        ? 409
        : 503,
  );
};
export class BulkRepository {
  constructor(
    readonly identity: Identity | null,
    readonly local: BulkLocal,
  ) {}
  async get(id: string): Promise<BulkJob> {
    if (!this.identity) {
      const j = (await this.local.read()).jobs.find((j) => j.id === id);
      if (!j) throw listingError("Bulk job unavailable", 404);
      return j;
    }
    const r = await this.identity.client
      .from("listing_bulk_jobs")
      .select("id,revision,data,updated_at")
      .eq("tenant_id", this.identity.tenantId)
      .eq("id", id)
      .maybeSingle();
    if (r.error) dbError(r.error);
    if (!r.data) throw listingError("Bulk job unavailable", 404);
    return unpack(r.data);
  }
  async list(page = 1) {
    if (!this.identity) {
      const jobs = (await this.local.read()).jobs.sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      );
      return {
        items: jobs.slice((page - 1) * 25, page * 25).map(summary),
        total: jobs.length,
      };
    }
    // Project summary on the database: histories, source files and row facts never enter list responses.
    const r = await this.identity.client
      .from("listing_bulk_jobs")
      .select("id,revision,summary_data,updated_at", { count: "exact" })
      .eq("tenant_id", this.identity.tenantId)
      .order("updated_at", { ascending: false })
      .order("id")
      .range((page - 1) * 25, page * 25 - 1);
    if (r.error) dbError(r.error);
    return {
      items: (r.data ?? []).map(
        (v) =>
          ({
            ...v.summary_data,
            id: v.id,
            revision: v.revision,
            updatedAt: v.updated_at,
          }) as BulkSummary,
      ),
      total: r.count ?? 0,
    };
  }
  async save(job: BulkJob, expected: number, file?: OriginalFile) {
    if (Buffer.byteLength(JSON.stringify(job)) > 15000000)
      throw listingError(
        "Bulk job exceeds 15 MB retention limit. Split the workbook.",
        413,
      );
    if (!this.identity)
      return this.local.update((s) => {
        const i = s.jobs.findIndex((j) => j.id === job.id);
        if ((i < 0 ? 0 : s.jobs[i].revision) !== expected)
          throw listingError("Bulk job changed; reload");
        const saved = {
          ...job,
          revision: expected + 1,
          updatedAt: new Date().toISOString(),
        };
        if (i < 0) s.jobs.push(saved);
        else s.jobs[i] = saved;
        if (file) s.files[job.id] = file;
        return saved;
      });
    const r = await serviceClient().rpc("save_bulk_listing_job", {
      p_actor: this.identity.userId,
      p_tenant: this.identity.tenantId,
      p_id: job.id,
      p_expected: expected,
      p_data: {
        ...job,
        counts: {
          total: job.rows.length,
          valid: job.rows.filter((r) => r.status === "valid").length,
          invalid: job.rows.filter((r) => r.status === "invalid").length,
          submitted: job.rows.filter((r) =>
            ["submitted", "processed", "failed", "uncertain"].includes(
              r.status,
            ),
          ).length,
          successful: job.rows.filter((r) => r.status === "processed").length,
          failed: job.rows.filter((r) => r.status === "failed").length,
        },
      },
      p_file: file ?? null,
    });
    if (r.error) dbError(r.error);
    return unpack(r.data);
  }
  async file(id: string) {
    await this.get(id);
    if (!this.identity) return (await this.local.read()).files[id];
    const r = await this.identity.client
      .from("listing_bulk_files")
      .select("filename,content,checksum")
      .eq("tenant_id", this.identity.tenantId)
      .eq("id", id)
      .maybeSingle();
    if (r.error) dbError(r.error);
    return r.data as OriginalFile | null;
  }
  async templates() {
    if (!this.identity) return (await this.local.read()).templates;
    const r = await this.identity.client
      .from("listing_bulk_templates")
      .select("data")
      .eq("tenant_id", this.identity.tenantId)
      .order("updated_at", { ascending: false })
      .limit(100);
    if (r.error) dbError(r.error);
    return (r.data ?? []).map((r) => r.data as BulkTemplate);
  }
  async saveTemplate(t: BulkTemplate) {
    if (!this.identity)
      return this.local.update((s) => {
        s.templates = s.templates.filter((v) => v.id !== t.id);
        s.templates.unshift(t);
        s.templates = s.templates.slice(0, 100);
        return t;
      });
    const r = await serviceClient().rpc("save_bulk_listing_template", {
      p_actor: this.identity.userId,
      p_tenant: this.identity.tenantId,
      p_id: t.id,
      p_data: t,
    });
    if (r.error) dbError(r.error);
    return t;
  }
}
export function newBulkJob(
  filename: string,
  marketplace: "IN" | "US",
  columns: string[],
  rows: BulkJob["rows"],
): BulkJob {
  return {
    id: randomUUID(),
    revision: 0,
    filename,
    marketplace,
    columns,
    rows,
    mapping: [],
    history: [],
    redo: [],
    status: "draft",
    updatedAt: new Date().toISOString(),
    task: null,
    leaseToken: null,
    leaseUntil: null,
    attempts: 0,
    requestId: null,
    feedId: null,
    sellerId: null,
    error: null,
    report: null,
  };
}
export function checkpoint(j: BulkJob, reason: string) {
  j.validationCursor = 0;
  j.history.push({
    rows: structuredClone(j.rows),
    mapping: structuredClone(j.mapping),
    reason,
  });
  j.history = j.history.slice(-5);
  j.redo = [];
  j.status = "draft";
  j.error = null;
  j.rows.forEach((r) => {
    r.status = "draft";
    r.issues = r.issues.filter((i) => i.code === "EXTRA_CELLS");
  });
}
