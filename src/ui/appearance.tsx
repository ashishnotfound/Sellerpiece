import { useState } from "react";
import type { Scope } from "./frontend";
import { z } from "zod";
import { chartIntensity, chartPresets, dotSizes } from "./chart-appearance";
import { DesignChoice } from "./DesignChoice";

const designOptions = z.object({
  look: z.enum(["Original", "Hybrid", "Folio × Atlas"]).default("Original"),
  chart: z.enum(["Follow layout", ...chartPresets]).default("Follow layout"),
  chartColor: z.string().refine(accessibleAccent).optional(),
  intensity: z.enum(chartIntensity).default("Balanced"),
  dots: z.enum(dotSizes).default("Regular"),
  corner: z.union([z.literal(12), z.literal(16), z.literal(20)]).default(16),
  texture: z.boolean().default(true),
});

export const themes = [
  "Obsidian",
  "Graphite",
  "Midnight",
  "Forest",
  "Light",
  "System",
] as const;
export const accents = {
  Blue: "#88b8ff",
  Teal: "#71d4c6",
  Violet: "#c4a6ff",
  Amber: "#f7c983",
} as const;
export function accessibleAccent(color: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return false;
  const channels = [1, 3, 5]
    .map((index) => parseInt(color.slice(index, index + 2), 16) / 255)
    .map((value) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
  const luminance =
    0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return luminance >= 0.17 && luminance <= 0.29;
}
export type Appearance = z.infer<typeof designOptions> & {
  version: 1;
  theme: (typeof themes)[number];
  accent: keyof typeof accents;
  customAccent?: string;
  density: "Comfortable" | "Compact";
  text: 100 | 110 | 120;
  navigation: "Compact" | "Expanded";
  sidebar: 216 | 256 | 296;
  motion: "System" | "Reduced";
  panel: "Soft" | "Defined";
};
export const defaultAppearance: Appearance = {
  ...designOptions.parse({}),
  version: 1,
  look: "Folio × Atlas",
  chart: "Aurora",
  theme: "Light",
  accent: "Blue",
  density: "Comfortable",
  text: 100,
  navigation: "Compact",
  sidebar: 256,
  motion: "System",
  panel: "Soft",
};

export function preferenceKey(scope: Scope, feature: string) {
  return (
    "sellerpiece:v1:" + JSON.stringify([scope.actorId, scope.tenantId, feature])
  );
}

export function readAppearance(key: string) {
  try {
    return parseAppearance(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return defaultAppearance;
  }
}

export function parseAppearance(value: unknown): Appearance {
  if (!value || typeof value !== "object") return defaultAppearance;
  const {
    version,
    theme,
    accent,
    customAccent,
    density,
    text,
    navigation,
    sidebar,
    motion,
    panel,
  } = value as Partial<Appearance>;
  if (
    version !== 1 ||
    !theme ||
    !themes.includes(theme) ||
    !accent ||
    !Object.hasOwn(accents, accent) ||
    (customAccent !== undefined &&
      (typeof customAccent !== "string" || !accessibleAccent(customAccent))) ||
    (density !== "Comfortable" && density !== "Compact") ||
    (text !== 100 && text !== 110 && text !== 120) ||
    (navigation !== "Compact" && navigation !== "Expanded") ||
    (sidebar !== 216 && sidebar !== 256 && sidebar !== 296) ||
    (motion !== "System" && motion !== "Reduced") ||
    (panel !== "Soft" && panel !== "Defined")
  )
    return defaultAppearance;
  const design = designOptions.safeParse(value);
  return {
    ...(design.success ? design.data : designOptions.parse({})),
    version,
    theme,
    accent,
    customAccent,
    density,
    text,
    navigation,
    sidebar,
    motion,
    panel,
  };
}

export function AppearanceEditor({
  value,
  onPreview,
  onApply,
}: {
  value: Appearance;
  onPreview: (value: Appearance | null) => void;
  onApply: (value: Appearance) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [accentInput, setAccentInput] = useState(value.customAccent ?? "");
  const [chartInput, setChartInput] = useState(value.chartColor ?? "");
  function edit<K extends keyof Appearance>(key: K, value: Appearance[K]) {
    const next = { ...draft, [key]: value };
    setDraft(next);
    onPreview(next);
  }
  return (
    <section className="sp-preference-page" aria-label="Appearance preferences">
      <p>
        Preview changes as you make them. Apply to save them for this workspace
        in this browser.
      </p>
      <div className="sp-panel sp-preference-panel">
        <fieldset className="sp-look-selection">
          <legend>Workspace design</legend>
          <div className="sp-choice-list">
            {(["Original", "Hybrid", "Folio × Atlas"] as const).map((look) => (
              <label key={look}>
                <input
                  type="radio"
                  name="overview-look"
                  checked={draft.look === look}
                  onChange={() => edit("look", look)}
                />
                {look}
              </label>
            ))}
          </div>
          <div className="sp-look-demo" aria-hidden="true">
            {[29, 53, 43, 66, 52, 81, 69, 88, 74, 93, 76, 85].map(
              (height, index) => (
                <i
                  key={index}
                  className="sp-style-bar"
                  style={{ height: `${height}%` }}
                />
              ),
            )}
          </div>
        </fieldset>
        <fieldset>
          <legend>Theme</legend>
          <div className="sp-preset-grid">
            {themes.map((theme) => (
              <label
                className="sp-preset"
                data-swatch={theme.toLowerCase()}
                key={theme}
              >
                <input
                  type="radio"
                  name="theme"
                  checked={draft.theme === theme}
                  onChange={() => edit("theme", theme)}
                />
                <span>{theme}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="sp-preference-options">
          <fieldset>
            <legend>Chart appearance</legend>
            <div className="sp-choice-list">
              <DesignChoice
                label="Chart preset"
                value={draft.chart}
                options={(["Follow layout", ...chartPresets] as const).map(
                  (value) => ({ value, label: value }),
                )}
                onChange={(value) => edit("chart", value)}
              />
            </div>
            <label>
              Custom chart colour
              <input
                value={chartInput}
                maxLength={7}
                placeholder="Use accent"
                onChange={(event) => {
                  const color = event.target.value;
                  setChartInput(color);
                  if (!color || accessibleAccent(color))
                    edit("chartColor", color || undefined);
                }}
              />
            </label>
            {chartInput && !accessibleAccent(chartInput) && (
              <p role="status">
                Enter a six-digit hex colour with enough contrast for light and
                dark surfaces.
              </p>
            )}
            <details className="sp-appearance-detail">
              <summary>Chart styling</summary>
              <div className="sp-choice-list">
                <DesignChoice
                  label="Intensity"
                  value={draft.intensity}
                  options={chartIntensity.map((value) => ({
                    value,
                    label: value,
                  }))}
                  onChange={(value) => edit("intensity", value)}
                />
                <DesignChoice
                  label="Dot size"
                  value={draft.dots}
                  options={dotSizes.map((value) => ({ value, label: value }))}
                  onChange={(value) => edit("dots", value)}
                />
              </div>
              <label className="sp-motion-choice">
                <input
                  type="checkbox"
                  checked={draft.texture}
                  onChange={(event) => edit("texture", event.target.checked)}
                />{" "}
                Show chart texture
              </label>
            </details>
          </fieldset>
          <fieldset>
            <legend>Accent and charts</legend>
            <div className="sp-choice-list">
              {Object.entries(accents).map(([name, color]) => (
                <label key={name}>
                  <input
                    name="accent"
                    type="radio"
                    checked={draft.accent === name && !draft.customAccent}
                    onChange={() => {
                      const next = {
                        ...draft,
                        accent: name as Appearance["accent"],
                        customAccent: undefined,
                      };
                      setDraft(next);
                      setAccentInput("");
                      onPreview(next);
                    }}
                  />
                  <span
                    className="sp-accent-swatch"
                    style={{ background: color }}
                  />
                  {name}
                </label>
              ))}
            </div>
            <label>
              Custom accent
              <input
                value={accentInput}
                maxLength={7}
                placeholder="#477bb0"
                onChange={(event) => {
                  const color = event.target.value;
                  setAccentInput(color);
                  if (!color || accessibleAccent(color))
                    edit("customAccent", color || undefined);
                }}
              />
            </label>
            {accentInput && !accessibleAccent(accentInput) && (
              <p role="status">
                Enter a six-digit hex color with enough contrast against light
                and dark surfaces.
              </p>
            )}
          </fieldset>
          <fieldset>
            <legend>Density</legend>
            <div className="sp-choice-list">
              {(["Comfortable", "Compact"] as const).map((option) => (
                <label key={option}>
                  <input
                    type="radio"
                    name="density"
                    checked={draft.density === option}
                    onChange={() => edit("density", option)}
                  />
                  {option}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Text scaling</legend>
            <div className="sp-choice-list">
              {([100, 110, 120] as const).map((option) => (
                <label key={option}>
                  <input
                    type="radio"
                    name="text"
                    checked={draft.text === option}
                    onChange={() => edit("text", option)}
                  />
                  {option}%
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Sidebar width</legend>
            <div className="sp-choice-list">
              {([216, 256, 296] as const).map((option) => (
                <label key={option}>
                  <input
                    type="radio"
                    name="sidebar-width"
                    checked={draft.sidebar === option}
                    onChange={() => {
                      const next = {
                        ...draft,
                        sidebar: option,
                        navigation: "Expanded" as const,
                      };
                      setDraft(next);
                      onPreview(next);
                    }}
                  />
                  {option} px
                </label>
              ))}
            </div>
          </fieldset>
          <details className="sp-appearance-detail">
            <summary>Panel styling</summary>
            <fieldset>
              <legend>Panel borders</legend>
              <div className="sp-choice-list">
                {(["Soft", "Defined"] as const).map((option) => (
                  <label key={option}>
                    <input
                      type="radio"
                      name="panels"
                      checked={draft.panel === option}
                      onChange={() => edit("panel", option)}
                    />
                    {option}
                  </label>
                ))}
              </div>
              <div className="sp-choice-list">
                <DesignChoice
                  label="Corner radius"
                  value={String(draft.corner)}
                  options={[12, 16, 20].map((value) => ({
                    value: String(value),
                    label: `${value} px`,
                  }))}
                  onChange={(value) =>
                    edit("corner", Number(value) as Appearance["corner"])
                  }
                />
              </div>
            </fieldset>
          </details>
          <label className="sp-motion-choice">
            <input
              type="checkbox"
              checked={draft.motion === "Reduced"}
              onChange={(event) =>
                edit("motion", event.target.checked ? "Reduced" : "System")
              }
            />{" "}
            Reduce motion
          </label>
        </div>
      </div>
      <div className="sp-preference-actions">
        <button
          className="sp-period-select"
          onClick={() => {
            setDraft(defaultAppearance);
            setAccentInput("");
            setChartInput("");
            onPreview(defaultAppearance);
          }}
        >
          Preview defaults
        </button>
        <button
          className="sp-period-select"
          onClick={() => {
            setDraft(value);
            setAccentInput(value.customAccent ?? "");
            setChartInput(value.chartColor ?? "");
            onPreview(null);
          }}
        >
          Discard preview
        </button>
        <button
          className="sp-period-select sp-action-primary"
          disabled={Boolean(
            (accentInput && !accessibleAccent(accentInput)) ||
            (chartInput && !accessibleAccent(chartInput)),
          )}
          onClick={() => onApply(draft)}
        >
          Apply appearance
        </button>
      </div>
    </section>
  );
}
