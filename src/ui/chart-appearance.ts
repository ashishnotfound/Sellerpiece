export const chartPresets = [
  "Obsidian",
  "Aurora",
  "Pulse",
  "Precision",
  "Minimal",
] as const;
export type ChartPreset = (typeof chartPresets)[number];
export const chartIntensity = ["Soft", "Balanced", "Vivid"] as const;
export const dotSizes = ["Fine", "Regular", "Bold"] as const;

export function resolvedChart(
  preset: "Follow layout" | ChartPreset,
  hybrid: boolean,
): ChartPreset {
  return preset === "Follow layout" ? (hybrid ? "Aurora" : "Obsidian") : preset;
}
