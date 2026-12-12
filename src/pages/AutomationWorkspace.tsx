import { lazy, Suspense, useState } from "react";
import {
  ArrowUpRight,
  Plus,
  Shield,
  Square,
  Play,
  Settings2,
} from "lucide-react";
import { useWorkspace } from "../context";
import { defaultAutomation } from "../domain/automation";
import { filteredProducts, analytics, money, percent } from "../domain/finance";
import {
  keywordSuggestions,
  ppcMetrics,
  estimatedAdContribution,
  formatRoas,
  sumAdMetrics,
} from "../domain/ppc";
import type {
  RepricingRule,
  PpcRule,
  ManagedCampaign,
  Proposal,
  CostModel,
} from "../domain/automation-types";
import {
  DataTable,
  ExportButton,
  exportCsv,
  Modal,
} from "../components/Shared";
import { RepricerProductSelector } from "../components/RepricerProductSelector";

import { RepricerProducts } from "../components/RepricerProducts";
import { AutomationHistory } from "../components/AutomationHistory";
import { useAutomationHistory } from "../useAutomationHistory";
import {
  LazyFinancialReview,
  LazyPricingEditor,
} from "../components/LazyFinancialReview";
import { RepricerDecisionExplanation } from "../components/RepricerDecisionExplanation";
import { DesignChoice } from "../ui/DesignChoice";
import "./operations.css";
import {
  AutomationForm,
  options,
  type FormField,
} from "../components/AutomationForm";
type Page = "Repricer" | "PPC Manager" | "PPC Automation";
const RecommendationJobs = lazy(() =>
  import("../components/RecommendationJobs").then((m) => ({
    default: m.RecommendationJobs,
  })),
);
const PpcPerformanceChart = lazy(() =>
  import("../components/PpcPerformanceChart").then((m) => ({
    default: m.PpcPerformanceChart,
  })),
);
export function AutomationWorkspace({
  page,
  embedded = false,
}: {
  page: Page;
  embedded?: boolean;
}) {
  const { workspace, filter, save, busy, stopping } = useWorkspace();
  const s = workspace.automation ?? defaultAutomation();
  const module = page === "Repricer" ? "repricer" : "ppc";
  const jobTabKey =
    "sellerpiece:jobs-tab:" +
    workspace.tenantId +
    ":" +
    workspace.automationV3?.actorId +
    ":" +
    page;
  const [tab, setTab] = useState(() => {
    try {
      return page === "Repricer" &&
        workspace.automationV3 &&
        sessionStorage.getItem(jobTabKey) === "Background jobs"
        ? "Background jobs"
        : "Overview";
    } catch {
      return "Overview";
    }
  });
  const [picker, setPicker] = useState<{
    mode: "assign" | "enroll";
    ruleId: string;
  } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [profileProducts, setProfileProducts] = useState<string[]>([]);
  const [pricingId, setPricingId] = useState<string | null>(null);
  const [financialId, setFinancialId] = useState<string | null>(null);
  const [pickerError, setPickerError] = useState("");
  const selectionScope =
    page === "Repricer"
      ? JSON.stringify([filter.currency, filter.marketplace, filter.search])
      : "";
  const [selection, setSelection] = useState<{ scope: string; ids: string[] }>({
    scope: selectionScope,
    ids: [],
  });
  const selected = selection.scope === selectionScope ? selection.ids : [];
  const setSelected = (ids: string[]) =>
    setSelection({
      scope: selectionScope,
      ids: page === "Repricer" ? ids.slice(0, 500) : ids,
    });
  const [status, setStatus] = useState("All");
  const [form, setForm] = useState<{
    title: string;
    fields: FormField[];
    submit: (v: Record<string, string | number | boolean>) => unknown;
  } | null>(null);
  const products = filteredProducts(workspace, filter),
    ids = new Set(products.map((p) => p.id));
  const now = new Date().toISOString();
  const action = (body: unknown, proposal?: Proposal) =>
    save("automation/actions", body, "POST", proposal);
  const approvalHistory = useAutomationHistory<Proposal>(
    !!workspace.automationV3 && tab === "Approvals",
    "proposals",
  );
  const visibleProposals =
    workspace.automationV3 && tab === "Approvals"
      ? [
          ...s.proposals,
          ...approvalHistory.rows.filter(
            (p) => !s.proposals.some((saved) => saved.id === p.id),
          ),
        ]
      : s.proposals;
  const current = s[module];
  const proposals = visibleProposals.filter(
    (p) =>
      p.module === module &&
      (module === "repricer"
        ? ids.has(p.entityId)
        : s.campaigns.some(
            (c) =>
              c.id === (p.campaignId ?? p.entityId) &&
              c.currency === filter.currency,
          )),
  );
  const logs = s.executions.filter((e) => e.module === module);
  const campaigns = s.campaigns.filter(
    (c) =>
      c.currency === filter.currency &&
      (filter.marketplace === "all" || c.marketplace === filter.marketplace) &&
      (!filter.search ||
        ids.has(c.productId) ||
        c.name.toLowerCase().includes(filter.search.toLowerCase())) &&
      (status === "All" || c.state === status),
  );
  const campaignIds = new Set(campaigns.map((c) => c.id));
  const targets = s.targets.filter((t) => campaignIds.has(t.campaignId));
  const campaignOptions = campaigns.map((c) => ({
    value: c.id,
    label: c.name,
  }));
  const productOptions = products.map((p) => ({
    value: p.id,
    label: p.sku + " · " + p.name,
  }));
  function controls() {
    setForm({
      title: `${page} safety controls`,
      fields: (
        [
          {
            key: "currency",
            label: "Spending-limit currency",
            kind: "select",
            value: current.currency,
            options: options(["INR", "USD"]),
          },
          {
            key: "enabled",
            label: "Enable this automation engine",
            kind: "check",
            value: current.enabled,
          },
          {
            key: "mode",
            label: "Execution mode",
            kind: "select",
            value: current.mode,
            options: options([
              "Read only",
              "Recommendations",
              "Dry run",
              "Manual approval",
              "Automatic",
            ]).map((o) => ({
              ...o,
              disabled: workspace.mode === "live" && o.value === "Automatic",
            })),
          },
          {
            key: "emergencyStop",
            label: "Keep emergency stop active",
            kind: "check",
            value: current.emergencyStop,
          },
          {
            key: "maxDailyChanges",
            label: "Maximum changes per UTC day",
            kind: "number",
            value: current.maxDailyChanges,
            min: 1,
            max: 1000,
          },
          {
            key: "maxBidChangeBps",
            label: "Maximum bid movement (%)",
            kind: "percent",
            value: current.maxBidChangeBps,
            max: 50,
          },
          {
            key: "maxBudgetChangeBps",
            label: "Maximum budget movement (%)",
            kind: "percent",
            value: current.maxBudgetChangeBps,
            max: 50,
          },
          {
            key: "maxDailyBudget",
            label: "Aggregate active daily budget cap",
            kind: "money",
            value: current.maxDailyBudget,
            min: 0.01,
          },
          {
            key: "spendLimit",
            label: "Daily imported-spend stop threshold",
            kind: "money",
            value: current.spendLimit,
            min: 0.01,
          },
          {
            key: "confirm",
            label:
              "I authorize these settings and any explicitly enabled automatic simulation",
            kind: "check",
          },
        ] satisfies FormField[]
      ).filter(
        (field) =>
          module !== "repricer" ||
          ![
            "currency",
            "maxBidChangeBps",
            "maxBudgetChangeBps",
            "maxDailyBudget",
            "spendLimit",
          ].includes(field.key),
      ),
      submit: (v) => {
        const { confirm, ...values } = v;
        const control = { ...current, ...values };
        delete control.authorizedBy;
        delete control.authorizedAt;
        return { type: "controls", module, control, confirm };
      },
    });
  }
  function ruleForm(existing?: RepricingRule) {
    setProfileProducts([]);
    const r: RepricingRule = existing ?? {
      id: crypto.randomUUID(),
      currency: filter.currency,
      name: "Profit protected competitive rule",
      enabled: true,
      priority: 10,
      scope: { kind: "All", value: "" },
      strategy: "Maximize profit",
      minPrice: 40000,
      maxPrice: 150000,
      minProfit: 5000,
      marginBps: 1000,
      adjustment: 100,
      maxMoveBps: 1000,
      cooldownMinutes: 60,
      dailyLimit: 5,
      staleMinutes: 60,
      lookbackDays: 14,
      lowVelocity: 1,
      highVelocity: 10,
      fulfillment: "Any",
      increaseWithoutCompetition: false,
      startHour: 0,
      endHour: 24,
      increaseIntervalMinutes: 60,
      deadbandBps: 1,
    };
    const fields: FormField[] = [
      { key: "name", label: "Profile name", value: r.name },
      {
        key: "enabled",
        label: "Profile enabled",
        kind: "check",
        value: r.enabled,
      },
      {
        key: "currency",
        label: "Profile currency",
        kind: "select",
        value: r.currency,
        options: options([r.currency ?? filter.currency]),
        hint: "Switch the currency filter before creating a profile in another currency.",
      },
      {
        key: "strategy",
        label: "Pricing strategy",
        kind: "select",
        value: r.strategy,
        options: options([
          "Maximize profit",
          "Maximize sales",
          "Liquidation",
          "Match lowest",
          "Undercut lowest",
          "Featured offer",
          "Sales velocity",
        ]).map((o) => ({
          ...o,
          label: ["Maximize profit", "Maximize sales", "Liquidation"].includes(
            o.value,
          )
            ? o.label
            : `${o.label} (legacy option)`,
        })),
      },
      {
        key: "scopeKind",
        label: "Profile scope",
        kind: "select",
        value: r.scope.kind,
        options: options(["All", "SKU", "ASIN", "Group", "Category"]),
      },
      {
        key: "scopeValue",
        label: "Scope value (use * for All)",
        value: r.scope.value || "*",
      },
      {
        key: "fulfillment",
        label: "Eligible fulfillment",
        kind: "select",
        value: r.fulfillment,
        options: options(["Any", "FBA", "FBM"]),
      },
    ];
    for (const [key, label] of [
      ["minPrice", "Minimum price"],
      ["maxPrice", "Maximum price"],
      ["minProfit", "Minimum unit profit"],
      ["adjustment", "Price adjustment step"],
    ])
      fields.push({
        key,
        label: `${label} (${filter.currency})`,
        kind: "money",
        value: r[key as "minPrice"],
      });
    for (const [key, label] of [
      ["marginBps", "Minimum unit margin (%)"],
      ["maxMoveBps", "Maximum price movement (%)"],
    ])
      fields.push({
        key,
        label,
        kind: "percent",
        value: r[key as "marginBps"],
      });
    for (const [key, label] of [
      ["priority", "Priority"],
      ["cooldownMinutes", "Cooldown (minutes)"],
      ["dailyLimit", "Daily change limit"],
      ["staleMinutes", "Maximum data age (minutes)"],
      ["lookbackDays", "Velocity lookback (days)"],
      ["lowVelocity", "Low units per day"],
      ["highVelocity", "High units per day"],
      ["startHour", "Start hour (UTC)"],
      ["endHour", "End hour (UTC)"],
    ])
      fields.push({ key, label, kind: "number", value: r[key as "priority"] });
    fields.push({
      key: "increaseWithoutCompetition",
      label: "Allow cautious increases with no competitor",
      kind: "check",
      value: r.increaseWithoutCompetition,
    });
    for (const side of ["min", "max"] as const) {
      const formula = r[`${side}Formula`];
      fields.push({
        key: `${side}FormulaKind`,
        label: `${side === "min" ? "Minimum" : "Maximum"} price formula`,
        kind: "select",
        value: formula?.kind ?? "Manual",
        options: options(["Manual", "ROI", "Margin", "COGS markup"]).map(
          (o) => ({
            ...o,
            label:
              o.value === "Manual"
                ? "Fixed price"
                : o.value === "COGS markup"
                  ? "COGS plus markup"
                  : `${o.label} formula`,
          }),
        ),
      });
      fields.push({
        key: `${side}FormulaValue`,
        label: `${side === "min" ? "Minimum" : "Maximum"} formula target (%)`,
        kind: "percent",
        value: formula?.value ?? 0,
        max: 1000,
        hint: "ROI uses net unit profit / COGS. Manual uses the fixed price above. Product overrides replace formulas; profit safeguards still apply.",
      });
    }
    fields.push(
      {
        key: "increaseIntervalMinutes",
        label: "Base upward-test interval (minutes)",
        kind: "number",
        value: r.increaseIntervalMinutes ?? 60,
        min: 1,
      },
      {
        key: "deadbandBps",
        label: "Price hold tolerance (%)",
        kind: "percent",
        value: r.deadbandBps ?? 1,
        max: 10,
      },
      {
        key: "liquidationDate",
        label: "Liquidation target date",
        kind: "date",
        value: r.liquidationDate ?? "",
        required: false,
        hint: "Required for Liquidation; interpreted in your seller time zone.",
      },
      {
        key: "targetStock",
        label: "Liquidation remaining-stock goal",
        kind: "number",
        value: r.targetStock ?? 0,
      },
      {
        key: "respectSellerCentral",
        label: "Respect configured Seller Central limits",
        kind: "check",
        value: r.respectSellerCentral !== false,
      },
      {
        key: "sameFulfillment",
        label: "Compete only with the same fulfillment channel",
        kind: "check",
        value: r.sameFulfillment ?? false,
      },
      {
        key: "minSellerRating",
        label: "Minimum competitor positive feedback (%)",
        kind: "number",
        value: r.minSellerRating ?? 0,
        max: 100,
        hint: "0 disables rating filtering. Missing ratings are excluded when a threshold is set.",
      },
    );
    const fieldHelp: Record<string, string> = {
      priority:
        "When multiple assigned profiles match, the highest priority wins; a specific SKU scope breaks a tie.",
      scopeKind:
        "Restrict eligibility to these exact listings. Scope never enrolls additional products.",
      scopeValue:
        "Use the exact SKU, ASIN, product group or category. All has no restriction.",
      adjustment:
        "Maximum normal price step in your profile currency, still capped by safe bounds.",
      maxMoveBps:
        "Maximum percentage movement from the current price in one change.",
      cooldownMinutes:
        "Wait this many minutes after a successful price change before changing again.",
      dailyLimit:
        "Maximum successful simulated changes for each listing per UTC day.",
      staleMinutes:
        "Pause when offer observations or cost assumptions exceed this age.",
      lookbackDays:
        "Measure shipped units over this many seller calendar days.",
      lowVelocity:
        "Lower sales pace used for cautious single-seller decisions.",
      highVelocity:
        "Higher sales pace required before a single-seller upward test.",
      startHour: "The start of the active daily window, in UTC.",
      endHour:
        "The exclusive end of the active daily window, in UTC; use an end before the start to cross midnight. 24 means midnight.",
      fulfillment:
        "Consider only eligible new-condition competitor offers from the chosen fulfillment channel.",
      increaseIntervalMinutes:
        "Wait at least this long between upward profit tests; the interval grows near the upper limit.",
      deadbandBps:
        "Hold when the proposed price differs by less than this percentage.",
      targetStock:
        "How many units may remain when the liquidation target date arrives.",
      marginBps:
        "Mandatory minimum net unit margin as a percentage of selling price.",
    };
    for (const field of fields) field.hint ??= fieldHelp[field.key];
    setForm({
      title: existing ? "Edit pricing profile" : "Create pricing profile",
      fields,
      submit: (v) => {
        const {
          scopeKind,
          scopeValue,
          minFormulaKind,
          minFormulaValue,
          maxFormulaKind,
          maxFormulaValue,
          liquidationDate,
          ...rest
        } = v;
        return {
          type: "rule",
          rule: {
            ...r,
            ...rest,
            minFormula: { kind: minFormulaKind, value: minFormulaValue },
            maxFormula: { kind: maxFormulaKind, value: maxFormulaValue },
            liquidationDate: liquidationDate || undefined,
            scope: {
              kind: scopeKind,
              value: scopeKind === "All" ? "" : scopeValue,
            },
          },
        };
      },
    });
  }
  function ppcRuleForm(existing?: PpcRule) {
    const r: PpcRule = existing ?? {
      id: crypto.randomUUID(),
      name: "Profit-first bid rule",
      campaignId: "",
      enabled: true,
      priority: 10,
      targetAcosBps: 2000,
      desiredMarginBps: 1000,
      minBid: 100,
      maxBid: 3000,
      changeBps: 1000,
      minClicks: 20,
      minOrders: 2,
      minSpend: 1000,
      lookbackDays: 14,
      cooldownMinutes: 60,
      dailyLimit: 5,
      staleMinutes: 60,
      budgetStepBps: 1000,
    };
    const fields: FormField[] = [
      { key: "name", label: "PPC rule name", value: r.name },
      {
        key: "campaignId",
        label: "Apply to campaign",
        kind: "select",
        value: r.campaignId,
        options: [
          { value: "", label: "All campaigns in configured currency" },
          ...campaignOptions,
        ],
      },
      {
        key: "enabled",
        label: "Rule enabled",
        kind: "check",
        value: r.enabled,
      },
    ];
    for (const [key, label] of [
      ["targetAcosBps", "Target ACOS (%)"],
      ["desiredMarginBps", "Desired contribution margin (%)"],
      ["changeBps", "Bid change step (%)"],
      ["budgetStepBps", "Budget recommendation step (%)"],
    ])
      fields.push({
        key,
        label,
        kind: "percent",
        value: r[key as "targetAcosBps"],
      });
    for (const [key, label] of [
      ["minBid", "Minimum bid"],
      ["maxBid", "Maximum bid"],
      ["minSpend", "Minimum spend threshold"],
    ])
      fields.push({
        key,
        label: `${label} (${filter.currency})`,
        kind: "money",
        value: r[key as "minBid"],
      });
    for (const [key, label] of [
      ["priority", "Priority"],
      ["minClicks", "Minimum clicks"],
      ["minOrders", "Minimum conversions"],
      ["lookbackDays", "Performance lookback (days)"],
      ["cooldownMinutes", "Cooldown (minutes)"],
      ["dailyLimit", "Daily changes per entity"],
      ["staleMinutes", "Maximum data age (minutes)"],
    ])
      fields.push({ key, label, kind: "number", value: r[key as "priority"] });
    setForm({
      title: existing ? "Edit PPC rule" : "Create PPC rule",
      fields,
      submit: (v) => ({ type: "ppcRule", rule: { ...r, ...v } }),
    });
  }
  function modelForm(productId: string) {
    if (module === "repricer") {
      setFinancialId(productId);
      return;
    }
    const model: CostModel = s.models.find(
      (m) => m.productId === productId,
    ) ?? {
      productId,
      currency: filter.currency,
      feeBps: 0,
      taxBps: 0,
      fixedFee: 0,
      shipping: 0,
      packaging: 0,
      returns: 0,
      advertising: 0,
      confirmedAt: "",
      source: "Seller estimate",
    };
    const fields: FormField[] = [
      {
        key: "taxTreatment",
        label: "Tax calculation",
        kind: "select",
        value: model.taxTreatment ?? "Percentage allocation",
        options: options(["Percentage allocation", "GST inclusive"]),
        hint: "GST inclusive extracts non-recoverable GST from the gross price. Use seller-specific tax inputs; input credits and settlements require reconciliation.",
      },
      {
        key: "feeBps",
        label: "Variable Amazon fees (%)",
        kind: "percent",
        value: model.feeBps,
      },
      {
        key: "taxBps",
        label: "Non-recoverable variable tax (%)",
        kind: "percent",
        value: model.taxBps,
      },
    ];
    for (const [key, label] of [
      ["fixedFee", "Fixed fulfillment fees"],
      ["shipping", "Shipping per unit"],
      ["packaging", "Packaging per unit"],
      ["returns", "Return-cost allowance per unit"],
      ["advertising", "Advertising allowance per unit"],
    ])
      fields.push({
        key,
        label: `${label} (${model.currency})`,
        kind: "money",
        value: model[key as "fixedFee"],
      });
    setForm({
      title: "Confirm unit-cost assumptions",
      fields,
      submit: (v) => ({
        type: "model",
        model: { productId, currency: model.currency, ...v },
      }),
    });
  }
  function assignment(enabled: boolean) {
    if (!selected.length) return;
    if (!enabled) {
      void action({ type: "pauseListings", productIds: selected });
      return;
    }
    setForm({
      title: enabled ? "Enable selected products" : "Disable selected products",
      fields: [
        {
          key: "ruleId",
          label: "Assigned pricing profile",
          kind: "select",
          value: s.rules[0]?.id,
          options: s.rules
            .filter((r) => (r.currency ?? "INR") === filter.currency)
            .map((r) => ({ value: r.id, label: r.name })),
        },
      ],
      submit: (v) => ({
        type: "assignment",
        productIds: selected,
        ruleIds: v.ruleId ? [v.ruleId] : [],
        enabled,
      }),
    });
  }
  function listingBounds(productId: string) {
    setPricingId(productId);
  }
  function openPicker(mode: "assign" | "enroll", ruleId = "") {
    setPicked([]);
    setPickerError("");
    setPicker({ mode, ruleId });
  }
  function protection(kind = "SKU", value = "") {
    setForm({
      title: "Protected listing controls",
      fields: [
        {
          key: "kind",
          label: "Protection scope",
          kind: "select",
          value: kind,
          options: options(["SKU", "ASIN", "Group", "Category"]),
        },
        { key: "value", label: "Exact SKU, ASIN, family or category", value },
        {
          key: "protected",
          label: "Keep protected (uncheck to explicitly remove)",
          kind: "check",
          value: true,
        },
      ],
      submit: (v) => ({
        type: "protection",
        scope: { kind: v.kind, value: v.value },
        protected: v.protected,
      }),
    });
  }
  function campaignForm(existing?: ManagedCampaign) {
    setForm({
      title: existing
        ? "Edit simulated campaign"
        : "Create paused simulated campaign",
      fields: [
        { key: "name", label: "Campaign name", value: existing?.name },
        {
          key: "productId",
          label: "Advertised product",
          kind: "select",
          value: existing?.productId ?? productOptions[0]?.value,
          options: productOptions,
        },
        {
          key: "budget",
          label: `Daily budget (${filter.currency})`,
          kind: "money",
          value: existing?.budget ?? 5000,
          min: 0.01,
        },
      ],
      submit: (v) => ({
        type: "campaign",
        campaign: { ...(existing ? { id: existing.id } : {}), ...v },
      }),
    });
  }
  function groupForm() {
    setForm({
      title: "Create paused ad group",
      fields: [
        {
          key: "campaignId",
          label: "Campaign",
          kind: "select",
          value: campaignOptions[0]?.value,
          options: campaignOptions,
        },
        { key: "name", label: "Ad group name" },
        {
          key: "defaultBid",
          label: "Default bid",
          kind: "money",
          value: 1000,
          min: 0.01,
        },
      ],
      submit: (v) => ({ type: "adGroup", group: v }),
    });
  }
  function targetForm(
    text = "",
    kind = "Keyword",
    campaignId?: string,
    groupId?: string,
  ) {
    const groups = s.adGroups.filter((g) => campaignIds.has(g.campaignId));
    setForm({
      title: "Create paused target",
      fields: [
        {
          key: "campaignId",
          label: "Campaign",
          kind: "select",
          value: campaignId ?? campaignOptions[0]?.value,
          options: campaignOptions,
        },
        {
          key: "adGroupId",
          label: "Ad group (must belong to campaign)",
          kind: "select",
          value: groupId ?? groups[0]?.id,
          options: groups.map((g) => ({
            value: g.id,
            label:
              g.name +
              " · " +
              (s.campaigns.find((c) => c.id === g.campaignId)?.name ?? ""),
          })),
        },
        {
          key: "kind",
          label: "Target kind",
          kind: "select",
          value: kind,
          options: options(["Keyword", "Product", "Negative keyword"]),
        },
        { key: "text", label: "Keyword or target ASIN", value: text },
        {
          key: "match",
          label: "Match type",
          kind: "select",
          value: "Exact",
          options: options(["Exact", "Phrase", "Broad"]),
        },
        {
          key: "bid",
          label: "Bid (zero for negative keywords)",
          kind: "money",
          value: kind === "Negative keyword" ? 0 : 1000,
        },
      ],
      submit: (v) => ({ type: "target", target: v }),
    });
  }
  function bidForm(entityId: string, bid: number) {
    setForm({
      title: "Request bid adjustment",
      fields: [
        {
          key: "value",
          label: "Proposed bid",
          kind: "money",
          value: bid,
          min: 0.01,
        },
      ],
      submit: (v) => ({
        type: "manualChange",
        entityId,
        field: "bid",
        value: v.value,
      }),
    });
  }
  const tabs =
    page === "Repricer"
      ? [
          "Overview",
          "Products",
          "Rules",
          "History",
          "Settings",
          "Approvals",
          ...(workspace.automationV3 ? ["Background jobs"] : []),
        ]
      : page === "PPC Manager"
        ? [
            "Overview",
            "Ad groups",
            "Targets",
            "Search terms",
            "Approvals",
            "History",
          ]
        : ["Overview", "Rules", "Approvals", "History"];
  const data = campaigns.map((c) => {
    const days =
      workspace.campaigns
        .find((x) => x.id === c.id)
        ?.daily.filter((d) => d.date >= filter.start && d.date <= filter.end) ??
      [];
    const totals = sumAdMetrics(days);
    return {
      ...c,
      recorded: days.length > 0,
      ...totals,
      ...ppcMetrics(totals),
      contribution: estimatedAdContribution(
        { ...workspace, automation: s },
        c.id,
        totals.sales,
        totals.spend,
        now,
      ),
    };
  });
  const totals = sumAdMetrics(data),
    spend = totals.spend,
    sales = totals.sales,
    totalSales = analytics(workspace, filter).netSales;
  const recordedPerformance = data.some((campaign) => campaign.recorded);
  function proposalActions(p: Proposal) {
    return p.status === "Recommended" ? (
      <div className="actions">
        <button
          className="text-button"
          disabled={
            busy ||
            p.revision !== s.revision ||
            current.mode !== "Manual approval"
          }
          onClick={() =>
            action({ type: "approve", proposalIds: [p.id], confirm: true }, p)
          }
        >
          Approve & apply simulation
        </button>
        <button
          className="text-button"
          disabled={busy}
          onClick={() => action({ type: "reject", proposalId: p.id }, p)}
        >
          Reject
        </button>
        {p.revision !== s.revision && <small>Stale; run again</small>}
      </div>
    ) : (
      <span>{p.rejection ?? p.status}</span>
    );
  }
  const reviewCount = proposals.filter(
    (proposal) =>
      proposal.status === "Recommended" && proposal.revision === s.revision,
  ).length;
  const operatingState = current.emergencyStop
    ? "Emergency stop active"
    : current.enabled
      ? current.mode
      : "Automation off";
  const enrollControl =
    page === "Repricer" ? (
      <button className="button primary" onClick={() => openPicker("enroll")}>
        Add Products to Repricer
      </button>
    ) : null;
  const workspaceControls = (
    <>
      {workspace.mode === "fixture" && (
        <button
          className="button"
          disabled={busy}
          onClick={() => action({ type: "seedSimulation" })}
        >
          Refresh simulation observations & assumptions
        </button>
      )}
      <button
        className="button primary"
        disabled={
          busy ||
          !current.enabled ||
          current.emergencyStop ||
          (module === "repricer" &&
            (!selected.length || current.mode === "Read only"))
        }
        title={
          module === "repricer" && !selected.length
            ? "Select products to preview or run repricing"
            : undefined
        }
        onClick={() =>
          action({
            type: "run",
            module,
            ...(module === "repricer"
              ? {
                  productIds: selected,
                }
              : {}),
          })
        }
      >
        <Play size={14} />
        Run {module === "repricer" ? "repricer" : "PPC recommendations"}
      </button>
    </>
  );
  const safetyControls = (
    <>
      <button className="button" onClick={controls}>
        <Settings2 size={14} />
        Safety controls
      </button>
      <button
        className="button danger"
        disabled={workspace.automationV3?.actorId ? stopping : busy}
        onClick={() => action({ type: "stop" })}
      >
        <Square size={14} />
        Emergency stop all
      </button>
    </>
  );
  return (
    <>
      {embedded && (
        <section
          className="panel sp-operation-overview"
          aria-label={`${page} operating status`}
        >
          <div className="sp-operation-intro">
            <p>
              {page === "Repricer" ? "Pricing controls" : "Campaign controls"}
            </p>
            <h2>{operatingState}</h2>
            <button type="button" className="text-button" onClick={controls}>
              Review safety settings <ArrowUpRight size={13} />
            </button>
          </div>
          <div className="sp-operation-summary">
            <button type="button" onClick={() => setTab("Approvals")}>
              <span>
                Current recommendations <ArrowUpRight size={13} />
              </span>
              <strong>{reviewCount.toLocaleString()}</strong>
              <small>
                {workspace.automationV3
                  ? "In loaded records and active filters"
                  : "Matching active filters"}
              </small>
            </button>
            <button type="button" onClick={() => setTab("History")}>
              <span>
                Loaded execution records <ArrowUpRight size={13} />
              </span>
              <strong>{logs.length.toLocaleString()}</strong>
              <small>Open execution history</small>
            </button>
          </div>
        </section>
      )}
      <p className="data-caption">
        {workspace.mode === "fixture"
          ? "SIMULATION · no Amazon prices, campaigns or spend are changed"
          : "Live financial records · provider writes are unavailable until authorized validation"}
        .{" "}
        {!embedded && `${current.enabled ? current.mode : "Automation OFF"}. `}
        Fee/cost allowances are estimates; Featured Offer ownership is never
        guaranteed.
      </p>
      <div
        className="automation-toolbar"
        data-embedded-actions={embedded || undefined}
      >
        {embedded ? (
          <>
            <div
              className="sp-operation-actions"
              role="group"
              aria-label="Workspace actions"
            >
              {enrollControl}
              {workspaceControls}
            </div>
            <div
              className="sp-operation-actions sp-operation-safety"
              role="group"
              aria-label="Safety actions"
            >
              {safetyControls}
            </div>
          </>
        ) : (
          <>
            {enrollControl}
            {safetyControls}
            {workspaceControls}
          </>
        )}
      </div>
      {page !== "Repricer" &&
        (embedded ? (
          tab === "Overview" && (
            <section
              className="sp-ppc-performance"
              aria-label="PPC performance summary"
            >
              <div className="sp-paid-headline">
                <div>
                  <h2>Recorded campaign performance</h2>
                  <p>
                    {recordedPerformance
                      ? "Attributed campaign activity in the selected period."
                      : "No reporting days for these campaigns in the selected period."}
                  </p>
                </div>
                <a className="button" href="#Advertising">
                  Investigate attribution
                </a>
              </div>
              <div className="metric-cards sp-paid-metrics">
                {[
                  [
                    "Ad spend",
                    recordedPerformance ? money(spend, filter.currency) : "—",
                  ],
                  [
                    "Attributed sales",
                    recordedPerformance ? money(sales, filter.currency) : "—",
                  ],
                  ["ROAS", formatRoas(spend ? sales / spend : null)],
                  ["ACOS", percent(sales ? (spend / sales) * 100 : null)],
                  [
                    "TACOS",
                    percent(
                      recordedPerformance && totalSales
                        ? (spend / totalSales) * 100
                        : null,
                    ),
                  ],
                ].map(([label, value]) => (
                  <section key={label}>
                    <span>{label}</span>
                    <strong>{value}</strong>
                  </section>
                ))}
              </div>
            </section>
          )
        ) : (
          <div className="metric-cards">
            {[
              ["Ad spend", money(spend, filter.currency)],
              ["Attributed sales", money(sales, filter.currency)],
              ["ACOS", percent(sales ? (spend / sales) * 100 : null)],
              [
                "TACOS",
                percent(totalSales ? (spend / totalSales) * 100 : null),
              ],
            ].map(([label, value]) => (
              <section key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </section>
            ))}
          </div>
        ))}
      <nav className="subtabs" aria-label={`${page} views`}>
        {tabs.map((t) => (
          <button
            key={t}
            className={tab === t ? "active" : ""}
            aria-pressed={tab === t}
            onClick={() => {
              setTab(t);
              try {
                if (t === "Background jobs")
                  sessionStorage.setItem(jobTabKey, t);
                else sessionStorage.removeItem(jobTabKey);
              } catch {
                /* Navigation still works without browser storage. */
              }
            }}
          >
            {page === "Repricer" && t === "Rules" ? "Profiles" : t}
          </button>
        ))}
      </nav>
      {page === "PPC Manager" && tab === "Overview" && campaigns.length > 0 && (
        <section className="panel">
          <div className="panel-heading">
            <h2>Advertising performance</h2>
            <span>
              {totals.impressions.toLocaleString()} impressions ·{" "}
              {totals.clicks.toLocaleString()} clicks ·{" "}
              {totals.orders.toLocaleString()} attributed orders
            </span>
          </div>
          <Suspense fallback={<p role="status">Loading advertising chart…</p>}>
            <PpcPerformanceChart
              campaigns={workspace.campaigns.filter((c) =>
                campaignIds.has(c.id),
              )}
              filter={filter}
            />
          </Suspense>
        </section>
      )}
      <section className={embedded ? "panel sp-operation-detail" : "panel"}>
        <div className="panel-heading">
          <h2>
            {page} · {page === "Repricer" && tab === "Rules" ? "Profiles" : tab}
          </h2>
          <div className="actions">
            {tab === "Approvals" && current.mode === "Manual approval" && (
              <button
                className="button primary"
                disabled={
                  busy ||
                  !proposals.some(
                    (p) =>
                      p.status === "Recommended" && p.revision === s.revision,
                  )
                }
                onClick={() =>
                  action({
                    type: "approve",
                    proposalIds: proposals
                      .filter(
                        (p) =>
                          p.status === "Recommended" &&
                          p.revision === s.revision,
                      )
                      .slice(0, 100)
                      .map((p) => p.id),
                    confirm: true,
                  })
                }
              >
                Approve current batch (simulation)
              </button>
            )}
            {page === "PPC Manager" && tab === "Overview" && (
              <>
                <button
                  className="button"
                  disabled={
                    busy || !selected.length || workspace.mode === "live"
                  }
                  onClick={() =>
                    action({
                      type: "bulkChange",
                      entityIds: selected,
                      field: "state",
                      value: 0,
                    })
                  }
                >
                  Bulk pause
                </button>
                <button
                  className="button"
                  disabled={
                    busy || !selected.length || workspace.mode === "live"
                  }
                  onClick={() =>
                    action({
                      type: "bulkChange",
                      entityIds: selected,
                      field: "state",
                      value: 1,
                    })
                  }
                >
                  Request bulk activation
                </button>
              </>
            )}
            {tab === "Rules" && (
              <button
                className="button primary"
                onClick={() =>
                  page === "Repricer" ? ruleForm() : ppcRuleForm()
                }
              >
                <Plus size={14} />
                {page === "Repricer" ? "Create profile" : "Create rule"}
              </button>
            )}
            {page === "Repricer" &&
              (tab === "Overview" || tab === "Products") && (
                <>
                  <button
                    className="button"
                    disabled={busy || !selected.length || !s.rules.length}
                    onClick={() => assignment(true)}
                  >
                    Bulk enable
                  </button>
                  <button
                    className="button"
                    disabled={busy || !selected.length}
                    onClick={() => assignment(false)}
                  >
                    Bulk disable
                  </button>
                  <button className="button" onClick={() => protection()}>
                    <Shield size={14} />
                    Protect listings
                  </button>
                  <button
                    className="button"
                    disabled={busy || !selected.length}
                    onClick={() =>
                      action({
                        type: "assignment",
                        productIds: selected,
                        ruleIds: [],
                        enabled: false,
                        enrolled: false,
                      })
                    }
                  >
                    Unassign selected
                  </button>
                </>
              )}
            {page === "PPC Manager" && tab === "Overview" && (
              <button className="button primary" onClick={() => campaignForm()}>
                Create paused campaign
              </button>
            )}
            {tab === "Ad groups" && (
              <button
                className="button primary"
                disabled={!campaigns.length}
                onClick={groupForm}
              >
                Create ad group
              </button>
            )}
            {tab === "Targets" && (
              <button
                className="button primary"
                disabled={!s.adGroups.length}
                onClick={() => targetForm()}
              >
                Create target
              </button>
            )}
            <ExportButton
              onClick={() =>
                exportCsv(
                  "automation-" + module,
                  [
                    "Date",
                    "Entity",
                    "Action",
                    "Before (minor units)",
                    "After (minor units)",
                    "Status",
                    "Reason",
                    "Actor",
                  ],
                  logs.map((e) => [
                    e.createdAt,
                    e.entityId,
                    e.action,
                    e.before ?? null,
                    e.after ?? null,
                    e.status,
                    e.reason,
                    e.actor,
                  ]),
                )
              }
            />
          </div>
        </div>
        {page === "Repricer" && tab === "Settings" ? (
          <div className="repricer-settings">
            <h3>Automation and safety</h3>
            <p>
              Engine: {current.enabled ? current.mode : "Off"} · Emergency stop:{" "}
              {current.emergencyStop ? "active" : "inactive"} · Maximum{" "}
              {current.maxDailyChanges} changes per UTC day.
            </p>
            <button className="button" onClick={controls}>
              Configure automation and safety
            </button>
            <button className="button" onClick={() => protection()}>
              Manage protected listings
            </button>
            <h3>Amazon integration</h3>
            <p>
              {workspace.mode === "fixture"
                ? "Simulation workspace. Offer observations are explicitly generated fixture data."
                : "Authorized offer reads are available from each product. Amazon pricing updates remain disabled."}
            </p>
            <p>
              Live Amazon pricing writes are disabled. Seller time zone:{" "}
              {workspace.preferences.timezone}. Missing source data pauses
              recommendations.
            </p>
            <a className="button" href="#Settings">
              Manage Amazon connections
            </a>
            <p>
              Open the Connections section in application Settings to manage
              authorized accounts.
            </p>
          </div>
        ) : tab === "Background jobs" ? (
          <Suspense fallback={<p role="status">Loading jobs…</p>}>
            <RecommendationJobs
              key={workspace.tenantId + workspace.automationV3?.actorId}
              selected={selected}
            />
          </Suspense>
        ) : tab === "Approvals" ? (
          <>
            {approvalHistory.busy && (
              <p role="status">Loading recommendations…</p>
            )}
            {approvalHistory.error && (
              <p role="alert">
                {approvalHistory.error}
                <button onClick={approvalHistory.retry}>
                  Retry recommendations
                </button>
              </p>
            )}
            {approvalHistory.cursor && (
              <button
                disabled={approvalHistory.busy}
                onClick={() => void approvalHistory.more()}
              >
                Load older recommendations
              </button>
            )}
            <p
              className={
                embedded ? "panel-note sp-approval-context" : "panel-note"
              }
            >
              Approvals are bound to the current configuration revision and
              expire after 15 minutes. Any intervening configuration or
              execution change requires regeneration. No live provider mutation
              is submitted.
            </p>
            <DataTable
              rows={[...proposals].reverse()}
              rowKey={(p) => p.id}
              ariaLabel="Recommendation approval queue"
              stacked={embedded}
              columns={[
                {
                  key: "entity",
                  label: "Entity",
                  render: (p) =>
                    workspace.products.find((x) => x.id === p.entityId)?.sku ??
                    s.targets.find((t) => t.id === p.entityId)?.text ??
                    s.campaigns.find((c) => c.id === p.entityId)?.name ??
                    p.entityId,
                },
                { key: "field", label: "Change", render: (p) => p.field },
                {
                  key: "before",
                  label: "Before",
                  render: (p) =>
                    p.field === "state"
                      ? p.before
                        ? "Active"
                        : "Paused"
                      : money(p.before, filter.currency),
                },
                {
                  key: "after",
                  label: "Proposed",
                  render: (p) =>
                    p.field === "state"
                      ? p.after
                        ? "Active"
                        : "Paused"
                      : money(p.after, filter.currency),
                },
                {
                  key: "status",
                  label: "Review state",
                  render: (p) => (
                    <span
                      className="sp-review-state"
                      data-review-state={p.status}
                    >
                      {p.status}
                    </span>
                  ),
                },
                {
                  key: "reason",
                  label: "Explanation",
                  render: (p) =>
                    p.module === "repricer" ? (
                      <details>
                        <summary>{p.decision?.status ?? p.reason}</summary>
                        <RepricerDecisionExplanation
                          decision={p}
                          currency={
                            workspace.products.find((x) => x.id === p.entityId)
                              ?.currency ?? filter.currency
                          }
                          approvalRequired={current.mode === "Manual approval"}
                        />
                      </details>
                    ) : (
                      p.reason
                    ),
                },
                { key: "action", label: "Actions", render: proposalActions },
              ]}
            />
          </>
        ) : tab === "History" && workspace.automationV3 ? (
          <AutomationHistory />
        ) : tab === "History" ? (
          <DataTable
            rows={[...logs].reverse()}
            rowKey={(e) => e.id}
            columns={[
              {
                key: "date",
                label: "Time",
                render: (e) =>
                  page === "Repricer"
                    ? new Date(e.createdAt).toLocaleString("en-IN", {
                        timeZone: workspace.preferences.timezone,
                      })
                    : e.createdAt,
              },
              { key: "entity", label: "Entity", render: (e) => e.entityId },
              { key: "action", label: "Action", render: (e) => e.action },
              ...(page === "Repricer"
                ? [
                    {
                      key: "oldPrice",
                      label: "Old price",
                      render: (e: (typeof logs)[number]) =>
                        e.before === undefined
                          ? "—"
                          : money(e.before, filter.currency),
                    },
                    {
                      key: "newPrice",
                      label: "New price",
                      render: (e: (typeof logs)[number]) =>
                        e.after === undefined
                          ? "—"
                          : money(e.after, filter.currency),
                    },
                    {
                      key: "profile",
                      label: "Profile",
                      render: (e: (typeof logs)[number]) =>
                        e.ruleName ?? e.ruleId ?? "—",
                    },
                  ]
                : []),
              { key: "status", label: "Status", render: (e) => e.status },
              {
                key: "reason",
                label: "Reason / error",
                render: (e) => e.reason,
              },
              { key: "actor", label: "Actor", render: (e) => e.actor },
              {
                key: "rollback",
                label: "Recovery",
                render: (e) =>
                  e.status === "Applied (simulation)" &&
                  e.before !== undefined ? (
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() =>
                        action({ type: "rollback", executionId: e.id })
                      }
                    >
                      Request safe rollback
                    </button>
                  ) : (
                    "—"
                  ),
              },
            ]}
          />
        ) : tab === "Rules" ? (
          page === "Repricer" ? (
            <DataTable
              rows={s.rules.filter(
                (r) => (r.currency ?? "INR") === filter.currency,
              )}
              rowKey={(r) => r.id}
              columns={[
                {
                  key: "name",
                  label: "Profile",
                  render: (r) => (
                    <button className="row-link" onClick={() => ruleForm(r)}>
                      {r.name}
                    </button>
                  ),
                },
                {
                  key: "strategy",
                  label: "Strategy",
                  render: (r) => r.strategy,
                },
                {
                  key: "priority",
                  label: "Priority",
                  value: (r) => r.priority,
                  render: (r) => r.priority,
                },
                {
                  key: "scope",
                  label: "Scope",
                  render: (r) => `${r.scope.kind} ${r.scope.value}`,
                },
                {
                  key: "minimumRule",
                  label: "Minimum price rule",
                  render: (r) =>
                    r.minFormula && r.minFormula.kind !== "Manual"
                      ? `${r.minFormula.kind} ${r.minFormula.value / 100}%`
                      : money(r.minPrice, r.currency ?? "INR"),
                },
                {
                  key: "maximumRule",
                  label: "Maximum price rule",
                  render: (r) =>
                    r.maxFormula && r.maxFormula.kind !== "Manual"
                      ? `${r.maxFormula.kind} ${r.maxFormula.value / 100}%`
                      : money(r.maxPrice, r.currency ?? "INR"),
                },
                {
                  key: "status",
                  label: "Status",
                  render: (r) =>
                    r.enabled ? "Active profile" : "Paused profile",
                },
                {
                  key: "profitProtection",
                  label: "Minimum profit",
                  render: (r) => money(r.minProfit, r.currency ?? "INR"),
                },
                {
                  key: "assigned",
                  label: "Assigned / enrolled",
                  render: (r) => {
                    const assigned = s.assignments.filter((a) =>
                      a.ruleIds.includes(r.id),
                    );
                    return `${assigned.length} assigned / ${assigned.filter((a) => a.enrolled ?? Boolean(a.ruleIds.length)).length} enrolled`;
                  },
                },
                {
                  key: "management",
                  label: "Manage",
                  render: (r) => (
                    <div className="actions repricer-profile-actions">
                      <button
                        className="text-button"
                        onClick={() => ruleForm(r)}
                      >
                        Edit
                      </button>
                      <button
                        className="text-button"
                        onClick={() => openPicker("assign", r.id)}
                      >
                        Assign Products
                      </button>
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() =>
                          action({
                            type: "rule",
                            rule: {
                              ...r,
                              currency: r.currency ?? "INR",
                              enabled: !r.enabled,
                            },
                          })
                        }
                      >
                        {r.enabled ? "Pause" : "Resume profile"}
                      </button>
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() =>
                          action({ type: "duplicateRule", ruleId: r.id })
                        }
                      >
                        Duplicate
                      </button>
                      <button
                        className="text-button"
                        disabled={
                          busy ||
                          s.assignments.some((a) => a.ruleIds.includes(r.id)) ||
                          s.proposals.some(
                            (p) =>
                              p.ruleId === r.id && p.status === "Recommended",
                          )
                        }
                        title="Unassign products and reject pending proposals before deletion"
                        onClick={() =>
                          setForm({
                            title: `Delete profile · ${r.name}`,
                            fields: [
                              {
                                key: "confirm",
                                label:
                                  "Delete this unused profile; keep its audit history",
                                kind: "check",
                              },
                            ],
                            submit: (v) => ({
                              type: "deleteRule",
                              ruleId: r.id,
                              confirm: v.confirm,
                            }),
                          })
                        }
                      >
                        Delete
                      </button>
                    </div>
                  ),
                },
              ]}
            />
          ) : (
            <DataTable
              rows={s.ppcRules}
              rowKey={(r) => r.id}
              columns={[
                {
                  key: "name",
                  label: "Rule",
                  render: (r) => (
                    <button className="row-link" onClick={() => ppcRuleForm(r)}>
                      {r.name}
                    </button>
                  ),
                },
                {
                  key: "campaign",
                  label: "Campaign",
                  render: (r) =>
                    s.campaigns.find((c) => c.id === r.campaignId)?.name ??
                    "All",
                },
                {
                  key: "acos",
                  label: "Target ACOS",
                  render: (r) => `${r.targetAcosBps / 100}%`,
                },
                {
                  key: "limits",
                  label: "Bid boundaries",
                  render: (r) =>
                    `${money(r.minBid, current.currency)} – ${money(r.maxBid, current.currency)}`,
                },
                {
                  key: "threshold",
                  label: "Minimum evidence",
                  render: (r) =>
                    `${r.minClicks} clicks / ${r.minOrders} orders`,
                },
                {
                  key: "status",
                  label: "Status",
                  render: (r) => (r.enabled ? "Enabled" : "Disabled"),
                },
              ]}
            />
          )
        ) : page === "Repricer" ? (
          <RepricerProducts
            compact={tab === "Products"}
            workspace={workspace}
            products={
              tab === "Products"
                ? products.filter((p) => {
                    const a = s.assignments.find((a) => a.productId === p.id);
                    return a?.enrolled ?? Boolean(a?.ruleIds.length);
                  })
                : products
            }
            filter={filter}
            selected={selected}
            onSelect={setSelected}
            onModel={modelForm}
            onProtect={(sku) => protection("SKU", sku)}
            onBounds={listingBounds}
            busy={busy}
            onEnrollment={(id, operation) => {
              const a = s.assignments.find((a) => a.productId === id);
              if (operation === "pause")
                void action({ type: "pauseListings", productIds: [id] });
              else if (operation === "remove")
                setForm({
                  title: "Remove listing from repricer",
                  fields: [
                    {
                      key: "confirm",
                      label:
                        "Remove enrollment and keep pricing configuration and history",
                      kind: "check",
                      required: true,
                    },
                  ],
                  submit: () => ({
                    type: "assignment",
                    productIds: [id],
                    ruleIds: a?.ruleIds ?? [],
                    enabled: false,
                    enrolled: false,
                  }),
                });
              else
                void action({
                  type: "assignment",
                  productIds: [id],
                  ruleIds: a?.ruleIds ?? [],
                  enabled: true,
                  enrolled: true,
                });
            }}
            onReadOffers={(productId) => {
              void save("automation/offers", { productId });
            }}
          />
        ) : tab === "Ad groups" ? (
          <DataTable
            rows={s.adGroups.filter((g) => campaignIds.has(g.campaignId))}
            rowKey={(g) => g.id}
            columns={[
              { key: "name", label: "Ad group", render: (g) => g.name },
              {
                key: "campaign",
                label: "Campaign",
                render: (g) =>
                  s.campaigns.find((c) => c.id === g.campaignId)?.name,
              },
              {
                key: "bid",
                label: "Default bid",
                render: (g) => money(g.defaultBid, filter.currency),
              },
              { key: "state", label: "State", render: (g) => g.state },
            ]}
          />
        ) : tab === "Targets" ? (
          <DataTable
            rows={targets}
            rowKey={(t) => t.id}
            columns={[
              {
                key: "text",
                label: "Target",
                value: (t) => t.text,
                render: (t) => (
                  <>
                    {t.text}
                    <small>
                      {t.kind} · {t.match} · {t.source}
                    </small>
                  </>
                ),
              },
              {
                key: "bid",
                label: "Bid",
                numeric: true,
                value: (t) => t.bid,
                render: (t) => money(t.bid, filter.currency),
              },
              {
                key: "spend",
                label: "Spend",
                render: (t) => money(t.stats.spend, filter.currency),
              },
              { key: "orders", label: "Orders", render: (t) => t.stats.orders },
              {
                key: "acos",
                label: "ACOS",
                render: (t) => percent(ppcMetrics(t.stats).acos),
              },
              { key: "state", label: "State", render: (t) => t.state },
              {
                key: "actions",
                label: "Actions",
                render: (t) => (
                  <div className="actions">
                    <button
                      className="text-button"
                      onClick={() => bidForm(t.id, t.bid)}
                      disabled={t.kind === "Negative keyword"}
                    >
                      Adjust bid
                    </button>
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() =>
                        action({
                          type: "manualChange",
                          entityId: t.id,
                          field: "state",
                          value: t.state === "Active" ? 0 : 1,
                        })
                      }
                    >
                      {t.state === "Active" ? "Pause" : "Request activation"}
                    </button>
                  </div>
                ),
              },
            ]}
          />
        ) : tab === "Search terms" ? (
          <>
            <p className="panel-note">
              Suggestions require review. Negative/positive targets are created
              paused and do not launch ads. Performance windows and source are
              shown.
            </p>
            <DataTable
              rows={keywordSuggestions({ ...workspace, automation: s }).filter(
                (t) => campaignIds.has(t.campaignId),
              )}
              rowKey={(t) => t.id}
              columns={[
                {
                  key: "text",
                  label: "Search term",
                  render: (t) => (
                    <>
                      {t.text}
                      <small>
                        {t.start} – {t.end} · {t.source}
                      </small>
                    </>
                  ),
                },
                {
                  key: "spend",
                  label: "Spend",
                  render: (t) => money(t.spend, filter.currency),
                },
                { key: "orders", label: "Orders", render: (t) => t.orders },
                {
                  key: "suggestion",
                  label: "Recommendation",
                  render: (t) => t.action,
                },
                { key: "reason", label: "Evidence", render: (t) => t.reason },
                {
                  key: "action",
                  label: "Action",
                  render: (t) =>
                    t.action.startsWith("Consider") ? (
                      <button
                        className="text-button"
                        onClick={() =>
                          targetForm(
                            t.text,
                            t.action.includes("negative")
                              ? "Negative keyword"
                              : "Keyword",
                            t.campaignId,
                            t.adGroupId,
                          )
                        }
                      >
                        Review target
                      </button>
                    ) : (
                      "—"
                    ),
                },
              ]}
            />
          </>
        ) : (
          <>
            <p className="panel-note">
              Sponsored Products simulation management. Sponsored
              Brands/Display, placements and live search-term import are not yet
              available. Campaign performance comes from the existing reporting
              dataset; changes do not fabricate future results. Organic sales
              cannot be inferred by subtracting ad attribution across different
              reporting windows.
            </p>
            <div className="local-filters">
              {embedded ? (
                <DesignChoice
                  label="Campaign state"
                  value={status}
                  options={options(["All", "Paused", "Active", "Archived"])}
                  onChange={setStatus}
                />
              ) : (
                <label>
                  Campaign state{" "}
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    {["All", "Paused", "Active", "Archived"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              )}
              {page === "PPC Automation" && (
                <button className="button" onClick={() => ppcRuleForm()}>
                  Create PPC rule
                </button>
              )}
            </div>
            <DataTable
              rows={data}
              rowKey={(c) => c.id}
              defaultSort="spend"
              stacked={embedded}
              columns={[
                {
                  key: "select",
                  label: "Select",
                  render: (c) => (
                    <input
                      type="checkbox"
                      aria-label={`Select campaign ${c.name}`}
                      checked={selected.includes(c.id)}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? [...selected, c.id]
                            : selected.filter((id) => id !== c.id),
                        )
                      }
                    />
                  ),
                },
                {
                  key: "name",
                  label: "Campaign",
                  value: (c) => c.name,
                  render: (c) => (
                    <button
                      className="row-link"
                      onClick={() => campaignForm(c)}
                    >
                      {c.name}
                    </button>
                  ),
                },
                { key: "state", label: "State", render: (c) => c.state },
                {
                  key: "budget",
                  label: "Daily budget",
                  numeric: true,
                  value: (c) => c.budget,
                  render: (c) => money(c.budget, c.currency),
                },
                {
                  key: "spend",
                  label: "Spend",
                  numeric: true,
                  value: (c) => c.spend,
                  render: (c) =>
                    embedded && !c.recorded ? "—" : money(c.spend, c.currency),
                },
                {
                  key: "sales",
                  label: "Ad sales",
                  numeric: true,
                  value: (c) => c.sales,
                  render: (c) =>
                    embedded && !c.recorded ? "—" : money(c.sales, c.currency),
                },
                {
                  key: "roas",
                  label: "ROAS",
                  render: (c) => (c.roas === null ? "—" : c.roas.toFixed(2)),
                },
                {
                  key: "profit",
                  label: "Estimated ad contribution",
                  numeric: true,
                  render: (c) =>
                    c.contribution === null
                      ? "Missing cost assumptions"
                      : money(c.contribution, c.currency),
                },
                { key: "ctr", label: "CTR", render: (c) => percent(c.ctr) },
                {
                  key: "cpc",
                  label: "CPC",
                  render: (c) =>
                    c.cpc === null ? "—" : money(c.cpc, c.currency),
                },
                {
                  key: "conversion",
                  label: "Conversion",
                  render: (c) => percent(c.conversion),
                },
                {
                  key: "stateAction",
                  label: "Controls",
                  render: (c) => (
                    <div className="actions">
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() =>
                          action({
                            type: "manualChange",
                            entityId: c.id,
                            field: "state",
                            value: c.state === "Active" ? 0 : 1,
                          })
                        }
                      >
                        {c.state === "Active" ? "Pause" : "Request activation"}
                      </button>
                      <button
                        className="text-button"
                        onClick={() => modelForm(c.productId)}
                      >
                        Cost model
                      </button>
                    </div>
                  ),
                },
              ]}
            />
          </>
        )}
      </section>
      {financialId && workspace.products.find((p) => p.id === financialId) && (
        <LazyFinancialReview
          workspace={workspace}
          product={workspace.products.find((p) => p.id === financialId)!}
          busy={busy}
          onSave={action}
          onClose={() => setFinancialId(null)}
        />
      )}
      {form && (
        <AutomationForm
          title={form.title}
          fields={form.fields}
          busy={busy}
          profile={
            page === "Repricer" && form.title.includes("pricing profile")
          }
          onClose={() => setForm(null)}
          onSave={(v) =>
            action(
              page === "Repricer" && form.title.includes("pricing profile")
                ? { ...(form.submit(v) as object), productIds: profileProducts }
                : form.submit(v),
            )
          }
        >
          {page === "Repricer" && form.title.includes("pricing profile") && (
            <RepricerProductSelector
              workspace={workspace}
              products={products}
              selected={profileProducts}
              onSelect={setProfileProducts}
            />
          )}
        </AutomationForm>
      )}
      {picker && (
        <Modal
          title={
            picker.mode === "enroll"
              ? "Add Products to Repricer"
              : "Assign Products"
          }
          onClose={() => setPicker(null)}
        >
          <p>
            {picker.mode === "enroll"
              ? "Enroll only the selected listings. They start paused; resume explicitly when ready."
              : "Assignment chooses a pricing strategy. It does not enroll or enable a listing; selected listings are saved paused."}
          </p>
          <label>
            Pricing profile
            <select
              aria-label="Assigned pricing profile"
              value={picker.ruleId}
              onChange={(e) => setPicker({ ...picker, ruleId: e.target.value })}
            >
              <option value="">Choose a profile</option>
              {s.rules
                .filter((r) => (r.currency ?? "INR") === filter.currency)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
          </label>
          <RepricerProductSelector
            workspace={workspace}
            products={products}
            selected={picked}
            onSelect={setPicked}
          />
          {pickerError && <p role="alert">{pickerError}</p>}
          <button
            className="button primary"
            disabled={busy || !picked.length || !picker.ruleId}
            onClick={async () => {
              const ok = await action({
                type: "assignment",
                productIds: picked,
                ruleIds: [picker.ruleId],
                enabled: false,
                ...(picker.mode === "enroll" ? { enrolled: true } : {}),
              });
              if (ok) {
                setPicker(null);
                setTab("Products");
              } else
                setPickerError(
                  "Products were not saved. Review the notification and retry.",
                );
            }}
          >
            {busy
              ? "Saving…"
              : picker.mode === "enroll"
                ? "Enroll selected · paused"
                : "Assign selected · paused"}
          </button>
        </Modal>
      )}
      {pricingId && workspace.products.find((p) => p.id === pricingId) && (
        <LazyPricingEditor
          key={pricingId}
          workspace={workspace}
          product={workspace.products.find((p) => p.id === pricingId)!}
          busy={busy}
          onClose={() => setPricingId(null)}
          onSave={action}
        />
      )}
    </>
  );
}
