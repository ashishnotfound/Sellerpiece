import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, type KeyboardEvent } from "react";

export function DesignChoice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const syncMenu = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    const button = trigger.current;
    const panel = menu.current;
    if (!button || !panel) return;

    function position() {
      if (!button || !panel || !panel.matches(":popover-open")) return;
      const anchor = button.getBoundingClientRect();
      const width = Math.min(
        window.innerWidth - 16,
        Math.max(anchor.width, panel.scrollWidth, 164),
      );
      const below = window.innerHeight - anchor.bottom - 12;
      const above = anchor.top - 12;
      const openAbove =
        below < Math.min(panel.scrollHeight, 240) && above > below;
      panel.style.width = `${width}px`;
      panel.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8))}px`;
      panel.style.maxHeight = `${Math.min(240, openAbove ? above : below)}px`;
      panel.style.top = openAbove ? "auto" : `${anchor.bottom + 4}px`;
      panel.style.bottom = openAbove
        ? `${window.innerHeight - anchor.top + 4}px`
        : "auto";
      panel.dataset.positioned = "true";
    }

    function beforeToggle() {
      if (panel) delete panel.dataset.positioned;
    }

    function toggle() {
      if (!panel || !button) return;
      const open = panel.matches(":popover-open");
      button.setAttribute("aria-expanded", String(open));
      if (!open) return;
      position();
      if (panel.contains(document.activeElement)) return;
      (
        panel.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ??
        panel.querySelector<HTMLButtonElement>("button")
      )?.focus();
    }

    syncMenu.current = toggle;
    panel.addEventListener("beforetoggle", beforeToggle);
    panel.addEventListener("toggle", toggle);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      syncMenu.current = undefined;
      panel.removeEventListener("beforetoggle", beforeToggle);
      panel.removeEventListener("toggle", toggle);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, []);

  function close() {
    menu.current?.hidePopover();
    trigger.current?.focus();
  }

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const items = Array.from(event.currentTarget.querySelectorAll("button"));
    if (!items.length) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) %
            items.length;
    items[next].focus();
  }

  return (
    <div className="sp-choice-popup">
      <button
        ref={trigger}
        type="button"
        className="sp-choice-trigger"
        aria-controls={id}
        aria-expanded="false"
        popoverTarget={id}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          menu.current?.showPopover();
          syncMenu.current?.();
        }}
      >
        {label}: {options.find((option) => option.value === value)?.label}
        <ChevronDown size={13} aria-hidden="true" />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        className="sp-choice-options"
        role="group"
        aria-label={label}
        onKeyDown={moveFocus}
        onBlur={(event) => {
          if (
            !event.currentTarget.contains(event.relatedTarget) &&
            event.relatedTarget !== trigger.current
          )
            event.currentTarget.hidePopover();
        }}
      >
        {options.map((option) => (
          <button
            type="button"
            key={option.value}
            aria-pressed={value === option.value}
            onClick={() => {
              onChange(option.value);
              close();
            }}
          >
            {option.label}
            {value === option.value && <Check size={13} aria-hidden="true" />}
          </button>
        ))}
      </div>
    </div>
  );
}
