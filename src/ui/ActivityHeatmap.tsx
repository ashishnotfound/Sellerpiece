import type { CSSProperties } from "react";
import { formatDate } from "./frontend";
import type { StudioPoint } from "./studio-series";

export function ActivityHeatmap({
  points,
  daily,
  selected,
  format,
  onInspect,
}: {
  points: StudioPoint[];
  daily: boolean;
  selected?: string;
  format: (value: number | null) => string;
  onInspect: (date: string) => void;
}) {
  const scale = Math.max(1, ...points.map(({ value }) => Math.abs(value ?? 0)));
  const active = points.find(({ date }) => date === selected);
  const startColumn =
    daily && points[0]
      ? ((new Date(points[0].date).getUTCDay() + 6) % 7) + 1
      : 1;
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return (
    <section className="sp-heatmap" aria-label="Metric by period">
      <p aria-live="polite" className="sp-heatmap-reading">
        {active ? (
          <>
            {formatDate(active.date)}
            {active.date !== active.through &&
              ` – ${formatDate(active.through)}`}{" "}
            · <strong>{format(active.value)}</strong>
          </>
        ) : (
          "No data in this date range."
        )}
      </p>
      {!!points.length && (
        <div className="sp-heatmap-grid">
          {daily &&
            weekdays.map((day) => (
              <span key={day} aria-hidden="true">
                {day}
              </span>
            ))}
          {points.map(({ date, through, value }, index) => (
            <button
              type="button"
              key={date}
              data-value={
                value === null
                  ? "unavailable"
                  : value < 0
                    ? "negative"
                    : "positive"
              }
              aria-pressed={date === selected}
              aria-label={`${formatDate(date)}${date !== through ? " through " + formatDate(through) : ""}: ${format(value)}`}
              onClick={() => onInspect(date)}
              style={
                {
                  gridColumnStart: index === 0 ? startColumn : undefined,
                  "--sp-heat-strength": value
                    ? `${Math.round(20 + (60 * Math.abs(value)) / scale)}%`
                    : "0%",
                } as CSSProperties
              }
            >
              <span>{daily ? Number(date.slice(-2)) : formatDate(date)}</span>
            </button>
          ))}
        </div>
      )}
      <p className="sp-heatmap-key">
        Stronger color shows a larger magnitude. Patterned cells mark
        unavailable data.
      </p>
    </section>
  );
}
