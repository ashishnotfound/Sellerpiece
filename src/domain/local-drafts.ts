import type { BulkJob, BulkRow } from "./bulk-types";
export type LocalScope = {
  userId: string;
  tenantId: string;
  canWrite: boolean;
};
export type LocalDraft = {
  id: string;
  scope: string;
  updatedAt: string;
  job: BulkJob;
};
export const scopeKey = (s: LocalScope) => s.userId + ":" + s.tenantId;
export function localJob(
  filename: string,
  marketplace: "IN" | "US",
  columns: string[],
  rows: BulkRow[],
): BulkJob {
  return {
    id: crypto.randomUUID(),
    revision: 1,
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
export class LocalDrafts {
  constructor(private factory: IDBFactory = globalThis.indexedDB) {}
  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (!this.factory)
        return reject(
          Error(
            "Local storage is unavailable. Export your work or use cloud drafts.",
          ),
        );
      const r = this.factory.open("sellerpiece-local-drafts", 2);
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains("drafts")) {
          const store = r.result.createObjectStore("drafts", { keyPath: "id" });
          store.createIndex("scope", "scope");
        }
        if (!r.result.objectStoreNames.contains("images"))
          r.result.createObjectStore("images", { keyPath: "id" });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () =>
        reject(Error("Local storage could not be opened. Export your work."));
      r.onblocked = () =>
        reject(Error("Close older SellerPiece tabs to upgrade local storage."));
    });
  }
  private async transaction<T>(
    mode: IDBTransactionMode,
    fn: (s: IDBObjectStore, finish: (value: T) => void) => void,
    name = "drafts",
  ): Promise<T> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(name, mode);
      let result: T;
      fn(tx.objectStore(name), (v) => {
        result = v;
      });
      tx.oncomplete = () => {
        db.close();
        resolve(result);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        reject(
          Error(
            "Local storage failed or is full. Export your current work before leaving.",
          ),
        );
      };
    });
  }
  async save(scope: LocalScope, job: BulkJob) {
    if (!scope.canWrite)
      throw Error("Writer access is required for local editing");
    if (
      job.rows.length > 5000 ||
      new Blob([JSON.stringify(job)]).size > 15000000
    )
      throw Error("Local draft exceeds 15 MB. Split or export it.");
    const key = scopeKey(scope);
    await this.transaction<void>("readwrite", (s, done) => {
      s.put({
        id: key + ":" + job.id,
        scope: key,
        job,
        updatedAt: new Date().toISOString(),
      });
      done();
    });
  }
  list(scope: LocalScope) {
    return this.transaction<LocalDraft[]>("readonly", (s, done) => {
      const r = s.index("scope").getAll(scopeKey(scope));
      r.onsuccess = () =>
        done(
          (r.result as LocalDraft[]).sort((a, b) =>
            b.updatedAt.localeCompare(a.updatedAt),
          ),
        );
    });
  }
  async get(scope: LocalScope, id: string) {
    return this.transaction<BulkJob | null>("readonly", (s, done) => {
      const r = s.get(scopeKey(scope) + ":" + id);
      r.onsuccess = () => done(r.result?.job ?? null);
    });
  }
  delete(scope: LocalScope, id: string) {
    return this.deleteImages(scope, id).then(() =>
      this.transaction<void>("readwrite", (s, done) => {
        s.delete(scopeKey(scope) + ":" + id);
        done();
      }),
    );
  }
  putImage(scope: LocalScope, job: string, id: string, blob: Blob) {
    if (!scope.canWrite) throw Error("Writer access required");
    if (blob.size > 5 * 1024 * 1024)
      throw Error("Images must be at most 5 MiB");
    return this.transaction<void>(
      "readwrite",
      (s, done) => {
        s.put({ id: scopeKey(scope) + ":" + job + ":" + id, blob });
        done();
      },
      "images",
    );
  }
  image(scope: LocalScope, job: string, id: string) {
    return this.transaction<Blob | null>(
      "readonly",
      (s, done) => {
        const r = s.get(scopeKey(scope) + ":" + job + ":" + id);
        r.onsuccess = () => done(r.result?.blob ?? null);
      },
      "images",
    );
  }
  deleteImages(scope: LocalScope, job: string) {
    return this.transaction<void>(
      "readwrite",
      (s, done) => {
        const prefix = scopeKey(scope) + ":" + job + ":";
        const r = s.openCursor(IDBKeyRange.bound(prefix, prefix + "\uffff"));
        r.onsuccess = () => {
          const c = r.result;
          if (c) {
            c.delete();
            c.continue();
          } else done();
        };
      },
      "images",
    );
  }
}
