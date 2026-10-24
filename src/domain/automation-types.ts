import type { Currency } from "./types";
export type Mode =
  "Read only" | "Recommendations" | "Dry run" | "Manual approval" | "Automatic";
export type Scope = {
  kind: "All" | "SKU" | "ASIN" | "Group" | "Category";
  value: string;
};
export type CostModel = {
  reviewedRevision?: number;
  financial?: import("./repricer-financial").FinancialModel;
  productId: string;
  currency: Currency;
  feeBps: number;
  taxBps: number;
  taxTreatment?: "Percentage allocation" | "GST inclusive";
  fixedFee: number;
  shipping: number;
  packaging: number;
  returns: number;
  advertising: number;
  confirmedAt: string;
  source: "Seller estimate" | "Simulation";
};
export type RepricingRule = {
  currency?: Currency;
  id: string;
  name: string;
  enabled: boolean;
  priority: number;
  scope: Scope;
  strategy:
    | "Maximize profit"
    | "Maximize sales"
    | "Liquidation"
    | "Match lowest"
    | "Undercut lowest"
    | "Featured offer"
    | "Sales velocity";
  minFormula?: PriceFormula;
  maxFormula?: PriceFormula;
  increaseIntervalMinutes?: number;
  deadbandBps?: number;
  liquidationDate?: string;
  targetStock?: number;
  respectSellerCentral?: boolean;
  sameFulfillment?: boolean;
  minSellerRating?: number;
  minPrice: number;
  maxPrice: number;
  minProfit: number;
  marginBps: number;
  adjustment: number;
  maxMoveBps: number;
  cooldownMinutes: number;
  dailyLimit: number;
  staleMinutes: number;
  lookbackDays: number;
  lowVelocity: number;
  highVelocity: number;
  fulfillment: "Any" | "FBA" | "FBM";
  increaseWithoutCompetition: boolean;
  startHour: number;
  endHour: number;
};
export type PriceFormula = {
  kind: "Manual" | "ROI" | "Margin" | "COGS markup";
  value: number;
};
export type Observation = {
  binding?: import("./repricer-financial").ListingBinding;
  quality?: {
    coverage: "Complete" | "Lowest offers" | "Partial" | "Unknown";
    eligibility: "Eligible" | "Ineligible" | "Unknown";
    confidence: "Provider" | "Seller reviewed" | "Simulation";
    recoveryEvidence?: {
      verifiedAt: string;
      reference: string;
      noCompetition: boolean;
    };
  };
  id: string;
  productId: string;
  observedAt: string;
  source: "Simulation" | "Amazon";
  ownLanded: number;
  ownPrice?: number;
  ownFeatured: boolean | null;
  ownFulfillment?: "FBA" | "FBM" | "Easy Ship" | "FBM Prime";
  competitiveThreshold?: number;
  medianPrice90d?: number;
  suppressed?: boolean;
  pendingUpdate?: boolean;
  bsr?: number;
  bsrPrevious?: number;
  offers: {
    sellerId: string;
    price: number;
    shipping: number;
    fulfillment: "FBA" | "FBM";
    featured: boolean;
    condition: "New" | "Used";
    sellerRating?: number;
    eligible?: boolean;
    delivery?: string;
  }[];
};
export type Assignment = {
  productId: string;
  /** Missing on legacy enrollments; explicit false always excludes the listing. */
  enrolled?: boolean;
  enabled: boolean;
  ruleIds: string[];
  protected: boolean;
  minPrice?: number;
  maxPrice?: number;
  sellerCentralMin?: number;
  sellerCentralMax?: number;
  initialPrice?: number;
  baselineVelocity?: number;
};
export type ManagedCampaign = {
  id: string;
  name: string;
  productId: string;
  marketplace: string;
  currency: Currency;
  budget: number;
  state: "Paused" | "Active" | "Archived";
  type: "Sponsored Products";
  observedAt: string;
};
export type AdGroup = {
  id: string;
  campaignId: string;
  name: string;
  state: "Paused" | "Active";
  defaultBid: number;
};
export type Target = {
  id: string;
  campaignId: string;
  adGroupId: string;
  kind: "Keyword" | "Product" | "Negative keyword";
  text: string;
  match: "Exact" | "Phrase" | "Broad";
  bid: number;
  state: "Paused" | "Active";
  observedAt: string;
  stats: {
    spend: number;
    sales: number;
    clicks: number;
    impressions: number;
    orders: number;
    start: string;
    end: string;
  };
  source: "Simulation" | "Amazon";
};
export type SearchTerm = {
  id: string;
  campaignId: string;
  adGroupId: string;
  text: string;
  spend: number;
  sales: number;
  clicks: number;
  orders: number;
  start: string;
  end: string;
  source: "Simulation" | "Amazon";
};
export type PpcRule = {
  id: string;
  name: string;
  campaignId: string;
  enabled: boolean;
  priority: number;
  targetAcosBps: number;
  desiredMarginBps: number;
  minBid: number;
  maxBid: number;
  changeBps: number;
  minClicks: number;
  minOrders: number;
  minSpend: number;
  lookbackDays: number;
  cooldownMinutes: number;
  dailyLimit: number;
  staleMinutes: number;
  budgetStepBps: number;
};
export type AutomationControl = {
  currency: Currency;
  enabled: boolean;
  mode: Mode;
  emergencyStop: boolean;
  maxDailyChanges: number;
  maxBidChangeBps: number;
  maxBudgetChangeBps: number;
  maxDailyBudget: number;
  spendLimit: number;
  authorizedBy?: string;
  authorizedAt?: string;
};
export type Proposal = {
  decision?: {
    status: string;
    code: string;
    observationId?: string;
    observedAt?: string;
    coverage?: NonNullable<Observation["quality"]>["coverage"];
    strategy?: RepricingRule["strategy"];
    binding?: import("./repricer-financial").ListingBinding;
    modelRevision?: number;
    feeVersion?: string;
    verifiedAt?: string;
    validUntil?: string;
    minimum?: number;
    maximum?: number;
    limits?: { label: string; min?: number; max?: number }[];
    assumptions: string[];
    contribution?: ReturnType<
      typeof import("./repricer-financial").contribution
    >;
  };
  id: string;
  module: "repricer" | "ppc";
  entityId: string;
  campaignId?: string;
  ruleId: string;
  field: "price" | "bid" | "budget" | "state";
  before: number;
  after: number;
  floor?: number;
  profit?: number;
  reason: string;
  createdAt: string;
  revision: number;
  status:
    | "Recommended"
    | "Approved"
    | "Simulated"
    | "Applied (simulation)"
    | "Rejected";
  rejection?: string;
};
export type Execution = {
  id: string;
  proposalId?: string;
  ruleId?: string;
  ruleName?: string;
  module: "repricer" | "ppc";
  entityId: string;
  action: string;
  before?: number;
  after?: number;
  status:
    | "Recommended"
    | "Simulated"
    | "Applied (simulation)"
    | "Rejected"
    | "Stopped";
  reason: string;
  createdAt: string;
  actor: string;
};
export type Approval = {
  id: string;
  proposalId: string;
  actor: string;
  createdAt: string;
  before: number;
  after: number;
  revision: number;
};
export type AutomationState = {
  modelHistory?: CostModel[];
  revision: number;
  repricer: AutomationControl;
  ppc: AutomationControl;
  protections: Scope[];
  rules: RepricingRule[];
  assignments: Assignment[];
  models: CostModel[];
  observations: Observation[];
  campaigns: ManagedCampaign[];
  adGroups: AdGroup[];
  targets: Target[];
  searchTerms: SearchTerm[];
  ppcRules: PpcRule[];
  proposals: Proposal[];
  executions: Execution[];
  approvals: Approval[];
};
