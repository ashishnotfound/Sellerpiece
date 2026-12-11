import { ArrowUpRight, Sparkles, X } from "lucide-react";
import { useRef } from "react";
import { formatDate, type Currency, type Dates, type Market } from "./frontend";

const investigations = {
  sales: {
    text: "Which products contributed to this period’s sales?",
    href: "#Product%20profitability",
    action: "Open product profitability",
  },
  profit: {
    text: "Which components affected profitability in this period?",
    href: "#Profit%20%26%20loss",
    action: "Open Profit & loss",
  },
  advertising: {
    text: "How did campaign spend and attributed sales move in this period?",
    href: "#PPC%20Manager",
    action: "Open PPC Manager",
  },
  fees: {
    text: "Which Amazon fees changed during this period?",
    href: "#Amazon%20fees",
    action: "Open Amazon fees",
  },
  expenses: {
    text: "Which operating expenses were allocated to this period?",
    href: "#Profit%20%26%20loss",
    action: "Open Profit & loss",
  },
  returns: {
    text: "Which adjustments were recorded in this period?",
    href: "#Returns%20%26%20refunds",
    action: "Open Returns & refunds",
  },
} as const;

function formatWindow({ start, end }: Dates) {
  return `${formatDate(start, { year: "numeric", month: "short", day: "numeric" })} – ${formatDate(end, { year: "numeric", month: "short", day: "numeric" })}`;
}

export function ChartInvestigation({
  metric,
  kind = "sales",
  scope,
  market,
  currency,
  selection,
  comparison,
  coverage,
}: {
  metric: string;
  kind?: keyof typeof investigations;
  scope: Dates;
  market: Market;
  currency: Currency;
  selection?: { start: string; end: string; value: string };
  comparison?: Dates;
  coverage: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const investigation = investigations[kind];
  return (
    <>
      <button
        type="button"
        className="sp-chart-investigation"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <Sparkles size={16} aria-hidden="true" />
        <span>
          <strong>Investigate this chart</strong>
          <small>{investigation.text}</small>
        </span>
        <span className="sp-investigation-badge">AI setup required</span>
        <ArrowUpRight size={15} aria-hidden="true" />
      </button>
      <dialog
        className="sp-investigation-dialog"
        ref={dialog}
        aria-label="Chart investigation"
      >
        <header>
          <div>
            <h2>Chart investigation</h2>
            <p>{investigation.text}</p>
          </div>
          <button
            type="button"
            className="sp-icon-button"
            onClick={() => dialog.current?.close()}
            aria-label="Close investigation"
            autoFocus
          >
            <X size={16} />
          </button>
        </header>
        <p className="sp-investigation-message">
          Conversational analysis requires setup. Review the current chart
          context or open a related workspace.
        </p>
        <dl>
          <div>
            <dt>Metric</dt>
            <dd>{metric}</dd>
          </div>
          <div>
            <dt>Market and currency</dt>
            <dd>
              {market === "all" ? "All marketplaces" : market} · {currency}
            </dd>
          </div>
          <div>
            <dt>Period</dt>
            <dd>{formatWindow(scope)}</dd>
          </div>
          {selection && (
            <div>
              <dt>Chart selection</dt>
              <dd>
                {formatWindow(selection)} · {selection.value}
              </dd>
            </div>
          )}
          {comparison && (
            <div>
              <dt>Comparison</dt>
              <dd>{formatWindow(comparison)}</dd>
            </div>
          )}
          <div>
            <dt>Financial coverage</dt>
            <dd>{coverage}</dd>
          </div>
        </dl>
        <a
          className="sp-cc-action"
          href={investigation.href}
          onClick={() => dialog.current?.close()}
        >
          {investigation.action}
          <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </dialog>
    </>
  );
}
