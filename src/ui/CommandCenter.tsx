import { useState } from "react";
import { z } from "zod";
import type {
  FrontendRecordMap,
  ProductProfitRow,
} from "../domain/frontend-contract";
import {
  dateKey,
  endpoint,
  formatDate,
  money,
  shiftDate,
  useRead,
  type Scope,
} from "./frontend";
import { ReadState } from "./shared";
import { preferenceKey } from "./appearance";

const widgets = [
  "Product performance",
  "Inventory observations",
  "Recent adjustments",
] as const;
type Widget = (typeof widgets)[number];
type Entry = { name: Widget; wide: boolean; shown: boolean };
const layoutSchema = z
  .object({
    version: z.literal(1),
    entries: z
      .array(
        z.object({
          name: z.enum(widgets),
          wide: z.boolean(),
          shown: z.boolean(),
        }),
      )
      .length(widgets.length),
  })
  .refine(
    (value) =>
      new Set(value.entries.map((entry) => entry.name)).size === widgets.length,
  );
const defaults: Entry[] = widgets.map((name) => ({
  name,
  wide: false,
  shown: true,
}));
function readLayout(key: string): Entry[] {
  try {
    return layoutSchema.parse(JSON.parse(localStorage.getItem(key) ?? "null"))
      .entries;
  } catch {
    return defaults;
  }
}
function Products({ scope }: { scope: Scope }) {
  const end = dateKey(new Date());
  const result = useRead<ProductProfitRow[]>(
    endpoint("/finance/products", {
      start: shiftDate(end, -29),
      end,
      currency: "INR",
      limit: "5",
    }),
    scope,
  );
  return (
    <>
      <ReadState {...result} label="product performance" />
      {result.read.state === "ready" &&
        (result.read.data.length ? (
          <ul>
            {result.read.data.map((row) => (
              <li key={row.product.id}>
                <span>
                  {row.product.name}
                  <small>
                    {row.units} units · {row.completeness.replaceAll("_", " ")}
                  </small>
                </span>
                <strong>{money(row.netProfit, "INR")}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p>No product records in this scope.</p>
        ))}
      <a href="#Product%20profitability">Product profitability ↗</a>
      <p className="sp-widget-note">First five products · last 30 days · INR</p>
    </>
  );
}
function Stock({ scope }: { scope: Scope }) {
  const result = useRead<FrontendRecordMap["inventory"][]>(
    "/records/inventory?limit=5",
    scope,
  );
  return (
    <>
      <ReadState {...result} label="inventory observations" />
      {result.read.state === "ready" &&
        (result.read.data.length ? (
          <ul>
            {result.read.data.map((row) => (
              <li key={row.id}>
                <span>
                  {row.name}
                  <small>{row.sku}</small>
                </span>
                <strong>
                  {row.amazonFba
                    ? row.amazonFba.quantity + " FBA"
                    : row.amazonMissing?.includes("stock")
                      ? "Unavailable"
                      : row.stock + " recorded"}
                </strong>
              </li>
            ))}
          </ul>
        ) : (
          <p>No inventory records in this scope.</p>
        ))}
      <a href="#Stock">Open stock workspace ↗</a>
      <p className="sp-widget-note">First five inventory records</p>
    </>
  );
}
function Adjustments({ scope }: { scope: Scope }) {
  const [kind, setKind] = useState<"refunds" | "reimbursements">("refunds");
  const end = dateKey(new Date());
  const result = useRead<FrontendRecordMap[typeof kind][]>(
    endpoint("/records/" + kind, {
      start: shiftDate(end, -29),
      end,
      currency: "INR",
      limit: "5",
    }),
    scope,
  );
  return (
    <>
      <div className="sp-choice-list">
        {(["refunds", "reimbursements"] as const).map((value) => (
          <button
            type="button"
            className="sp-period-select"
            aria-pressed={kind === value}
            onClick={() => setKind(value)}
            key={value}
          >
            {value === "refunds" ? "Refunds" : "Reimbursements"}
          </button>
        ))}
      </div>
      <ReadState {...result} label={kind} />
      {result.read.state === "ready" &&
        (result.read.data.length ? (
          <ul>
            {result.read.data.map((row) => (
              <li key={JSON.stringify([row.marketplace, row.source, row.id])}>
                <span>
                  {formatDate(row.date)}
                  <small>{row.status}</small>
                </span>
                <strong>{money(row.amount, row.currency)}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p>No recorded {kind} in this scope.</p>
        ))}
      <a href="#Returns%20%26%20refunds">Returns &amp; refunds ↗</a>
      <p className="sp-widget-note">
        First five matching entries · last 30 days · INR
      </p>
    </>
  );
}
export default function CommandCenter({ scope }: { scope: Scope }) {
  const key = preferenceKey(scope, "overview-widgets");
  const namedKey = preferenceKey(scope, "named-overview-layouts");
  const namedSchema = z.object({
    version: z.literal(1),
    items: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(40),
          layout: layoutSchema,
        }),
      )
      .max(8),
  });
  const [named, setNamed] = useState(() => {
    try {
      return namedSchema.parse(
        JSON.parse(localStorage.getItem(namedKey) ?? "null"),
      ).items;
    } catch {
      return [];
    }
  });
  const [layoutName, setLayoutName] = useState("");
  const [layout, setLayout] = useState(() => readLayout(key));
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  function save(next: Entry[]) {
    setLayout(next);
    try {
      localStorage.setItem(key, JSON.stringify({ version: 1, entries: next }));
      setMessage("Layout saved in this browser.");
    } catch {
      setMessage("Layout changes apply until you reload.");
    }
  }
  function move(from: Widget, to: Widget) {
    if (from === to) return;
    const next = layout.slice();
    const position = next.findIndex((entry) => entry.name === to);
    const index = next.findIndex((entry) => entry.name === from);
    if (index < 0 || position < 0) return;
    next.splice(position, 0, next.splice(index, 1)[0]);
    save(next);
  }
  function saveNamed() {
    const name = layoutName.trim();
    if (!name) return;
    const items = [
      { name, layout: { version: 1 as const, entries: layout } },
      ...named.filter((item) => item.name !== name),
    ].slice(0, 8);
    setNamed(items);
    try {
      localStorage.setItem(namedKey, JSON.stringify({ version: 1, items }));
      setMessage("Named layout saved in this browser.");
    } catch {
      setMessage("Named layout is available until reload.");
    }
  }
  return (
    <section className="sp-command-center" aria-labelledby="sp-center-heading">
      <header>
        <div>
          <h2 id="sp-center-heading">Business command center</h2>
          <p>
            Inspect product, inventory, and financial activity in this
            workspace.
          </p>
        </div>
        <button
          className="sp-period-select"
          aria-pressed={editing}
          onClick={() => setEditing(!editing)}
        >
          {editing ? "Finish editing" : "Edit sections"}
        </button>
      </header>
      {editing && (
        <div className="sp-panel sp-layout-editor">
          {layout.map(({ name, wide, shown }, index) => (
            <div
              key={name}
              draggable
              onDragStart={(e) => e.dataTransfer.setData("text/plain", name)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const value = e.dataTransfer.getData("text/plain");
                if (widgets.includes(value as Widget))
                  move(value as Widget, name);
              }}
            >
              <label>
                <input
                  type="checkbox"
                  checked={shown}
                  onChange={() =>
                    save(
                      layout.map((item) =>
                        item.name === name ? { ...item, shown: !shown } : item,
                      ),
                    )
                  }
                />
                {name}
              </label>
              <button
                className="sp-period-select"
                onClick={() =>
                  save(
                    layout.map((item) =>
                      item.name === name ? { ...item, wide: !wide } : item,
                    ),
                  )
                }
              >
                {wide ? "Use standard width" : "Use wide panel"}
              </button>
              <button
                className="sp-period-select"
                aria-label={"Move " + name + " up"}
                disabled={!index}
                onClick={() => move(name, layout[index - 1].name)}
              >
                ↑
              </button>
              <button
                className="sp-period-select"
                aria-label={"Move " + name + " down"}
                disabled={index === layout.length - 1}
                onClick={() => move(name, layout[index + 1].name)}
              >
                ↓
              </button>
            </div>
          ))}
          <button className="sp-period-select" onClick={() => save(defaults)}>
            Restore default sections
          </button>
          <div className="sp-choice-list">
            <button
              className="sp-period-select"
              onClick={() =>
                save(
                  defaults.map((entry) => ({
                    ...entry,
                    shown: entry.name !== "Inventory observations",
                    wide: entry.name === "Product performance",
                  })),
                )
              }
            >
              Financial template
            </button>
            <button
              className="sp-period-select"
              onClick={() =>
                save(
                  defaults.map((entry) => ({
                    ...entry,
                    shown: entry.name !== "Recent adjustments",
                    wide: entry.name === "Inventory observations",
                  })),
                )
              }
            >
              Inventory template
            </button>
          </div>
          <div className="sp-choice-list">
            <label>
              Layout name
              <input
                maxLength={40}
                value={layoutName}
                onChange={(event) => setLayoutName(event.target.value)}
              />
            </label>
            <button
              className="sp-period-select"
              disabled={!layoutName.trim()}
              onClick={saveNamed}
            >
              Save named layout
            </button>
            {named.map((item) => (
              <button
                className="sp-period-select"
                key={item.name}
                onClick={() => {
                  setLayoutName(item.name);
                  save(item.layout.entries);
                }}
              >
                {item.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {message && editing && <p role="status">{message}</p>}
      <div className="sp-center-grid">
        {layout
          .filter((entry) => entry.shown)
          .map(({ name, wide }) => (
            <section
              key={name}
              className={`sp-panel sp-center-widget ${wide ? "sp-widget-wide" : ""}`}
            >
              <h3>{name}</h3>
              {name === "Product performance" ? (
                <Products scope={scope} />
              ) : name === "Inventory observations" ? (
                <Stock scope={scope} />
              ) : (
                <Adjustments scope={scope} />
              )}
            </section>
          ))}
      </div>
    </section>
  );
}
