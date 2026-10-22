import express from "express";
import { z } from "zod";
import { createHash } from "node:crypto";
import { BulkRepository, newBulkJob } from "./bulk-repository";
import { ListingRepository, listingError } from "./listing-repository";
import { ListingMedia } from "./listing-media";
import {
  massRowSchema,
  massRows,
  canonical,
} from "../src/domain/mass-contract";
import { validateBulk } from "../src/domain/bulk-editor";
import { bulkProtectionCheck } from "./listing-protection";
import { serviceClient } from "./supabase";
import type { BulkJob } from "../src/domain/bulk-types";
const digest = (v: unknown) =>
  createHash("sha256").update(canonical(v)).digest("hex");
const uuid = (v: unknown) => z.uuid().parse(v);
const stableId = (job: string, row: number) => {
  const h = digest([job, row]);
  return (
    h.slice(0, 8) +
    "-" +
    h.slice(8, 12) +
    "-4" +
    h.slice(13, 16) +
    "-8" +
    h.slice(17, 20) +
    "-" +
    h.slice(20, 32)
  );
};
export function createMassRouter(
  repo: (res: express.Response) => BulkRepository,
  listings: (res: express.Response) => ListingRepository,
  mediaRoot: string,
) {
  const router = express.Router(),
    media = (res: express.Response) =>
      new ListingMedia(repo(res).identity, mediaRoot);
  async function get(req: express.Request, res: express.Response) {
    const j = await repo(res).get(uuid(req.params.id));
    if (!j.mass) throw listingError("Not a Mass Submit job", 400);
    return j;
  }
  router.post("/", async (req, res) => {
    const b = z
      .object({
        requestId: z.uuid(),
        marketplace: z.enum(["IN", "US"]),
        total: z.number().int().min(1).max(500),
        manifest: z.string().regex(/^[a-f0-9]{64}$/),
        confirm: z.literal("MASS SUBMIT DRAFTS"),
      })
      .strict()
      .parse(req.body);
    let old: BulkJob | undefined;
    try {
      old = await repo(res).get(b.requestId);
    } catch (e) {
      if ((e as { status: number }).status !== 404) throw e;
    }
    if (old) {
      if (
        old.mass?.manifest !== b.manifest ||
        old.mass.total !== b.total ||
        old.marketplace !== b.marketplace
      )
        throw listingError("Submission ID belongs to a different snapshot");
      return res.json(old);
    }
    const job = newBulkJob(
      "Mass Submit — seller drafts",
      b.marketplace,
      [],
      [],
    );
    job.id = b.requestId;
    job.mass = {
      total: b.total,
      manifest: b.manifest,
      sealed: false,
      accepted: {},
      cursor: 0,
    };
    res.status(201).json(await repo(res).save(job, 0));
  });
  router.get("/:id", async (req, res) => res.json(await get(req, res)));
  router.post("/:id/abandon", async (req, res) => {
    z.object({ confirm: z.literal("ABANDON INTAKE") })
      .strict()
      .parse(req.body);
    const j = await get(req, res);
    j.status = "cancelled";
    res.json(await repo(res).save(j, j.revision));
  });
  router.put("/:id/rows", async (req, res) => {
    const b = z
        .object({
          offset: z.number().int().min(0).max(499),
          rows: z.array(massRowSchema).min(1).max(20),
        })
        .strict()
        .parse(req.body),
      j = await get(req, res);
    if (j.mass!.sealed) throw listingError("Submission snapshot is sealed");
    if (j.status === "cancelled") throw listingError("Intake was abandoned");
    if (
      b.rows.some(
        (r) =>
          r.data.marketplace !== j.marketplace || r.data.imageAssets?.length,
      )
    )
      throw listingError(
        "Marketplace mismatch or untrusted server image references",
        400,
      );
    if (b.offset < j.rows.length) {
      if (
        digest(massRows(j.rows.slice(b.offset, b.offset + b.rows.length))) !==
        digest(b.rows)
      )
        throw listingError("Chunk differs from the acknowledged snapshot");
      return res.json(j);
    }
    if (
      b.offset !== j.rows.length ||
      j.rows.length + b.rows.length > j.mass!.total
    )
      throw listingError("Resume from the acknowledged row offset");
    if (
      new Set([...j.rows.map((r) => r.row), ...b.rows.map((r) => r.row)])
        .size !==
      j.rows.length + b.rows.length
    )
      throw listingError("Duplicate row identities", 400);
    j.rows.push(
      ...b.rows.map((r) => ({
        ...r,
        source: {},
        issues: [],
        provenance: { mass: "Explicit Mass Submit" },
        status: "draft" as const,
      })),
    );
    res.json(await repo(res).save(j, j.revision));
  });
  router.put(
    "/:id/images/:hash",
    express.raw({ type: "application/octet-stream", limit: "5mb" }),
    async (req, res) => {
      const j = await get(req, res),
        hash = z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .parse(req.params.hash);
      if (j.mass!.sealed) throw listingError("Submission snapshot is sealed");
      if (j.status === "cancelled") throw listingError("Intake was abandoned");
      if (!j.rows.some((r) => r.localImages?.includes(hash)))
        throw listingError("Image is not referenced by this snapshot", 400);
      if (!Buffer.isBuffer(req.body))
        throw listingError("Upload the original image bytes", 400);
      const reserved = j.mass!.imageReservations ?? {};
      if (reserved[hash] !== undefined && reserved[hash] !== req.body.length)
        throw listingError(
          "Image length differs from the reserved upload",
          400,
        );
      if (!Object.hasOwn(reserved, hash)) {
        if (
          Object.values(reserved).reduce((a, b) => a + b, 0) + req.body.length >
          100 * 1024 * 1024
        )
          throw listingError(
            "Batch images exceed the server 100 MiB allowance",
            413,
          );
        reserved[hash] = req.body.length;
        j.mass!.imageReservations = reserved;
        await repo(res).save(j, j.revision);
      }
      res.json(await media(res).put(req.body, hash));
    },
  );
  router.post("/:id/seal", async (req, res) => {
    z.object({ confirm: z.literal("VALIDATE AND SAVE DRAFTS") })
      .strict()
      .parse(req.body);
    const j = await get(req, res);
    if (j.status === "cancelled") throw listingError("Intake was abandoned");
    if (j.mass!.sealed) return res.json(j);
    if (
      j.rows.length !== j.mass!.total ||
      digest(massRows(j.rows)) !== j.mass!.manifest
    )
      throw listingError(
        "The complete immutable snapshot has not been received",
      );
    let size = 0;
    for (const id of new Set(j.rows.flatMap((r) => r.localImages ?? []))) {
      const info = await media(res).info(id);
      if (info) size += info.size;
    }
    if (size > 100 * 1024 * 1024)
      throw listingError("Batch images exceed 100 MiB. Split this batch.", 413);
    j.mass!.sealed = true;
    j.status = "draft";
    res.json(await repo(res).save(j, j.revision));
  });
  router.post("/:id/process", async (req, res) => {
    const j = await get(req, res);
    if (j.status === "cancelled") throw listingError("Intake was abandoned");
    if (!j.mass!.sealed)
      throw listingError("Finish uploading and confirm validation first");
    if (j.mass!.cursor >= j.rows.length) return res.json(j);
    const defs = new Map();
    for (const id of new Set(
      j.rows.map((r) => r.definitionId).filter(Boolean),
    )) {
      const def = await listings(res).definition(id!);
      if (def) defs.set(id, def);
    }
    validateBulk(j, defs);
    const protect = await bulkProtectionCheck(
        repo(res).identity ?? undefined,
        j.rows.map((r) => ({
          id: stableId(j.id, r.row),
          revision: 1,
          updatedAt: j.updatedAt,
          data: r.data,
        })),
      ),
      end = Math.min(j.rows.length, j.mass!.cursor + 20);
    for (let n = j.mass!.cursor; n < end; n++) {
      const row = j.rows[n],
        key = String(row.row);
      if (j.mass!.accepted[key]) {
        row.status = "processed";
        row.issues = [];
        continue;
      }
      const refs = row.localImages ?? [];
      for (const hash of refs)
        if (!(await media(res).info(hash)))
          row.issues.push({
            path: "/images",
            code: "MISSING_IMAGE",
            message:
              "An uploaded image is missing; create a corrected submission from the retained local draft.",
          });
      if (
        row.data.creationType !== "parent" &&
        !refs.length &&
        !row.data.images.length
      )
        row.issues.push({
          path: "/images",
          code: "MISSING_IMAGE",
          message: "Add a product image",
        });
      if (row.issues.length) {
        row.status = "invalid";
        continue;
      }
      const draft = {
        id: stableId(j.id, row.row),
        revision: 1,
        updatedAt: j.updatedAt,
        data: { ...row.data, imageAssets: refs },
        definitionId: row.definitionId,
      };
      try {
        protect(draft);
        let saved;
        if (repo(res).identity) {
          const identity = repo(res).identity!;
          const r = await serviceClient().rpc("accept_mass_listing_row", {
            p_actor: identity.userId,
            p_tenant: identity.tenantId,
            p_job: j.id,
            p_row: row.row,
            p_hash: digest(massRows([row])[0]),
            p_draft: draft.id,
            p_data: draft.data,
            p_definition: row.definitionId,
          });
          if (r.error)
            throw listingError(
              r.error.code === "23505"
                ? "SKU already exists; existing drafts were not overwritten"
                : "Draft acceptance was not acknowledged. Retry processing.",
              r.error.code === "23505" ? 409 : 503,
            );
          saved = r.data;
        } else {
          const current = await listings(res).get(draft.id);
          saved =
            current ??
            (await listings(res).save(
              draft.id,
              0,
              draft.data,
              row.definitionId,
              true,
            ));
        }
        j.mass!.accepted[key] = String(saved.id);
        row.status = "processed";
      } catch (e) {
        if ((e as { status?: number }).status === 503) throw e;
        row.status = "invalid";
        row.issues.push({
          path: "/sku",
          code: "ACCEPTANCE_REJECTED",
          message: (e as Error).message,
        });
      }
    }
    j.mass!.cursor = end;
    j.status =
      end === j.rows.length
        ? Object.keys(j.mass!.accepted).length === j.rows.length
          ? "completed"
          : "partially_completed"
        : "draft";
    res.json(await repo(res).save(j, j.revision));
  });
  return router;
}
