import { useListingDetails } from "../useListingDetails";
import { lazy, Suspense, useMemo, useState } from "react";
import type { Filter, Product, Workspace } from "../domain/types";
import {
  effectiveBounds,
  latestObservation,
  ownership24h,
  sellerDate,
} from "../domain/repricer-profiles";
import {
  fresh,
  isProtected,
  reprice,
  selectRule,
  priceDeductions,
} from "../domain/repricer";
import {
  effectiveLedger,
  applicableCost,
  expenseEvents,
  money,
  percent,
  repriceCosts,
  summarize,
} from "../domain/finance";
import { DataTable, Modal, type Column } from "./Shared";
import { defaultAutomation } from "../domain/automation";
import { contribution, validateFinancial } from "../domain/repricer-financial";
import { RepricerDecisionExplanation } from "./RepricerDecisionExplanation";
import { AutomationHistory } from "./AutomationHistory";
import { NormalizedListingInspection } from "./NormalizedListingInspection";
import { ObservationHistory } from "./ObservationHistory";
const PriceChart = lazy(() => import("./RepricerPriceChart"));
export function RepricerProducts({
  workspace: baseWorkspace,
  products,
  filter,
  selected,
  onSelect,
  onModel,
  onProtect,
  onBounds,
  busy,
  onReadOffers,
  onEnrollment,
  compact = false,
}: {
  workspace: Workspace;
  products: Product[];
  filter: Filter;
  selected: string[];
  onSelect: (ids: string[]) => void;
  onModel: (id: string) => void;
  onProtect: (sku: string) => void;
  onBounds: (id: string) => void;
  busy: boolean;
  onReadOffers: (id: string) => void;
  onEnrollment: (id: string, operation: "pause" | "resume" | "remove") => void;
  compact?: boolean;
}) {
  const [status, setStatus] = useState("All"),
    [profileId, setProfileId] = useState("All"),
    [detail, setDetail] = useState<string | null>(null);
  const [detailIds, setVisibleIds] = useState<string[]>([]);
  const details = useListingDetails(baseWorkspace, detailIds);
  const workspace = details.workspace;
  const state = workspace.automation ?? defaultAutomation();
  const now = new Date().toISOString();
  const rows = useMemo(() => {
    const end = sellerDate(workspace, now),
      start = new Date(Date.parse(end + "T00:00:00Z") - 29 * 86400000)
        .toISOString()
        .slice(0, 10);
    const grouped = new Map<string, Workspace["events"]>();
    for (const e of effectiveLedger(
      [
        ...repriceCosts(workspace),
        ...expenseEvents(workspace.expenses, workspace.tenantId, end),
      ],
      workspace.tenantId,
      filter.currency,
    )) {
      if (
        !e.productId ||
        e.date < start ||
        e.date > end ||
        (filter.marketplace !== "all" && e.marketplace !== filter.marketplace)
      )
        continue;
      const events = grouped.get(e.productId) ?? [];
      events.push(e);
      grouped.set(e.productId, events);
    }
    const observations = new Map<
      string,
      NonNullable<Workspace["automation"]>["observations"]
    >();
    for (const o of state.observations) {
      const list = observations.get(o.productId) ?? [];
      list.push(o);
      observations.set(o.productId, list);
    }
    const assignments = new Map(state.assignments.map((a) => [a.productId, a])),
      models = new Map(state.models.map((m) => [m.productId, m]));
    const ruleIndex = new Map(state.rules.map((r) => [r.id, r]));
    const costPeriods = new Map<
      string,
      NonNullable<Workspace["costPeriods"]>
    >();
    for (const period of workspace.costPeriods ?? []) {
      const list = costPeriods.get(period.productId) ?? [];
      list.push(period);
      costPeriods.set(period.productId, list);
    }
    return products.map((product) => {
      const isolated = {
        ...state,
        rules: (assignments.get(product.id)?.ruleIds ?? []).flatMap((id) =>
          ruleIndex.has(id) ? [ruleIndex.get(id)!] : [],
        ),
        assignments: assignments.has(product.id)
          ? [assignments.get(product.id)!]
          : [],
        models: models.has(product.id) ? [models.get(product.id)!] : [],
        observations: observations.get(product.id) ?? [],
      };
      const productWorkspace = {
        ...workspace,
        automation: isolated,
        costPeriods: costPeriods.get(product.id) ?? [],
      };
      const executableRule = selectRule(product, isolated),
        rule = executableRule ?? selectRule(product, isolated, true),
        observation = latestObservation(isolated, product.id),
        protectedProduct = isProtected(product, isolated);
      let bounds: ReturnType<typeof effectiveBounds> | undefined,
        error: string | undefined;
      try {
        if (rule)
          bounds = effectiveBounds(productWorkspace, product, rule, now);
      } catch (e) {
        error = (e as Error).message;
      }
      const dataFresh =
        !!rule &&
        !!observation &&
        fresh(observation.observedAt, now, rule.staleMinutes) &&
        !!models.get(product.id) &&
        !validateFinancial(models.get(product.id)!.financial, now, end).length;
      const decision: ReturnType<typeof reprice> = workspace.automationV3
        ? {
            module: "repricer" as const,
            entityId: product.id,
            ruleId: rule?.id ?? "",
            field: "price",
            before: product.price,
            after: product.price,
            reason: "",
            rejection:
              "Inspect current listing or generate recommendations to validate complete safety evidence",
          }
        : reprice(productWorkspace, product, now);
      const active =
        !!executableRule &&
        !protectedProduct &&
        state.repricer.enabled &&
        !state.repricer.emergencyStop &&
        state.repricer.mode !== "Read only" &&
        dataFresh &&
        !!bounds &&
        (!decision.rejection ||
          /cooldown|interval|hold price|No price change needed/i.test(
            decision.rejection,
          )) &&
        !observation?.suppressed &&
        !observation?.pendingUpdate;
      return {
        product,
        assignment: assignments.get(product.id),
        rule,
        observation,
        bounds,
        error,
        active,
        protected: protectedProduct,
        profitComplete: workspace.mode !== "live" || !workspace.orders.some((o) =>
          o.productId === product.id && o.date >= start && o.date <= end &&
          o.status !== "Cancelled" && !applicableCost(workspace, o.productId, o.currency, o.date)),
        summary: summarize(
          grouped.get(product.id) ?? [],
          workspace.tenantId,
          product.currency,
        ),
        ownership: ownership24h(
          isolated,
          product.id,
          now,
          rule?.staleMinutes ?? 60,
        ),
        decision,
      };
    });
  }, [workspace, state, products, filter.currency, filter.marketplace, now]);
  const filteredRows = (statusValue: string, profileValue: string) =>
    rows.filter(
      (r) =>
        (profileValue === "All" || r.rule?.id === profileValue) &&
        (statusValue === "All" ||
          (statusValue === "Protected"
            ? r.protected
            : statusValue === "Repricing"
              ? r.active
              : !r.active && !r.protected)),
    );
  const visible = filteredRows(status, profileId),
    batch = visible.slice(0, 500);
  function changeFilter(nextStatus: string, nextProfile: string) {
    const nextIds = new Set(
      filteredRows(nextStatus, nextProfile).map((r) => r.product.id),
    );
    setStatus(nextStatus);
    setProfileId(nextProfile);
    onSelect(selected.filter((id) => nextIds.has(id)));
  }
  const visibleIds = new Set(visible.map((r) => r.product.id)),
    selectedRow = rows.find((r) => r.product.id === detail);
  const lazy = workspace.automationV3?.details === "lazy";
  const pageIds = new Set(detailIds);
  const metricRows = lazy
    ? visible.filter((r) => pageIds.has(r.product.id))
    : visible;
  const observationsFresh = metricRows.filter(
    (r) =>
      r.observation &&
      r.observation.ownFeatured !== null &&
      fresh(r.observation.observedAt, now, r.rule?.staleMinutes ?? 60),
  );
  const metrics = [
    ["Products repricing", visible.filter((r) => r.active).length],
    [
      workspace.automationV3
        ? "Recent price actions today (UTC)"
        : "Repricing actions today (UTC)",
      state?.executions.filter(
        (e) =>
          visibleIds.has(e.entityId) &&
          e.module === "repricer" &&
          e.action === "price" &&
          e.status === "Applied (simulation)" &&
          e.createdAt.slice(0, 10) === now.slice(0, 10),
      ).length ?? 0,
    ],
    [
      lazy
        ? "Observed Buy Box holders · loaded page"
        : "Observed Buy Box holders",
      observationsFresh.length
        ? observationsFresh.filter((r) => r.observation?.ownFeatured === true)
            .length
        : "Unavailable",
    ],
    [
      lazy
        ? "Products at a price boundary · loaded page"
        : "Products at a price boundary",
      metricRows.filter(
        (r) =>
          r.bounds &&
          (r.product.price <= r.bounds.min || r.product.price >= r.bounds.max),
      ).length,
    ],
  ];
  return (
    <>
      {compact && !products.length && (
        <p className="panel-note">
          No enrolled listings match these filters. Use Add Products to Repricer
          to choose specific SKUs and a profile; they start paused.
        </p>
      )}
      {details.busy && <p role="status">Loading listing details…</p>}
      {details.error && (
        <p role="alert">
          {details.error}{" "}
          <button onClick={details.retry}>Retry listing details</button>
        </p>
      )}
      <div className="repricer-filter-row">
        <label>
          Repricing status
          <select
            value={status}
            onChange={(e) => changeFilter(e.target.value, profileId)}
          >
            {["All", "Repricing", "Paused", "Protected"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Pricing profile filter
          <select
            value={profileId}
            onChange={(e) => changeFilter(status, e.target.value)}
          >
            <option value="All">All profiles</option>
            {state?.rules
              .filter((r) => (r.currency ?? "INR") === filter.currency)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </select>
        </label>
        <span>
          {visible.length} products ·{" "}
          {selected.filter((id) => visibleIds.has(id)).length} selected
        </span>
      </div>
      <div className="metric-cards repricer-metrics">
        {metrics.map(([label, value]) => (
          <section key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </section>
        ))}
      </div>
      <p className="panel-note">
        Prices include seller-specific cost assumptions. Buy Box signals are
        sampled observations; prices never guarantee ownership. Last 30-day
        margin/ROI uses the existing product ledger, excluding unallocated
        overhead. Missing BSR or reference prices are unavailable.
      </p>
      <div className="repricer-selection">
        <label className="check">
          <input
            type="checkbox"
            checked={
              visible.length > 0 &&
              batch.every((r) => selected.includes(r.product.id))
            }
            disabled={!visible.length}
            onChange={(e) =>
              onSelect(
                e.target.checked
                  ? batch.map((r) => r.product.id)
                  : selected.filter((id) => !visibleIds.has(id)),
              )
            }
          />
          {visible.length > 500
            ? "Select first 500 filtered products"
            : "Select all filtered products"}
        </label>
      </div>
      <div
        className={
          compact ? "repricer-product-table compact" : "repricer-product-table"
        }
      >
        <DataTable
          rows={visible}
          onVisibleKeys={
            workspace.automationV3?.details === "lazy"
              ? setVisibleIds
              : undefined
          }
          rowKey={(r) => r.product.id}
          columns={(
            [
              {
                key: "select",
                label: "Select",
                render: (r) => (
                  <input
                    type="checkbox"
                    aria-label={`Select ${r.product.sku}`}
                    checked={selected.includes(r.product.id)}
                    disabled={
                      selected.length >= 500 && !selected.includes(r.product.id)
                    }
                    onChange={(e) =>
                      onSelect(
                        e.target.checked
                          ? [...selected, r.product.id]
                          : selected.filter((id) => id !== r.product.id),
                      )
                    }
                  />
                ),
              },
              {
                key: "product",
                label: "Product",
                value: (r) => r.product.sku,
                render: (r) => (
                  <>
                    <button
                      className="row-link"
                      onClick={() => setDetail(r.product.id)}
                    >
                      {r.product.name}
                    </button>
                    <small>
                      {r.product.sku} · {r.product.asin}
                    </small>
                  </>
                ),
              },
              {
                key: "price",
                label: "Current price",
                value: (r) => r.product.price,
                render: (r) => money(r.product.price, r.product.currency),
              },
              {
                key: "bounds",
                label: "Effective min / max",
                render: (r) =>
                  r.bounds ? (
                    <button
                      className="text-button"
                      onClick={() => setDetail(r.product.id)}
                    >
                      {money(r.bounds.min, r.product.currency)} /{" "}
                      {money(r.bounds.max, r.product.currency)}
                    </button>
                  ) : (
                    <span title={r.error}>Not configured</span>
                  ),
              },
              {
                key: "minimum",
                label: "Minimum",
                render: (r) => (
                  <button
                    className="text-button"
                    onClick={() => onBounds(r.product.id)}
                  >
                    {r.bounds
                      ? money(r.bounds.min, r.product.currency)
                      : r.assignment?.minPrice !== undefined
                        ? money(r.assignment.minPrice, r.product.currency)
                        : r.rule &&
                            (!r.rule.minFormula ||
                              r.rule.minFormula.kind === "Manual")
                          ? money(r.rule.minPrice, r.product.currency)
                          : "Configure minimum"}
                    {!r.bounds && <small>Safe floor unavailable</small>}
                  </button>
                ),
              },
              {
                key: "maximum",
                label: "Maximum",
                render: (r) => (
                  <button
                    className="text-button"
                    onClick={() => onBounds(r.product.id)}
                  >
                    {r.bounds
                      ? money(r.bounds.max, r.product.currency)
                      : r.assignment?.maxPrice !== undefined
                        ? money(r.assignment.maxPrice, r.product.currency)
                        : r.rule &&
                            (!r.rule.maxFormula ||
                              r.rule.maxFormula.kind === "Manual")
                          ? money(r.rule.maxPrice, r.product.currency)
                          : "Configure maximum"}
                    {!r.bounds && <small>Verify safe range</small>}
                  </button>
                ),
              },
              {
                key: "featured",
                label: "Lowest Buy Box (landed)",
                render: (r) => {
                  const offers =
                    r.observation?.offers.filter((o) => o.featured) ?? [];
                  return offers.length &&
                    r.observation &&
                    fresh(
                      r.observation.observedAt,
                      now,
                      r.rule?.staleMinutes ?? 60,
                    )
                    ? money(
                        Math.min(...offers.map((o) => o.price + o.shipping)),
                        r.product.currency,
                      )
                    : r.observation?.ownFeatured &&
                        fresh(
                          r.observation.observedAt,
                          now,
                          r.rule?.staleMinutes ?? 60,
                        )
                      ? money(r.observation.ownLanded, r.product.currency)
                      : "Unavailable";
                },
              },
              {
                key: "sellers",
                label: "Observed sellers",
                render: (r) =>
                  r.observation
                    ? r.observation.offers.length + 1
                    : "Unavailable",
              },
              {
                key: "bsr",
                label: "BSR / trend",
                render: (r) =>
                  r.observation?.bsr
                    ? `${r.observation.bsr.toLocaleString()}${r.observation.bsrPrevious ? (r.observation.bsr < r.observation.bsrPrevious ? " ↓ improving" : r.observation.bsr > r.observation.bsrPrevious ? " ↑ declining" : " unchanged") : " / trend unavailable"}`
                    : "Unavailable",
              },
              {
                key: "share",
                label: "Buy Box share · 24h",
                render: (r) => percent(r.ownership?.share ?? null),
              },
              {
                key: "profit",
                label: "Margin / ROI · 30d",
                render: (r) =>
                  r.profitComplete
                    ? `${percent(r.summary.margin)} / ${percent(r.summary.roi)}`
                    : "Incomplete — missing cost",
              },
              {
                key: "profile",
                label: "Profile / strategy",
                render: (r) => (
                  <>
                    {r.rule?.name ?? "Unassigned"}
                    <small>{r.rule?.strategy ?? "Choose a profile"}</small>
                  </>
                ),
              },
              {
                key: "status",
                label: "Repricing status",
                render: (r) => (
                  <>
                    <span className="repricer-status">
                      {r.protected
                        ? "Protected"
                        : !(
                              r.assignment?.enrolled ??
                              Boolean(r.assignment?.ruleIds.length)
                            )
                          ? "Not enrolled"
                          : r.active
                            ? "Repricing"
                            : !r.assignment?.enabled
                              ? "Enrolled · paused"
                              : (r.decision.decision?.status ??
                                "Blocked by safety checks")}
                    </span>
                    <small>
                      {r.protected
                        ? "Explicit protection"
                        : (r.error ??
                          r.decision?.rejection ??
                          "Ready for preview")}
                    </small>
                  </>
                ),
              },
              {
                key: "actions",
                label: "Configure",
                render: (r) => (
                  <div className="actions">
                    {(r.assignment?.enrolled ??
                      Boolean(r.assignment?.ruleIds.length)) && (
                      <>
                        <button
                          className="text-button"
                          disabled={
                            busy || !r.assignment?.ruleIds.length || r.protected
                          }
                          onClick={() =>
                            onEnrollment(
                              r.product.id,
                              r.assignment?.enabled ? "pause" : "resume",
                            )
                          }
                        >
                          {r.assignment?.enabled
                            ? "Pause product"
                            : "Resume product"}
                        </button>
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={() => onEnrollment(r.product.id, "remove")}
                        >
                          Remove from repricer
                        </button>
                      </>
                    )}
                    <button
                      className="text-button"
                      onClick={() => onBounds(r.product.id)}
                    >
                      Edit pricing
                    </button>
                    <button
                      className="text-button"
                      onClick={() => onModel(r.product.id)}
                    >
                      Cost model
                    </button>
                    <button
                      className="text-button"
                      onClick={() => onProtect(r.product.sku)}
                    >
                      Protection
                    </button>
                    {workspace.mode === "live" && (
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => onReadOffers(r.product.id)}
                      >
                        Read authorized offers
                      </button>
                    )}
                  </div>
                ),
              },
            ] satisfies Column<(typeof rows)[number]>[]
          ).filter((column) =>
            compact
              ? [
                  "select",
                  "product",
                  "price",
                  "minimum",
                  "maximum",
                  "profile",
                  "status",
                  "actions",
                ].includes(column.key)
              : !["minimum", "maximum"].includes(column.key),
          )}
        />
      </div>
      {selectedRow && (
        <Modal
          title={`Repricing details · ${selectedRow.product.sku}`}
          onClose={() => setDetail(null)}
        >
          <p>
            {selectedRow.product.name} · {selectedRow.product.asin}. Competitors
            here offer this same ASIN; competing products on other ASINs are
            outside this repricer.
          </p>
          <h3>Suggested price</h3>
          {workspace.automationV3 && (
            <AutomationHistory
              key={"decisions-" + selectedRow.product.id}
              entity={selectedRow.product.id}
            />
          )}
          {workspace.automationV3 ? (
            <NormalizedListingInspection
              key={"inspection-" + selectedRow.product.id}
              id={selectedRow.product.id}
              approvalRequired={state.repricer.mode === "Manual approval"}
            />
          ) : (
            <RepricerDecisionExplanation
              decision={selectedRow.decision}
              currency={selectedRow.product.currency}
              approvalRequired={state.repricer.mode === "Manual approval"}
            />
          )}
          <p>
            {selectedRow.decision?.rejection ??
              selectedRow.decision?.reason ??
              "Assign a profile and confirm costs to preview pricing."}{" "}
            {selectedRow.decision && !selectedRow.decision.rejection && (
              <strong>
                {money(selectedRow.decision.before, filter.currency)} →{" "}
                {money(selectedRow.decision.after, filter.currency)}
              </strong>
            )}
          </p>
          <h3>Price calculation breakdown</h3>
          {selectedRow.bounds ? (
            <>
              <DataTable
                ariaLabel="Minimum price calculation"
                rows={
                  selectedRow.bounds.model.financial
                    ? (() => {
                        const m = selectedRow.bounds!.model.financial!,
                          value = contribution(selectedRow.bounds!.min, m);
                        return [
                          {
                            label: "Total modeled revenue at minimum",
                            amount: value.revenue,
                          },
                          ...m.components
                            .filter(
                              (c) =>
                                c.state === "Known" &&
                                c.amount &&
                                !c.includedIn,
                            )
                            .map((c) => ({
                              label: c.id + " (reviewed)",
                              amount: c.amount!,
                            })),
                          ...value.feeDetails.map((f) => ({
                            label: f.id + " (applicable fee)",
                            amount: f.amount,
                          })),
                          { label: "Tax at minimum", amount: value.tax },
                          {
                            label: "Modeled contribution at minimum",
                            amount: value.profit,
                          },
                        ];
                      })()
                    : [
                        {
                          label: "Current COGS",
                          amount: selectedRow.bounds.cost,
                        },
                        {
                          label: "Referral / variable fees at the minimum",
                          amount: priceDeductions(
                            selectedRow.bounds.min,
                            selectedRow.bounds.model,
                          ).fees,
                        },
                        {
                          label: "Tax allocation at the minimum",
                          amount: priceDeductions(
                            selectedRow.bounds.min,
                            selectedRow.bounds.model,
                          ).tax,
                        },
                        ...(
                          [
                            "fixedFee",
                            "shipping",
                            "packaging",
                            "returns",
                            "advertising",
                          ] as const
                        ).map((key) => ({
                          label: {
                            fixedFee: "Fixed fulfillment fee",
                            shipping: "Shipping",
                            packaging: "Packaging",
                            returns: "Refund-cost allowance",
                            advertising: "Advertising allowance",
                          }[key],
                          amount: selectedRow.bounds!.model[key],
                        })),
                        {
                          label:
                            "Net estimated unit profit at minimum (after rounding reserve)",
                          amount: selectedRow.bounds.profit,
                        },
                      ]
                }
                rowKey={(r) => r.label}
                columns={[
                  {
                    key: "label",
                    label: "Cost / result",
                    render: (r) => r.label,
                  },
                  {
                    key: "amount",
                    label: "Amount",
                    render: (r) => money(r.amount, filter.currency),
                  },
                ]}
              />
              <p>
                Effective range:{" "}
                <strong>
                  {money(selectedRow.bounds.min, filter.currency)} –{" "}
                  {money(selectedRow.bounds.max, filter.currency)}
                </strong>
                . Inputs: {selectedRow.bounds.model.source}; confirmed{" "}
                {new Date(
                  selectedRow.bounds.model.financial?.verifiedAt ??
                    selectedRow.bounds.model.confirmedAt,
                ).toLocaleString("en-IN", {
                  timeZone: workspace.preferences.timezone,
                })}
                . GST inclusive assumes the configured tax is non-recoverable;
                credits and COD settlements are not inferred.
              </p>
              <ul>
                {selectedRow.bounds.limits
                  .filter((l) => l.min !== undefined || l.max !== undefined)
                  .map((l) => (
                    <li key={l.label}>
                      {l.label}:{" "}
                      {l.min !== undefined
                        ? `minimum ${money(l.min, filter.currency)}`
                        : ""}{" "}
                      {l.max !== undefined
                        ? `maximum ${money(l.max, filter.currency)}`
                        : ""}
                    </li>
                  ))}
              </ul>
            </>
          ) : (
            <p role="status">
              {selectedRow.error ?? "No profile/cost model configured."}
            </p>
          )}
          <h3>Competing offers</h3>
          <p>
            {selectedRow.observation
              ? `${selectedRow.observation.source} · ${new Date(selectedRow.observation.observedAt).toLocaleString("en-IN", { timeZone: workspace.preferences.timezone })}. Own fulfillment: ${selectedRow.observation.ownFulfillment ?? "Unavailable"}. Lowest landed offer: ${selectedRow.observation.offers.length ? money(Math.min(...selectedRow.observation.offers.map((o) => o.price + o.shipping)), filter.currency) : "No competing offers observed"}.`
              : "No observations available."}
          </p>
          <DataTable
            ariaLabel="Current competing offers"
            rows={selectedRow.observation?.offers ?? []}
            rowKey={(o) => o.sellerId + o.fulfillment + o.price}
            columns={[
              { key: "seller", label: "Seller", render: (o) => o.sellerId },
              {
                key: "landed",
                label: "Price + shipping",
                render: (o) => money(o.price + o.shipping, filter.currency),
              },
              {
                key: "fulfillment",
                label: "Fulfillment",
                render: (o) => o.fulfillment,
              },
              {
                key: "rating",
                label: "Positive feedback",
                render: (o) =>
                  o.sellerRating === undefined
                    ? "Unavailable"
                    : `${o.sellerRating}%`,
              },
              {
                key: "eligibility",
                label: "Featured Offer eligibility",
                render: (o) =>
                  o.eligible === undefined
                    ? "Unknown"
                    : o.eligible
                      ? "Eligible"
                      : "Ineligible",
              },
              {
                key: "delivery",
                label: "Shipping time",
                render: (o) => o.delivery ?? "Unavailable",
              },
              {
                key: "featured",
                label: "Buy Box",
                render: (o) =>
                  o.featured ? "Observed winner" : "Not observed winning",
              },
            ]}
          />
          <h3>Pricing and observed ownership history</h3>
          {workspace.automationV3 ? (
            <ObservationHistory
              key={selectedRow.product.id}
              id={selectedRow.product.id}
              currency={selectedRow.product.currency}
            />
          ) : (
            <>
              <Suspense fallback={<p role="status">Loading price history…</p>}>
                <PriceChart
                  workspace={workspace}
                  productId={selectedRow.product.id}
                  currency={filter.currency}
                />
              </Suspense>
              <p>
                24-hour observation coverage:{" "}
                {((selectedRow.ownership?.coverage ?? 0) * 100).toFixed(1)}%.
                Share is unavailable below 80% coverage. No BSR, median price,
                competitive threshold or fulfillment subtype is inferred when
                the provider does not supply it.
              </p>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
