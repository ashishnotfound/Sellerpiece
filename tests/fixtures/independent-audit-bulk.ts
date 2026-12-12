import type { BulkRow, BulkSummary } from "../../src/domain/bulk-types";

export const auditBulkJob: BulkSummary = {
  id: "125a61ce-4790-444f-88b1-23e94cb86281",
  filename: "Storage collection review.csv",
  marketplace: "IN",
  revision: 3,
  status: "requires_reconciliation",
  updatedAt: "2026-12-06T12:00:00.000Z",
  columns: ["Merchant SKU"],
  mapping: [
    {
      column: "Merchant SKU",
      destination: "data.sku",
      mode: "text",
      confirmed: true,
    },
  ],
  task: null,
  leaseUntil: null,
  leaseToken: null,
  attempts: 1,
  requestId: null,
  feedId: "synthetic-reference",
  sellerId: null,
  error: "A feed receipt is still awaiting reconciliation.",
  total: 1,
  valid: 1,
  invalid: 0,
  submitted: 1,
  successful: 0,
  failed: 1,
};

const failedRow: BulkRow = {
  row: 2,
  source: { "Merchant SKU": "STOR-240" },
  data: {
    name: "Cotton storage cube",
    sku: "STOR-240",
    marketplace: "IN",
    productType: "STORAGE_BOX",
    creationType: "import",
    asin: "",
    parentSku: "",
    attributes: {},
    keywords: [],
    notes: "",
    images: [],
    archived: false,
  },
  definitionId: null,
  issues: [
    {
      path: "attributes.color",
      code: "SYNTHETIC_COLOUR_REJECTED",
      message: "Marketplace rejected the submitted colour.",
    },
  ],
  provenance: {},
  status: "failed",
};

export const auditBulkDetail = {
  job: auditBulkJob,
  rows: [failedRow],
  filteredTotal: 1,
  history: ["Validated one mapped row"],
  canRedo: false,
  report: null,
};
