import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { serviceClient, type Identity } from "./supabase";
import type {
  ResearchProduct,
  ResearchKeyword,
  ProductFacts,
} from "../src/domain/research";
export type LibraryKind =
  "products" | "sessions" | "keywords" | "groups" | "history";
export type LibraryFilters = {
  page: number;
  q: string;
  decision: string;
  tag: string;
  group: string;
  session: string;
  task: string;
};
type Row = Record<string, unknown>;
type ResearchData = Record<LibraryKind, Row[]>;
export class ResearchFile {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private file: string) {}
  async read(): Promise<ResearchData> {
    try {
      return JSON.parse(await readFile(this.file, "utf8"));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT")
        throw Error("Research storage is unavailable",{cause:e});
      return {
        products: [],
        sessions: [],
        keywords: [],
        groups: [],
        history: [],
      };
    }
  }
  async update<T>(fn: (data: ResearchData) => T) {
    const op = this.queue.then(async () => {
      const data = await this.read(),
        result = fn(data);
      await mkdir(path.dirname(this.file), { recursive: true });
      await writeFile(this.file + ".tmp", JSON.stringify(data));
      await rename(this.file + ".tmp", this.file);
      return result;
    });
    this.queue = op.catch(() => {});
    return op;
  }
}
const fail = (message: string, status = 409) =>
  Object.assign(Error(message), { status });
export class ResearchRepository {
  constructor(
    readonly identity: Identity | null,
    readonly file: ResearchFile,
  ) {}
  private async rpc<T>(name: string, args: Row): Promise<T> {
    const r = await serviceClient().rpc(name, {
      p_actor: this.identity!.userId,
      p_tenant: this.identity!.tenantId,
      ...args,
    });
    if (r.error)
      throw fail(
        "Research operation changed or was unavailable. Reload before trying again.",
      );
    return r.data as T;
  }
  async list(kind: LibraryKind, f: LibraryFilters) {
    const field =
      kind === "keywords"
        ? "phrase"
        : kind === "products" || kind === "groups"
          ? "name"
          : kind === "sessions"
            ? "model"
            : "action";
    if (!this.identity) {
      let rows = (await this.file.read())[kind].filter(
        (r) =>
          !r.archived &&
          (!f.q ||
            String(r[field]).toLowerCase().includes(f.q.toLowerCase())) &&
          (!f.decision || r.decision === f.decision) &&
          (!f.tag || (r.tags as string[] | undefined)?.includes(f.tag)) &&
          (!f.group || r.group_id === f.group) &&
          (!f.session || r.session_id === f.session) &&
          (!f.task || r.task === f.task),
      );
      rows = rows.sort((a, b) =>
        String(b.updated_at ?? b.created_at).localeCompare(
          String(a.updated_at ?? a.created_at),
        ),
      );
      return {
        items: rows
          .slice((f.page - 1) * 50, f.page * 50)
          .map((r) =>
            kind === "sessions"
              ? Object.fromEntries(
                  Object.entries(r).filter(
                    ([k]) => !["input_data", "result_data"].includes(k),
                  ),
                )
              : r,
          ),
        total: rows.length,
        pageSize: 50,
      };
    }
    let query = this.identity.client
      .from("research_" + kind)
      .select(
        kind === "sessions"
          ? "id,product_id,task,model,prompt_version,updated_at,archived"
          : "*",
        { count: "exact" },
      )
      .eq("tenant_id", this.identity.tenantId);
    if (kind === "products" || kind === "sessions")
      query = query.eq("archived", false);
    if (f.q)
      query = query.ilike(field, "%" + f.q.replace(/[\\%_]/g, "\\$&") + "%");
    if (f.decision && kind === "keywords")
      query = query.eq("decision", f.decision);
    if (f.tag && ["products", "keywords", "groups"].includes(kind))
      query = query.contains("tags", [f.tag]);
    if (f.group && kind === "keywords") query = query.eq("group_id", f.group);
    if (f.session && kind === "keywords")
      query = query.eq("session_id", f.session);
    if (f.task && kind === "sessions") query = query.eq("task", f.task);
    const r = await query
      .order(kind === "history" ? "created_at" : "updated_at", {
        ascending: false,
      })
      .order("id")
      .range((f.page - 1) * 50, f.page * 50 - 1)
      .returns<Row[]>();
    if (r.error) throw fail("Research library is unavailable", 503);
    return { items: r.data ?? [], total: r.count ?? 0, pageSize: 50 };
  }
  async get(kind: "products" | "sessions", id: string) {
    if (!this.identity) {
      const row = (await this.file.read())[kind].find(
        (r) => r.id === id && !r.archived,
      );
      if (!row) throw fail("Research record unavailable", 404);
      return row;
    }
    const r = await this.identity.client
      .from("research_" + kind)
      .select("*")
      .eq("tenant_id", this.identity.tenantId)
      .eq("id", id)
      .eq("archived", false)
      .maybeSingle();
    if (r.error || !r.data) throw fail("Research record unavailable", 404);
    return r.data;
  }
  async saveProduct(
    id: string,
    revision: number,
    name: string,
    facts: ProductFacts,
    tags: string[],
  ) {
    if (this.identity)
      return this.rpc<ResearchProduct>("save_research_product", {
        p_id: id,
        p_revision: revision,
        p_name: name,
        p_market: facts.marketplace,
        p_data: facts,
        p_tags: tags,
      });
    return this.file.update((s) => {
      const at = s.products.findIndex((p) => p.id === id),
        old = s.products[at];
      if ((old?.revision ?? 0) !== revision)
        throw fail("Research product changed. Reload.");
      const product = {
        id,
        revision: revision + 1,
        name,
        marketplace: facts.marketplace,
        data: facts,
        tags,
        archived: false,
        updated_at: new Date().toISOString(),
      };
      if (at < 0) s.products.push(product);
      else s.products[at] = product;
      this.history(s, "product_saved", id);
      return product;
    });
  }
  async reviewKeyword(
    id: string,
    phrase: string,
    decision: ResearchKeyword["decision"],
    tags: string[],
    groupId?: string | null,
  ) {
    if (this.identity)
      return this.rpc("review_research_keyword", {
        p_id: id,
        p_phrase: phrase,
        p_decision: decision,
        p_tags: tags,
        p_group: groupId ?? null,
        p_update_group: groupId !== undefined,
      });
    return this.file.update((s) => {
      const r = s.keywords.find((k) => k.id === id);
      if (!r) throw fail("Keyword unavailable", 404);
      if (groupId && !s.groups.some((g) => g.id === groupId))
        throw fail("Group unavailable");
      if (
        s.keywords.some(
          (k) =>
            k.id !== id &&
            k.session_id === r.session_id &&
            String(k.phrase).toLowerCase() === phrase.toLowerCase(),
        )
      )
        throw fail("This phrase is already in this session");
      Object.assign(r, {
        ...(groupId !== undefined ? { group_id: groupId } : {}),
        phrase,
        decision,
        tags,
        updated_at: new Date().toISOString(),
      });
      this.history(s, "keyword_reviewed", id, { decision });
    });
  }
  async saveGroup(name: string, tags: string[]) {
    if (this.identity)
      return this.rpc("save_research_group", { p_name: name, p_tags: tags });
    return this.file.update((s) => {
      let row = s.groups.find((g) => g.name === name);
      if (!row) {
        row = { id: randomUUID(), name };
        s.groups.push(row);
      }
      Object.assign(row, { tags, updated_at: new Date().toISOString() });
      this.history(s, "group_saved", String(row.id));
      return row.id;
    });
  }
  async saveManualKeyword(
    phrase: string,
    tags: string[],
    groupId: string | null,
  ) {
    if (this.identity)
      return this.rpc<string>("save_manual_research_keyword", {
        p_phrase: phrase,
        p_tags: tags,
        p_group: groupId,
      });
    return this.file.update((s) => {
      if (groupId && !s.groups.some((g) => g.id === groupId))
        throw fail("Group unavailable");
      let row = s.keywords.find(
        (k) =>
          !k.session_id &&
          String(k.phrase).toLowerCase() === phrase.toLowerCase(),
      );
      if (!row) {
        row = {
          id: randomUUID(),
          session_id: null,
          phrase,
          decision: "approved",
          kind: "secondary",
          intent: "Seller supplied",
          explanation: "Manually supplied; marketplace metrics unverified",
          evidence: [],
          origin: "seller_supplied",
        };
        s.keywords.push(row);
      }
      Object.assign(row, {
        tags,
        group_id: groupId,
        updated_at: new Date().toISOString(),
      });
      this.history(s, "manual_keyword_saved", String(row.id));
      return row.id;
    });
  }
  async archive(kind: "products" | "sessions", id: string) {
    if (this.identity)
      return this.rpc("archive_research", { p_id: id, p_kind: kind });
    return this.file.update((s) => {
      const row = s[kind].find((r) => r.id === id);
      if (!row) throw fail("Research record unavailable", 404);
      row.archived = true;
      row.updated_at = new Date().toISOString();
      if (kind === "products") row.revision = Number(row.revision) + 1;
      this.history(s, "archived_" + kind, id);
    });
  }
  async materialize(
    requestId: string,
    productId: string | null,
    facts: ProductFacts,
  ) {
    if (!this.identity)
      throw fail("Live AI requires a verified workspace", 409);
    return this.rpc<string>("materialize_research", {
      p_request: requestId,
      p_product: productId,
      p_input: facts,
    });
  }
  async approved(ids: string[]) {
    if (!this.identity)
      return (await this.file.read()).keywords.filter(
        (k) => ids.includes(String(k.id)) && k.decision === "approved",
      ) as unknown as ResearchKeyword[];
    const r = await this.identity.client
      .from("research_keywords")
      .select("*")
      .eq("tenant_id", this.identity.tenantId)
      .eq("decision", "approved")
      .in("id", ids);
    if (r.error) throw fail("Approved keywords unavailable");
    return r.data as ResearchKeyword[];
  }
  private history(
    s: ResearchData,
    action: string,
    target_id: string,
    details: Row = {},
  ) {
    s.history.unshift({
      id: randomUUID(),
      action,
      target_id,
      details,
      created_at: new Date().toISOString(),
    });
  }
}
