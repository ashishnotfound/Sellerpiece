import type { Currency } from "./types";
export type Mode =
  "Read only" | "Recommendations" | "Dry run" | "Manual approval" | "Automatic";
export type Scope = {
  kind: "All" | "SKU" | "ASIN" | "Group" | "Category";
  value: string;
};
export type CostModel = {
  productId: string;
  currency: Currency;
  feeBps: number;
  taxBps: number;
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
    "Match lowest" | "Undercut lowest" | "Featured offer" | "Sales velocity";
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
export type Observation = {
  id: string;
  productId: string;
  observedAt: string;
  source: "Simulation" | "Amazon";
  ownLanded: number;
  ownPrice?: number;
  ownFeatured: boolean | null;
  offers: {
    sellerId: string;
    price: number;
    shipping: number;
    fulfillment: "FBA" | "FBM";
    featured: boolean;
    condition: "New" | "Used";
  }[];
};
export type Assignment = {
  productId: string;
  enabled: boolean;
  ruleIds: string[];
  protected: boolean;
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
