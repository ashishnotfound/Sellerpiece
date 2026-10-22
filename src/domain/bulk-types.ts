import type { ListingData, ListingIssue } from "./listing-types";
export type BulkState =
  | "draft"
  | "queued"
  | "processing"
  | "waiting_authorization"
  | "completed"
  | "partially_completed"
  | "failed"
  | "cancelled"
  | "requires_reconciliation";
export type BulkMapping = {
  column: string;
  destination: string;
  mode: "text" | "json";
  confirmed: boolean;
};
export type BulkRow = {
  overrides?: string[];
  localImages?: string[];
  row: number;
  source: Record<string, string>;
  data: ListingData;
  definitionId: string | null;
  issues: ListingIssue[];
  provenance: Record<string, string>;
  variationDimensions?: string[];
  status:
    | "draft"
    | "valid"
    | "invalid"
    | "submitted"
    | "processed"
    | "failed"
    | "uncertain";
};
export type BulkJob = {
  mass?: {
    imageReservations?: Record<string, number>;
    total: number;
    manifest: string;
    sealed: boolean;
    accepted: Record<string, string>;
    cursor: number;
  };
  creation?: {
    recovered?: boolean;
    definitionId?: string | null;
    version: 1;
    shared: ListingData;
    confirmed: boolean;
    submissionId?: string;
    submittedRevision?: number;
  };
  validationCursor?: number;
  id: string;
  revision: number;
  filename: string;
  marketplace: "IN" | "US";
  status: BulkState;
  updatedAt: string;
  rows: BulkRow[];
  columns: string[];
  mapping: BulkMapping[];
  history: { rows: BulkRow[]; mapping: BulkMapping[]; reason: string }[];
  redo: { rows: BulkRow[]; mapping: BulkMapping[]; reason: string }[];
  task: "validate" | "submit" | "poll" | null;
  leaseUntil: string | null;
  leaseToken: string | null;
  attempts: number;
  requestId: string | null;
  feedId: string | null;
  sellerId: string | null;
  error: string | null;
  report: Record<string, unknown> | null;
};
export type BulkSummary = Omit<
  BulkJob,
  "rows" | "history" | "redo" | "report"
> & {
  total: number;
  valid: number;
  invalid: number;
  submitted: number;
  successful: number;
  failed: number;
};
export type BulkTemplate = {
  id: string;
  name: string;
  marketplace: "IN" | "US";
  productType: string;
  mapping: BulkMapping[];
  attributes: Record<string, unknown>;
};
export type CopyJobRequest = {
  fields: ("title" | "bullets" | "description" | "keywords")[];
  rowIds: number[];
  budgetTokens: number;
  provider: string;
  approvalRequired: true;
};
export type BulkCopyJob = {
  id: string;
  request: CopyJobRequest;
  status:
    | "waiting_provider"
    | "queued"
    | "processing"
    | "review"
    | "cancelled"
    | "failed";
  batchSize: number;
  maxConcurrentBatches: number;
  retryLimit: number;
  completedRows: number[];
  inputTokens: number;
  outputTokens: number;
  costMinor: number | null;
  currency: string | null;
  error: string | null;
  approvedRows: number[];
};
export interface BulkCopyProvider {
  name: string;
  generate(input: {
    facts: ListingData;
    fields: CopyJobRequest["fields"];
    signal: AbortSignal;
    maxTokens: number;
  }): Promise<{
    suggestions: Partial<ListingData["attributes"]>;
    inputTokens: number;
    outputTokens: number;
    costMinor: number | null;
  }>;
}
