import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { serviceClient, type Identity } from "./supabase";
import type {
  ListingDraft,
  ListingData,
  ProductDefinition,
  ListingSubmission,
} from "../src/domain/listing-types";
type Revision = {
  revision: number;
  data: ListingData;
  createdAt: string;
  definitionId: string | null;
};
type LocalState = {
  drafts: ListingDraft[];
  revisions: (Revision & { draftId: string })[];
  definitions: ProductDefinition[];
  submissions: ListingSubmission[];
};
export const listingError = (message: string, status = 409) =>
  Object.assign(new Error(message), { status });
export class ListingFileStore {
  private static queues = new Map<string, Promise<unknown>>();
  constructor(private file: string) {}
  async read(): Promise<LocalState> {
    try {
      return JSON.parse(await readFile(this.file, "utf8"));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      return { drafts: [], revisions: [], definitions: [], submissions: [] };
    }
  }
  async update<T>(mutator: (s: LocalState) => T): Promise<T> {
    const key = path.resolve(this.file);
    const task = (ListingFileStore.queues.get(key) ?? Promise.resolve()).then(
      async () => {
        const state = await this.read();
        const result = mutator(state);
        await mkdir(path.dirname(this.file), { recursive: true });
        await writeFile(this.file + ".tmp", JSON.stringify(state));
        await rename(this.file + ".tmp", this.file);
        return structuredClone(result);
      },
    );
    ListingFileStore.queues.set(
      key,
      task.catch(() => {}),
    );
    return task;
  }
}
type DraftRow = {
  id: string;
  revision: number;
  data: ListingData;
  updated_at: string;
  definition_id: string | null;
};
const draft = (r: DraftRow): ListingDraft => ({
  id: r.id,
  revision: r.revision,
  data: r.data,
  updatedAt: r.updated_at,
  definitionId: r.definition_id,
});
const submission = (r: Record<string, unknown>): ListingSubmission => ({
  id: String(r.id),
  draftId: String(r.draft_id),
  revision: Number(r.revision),
  status: r.status as ListingSubmission["status"],
  createdAt: String(r.created_at),
  result: r.result as Record<string, unknown>,
});
function databaseError(error: { code?: string; message?: string }) {
  if (error.code === "23505")
    throw listingError(
      "This SKU or request ID already exists. Choose a distinct SKU or reload.",
    );
  if (error.message?.includes("Writer access"))
    throw listingError("Writer access required", 403);
  if (
    error.message?.includes("changed") ||
    error.message?.includes("scope") ||
    error.message?.includes("already used")
  )
    throw listingError(
      "The draft, definition or request changed. Reload before trying again.",
    );
  throw listingError(
    "Listing data could not be saved. Check the database migration and try again.",
    503,
  );
}
export class ListingRepository {
  constructor(
    private identity: Identity | null,
    private local: ListingFileStore,
  ) {}
  async revision(id: string, version: number): Promise<Revision | undefined> {
    if (!this.identity)
      return (await this.local.read()).revisions.find(
        (r) => r.draftId === id && r.revision === version,
      );
    const r = await this.identity.client
      .from("listing_revisions")
      .select("revision,data,created_at,definition_id")
      .eq("tenant_id", this.identity.tenantId)
      .eq("draft_id", id)
      .eq("revision", version)
      .maybeSingle();
    if (r.error) throw listingError("Revision unavailable", 503);
    return r.data
      ? {
          revision: r.data.revision,
          data: r.data.data,
          createdAt: r.data.created_at,
          definitionId: r.data.definition_id,
        }
      : undefined;
  }
  async list(page: number, limit: number, q: string, archived: boolean) {
    if (!this.identity) {
      const rows = (await this.local.read()).drafts
        .filter(
          (d) =>
            d.data.archived === archived &&
            `${d.data.name} ${d.data.sku}`
              .toLocaleLowerCase()
              .includes(q.toLocaleLowerCase()),
        )
        .sort(
          (a, b) =>
            b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id),
        );
      return {
        items: rows.slice((page - 1) * limit, page * limit),
        total: rows.length,
      };
    }
    let query = this.identity.client
      .from("listing_drafts")
      .select("id,revision,data,updated_at,definition_id", { count: "exact" })
      .eq("tenant_id", this.identity.tenantId)
      .eq("archived", archived)
      .order("updated_at", { ascending: false })
      .order("id")
      .range((page - 1) * limit, page * limit - 1);
    if (q)
      query = query.ilike(
        "search_text",
        "%" + q.toLowerCase().replace(/[\\%_]/g, "\\$&") + "%",
      );
    const result = await query;
    if (result.error)
      throw listingError(
        "Listing drafts are unavailable. Apply the listing migration.",
        503,
      );
    return {
      items: (result.data as DraftRow[]).map(draft),
      total: result.count ?? 0,
    };
  }
  async get(id: string) {
    if (!this.identity)
      return (await this.local.read()).drafts.find((d) => d.id === id) ?? null;
    const r = await this.identity.client
      .from("listing_drafts")
      .select("id,revision,data,updated_at,definition_id")
      .eq("tenant_id", this.identity.tenantId)
      .eq("id", id)
      .maybeSingle();
    if (r.error) throw listingError("Listing draft unavailable", 503);
    return r.data ? draft(r.data) : null;
  }
  async save(
    id: string | null,
    expected: number,
    data: ListingData,
    definitionId: string | null,
    stableCreate = false,
  ) {
    const key = id ?? randomUUID();
    if (!this.identity)
      return this.local.update((s) => {
        const current = s.drafts.find((d) => d.id === key);
        if (
          (current?.revision ?? 0) !== expected ||
          (!stableCreate && Boolean(current) !== Boolean(id))
        )
          throw listingError("Listing draft changed; reload before saving.");
        if (
          s.drafts.some(
            (d) =>
              d.id !== key &&
              !d.data.archived &&
              !data.archived &&
              data.sku &&
              d.data.sku === data.sku &&
              d.data.marketplace === data.marketplace,
          )
        )
          throw listingError("This SKU already has an active draft.");
        if (
          definitionId &&
          !s.definitions.some(
            (d) =>
              d.id === definitionId &&
              d.marketplace === data.marketplace &&
              d.productType === data.productType,
          )
        )
          throw listingError("Definition scope mismatch");
        const saved = {
          id: key,
          revision: expected + 1,
          data: structuredClone(data),
          updatedAt: new Date().toISOString(),
          definitionId,
        };
        if (current) s.drafts[s.drafts.indexOf(current)] = saved;
        else s.drafts.push(saved);
        s.revisions.push({
          draftId: key,
          revision: saved.revision,
          data: saved.data,
          createdAt: saved.updatedAt,
          definitionId,
        });
        return saved;
      });
    const result = await serviceClient().rpc("save_listing_draft", {
      p_actor: this.identity.userId,
      p_tenant: this.identity.tenantId,
      p_id: key,
      p_expected: expected,
      p_data: data,
      p_definition: definitionId,
    });
    if (result.error) databaseError(result.error);
    return draft(result.data as DraftRow);
  }
  async revisions(id: string): Promise<Revision[]> {
    if (!this.identity)
      return (await this.local.read()).revisions
        .filter((r) => r.draftId === id)
        .sort((a, b) => b.revision - a.revision)
        .slice(0, 20);
    const r = await this.identity.client
      .from("listing_revisions")
      .select("revision,data,created_at,definition_id")
      .eq("tenant_id", this.identity.tenantId)
      .eq("draft_id", id)
      .order("revision", { ascending: false })
      .limit(20);
    if (r.error) throw listingError("Revision history unavailable", 503);
    return r.data.map((v) => ({
      revision: v.revision,
      data: v.data,
      createdAt: v.created_at,
      definitionId: v.definition_id,
    }));
  }
  async definition(id: string): Promise<ProductDefinition | undefined> {
    if (!this.identity)
      return (await this.local.read()).definitions.find((d) => d.id === id);
    const r = await this.identity.client
      .from("listing_definitions")
      .select("*")
      .eq("tenant_id", this.identity.tenantId)
      .eq("id", id)
      .maybeSingle();
    if (r.error) throw listingError("Product definition unavailable", 503);
    if (!r.data) return;
    const d = r.data;
    return {
      id: d.id,
      marketplace: d.marketplace,
      productType: d.product_type,
      sellerId: d.seller_id,
      requirements: d.requirements,
      fetchedAt: d.fetched_at,
      version: d.version,
      checksum: d.checksum,
      schema: d.schema_data,
      groups: d.groups,
    };
  }
  async addDefinition(definition: ProductDefinition) {
    if (!this.identity)
      return this.local.update((s) => {
        s.definitions.push(definition);
        return definition;
      });
    const r = await serviceClient().from("listing_definitions").insert({
      tenant_id: this.identity.tenantId,
      id: definition.id,
      seller_id: definition.sellerId,
      marketplace: definition.marketplace,
      product_type: definition.productType,
      requirements: definition.requirements,
      fetched_at: definition.fetchedAt,
      version: definition.version,
      checksum: definition.checksum,
      schema_data: definition.schema,
      groups: definition.groups,
    });
    if (r.error) databaseError(r.error);
    return definition;
  }
  async submissions(id: string) {
    if (!this.identity)
      return (await this.local.read()).submissions
        .filter((s) => s.draftId === id)
        .slice(-20)
        .reverse();
    const r = await this.identity.client
      .from("listing_submissions")
      .select("*")
      .eq("tenant_id", this.identity.tenantId)
      .eq("draft_id", id)
      .order("created_at", { ascending: false })
      .limit(20);
    if (r.error) throw listingError("Submission history unavailable", 503);
    return r.data.map(submission);
  }
  async recordSubmission(
    d: ListingDraft,
    id: string,
    status: ListingSubmission["status"],
    result: Record<string, unknown>,
  ): Promise<{ item: ListingSubmission; replayed: boolean }> {
    if (!this.identity)
      throw listingError(
        "Amazon publishing is unavailable in the local fixture",
        423,
      );
    const r = await serviceClient().rpc("record_listing_submission", {
      p_actor: this.identity.userId,
      p_tenant: this.identity.tenantId,
      p_id: id,
      p_draft: d.id,
      p_revision: d.revision,
      p_status: status,
      p_result: result,
    });
    if (r.error) databaseError(r.error);
    return { item: submission(r.data), replayed: r.data.replayed };
  }
}
