import { useId, useLayoutEffect, useRef } from "react";
import { money, type Currency } from "./frontend";

export function FittedMoney({
  amount,
  currency,
  label,
}: {
  label: string;
  amount: number | null;
  currency: Currency;
}) {
  const exact = money(amount, currency);
  const compact =
    amount === null
      ? exact
      : currency === "INR" && Math.abs(amount) >= 1e9
        ? `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(amount / 1e9)} crore`.replace(
            "₹-",
            "-₹",
          )
        : new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
            style: "currency",
            currency,
            notation: "compact",
            maximumFractionDigits: 2,
          }).format(amount / 100);
  const button = useRef<HTMLButtonElement>(null);
  const detail = useId();
  useLayoutEffect(() => {
    const host = button.current;
    if (!host) return;
    const [full, short] = host.querySelectorAll<HTMLElement>("strong");
    function fit() {
      if (!host) return;
      const width = host.clientWidth;
      host.dataset.compact = String(full.offsetWidth > width);
      host.style.setProperty(
        "--amount-fit",
        String(Math.min(1, width / (short.offsetWidth || 1))),
      );
    }
    fit();
    const observer = new ResizeObserver(fit);
    [host, full, short].forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [exact, compact, amount]);
  if (amount === null)
    return <strong aria-label={`${label} unavailable`}>{exact}</strong>;
  return (
    <>
      <button
        type="button"
        ref={button}
        className="sp-fitted-money"
        popoverTarget={detail}
        aria-label={`Inspect ${label} ${exact}`}
        title={exact}
      >
        <strong aria-hidden="true">{exact}</strong>
        <strong aria-hidden="true">{compact}</strong>
      </button>
      <div className="sp-money-detail" id={detail} popover="auto">
        {label} <b>{exact}</b>
      </div>
    </>
  );
}
