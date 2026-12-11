import {
  ChevronDown,
  ChevronUp,
  GripVertical,
  RotateCcw,
  Save,
} from "lucide-react";
import { useState } from "react";
import {
  defaultLayout,
  financialMetrics,
  sizes,
  widgetNames,
  type CommandLayout,
  type CommandMetric,
  type WidgetEntry,
  type WidgetName,
} from "./command-layout";

type NamedLayout = { name: string; layout: CommandLayout };

export function CommandLayoutEditor({
  layout,
  named,
  onChange,
  onSaveNamed,
}: {
  layout: CommandLayout;
  named: NamedLayout[];
  onChange: (value: CommandLayout) => void;
  onSaveNamed: (name: string) => void;
}) {
  const [name, setName] = useState("");
  const { entries, metrics } = layout;
  function update(name: WidgetName, change: Partial<WidgetEntry>) {
    onChange({
      ...layout,
      entries: entries.map((item) =>
        item.name === name ? { ...item, ...change } : item,
      ),
    });
  }
  function move(from: WidgetName, to: WidgetName) {
    if (from === to) return;
    const next = [...entries];
    const fromIndex = next.findIndex((item) => item.name === from);
    const toIndex = next.findIndex((item) => item.name === to);
    if (fromIndex < 0 || toIndex < 0) return;
    next.splice(toIndex, 0, next.splice(fromIndex, 1)[0]);
    onChange({ ...layout, entries: next });
  }
  function applyTemplate(
    mode: "finance" | "inventory" | "growth" | "advertising" | "compact",
  ) {
    const finance = [
      "Financial pulse",
      "Product performance",
      "Recent adjustments",
      "Operational alerts",
    ];
    const inventory = [
      "Inventory health",
      "Operational alerts",
      "Recent activity",
      "Sync & automation",
    ];
    const templates: Record<typeof mode, string[]> = {
      finance,
      inventory,
      growth: [
        "Financial pulse",
        "Product performance",
        "Keyword intelligence",
        "Optimization opportunities",
      ],
      advertising: [
        "Financial pulse",
        "Product performance",
        "Operational alerts",
        "Sync & automation",
      ],
      compact: ["Financial pulse", "Operational alerts", "Inventory health"],
    };
    onChange({
      ...defaultLayout,
      metrics:
        mode === "advertising"
          ? ["sales", "netProfit", "advertising"]
          : defaultLayout.metrics,
      entries: defaultLayout.entries.map((item) => ({
        ...item,
        shown: templates[mode].includes(item.name),
        size:
          mode === "inventory" && item.name === "Inventory health"
            ? "Full"
            : item.size,
      })),
    });
  }
  return (
    <div className="sp-cc-editor" id="sp-cc-editor">
      <div className="sp-cc-editor-main">
        <h3>Sections and sizes</h3>
        {entries.map((entry, index) => (
          <div
            className="sp-cc-edit-row"
            key={entry.name}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const from = event.dataTransfer.getData(
                "text/plain",
              ) as WidgetName;
              if (widgetNames.includes(from)) move(from, entry.name);
            }}
          >
            <span
              className="sp-cc-grip"
              aria-hidden="true"
              draggable
              onDragStart={(event) =>
                event.dataTransfer.setData("text/plain", entry.name)
              }
            >
              <GripVertical size={16} />
            </span>
            <label>
              <input
                type="checkbox"
                checked={entry.shown}
                onChange={() => update(entry.name, { shown: !entry.shown })}
              />
              {entry.name}
            </label>
            <select
              aria-label={`${entry.name} size`}
              value={entry.size}
              onChange={(event) =>
                update(entry.name, {
                  size: event.target.value as WidgetEntry["size"],
                })
              }
            >
              {sizes.map((size) => (
                <option key={size}>{size}</option>
              ))}
            </select>
            <div className="sp-cc-reorder">
              <button
                className="sp-cc-control"
                type="button"
                aria-label={`Move ${entry.name} up`}
                disabled={index === 0}
                onClick={() => move(entry.name, entries[index - 1].name)}
              >
                <ChevronUp size={14} />
              </button>
              <button
                className="sp-cc-control"
                type="button"
                aria-label={`Move ${entry.name} down`}
                disabled={index === entries.length - 1}
                onClick={() => move(entry.name, entries[index + 1].name)}
              >
                <ChevronDown size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="sp-cc-editor-aside">
        <fieldset>
          <legend>Financial pulse metrics</legend>
          <p>Choose one to four metrics.</p>
          {Object.entries(financialMetrics).map(([key, label]) => {
            const metric = key as CommandMetric;
            const checked = metrics.includes(metric);
            return (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={
                    checked ? metrics.length === 1 : metrics.length === 4
                  }
                  onChange={() =>
                    onChange({
                      ...layout,
                      metrics: checked
                        ? metrics.filter((item) => item !== metric)
                        : [...metrics, metric],
                    })
                  }
                />
                {label}
              </label>
            );
          })}
        </fieldset>
        <div className="sp-cc-editor-actions">
          <button
            className="sp-cc-control"
            type="button"
            onClick={() => onChange(defaultLayout)}
          >
            <RotateCcw size={14} /> Restore default sections
          </button>
          <button
            className="sp-cc-control"
            type="button"
            onClick={() => applyTemplate("finance")}
          >
            Financial template
          </button>
          <button
            className="sp-cc-control"
            type="button"
            onClick={() => applyTemplate("inventory")}
          >
            Inventory template
          </button>
          <button
            type="button"
            className="sp-cc-control"
            onClick={() => applyTemplate("growth")}
          >
            Growth and Research
          </button>
          <button
            type="button"
            className="sp-cc-control"
            onClick={() => applyTemplate("advertising")}
          >
            Advertising Focus
          </button>
          <button
            type="button"
            className="sp-cc-control"
            onClick={() => applyTemplate("compact")}
          >
            Compact Overview
          </button>
        </div>
        <form
          className="sp-cc-named"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) onSaveNamed(name.trim());
          }}
        >
          <label>
            Layout name
            <input
              maxLength={40}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <button className="sp-cc-control" disabled={!name.trim()}>
            <Save size={14} /> Save named layout
          </button>
        </form>
        {named.length > 0 && (
          <div className="sp-cc-editor-actions" aria-label="Saved layouts">
            {named.map((item) => (
              <button
                className="sp-cc-control"
                type="button"
                key={item.name}
                onClick={() => {
                  setName(item.name);
                  onChange(item.layout);
                }}
              >
                {item.name}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
