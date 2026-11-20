import { randomUUID } from "node:crypto";
import { defaultAutomation } from "../src/domain/automation";
import {
  contribution,
  validateFinancial,
} from "../src/domain/repricer-financial";
import {
  inputIntegrity,
  listingBinding,
  sameBinding,
} from "../src/domain/repricer-integrity";
import { reviewSimulation } from "../src/domain/repricer-simulation";
import { withinRepricerWindow } from "../src/domain/repricer-schedule";
import {
  changeGate,
  costAt,
  fresh,
  isProtected,
  reprice,
  selectRule,
  percentageCostBps,
} from "../src/domain/repricer";
import {
  optimizeBid,
  optimizeBudget,
  ppcGate,
  profitAcosLimit,
  selectedPpcRule,
} from "../src/domain/ppc";
import { integral } from "../src/domain/cashflow";
import {
  effectiveBounds,
  latestObservation,
  velocityAt,
  sellerDate,
} from "../src/domain/repricer-profiles";
import type { Workspace } from "../src/domain/types";
import type { Proposal, Execution } from "../src/domain/automation-types";
import type { AutomationAction } from "./automation-validation";
const fail = (message: string) => {
  throw Object.assign(new Error(message), { status: 409 });
};
export function executeAutomation(
  workspace: Workspace,
  action: AutomationAction,
  actor: string,
  now = new Date().toISOString(),
) {
  workspace.automation ??= defaultAutomation();
  const s = workspace.automation;
  const log = (entry: Omit<Execution, "id" | "createdAt" | "actor">) => {
    const proposal = s.proposals.find((p) => p.id === entry.proposalId);
    const rule = s.rules.find((r) => r.id === proposal?.ruleId);
    s.executions.push({
      ...entry,
      ...(rule ? { ruleId: rule.id, ruleName: rule.name } : {}),
      id: randomUUID(),
      createdAt: now,
      actor,
    });
  };
  const product = (id: string) =>
    workspace.products.find((p) => p.id === id) ??
    fail("Product not found in this workspace");
  function validate(proposal: Proposal) {
    const control = s[proposal.module];
    if (control.emergencyStop) return "Emergency stop is active";
    if (
      !control.enabled ||
      control.mode === "Read only" ||
      control.mode === "Recommendations"
    )
      return "Execution is disabled in the selected mode";
    if (proposal.before === proposal.after) return "No change needed";
    if (!fresh(proposal.createdAt, now, 15))
      return "Proposal expired; regenerate recommendations";
    if (proposal.module === "repricer") {
      const p = product(proposal.entityId),
        r = selectRule(p, s),
        m = s.models.find(
          (m) => m.productId === p.id && m.currency === p.currency,
        );
      if (isProtected(p, s))
        return "Protected listing: price changes are prohibited";
      if (!r || !m) return "Missing or stale pricing configuration";
      if (r.id !== proposal.ruleId)
        return "Assigned pricing profile changed; regenerate recommendations";
      const observation = latestObservation(s, p.id);
      const integrity = inputIntegrity(workspace, p, m, observation, now);
      if (integrity) return integrity.reasons.join("; ");
      if (
        !sameBinding(proposal.decision?.binding, observation?.binding) ||
        proposal.decision?.modelRevision !== m?.financial?.revision
      )
        return "Decision inputs changed; regenerate recommendations";
      if (!observation || !fresh(observation.observedAt, now, r.staleMinutes))
        return "Stale competitor observations";
      if (observation.pendingUpdate || observation.suppressed)
        return "Pending or suppressed listing; execution paused";
      if (observation.source === "Amazon" && observation.ownPrice !== p.price)
        return "Observed listing price changed; synchronize and preview again";
      if (p.price !== proposal.before)
        return "Price changed after recommendation";
      const cost = costAt(workspace, p, now);
      if (cost <= 0) return "Missing COGS";
      let bounds;
      try {
        bounds = effectiveBounds(workspace, p, r, now);
      } catch (error) {
        return (error as Error).message;
      }
      if (proposal.after < bounds.min || proposal.after > bounds.max)
        return "Price outside profit floor or maximum boundary";
      const economics = contribution(proposal.after, m.financial!);
      if (
        economics.profit < r.minProfit ||
        integral(economics.profit) * 10000n <
          integral(economics.revenue) * integral(r.marginBps)
      )
        return "Candidate fee tier violates contribution constraints";
      const currentDecision = reprice(workspace, p, now);
      if (currentDecision.rejection || currentDecision.after !== proposal.after)
        return (
          currentDecision.rejection ??
          "Competitive decision changed; regenerate recommendations"
        );
      if (
        integral(Math.abs(proposal.after - p.price)) * 10000n >
        integral(p.price) * integral(r.maxMoveBps)
      )
        return "Maximum price movement exceeded";
      if (!withinRepricerWindow(now, r.startHour, r.endHour))
        return "Outside rule schedule";
      return changeGate(
        s,
        "repricer",
        p.id,
        now,
        r.cooldownMinutes,
        r.dailyLimit,
      );
    }
    const c = s.campaigns.find(
      (c) => c.id === (proposal.campaignId ?? proposal.entityId),
    );
    if (!c) return "Campaign unavailable";
    const r = selectedPpcRule(workspace, c.id);
    if (!r) return "No enabled PPC safety rule";
    const gate = ppcGate(workspace, proposal.entityId, c.id, now, r);
    if (gate) return gate;
    if (profitAcosLimit(workspace, c.id, r, now) <= 0)
      return "Insufficient contribution for advertising";
    const target = s.targets.find((t) => t.id === proposal.entityId);
    const current =
      proposal.field === "budget"
        ? c.budget
        : proposal.field === "bid"
          ? target?.bid
          : (target ?? c).state === "Active"
            ? 1
            : 0;
    if (current !== proposal.before)
      return "Advertising settings changed after recommendation";
    if (proposal.field === "bid") {
      if (
        !target ||
        target.kind === "Negative keyword" ||
        proposal.after < r.minBid ||
        proposal.after > r.maxBid
      )
        return "Bid outside configured bounds";
      if (
        integral(Math.abs(proposal.after - proposal.before)) * 10000n >
        integral(proposal.before) * integral(control.maxBidChangeBps)
      )
        return "Maximum bid change exceeded";
    }
    if (proposal.field === "budget") {
      if (
        proposal.after <= 0 ||
        integral(Math.abs(proposal.after - proposal.before)) * 10000n >
          integral(proposal.before) * integral(control.maxBudgetChangeBps)
      )
        return "Maximum budget change exceeded";
    }
    if (proposal.field === "state" && ![0, 1].includes(proposal.after))
      return "Invalid activation state";
    const activeTotal = s.campaigns
      .filter(
        (x) =>
          x.currency === control.currency &&
          (x.state === "Active" ||
            (proposal.field === "state" &&
              !target &&
              x.id === c.id &&
              proposal.after === 1)),
      )
      .reduce(
        (n, x) =>
          n +
          integral(
            proposal.field === "budget" && x.id === c.id
              ? proposal.after
              : x.budget,
          ),
        0n,
      );
    if (
      activeTotal > integral(control.maxDailyBudget) ||
      c.budget > control.maxDailyBudget
    )
      return "Aggregate daily budget cap exceeded";
    return undefined;
  }
  function apply(proposal: Proposal, approved: boolean) {
    let rejection: string | undefined;
    try {
      rejection = validate(proposal);
    } catch (error) {
      rejection = (error as Error).message;
    }
    const control = s[proposal.module];
    if (!rejection && control.mode === "Manual approval" && !approved) return;
    if (!rejection && workspace.mode === "live" && control.mode !== "Dry run")
      rejection =
        "Live execution unavailable: authorized provider validation and durable mutation recovery are required";
    if (rejection) {
      proposal.status = "Rejected";
      proposal.rejection = rejection;
      log({
        module: proposal.module,
        entityId: proposal.entityId,
        proposalId: proposal.id,
        action: proposal.field,
        status: "Rejected",
        before: proposal.before,
        after: proposal.after,
        reason: rejection,
      });
      return;
    }
    if (control.mode === "Dry run") {
      proposal.status = "Simulated";
      log({
        module: proposal.module,
        entityId: proposal.entityId,
        proposalId: proposal.id,
        action: proposal.field,
        before: proposal.before,
        after: proposal.after,
        status: "Simulated",
        reason: proposal.reason,
      });
      return;
    }
    if (control.mode === "Automatic" && !control.authorizedBy)
      fail("Automatic mode requires explicit authorization");
    if (proposal.field === "price")
      product(proposal.entityId).price = proposal.after;
    else {
      const c = s.campaigns.find(
        (c) => c.id === (proposal.campaignId ?? proposal.entityId),
      )!;
      const t = s.targets.find((t) => t.id === proposal.entityId);
      if (proposal.field === "budget") c.budget = proposal.after;
      else if (proposal.field === "bid") t!.bid = proposal.after;
      else (t ?? c).state = proposal.after === 1 ? "Active" : "Paused";
      if (proposal.field === "state" && !t) {
        const base = workspace.campaigns.find((x) => x.id === c.id);
        if (base) base.status = c.state === "Active" ? "Active" : "Paused";
      }
    }
    proposal.status = "Applied (simulation)";
    log({
      module: proposal.module,
      entityId: proposal.entityId,
      proposalId: proposal.id,
      action: proposal.field,
      before: proposal.before,
      after: proposal.after,
      status: "Applied (simulation)",
      reason: proposal.reason,
    });
  }
  function propose(
    data: Omit<Proposal, "id" | "status" | "revision" | "createdAt">,
  ) {
    const p: Proposal = {
      ...structuredClone(data),
      id: randomUUID(),
      status: data.rejection ? "Rejected" : "Recommended",
      revision: s.revision + 1,
      createdAt: now,
    };
    s.proposals.push(p);
    log({
      module: p.module,
      entityId: p.entityId,
      proposalId: p.id,
      action: p.field,
      before: p.before,
      after: p.after,
      status: p.rejection ? "Rejected" : "Recommended",
      reason: p.rejection ?? p.reason,
    });
    if (!p.rejection && ["Dry run", "Automatic"].includes(s[p.module].mode))
      apply(p, false);
    return p;
  }
  if (action.type === "stop") {
    for (const module of ["repricer", "ppc"] as const) {
      s[module].enabled = false;
      s[module].emergencyStop = true;
      log({
        module,
        entityId: "all",
        action: "Emergency stop",
        status: "Stopped",
        reason: "Seller stopped all automation",
      });
    }
  } else if (action.type === "controls") {
    if (
      (action.control.enabled ||
        action.control.mode === "Automatic" ||
        (!action.control.emergencyStop && s[action.module].emergencyStop)) &&
      !action.confirm
    )
      fail("Explicit confirmation is required to enable or resume automation");
    if (workspace.mode === "live" && action.control.mode === "Automatic")
      fail(
        "Automatic live execution is not enabled before provider validation",
      );
    s[action.module] = {
      ...action.control,
      ...(action.control.mode === "Automatic"
        ? { authorizedBy: actor, authorizedAt: now }
        : {}),
    };
    log({
      module: action.module,
      entityId: "all",
      action: "Controls",
      status: "Recommended",
      reason: `Enabled=${action.control.enabled}; mode=${action.control.mode}; currency=${action.control.currency}`,
    });
  } else if (action.type === "protection") {
    s.protections = s.protections.filter(
      (p) => p.kind !== action.scope.kind || p.value !== action.scope.value,
    );
    if (action.protected) s.protections.push(action.scope);
    log({
      module: "repricer",
      entityId: action.scope.value,
      action: action.protected ? "Protect" : "Remove protection",
      status: "Recommended",
      reason: `${action.scope.kind} protection explicitly changed by seller`,
    });
  } else if (action.type === "rule") {
    for (const id of action.productIds ?? []) {
      if (product(id).currency !== (action.rule.currency ?? "INR"))
        fail("Assign a profile in the product currency");
    }
    if (
      action.rule.strategy === "Liquidation" &&
      action.rule.liquidationDate! <=
        new Intl.DateTimeFormat("en-CA", {
          timeZone: workspace.preferences.timezone,
        }).format(new Date(now))
    )
      fail("Liquidation target date must be in the future");
    s.rules = [...s.rules.filter((r) => r.id !== action.rule.id), action.rule];
    for (const id of new Set(action.productIds ?? [])) {
      const old = s.assignments.find((a) => a.productId === id);
      s.assignments = [
        ...s.assignments.filter((a) => a.productId !== id),
        {
          ...old,
          productId: id,
          ruleIds: [action.rule.id],
          enrolled: old?.enrolled ?? Boolean(old?.ruleIds.length),
          enabled: false,
          protected: old?.protected ?? false,
        },
      ];
    }
  } else if (action.type === "duplicateRule") {
    const rule =
      s.rules.find((r) => r.id === action.ruleId) ?? fail("Profile not found");
    s.rules.push({
      ...structuredClone(rule),
      id: randomUUID(),
      name: (rule.name + " (copy)").slice(0, 100),
      enabled: false,
    });
  } else if (action.type === "deleteRule") {
    if (!s.rules.some((r) => r.id === action.ruleId)) fail("Profile not found");
    if (s.assignments.some((a) => a.ruleIds.includes(action.ruleId)))
      fail("Unassign products before deleting this profile");
    if (
      s.proposals.some(
        (p) => p.ruleId === action.ruleId && p.status === "Recommended",
      )
    )
      fail("Reject pending proposals before deleting this profile");
    s.rules = s.rules.filter((r) => r.id !== action.ruleId);
  } else if (action.type === "listingBounds") {
    const listing = product(action.productId);
    if (
      action.ruleId &&
      !s.rules.some(
        (r) =>
          r.id === action.ruleId && (r.currency ?? "INR") === listing.currency,
      )
    )
      fail("Assign a profile in the product currency");
    const assignment = s.assignments.find(
      (a) => a.productId === action.productId,
    ) ?? {
      productId: action.productId,
      enabled: false,
      protected: false,
      ruleIds: [],
    };
    const {
      productId,
      minPrice,
      maxPrice,
      sellerCentralMin,
      sellerCentralMax,
    } = action;
    s.assignments = [
      ...s.assignments.filter((a) => a.productId !== productId),
      {
        ...assignment,
        minPrice,
        maxPrice,
        sellerCentralMin,
        sellerCentralMax,
        enrolled: assignment.enrolled ?? Boolean(assignment.ruleIds.length),
        ...(action.ruleId ? { ruleIds: [action.ruleId] } : {}),
      },
    ];
  } else if (action.type === "pauseListings") {
    for (const id of new Set(action.productIds)) {
      product(id);
      const existing = s.assignments.find((a) => a.productId === id);
      if (existing) existing.enabled = false;
    }
  } else if (action.type === "assignment") {
    if (action.ruleIds.some((id) => !s.rules.some((r) => r.id === id)))
      fail("Assigned rule not found");
    for (const id of new Set(action.productIds)) {
      const listing = product(id);
      if (
        (action.enabled || action.ruleIds.length > 0) &&
        !s.rules.some(
          (r) =>
            action.ruleIds.includes(r.id) &&
            (r.currency ?? "INR") === listing.currency,
        )
      )
        fail("Assign a profile in the product currency");
      const old = s.assignments.find((a) => a.productId === id);
      s.assignments = [
        ...s.assignments.filter((a) => a.productId !== id),
        {
          ...old,
          productId: id,
          enabled: action.enabled,
          enrolled:
            action.enrolled ??
            (action.enabled
              ? true
              : (old?.enrolled ?? Boolean(old?.ruleIds.length))),
          ruleIds: action.ruleIds,
          protected: old?.protected ?? false,
          initialPrice:
            action.enabled && (!old?.enabled || old.initialPrice === undefined)
              ? listing.price
              : old?.initialPrice,
          baselineVelocity:
            action.enabled && !old?.enabled
              ? velocityAt(
                  workspace,
                  listing,
                  now,
                  s.rules.find((r) => action.ruleIds.includes(r.id))
                    ?.lookbackDays ?? 14,
                )
              : old?.baselineVelocity,
        },
      ];
    }
  } else if (action.type === "financialModel") {
    const p = product(action.productId),
      old = s.models.find((m) => m.productId === p.id);
    const reviewedRevision = Math.max(
      old?.reviewedRevision ?? 0,
      old?.financial?.revision ?? 0,
      ...(s.modelHistory ?? [])
        .filter((m) => m.productId === p.id)
        .map((m) => m.financial?.revision ?? m.reviewedRevision ?? 0),
    );
    if (reviewedRevision !== action.expectedRevision)
      fail("Financial model changed; reload and review again");
    const f = action.financial;
    if (
      !sameBinding(
        f.identity,
        listingBinding(workspace, p, f.identity.fulfillment),
      )
    )
      fail("Financial listing identity does not match authorized workspace");
    if (
      f.source !== "Seller reviewed" ||
      f.revision !== action.expectedRevision + 1
    )
      fail("Seller review source or model revision is invalid");
    const issues = validateFinancial(f, now, sellerDate(workspace, now));
    if (issues.length) fail(issues.join("; "));
    const cost = costAt(workspace, p, now),
      cogs = f.components.find((c) => c.id === "cogs");
    if (cogs?.amount !== cost)
      fail("Reviewed COGS must match the catalog cost record");
    if (old) (s.modelHistory ??= []).push(structuredClone(old));
    const model = {
      ...(old ?? {
        productId: p.id,
        currency: p.currency,
        feeBps: 0,
        taxBps: 0,
        fixedFee: 0,
        shipping: 0,
        packaging: 0,
        returns: 0,
        advertising: 0,
      }),
      productId: p.id,
      currency: p.currency,
      // Tier schedules do not refresh the separate legacy PPC flat-cost estimate.
      confirmedAt: "",
      source: "Seller estimate" as const,
      financial: structuredClone(f),
      reviewedRevision: f.revision,
    };
    s.models = [...s.models.filter((m) => m.productId !== p.id), model];
  } else if (action.type === "model") {
    const p = product(action.model.productId);
    if (
      p.currency !== action.model.currency ||
      percentageCostBps(action.model) >= 10000
    )
      fail("Currency or percentage cost assumptions are invalid");
    const previous = s.models.find((m) => m.productId === p.id);
    if (previous) (s.modelHistory ??= []).push(structuredClone(previous));
    s.models = [
      ...s.models.filter((m) => m.productId !== p.id),
      {
        ...action.model,
        confirmedAt: now,
        source: "Seller estimate",
        reviewedRevision: Math.max(
          previous?.reviewedRevision ?? 0,
          previous?.financial?.revision ?? 0,
          ...(s.modelHistory ?? [])
            .filter((m) => m.productId === p.id)
            .map((m) => m.financial?.revision ?? m.reviewedRevision ?? 0),
        ),
      },
    ];
  } else if (action.type === "seedSimulation") {
    if (workspace.mode !== "fixture")
      fail("Simulation data is available only in the fixture workspace");
    for (const p of workspace.products) {
      s.models = [
        ...s.models.filter((m) => m.productId !== p.id),
        {
          productId: p.id,
          currency: p.currency,
          feeBps: 1700,
          taxBps: 0,
          fixedFee: 0,
          shipping: 1000,
          packaging: 500,
          returns: 500,
          advertising: 0,
          confirmedAt: now,
          source: "Simulation",
        },
      ];
      s.observations.push({
        id: randomUUID(),
        productId: p.id,
        observedAt: now,
        source: "Simulation",
        ownPrice: p.price,
        ownLanded: p.price,
        ownFeatured: false,
        ownFulfillment: "FBA",
        offers: [
          {
            sellerId: "simulated-competitor",
            price: Math.max(1, p.price - 100),
            shipping: 0,
            fulfillment: "FBA",
            featured: true,
            condition: "New",
          },
        ],
      });
    }
    reviewSimulation(workspace);
    for (const c of workspace.campaigns) {
      if (!s.campaigns.some((m) => m.id === c.id))
        s.campaigns.push({
          id: c.id,
          name: c.name,
          productId: c.productId,
          currency: c.currency,
          marketplace: c.marketplace,
          type: "Sponsored Products",
          budget: 50000,
          state: "Paused",
          observedAt: now,
        });
      else s.campaigns.find((m) => m.id === c.id)!.observedAt = now;
      const groupId = "sim-group:" + c.id;
      c.status =
        s.campaigns.find((m) => m.id === c.id)?.state === "Active"
          ? "Active"
          : "Paused";
      if (!s.adGroups.some((g) => g.id === groupId))
        s.adGroups.push({
          id: groupId,
          campaignId: c.id,
          name: "Simulation group",
          defaultBid: 1000,
          state: "Paused",
        });
      const days = c.daily.filter(
        (d) =>
          d.date >=
            new Date(+new Date(now) - 13 * 86400000)
              .toISOString()
              .slice(0, 10) && d.date <= now.slice(0, 10),
      );
      const totals = days.reduce(
        (n, d) => ({
          spend: n.spend + Math.round(d.spend / 4),
          sales: n.sales + Math.round(d.sales / 4),
          clicks: n.clicks + Math.round(d.clicks / 4),
          impressions: n.impressions + Math.round(d.impressions / 4),
          orders: n.orders + Math.round(d.orders / 4),
        }),
        { spend: 0, sales: 0, clicks: 0, impressions: 0, orders: 0 },
      );
      const id = "sim-target:" + c.id;
      if (!s.targets.some((t) => t.id === id))
        s.targets.push({
          id,
          campaignId: c.id,
          adGroupId: groupId,
          kind: "Keyword",
          text: "Simulation converting term",
          match: "Exact",
          bid: 1000,
          state: "Active",
          observedAt: now,
          source: "Simulation",
          stats: {
            ...totals,
            start: days[0]?.date ?? now.slice(0, 10),
            end: days.at(-1)?.date ?? now.slice(0, 10),
          },
        });
      else s.targets.find((t) => t.id === id)!.observedAt = now;
      if (!s.searchTerms.some((t) => t.id === id))
        s.searchTerms.push({
          id,
          campaignId: c.id,
          adGroupId: groupId,
          text: "Simulation unused search term",
          ...totals,
          orders: 0,
          sales: 0,
          start: days[0]?.date ?? now.slice(0, 10),
          end: days.at(-1)?.date ?? now.slice(0, 10),
          source: "Simulation",
        });
    }
  } else if (action.type === "run") {
    if (action.module === "repricer")
      for (const p of workspace.products.filter(
        (p) => !action.productIds || action.productIds.includes(p.id),
      ))
        propose(reprice(workspace, p, now));
    else {
      for (const t of s.targets) propose(optimizeBid(workspace, t, now));
      for (const c of s.campaigns) propose(optimizeBudget(workspace, c, now));
    }
  } else if (action.type === "approve") {
    for (const id of new Set(action.proposalIds)) {
      const p =
        s.proposals.find((p) => p.id === id) ?? fail("Proposal not found");
      if (p.status === "Applied (simulation)") continue;
      if (p.status !== "Recommended" || p.revision !== s.revision)
        fail("Proposal changed or is stale; regenerate recommendations");
      if (s[p.module].mode !== "Manual approval")
        fail("Choose manual approval mode to approve a proposal");
      s.approvals.push({
        id: randomUUID(),
        proposalId: p.id,
        actor,
        createdAt: now,
        before: p.before,
        after: p.after,
        revision: s.revision,
      });
      apply(p, true);
    }
  } else if (action.type === "reject") {
    const p =
      s.proposals.find((p) => p.id === action.proposalId) ??
      fail("Proposal not found");
    if (p.status !== "Recommended")
      fail("Only pending recommendations can be rejected");
    p.status = "Rejected";
    p.rejection = "Rejected by seller";
  } else if (action.type === "campaign") {
    const p = product(action.campaign.productId);
    if (
      p.currency !== s.ppc.currency ||
      action.campaign.budget > s.ppc.maxDailyBudget
    )
      fail("Campaign budget/currency exceeds configured cap");
    if (workspace.mode !== "fixture")
      fail(
        "Live campaign management requires synchronized authorized Ads entities",
      );
    const old = s.campaigns.find((c) => c.id === action.campaign.id);
    if (old) {
      if (old.productId !== p.id) fail("Campaign product cannot be reassigned");
      old.name = action.campaign.name;
      if (old.budget !== action.campaign.budget)
        propose({
          module: "ppc",
          entityId: old.id,
          campaignId: old.id,
          ruleId: selectedPpcRule(workspace, old.id)?.id ?? "",
          field: "budget",
          before: old.budget,
          after: action.campaign.budget,
          reason: "Seller-requested budget change",
        });
    } else {
      const id = randomUUID();
      s.campaigns.push({
        ...action.campaign,
        id,
        currency: p.currency,
        marketplace: p.marketplace,
        state: "Paused",
        type: "Sponsored Products",
        observedAt: now,
      });
      workspace.campaigns.push({
        id,
        name: action.campaign.name,
        productId: p.id,
        currency: p.currency,
        marketplace: p.marketplace,
        status: "Paused",
        type: "Sponsored Products",
        daily: [],
      });
    }
  } else if (action.type === "adGroup") {
    if (workspace.mode !== "fixture")
      fail("Live ad-group mutations are not enabled");
    if (!s.campaigns.some((c) => c.id === action.group.campaignId))
      fail("Campaign unavailable");
    if (action.group.id && s.adGroups.some((g) => g.id === action.group.id))
      fail("Existing ad-group editing requires provider validation");
    s.adGroups.push({ ...action.group, id: randomUUID(), state: "Paused" });
  } else if (action.type === "target") {
    if (
      action.target.kind === "Negative keyword" &&
      (action.target.match === "Broad" || action.target.bid !== 0)
    )
      fail("Negative keywords use Exact/Phrase and no bid");
    if (action.target.kind !== "Negative keyword" && action.target.bid <= 0)
      fail("Positive targeting requires a positive bid");
    if (
      action.target.kind === "Product" &&
      (!/^[A-Z0-9]{10}$/.test(action.target.text) ||
        action.target.match !== "Exact")
    )
      fail("Product targeting currently supports exact ASINs only");
    if (workspace.mode !== "fixture")
      fail("Live targeting mutations are not enabled");
    if (
      !s.adGroups.some(
        (g) =>
          g.id === action.target.adGroupId &&
          g.campaignId === action.target.campaignId,
      )
    )
      fail("Ad group does not belong to campaign");
    if (
      s.targets.some(
        (t) =>
          t.campaignId === action.target.campaignId &&
          t.adGroupId === action.target.adGroupId &&
          t.kind === action.target.kind &&
          t.text.toLowerCase() === action.target.text.toLowerCase() &&
          t.match === action.target.match,
      )
    )
      fail("Target already exists");
    s.targets.push({
      ...action.target,
      id: randomUUID(),
      state: "Paused",
      source: "Simulation",
      observedAt: now,
      stats: {
        spend: 0,
        sales: 0,
        clicks: 0,
        impressions: 0,
        orders: 0,
        start: now.slice(0, 10),
        end: now.slice(0, 10),
      },
    });
  } else if (action.type === "ppcRule") {
    if (
      action.rule.campaignId &&
      !s.campaigns.some((c) => c.id === action.rule.campaignId)
    )
      fail("Campaign unavailable");
    s.ppcRules = [
      ...s.ppcRules.filter((r) => r.id !== action.rule.id),
      action.rule,
    ];
  } else if (action.type === "manualChange" || action.type === "bulkChange") {
    if (workspace.mode !== "fixture")
      fail(
        "Live advertising mutations are unavailable until provider validation",
      );
    for (const entityId of new Set(
      action.type === "bulkChange" ? action.entityIds : [action.entityId],
    )) {
      const t = s.targets.find((t) => t.id === entityId),
        c =
          s.campaigns.find((c) => c.id === (t?.campaignId ?? entityId)) ??
          fail("Campaign or target unavailable");
      if (action.field === "state" && action.value === 0) {
        (t ?? c).state = "Paused";
        if (!t) {
          const base = workspace.campaigns.find((x) => x.id === c.id);
          if (base) base.status = "Paused";
        }
        log({
          module: "ppc",
          entityId,
          action: "Pause",
          status: "Applied (simulation)",
          reason: "Seller paused simulation entity",
        });
      } else
        propose({
          module: "ppc",
          entityId,
          campaignId: c.id,
          ruleId: selectedPpcRule(workspace, c.id)?.id ?? "",
          field: action.field,
          before:
            action.field === "bid"
              ? (t?.bid ?? fail("Bid belongs to a target"))
              : action.field === "budget"
                ? c.budget
                : (t ?? c).state === "Active"
                  ? 1
                  : 0,
          after: action.value,
          reason: "Seller requested change; safety checks and mode still apply",
        });
    }
  } else if (action.type === "rollback") {
    const e =
      s.executions.find(
        (e) =>
          e.id === action.executionId &&
          e.status === "Applied (simulation)" &&
          e.before !== undefined &&
          e.after !== undefined,
      ) ?? fail("Rollback unavailable for this event");
    const original =
      s.proposals.find((p) => p.id === e.proposalId) ??
      fail("Original proposal unavailable");
    propose({
      ...original,
      before: e.after!,
      after: e.before!,
      reason: "Seller requested rollback; current safety limits apply",
      rejection: undefined,
    });
  }
  if (
    ![
      "run",
      "approve",
      "reject",
      "rollback",
      "manualChange",
      "bulkChange",
      "stop",
    ].includes(action.type)
  ) {
    const module = ["ppcRule", "campaign", "adGroup", "target"].includes(
      action.type,
    )
      ? "ppc"
      : action.type === "controls"
        ? action.module
        : "repricer";
    log({
      module,
      entityId: "configuration",
      action: action.type,
      status: "Recommended",
      reason: JSON.stringify(action),
    });
  }
  s.revision++;
  return workspace;
}
