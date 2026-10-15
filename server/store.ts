import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import path from "node:path";
import { createFixture } from "../src/domain/fixtures";
import type { Workspace } from "../src/domain/types";
export class FixtureStore {
  private state: Workspace | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private file = path.resolve("data/fixture-workspace.json")) {}
  get listingFile() {
    return this.file + ".listings.json";
  }
  async read() {
    if (!this.state) {
      try {
        this.state = JSON.parse(await readFile(this.file, "utf8")) as Workspace;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        this.state = createFixture();
      }
    }
    return structuredClone(this.state);
  }
  async update(mutator: (state: Workspace) => void) {
    const operation = this.queue.then(async () => {
      const state = await this.read();
      mutator(state);
      state.updatedAt = new Date().toISOString();
      await mkdir(path.dirname(this.file), { recursive: true });
      await writeFile(this.file + ".tmp", JSON.stringify(state));
      await rename(this.file + ".tmp", this.file);
      this.state = state;
      return structuredClone(state);
    });
    this.queue = operation.catch(() => {});
    return operation;
  }
}
