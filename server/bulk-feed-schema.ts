import Ajv from "ajv";
import { readFileSync } from "node:fs";
import { listingError } from "./listing-repository";
// Vendored, editable official Amazon models. No runtime remote references or downloads.
const ajv = new Ajv({ strict: false, allErrors: true });
const feed = ajv.compile(
  JSON.parse(
    readFileSync(
      new URL(
        "../docs/reference/listings-feed-schema-v2.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ),
);
const report = ajv.compile(
  JSON.parse(
    readFileSync(
      new URL(
        "../docs/reference/listings-feed-processing-report-schema-v2.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ),
);
export function assertFeedSchema(value: unknown) {
  if (!feed(value))
    throw listingError(
      "Feed document fails Amazon’s JSON feed schema. Review message attributes.",
      409,
    );
}
export function assertReportSchema(value: unknown) {
  if (!report(value))
    throw listingError(
      "Amazon processing report does not match the supported schema. Reconciliation required.",
      409,
    );
}
